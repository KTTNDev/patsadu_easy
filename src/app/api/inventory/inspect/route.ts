import {NextResponse} from 'next/server';
import {z} from 'zod';
import {recordInventoryAudit} from '@/lib/inventory/security-service';
import {getActiveInventoryRepository} from '@/lib/inventory/server-context';
import {
  guardExportRequest,
  PRIVATE_HEADERS,
  readExportJson,
} from '@/lib/procurement/exporters/api';

export const runtime = 'nodejs';

const InspectSchema = z.object({
  items: z
    .array(
      z.object({
        materialId: z.string().min(1),
        materialName: z.string().min(1),
        systemQty: z.number().finite(),
        actualQty: z.number().finite().nonnegative(),
        unit: z.string().default('หน่วย'),
      }),
    )
    .min(1)
    .max(500),
  note: z.string().max(500).default(''),
});

export async function POST(request: Request) {
  try {
    await guardExportRequest(request);
    const input = InspectSchema.parse(await readExportJson(request));
    // Verify repository is reachable
    const repo = getActiveInventoryRepository();
    await repo.load();

    const inspectedAt = new Date().toISOString();
    const variances = input.items
      .map(i => ({...i, diff: i.actualQty - i.systemQty}))
      .filter(i => i.diff !== 0);

    await recordInventoryAudit(request, {
      action: 'INSPECT',
      entityType: 'MATERIAL',
      entityId: `cycle-${inspectedAt.slice(0, 10)}`,
      summary: `ตรวจนับสต๊อก ${input.items.length} รายการ (ตรงกัน ${input.items.length - variances.length}, คลาดเคลื่อน ${variances.length})`,
      detail: {
        inspectedAt,
        totalChecked: input.items.length,
        varianceCount: variances.length,
        variances: variances.slice(0, 50),
        note: input.note,
      },
    });

    return NextResponse.json(
      {
        ok: true,
        inspectedAt,
        totalChecked: input.items.length,
        matchedCount: input.items.length - variances.length,
        varianceCount: variances.length,
      },
      {headers: PRIVATE_HEADERS},
    );
  } catch (e) {
    return NextResponse.json(
      {error: e instanceof Error ? e.message : 'บันทึกผลตรวจนับสต๊อกไม่สำเร็จ'},
      {status: 400, headers: PRIVATE_HEADERS},
    );
  }
}
