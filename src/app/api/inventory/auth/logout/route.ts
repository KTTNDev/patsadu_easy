import {cookies} from 'next/headers';
import {INVENTORY_TOKEN_COOKIE} from '@/lib/auth/inventory-auth';
import {recordInventoryAudit} from '@/lib/inventory/security-service';
import {PRIVATE_HEADERS} from '@/lib/procurement/exporters/api';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  await recordInventoryAudit(request, {
    action: 'LOGOUT',
    entityType: 'AUTH',
    summary: 'ออกจากระบบและล้างแคชบนอุปกรณ์',
  });

  (await cookies()).delete(INVENTORY_TOKEN_COOKIE);

  const headers: Record<string, string> = {
    ...PRIVATE_HEADERS,
  };
  if (request.url.startsWith('https://') || request.headers.get('x-forwarded-proto') === 'https') {
    headers['Clear-Site-Data'] = '"cache", "storage"';
  }

  return Response.json({ok: true}, {headers});
}
