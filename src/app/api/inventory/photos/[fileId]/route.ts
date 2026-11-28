import {requireUser} from '@/lib/auth';
import {PRIVATE_HEADERS} from '@/lib/procurement/exporters/api';
import {
  readInventoryPhoto,
  SAFE_PHOTO_ID_RE,
} from '@/lib/inventory/media/drive-photo-service';

export const runtime = 'nodejs';

export async function GET(
  _request: Request,
  context: {params: Promise<{fileId: string}>},
) {
  try {
    await requireUser();
  } catch {
    return Response.json({error: 'กรุณาเข้าสู่ระบบใหม่'}, {status: 401, headers: PRIVATE_HEADERS});
  }

  const {fileId} = await context.params;
  if (!SAFE_PHOTO_ID_RE.test(fileId)) {
    return Response.json({error: 'รหัสรูปภาพไม่ถูกต้อง'}, {status: 400, headers: PRIVATE_HEADERS});
  }

  const photo = await readInventoryPhoto(fileId);
  if (!photo) {
    return Response.json({error: 'ไม่พบรูปภาพ'}, {status: 404, headers: PRIVATE_HEADERS});
  }

  return new Response(new Uint8Array(photo.buffer), {
    status: 200,
    headers: {
      'Content-Type': photo.contentType,
      'Cache-Control': 'private, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
