import {
  exportFailure,
  guardExportRequest,
  PRIVATE_HEADERS,
  readExportJson,
} from '@/lib/procurement/exporters/api';
import {buildMobileSyncPayload} from '@/lib/inventory/mobile-service';
import {OptWsAgencyMetaSchema} from '@/lib/inventory/schema';
import {recordInventoryAudit, resolveActorFromRequest} from '@/lib/inventory/security-service';
import {
  getActiveInventoryRepository,
  resolveInventoryContext,
} from '@/lib/inventory/server-context';
import {resolveOptWsAgencyMeta} from '@/lib/inventory/templates/build-forms';

export const runtime = 'nodejs';

export async function GET() {
  try {
    const repo = getActiveInventoryRepository();
    const record = await repo.load();
    const ctx = resolveInventoryContext();
    const settings = resolveOptWsAgencyMeta(record.data, ctx);
    return Response.json({settings}, {headers: PRIVATE_HEADERS});
  } catch (e) {
    return exportFailure(e);
  }
}

export async function PATCH(request: Request) {
  try {
    await guardExportRequest(request);
    const actor = await resolveActorFromRequest(request);
    if (actor.role !== 'ADMIN') {
      return Response.json(
        {error: 'เฉพาะผู้ดูแลระบบ (ADMIN) เท่านั้นที่สามารถแก้ไขหัวแบบฟอร์มและผู้ลงนามได้'},
        {status: 403, headers: PRIVATE_HEADERS},
      );
    }
    const body = await readExportJson(request);
    const parsed = OptWsAgencyMetaSchema.partial().parse(body);
    const repo = getActiveInventoryRepository();
    const ctx = resolveInventoryContext();
    const record = await repo.update(state => {
      const current = resolveOptWsAgencyMeta(state, ctx);
      return {
        ...state,
        reportSettings: OptWsAgencyMetaSchema.parse({...current, ...parsed}),
      };
    });
    await recordInventoryAudit(request, {
      action: 'UPDATE',
      entityType: 'SETTINGS',
      entityId: 'reportSettings',
      summary: 'อัปเดตข้อมูลหัวแบบฟอร์มและผู้ลงนาม 4 ตำแหน่ง อปท.',
    });
    return Response.json(
      {
        settings: resolveOptWsAgencyMeta(record.data, ctx),
        sync: buildMobileSyncPayload(record.data, {
          storageMode: repo.mode,
          version: record.version,
          updatedAt: record.updatedAt,
        }),
      },
      {headers: PRIVATE_HEADERS},
    );
  } catch (e) {
    return exportFailure(e);
  }
}
