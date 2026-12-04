import {z} from 'zod';
import {
  exportFailure,
  guardExportRequest,
  PRIVATE_HEADERS,
  readExportJson,
} from '@/lib/procurement/exporters/api';
import {
  buildMobileSyncPayload,
  recordMobileStockIntake,
} from '@/lib/inventory/mobile-service';
import {CategoryCodeSchema, ISODateSchema, StockLotSourceTypeSchema} from '@/lib/inventory/schema';
import {recordInventoryAudit} from '@/lib/inventory/security-service';
import {getActiveInventoryRepository} from '@/lib/inventory/server-context';
import {triggerLineNotification} from '@/lib/inventory/line-client';

export const runtime = 'nodejs';

const QuickIntakeSchema = z.object({
  materialId: z.string().min(1).optional(),
  newMaterial: z
    .object({
      code: z.string().max(60).default(''),
      name: z.string().trim().min(1).max(200),
      categoryCode: CategoryCodeSchema,
      categoryType: z.string().trim().min(1).max(160),
      specification: z.string().max(400).default(''),
      unit: z.string().trim().min(1).max(60),
      storageLocation: z.string().max(160).default('กองสวัสดิการสังคม'),
      minStockQty: z.number().nonnegative().default(5),
      photoDriveFileId: z.string().optional(),
      photoUrl: z.string().optional(),
    })
    .optional(),
  fiscalYearBE: z.number().int().min(2400).max(2742).optional(),
  receivedDate: ISODateSchema.optional(),
  sourceType: StockLotSourceTypeSchema.optional(),
  sourceLabel: z.string().max(200).optional(),
  vendorName: z.string().max(200).optional(),
  referenceDocNo: z.string().max(120).optional(),
  unitPrice: z.number().finite().nonnegative(),
  initialQty: z.number().finite().positive(),
});

export async function POST(request: Request) {
  try {
    await guardExportRequest(request);
    const input = QuickIntakeSchema.parse(await readExportJson(request));
    const repo = getActiveInventoryRepository();
    let lotId = '';
    let materialId = '';
    const record = await repo.update(state => {
      const res = recordMobileStockIntake(state, input);
      lotId = res.lotId;
      materialId = res.materialId;
      return res.state;
    });
    const mat = record.data.materials.find(m => m.id === materialId);
    await recordInventoryAudit(request, {
      action: 'INTAKE',
      entityType: 'STOCK_LOT',
      entityId: lotId,
      summary: `รับพัสดุเข้าคลัง: ${mat?.name ?? input.newMaterial?.name ?? materialId} จำนวน ${input.initialQty} ${mat?.unit ?? ''} (ราคา ${input.unitPrice} บ.)`,
      detail: {materialId, qty: input.initialQty, unitPrice: input.unitPrice, ref: input.referenceDocNo},
    });
    triggerLineNotification({
      bindings: record.data.lineBindings,
      kind: 'intake',
      messages: [
        {
          type: 'text',
          text: `รับพัสดุเข้าคลัง: ${mat?.name ?? input.newMaterial?.name ?? materialId} จำนวน ${input.initialQty} ${mat?.unit ?? 'หน่วย'}`,
        },
      ],
    });
    return Response.json(
      {
        lotId,
        materialId,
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
