import {z} from 'zod';
import {requireUser} from '@/lib/auth';
import {
  exportFailure,
  guardExportRequest,
  PRIVATE_HEADERS,
  readExportJson,
} from '@/lib/procurement/exporters/api';
import {
  buildMobileSyncPayload,
  createStaffMember,
  DEFAULT_DIVISION_STAFF,
  deleteOrDeactivateStaffMember,
  listActiveStaffSorted,
  updateStaffMember,
} from '@/lib/inventory/mobile-service';
import {recordInventoryAudit} from '@/lib/inventory/security-service';
import {getActiveInventoryRepository} from '@/lib/inventory/server-context';

export const runtime = 'nodejs';

const CreateStaffSchema = z.object({
  prefix: z.string().max(40).default(''),
  fullName: z.string().trim().min(1).max(160),
  nickname: z.string().max(80).default(''),
  position: z.string().trim().min(1).max(160),
  subUnit: z.string().max(160).default('กองสวัสดิการสังคม'),
});

const UpdateStaffSchema = z.object({
  id: z.string().min(1),
  prefix: z.string().max(40).optional(),
  fullName: z.string().trim().min(1).max(160).optional(),
  nickname: z.string().max(80).optional(),
  position: z.string().trim().min(1).max(160).optional(),
  subUnit: z.string().max(160).optional(),
  isActive: z.boolean().optional(),
});

const DeleteStaffSchema = z.object({
  id: z.string().min(1),
});

export async function GET() {
  try {
    await requireUser();
  } catch {
    return Response.json({error: 'กรุณาเข้าสู่ระบบใหม่'}, {status: 401, headers: PRIVATE_HEADERS});
  }
  try {
    const repo = getActiveInventoryRepository();
    const record = await repo.load();
    const list =
      record.data.staffDirectory.length > 0
        ? listActiveStaffSorted(record.data.staffDirectory)
        : listActiveStaffSorted(
            DEFAULT_DIVISION_STAFF.map((s, idx) => ({...s, id: `seed-staff-${idx + 1}`})),
          );
    return Response.json({staff: list}, {headers: PRIVATE_HEADERS});
  } catch (e) {
    return exportFailure(e);
  }
}

export async function POST(request: Request) {
  try {
    await guardExportRequest(request);
    const input = CreateStaffSchema.parse(await readExportJson(request));
    const repo = getActiveInventoryRepository();
    let createdStaffId = '';
    const record = await repo.update(state => {
      // Seed default staff on first write if directory was completely empty
      let working = state;
      if (working.staffDirectory.length === 0) {
        working = {
          ...working,
          staffDirectory: DEFAULT_DIVISION_STAFF.map((s, idx) => ({
            ...s,
            id: `seed-staff-${idx + 1}`,
          })),
        };
      }
      const res = createStaffMember(working, input);
      createdStaffId = res.staff.id;
      return res.state;
    });
    const sync = buildMobileSyncPayload(record.data, {
      storageMode: repo.mode,
      version: record.version,
      updatedAt: record.updatedAt,
    });
    const createdStaff = sync.staffDirectory.find(s => s.id === createdStaffId);
    await recordInventoryAudit(request, {
      action: 'CREATE',
      entityType: 'STAFF',
      entityId: createdStaffId,
      summary: `เพิ่มรายชื่อเจ้าหน้าที่: ${input.fullName} (${input.position})`,
    });
    return Response.json({staff: createdStaff, sync}, {headers: PRIVATE_HEADERS});
  } catch (e) {
    return exportFailure(e);
  }
}

export async function PATCH(request: Request) {
  try {
    await guardExportRequest(request);
    const {id, ...patch} = UpdateStaffSchema.parse(await readExportJson(request));
    const repo = getActiveInventoryRepository();
    const record = await repo.update(state => {
      let working = state;
      if (working.staffDirectory.length === 0) {
        working = {
          ...working,
          staffDirectory: DEFAULT_DIVISION_STAFF.map((s, idx) => ({
            ...s,
            id: `seed-staff-${idx + 1}`,
          })),
        };
      }
      return updateStaffMember(working, id, patch).state;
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
    const {id} = DeleteStaffSchema.parse(await readExportJson(request));
    const repo = getActiveInventoryRepository();
    let action: 'DELETED' | 'DEACTIVATED' = 'DELETED';
    const record = await repo.update(state => {
      let working = state;
      if (working.staffDirectory.length === 0) {
        working = {
          ...working,
          staffDirectory: DEFAULT_DIVISION_STAFF.map((s, idx) => ({
            ...s,
            id: `seed-staff-${idx + 1}`,
          })),
        };
      }
      const res = deleteOrDeactivateStaffMember(working, id);
      action = res.action;
      return res.state;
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
    return exportFailure(e);
  }
}
