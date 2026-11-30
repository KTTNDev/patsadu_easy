import {
  exportFailure,
  guardExportRequest,
  PRIVATE_HEADERS,
} from '@/lib/procurement/exporters/api';
import {listAuditLogs} from '@/lib/inventory/security-service';

export const runtime = 'nodejs';

export async function GET(request: Request) {
  try {
    await guardExportRequest(request);
    const url = new URL(request.url);
    const limit = Math.min(500, Math.max(10, Number(url.searchParams.get('limit') || 150)));
    const logs = await listAuditLogs(limit);
    return Response.json({logs}, {headers: PRIVATE_HEADERS});
  } catch (e) {
    return exportFailure(e);
  }
}
