import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {z} from 'zod';
import {requireUser} from '@/lib/auth';
import {db, getSetting, setSetting} from '@/lib/db';
import {PRIVATE_HEADERS} from '@/lib/procurement/exporters/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SETTING_KEY = 'sqlite_drive_pc_backup';
const DEFAULT_GDRIVE_ROOT = 'G:\\My Drive';
const DEFAULT_SUGGESTED_FOLDER = 'G:\\My Drive\\เทศบาลตำบลฉลอง\\สำรองฐานข้อมูลสารบรรณ';

const ConfigSchema = z.object({
  targetFolder: z.string().trim().max(500).default(''),
  autoDaily: z.boolean().default(true),
  keepCount: z.coerce.number().int().min(1).max(60).default(14),
  lastBackupAt: z.string().optional(),
  lastBackupFile: z.string().optional(),
  lastBackupBytes: z.number().optional(),
  lastError: z.string().optional(),
});

type BackupConfig = z.infer<typeof ConfigSchema>;

function loadConfig(): BackupConfig {
  try {
    const raw = getSetting(SETTING_KEY);
    if (raw) return ConfigSchema.parse(JSON.parse(raw));
  } catch {
    // fall back to default
  }
  const hasGDrive = fs.existsSync(DEFAULT_GDRIVE_ROOT);
  return ConfigSchema.parse({
    targetFolder: hasGDrive ? DEFAULT_SUGGESTED_FOLDER : '',
    autoDaily: true,
    keepCount: 14,
  });
}

function saveConfig(cfg: BackupConfig): void {
  setSetting(SETTING_KEY, JSON.stringify(cfg));
}

function resolveLiveDbPath(): string {
  return process.env.DATABASE_PATH?.trim() || path.join(process.cwd(), 'data', 'sarabun.sqlite');
}

function bangkokDateStamp(d = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {timeZone: 'Asia/Bangkok'}).format(d);
}

function bangkokFileStamp(d = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find(p => p.type === t)?.value ?? '00';
  return `${get('year')}-${get('month')}-${get('day')}_${get('hour')}${get('minute')}${get('second')}`;
}

function listBackups(folder: string): Array<{name: string; bytes: number; modifiedAt: string}> {
  if (!folder || !fs.existsSync(folder)) return [];
  try {
    return fs
      .readdirSync(folder)
      .filter(name => /^sarabun-backup-.*\.sqlite$/i.test(name))
      .map(name => {
        const stat = fs.statSync(path.join(folder, name));
        return {name, bytes: stat.size, modifiedAt: stat.mtime.toISOString()};
      })
      .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
  } catch {
    return [];
  }
}

function checkFolderReachable(folder: string): boolean {
  if (!folder) return false;
  try {
    if (fs.existsSync(folder)) return fs.statSync(folder).isDirectory();
    // Check if drive root or parent exists so we can create the subfolder
    const parsed = path.parse(folder);
    return Boolean(parsed.root && fs.existsSync(parsed.root));
  } catch {
    return false;
  }
}

function runSafeSnapshot(cfg: BackupConfig): {
  fileName: string;
  fullPath: string;
  bytes: number;
  pruned: number;
} {
  if (!cfg.targetFolder) {
    throw new Error('กรุณาระบุโฟลเดอร์ปลายทางบน Google Drive PC ก่อนสำรองข้อมูล');
  }

  const livePath = path.resolve(resolveLiveDbPath());
  const targetDir = path.resolve(cfg.targetFolder);
  if (path.dirname(livePath).toLowerCase() === targetDir.toLowerCase()) {
    throw new Error('โฟลเดอร์สำรองต้องแยกจากโฟลเดอร์ฐานข้อมูลหลัก');
  }

  fs.mkdirSync(targetDir, {recursive: true});

  // 1. VACUUM INTO a local temp file first (100% atomic, merges WAL cleanly without locking target Drive)
  const stamp = bangkokFileStamp();
  const fileName = `sarabun-backup-${stamp}.sqlite`;
  const tempPath = path.join(os.tmpdir(), `sarabun-vacuum-${Date.now()}.sqlite`);
  if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);

  const escapedTemp = tempPath.replace(/'/g, "''");
  try {
    db().exec(`VACUUM INTO '${escapedTemp}'`);
    const bytes = fs.statSync(tempPath).size;
    if (bytes < 4096) throw new Error('ไฟล์สำรองมีขนาดผิดปกติ');

    // 2. Copy finished single-file snapshot into Google Drive PC folder
    const destPath = path.join(targetDir, fileName);
    fs.copyFileSync(tempPath, destPath);

    // 3. Prune backups older than keepCount
    let pruned = 0;
    const all = listBackups(targetDir);
    if (all.length > cfg.keepCount) {
      for (const old of all.slice(cfg.keepCount)) {
        try {
          fs.unlinkSync(path.join(targetDir, old.name));
          pruned++;
        } catch {
          // non-fatal
        }
      }
    }

    return {fileName, fullPath: destPath, bytes, pruned};
  } finally {
    try {
      if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
    } catch {
      // ignore cleanup error
    }
  }
}

function buildPayload(cfg: BackupConfig) {
  const todayStamp = bangkokDateStamp();
  const lastDay = cfg.lastBackupAt ? bangkokDateStamp(new Date(cfg.lastBackupAt)) : '';
  return {
    config: cfg,
    liveDbPath: resolveLiveDbPath(),
    folderReachable: checkFolderReachable(cfg.targetFolder),
    backups: listBackups(cfg.targetFolder).slice(0, 15),
    backedUpToday: lastDay === todayStamp,
  };
}

export async function GET() {
  try {
    await requireUser();
  } catch {
    return Response.json({error: 'กรุณาเข้าสู่ระบบใหม่'}, {status: 401, headers: PRIVATE_HEADERS});
  }
  const cfg = loadConfig();
  return Response.json(buildPayload(cfg), {headers: PRIVATE_HEADERS});
}

const PostSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('saveConfig'),
    targetFolder: z.string().trim().max(500),
    autoDaily: z.boolean(),
    keepCount: z.coerce.number().int().min(1).max(60),
  }),
  z.object({
    action: z.literal('backupNow'),
    targetFolder: z.string().trim().max(500).optional(),
    autoDaily: z.boolean().optional(),
    keepCount: z.coerce.number().int().min(1).max(60).optional(),
  }),
  z.object({
    action: z.literal('autoCheck'),
  }),
]);

export async function POST(request: Request) {
  try {
    await requireUser();
  } catch {
    return Response.json({error: 'กรุณาเข้าสู่ระบบใหม่'}, {status: 401, headers: PRIVATE_HEADERS});
  }

  try {
    const body = PostSchema.parse(await request.json());
    const current = loadConfig();

    if (body.action === 'saveConfig') {
      const next: BackupConfig = {
        ...current,
        targetFolder: body.targetFolder,
        autoDaily: body.autoDaily,
        keepCount: body.keepCount,
        lastError: '',
      };
      saveConfig(next);
      return Response.json({...buildPayload(next), message: 'บันทึกการตั้งค่าสำรองข้อมูลแล้ว'}, {headers: PRIVATE_HEADERS});
    }

    if (body.action === 'autoCheck') {
      const todayStamp = bangkokDateStamp();
      const lastDay = current.lastBackupAt ? bangkokDateStamp(new Date(current.lastBackupAt)) : '';
      if (!current.autoDaily || !current.targetFolder || lastDay === todayStamp) {
        return Response.json({...buildPayload(current), skipped: true}, {headers: PRIVATE_HEADERS});
      }
      if (!checkFolderReachable(current.targetFolder)) {
        return Response.json({...buildPayload(current), skipped: true}, {headers: PRIVATE_HEADERS});
      }
      const res = runSafeSnapshot(current);
      const next: BackupConfig = {
        ...current,
        lastBackupAt: new Date().toISOString(),
        lastBackupFile: res.fileName,
        lastBackupBytes: res.bytes,
        lastError: '',
      };
      saveConfig(next);
      return Response.json(
        {...buildPayload(next), skipped: false, message: `สำรองฐานข้อมูลอัตโนมัติแล้ว (${res.fileName})`},
        {headers: PRIVATE_HEADERS},
      );
    }

    // backupNow
    const merged: BackupConfig = {
      ...current,
      ...(body.targetFolder !== undefined ? {targetFolder: body.targetFolder} : {}),
      ...(body.autoDaily !== undefined ? {autoDaily: body.autoDaily} : {}),
      ...(body.keepCount !== undefined ? {keepCount: body.keepCount} : {}),
    };
    const res = runSafeSnapshot(merged);
    const next: BackupConfig = {
      ...merged,
      lastBackupAt: new Date().toISOString(),
      lastBackupFile: res.fileName,
      lastBackupBytes: res.bytes,
      lastError: '',
    };
    saveConfig(next);
    const mb = (res.bytes / (1024 * 1024)).toFixed(2);
    return Response.json(
      {
        ...buildPayload(next),
        message: `สำรองฐานข้อมูลสำเร็จ: ${res.fileName} (${mb} MB)${res.pruned > 0 ? ` · ลบไฟล์เก่า ${res.pruned} ไฟล์` : ''}`,
      },
      {headers: PRIVATE_HEADERS},
    );
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'สำรองฐานข้อมูลไม่สำเร็จ';
    const current = loadConfig();
    saveConfig({...current, lastError: msg});
    return Response.json({error: msg}, {status: 400, headers: PRIVATE_HEADERS});
  }
}
