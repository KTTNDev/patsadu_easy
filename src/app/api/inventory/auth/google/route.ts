import {randomBytes} from 'node:crypto';
import {cookies} from 'next/headers';
import {NextResponse} from 'next/server';
import {
  isGoogleInventoryAuthConfigured,
  resolvePublicOrigin,
} from '@/lib/auth/inventory-auth';

export const runtime = 'nodejs';

const STATE_COOKIE = 'sarabun_inv_google_state';

export async function GET(request: Request) {
  const origin = resolvePublicOrigin(request);

  if (!isGoogleInventoryAuthConfigured()) {
    return NextResponse.redirect(`${origin}/m/inventory/login?error=not_configured`, 307);
  }

  const state = randomBytes(24).toString('hex');
  const redirectUri = `${origin}/api/inventory/auth/google/callback`;
  const isSecure = origin.startsWith('https://');

  (await cookies()).set(STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecure,
    path: '/api/inventory/auth/google',
    maxAge: 600,
  });

  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', process.env.GOOGLE_CLIENT_ID!.trim());
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', 'openid email profile');
  authUrl.searchParams.set('prompt', 'select_account');
  authUrl.searchParams.set('state', state);

  return NextResponse.redirect(authUrl.toString(), 307);
}
