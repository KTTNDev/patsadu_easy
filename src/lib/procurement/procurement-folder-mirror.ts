import 'server-only';
import {createHash, randomUUID} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {readAttachment} from '../attachments';
import {createSharedMirrorRenderer, runWithConcurrency} from '../shared-mirror-renderer';
import {listCoreDraftBindings} from './core/bindings';
import {listCircularCases, listCircularCoreBindings} from './circulars/storage';
import {CIRCULAR_DEFINITIONS} from './circulars/regulations';
import {sqliteRepository} from './storage/sqlite';
import {
  deriveCaseFiscalYear,
  deriveCaseMonthKey,
  formatThaiMonthYear,
} from './workspace/tracker';

export interface ProcurementMirrorOptions {
  targetRoot: string;
  includeWord: boolean;
  includePdf: boolean;
  includeExternal: boolean;
  caseId?: string;
}

export interface ProcurementMirrorResult {
  targetRoot: string;
  baseDir: string;
  casesProcessed: number;
  filesWritten: number;
  filesSkipped: number;
  errors: Array<{caseTitle: string; item: string; message: string}>;
  folderPaths: string[];
  durationMs: number;
  syncedAt: string;
}

interface MirrorMeta {
  schemaVersion: 1;
  items: Record<
    string,
    {
      version?: number;
      updatedAt?: string;
      wordFile?: string;
      pdfFile?: string;
      assetFile?: string;
      sha256?: string;
    }
  >;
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
  const tmp = `${targetPath}.${randomUUID().slice(0, 8)}.tmp`;
  try {
    fs.writeFileSync(tmp, data);
    fs.renameSync(tmp, targetPath);
  } finally {
    if (fs.existsSync(tmp)) {
      try {
        fs.unlinkSync(tmp);
      } catch {
        // ignore
      }
    }
  }
}

function readMeta(folderDir: string): MirrorMeta {
  const metaPath = path.join(folderDir, '.sarabun-proc-mirror.json');
  if (!fs.existsSync(metaPath)) return {schemaVersion: 1, items: {}};
  try {
    const parsed = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as MirrorMeta;
    if (parsed && parsed.schemaVersion === 1 && parsed.items) return parsed;
  } catch {
    // ignore
  }
  return {schemaVersion: 1, items: {}};
}

function writeMeta(folderDir: string, meta: MirrorMeta): void {
  atomicWrite(path.join(folderDir, '.sarabun-proc-mirror.json'), JSON.stringify(meta, null, 2));
}

export async function mirrorProcurementCasesToDisk(
  options: ProcurementMirrorOptions,
): Promise<ProcurementMirrorResult> {
  const startedAt = Date.now();
  const targetRoot = path.resolve(options.targetRoot.trim());
  if (!path.isAbsolute(targetRoot) || targetRoot === path.parse(targetRoot).root) {
    throw new Error('กรุณาระบุพาธโฟลเดอร์ย่อยแบบเต็ม (ไม่ใช้รากไดรฟ์โดยตรง)');
  }

  const baseDir = path.join(targetRoot, 'งานจัดซื้อจัดจ้าง');
  fs.mkdirSync(baseDir, {recursive: true});

  const allCases = sqliteRepository
    .listCases()
    .filter(
      r =>
        !r.caseInput.projectTitleShort?.trim().startsWith('[ตัวอย่าง]') &&
        r.caseInput.vendor?.id !== 'sample-vendor',
    );
  const targets = options.caseId
    ? allCases.filter(r => r.caseInput.id === options.caseId)
    : allCases;

  let casesProcessed = 0;
  let filesWritten = 0;
  let filesSkipped = 0;
  const errors: ProcurementMirrorResult['errors'] = [];
  const folderPaths: string[] = [];

  const shared = createSharedMirrorRenderer();
  try {
  for (const rec of targets) {
    const ci = rec.caseInput;
    const fy = deriveCaseFiscalYear(rec);
    const monthKey = deriveCaseMonthKey(rec);
    const monthLabel = monthKey ? formatThaiMonthYear(monthKey) : 'ไม่ระบุเดือน';
    const title = ci.projectTitleShort?.trim() || ci.purposeText?.trim() || 'งานจัดซื้อจัดจ้าง';
    const vendor = ci.vendor.shopName?.trim();
    const caseFolderName = safeSegment(vendor ? `${title} (${vendor})` : title, 80);

    const caseDir = path.join(
      baseDir,
      `ปีงบประมาณ ${fy}`,
      safeSegment(monthLabel, 40),
      caseFolderName,
    );
    fs.mkdirSync(caseDir, {recursive: true});
    casesProcessed += 1;
    folderPaths.push(caseDir);

    const meta = readMeta(caseDir);
    const totalAmount = ci.items.reduce(
      (sum, it) => sum + (Number(it.quantity) || 0) * (Number(it.unitPrice) || 0),
      0,
    );

    const tocLines: string[] = [
      `งานจัดซื้อจัดจ้าง: ${title}`,
      `ประเภท: ${ci.procurementType === 'HIRE' ? 'งานจ้าง' : ci.procurementType === 'RENT' ? 'งานเช่า' : 'งานซื้อ'}`,
      `ผู้รับจ้าง / ร้านค้า: ${vendor || 'ยังไม่ระบุ'}`,
      `วงเงินรวม: ${totalAmount.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})} บาท`,
      ...(ci.docs.laasContractNo ? [`เลขที่สัญญา: ${ci.docs.laasContractNo}`] : []),
      ...(ci.docs.egpProjectNo ? [`เลขโครงการ e-GP: ${ci.docs.egpProjectNo}`] : []),
      `อัปเดตล่าสุด: ${new Date().toLocaleString('th-TH', {timeZone: 'Asia/Bangkok'})}`,
      '------------------------------------------------------------',
    ];

    // 1. Core Drafts bound to this procurement case
    const links = listCoreDraftBindings(ci.id);
    if (links.length === 0) {
      tocLines.push('(ยังไม่ได้กดสร้างร่างเอกสาร Core ในงานนี้)');
    }

    const pendingCoreJobs: Array<() => Promise<void>> = [];
    for (const link of links) {
      if (!link.draft) continue;
      const draft = link.draft;
      const docPrefix = safeSegment(link.doc_id, 12);
      const baseName = `${docPrefix}_${safeSegment(draft.subject || `เอกสาร_${link.doc_id}`, 64)}`;
      const wordFile = `${baseName}.docx`;
      const pdfFile = `${baseName}.pdf`;
      const key = `core:${link.doc_id}`;
      const prev = meta.items[key] ?? {};
      const sameVersion = prev.version === draft.version && prev.updatedAt === draft.updatedAt;

      tocLines.push(`${link.doc_id}. ${draft.subject || 'เอกสาร'} [v${draft.version}]`);

      const needWord =
        options.includeWord &&
        !(sameVersion && prev.wordFile === wordFile && fs.existsSync(path.join(caseDir, wordFile)));
      const needPdf =
        options.includePdf &&
        !(sameVersion && prev.pdfFile === pdfFile && fs.existsSync(path.join(caseDir, pdfFile)));

      if (options.includeWord && !needWord) filesSkipped += 1;
      if (options.includePdf && !needPdf) filesSkipped += 1;

      if (needWord || needPdf) {
        pendingCoreJobs.push(async () => {
          try {
            await Promise.all([
              needWord
                ? shared.renderWord(draft).then(bytes => {
                    const wordPath = path.join(caseDir, wordFile);
                    atomicWrite(wordPath, Buffer.from(bytes));
                    filesWritten += 1;
                    if (prev.wordFile && prev.wordFile !== wordFile) {
                      const oldWord = path.join(caseDir, prev.wordFile);
                      if (fs.existsSync(oldWord)) {
                        try {
                          fs.unlinkSync(oldWord);
                        } catch {
                          // ignore
                        }
                      }
                    }
                  })
                : Promise.resolve(),
              needPdf
                ? shared.renderPdf(draft).then(bytes => {
                    const pdfPath = path.join(caseDir, pdfFile);
                    atomicWrite(pdfPath, Buffer.from(bytes));
                    filesWritten += 1;
                    if (prev.pdfFile && prev.pdfFile !== pdfFile) {
                      const oldPdf = path.join(caseDir, prev.pdfFile);
                      if (fs.existsSync(oldPdf)) {
                        try {
                          fs.unlinkSync(oldPdf);
                        } catch {
                          // ignore
                        }
                      }
                    }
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
              caseTitle: title,
              item: `เอกสาร ${link.doc_id}`,
              message: err instanceof Error ? err.message : 'ส่งออกเอกสารไม่สำเร็จ',
            });
          }
        });
      } else {
        meta.items[key] = {
          version: draft.version,
          updatedAt: draft.updatedAt,
          wordFile: options.includeWord ? wordFile : prev.wordFile,
          pdfFile: options.includePdf ? pdfFile : prev.pdfFile,
        };
      }
    }
    await runWithConcurrency(pendingCoreJobs, 3, job => job());

    // 2. Uploaded External Files (quotations, invoices, SME certs, e-LAAS PDFs)
    if (options.includeExternal && rec.externalFiles.length > 0) {
      const extDir = path.join(caseDir, 'ไฟล์แนบและหลักฐาน');
      fs.mkdirSync(extDir, {recursive: true});
      tocLines.push('', '--- ไฟล์แนบและหลักฐาน ---');

      for (const ef of rec.externalFiles) {
        try {
          const att = readAttachment(ef.id);
          if (!att?.file) continue;
          const buf = Buffer.from(att.file);
          const ext = path.extname(ef.originalName || ef.name || '.pdf') || '.pdf';
          const label = ef.label?.trim() || path.basename(ef.originalName || ef.name, ext);
          const assetFile = `${safeSegment(ef.slotId, 12)}_${safeSegment(label, 60)}${ext}`;
          const assetPath = path.join(extDir, assetFile);
          const sha = createHash('sha256').update(buf).digest('hex');
          const key = `ext:${ef.id}`;
          const prev = meta.items[key] ?? {};

          tocLines.push(`[${ef.slotId}] ${label}${ext}`);

          if (prev.sha256 === sha && prev.assetFile === assetFile && fs.existsSync(assetPath)) {
            filesSkipped += 1;
          } else {
            atomicWrite(assetPath, buf);
            filesWritten += 1;
          }
          meta.items[key] = {assetFile, sha256: sha};
        } catch (err) {
          errors.push({
            caseTitle: title,
            item: `ไฟล์แนบ ${ef.slotId}`,
            message: err instanceof Error ? err.message : 'คัดลอกไฟล์แนบไม่สำเร็จ',
          });
        }
      }
    }

    atomicWrite(path.join(caseDir, '00_สารบัญงานจัดซื้อจัดจ้าง.txt'), tocLines.join('\r\n') + '\r\n');
    writeMeta(caseDir, meta);
  }

  // 3. Circular Procurement Cases (ว 804 / ว 119 ตาราง 1 / ว 119 ตาราง 2)
  const circularCases = listCircularCases().filter(
    c => !options.caseId || c.caseInput.id === options.caseId,
  );
  if (circularCases.length > 0) {
    const circRoot = path.join(baseDir, 'หนังสือเวียน ว804-ว119');
    fs.mkdirSync(circRoot, {recursive: true});

    for (const c of circularCases) {
      const ci = c.caseInput;
      const def = CIRCULAR_DEFINITIONS[ci.circularType];
      const title = ci.title.trim() || ci.id;
      const folderName = safeSegment(`${def.shortCode}_${title}`, 88);
      const caseDir = path.join(circRoot, folderName);
      fs.mkdirSync(caseDir, {recursive: true});
      folderPaths.push(caseDir);
      casesProcessed += 1;

      const meta = readMeta(caseDir);
      const bindings = listCircularCoreBindings(ci.id);
      const pendingCircJobs: Array<() => Promise<void>> = [];

      for (const b of bindings) {
        const draft = b.draft;
        if (!draft) continue;
        const baseName = safeSegment(`${b.doc_id}_${draft.subject || b.doc_id}`, 80);
        const wordFile = `${baseName}.docx`;
        const pdfFile = `${baseName}.pdf`;
        const wordPath = path.join(caseDir, wordFile);
        const pdfPath = path.join(caseDir, pdfFile);
        const key = `circ:${b.doc_id}:${draft.id}`;
        const prev = meta.items[key] ?? {};
        const same = prev.version === draft.version && prev.updatedAt === draft.updatedAt;

        const needWord = options.includeWord && !(same && prev.wordFile === wordFile && fs.existsSync(wordPath));
        const needPdf = options.includePdf && !(same && prev.pdfFile === pdfFile && fs.existsSync(pdfPath));
        if (options.includeWord && !needWord) filesSkipped += 1;
        if (options.includePdf && !needPdf) filesSkipped += 1;

        if (needWord || needPdf) {
          pendingCircJobs.push(async () => {
            try {
              await Promise.all([
                needWord
                  ? shared.renderWord(draft).then(buf => {
                      atomicWrite(wordPath, buf);
                      filesWritten += 1;
                    })
                  : Promise.resolve(),
                needPdf
                  ? shared.renderPdf(draft).then(buf => {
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
                caseTitle: title,
                item: `หนังสือเวียน ${b.doc_id}`,
                message: err instanceof Error ? err.message : 'ส่งออกเอกสารหนังสือเวียนไม่สำเร็จ',
              });
            }
          });
        }
      }
      await runWithConcurrency(pendingCircJobs, 3, job => job());
      writeMeta(caseDir, meta);
    }
  }
  } finally {
    await shared.close();
  }

  return {
    targetRoot,
    baseDir,
    casesProcessed,
    filesWritten,
    filesSkipped,
    errors,
    folderPaths,
    durationMs: Date.now() - startedAt,
    syncedAt: new Date().toISOString(),
  };
}
