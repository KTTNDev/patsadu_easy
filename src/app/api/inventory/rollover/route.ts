import {z} from 'zod';
import {
  exportFailure,
  guardExportRequest,
  PRIVATE_HEADERS,
  readExportJson,
} from '@/lib/procurement/exporters/api';
import {
  InvalidRequisitionTransitionError,
  rolloverFiscalYear,
} from '@/lib/inventory/fifo-engine';
import {buildMobileSyncPayload} from '@/lib/inventory/mobile-service';
import {recordInventoryAudit, resolveActorFromRequest} from '@/lib/inventory/security-service';
import {getActiveInventoryRepository} from '@/lib/inventory/server-context';

export const runtime = 'nodejs';

const RolloverSchema = z.object({
  fromFiscalYearBE: z.number().int().min(2400).max(2741),
  toFiscalYearBE: z.number().int().min(2401).max(2742).optional(),
});

export async function POST(request: Request) {
  try {
    await guardExportRequest(request);
    const actor = await resolveActorFromRequest(request);
    if (actor.role !== 'ADMIN') {
      return Response.json(
        {error: 'เฉพาะผู้ดูแลระบบ (ADMIN) เท่านั้นที่สามารถปิดยอดสิ้นปีงบประมาณได้'},
        {status: 403, headers: PRIVATE_HEADERS},
      );
    }
    const {fromFiscalYearBE, toFiscalYearBE} = RolloverSchema.parse(
      await readExportJson(request),
    );
    const targetFy = toFiscalYearBE ?? fromFiscalYearBE + 1;
    const repo = getActiveInventoryRepository();
    let carriedLotCount = 0;
    let totalCarriedQty = 0;
    let totalCarriedAmount = 0;

    const record = await repo.update(state => {
      const res = rolloverFiscalYear(state, fromFiscalYearBE, targetFy);
      carriedLotCount = res.carriedLotCount;
      totalCarriedQty = res.totalCarriedQty;
      totalCarriedAmount = res.totalCarriedAmount;
      return res.state;
    });

    await recordInventoryAudit(request, {
      action: 'ROLLOVER',
      entityType: 'FISCAL_YEAR',
      entityId: `${fromFiscalYearBE}->${targetFy}`,
      summary: `ปิดงบและยกยอดปีงบ ${fromFiscalYearBE} → ${targetFy} (${carriedLotCount} ล็อต)`,
    });

    return Response.json(
      {
        fromFiscalYearBE,
        toFiscalYearBE: targetFy,
        carriedLotCount,
        totalCarriedQty,
        totalCarriedAmount,
        sync: buildMobileSyncPayload(record.data, {
          storageMode: repo.mode,
          version: record.version,
          updatedAt: record.updatedAt,
        }),
      },
      {headers: PRIVATE_HEADERS},
    );
  } catch (e) {
    if (e instanceof InvalidRequisitionTransitionError) {
      return Response.json({error: e.message}, {status: 400, headers: PRIVATE_HEADERS});
    }
    return exportFailure(e);
  }
}
