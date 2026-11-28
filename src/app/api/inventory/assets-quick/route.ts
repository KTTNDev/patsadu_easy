import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {
  exportFailure,
  guardExportRequest,
  PRIVATE_HEADERS,
  readExportJson,
} from '@/lib/procurement/exporters/api';
import {transitionAssetLoanStatus} from '@/lib/inventory/fifo-engine';
import {
  buildMobileSyncPayload,
  currentThaiFiscalYearBE,
  todayBangkokIsoDate,
} from '@/lib/inventory/mobile-service';
import {AssetLoanSchema, ISODateSchema} from '@/lib/inventory/schema';
import {getActiveInventoryRepository} from '@/lib/inventory/server-context';

export const runtime = 'nodejs';

const QuickLoanSchema = z.object({
  assetId: z.string().min(1),
  borrowerName: z.string().trim().min(1).max(160),
  borrowerPosition: z.string().max(160).default('เจ้าหน้าที่กองสวัสดิการสังคม'),
  borrowerDepartment: z.string().max(160).default('กองสวัสดิการสังคม'),
  purpose: z.string().trim().min(1).max(300).default('ยืมใช้งานภาคสนาม'),
  dueReturnDate: ISODateSchema.optional(),
});

const QuickReturnSchema = z.object({
  loanId: z.string().min(1),
  conditionAfter: z.string().max(200).default('ปกติ ใช้งานได้'),
});

export async function POST(request: Request) {
  try {
    await guardExportRequest(request);
    const input = QuickLoanSchema.parse(await readExportJson(request));
    const repo = getActiveInventoryRepository();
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
      return {...state, assetLoans: [...state.assetLoans, loan]};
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

export async function PATCH(request: Request) {
  try {
    await guardExportRequest(request);
    const input = QuickReturnSchema.parse(await readExportJson(request));
    const repo = getActiveInventoryRepository();
    const record = await repo.update(state => {
      const res = transitionAssetLoanStatus(state, input.loanId, 'RETURN', {
        actualReturnDate: todayBangkokIsoDate(),
        conditionAfter: input.conditionAfter,
      });
      return res.state;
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
