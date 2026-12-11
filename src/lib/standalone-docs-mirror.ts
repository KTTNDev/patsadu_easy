import 'server-only';
import fs from 'node:fs';
import path from 'node:path';
import {listDrafts} from './db';
import {createSharedMirrorRenderer, runWithConcurrency} from './shared-mirror-renderer';
import {template} from './templates';

export interface StandaloneDocsMirrorOptions {
  targetRoot: string;
  includeWord: boolean;
  includePdf: boolean;
}

export interface StandaloneDocsMirrorResult {
  targetRoot: string;
  baseDir: string;
  docsProcessed: number;
  filesWritten: number;
  filesSkipped: number;
  errors: Array<{subject: string; item: string; message: string}>;
  durationMs: number;
  syncedAt: string;
}

interface MirrorMeta {
  schemaVersion: 1;
  items: Record<string, {version?: number; updatedAt?: string; wordFile?: string; pdfFile?: string}>;
}

function safeSegment(value: string, maxLen = 72): string {
  let clean = String(value || '')
    .normalize('NFC')
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/g, '')
    .trim()
    .slice(0, maxLen)
    .replace(/[. ]+$/g, '');
  if (/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(clean)) {
    clean = '_' + clean;
  }
  return clean || 'ไม่ระบุชื่อ';
}

function atomicWrite(targetPath: string, data: Buffer | string): void {
  fs.mkdirSync(path.dirname(targetPath), {recursive: true});
  const tmp = `${targetPath}.tmp-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  try {
    fs.writeFileSync(tmp, data);
    fs.renameSync(tmp, targetPath);
  } catch (err) {
    try {
      fs.unlinkSync(tmp);
    } catch {
      // ignore
    }
    throw err;
  }
}

function readMeta(metaPath: string): MirrorMeta {
  try {
    const parsed = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    if (parsed && parsed.schemaVersion === 1 && parsed.items && typeof parsed.items === 'object') {
      return parsed as MirrorMeta;
    }
  } catch {
    // ignore
  }
  return {schemaVersion: 1, items: {}};
}

/**
 * Mirrors standalone Core documents (those NOT already owned by a Case Folder,
 * Procurement case, Circular case, or Plan Pack) into `<targetRoot>/เอกสารเดี่ยว/<ประเภทหนังสือ>/`.
 */
export async function mirrorStandaloneDocumentsToDisk(
  options: StandaloneDocsMirrorOptions,
): Promise<StandaloneDocsMirrorResult> {
  const started = Date.now();
  const baseDir = path.join(options.targetRoot, 'เอกสารเดี่ยว');
  fs.mkdirSync(baseDir, {recursive: true});

  const standalone = listDrafts().filter(
    d =>
      !d.caseFolderSource &&
      !d.procurementSource &&
      !d.circularSource &&
      !d.planPackSource &&
      !d.spendingPlanSource,
  );

  const renderer = createSharedMirrorRenderer();
  let filesWritten = 0;
  let filesSkipped = 0;
  const errors: Array<{subject: string; item: string; message: string}> = [];

  // Group by template category folder
  const byCategory = new Map<string, typeof standalone>();
  for (const d of standalone) {
    const catName =
      d.layout === 'asset-register-landscape'
        ? 'ทะเบียนครุภัณฑ์ (A4 แนวนอน)'
        : template(d.type).name || 'หนังสือทั่วไป';
    const arr = byCategory.get(catName) ?? [];
    arr.push(d);
    byCategory.set(catName, arr);
  }

  try {
    for (const [catName, docs] of byCategory.entries()) {
      const catDir = path.join(baseDir, safeSegment(catName, 60));
      fs.mkdirSync(catDir, {recursive: true});
      const metaPath = path.join(catDir, '.sarabun-mirror.json');
      const meta = readMeta(metaPath);

      const pendingJobs: Array<() => Promise<void>> = [];

      for (const draft of docs) {
        const shortId = draft.id.slice(0, 6);
        const baseName = safeSegment(`${draft.subject || 'เอกสาร'}_${shortId}`, 78);
        const wordFile = `${baseName}.docx`;
        const pdfFile = `${baseName}.pdf`;
        const wordPath = path.join(catDir, wordFile);
        const pdfPath = path.join(catDir, pdfFile);
        const key = `doc:${draft.id}`;
        const prev = meta.items[key] ?? {};
        const same = prev.version === draft.version && prev.updatedAt === draft.updatedAt;

        const needWord = options.includeWord && !(same && prev.wordFile === wordFile && fs.existsSync(wordPath));
        const needPdf = options.includePdf && !(same && prev.pdfFile === pdfFile && fs.existsSync(pdfPath));
        if (options.includeWord && !needWord) filesSkipped += 1;
        if (options.includePdf && !needPdf) filesSkipped += 1;

        if (needWord || needPdf) {
          pendingJobs.push(async () => {
            try {
              await Promise.all([
                needWord
                  ? renderer.renderWord(draft).then(buf => {
                      atomicWrite(wordPath, buf);
                      filesWritten += 1;
                    })
                  : Promise.resolve(),
                needPdf
                  ? renderer.renderPdf(draft).then(buf => {
                      atomicWrite(pdfPath, buf);
                      filesWritten += 1;
                    })
                  : Promise.resolve(),
              ]);
              meta.items[key] = {
                version: draft.version,
                updatedAt: draft.updatedAt,
                wordFile: options.includeWord ? wordFile : prev.wordFile,
                pdfFile: options.includePdf ? pdfFile : prev.pdfFile,
              };
            } catch (err) {
              errors.push({
                subject: draft.subject || draft.id,
                item: baseName,
                message: err instanceof Error ? err.message : 'ส่งออกเอกสารเดี่ยวไม่สำเร็จ',
              });
            }
          });
        }
      }

      await runWithConcurrency(pendingJobs, 3, job => job());
      atomicWrite(metaPath, JSON.stringify(meta, null, 2));
    }
  } finally {
    await renderer.close();
  }

  return {
    targetRoot: options.targetRoot,
    baseDir,
    docsProcessed: standalone.length,
    filesWritten,
    filesSkipped,
    errors,
    durationMs: Date.now() - started,
    syncedAt: new Date().toISOString(),
  };
}
