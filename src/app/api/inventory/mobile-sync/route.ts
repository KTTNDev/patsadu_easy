import {requireUser} from '@/lib/auth';
import {PRIVATE_HEADERS} from '@/lib/procurement/exporters/api';
import {buildMobileSyncPayload} from '@/lib/inventory/mobile-service';
import {getActiveInventoryRepository} from '@/lib/inventory/server-context';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  try {
    await requireUser();
  } catch {
    return Response.json({error: 'กรุณาเข้าสู่ระบบใหม่'}, {status: 401, headers: PRIVATE_HEADERS});
  }

  try {
    const url = new URL(request.url);
    const bypassCache = url.searchParams.get('fresh') === '1';
    const repo = getActiveInventoryRepository();
    const record = await repo.load({bypassCache});
    const payload = buildMobileSyncPayload(record.data, {
      storageMode: repo.mode,
      version: record.version,
      updatedAt: record.updatedAt || new Date().toISOString(),
    });
    return Response.json(payload, {headers: PRIVATE_HEADERS});
  } catch (e) {
    return Response.json(
      {error: e instanceof Error ? e.message : 'โหลดข้อมูลคลังพัสดุไม่สำเร็จ'},
      {status: 500, headers: PRIVATE_HEADERS},
    );
  }
}
