import {cookies} from 'next/headers';
import {NextResponse} from 'next/server';
import {
  INVENTORY_TOKEN_COOKIE,
  isGoogleInventoryAuthConfigured,
  resolvePinAuthSecret,
  resolvePublicOrigin,
  signInventoryUserToken,
} from '@/lib/auth/inventory-auth';
import {
  appendAuditLog,
  findActiveAuthorizedUser,
} from '@/lib/inventory/security-service';

export const runtime = 'nodejs';

const STATE_COOKIE = 'sarabun_inv_google_state';

export async function GET(request: Request) {
  const origin = resolvePublicOrigin(request);
  const url = new URL(request.url);
  const code = url.searchParams.get('code') ?? '';
  const state = url.searchParams.get('state') ?? '';
  const oauthError = url.searchParams.get('error');

  const cookieStore = await cookies();
  const expectedState = cookieStore.get(STATE_COOKIE)?.value ?? '';
  cookieStore.delete(STATE_COOKIE);

  if (oauthError) {
    return NextResponse.redirect(`${origin}/m/inventory/login?error=cancelled`, 307);
  }

  if (!isGoogleInventoryAuthConfigured()) {
    return NextResponse.redirect(`${origin}/m/inventory/login?error=not_configured`, 307);
  }

  if (!code || !state || !expectedState || state !== expectedState) {
    return NextResponse.redirect(`${origin}/m/inventory/login?error=invalid_state`, 307);
  }

  try {
    const redirectUri = `${origin}/api/inventory/auth/google/callback`;
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: {'Content-Type': 'application/x-www-form-urlencoded'},
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
        client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });

    if (!tokenRes.ok) {
      return NextResponse.redirect(`${origin}/m/inventory/login?error=token_failed`, 307);
    }

    const tokenJson = (await tokenRes.json()) as {access_token?: string};
    if (!tokenJson.access_token) {
      return NextResponse.redirect(`${origin}/m/inventory/login?error=token_failed`, 307);
    }

    const userInfoRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: {Authorization: `Bearer ${tokenJson.access_token}`},
    });
    if (!userInfoRes.ok) {
      return NextResponse.redirect(`${origin}/m/inventory/login?error=userinfo_failed`, 307);
    }

    const profile = (await userInfoRes.json()) as {
      email?: string;
      email_verified?: boolean;
      name?: string;
      picture?: string;
    };

    const email = (profile.email ?? '').trim().toLowerCase();
    if (!email || profile.email_verified === false) {
      return NextResponse.redirect(`${origin}/m/inventory/login?error=unverified_email`, 307);
    }

    const authorized = await findActiveAuthorizedUser(email, profile.name);
    if (!authorized) {
      await appendAuditLog({
        actorEmail: email,
        actorName: profile.name || email,
        actorPosition: '',
        action: 'LOGIN_DENIED',
        entityType: 'AUTH',
        entityId: email,
        summary: `ปฏิเสธการเข้าสู่ระบบ: อีเมล ${email} ไม่มีสิทธิ์ในตาราง AuthorizedUsers`,
      }).catch(() => undefined);

      return NextResponse.redirect(
        `${origin}/m/inventory/login?error=unauthorized&email=${encodeURIComponent(email)}`,
        307,
      );
    }

    const jwt = await signInventoryUserToken(
      {
        authMethod: 'google',
        email: authorized.email,
        fullName: authorized.fullName,
        position: authorized.position,
        role: authorized.role,
        picture: profile.picture,
      },
      resolvePinAuthSecret(),
      '14d',
    );

    const isSecure = origin.startsWith('https://');
    cookieStore.set(INVENTORY_TOKEN_COOKIE, jwt, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isSecure,
      path: '/',
      maxAge: 60 * 60 * 24 * 14,
    });

    await appendAuditLog({
      actorEmail: authorized.email,
      actorName: authorized.fullName,
      actorPosition: authorized.position,
      action: 'LOGIN',
      entityType: 'AUTH',
      entityId: authorized.email,
      summary: `เข้าสู่ระบบด้วย Google (${authorized.fullName})`,
    }).catch(() => undefined);

    return NextResponse.redirect(`${origin}/m/inventory`, 307);
  } catch (err) {
    console.error('[inventory-google-auth] callback error:', err);
    return NextResponse.redirect(`${origin}/m/inventory/login?error=server_error`, 307);
  }
}
