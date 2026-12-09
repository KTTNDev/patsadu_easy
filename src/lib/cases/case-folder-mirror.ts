import 'server-only';
import {createHash, randomUUID} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {readAttachment} from '../attachments';
import {db, readDraft} from '../db';
import {createSharedMirrorRenderer, runWithConcurrency} from '../shared-mirror-renderer';
import {sqliteCaseRepository} from './server-context';
import type {CaseFolder, CaseItem} from './types';

export interface CaseMirrorOptions {
  targetRoot: string;
  includeWord: boolean;
  includePdf: boolean;
  includeExternal: boolean;
  /** Optional single folderId (includes its descendants if it is a parent folder) */
  folderId?: string;
}

export interface CaseMirrorResult {
  targetRoot: string;
  baseDir: string;
  foldersProcessed: number;
  filesWritten: number;
  filesSkipped: number;
  errors: Array<{folder: string; item: string; message: string}>;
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
        // ignore cleanup error
      }
    }
  }
}

function readMeta(folderDir: string): MirrorMeta {
  const metaPath = path.join(folderDir, '.sarabun-case-mirror.json');
  if (!fs.existsSync(metaPath)) return {schemaVersion: 1, items: {}};
  try {
    const parsed = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as MirrorMeta;
    if (parsed && parsed.schemaVersion === 1 && parsed.items) return parsed;
  } catch {
    // ignore corrupt meta
  }
  return {schemaVersion: 1, items: {}};
}

function writeMeta(folderDir: string, meta: MirrorMeta): void {
  const metaPath = path.join(folderDir, '.sarabun-case-mirror.json');
  atomicWrite(metaPath, JSON.stringify(meta, null, 2));
}

function buildHierarchySegments(
  folder: CaseFolder,
  folderMap: Map<string, CaseFolder>,
): {fiscalYearBE: number; segments: string[]} {
  const chain: CaseFolder[] = [];
  const visited = new Set<string>();
  let curr: CaseFolder | undefined = folder;
  while (curr && !visited.has(curr.id)) {
    visited.add(curr.id);
    chain.unshift(curr);
    curr = curr.parentFolderId ? folderMap.get(curr.parentFolderId) : undefined;
  }
  const root = chain[0] || folder;
  return {
    fiscalYearBE: root.fiscalYearBE,
    segments: chain.map(f => safeSegment(f.title, 72)),
  };
}

function sortFolderItems(folder: CaseFolder): CaseItem[] {
  const stageRank = new Map<string, number>();
  [...folder.stages]
    .sort((a, b) => a.order - b.order)
    .forEach((s, idx) => stageRank.set(s.id, idx));

  return [...folder.items].sort((a, b) => {
    const sa = stageRank.get(a.stageId) ?? 999;
    const sb = stageRank.get(b.stageId) ?? 999;
    if (sa !== sb) return sa - sb;
    return a.order - b.order;
  });
}

function collectTargetFolders(allFolders: CaseFolder[], rootFolderId?: string): CaseFolder[] {
  if (!rootFolderId) return allFolders;
  const selectedIds = new Set<string>([rootFolderId]);
  let added = true;
  while (added) {
    added = false;
    for (const f of allFolders) {
      if (f.parentFolderId && selectedIds.has(f.parentFolderId) && !selectedIds.has(f.id)) {
        selectedIds.add(f.id);
        added = true;
      }
    }
  }
  return allFolders.filter(f => selectedIds.has(f.id));
}

export async function mirrorCaseFoldersToDisk(
  options: CaseMirrorOptions,
): Promise<CaseMirrorResult> {
  const startedAt = Date.now();
  const targetRoot = path.resolve(options.targetRoot.trim());
  if (!path.isAbsolute(targetRoot) || targetRoot === path.parse(targetRoot).root) {
    throw new Error('กรุณาระบุพาธโฟลเดอร์ย่อยแบบเต็ม (ไม่ใช้รากไดรฟ์โดยตรง)');
  }

  const baseDir = path.join(targetRoot, 'แฟ้มงานสารบรรณ');
  fs.mkdirSync(baseDir, {recursive: true});

  const state = sqliteCaseRepository.load().data;
  const allFolders = state.folders ?? [];
  const folderMap = new Map<string, CaseFolder>(allFolders.map(f => [f.id, f]));
  const targets = collectTargetFolders(allFolders, options.folderId);

  let foldersProcessed = 0;
  let filesWritten = 0;
  let filesSkipped = 0;
  const errors: CaseMirrorResult['errors'] = [];
  const folderPaths: string[] = [];
  const c = db();

  const shared = createSharedMirrorRenderer();
  try {
  for (const folder of targets) {
    const {fiscalYearBE, segments} = buildHierarchySegments(folder, folderMap);
    const folderDir = path.join(baseDir, `ปีงบประมาณ ${fiscalYearBE}`, ...segments);
    fs.mkdirSync(folderDir, {recursive: true});
    foldersProcessed += 1;
    folderPaths.push(folderDir);

    const meta = readMeta(folderDir);
    const orderedItems = sortFolderItems(folder);
    const tocLines: string[] = [
      `แฟ้มงาน: ${folder.title}`,
      `ปีงบประมาณ: ${fiscalYearBE}`,
      `อัปเดตล่าสุด: ${new Date().toLocaleString('th-TH', {timeZone: 'Asia/Bangkok'})}`,
      '------------------------------------------------------------',
    ];

    const pendingCoreJobs: Array<() => Promise<void>> = [];
    for (let idx = 0; idx < orderedItems.length; idx++) {
      const item = orderedItems[idx]!;
      const numPrefix = String(idx + 1).padStart(2, '0');
      const prev = meta.items[item.id] ?? {};

      try {
        if (item.kind === 'CORE_DOCUMENT') {
          let draft;
          try {
            draft = readDraft(item.documentId);
          } catch {
            errors.push({
              folder: folder.title,
              item: `#${numPrefix} (${item.documentId})`,
              message: 'ไม่พบร่างเอกสารในระบบ หรือถูกย้ายเข้าถังขยะแล้ว',
            });
            continue;
          }

          const baseName = `${numPrefix}_${safeSegment(draft.subject || 'เอกสารราชการ', 64)}`;
          const wordFile = `${baseName}.docx`;
          const pdfFile = `${baseName}.pdf`;
          const sameVersion =
            prev.version === draft.version && prev.updatedAt === draft.updatedAt;

          tocLines.push(`${numPrefix}. ${draft.subject || 'เอกสารราชการ'} [เอกสาร Core v${draft.version}]`);

          const needWord =
            options.includeWord &&
            !(sameVersion && prev.wordFile === wordFile && fs.existsSync(path.join(folderDir, wordFile)));
          const needPdf =
            options.includePdf &&
            !(sameVersion && prev.pdfFile === pdfFile && fs.existsSync(path.join(folderDir, pdfFile)));

          if (options.includeWord && !needWord) filesSkipped += 1;
          if (options.includePdf && !needPdf) filesSkipped += 1;

          if (needWord || needPdf) {
            pendingCoreJobs.push(async () => {
              try {
                await Promise.all([
                  needWord
                    ? shared.renderWord(draft).then(bytes => {
                        const wordPath = path.join(folderDir, wordFile);
                        atomicWrite(wordPath, Buffer.from(bytes));
                        filesWritten += 1;
                        if (prev.wordFile && prev.wordFile !== wordFile) {
                          const oldWord = path.join(folderDir, prev.wordFile);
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
                        const pdfPath = path.join(folderDir, pdfFile);
                        atomicWrite(pdfPath, Buffer.from(bytes));
                        filesWritten += 1;
                        if (prev.pdfFile && prev.pdfFile !== pdfFile) {
                          const oldPdf = path.join(folderDir, prev.pdfFile);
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
                meta.items[item.id] = {
                  version: draft.version,
                  updatedAt: draft.updatedAt,
                  wordFile: options.includeWord ? wordFile : prev.wordFile,
                  pdfFile: options.includePdf ? pdfFile : prev.pdfFile,
                };
              } catch (err) {
                errors.push({
                  folder: folder.title,
                  item: `#${numPrefix} ${draft.subject || ''}`.trim(),
                  message: err instanceof Error ? err.message : 'ส่งออกเอกสารไม่สำเร็จ',
                });
              }
            });
          } else {
            meta.items[item.id] = {
              version: draft.version,
              updatedAt: draft.updatedAt,
              wordFile: options.includeWord ? wordFile : prev.wordFile,
              pdfFile: options.includePdf ? pdfFile : prev.pdfFile,
            };
          }
        } else if (item.kind === 'EXTERNAL_FILE_SLOT' && options.includeExternal) {
          tocLines.push(`${numPrefix}. ${item.title} [ไฟล์แนบภายนอก]`);
          if (!item.attachmentId) continue;

          const att = readAttachment(item.attachmentId);
          if (!att?.file) continue;
          const buf = Buffer.from(att.file);
          const ext = path.extname(att.name || '.pdf') || '.pdf';
          const assetFile = `${numPrefix}_${safeSegment(item.title || att.name, 64)}${ext}`;
          const assetPath = path.join(folderDir, assetFile);
          const sha = createHash('sha256').update(buf).digest('hex');

          if (prev.sha256 === sha && prev.assetFile === assetFile && fs.existsSync(assetPath)) {
            filesSkipped += 1;
          } else {
            atomicWrite(assetPath, buf);
            filesWritten += 1;
          }
          meta.items[item.id] = {assetFile, sha256: sha};
        } else if (
          item.kind === 'LINKED_MODULE_REF' &&
          item.targetModule === 'LEGAL_DOCUMENT' &&
          options.includeExternal
        ) {
          const row = c
            .prepare('SELECT data, file, file_name FROM legal_library WHERE id = ?')
            .get(item.targetId) as
            | {data?: string; file?: Uint8Array | null; file_name?: string | null}
            | undefined;
          const lawData = row?.data ? (JSON.parse(String(row.data)) as {title?: string}) : null;
          const title = item.title || lawData?.title || 'ระเบียบอ้างอิง';
          tocLines.push(`${numPrefix}. ${title} [คลังกฎหมาย]`);
          if (!row?.file) continue;

          const buf = Buffer.from(row.file);
          const ext = path.extname(row.file_name || '.pdf') || '.pdf';
          const assetFile = `${numPrefix}_${safeSegment(title, 64)}${ext}`;
          const assetPath = path.join(folderDir, assetFile);
          const sha = createHash('sha256').update(buf).digest('hex');

          if (prev.sha256 === sha && prev.assetFile === assetFile && fs.existsSync(assetPath)) {
            filesSkipped += 1;
          } else {
            atomicWrite(assetPath, buf);
            filesWritten += 1;
          }
          meta.items[item.id] = {assetFile, sha256: sha};
        }
      } catch (err) {
        errors.push({
          folder: folder.title,
          item: `#${numPrefix}`,
          message: err instanceof Error ? err.message : 'ส่งออกไฟล์ไม่สำเร็จ',
        });
      }
    }

    await runWithConcurrency(pendingCoreJobs, 3, job => job());
    atomicWrite(path.join(folderDir, '00_สารบัญแฟ้มงาน.txt'), tocLines.join('\r\n') + '\r\n');
    writeMeta(folderDir, meta);
  }
  } finally {
    await shared.close();
  }

  return {
    targetRoot,
    baseDir,
    foldersProcessed,
    filesWritten,
    filesSkipped,
    errors,
    folderPaths,
    durationMs: Date.now() - startedAt,
    syncedAt: new Date().toISOString(),
  };
}
