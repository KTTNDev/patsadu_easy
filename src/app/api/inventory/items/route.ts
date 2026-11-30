import {z} from 'zod';
import {
  exportFailure,
  guardExportRequest,
  PRIVATE_HEADERS,
  readExportJson,
} from '@/lib/procurement/exporters/api';
import {
  buildMobileSyncPayload,
  createMaterialItem,
  updateMaterialItem,
} from '@/lib/inventory/mobile-service';
import {
  executeMaterialDeletion,
  MaterialDeletionGuardError,
} from '@/lib/inventory/delete-guard';
import {deleteInventoryPhoto} from '@/lib/inventory/media/drive-photo-service';
import {CategoryCodeSchema} from '@/lib/inventory/schema';
import {recordInventoryAudit} from '@/lib/inventory/security-service';
import {getActiveInventoryRepository} from '@/lib/inventory/server-context';

export const runtime = 'nodejs';

const CreateItemSchema = z.object({
  code: z.string().max(60).default(''),
  name: z.string().trim().min(1).max(200),
  categoryCode: CategoryCodeSchema,
  categoryType: z.string().trim().min(1).max(160),
  specification: z.string().max(400).default(''),
  unit: z.string().trim().min(1).max(60),
  storageLocation: z.string().max(160).default('กองสวัสดิการสังคม'),
  maxStockQty: z.number().nonnegative().nullable().optional(),
  minStockQty: z.number().nonnegative().default(5),
  photoDriveFileId: z.string().optional(),
  photoUrl: z.string().optional(),
});

const UpdateItemSchema = z.object({
  id: z.string().min(1),
  code: z.string().max(60).optional(),
  name: z.string().trim().min(1).max(200).optional(),
  categoryCode: CategoryCodeSchema.optional(),
  categoryType: z.string().trim().min(1).max(160).optional(),
  specification: z.string().max(400).optional(),
  unit: z.string().trim().min(1).max(60).optional(),
  storageLocation: z.string().max(160).optional(),
  maxStockQty: z.number().nonnegative().nullable().optional(),
  minStockQty: z.number().nonnegative().optional(),
  photoDriveFileId: z.string().optional(),
  photoUrl: z.string().optional(),
  isArchived: z.boolean().optional(),
});

const DeleteItemSchema = z.object({
  id: z.string().min(1),
  confirmationText: z.string().min(1, 'กรุณาพิมพ์ข้อความยืนยันการลบ'),
  reason: z.string().max(400).optional(),
});

export async function POST(request: Request) {
  try {
    await guardExportRequest(request);
    const input = CreateItemSchema.parse(await readExportJson(request));
    const repo = getActiveInventoryRepository();
    let createdId = '';
    const record = await repo.update(state => {
      const res = createMaterialItem(state, input);
      createdId = res.material.id;
      return res.state;
    });
    await recordInventoryAudit(request, {
      action: 'CREATE',
      entityType: 'MATERIAL',
      entityId: createdId,
      summary: `เพิ่มรายการวัสดุใหม่: ${input.name} (${input.unit})`,
    });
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
    return exportFailure(e);
  }
}

export async function PATCH(request: Request) {
  try {
    await guardExportRequest(request);
    const {id, ...patch} = UpdateItemSchema.parse(await readExportJson(request));
    const repo = getActiveInventoryRepository();
    const record = await repo.update(state => updateMaterialItem(state, id, patch).state);
    const updated = record.data.materials.find(m => m.id === id);
    await recordInventoryAudit(request, {
      action: 'UPDATE',
      entityType: 'MATERIAL',
      entityId: id,
      summary: `แก้ไขข้อมูลวัสดุ: ${updated?.name ?? patch.name ?? id}`,
    });
    return Response.json(
      {
        updatedId: id,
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

export async function DELETE(request: Request) {
  try {
    await guardExportRequest(request);
    const {id, confirmationText, reason} = DeleteItemSchema.parse(await readExportJson(request));
    const repo = getActiveInventoryRepository();
    let action: 'DELETED' | 'ARCHIVED' = 'DELETED';
    let cleanupPhotoId: string | undefined;
    const record = await repo.update(state => {
      const res = executeMaterialDeletion(state, id, confirmationText, reason);
      action = res.action;
      cleanupPhotoId = res.cleanupPhotoDriveFileId;
      return res.state;
    });
    if (action === 'DELETED' && cleanupPhotoId) {
      await deleteInventoryPhoto(cleanupPhotoId);
    }
    await recordInventoryAudit(request, {
      action: action === 'DELETED' ? 'DELETE' : 'ARCHIVE',
      entityType: 'MATERIAL',
      entityId: id,
      summary: `${action === 'DELETED' ? 'ลบรายการวัสดุ' : 'เก็บถาวรรายการวัสดุ'} (${id})${reason ? ` · ${reason}` : ''}`,
    });
    return Response.json(
      {
        id,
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
    if (e instanceof MaterialDeletionGuardError) {
      return Response.json(
        {
          error: e.message,
          code: e.code,
          blockingRequisitions: e.blockingRequisitions ?? [],
        },
        {status: 400, headers: PRIVATE_HEADERS},
      );
    }
    return exportFailure(e);
  }
}
