import {NextResponse, type NextRequest} from 'next/server';
import {
  INVENTORY_TOKEN_COOKIE,
  isInventoryAuthRequired,
  isInventoryOnlyMode,
  resolvePinAuthSecret,
  verifyInventorySessionToken,
} from '@/lib/auth/inventory-auth';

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

  // 2. Google OAuth / PIN / LINE LIFF JWT protection for /m/inventory/* and /api/inventory/*
  if (isInventoryAuthRequired()) {
    const isPublicLineWebhook = pathname === '/api/line/webhook' || pathname.startsWith('/api/line/webhook/');
    if (isPublicLineWebhook) {
      return NextResponse.next();
    }
    const isMobilePage =
      pathname === '/m/inventory' ||
      (pathname.startsWith('/m/inventory/') &&
        !pathname.startsWith('/m/inventory/login') &&
        !pathname.startsWith('/m/inventory/liff'));
    const isInventoryApi =
      pathname.startsWith('/api/inventory/') && !pathname.startsWith('/api/inventory/auth/');

    if (isMobilePage || isInventoryApi) {
      const token = request.cookies.get(INVENTORY_TOKEN_COOKIE)?.value ?? '';
      const session = await verifyInventorySessionToken(token, resolvePinAuthSecret());
      if (!session) {
        if (isInventoryApi) {
          return NextResponse.json(
            {error: 'กรุณาเข้าสู่ระบบก่อนใช้งาน'},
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
