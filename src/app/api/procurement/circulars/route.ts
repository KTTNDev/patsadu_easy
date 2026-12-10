import {z} from 'zod';
import {requireUser} from '@/lib/auth';
import {guardExportRequest, readExportJson, exportFailure, PRIVATE_HEADERS} from '@/lib/procurement/exporters/api';
import {ConflictError} from '@/lib/procurement/storage/sqlite';
import {
  deleteCircularCase,
  getCircularCase,
  listCircularCases,
  saveCircularCase,
} from '@/lib/procurement/circulars/storage';
import {StoredCircularCaseSchema} from '@/lib/procurement/circulars/schema';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  try {
    await requireUser();
  } catch {
    return Response.json({error: 'กรุณาเข้าสู่ระบบใหม่'}, {status: 401, headers: PRIVATE_HEADERS});
  }
  try {
    const id = new URL(request.url).searchParams.get('id');
    if (id) {
      const record = getCircularCase(id);
      if (!record) {
        return Response.json({error: 'ไม่พบชุดเอกสารหนังสือเวียน'}, {status: 404, headers: PRIVATE_HEADERS});
      }
      return Response.json(record, {headers: PRIVATE_HEADERS});
    }
    return Response.json({cases: listCircularCases()}, {headers: PRIVATE_HEADERS});
  } catch (e) {
    return exportFailure(e);
  }
}

export async function POST(request: Request) {
  try {
    await guardExportRequest(request);
    const body = z
      .object({
        record: StoredCircularCaseSchema,
        expectedVersion: z.number().int().positive().optional(),
      })
      .parse(await readExportJson(request));
    const saved = saveCircularCase(body.record, body.expectedVersion);
    return Response.json(saved, {headers: PRIVATE_HEADERS});
  } catch (e) {
    if (e instanceof ConflictError) {
      return Response.json({error: e.message}, {status: 409, headers: PRIVATE_HEADERS});
    }
    return exportFailure(e);
  }
}

export async function DELETE(request: Request) {
  try {
    await guardExportRequest(request);
    const id = z.string().min(1).max(200).parse(new URL(request.url).searchParams.get('id'));
    const deleted = deleteCircularCase(id);
    return Response.json({ok: deleted}, {headers: PRIVATE_HEADERS});
  } catch (e) {
    return exportFailure(e);
  }
}
