import 'server-only';
import {NextResponse} from 'next/server';
import {z} from 'zod';
import {
  INVENTORY_TOKEN_COOKIE,
  resolvePinAuthSecret,
  signInventoryUserToken,
  type InventorySessionUser,
  type InventoryUserRole,
} from '@/lib/auth/inventory-auth';
import {isPinAuthEnabled, verifyPinConstantTime} from '@/lib/auth/pin-auth';
import {transitionRequisitionStatus} from '@/lib/inventory/fifo-engine';
import {resolveThaiFiscalPeriod} from '@/lib/inventory/fiscal-period';
import {
  buildMaterialSearchCarouselFlex,
  buildPendingRequisitionsFlex,
  buildPeriodSummaryFlex,
  replyLineMessage,
  verifyLineIdToken,
  verifyLineWebhookSignature,
  type LineMessagePayload,
  type VerifiedLineProfile,
} from '@/lib/inventory/line-client';
import {todayBangkokIsoDate} from '@/lib/inventory/mobile-service';
import {buildFiscalYearSummary} from '@/lib/inventory/reports';
import {listAuthorizedUsers, recordInventoryAudit} from '@/lib/inventory/security-service';
import {getActiveInventoryRepository} from '@/lib/inventory/server-context';
import type {LineBinding} from '@/lib/inventory/types';
import {PRIVATE_HEADERS} from '@/lib/procurement/exporters/api';

const ExchangeTokenSchema = z.object({
  action: z.literal('EXCHANGE_TOKEN'),
  idToken: z.string().min(1),
});

const BindAccountSchema = z.object({
  action: z.literal('BIND_ACCOUNT'),
  idToken: z.string().min(1),
  staffId: z.string().default(''),
  email: z.string().default(''),
  pin: z.string().optional(),
  notifyRequisition: z.boolean().default(true),
  notifyLowStock: z.boolean().default(true),
});

const LineAuthBodySchema = z.discriminatedUnion('action', [
  ExchangeTokenSchema,
  BindAccountSchema,
]);

function setSessionCookie(response: NextResponse, token: string): void {
  const isSecure =
    process.env.NODE_ENV === 'production' &&
    (process.env.VERCEL === '1' || process.env.APP_URL?.startsWith('https://'));
  response.cookies.set(INVENTORY_TOKEN_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: Boolean(isSecure),
    path: '/',
    maxAge: 60 * 60 * 24 * 14,
  });
}

export async function processLineAuthAction(
  body: unknown,
  request: Request,
  deps: {
    verifyIdToken?: (idToken: string) => Promise<VerifiedLineProfile>;
  } = {},
): Promise<NextResponse> {
  const parsed = LineAuthBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {error: 'ข้อมูลยืนยันตัวตน LINE ไม่ครบถ้วน'},
      {status: 400, headers: PRIVATE_HEADERS},
    );
  }

  const verifyFn = deps.verifyIdToken ?? (token => verifyLineIdToken(token));
  let profile: VerifiedLineProfile;
  try {
    profile = await verifyFn(parsed.data.idToken);
  } catch (e) {
    return NextResponse.json(
      {error: e instanceof Error ? e.message : 'ตรวจสอบ LINE Token ไม่สำเร็จ'},
      {status: 401, headers: PRIVATE_HEADERS},
    );
  }

  const repo = getActiveInventoryRepository();
  const [record, authorizedUsers] = await Promise.all([
    repo.load(),
    listAuthorizedUsers(),
  ]);
  const state = record.data;
  const activeBindings = (state.lineBindings ?? []).filter(b => b.isActive);

  if (parsed.data.action === 'EXCHANGE_TOKEN') {
    const existing = activeBindings.find(b => b.lineUserId === profile.lineUserId);
    if (!existing) {
      return NextResponse.json(
        {
          status: 'NEEDS_BINDING',
          profile,
          staffOptions: state.staffDirectory
            .filter(s => s.isActive)
            .map(s => ({
              id: s.id,
              fullName: `${s.prefix}${s.fullName}`.trim(),
              position: s.position,
              subUnit: s.subUnit,
            })),
          authorizedOptions: authorizedUsers
            .filter(u => u.isActive)
            .map(u => ({
              email: u.email,
              fullName: u.fullName,
              position: u.position,
              role: u.role,
            })),
        },
        {headers: PRIVATE_HEADERS},
      );
    }

    const authUser = existing.email
      ? authorizedUsers.find(u => u.isActive && u.email.toLowerCase() === existing.email.toLowerCase())
      : undefined;
    const staff = existing.staffId
      ? state.staffDirectory.find(s => s.id === existing.staffId)
      : undefined;

    const sessionUser: InventorySessionUser = {
      authMethod: 'line',
      email: authUser?.email || existing.email || `${profile.lineUserId}@line.local`,
      fullName:
        authUser?.fullName ||
        (staff ? `${staff.prefix}${staff.fullName}`.trim() : '') ||
        existing.displayName ||
        profile.displayName,
      position: authUser?.position || staff?.position || 'เจ้าหน้าที่',
      role: authUser?.role === 'ADMIN' ? 'ADMIN' : 'STAFF',
      picture: profile.pictureUrl || existing.pictureUrl || undefined,
      lineUserId: profile.lineUserId,
      staffId: existing.staffId || undefined,
    };

    const jwt = await signInventoryUserToken(sessionUser, resolvePinAuthSecret(), '14d');
    const res = NextResponse.json(
      {status: 'AUTHENTICATED', user: sessionUser, binding: existing},
      {headers: PRIVATE_HEADERS},
    );
    setSessionCookie(res, jwt);
    return res;
  }

  // Action: BIND_ACCOUNT
  const {staffId, email, pin, notifyRequisition, notifyLowStock} = parsed.data;
  const normalizedEmail = email.trim().toLowerCase();
  const matchedAuthUser = normalizedEmail
    ? authorizedUsers.find(u => u.isActive && u.email.toLowerCase() === normalizedEmail)
    : undefined;
  const matchedStaff = staffId
    ? state.staffDirectory.find(s => s.id === staffId)
    : undefined;

  if (!matchedStaff && !matchedAuthUser) {
    return NextResponse.json(
      {error: 'กรุณาเลือกรายชื่อเจ้าหน้าที่ที่ต้องการผูกบัญชี'},
      {status: 400, headers: PRIVATE_HEADERS},
    );
  }

  let resolvedRole: InventoryUserRole = 'STAFF';
  const wantsAdmin = matchedAuthUser?.role === 'ADMIN' || Boolean(pin?.trim());
  if (wantsAdmin) {
    if (isPinAuthEnabled()) {
      const expectedPin = (process.env.INVENTORY_ACCESS_PIN ?? '').trim();
      if (!pin?.trim() || !verifyPinConstantTime(pin.trim(), expectedPin)) {
        return NextResponse.json(
          {error: 'รหัส PIN เจ้าหน้าที่พัสดุไม่ถูกต้อง'},
          {status: 401, headers: PRIVATE_HEADERS},
        );
      }
      resolvedRole = 'ADMIN';
    } else if (matchedAuthUser?.role === 'ADMIN') {
      resolvedRole = 'ADMIN';
    }
  }

  const binding: LineBinding = {
    lineUserId: profile.lineUserId,
    email: matchedAuthUser?.email || normalizedEmail || '',
    staffId: matchedStaff?.id || '',
    displayName: profile.displayName,
    pictureUrl: profile.pictureUrl,
    notifyRequisition,
    notifyLowStock,
    linkedAt: new Date().toISOString(),
    isActive: true,
  };

  await repo.update(curr => ({
    ...curr,
    lineBindings: [
      ...(curr.lineBindings ?? []).filter(b => b.lineUserId !== binding.lineUserId),
      binding,
    ],
  }));

  const sessionUser: InventorySessionUser = {
    authMethod: 'line',
    email: binding.email || `${profile.lineUserId}@line.local`,
    fullName:
      matchedAuthUser?.fullName ||
      (matchedStaff ? `${matchedStaff.prefix}${matchedStaff.fullName}`.trim() : '') ||
      profile.displayName,
    position: matchedAuthUser?.position || matchedStaff?.position || 'เจ้าหน้าที่',
    role: resolvedRole,
    picture: profile.pictureUrl || undefined,
    lineUserId: profile.lineUserId,
    staffId: binding.staffId || undefined,
  };

  await recordInventoryAudit(request, {
    action: 'LINK_LINE_ACCOUNT',
    entityType: 'LINE_BINDING',
    entityId: profile.lineUserId,
    summary: `ผูกบัญชี LINE (${profile.displayName}) กับ ${sessionUser.fullName} (${resolvedRole})`,
    detail: {lineUserId: profile.lineUserId, staffId: binding.staffId, role: resolvedRole},
  });

  const jwt = await signInventoryUserToken(sessionUser, resolvePinAuthSecret(), '14d');
  const res = NextResponse.json(
    {status: 'AUTHENTICATED', user: sessionUser, binding},
    {headers: PRIVATE_HEADERS},
  );
  setSessionCookie(res, jwt);
  return res;
}

interface LineWebhookEvent {
  type: string;
  replyToken?: string;
  source?: {
    type?: string;
    userId?: string;
  };
  message?: {
    type?: string;
    text?: string;
  };
  postback?: {
    data?: string;
  };
}

function getCurrentFiscalYearBE(): number {
  const today = todayBangkokIsoDate();
  const [y, m] = today.split('-').map(Number);
  return y + 543 + (m >= 10 ? 1 : 0);
}

function getCurrentQuarter(): 'Q1' | 'Q2' | 'Q3' | 'Q4' {
  const today = todayBangkokIsoDate();
  const m = Number(today.split('-')[1]);
  if (m >= 10) return 'Q1';
  if (m <= 3) return 'Q2';
  if (m <= 6) return 'Q3';
  return 'Q4';
}

export async function processLineWebhookPayload(
  rawBody: string,
  signature: string | null,
  request: Request,
  options: {
    channelSecret?: string;
    accessToken?: string;
    fetchImpl?: typeof fetch;
  } = {},
): Promise<{status: number; body: Record<string, unknown>; replies: LineMessagePayload[][]}> {
  if (!verifyLineWebhookSignature(rawBody, signature, options.channelSecret)) {
    return {status: 401, body: {error: 'Invalid LINE signature'}, replies: []};
  }

  let parsed: {events?: LineWebhookEvent[]} = {};
  try {
    parsed = JSON.parse(rawBody) as {events?: LineWebhookEvent[]};
  } catch {
    return {status: 400, body: {error: 'Invalid JSON body'}, replies: []};
  }

  const events = Array.isArray(parsed.events) ? parsed.events : [];
  if (events.length === 0) {
    return {status: 200, body: {ok: true, handled: 0}, replies: []};
  }

  const repo = getActiveInventoryRepository();
  const replies: LineMessagePayload[][] = [];

  for (const event of events) {
    const replyToken = event.replyToken ?? '';
    const lineUserId = event.source?.userId ?? '';

    if (event.type === 'message' && event.message?.type === 'text') {
      const text = (event.message.text ?? '').trim();
      const record = await repo.load();
      const state = record.data;

      const searchMatch = text.match(/^(?:เช็ก|เช็ค|ค้นหา)\s+(.+)$/i);
      if (searchMatch) {
        const query = searchMatch[1].trim();
        const q = query.toLowerCase();
        const qtyByMat = new Map<string, number>();
        for (const lot of state.lots) {
          qtyByMat.set(
            lot.materialId,
            (qtyByMat.get(lot.materialId) ?? 0) + Math.max(0, lot.remainingQty - lot.reservedQty),
          );
        }
        const matched = state.materials
          .filter(
            m =>
              !m.isArchived &&
              (m.name.toLowerCase().includes(q) ||
                m.code.toLowerCase().includes(q) ||
                m.specification.toLowerCase().includes(q)),
          )
          .map(m => ({
            id: m.id,
            name: m.name,
            unit: m.unit,
            availableQty: qtyByMat.get(m.id) ?? 0,
            storageLocation: m.storageLocation,
            photoUrl: m.photoUrl,
          }));

        const messages: LineMessagePayload[] =
          matched.length > 0
            ? [buildMaterialSearchCarouselFlex(matched, query)]
            : [{type: 'text', text: `ไม่พบรายการพัสดุที่ตรงกับ "${query}"`}];
        replies.push(messages);
        if (replyToken) await replyLineMessage(replyToken, messages, options);
        continue;
      }

      if (/^(?:รายงาน|สรุปยอด)$/i.test(text)) {
        const fy = getCurrentFiscalYearBE();
        const quarter = getCurrentQuarter();
        const period = resolveThaiFiscalPeriod({
          mode: quarter,
          fiscalYearBE: fy,
        });
        const summary = buildFiscalYearSummary(state, fy, {
          periodLabel: period.uiPeriodLabel,
          periodStart: period.startDateISO,
          periodEnd: period.endDateISO,
        });
        const flex = buildPeriodSummaryFlex({
          fiscalYearBE: fy,
          periodLabel: summary.periodLabel,
          openingAmount: summary.totals.openingAmount,
          purchaseAmount: summary.totals.totalInAmount,
          outAmount: summary.totals.totalOutAmount,
          closingAmount: summary.totals.closingAmount,
          lowStockCount: summary.lowStockMaterialIds.length,
        });
        replies.push([flex]);
        if (replyToken) await replyLineMessage(replyToken, [flex], options);
        continue;
      }

      if (/^(?:ค้างเซ็น|ใบเบิก)$/i.test(text)) {
        const pending = state.requisitions
          .filter(r => r.status === 'PENDING_SIGNATURE')
          .map(r => ({
            id: r.id,
            runningNo: r.requisitionRunningNo,
            fiscalYearBE: r.fiscalYearBE,
            requesterName: r.requesterName,
            requestDate: r.requestDate,
            lineCount: r.lines.length,
          }));
        const messages: LineMessagePayload[] =
          pending.length > 0
            ? [buildPendingRequisitionsFlex(pending)]
            : [{type: 'text', text: 'ไม่มีใบเบิกวัสดุค้างเซ็นในขณะนี้'}];
        replies.push(messages);
        if (replyToken) await replyLineMessage(replyToken, messages, options);
        continue;
      }
    }

    if (event.type === 'postback' && event.postback?.data) {
      const params = new URLSearchParams(event.postback.data);
      const action = params.get('action');
      const reqId = params.get('id') ?? '';

      if (action === 'COMMIT_REQ' && reqId) {
        const [record, authorizedUsers] = await Promise.all([
          repo.load(),
          listAuthorizedUsers(),
        ]);
        const binding = (record.data.lineBindings ?? []).find(
          b => b.isActive && b.lineUserId === lineUserId,
        );
        const authUser = binding?.email
          ? authorizedUsers.find(
              u => u.isActive && u.email.toLowerCase() === binding.email.toLowerCase(),
            )
          : undefined;

        if (!binding || authUser?.role !== 'ADMIN') {
          const denied: LineMessagePayload[] = [
            {
              type: 'text',
              text: 'เฉพาะเจ้าหน้าที่พัสดุ (ADMIN) ที่ผูกบัญชี LINE แล้วเท่านั้นที่สามารถยืนยันตัดสต๊อกผ่านแชทได้',
            },
          ];
          replies.push(denied);
          if (replyToken) await replyLineMessage(replyToken, denied, options);
          continue;
        }

        try {
          const committedDate = todayBangkokIsoDate();
          const updated = await repo.update(
            state =>
              transitionRequisitionStatus(state, reqId, 'COMMIT_AFTER_SIGNATURE', {
                committedDate,
              }).state,
          );
          const committedReq = updated.data.requisitions.find(r => r.id === reqId);
          await recordInventoryAudit(request, {
            action: 'COMMIT',
            entityType: 'REQUISITION',
            entityId: reqId,
            summary: `ยืนยันตัดสต๊อกผ่าน LINE Chat (${committedReq ? `${committedReq.requisitionRunningNo}/${committedReq.fiscalYearBE}` : reqId}) โดย ${authUser.fullName}`,
            detail: {lineUserId, via: 'LINE_POSTBACK'},
          });
          const okMsg: LineMessagePayload[] = [
            {
              type: 'text',
              text: `ยืนยันตัดสต๊อกใบเบิก ${committedReq ? `${committedReq.requisitionRunningNo}/${committedReq.fiscalYearBE}` : reqId} เรียบร้อยแล้ว`,
            },
          ];
          replies.push(okMsg);
          if (replyToken) await replyLineMessage(replyToken, okMsg, options);
        } catch (err) {
          const errMsg: LineMessagePayload[] = [
            {
              type: 'text',
              text: `ไม่สามารถตัดสต๊อกได้: ${err instanceof Error ? err.message : 'เกิดข้อผิดพลาด'}`,
            },
          ];
          replies.push(errMsg);
          if (replyToken) await replyLineMessage(replyToken, errMsg, options);
        }
      }
    }
  }

  return {status: 200, body: {ok: true, handled: events.length}, replies};
}
