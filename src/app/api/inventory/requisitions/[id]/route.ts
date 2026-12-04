import {z} from 'zod';
import {
  exportFailure,
  guardExportRequest,
  PRIVATE_HEADERS,
  readExportJson,
} from '@/lib/procurement/exporters/api';
import {
  deleteOrCancelRequisition,
  InsufficientStockError,
  RequisitionLockedError,
  updateRequisitionDraftOrPending,
} from '@/lib/inventory/fifo-engine';
import {buildMobileSyncPayload} from '@/lib/inventory/mobile-service';
import {InventoryConflictError} from '@/lib/inventory/repository';
import {ISODateSchema} from '@/lib/inventory/schema';
import {recordInventoryAudit} from '@/lib/inventory/security-service';
import {getActiveInventoryRepository} from '@/lib/inventory/server-context';
import {buildRequisitionAlertFlex, triggerLineNotification} from '@/lib/inventory/line-client';

export const runtime = 'nodejs';

const EditRequisitionSchema = z.object({
  requestDate: ISODateSchema.optional(),
  requesterName: z.string().trim().min(1).max(160).optional(),
  requesterPosition: z.string().max(160).optional(),
  requesterId: z.string().optional(),
  receiverName: z.string().max(160).optional(),
  receiverPosition: z.string().max(160).optional(),
  receiverId: z.string().optional(),
  purpose: z.string().max(400).optional(),
  lines: z
    .array(
      z.object({
        id: z.string().optional(),
        materialId: z.string().min(1),
        requestedQty: z.number().finite().positive(),
        remarkOverride: z.string().optional(),
      }),
    )
    .min(1),
});

export async function PATCH(
  request: Request,
  context: {params: Promise<{id: string}>},
) {
  try {
    await guardExportRequest(request);
    const {id} = await context.params;
    const input = EditRequisitionSchema.parse(await readExportJson(request));
    const repo = getActiveInventoryRepository();
    const record = await repo.update(
      state => updateRequisitionDraftOrPending(state, id, input).state,
    );
    const edited = record.data.requisitions.find(r => r.id === id);
    await recordInventoryAudit(request, {
      action: 'UPDATE',
      entityType: 'REQUISITION',
      entityId: id,
      summary: `แก้ไขใบเบิกวัสดุ ${edited ? `${edited.requisitionRunningNo}/${edited.fiscalYearBE} (${edited.requesterName})` : id}`,
    });
    if (edited) {
      triggerLineNotification({
        bindings: record.data.lineBindings,
        kind: 'requisition',
        messages: [
          buildRequisitionAlertFlex({
            requisition: edited,
            headline: 'มีการแก้ไขใบเบิกวัสดุ',
          }),
        ],
      });
    }
    return Response.json(
      {
        requisitionId: id,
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
    if (e instanceof InsufficientStockError || e instanceof RequisitionLockedError) {
      return Response.json({error: e.message}, {status: 400, headers: PRIVATE_HEADERS});
    }
    return exportFailure(e);
  }
}

export async function DELETE(
  request: Request,
  context: {params: Promise<{id: string}>},
) {
  try {
    await guardExportRequest(request);
    const {id} = await context.params;
    const repo = getActiveInventoryRepository();
    let action: 'DELETED' | 'CANCELLED' = 'CANCELLED';
    const record = await repo.update(state => {
      const res = deleteOrCancelRequisition(state, id);
      action = res.action;
      return res.state;
    });
    const finalAction = action as 'DELETED' | 'CANCELLED';
    await recordInventoryAudit(request, {
      action: finalAction === 'DELETED' ? 'DELETE' : 'CANCEL',
      entityType: 'REQUISITION',
      entityId: id,
      summary: `${finalAction === 'DELETED' ? 'ลบใบเบิกวัสดุ' : 'ยกเลิกใบเบิกวัสดุ'} (${id})`,
    });
    triggerLineNotification({
      bindings: record.data.lineBindings,
      kind: 'requisition',
      messages: [
        {
          type: 'text',
          text: `${finalAction === 'DELETED' ? 'ลบใบเบิกวัสดุ' : 'ยกเลิกใบเบิกวัสดุ'} (${id})`,
        },
      ],
    });
    return Response.json(
      {
        requisitionId: id,
        action,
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
    if (e instanceof RequisitionLockedError) {
      return Response.json({error: e.message}, {status: 400, headers: PRIVATE_HEADERS});
    }
    return exportFailure(e);
  }
}
