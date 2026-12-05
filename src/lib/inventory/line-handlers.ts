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
  buildActivityTimelineFlex,
  buildAssetSearchCarouselFlex,
  buildBotHelpFlex,
  buildDefaultQuickReply,
  buildLowStockListFlex,
  buildMaterialSearchCarouselFlex,
  buildPendingRequisitionsFlex,
  buildPeriodSummaryFlex,
  buildUnboundAccountFlex,
  buildVoomAnnouncementDraftText,
  replyLineMessage,
  verifyLineIdToken,
  verifyLineWebhookSignature,
  type LineMessagePayload,
  type TimelineEventItem,
  type VerifiedLineProfile,
} from '@/lib/inventory/line-client';
import {todayBangkokIsoDate} from '@/lib/inventory/mobile-service';
import {buildFiscalYearSummary} from '@/lib/inventory/reports';
import {listAuthorizedUsers, recordInventoryAudit} from '@/lib/inventory/security-service';
import {getActiveInventoryRepository} from '@/lib/inventory/server-context';
import type {InventoryDomainState, LineBinding} from '@/lib/inventory/types';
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

type BotIntent =
  | {type: 'HELP'}
  | {type: 'TIMELINE'}
  | {type: 'VOOM_DRAFT'}
  | {type: 'LOW_STOCK'}
  | {type: 'SUMMARY'}
  | {type: 'PENDING'}
  | {type: 'ASSET_SEARCH'; query: string}
  | {type: 'MATERIAL_SEARCH'; query: string; fallbackToAsset: boolean};

const THAI_QUESTION_SUFFIX_RE =
  /(?:เหลือเท่าไหร่|เหลือเท่าไร|เหลืออยู่เท่าไหร่|เหลืออยู่เท่าไร|เหลือกี่[^\s?]*|เหลือมั้ย|เหลือไหม|เหลือมั๊ย|มีกี่[^\s?]*|มีเหลือไหม|มีเหลือมั้ย|มีไหม|มีมั้ย|มีมั๊ย|คงเหลือเท่าไหร่|คงเหลือ|อยู่ที่ไหน|อยู่ตู้ไหน|อยู่ชั้นไหน|อยู่ห้องไหน|เก็บที่ไหน|เก็บไว้ที่ไหน|ในคลัง|ในสต็อก|ในสต๊อก|บ้าง|ป่าว|หรือเปล่า|รึเปล่า|ครับ|ค่ะ|คะ|นะ|หน่อย|จ้า|จ๊ะ|\?|？)+/gi;

const THAI_QUESTION_PREFIX_RE =
  /^(?:ขอถาม|ขอเช็ก|ขอเช็ค|ขอทราบ|อยากรู้ว่า|อยากรู้|ช่วยเช็ก|ช่วยเช็ค|ช่วยดู|เช็กยอด|เช็คยอด|เช็กสต็อก|เช็คสต็อก|เช็กสต๊อก|เช็คสต๊อก|เช็ก|เช็ค|ค้นหา|ดูสต็อก|ดูสต๊อก|ดูยอด|สต็อก|สต๊อก|ถามเรื่อง|ถามว่า|มี|ยอดคงเหลือ|คงเหลือ)\s*/i;

export function extractThaiSearchKeyword(raw: string): string {
  let s = raw.trim();
  s = s.replace(THAI_QUESTION_PREFIX_RE, '').trim();
  s = s.replace(THAI_QUESTION_SUFFIX_RE, ' ').trim();
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}

export function parseThaiInventoryIntent(rawText: string): BotIntent {
  const text = rawText.trim();
  if (!text) return {type: 'HELP'};

  if (/^(?:สวัสดี|หวัดดี|ดีครับ|ดีค่ะ|ช่วยด้วย|ช่วย|วิธีใช้|คู่มือ|คำสั่ง|เมนู|ถามอะไรได้บ้าง|help|hi|hello)$/i.test(text)) {
    return {type: 'HELP'};
  }

  if (/(?:ไทม์ไลน์|timeline|ความเคลื่อนไหว|ประวัติล่าสุด|กิจกรรมล่าสุด|อัปเดตล่าสุด|^ล่าสุด$)/i.test(text)) {
    return {type: 'TIMELINE'};
  }

  if (/(?:voom|ร่างโพสต์|ข้อความประกาศ|โพสต์ประกาศ|สร้างโพสต์)/i.test(text)) {
    return {type: 'VOOM_DRAFT'};
  }

  if (/(?:ใกล้หมด|ต่ำกว่าเกณฑ์|พัสดุหมด|ของหมด|ต้องสั่งซื้อ|สต็อกต่ำ|สต๊อกต่ำ)/i.test(text)) {
    return {type: 'LOW_STOCK'};
  }

  if (/^(?:รายงาน|สรุปยอด|สรุปคลัง|สรุปพัสดุ|ยอดคลัง)$/i.test(text)) {
    return {type: 'SUMMARY'};
  }

  if (/^(?:ค้างเซ็น|ใบเบิก|ใบเบิกค้างเซ็น|รอเซ็น|รออนุมัติ)$/i.test(text)) {
    return {type: 'PENDING'};
  }

  const assetExplicit = text.match(/^(?:ครุภัณฑ์|ค้นหาครุภัณฑ์|เช็กครุภัณฑ์|เช็คครุภัณฑ์)\s+(.+)$/i);
  if (assetExplicit) {
    return {type: 'ASSET_SEARCH', query: extractThaiSearchKeyword(assetExplicit[1]) || assetExplicit[1].trim()};
  }

  const explicitSearch = text.match(/^(?:เช็ก|เช็ค|ค้นหา)\s+(.+)$/i);
  if (explicitSearch) {
    return {type: 'MATERIAL_SEARCH', query: explicitSearch[1].trim(), fallbackToAsset: true};
  }

  const keyword = extractThaiSearchKeyword(text);
  if (keyword.length >= 2) {
    return {type: 'MATERIAL_SEARCH', query: keyword, fallbackToAsset: true};
  }

  return {type: 'HELP'};
}

function matchesSearchTokens(haystack: string, query: string): boolean {
  const lower = haystack.toLowerCase();
  const tokens = query
    .toLowerCase()
    .split(/\s+/)
    .map(t => t.trim())
    .filter(Boolean);
  if (tokens.length === 0) return false;
  return tokens.every(t => lower.includes(t));
}

function collectInventoryTimelineEvents(state: InventoryDomainState): TimelineEventItem[] {
  const matMap = new Map(state.materials.map(m => [m.id, m]));
  const events: Array<TimelineEventItem & {sortKey: string}> = [];

  for (const lot of state.lots) {
    const mat = matMap.get(lot.materialId);
    const matName = mat?.name ?? lot.materialId;
    const unit = mat?.unit ?? 'หน่วย';
    const isOpening = lot.sourceType === 'OPENING_BALANCE';
    events.push({
      date: lot.receivedDate,
      sortKey: `${lot.receivedDate}T10:${String(lot.createdOrder ?? 0).padStart(4, '0')}`,
      kind: 'INTAKE',
      title: isOpening ? `ยอดยกมา: ${matName}` : `รับเข้าพัสดุ: ${matName}`,
      detail: `+${lot.initialQty} ${unit} (${lot.referenceDocNo || 'ไม่ระบุเลขที่เอกสาร'})`,
    });
  }

  for (const req of state.requisitions) {
    if (req.status === 'CANCELLED') continue;
    const date = req.committedDate || req.requestDate;
    const isCommitted = req.status === 'COMMITTED';
    const firstLine = req.lines[0];
    const firstMatName = firstLine ? matMap.get(firstLine.materialId)?.name : '';
    const extraCount = req.lines.length > 1 ? ` และอีก ${req.lines.length - 1} รายการ` : '';
    events.push({
      date,
      sortKey: `${date}T20:${req.requisitionRunningNo.padStart(4, '0')}`,
      kind: isCommitted ? 'REQUISITION_COMMITTED' : 'REQUISITION_PENDING',
      title: isCommitted
        ? `ตัดสต็อกใบเบิก ${req.requisitionRunningNo}/${req.fiscalYearBE}`
        : `ใบเบิกรอเซ็น ${req.requisitionRunningNo}/${req.fiscalYearBE}`,
      detail: `${req.requesterName} · ${firstMatName || `${req.lines.length} รายการ`}${extraCount}`,
    });
  }

  for (const asset of state.assets) {
    if (asset.isArchived) continue;
    for (const log of asset.locationHistory ?? []) {
      const dateStr = (log.movedAt || '').slice(0, 10) || asset.acquiredDate;
      events.push({
        date: dateStr,
        sortKey: log.movedAt || `${dateStr}T15:00:00`,
        kind: 'ASSET_MOVE',
        title: `ย้ายครุภัณฑ์: ${asset.name}`,
        detail: `${log.fromLocation || 'เดิม'} -> ${log.toLocation}${log.movedBy ? ` (โดย ${log.movedBy})` : ''}`,
      });
    }
  }

  return events
    .sort((a, b) => b.sortKey.localeCompare(a.sortKey))
    .slice(0, 8)
    .map(({sortKey: _sortKey, ...rest}) => rest);
}

function searchMaterials(state: InventoryDomainState, query: string) {
  const availByMat = new Map<string, number>();
  const reservedByMat = new Map<string, number>();
  for (const lot of state.lots) {
    availByMat.set(
      lot.materialId,
      (availByMat.get(lot.materialId) ?? 0) + Math.max(0, lot.remainingQty - lot.reservedQty),
    );
    reservedByMat.set(
      lot.materialId,
      (reservedByMat.get(lot.materialId) ?? 0) + Math.max(0, lot.reservedQty),
    );
  }
  return state.materials
    .filter(
      m =>
        !m.isArchived &&
        matchesSearchTokens(`${m.name} ${m.code} ${m.specification} ${m.categoryType}`, query),
    )
    .map(m => ({
      id: m.id,
      name: m.name,
      unit: m.unit,
      availableQty: availByMat.get(m.id) ?? 0,
      reservedQty: reservedByMat.get(m.id) ?? 0,
      storageLocation: m.storageLocation,
      photoUrl: m.photoUrl,
    }));
}

function searchAssets(state: InventoryDomainState, query: string) {
  return state.assets
    .filter(
      a =>
        !a.isArchived &&
        matchesSearchTokens(
          `${a.name} ${a.assetCode} ${a.brandModel} ${a.storageLocation} ${a.assignedLocation} ${a.custodianName}`,
          query,
        ),
    )
    .map(a => {
      const history = [...(a.locationHistory ?? [])].sort((x, y) =>
        (y.movedAt || '').localeCompare(x.movedAt || ''),
      );
      return {
        id: a.id,
        assetCode: a.assetCode,
        name: a.name,
        storageLocation: a.storageLocation || a.assignedLocation,
        custodianName: a.custodianName,
        condition: a.condition,
        photoUrl: a.photoUrl,
        latestMove: history[0]
          ? {
              fromLocation: history[0].fromLocation,
              toLocation: history[0].toLocation,
              movedAt: history[0].movedAt,
            }
          : undefined,
      };
    });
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

    if (event.type === 'follow') {
      const welcome: LineMessagePayload[] = [buildBotHelpFlex()];
      replies.push(welcome);
      if (replyToken) await replyLineMessage(replyToken, welcome, options);
      continue;
    }

    if (event.type === 'message' && event.message?.type === 'text') {
      const text = (event.message.text ?? '').trim();
      const intent = parseThaiInventoryIntent(text);
      const record = await repo.load();
      const state = record.data;

      if (intent.type === 'HELP') {
        const messages: LineMessagePayload[] = [buildBotHelpFlex()];
        replies.push(messages);
        if (replyToken) await replyLineMessage(replyToken, messages, options);
        continue;
      }

      // Security gate: only bound active staff may query internal stock, budget, timeline, or assets
      const isBoundStaff = (state.lineBindings ?? []).some(
        b => b.isActive && b.lineUserId === lineUserId,
      );
      if (!isBoundStaff) {
        const unboundMsg: LineMessagePayload[] = [buildUnboundAccountFlex()];
        replies.push(unboundMsg);
        if (replyToken) await replyLineMessage(replyToken, unboundMsg, options);
        continue;
      }

      if (intent.type === 'TIMELINE') {
        const timelineEvents = collectInventoryTimelineEvents(state);
        const messages: LineMessagePayload[] = [buildActivityTimelineFlex(timelineEvents)];
        replies.push(messages);
        if (replyToken) await replyLineMessage(replyToken, messages, options);
        continue;
      }

      if (intent.type === 'VOOM_DRAFT') {
        const draftText = buildVoomAnnouncementDraftText(state);
        const messages: LineMessagePayload[] = [
          {
            type: 'text',
            text: `ข้อความสำหรับคัดลอกไปโพสต์บน LINE VOOM (Timeline):\n\n${draftText}`,
            quickReply: buildDefaultQuickReply(),
          },
        ];
        replies.push(messages);
        if (replyToken) await replyLineMessage(replyToken, messages, options);
        continue;
      }

      if (intent.type === 'LOW_STOCK') {
        const availByMat = new Map<string, number>();
        for (const lot of state.lots) {
          availByMat.set(
            lot.materialId,
            (availByMat.get(lot.materialId) ?? 0) + Math.max(0, lot.remainingQty - lot.reservedQty),
          );
        }
        const lowItems = state.materials
          .filter(
            m =>
              !m.isArchived &&
              m.minStockQty > 0 &&
              (availByMat.get(m.id) ?? 0) <= m.minStockQty,
          )
          .map(m => ({
            id: m.id,
            name: m.name,
            unit: m.unit,
            availableQty: availByMat.get(m.id) ?? 0,
            minStockQty: m.minStockQty,
            storageLocation: m.storageLocation,
          }));
        const messages: LineMessagePayload[] = [buildLowStockListFlex(lowItems)];
        replies.push(messages);
        if (replyToken) await replyLineMessage(replyToken, messages, options);
        continue;
      }

      if (intent.type === 'SUMMARY') {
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
        flex.quickReply = buildDefaultQuickReply();
        replies.push([flex]);
        if (replyToken) await replyLineMessage(replyToken, [flex], options);
        continue;
      }

      if (intent.type === 'PENDING') {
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
            ? [{...buildPendingRequisitionsFlex(pending), quickReply: buildDefaultQuickReply()}]
            : [
                {
                  type: 'text',
                  text: 'ไม่มีใบเบิกวัสดุค้างเซ็นในขณะนี้',
                  quickReply: buildDefaultQuickReply(),
                },
              ];
        replies.push(messages);
        if (replyToken) await replyLineMessage(replyToken, messages, options);
        continue;
      }

      if (intent.type === 'ASSET_SEARCH') {
        const matchedAssets = searchAssets(state, intent.query);
        const messages: LineMessagePayload[] =
          matchedAssets.length > 0
            ? [buildAssetSearchCarouselFlex(matchedAssets, intent.query)]
            : [
                {
                  type: 'text',
                  text: `ไม่พบรายการครุภัณฑ์ที่ตรงกับ "${intent.query}"`,
                  quickReply: buildDefaultQuickReply(),
                },
              ];
        replies.push(messages);
        if (replyToken) await replyLineMessage(replyToken, messages, options);
        continue;
      }

      if (intent.type === 'MATERIAL_SEARCH') {
        const matchedMaterials = searchMaterials(state, intent.query);
        if (matchedMaterials.length > 0) {
          const flex = buildMaterialSearchCarouselFlex(matchedMaterials, intent.query);
          flex.quickReply = buildDefaultQuickReply();
          replies.push([flex]);
          if (replyToken) await replyLineMessage(replyToken, [flex], options);
          continue;
        }
        if (intent.fallbackToAsset) {
          const matchedAssets = searchAssets(state, intent.query);
          if (matchedAssets.length > 0) {
            const flex = buildAssetSearchCarouselFlex(matchedAssets, intent.query);
            replies.push([flex]);
            if (replyToken) await replyLineMessage(replyToken, [flex], options);
            continue;
          }
        }
        const notFound: LineMessagePayload[] = [
          {
            type: 'text',
            text: `ไม่พบพัสดุหรือครุภัณฑ์ที่ตรงกับ "${intent.query}" ลองพิมพ์ชื่อสั้นๆ เช่น "กระดาษเหลือเท่าไหร่" หรือแตะปุ่มด้านล่างครับ`,
            quickReply: buildDefaultQuickReply(),
          },
        ];
        replies.push(notFound);
        if (replyToken) await replyLineMessage(replyToken, notFound, options);
        continue;
      }
    }

    if (event.type === 'postback' && event.postback?.data) {
      const params = new URLSearchParams(event.postback.data);
      const action = params.get('action');
      const reqId = params.get('id') ?? '';

      if (action === 'VOOM_DRAFT') {
        const record = await repo.load();
        const isBoundStaff = (record.data.lineBindings ?? []).some(
          b => b.isActive && b.lineUserId === lineUserId,
        );
        if (!isBoundStaff) {
          const unboundMsg: LineMessagePayload[] = [buildUnboundAccountFlex()];
          replies.push(unboundMsg);
          if (replyToken) await replyLineMessage(replyToken, unboundMsg, options);
          continue;
        }
        const draftText = buildVoomAnnouncementDraftText(record.data);
        const messages: LineMessagePayload[] = [
          {
            type: 'text',
            text: `ข้อความสำหรับคัดลอกไปโพสต์บน LINE VOOM (Timeline):\n\n${draftText}`,
            quickReply: buildDefaultQuickReply(),
          },
        ];
        replies.push(messages);
        if (replyToken) await replyLineMessage(replyToken, messages, options);
        continue;
      }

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
