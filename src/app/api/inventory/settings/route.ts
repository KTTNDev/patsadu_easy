import {
  exportFailure,
  guardExportRequest,
  PRIVATE_HEADERS,
  readExportJson,
} from '@/lib/procurement/exporters/api';
import {buildMobileSyncPayload} from '@/lib/inventory/mobile-service';
import {OptWsAgencyMetaSchema} from '@/lib/inventory/schema';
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
