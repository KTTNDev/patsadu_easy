import {z} from 'zod';
import {
  exportFailure,
  guardExportRequest,
  PRIVATE_HEADERS,
  readExportJson,
} from '@/lib/procurement/exporters/api';
import {
  InsufficientStockError,
  InvalidRequisitionTransitionError,
  transitionRequisitionStatus,
} from '@/lib/inventory/fifo-engine';
import {
  buildMobileSyncPayload,
  createMobileRequisition,
  todayBangkokIsoDate,
} from '@/lib/inventory/mobile-service';
import {InventoryConflictError} from '@/lib/inventory/repository';
import {ISODateSchema} from '@/lib/inventory/schema';
import {recordInventoryAudit} from '@/lib/inventory/security-service';
import {getActiveInventoryRepository} from '@/lib/inventory/server-context';
import {
  buildRequisitionAlertFlex,
  findLowStockMaterialNames,
  triggerLineNotification,
} from '@/lib/inventory/line-client';

export const runtime = 'nodejs';

const CreateReqSchema = z.object({
  fiscalYearBE: z.number().int().min(2400).max(2742).optional(),
  requestDate: ISODateSchema.optional(),
  requesterName: z.string().trim().min(1).max(160),
  requesterPosition: z.string().max(160).optional(),
  requesterId: z.string().optional(),
  receiverName: z.string().max(160).optional(),
  receiverPosition: z.string().max(160).optional(),
  receiverId: z.string().optional(),
  issuerName: z.string().max(160).optional(),
  issuerPosition: z.string().max(160).optional(),
  purpose: z.string().max(400).optional(),
  mode: z.enum(['RESERVE', 'COMMIT_NOW']).default('RESERVE'),
  signedPhotoUrl: z.string().max(300).optional(),
  lines: z
    .array(
      z.object({
        materialId: z.string().min(1),
        requestedQty: z.number().finite().positive(),
      }),
    )
    .min(1),
});

const PatchReqSchema = z.object({
  requisitionId: z.string().min(1),
  action: z.enum(['COMMIT_AFTER_SIGNATURE', 'CANCEL']),
  committedDate: ISODateSchema.optional(),
  signedPhotoUrl: z.string().max(300).optional(),
});

export async function POST(request: Request) {
  try {
    await guardExportRequest(request);
    const input = CreateReqSchema.parse(await readExportJson(request));
    const repo = getActiveInventoryRepository();
    let createdId = '';
    const record = await repo.update(state => {
      const res = createMobileRequisition(state, input);
      createdId = res.requisition.id;
      return res.state;
    });
    const createdReq = record.data.requisitions.find(r => r.id === createdId);
    await recordInventoryAudit(request, {
      action: input.mode === 'COMMIT_NOW' ? 'COMMIT' : 'CREATE',
      entityType: 'REQUISITION',
      entityId: createdId,
      summary: `${input.mode === 'COMMIT_NOW' ? 'เบิกและตัดสต๊อกทันที' : 'สร้างใบเบิกวัสดุ'} ${createdReq ? `${createdReq.requisitionRunningNo}/${createdReq.fiscalYearBE}` : ''} (${input.requesterName}, ${input.lines.length} รายการ)`,
      detail: {requesterName: input.requesterName, mode: input.mode, lineCount: input.lines.length},
    });
    if (createdReq) {
      const lowStockNames =
        input.mode === 'COMMIT_NOW' ? findLowStockMaterialNames(record.data) : [];
      triggerLineNotification({
        bindings: record.data.lineBindings,
        kind: lowStockNames.length > 0 ? 'low_stock' : 'requisition',
        messages: [
          buildRequisitionAlertFlex({
            requisition: createdReq,
            headline: input.mode === 'COMMIT_NOW' ? 'ตัดสต๊อกใบเบิกวัสดุแล้ว' : 'มีใบเบิกวัสดุใหม่รอเซ็น',
            lowStockNames,
          }),
        ],
      });
    }
    return Response.json(
      {
        createdId,
        sync: buildMobileSyncPayload(record.data, {
          storageMode: repo.mode,
          version: record.version,
          updatedAt: record.updatedAt,
        }),
      },
      {headers: PRIVATE_HEADERS},
    );
  } catch (e) {
    if (e instanceof InventoryConflictError) {
      return Response.json({error: e.message}, {status: 409, headers: PRIVATE_HEADERS});
    }
    if (e instanceof InsufficientStockError || e instanceof InvalidRequisitionTransitionError) {
      return Response.json({error: e.message}, {status: 400, headers: PRIVATE_HEADERS});
    }
    return exportFailure(e);
  }
}

export async function PATCH(request: Request) {
  try {
    await guardExportRequest(request);
    const input = PatchReqSchema.parse(await readExportJson(request));
    const repo = getActiveInventoryRepository();
    const record = await repo.update(state => {
      const res = transitionRequisitionStatus(state, input.requisitionId, input.action, {
        committedDate: input.committedDate ?? todayBangkokIsoDate(),
        signedScanAttachmentPath: input.signedPhotoUrl,
      });
      if (input.signedPhotoUrl) {
        return {
          ...res.state,
          requisitions: res.state.requisitions.map(r =>
            r.id === input.requisitionId ? {...r, signedPhotoUrl: input.signedPhotoUrl} : r,
          ),
        };
      }
      return res.state;
    });
    const targetReq = record.data.requisitions.find(r => r.id === input.requisitionId);
    await recordInventoryAudit(request, {
      action: input.action === 'COMMIT_AFTER_SIGNATURE' ? 'COMMIT' : 'CANCEL',
      entityType: 'REQUISITION',
      entityId: input.requisitionId,
      summary: `${input.action === 'COMMIT_AFTER_SIGNATURE' ? 'ยืนยันจ่ายและตัดสต๊อกใบเบิก' : 'ยกเลิกใบเบิก'} ${targetReq ? `${targetReq.requisitionRunningNo}/${targetReq.fiscalYearBE} (${targetReq.requesterName})` : input.requisitionId}`,
    });
    if (targetReq) {
      const lowStockNames =
        input.action === 'COMMIT_AFTER_SIGNATURE' ? findLowStockMaterialNames(record.data) : [];
      triggerLineNotification({
        bindings: record.data.lineBindings,
        kind: lowStockNames.length > 0 ? 'low_stock' : 'requisition',
        messages: [
          buildRequisitionAlertFlex({
            requisition: targetReq,
            headline:
              input.action === 'COMMIT_AFTER_SIGNATURE'
                ? 'ยืนยันตัดสต๊อกใบเบิกแล้ว'
                : 'ยกเลิกใบเบิกวัสดุแล้ว',
            lowStockNames,
          }),
        ],
      });
    }
    return Response.json(
      {
        requisitionId: input.requisitionId,
        sync: buildMobileSyncPayload(record.data, {
          storageMode: repo.mode,
          version: record.version,
          updatedAt: record.updatedAt,
        }),
      },
      {headers: PRIVATE_HEADERS},
    );
  } catch (e) {
    if (e instanceof InventoryConflictError) {
      return Response.json({error: e.message}, {status: 409, headers: PRIVATE_HEADERS});
    }
    if (e instanceof InsufficientStockError || e instanceof InvalidRequisitionTransitionError) {
      return Response.json({error: e.message}, {status: 400, headers: PRIVATE_HEADERS});
    }
    return exportFailure(e);
  }
}
