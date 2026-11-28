import {NextResponse, type NextRequest} from 'next/server';
import {
  INVENTORY_TOKEN_COOKIE,
  isInventoryOnlyMode,
  isPinAuthEnabled,
  resolvePinAuthSecret,
  verifyInventoryPinToken,
} from '@/lib/auth/pin-auth';

const INVENTORY_ONLY_REDIRECT_PREFIXES = [
  '/procurement',
  '/cases',
  '/home',
  '/desktop',
  '/welcome',
];

export async function proxy(request: NextRequest) {
  const {pathname} = request.nextUrl;

  // 1. Standalone Vercel Inventory-Only route guard
  if (isInventoryOnlyMode()) {
    const shouldRedirectToMobile =
      pathname === '/' ||
      INVENTORY_ONLY_REDIRECT_PREFIXES.some(
        prefix => pathname === prefix || pathname.startsWith(`${prefix}/`),
      );
    if (shouldRedirectToMobile) {
      const target = request.nextUrl.clone();
      target.pathname = '/m/inventory';
      target.search = '';
      return NextResponse.redirect(target, 307);
    }
  }

  // 2. Lightweight PIN JWT protection for /m/inventory/* and /api/inventory/*
  if (isPinAuthEnabled()) {
    const isMobilePage =
      pathname === '/m/inventory' ||
      (pathname.startsWith('/m/inventory/') && !pathname.startsWith('/m/inventory/login'));
    const isInventoryApi =
      pathname.startsWith('/api/inventory/') && !pathname.startsWith('/api/inventory/auth/');

    if (isMobilePage || isInventoryApi) {
      const token = request.cookies.get(INVENTORY_TOKEN_COOKIE)?.value ?? '';
      const valid = await verifyInventoryPinToken(token, resolvePinAuthSecret());
      if (!valid) {
        if (isInventoryApi) {
          return NextResponse.json(
            {error: 'กรุณาเข้าสู่ระบบด้วยรหัส PIN ก่อนใช้งาน'},
            {status: 401},
          );
        }
        const loginUrl = request.nextUrl.clone();
        loginUrl.pathname = '/m/inventory/login';
        loginUrl.search = '';
        return NextResponse.redirect(loginUrl, 307);
      }
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/',
    '/home',
    '/desktop',
    '/welcome',
    '/procurement/:path*',
    '/cases/:path*',
    '/m/inventory/:path*',
    '/api/inventory/:path*',
  ],
};
