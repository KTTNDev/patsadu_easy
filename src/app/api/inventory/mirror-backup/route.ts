import fs from 'node:fs';
import {z} from 'zod';
import {requireUser} from '@/lib/auth';
import {getSetting} from '@/lib/db';
import {localFilesRoot} from '@/lib/local-dossiers';
import {guardExportRequest, readExportJson, exportFailure, PRIVATE_HEADERS} from '@/lib/procurement/exporters/api';
import {mirrorInventoryReportToDisk} from '@/lib/inventory/inventory-folder-mirror';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const GDRIVE_DOCS_PRESET = 'G:\\My Drive\\เทศบาลตำบลฉลอง\\เอกสารสารบรรณ';

function resolveTargetFolder(): string {
  for (const key of ['cases_folder_mirror_config', 'procurement_folder_mirror_config']) {
    try {
      const raw = getSetting(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed.targetFolder === 'string' && parsed.targetFolder.trim()) {
          return parsed.targetFolder.trim();
        }
      }
    } catch {
      // ignore
    }
  }
  return fs.existsSync('G:\\My Drive') ? GDRIVE_DOCS_PRESET : localFilesRoot();
}

export async function GET() {
  try {
    await requireUser();
  } catch {
    return Response.json({error: 'กรุณาเข้าสู่ระบบใหม่'}, {status: 401, headers: PRIVATE_HEADERS});
  }
  return Response.json({targetFolder: resolveTargetFolder()}, {headers: PRIVATE_HEADERS});
}

export async function POST(request: Request) {
  try {
    await guardExportRequest(request);
    const body = z
      .object({
        action: z.literal('syncNow').default('syncNow'),
        targetFolder: z.string().trim().min(1).max(500).optional(),
      })
      .parse(await readExportJson(request));

    const result = await mirrorInventoryReportToDisk(body.targetFolder || resolveTargetFolder());
    const msg =
      result.filesWritten > 0
        ? `อัปเดตรายงานครุภัณฑ์ Excel 4 ชีต (${result.assetCount} รายการ)`
        : `รายงานครุภัณฑ์เป็นปัจจุบันแล้ว (${result.assetCount} รายการ)`;

    return Response.json({ok: true, result, message: msg}, {headers: PRIVATE_HEADERS});
  } catch (e) {
    return exportFailure(e);
  }
}
