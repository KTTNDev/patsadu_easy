import {
  exportFailure,
  guardExportRequest,
  limitedBody,
  PRIVATE_HEADERS,
} from '@/lib/procurement/exporters/api';
import {uploadInventoryPhoto} from '@/lib/inventory/media/drive-photo-service';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    await guardExportRequest(request);
    const contentType = request.headers.get('content-type') || '';
    if (!contentType.includes('multipart/form-data')) {
      return Response.json(
        {error: 'กรุณาอัปโหลดไฟล์รูปภาพผ่าน multipart/form-data'},
        {status: 400, headers: PRIVATE_HEADERS},
      );
    }

    const body = await limitedBody(request, 12 * 1024 * 1024);
    const form = await new Request(request.url, {
      method: 'POST',
      headers: {'Content-Type': contentType},
      body: new Uint8Array(body),
    }).formData();

    const file = form.get('file');
    if (!(file instanceof File) || !file.size) {
      return Response.json(
        {error: 'กรุณาเลือกหรือถ่ายรูปภาพก่อนอัปโหลด'},
        {status: 400, headers: PRIVATE_HEADERS},
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const uploaded = await uploadInventoryPhoto(buffer, file.name || 'mobile-photo.jpg');
    return Response.json(uploaded, {headers: PRIVATE_HEADERS});
  } catch (e) {
    return exportFailure(e);
  }
}
