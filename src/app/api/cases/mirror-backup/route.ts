import fs from 'node:fs';
import {z} from 'zod';
import {requireUser} from '@/lib/auth';
import {getSetting, setSetting} from '@/lib/db';
import {localFilesRoot} from '@/lib/local-dossiers';
import {mirrorCaseFoldersToDisk} from '@/lib/cases/case-folder-mirror';
import {sqliteCaseRepository} from '@/lib/cases/server-context';
import {PRIVATE_HEADERS} from '@/lib/procurement/exporters/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CONFIG_KEY = 'case_folder_mirror_config';
const GDRIVE_DOCS_PRESET = 'G:\\My Drive\\เทศบาลตำบลฉลอง\\เอกสารสารบรรณ';

const ConfigSchema = z.object({
  targetFolder: z.string().trim().max(500).default(''),
  includeWord: z.boolean().default(true),
  includePdf: z.boolean().default(true),
  includeExternal: z.boolean().default(true),
  lastSyncedAt: z.string().optional(),
  lastSummary: z.string().optional(),
});

type MirrorConfig = z.infer<typeof ConfigSchema>;

function loadConfig(): MirrorConfig {
  try {
    const raw = getSetting(CONFIG_KEY);
    if (raw) return ConfigSchema.parse(JSON.parse(raw));
  } catch {
    // ignore
  }
  const hasGDrive = fs.existsSync('G:\\My Drive');
  return ConfigSchema.parse({
    targetFolder: hasGDrive ? GDRIVE_DOCS_PRESET : localFilesRoot(),
    includeWord: true,
    includePdf: true,
    includeExternal: true,
  });
}

function saveConfig(cfg: MirrorConfig): void {
  setSetting(CONFIG_KEY, JSON.stringify(cfg));
}

function buildStatus(cfg: MirrorConfig) {
  const folders = sqliteCaseRepository.load().data.folders ?? [];
  return {
    config: cfg,
    localDefault: localFilesRoot(),
    gdrivePreset: GDRIVE_DOCS_PRESET,
    folderCount: folders.length,
    subFolderCount: folders.filter(f => Boolean(f.parentFolderId)).length,
  };
}

export async function GET() {
  try {
    await requireUser();
  } catch {
    return Response.json({error: 'กรุณาเข้าสู่ระบบใหม่'}, {status: 401, headers: PRIVATE_HEADERS});
  }
  return Response.json(buildStatus(loadConfig()), {headers: PRIVATE_HEADERS});
}

const PostSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('saveConfig'),
    targetFolder: z.string().trim().min(1).max(500),
    includeWord: z.boolean(),
    includePdf: z.boolean(),
    includeExternal: z.boolean(),
  }),
  z.object({
    action: z.literal('syncNow'),
    targetFolder: z.string().trim().min(1).max(500).optional(),
    includeWord: z.boolean().optional(),
    includePdf: z.boolean().optional(),
    includeExternal: z.boolean().optional(),
    folderId: z.string().trim().min(1).max(120).optional(),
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
      const next: MirrorConfig = {
        ...current,
        targetFolder: body.targetFolder,
        includeWord: body.includeWord,
        includePdf: body.includePdf,
        includeExternal: body.includeExternal,
      };
      saveConfig(next);
      return Response.json(
        {...buildStatus(next), message: 'บันทึกการตั้งค่าโฟลเดอร์สำรองแฟ้มงานแล้ว'},
        {headers: PRIVATE_HEADERS},
      );
    }

    const merged: MirrorConfig = {
      ...current,
      targetFolder: body.targetFolder || current.targetFolder,
      includeWord: body.includeWord ?? current.includeWord,
      includePdf: body.includePdf ?? current.includePdf,
      includeExternal: body.includeExternal ?? current.includeExternal,
    };

    if (!merged.targetFolder) {
      throw new Error('กรุณาระบุโฟลเดอร์ปลายทางก่อนเริ่มสำรองแฟ้มงาน');
    }

    const result = await mirrorCaseFoldersToDisk({
      targetRoot: merged.targetFolder,
      includeWord: merged.includeWord,
      includePdf: merged.includePdf,
      includeExternal: merged.includeExternal,
      folderId: body.folderId,
    });

    const summary = `ซิงก์แล้ว ${result.foldersProcessed} แฟ้ม · เขียนใหม่ ${result.filesWritten} ไฟล์ · คงเดิม ${result.filesSkipped} ไฟล์${result.errors.length ? ` · พบปัญหา ${result.errors.length}` : ''}`;
    const next: MirrorConfig = {
      ...merged,
      lastSyncedAt: result.syncedAt,
      lastSummary: summary,
    };
    saveConfig(next);

    return Response.json(
      {
        ...buildStatus(next),
        result,
        message: summary,
      },
      {headers: PRIVATE_HEADERS},
    );
  } catch (e) {
    return Response.json(
      {error: e instanceof Error ? e.message : 'สำรองโฟลเดอร์แฟ้มงานไม่สำเร็จ'},
      {status: 400, headers: PRIVATE_HEADERS},
    );
  }
}
