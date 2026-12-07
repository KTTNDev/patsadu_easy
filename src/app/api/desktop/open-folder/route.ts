import {spawn} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {z} from 'zod';
import {requireUser} from '@/lib/auth';
import {PRIVATE_HEADERS} from '@/lib/procurement/exporters/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const BodySchema = z.object({
  folder: z.string().trim().min(1).max(500),
});

export async function POST(request: Request) {
  try {
    await requireUser();
  } catch {
    return Response.json({error: 'กรุณาเข้าสู่ระบบใหม่'}, {status: 401, headers: PRIVATE_HEADERS});
  }

  try {
    const {folder} = BodySchema.parse(await request.json());
    if (!path.isAbsolute(folder)) {
      return Response.json({error: 'ต้องระบุพาธโฟลเดอร์แบบเต็ม'}, {status: 400, headers: PRIVATE_HEADERS});
    }
    const resolved = path.resolve(folder);
    if (!fs.existsSync(resolved)) {
      fs.mkdirSync(resolved, {recursive: true});
    }
    if (!fs.statSync(resolved).isDirectory()) {
      return Response.json({error: 'พาธที่ระบุไม่ใช่โฟลเดอร์'}, {status: 400, headers: PRIVATE_HEADERS});
    }

    if (process.platform === 'win32') {
      const child = spawn('explorer.exe', [resolved], {detached: true, stdio: 'ignore'});
      child.unref();
    } else if (process.platform === 'darwin') {
      const child = spawn('open', [resolved], {detached: true, stdio: 'ignore'});
      child.unref();
    } else {
      const child = spawn('xdg-open', [resolved], {detached: true, stdio: 'ignore'});
      child.unref();
    }

    return Response.json({ok: true, folder: resolved}, {headers: PRIVATE_HEADERS});
  } catch (e) {
    return Response.json(
      {error: e instanceof Error ? e.message : 'เปิดโฟลเดอร์ไม่สำเร็จ'},
      {status: 400, headers: PRIVATE_HEADERS},
    );
  }
}
