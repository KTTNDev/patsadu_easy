import {cookies} from 'next/headers';
import {INVENTORY_TOKEN_COOKIE} from '@/lib/auth/pin-auth';
import {PRIVATE_HEADERS} from '@/lib/procurement/exporters/api';

export const runtime = 'nodejs';

export async function POST() {
  (await cookies()).delete(INVENTORY_TOKEN_COOKIE);
  return Response.json({ok: true}, {headers: PRIVATE_HEADERS});
}
