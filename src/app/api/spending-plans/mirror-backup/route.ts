import fs from 'node:fs';
import {z} from 'zod';
import {requireUser} from '@/lib/auth';
import {getSetting} from '@/lib/db';
import {localFilesRoot} from '@/lib/local-dossiers';
import {
  guardExportRequest,
  readExportJson,
  exportFailure,
  PRIVATE_HEADERS,
} from '@/lib/procurement/exporters/api';
import {mirrorSpendingPlansToDisk} from '@/lib/spending-plans/mirror-backup';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const GDRIVE_DOCS_PRESET = 'G:\\My Drive\\เทศบาลตำบลฉลอง\\เอกสารสารบรรณ';

function resolveMirrorTargetFolder(): {targetFolder: string; includeWord: boolean; includePdf: boolean} {
  for (const key of ['cases_folder_mirror_config', 'procurement_folder_mirror_config']) {
    try {
      const raw = getSetting(key);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed.targetFolder === 'string' && parsed.targetFolder.trim()) {
          return {
            targetFolder: parsed.targetFolder.trim(),
            includeWord: parsed.includeWord !== false,
            includePdf: parsed.includePdf !== false,
          };
        }
      }
    } catch {
      // ignore
    }
  }
  const hasGDrive = fs.existsSync('G:\\My Drive');
  return {
    targetFolder: hasGDrive ? GDRIVE_DOCS_PRESET : localFilesRoot(),
    includeWord: true,
    includePdf: true,
  };
}

export async function GET() {
  try {
    await requireUser();
  } catch {
    return Response.json({error: 'กรุณาเข้าสู่ระบบใหม่'}, {status: 401, headers: PRIVATE_HEADERS});
  }
  return Response.json({config: resolveMirrorTargetFolder()}, {headers: PRIVATE_HEADERS});
}

export async function POST(request: Request) {
  try {
    await guardExportRequest(request);
    const body = z
      .object({
        action: z.literal('syncNow').default('syncNow'),
        planId: z.string().trim().min(1).max(200).optional(),
        targetFolder: z.string().trim().min(1).max(500).optional(),
        includeWord: z.boolean().optional(),
        includePdf: z.boolean().optional(),
      })
      .parse(await readExportJson(request));

    const resolved = resolveMirrorTargetFolder();
    const targetRoot = body.targetFolder || resolved.targetFolder;
    const includeWord = body.includeWord ?? resolved.includeWord;
    const includePdf = body.includePdf ?? resolved.includePdf;

    const result = await mirrorSpendingPlansToDisk({
      targetRoot,
      includeWord,
      includePdf,
      planId: body.planId,
    });

    const msg =
      result.plansProcessed === 0
        ? 'ยังไม่มีรายงานแผนการใช้จ่ายเงินรวม'
        : `ซิงก์ ${result.plansProcessed} ไตรมาส (สร้างใหม่ ${result.filesWritten} ไฟล์ · คงเดิม ${result.filesSkipped} ไฟล์)`;

    return Response.json({ok: true, result, message: msg}, {headers: PRIVATE_HEADERS});
  } catch (e) {
    return exportFailure(e);
  }
}
