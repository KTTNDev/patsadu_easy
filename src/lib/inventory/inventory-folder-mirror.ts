import 'server-only';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {buildAnnualAssetAuditXlsx} from './asset-audit-xlsx';
import {getActiveInventoryRepository} from './server-context';

export interface InventoryMirrorResult {
  targetRoot: string;
  baseDir: string;
  assetCount: number;
  filesWritten: number;
  filesSkipped: number;
  filePath: string;
  durationMs: number;
  syncedAt: string;
}

interface InventoryMirrorMeta {
  schemaVersion: 1;
  fileName?: string;
  dataHash?: string;
  updatedAt?: string;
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

export async function mirrorInventoryReportToDisk(targetRoot: string): Promise<InventoryMirrorResult> {
  const started = Date.now();
  const baseDir = path.join(targetRoot, 'คลังพัสดุและครุภัณฑ์');
  fs.mkdirSync(baseDir, {recursive: true});

  const repo = getActiveInventoryRepository();
  const record = await repo.load({bypassCache: true});
  const assets = record.data.assets ?? [];

  const now = new Date();
  const fiscalYearBE = (now.getMonth() >= 9 ? now.getFullYear() + 1 : now.getFullYear()) + 543;
  const fileName = `รายงานตรวจสอบครุภัณฑ์ประจำปี_${fiscalYearBE}.xlsx`;
  const filePath = path.join(baseDir, fileName);
  const metaPath = path.join(baseDir, '.sarabun-mirror.json');

  const dataHash = createHash('sha256')
    .update(JSON.stringify({fiscalYearBE, count: assets.length, updatedAt: record.updatedAt, version: record.version}))
    .digest('hex');

  let prevMeta: InventoryMirrorMeta = {schemaVersion: 1};
  try {
    prevMeta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as InventoryMirrorMeta;
  } catch {
    // ignore
  }

  let filesWritten = 0;
  let filesSkipped = 0;

  if (prevMeta.dataHash === dataHash && prevMeta.fileName === fileName && fs.existsSync(filePath)) {
    filesSkipped = 1;
  } else {
    const buf = await buildAnnualAssetAuditXlsx(assets, {fiscalYearBE});
    atomicWrite(filePath, buf);
    atomicWrite(
      metaPath,
      JSON.stringify({schemaVersion: 1, fileName, dataHash, updatedAt: new Date().toISOString()}, null, 2),
    );
    filesWritten = 1;
  }

  return {
    targetRoot,
    baseDir,
    assetCount: assets.filter(a => !a.isArchived).length,
    filesWritten,
    filesSkipped,
    filePath,
    durationMs: Date.now() - started,
    syncedAt: new Date().toISOString(),
  };
}
