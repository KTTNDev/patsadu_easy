import {cookies} from 'next/headers';
import {NextResponse} from 'next/server';
import {z} from 'zod';
import {
  INVENTORY_TOKEN_COOKIE,
  resolvePinAuthSecret,
  verifyInventorySessionToken,
} from '@/lib/auth/inventory-auth';
import {
  buildDocumentShareFlex,
  buildLiffDeepLink,
  isLineMessagingConfigured,
  pushLineMessage,
} from '@/lib/inventory/line-client';
import {PRIVATE_HEADERS} from '@/lib/procurement/exporters/api';

export const runtime = 'nodejs';

const SendDocSchema = z.object({
  title: z.string().trim().min(1).max(300),
  subtitle: z.string().trim().max(300).default('เอกสารราชการ A4'),
  docKind: z.string().trim().min(1).max(80),
  fiscalYearBE: z.number().int().optional(),
  period: z.string().optional(),
  materialId: z.string().optional(),
  requisitionId: z.string().optional(),
});

export async function POST(request: Request) {
  try {
    const token = (await cookies()).get(INVENTORY_TOKEN_COOKIE)?.value ?? '';
    const session = await verifyInventorySessionToken(token, resolvePinAuthSecret());
    if (!session?.lineUserId) {
      return NextResponse.json(
        {error: 'กรุณาเปิดใช้งานผ่าน LINE LIFF และผูกบัญชีก่อนส่งเอกสารเข้าแชท LINE'},
        {status: 400, headers: PRIVATE_HEADERS},
      );
    }

    const body = SendDocSchema.parse(await request.json());
    if (!isLineMessagingConfigured()) {
      return NextResponse.json(
        {ok: true, skipped: true, message: 'ยังไม่ได้ตั้งค่า LINE_CHANNEL_ACCESS_TOKEN'},
        {headers: PRIVATE_HEADERS},
      );
    }

    const appUrl = (process.env.APP_URL ?? 'https://localhost:3000').replace(/\/+$/, '');
    const viewUrl = buildLiffDeepLink({
      tab: 'reports',
      docId: body.requisitionId || body.materialId || body.docKind,
    });
    const docxParams = new URLSearchParams({kind: body.docKind});
    if (body.fiscalYearBE) docxParams.set('fiscalYearBE', String(body.fiscalYearBE));
    if (body.period) docxParams.set('period', body.period);
    if (body.materialId) docxParams.set('materialId', body.materialId);
    if (body.requisitionId) docxParams.set('requisitionId', body.requisitionId);
    const docxUrl = `${appUrl}/m/inventory?tab=reports&${docxParams.toString()}`;

    const flex = buildDocumentShareFlex({
      title: body.title,
      subtitle: body.subtitle,
      viewUrl,
      docxUrl,
    });
    const sent = await pushLineMessage(session.lineUserId, [flex]);
    return NextResponse.json({ok: sent}, {headers: PRIVATE_HEADERS});
  } catch (e) {
    return NextResponse.json(
      {error: e instanceof Error ? e.message : 'ส่งเอกสารเข้าแชท LINE ไม่สำเร็จ'},
      {status: 400, headers: PRIVATE_HEADERS},
    );
  }
}
