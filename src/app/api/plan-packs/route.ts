import {z} from 'zod';
import {requireUser} from '@/lib/auth';
import {guardExportRequest, readExportJson, exportFailure, PRIVATE_HEADERS} from '@/lib/procurement/exporters/api';
import {ConflictError} from '@/lib/procurement/storage/sqlite';
import {
  deletePlanPack,
  getPlanPack,
  listPlanPackCoreBindings,
  listPlanPacks,
  savePlanPack,
} from '@/lib/plan-packs/storage';
import {StoredPlanPackSchema} from '@/lib/plan-packs/schema';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await requireUser();
  } catch {
    return Response.json({error: 'กรุณาเข้าสู่ระบบใหม่'}, {status: 401, headers: PRIVATE_HEADERS});
  }
  try {
    const id = new URL(request.url).searchParams.get('id');
    if (id) {
      const pack = getPlanPack(id);
      if (!pack) {
        return Response.json({error: 'ไม่พบชุดงานแผนพัฒนาท้องถิ่น'}, {status: 404, headers: PRIVATE_HEADERS});
      }
      return Response.json(
        {pack, bindings: listPlanPackCoreBindings(id)},
        {headers: PRIVATE_HEADERS},
      );
    }
    const packs = listPlanPacks().map(pack => ({
      pack,
      bindings: listPlanPackCoreBindings(pack.packInput.id),
    }));
    return Response.json({packs}, {headers: PRIVATE_HEADERS});
  } catch (e) {
    return exportFailure(e);
  }
}

export async function POST(request: Request) {
  try {
    await guardExportRequest(request);
    const body = z
      .object({
        pack: StoredPlanPackSchema,
        expectedVersion: z.number().int().positive().optional(),
      })
      .parse(await readExportJson(request));
    const saved = savePlanPack(body.pack, body.expectedVersion);
    return Response.json(
      {pack: saved, bindings: listPlanPackCoreBindings(saved.packInput.id)},
      {headers: PRIVATE_HEADERS},
    );
  } catch (e) {
    if (e instanceof ConflictError) {
      return Response.json({error: e.message}, {status: 409, headers: PRIVATE_HEADERS});
    }
    return exportFailure(e);
  }
}

export async function DELETE(request: Request) {
  try {
    await guardExportRequest(request);
    const id = z.string().min(1).max(200).parse(new URL(request.url).searchParams.get('id'));
    const ok = deletePlanPack(id);
    if (!ok) {
      return Response.json({error: 'ไม่พบชุดงานแผนพัฒนาท้องถิ่น'}, {status: 404, headers: PRIVATE_HEADERS});
    }
    return Response.json({ok: true}, {headers: PRIVATE_HEADERS});
  } catch (e) {
    return exportFailure(e);
  }
}
