import {cookies} from 'next/headers';
import {z} from 'zod';
import {
  INVENTORY_TOKEN_COOKIE,
  isPinAuthEnabled,
  resolvePinAuthSecret,
  signInventoryPinToken,
  verifyPinConstantTime,
} from '@/lib/auth/pin-auth';
import {PRIVATE_HEADERS} from '@/lib/procurement/exporters/api';

export const runtime = 'nodejs';

const LoginBodySchema = z.object({
  pin: z.string().trim().min(1).max(32),
});

export async function POST(request: Request) {
  try {
    if (!isPinAuthEnabled()) {
      return Response.json({ok: true, bypass: true}, {headers: PRIVATE_HEADERS});
    }

    const raw = await request.json().catch(() => null);
    const parsed = LoginBodySchema.safeParse(raw);
    if (!parsed.success) {
      return Response.json(
        {error: 'กรุณากรอกรหัส PIN ให้ครบถ้วน'},
        {status: 400, headers: PRIVATE_HEADERS},
      );
    }

    const expectedPin = process.env.INVENTORY_ACCESS_PIN!.trim();
    if (!verifyPinConstantTime(parsed.data.pin, expectedPin)) {
      return Response.json(
        {error: 'รหัส PIN ไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง'},
        {status: 401, headers: PRIVATE_HEADERS},
      );
    }

    const token = await signInventoryPinToken(resolvePinAuthSecret(), '30d');
    const isSecure =
      process.env.NODE_ENV === 'production' &&
      (process.env.VERCEL === '1' || process.env.APP_URL?.startsWith('https://'));

    (await cookies()).set(INVENTORY_TOKEN_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: Boolean(isSecure),
      path: '/',
      maxAge: 60 * 60 * 24 * 30,
    });

    return Response.json({ok: true}, {headers: PRIVATE_HEADERS});
  } catch (e) {
    return Response.json(
      {error: e instanceof Error ? e.message : 'เข้าสู่ระบบไม่สำเร็จ'},
      {status: 500, headers: PRIVATE_HEADERS},
    );
  }
}
