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
    const placeholderSvg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="90" viewBox="0 0 120 90">' +
      '<rect width="120" height="90" rx="8" fill="#EEF2F6"/>' +
      '<rect x="38" y="24" width="44" height="32" rx="4" fill="none" stroke="#94A3B8" stroke-width="2"/>' +
      '<circle cx="50" cy="35" r="3.5" fill="#94A3B8"/>' +
      '<path d="M42 52 L56 40 L66 49 L73 43 L80 52" fill="none" stroke="#94A3B8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<text x="60" y="72" text-anchor="middle" font-family="sans-serif" font-size="10" fill="#64748B">ไม่มีรูปภาพ</text>' +
      '</svg>';
    return new Response(placeholderSvg, {
      status: 200,
      headers: {
        'Content-Type': 'image/svg+xml; charset=utf-8',
        'Cache-Control': 'private, max-age=300',
        'X-Content-Type-Options': 'nosniff',
      },
    });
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
