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
  deleteSpendingPlan,
  getSpendingPlan,
  listSpendingPlanCoreBindings,
  listSpendingPlans,
  saveSpendingPlan,
} from '@/lib/spending-plans/storage';
import {StoredSpendingPlanSchema} from '@/lib/spending-plans/schema';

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
      const plan = getSpendingPlan(id);
      if (!plan) {
        return Response.json(
          {error: 'ไม่พบรายงานแผนการใช้จ่ายเงินรวม'},
          {status: 404, headers: PRIVATE_HEADERS},
        );
      }
      return Response.json(
        {plan, bindings: listSpendingPlanCoreBindings(id)},
        {headers: PRIVATE_HEADERS},
      );
    }
    const plans = listSpendingPlans().map(plan => ({
      plan,
      bindings: listSpendingPlanCoreBindings(plan.planInput.id),
    }));
    return Response.json({plans}, {headers: PRIVATE_HEADERS});
  } catch (e) {
    return exportFailure(e);
  }
}

export async function POST(request: Request) {
  try {
    await guardExportRequest(request);
    const body = z
      .object({
        plan: StoredSpendingPlanSchema,
        expectedVersion: z.number().int().positive().optional(),
      })
      .parse(await readExportJson(request));
    const saved = saveSpendingPlan(body.plan, body.expectedVersion);
    return Response.json(
      {plan: saved, bindings: listSpendingPlanCoreBindings(saved.planInput.id)},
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
    const ok = deleteSpendingPlan(id);
    if (!ok) {
      return Response.json(
        {error: 'ไม่พบรายงานแผนการใช้จ่ายเงินรวม'},
        {status: 404, headers: PRIVATE_HEADERS},
      );
    }
    return Response.json({ok: true}, {headers: PRIVATE_HEADERS});
  } catch (e) {
    return exportFailure(e);
  }
}
