import 'server-only';
import fs from 'node:fs';
import path from 'node:path';
import {createSharedMirrorRenderer} from '../shared-mirror-renderer';
import {planActionLabel} from '../plan-defaults';
import {listPlanPackCoreBindings, listPlanPacks} from './storage';

export interface PlanPackMirrorOptions {
  targetRoot: string;
  includeWord: boolean;
  includePdf: boolean;
  packId?: string;
}

export interface PlanPackMirrorResult {
  targetRoot: string;
  baseDir: string;
  packsProcessed: number;
  filesWritten: number;
  filesSkipped: number;
  errors: Array<{packTitle: string; item: string; message: string}>;
  folderPaths: string[];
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
  const tmp = `${targetPath}.tmp-${process.pid}-${Date.now()}`;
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

export async function mirrorPlanPacksToDisk(
  options: PlanPackMirrorOptions,
): Promise<PlanPackMirrorResult> {
  const started = Date.now();
  const baseDir = path.join(options.targetRoot, 'งานแผนพัฒนาท้องถิ่น');
  fs.mkdirSync(baseDir, {recursive: true});

  const allPacks = listPlanPacks();
  const targetPacks = options.packId
    ? allPacks.filter(p => p.packInput.id === options.packId)
    : allPacks;

  const renderer = createSharedMirrorRenderer();
  let filesWritten = 0;
  let filesSkipped = 0;
  const errors: Array<{packTitle: string; item: string; message: string}> = [];
  const folderPaths: string[] = [];

  try {
    for (const stored of targetPacks) {
      const p = stored.packInput;
      const modeLabel = planActionLabel(p.actionMode);
      const badge = p.formKind === 'p03' ? 'ผ.03' : 'ผ.02';
      const folderName = safeSegment(
        `${badge}_${modeLabel}_${p.roundNo || p.planPeriod}_${p.title}`,
        90,
      );
      const packDir = path.join(baseDir, folderName);
      fs.mkdirSync(packDir, {recursive: true});
      folderPaths.push(packDir);

      const metaPath = path.join(packDir, '.sarabun-mirror.json');
      const meta = readMeta(metaPath);

      const bindings = listPlanPackCoreBindings(p.id);
      for (const b of bindings) {
        if (!b.draft) continue;
        const prefix = b.doc_role === 'memo' ? '01_บันทึกข้อความขออนุมัติจัดทำร่างแผน' : `02_แบบ_${badge}_${modeLabel}`;
        const baseName = safeSegment(`${prefix}_${p.roundNo || ''}`, 80);
        const key = `${b.doc_role}:${b.draft.id}`;
        const prev = meta.items[key];
        const unchanged =
          prev && prev.version === b.draft.version && prev.updatedAt === b.draft.updatedAt;

        if (options.includeWord) {
          const wordName = `${baseName}.docx`;
          const wordPath = path.join(packDir, wordName);
          if (unchanged && prev.wordFile === wordName && fs.existsSync(wordPath)) {
            filesSkipped += 1;
          } else {
            try {
              const buf = await renderer.renderWord(b.draft);
              atomicWrite(wordPath, buf);
              meta.items[key] = {
                ...meta.items[key],
                version: b.draft.version,
                updatedAt: b.draft.updatedAt,
                wordFile: wordName,
              };
              filesWritten += 1;
            } catch (e) {
              errors.push({
                packTitle: p.title,
                item: wordName,
                message: e instanceof Error ? e.message : 'สร้างไฟล์ Word ไม่สำเร็จ',
              });
            }
          }
        }

        if (options.includePdf) {
          const pdfName = `${baseName}.pdf`;
          const pdfPath = path.join(packDir, pdfName);
          if (unchanged && prev.pdfFile === pdfName && fs.existsSync(pdfPath)) {
            filesSkipped += 1;
          } else {
            try {
              const buf = await renderer.renderPdf(b.draft);
              atomicWrite(pdfPath, buf);
              meta.items[key] = {
                ...meta.items[key],
                version: b.draft.version,
                updatedAt: b.draft.updatedAt,
                pdfFile: pdfName,
              };
              filesWritten += 1;
            } catch (e) {
              errors.push({
                packTitle: p.title,
                item: pdfName,
                message: e instanceof Error ? e.message : 'สร้างไฟล์ PDF ไม่สำเร็จ',
              });
            }
          }
        }
      }

      atomicWrite(metaPath, JSON.stringify(meta, null, 2));
    }
  } finally {
    await renderer.close();
  }

  return {
    targetRoot: options.targetRoot,
    baseDir,
    packsProcessed: targetPacks.length,
    filesWritten,
    filesSkipped,
    errors,
    folderPaths,
    durationMs: Date.now() - started,
    syncedAt: new Date().toISOString(),
  };
}
