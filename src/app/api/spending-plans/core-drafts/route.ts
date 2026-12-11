import {z} from 'zod';
import {requireUser} from '@/lib/auth';
import {
  guardExportRequest,
  readExportJson,
  exportFailure,
  PRIVATE_HEADERS,
} from '@/lib/procurement/exporters/api';
import {ConflictError} from '@/lib/procurement/storage/sqlite';
import {
  bindSpendingPlanCoreDrafts,
  listSpendingPlanCoreBindings,
} from '@/lib/spending-plans/storage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await requireUser();
  } catch {
    return Response.json({error: 'กรุณาเข้าสู่ระบบใหม่'}, {status: 401, headers: PRIVATE_HEADERS});
  }
  try {
    const planId = z
      .string()
      .min(1)
      .max(200)
      .parse(new URL(request.url).searchParams.get('planId'));
    return Response.json(listSpendingPlanCoreBindings(planId), {headers: PRIVATE_HEADERS});
  } catch (e) {
    return exportFailure(e);
  }
}

export async function POST(request: Request) {
  try {
    await guardExportRequest(request);
    const body = z
      .object({
        planId: z.string().min(1).max(200),
        planVersion: z.number().int().positive(),
        mode: z.enum(['create', 'sync']),
      })
      .parse(await readExportJson(request));
    const links = bindSpendingPlanCoreDrafts(body.planId, body.planVersion, body.mode);
    return Response.json(links, {headers: PRIVATE_HEADERS});
  } catch (e) {
    if (e instanceof ConflictError) {
      return Response.json({error: e.message}, {status: 409, headers: PRIVATE_HEADERS});
    }
    return exportFailure(e);
  }
}
