import {cookies} from 'next/headers';
import {
  INVENTORY_TOKEN_COOKIE,
  isGoogleInventoryAuthConfigured,
  isGoogleInventoryAuthEnabled,
  isInventoryAuthRequired,
  isPinAuthEnabled,
  resolvePinAuthSecret,
  verifyInventorySessionToken,
} from '@/lib/auth/inventory-auth';
import {PRIVATE_HEADERS} from '@/lib/procurement/exporters/api';

export const runtime = 'nodejs';

export async function GET() {
  const token = (await cookies()).get(INVENTORY_TOKEN_COOKIE)?.value ?? '';
  const user = await verifyInventorySessionToken(token, resolvePinAuthSecret());

  return Response.json(
    {
      authenticated: Boolean(user),
      user,
      googleConfigured: isGoogleInventoryAuthConfigured(),
      googleEnabled: isGoogleInventoryAuthEnabled(),
      pinEnabled: isPinAuthEnabled(),
      authRequired: isInventoryAuthRequired(),
    },
    {headers: PRIVATE_HEADERS},
  );
}
