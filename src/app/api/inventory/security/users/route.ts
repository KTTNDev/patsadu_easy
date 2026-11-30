import {z} from 'zod';
import {
  exportFailure,
  guardExportRequest,
  PRIVATE_HEADERS,
  readExportJson,
} from '@/lib/procurement/exporters/api';
import {
  deleteAuthorizedUser,
  listAuthorizedUsers,
  recordInventoryAudit,
  resolveActorFromRequest,
  upsertAuthorizedUser,
} from '@/lib/inventory/security-service';

export const runtime = 'nodejs';

const UpsertUserSchema = z.object({
  email: z.string().trim().email('รูปแบบอีเมลไม่ถูกต้อง'),
  fullName: z.string().trim().min(1, 'กรุณาระบุชื่อ-สกุล').max(160),
  position: z.string().trim().max(160).default(''),
  role: z.enum(['ADMIN', 'STAFF']).default('STAFF'),
  isActive: z.boolean().default(true),
});

const DeleteUserSchema = z.object({
  email: z.string().trim().email(),
});

export async function GET(request: Request) {
  try {
    await guardExportRequest(request);
    const users = await listAuthorizedUsers();
    return Response.json({users}, {headers: PRIVATE_HEADERS});
  } catch (e) {
    return exportFailure(e);
  }
}

export async function POST(request: Request) {
  try {
    await guardExportRequest(request);
    const actor = await resolveActorFromRequest(request);
    if (actor.role !== 'ADMIN') {
      return Response.json(
        {error: 'เฉพาะผู้ดูแลระบบ (ADMIN) เท่านั้นที่สามารถจัดการสิทธิ์ผู้ใช้งานได้'},
        {status: 403, headers: PRIVATE_HEADERS},
      );
    }
    const input = UpsertUserSchema.parse(await readExportJson(request));
    const existing = (await listAuthorizedUsers()).some(
      u => u.email.toLowerCase() === input.email.toLowerCase(),
    );
    const users = await upsertAuthorizedUser(input, actor.email);

    await recordInventoryAudit(request, {
      action: existing ? 'UPDATE' : 'CREATE',
      entityType: 'AUTHORIZED_USER',
      entityId: input.email.toLowerCase(),
      summary: `${existing ? 'แก้ไขสิทธิ์ผู้ใช้งาน' : 'เพิ่มผู้มีสิทธิ์ใช้งาน'} ${input.fullName} (${input.email}) [${input.role}]`,
      detail: {
        email: input.email.toLowerCase(),
        fullName: input.fullName,
        position: input.position,
        role: input.role,
        isActive: input.isActive,
      },
    });

    return Response.json({users}, {headers: PRIVATE_HEADERS});
  } catch (e) {
    return exportFailure(e);
  }
}

export async function DELETE(request: Request) {
  try {
    await guardExportRequest(request);
    const actor = await resolveActorFromRequest(request);
    if (actor.role !== 'ADMIN') {
      return Response.json(
        {error: 'เฉพาะผู้ดูแลระบบ (ADMIN) เท่านั้นที่สามารถลบสิทธิ์ผู้ใช้งานได้'},
        {status: 403, headers: PRIVATE_HEADERS},
      );
    }
    const input = DeleteUserSchema.parse(await readExportJson(request));
    const users = await deleteAuthorizedUser(input.email, actor.email);

    await recordInventoryAudit(request, {
      action: 'DELETE',
      entityType: 'AUTHORIZED_USER',
      entityId: input.email.toLowerCase(),
      summary: `ลบสิทธิ์ผู้ใช้งาน ${input.email.toLowerCase()}`,
    });

    return Response.json({users}, {headers: PRIVATE_HEADERS});
  } catch (e) {
    return exportFailure(e);
  }
}
