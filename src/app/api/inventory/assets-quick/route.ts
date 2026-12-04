import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {
  exportFailure,
  guardExportRequest,
  PRIVATE_HEADERS,
  readExportJson,
} from '@/lib/procurement/exporters/api';
import {
  createAssetItem,
  moveAssetLocation,
  updateAssetItem,
} from '@/lib/inventory/asset-service';
import {
  AssetDeletionGuardError,
  executeAssetDeletion,
} from '@/lib/inventory/delete-guard';
import {transitionAssetLoanStatus} from '@/lib/inventory/fifo-engine';
import {deleteInventoryPhoto} from '@/lib/inventory/media/drive-photo-service';
import {
  buildMobileSyncPayload,
  currentThaiFiscalYearBE,
  todayBangkokIsoDate,
} from '@/lib/inventory/mobile-service';
import {
  AssetConditionSchema,
  AssetConditionStatusSchema,
  AssetLoanSchema,
  ISODateSchema,
} from '@/lib/inventory/schema';
import {recordInventoryAudit} from '@/lib/inventory/security-service';
import {getActiveInventoryRepository} from '@/lib/inventory/server-context';
import {triggerLineNotification} from '@/lib/inventory/line-client';

export const runtime = 'nodejs';

const CreateAssetActionSchema = z.object({
  action: z.literal('CREATE'),
  assetCode: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1).max(200),
  brandModel: z.string().max(200).optional(),
  categoryCode: z.string().max(120).optional(),
  storageLocation: z.string().max(160).optional(),
  custodianName: z.string().max(160).optional(),
  acquisitionDate: z.string().max(30).optional(),
  acquisitionPrice: z.number().finite().nonnegative().optional(),
  condition: AssetConditionSchema.optional(),
  conditionStatus: AssetConditionStatusSchema.optional(),
  note: z.string().max(400).optional(),
  photoDriveFileId: z.string().optional(),
  photoUrl: z.string().optional(),
});

const UpdateAssetActionSchema = z.object({
  action: z.literal('UPDATE'),
  id: z.string().min(1),
  assetCode: z.string().trim().min(1).max(80).optional(),
  name: z.string().trim().min(1).max(200).optional(),
  brandModel: z.string().max(200).optional(),
  categoryCode: z.string().max(120).optional(),
  storageLocation: z.string().max(160).optional(),
  custodianName: z.string().max(160).optional(),
  acquisitionDate: z.string().max(30).optional(),
  acquisitionPrice: z.number().finite().nonnegative().optional(),
  condition: AssetConditionSchema.optional(),
  conditionStatus: AssetConditionStatusSchema.optional(),
  note: z.string().max(400).optional(),
  photoDriveFileId: z.string().optional(),
  photoUrl: z.string().optional(),
  movedBy: z.string().max(160).optional(),
});

const MoveLocationActionSchema = z.object({
  action: z.literal('MOVE_LOCATION'),
  assetId: z.string().min(1),
  toLocation: z.string().trim().min(1).max(160),
  movedBy: z.string().max(160).optional(),
  note: z.string().max(300).optional(),
});

const LoanActionSchema = z.object({
  action: z.literal('LOAN').optional(),
  assetId: z.string().min(1),
  borrowerName: z.string().trim().min(1).max(160),
  borrowerPosition: z.string().max(160).default('เจ้าหน้าที่กองสวัสดิการสังคม'),
  borrowerDepartment: z.string().max(160).default('กองสวัสดิการสังคม'),
  purpose: z.string().trim().min(1).max(300).default('ยืมใช้งานภาคสนาม'),
  dueReturnDate: ISODateSchema.optional(),
});

const ReturnActionSchema = z.object({
  action: z.literal('RETURN').optional(),
  loanId: z.string().min(1),
  conditionAfter: z.string().max(200).default('ปกติ ใช้งานได้'),
});

const DeleteAssetSchema = z.object({
  id: z.string().min(1),
  confirmationText: z.string().min(1, 'กรุณาพิมพ์ข้อความยืนยันการลบ'),
  reason: z.string().max(400).optional(),
});

export async function POST(request: Request) {
  try {
    await guardExportRequest(request);
    const raw = (await readExportJson(request)) as Record<string, unknown>;
    const repo = getActiveInventoryRepository();

    if (raw.action === 'CREATE') {
      const input = CreateAssetActionSchema.parse(raw);
      let createdId = '';
      const record = await repo.update(state => {
        const res = createAssetItem(state, input);
        createdId = res.asset.id;
        return res.state;
      });
      await recordInventoryAudit(request, {
        action: 'CREATE',
        entityType: 'ASSET',
        entityId: createdId,
        summary: `เพิ่มครุภัณฑ์ใหม่: ${input.name} (${input.assetCode})`,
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
    }

    if (raw.action === 'UPDATE') {
      const input = UpdateAssetActionSchema.parse(raw);
      const {id, ...patch} = input;
      const record = await repo.update(state => updateAssetItem(state, id, patch).state);
      await recordInventoryAudit(request, {
        action: 'UPDATE',
        entityType: 'ASSET',
        entityId: id,
        summary: `แก้ไขครุภัณฑ์: ${patch.name ?? id}`,
      });
      return Response.json(
        {
          assetId: id,
          sync: buildMobileSyncPayload(record.data, {
            storageMode: repo.mode,
            version: record.version,
            updatedAt: record.updatedAt,
          }),
        },
        {headers: PRIVATE_HEADERS},
      );
    }

    if (raw.action === 'MOVE_LOCATION') {
      const input = MoveLocationActionSchema.parse(raw);
      const record = await repo.update(state =>
        moveAssetLocation(state, input.assetId, {
          toLocation: input.toLocation,
          movedBy: input.movedBy,
          note: input.note,
        }).state,
      );
      await recordInventoryAudit(request, {
        action: 'MOVE_LOCATION',
        entityType: 'ASSET',
        entityId: input.assetId,
        summary: `ย้ายสถานที่ครุภัณฑ์ไปยัง "${input.toLocation}"`,
      });
      return Response.json(
        {
          assetId: input.assetId,
          sync: buildMobileSyncPayload(record.data, {
            storageMode: repo.mode,
            version: record.version,
            updatedAt: record.updatedAt,
          }),
        },
        {headers: PRIVATE_HEADERS},
      );
    }

    if (raw.action === 'RETURN') {
      const input = ReturnActionSchema.parse(raw);
      const record = await repo.update(state => {
        const res = transitionAssetLoanStatus(state, input.loanId, 'RETURN', {
          actualReturnDate: todayBangkokIsoDate(),
          conditionAfter: input.conditionAfter,
        });
        const loan = state.assetLoans.find(l => l.id === input.loanId);
        return {
          ...res.state,
          assets: loan
            ? res.state.assets.map(a =>
                a.id === loan.assetId
                  ? {...a, conditionStatus: 'AVAILABLE', updatedAt: new Date().toISOString()}
                  : a,
              )
            : res.state.assets,
        };
      });
      const returnedLoan = record.data.assetLoans.find(l => l.id === input.loanId);
      triggerLineNotification({
        bindings: record.data.lineBindings,
        kind: 'asset',
        messages: [
          {
            type: 'text',
            text: `รับคืนครุภัณฑ์เรียบร้อย (${returnedLoan ? `ใบยืม ${returnedLoan.loanRunningNo}/${returnedLoan.fiscalYearBE}` : input.loanId})`,
          },
        ],
      });
      return Response.json(
        {
          sync: buildMobileSyncPayload(record.data, {
            storageMode: repo.mode,
            version: record.version,
            updatedAt: record.updatedAt,
          }),
        },
        {headers: PRIVATE_HEADERS},
      );
    }

    // Default / action === 'LOAN'
    const input = LoanActionSchema.parse(raw);
    let createdLoanId = '';
    const record = await repo.update(state => {
      const fy = currentThaiFiscalYearBE();
      const today = todayBangkokIsoDate();
      const count = state.assetLoans.filter(l => l.fiscalYearBE === fy).length;
      const loan = AssetLoanSchema.parse({
        id: randomUUID(),
        loanRunningNo: String(count + 1).padStart(2, '0'),
        fiscalYearBE: fy,
        assetId: input.assetId,
        borrowerName: input.borrowerName,
        borrowerPosition: input.borrowerPosition || 'เจ้าหน้าที่กองสวัสดิการสังคม',
        borrowerDepartment: input.borrowerDepartment || 'กองสวัสดิการสังคม',
        purpose: input.purpose,
        loanDate: today,
        dueReturnDate: input.dueReturnDate ?? today,
        conditionBefore: 'ปกติ ใช้งานได้',
        status: 'ACTIVE_LOAN',
      });
      createdLoanId = loan.id;
      return {
        ...state,
        assets: state.assets.map(a =>
          a.id === input.assetId
            ? {...a, conditionStatus: 'LOANED', updatedAt: new Date().toISOString()}
            : a,
        ),
        assetLoans: [...state.assetLoans, loan],
      };
    });
    return Response.json(
      {
        createdLoanId,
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
    const input = ReturnActionSchema.parse(await readExportJson(request));
    const repo = getActiveInventoryRepository();
    const record = await repo.update(state => {
      const res = transitionAssetLoanStatus(state, input.loanId, 'RETURN', {
        actualReturnDate: todayBangkokIsoDate(),
        conditionAfter: input.conditionAfter,
      });
      const loan = state.assetLoans.find(l => l.id === input.loanId);
      return {
        ...res.state,
        assets: loan
          ? res.state.assets.map(a =>
              a.id === loan.assetId
                ? {...a, conditionStatus: 'AVAILABLE', updatedAt: new Date().toISOString()}
                : a,
            )
          : res.state.assets,
      };
    });
    return Response.json(
      {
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
    const input = DeleteAssetSchema.parse(await readExportJson(request));
    const repo = getActiveInventoryRepository();
    let resultAction: 'DELETED' | 'ARCHIVED' = 'DELETED';
    let cleanupPhotoFileId: string | undefined;

    const record = await repo.update(state => {
      const res = executeAssetDeletion(state, input.id, input.confirmationText, input.reason);
      resultAction = res.action;
      cleanupPhotoFileId = res.cleanupPhotoDriveFileId;
      return res.state;
    });

    if (resultAction === 'DELETED' && cleanupPhotoFileId) {
      void deleteInventoryPhoto(cleanupPhotoFileId).catch(() => undefined);
    }

    await recordInventoryAudit(request, {
      action: resultAction === 'DELETED' ? 'DELETE' : 'ARCHIVE',
      entityType: 'ASSET',
      entityId: input.id,
      summary: `${resultAction === 'DELETED' ? 'ลบครุภัณฑ์' : 'เก็บถาวรครุภัณฑ์'} (${input.id})${input.reason ? ` · ${input.reason}` : ''}`,
    });

    return Response.json(
      {
        action: resultAction,
        sync: buildMobileSyncPayload(record.data, {
          storageMode: repo.mode,
          version: record.version,
          updatedAt: record.updatedAt,
        }),
      },
      {headers: PRIVATE_HEADERS},
    );
  } catch (e) {
    if (e instanceof AssetDeletionGuardError) {
      return Response.json(
        {error: e.message, code: e.code},
        {status: e.code === 'NOT_FOUND' ? 404 : 400, headers: PRIVATE_HEADERS},
      );
    }
    return exportFailure(e);
  }
}
