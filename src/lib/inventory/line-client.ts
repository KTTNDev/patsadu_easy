import 'server-only';
import {createHmac, timingSafeEqual} from 'node:crypto';
import type {InventoryDomainState, LineBinding, Requisition} from './types';
import {toArabicDigits} from './arabic-format';

const LINE_NAVY = '#05386B';
const LINE_INK = '#18181B';
const LINE_MUTED = '#71717A';

export interface LineFlexMessage {
  type: 'flex';
  altText: string;
  contents: Record<string, unknown>;
}

export interface LineTextMessage {
  type: 'text';
  text: string;
}

export type LineMessagePayload = LineFlexMessage | LineTextMessage;

export interface VerifiedLineProfile {
  lineUserId: string;
  displayName: string;
  pictureUrl: string;
  email?: string;
}

export function isLineMessagingConfigured(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return Boolean(env.LINE_CHANNEL_ACCESS_TOKEN?.trim());
}

export function verifyLineWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  channelSecret = process.env.LINE_CHANNEL_SECRET ?? '',
): boolean {
  const secret = channelSecret.trim();
  const sig = (signatureHeader ?? '').trim();
  if (!secret || !sig) return false;
  const expected = createHmac('sha256', secret).update(rawBody, 'utf8').digest('base64');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(sig, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function verifyLineIdToken(
  idToken: string,
  options: {
    channelId?: string;
    fetchImpl?: typeof fetch;
  } = {},
): Promise<VerifiedLineProfile> {
  const clientId = (options.channelId ?? process.env.LINE_CHANNEL_ID ?? '').trim();
  if (!clientId) {
    throw new Error('ยังไม่ได้ตั้งค่า LINE_CHANNEL_ID ในระบบ');
  }
  const fetchFn = options.fetchImpl ?? fetch;
  const form = new URLSearchParams({
    id_token: idToken,
    client_id: clientId,
  });
  const res = await fetchFn('https://api.line.me/oauth2/v2.1/verify', {
    method: 'POST',
    headers: {'Content-Type': 'application/x-www-form-urlencoded'},
    body: form.toString(),
  });
  if (!res.ok) {
    throw new Error('LINE ID Token ไม่ถูกต้องหรือหมดอายุ');
  }
  const data = (await res.json()) as {
    sub?: string;
    name?: string;
    picture?: string;
    email?: string;
  };
  if (!data.sub) {
    throw new Error('ไม่พบรหัสผู้ใช้ LINE (sub) ใน Token');
  }
  return {
    lineUserId: data.sub,
    displayName: (data.name ?? '').trim() || 'ผู้ใช้ LINE',
    pictureUrl: (data.picture ?? '').trim(),
    email: data.email?.trim().toLowerCase(),
  };
}

export function buildLiffDeepLink(
  params: Record<string, string | undefined>,
  env: Record<string, string | undefined> = process.env,
): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v) qs.set(k, v);
  }
  const query = qs.toString();
  const liffId = (env.NEXT_PUBLIC_LIFF_ID ?? '').trim();
  if (liffId) {
    return `https://liff.line.me/${liffId}${query ? `?${query}` : ''}`;
  }
  const appUrl = (env.APP_URL ?? 'https://localhost:3000').replace(/\/+$/, '');
  return `${appUrl}/m/inventory/liff${query ? `?${query}` : ''}`;
}

function fmtNum(n: number): string {
  return toArabicDigits(
    n.toLocaleString('en-US', {maximumFractionDigits: 2}),
  );
}

function fmtMoney(n: number): string {
  return toArabicDigits(
    n.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2}),
  );
}

export function buildMaterialSearchCarouselFlex(
  items: Array<{
    id: string;
    name: string;
    unit: string;
    availableQty: number;
    storageLocation?: string;
    photoUrl?: string;
  }>,
  query: string,
): LineFlexMessage {
  const bubbles = items.slice(0, 10).map(item => {
    const hero =
      item.photoUrl && /^https:\/\//i.test(item.photoUrl)
        ? {
            type: 'image',
            url: item.photoUrl,
            size: 'full',
            aspectRatio: '16:10',
            aspectMode: 'cover',
          }
        : undefined;
    return {
      type: 'bubble',
      size: 'kilo',
      ...(hero ? {hero} : {}),
      body: {
        type: 'box',
        layout: 'vertical',
        spacing: 'xs',
        contents: [
          {
            type: 'text',
            text: item.name,
            weight: 'bold',
            size: 'sm',
            color: LINE_INK,
            wrap: true,
          },
          {
            type: 'text',
            text: `พร้อมเบิก ${fmtNum(item.availableQty)} ${item.unit}`,
            size: 'xs',
            weight: 'bold',
            color: item.availableQty > 0 ? LINE_NAVY : '#BE123C',
          },
          {
            type: 'text',
            text: `ที่เก็บ: ${item.storageLocation?.trim() || 'ไม่ได้ระบุ'}`,
            size: 'xxs',
            color: LINE_MUTED,
            wrap: true,
          },
        ],
      },
      footer: {
        type: 'box',
        layout: 'horizontal',
        spacing: 'xs',
        contents: [
          {
            type: 'button',
            style: 'primary',
            color: LINE_NAVY,
            height: 'sm',
            action: {
              type: 'uri',
              label: 'เบิกชิ้นนี้',
              uri: buildLiffDeepLink({tab: 'withdraw', itemId: item.id}),
            },
          },
          {
            type: 'button',
            style: 'secondary',
            height: 'sm',
            action: {
              type: 'uri',
              label: 'ตรวจนับ',
              uri: buildLiffDeepLink({tab: 'inspect', itemId: item.id}),
            },
          },
        ],
      },
    };
  });

  return {
    type: 'flex',
    altText: `ผลการค้นหาพัสดุ "${query}" (${fmtNum(items.length)} รายการ)`,
    contents: {
      type: 'carousel',
      contents: bubbles,
    },
  };
}

export function buildPeriodSummaryFlex(summary: {
  fiscalYearBE: number;
  periodLabel: string;
  openingAmount: number;
  purchaseAmount: number;
  outAmount: number;
  closingAmount: number;
  lowStockCount: number;
}): LineFlexMessage {
  const row = (label: string, value: string, bold = false) => ({
    type: 'box',
    layout: 'horizontal',
    contents: [
      {type: 'text', text: label, size: 'xs', color: LINE_MUTED, flex: 1},
      {
        type: 'text',
        text: value,
        size: 'xs',
        weight: bold ? 'bold' : 'regular',
        color: bold ? LINE_NAVY : LINE_INK,
        align: 'end',
      },
    ],
  });

  return {
    type: 'flex',
    altText: `สรุปยอดพัสดุ ปีงบ ${fmtNum(summary.fiscalYearBE)} ${summary.periodLabel}`,
    contents: {
      type: 'bubble',
      header: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: LINE_NAVY,
        contents: [
          {
            type: 'text',
            text: 'สรุปยอดวัสดุคงคลัง',
            color: '#FFFFFF',
            weight: 'bold',
            size: 'sm',
          },
          {
            type: 'text',
            text: `ปีงบประมาณ ${toArabicDigits(String(summary.fiscalYearBE))} · ${toArabicDigits(summary.periodLabel)}`,
            color: '#CBD5E1',
            size: 'xxs',
          },
        ],
      },
      body: {
        type: 'box',
        layout: 'vertical',
        spacing: 'sm',
        contents: [
          row('ยอดยกมา', `${fmtMoney(summary.openingAmount)} บาท`),
          row('ซื้อระหว่างงวด', `${fmtMoney(summary.purchaseAmount)} บาท`),
          row('เบิกจ่าย', `${fmtMoney(summary.outAmount)} บาท`),
          {type: 'separator'},
          row('คงเหลือสุทธิ', `${fmtMoney(summary.closingAmount)} บาท`, true),
          row('รายการใกล้หมด', `${fmtNum(summary.lowStockCount)} รายการ`),
        ],
      },
      footer: {
        type: 'box',
        layout: 'vertical',
        contents: [
          {
            type: 'button',
            style: 'primary',
            color: LINE_NAVY,
            height: 'sm',
            action: {
              type: 'uri',
              label: 'เปิดดูรายงาน A4',
              uri: buildLiffDeepLink({tab: 'reports'}),
            },
          },
        ],
      },
    },
  };
}

export function buildPendingRequisitionsFlex(
  requisitions: Array<{
    id: string;
    runningNo: string;
    fiscalYearBE: number;
    requesterName: string;
    requestDate: string;
    lineCount: number;
  }>,
): LineFlexMessage {
  const bubbles = requisitions.slice(0, 10).map(req => ({
    type: 'bubble',
    size: 'kilo',
    body: {
      type: 'box',
      layout: 'vertical',
      spacing: 'xs',
      contents: [
        {
          type: 'text',
          text: `ใบเบิกที่ ${toArabicDigits(`${req.runningNo}/${req.fiscalYearBE}`)}`,
          weight: 'bold',
          size: 'sm',
          color: LINE_NAVY,
        },
        {
          type: 'text',
          text: `ผู้เบิก: ${req.requesterName}`,
          size: 'xs',
          color: LINE_INK,
          wrap: true,
        },
        {
          type: 'text',
          text: `จำนวน ${fmtNum(req.lineCount)} รายการ · ${toArabicDigits(req.requestDate)}`,
          size: 'xxs',
          color: LINE_MUTED,
        },
      ],
    },
    footer: {
      type: 'box',
      layout: 'vertical',
      spacing: 'xs',
      contents: [
        {
          type: 'button',
          style: 'primary',
          color: LINE_NAVY,
          height: 'sm',
          action: {
            type: 'postback',
            label: 'ยืนยันตัดสต๊อก',
            data: `action=COMMIT_REQ&id=${req.id}`,
            displayText: `ยืนยันตัดสต๊อกใบเบิก ${req.runningNo}/${req.fiscalYearBE}`,
          },
        },
        {
          type: 'button',
          style: 'secondary',
          height: 'sm',
          action: {
            type: 'uri',
            label: 'เปิดดูรายละเอียด',
            uri: buildLiffDeepLink({tab: 'inspect', docId: req.id}),
          },
        },
      ],
    },
  }));

  return {
    type: 'flex',
    altText: `ใบเบิกค้างเซ็น ${fmtNum(requisitions.length)} รายการ`,
    contents: {
      type: 'carousel',
      contents: bubbles,
    },
  };
}

export function buildRequisitionAlertFlex(input: {
  requisition: Pick<
    Requisition,
    'id' | 'requisitionRunningNo' | 'fiscalYearBE' | 'requesterName' | 'status' | 'lines'
  >;
  headline: string;
  lowStockNames?: string[];
}): LineFlexMessage {
  const {requisition, headline, lowStockNames = []} = input;
  const bodyContents: Array<Record<string, unknown>> = [
    {
      type: 'text',
      text: headline,
      weight: 'bold',
      size: 'sm',
      color: LINE_NAVY,
    },
    {
      type: 'text',
      text: `ใบเบิกที่ ${toArabicDigits(`${requisition.requisitionRunningNo}/${requisition.fiscalYearBE}`)}`,
      size: 'xs',
      weight: 'bold',
      color: LINE_INK,
    },
    {
      type: 'text',
      text: `ผู้เบิก: ${requisition.requesterName} (${fmtNum(requisition.lines.length)} รายการ)`,
      size: 'xs',
      color: LINE_MUTED,
      wrap: true,
    },
  ];
  if (lowStockNames.length > 0) {
    bodyContents.push({type: 'separator'});
    bodyContents.push({
      type: 'text',
      text: `พัสดุต่ำกว่าเกณฑ์ขั้นต่ำ: ${lowStockNames.slice(0, 5).join(', ')}`,
      size: 'xxs',
      color: '#BE123C',
      wrap: true,
    });
  }

  const footerContents: Array<Record<string, unknown>> = [];
  if (requisition.status === 'PENDING_SIGNATURE') {
    footerContents.push({
      type: 'button',
      style: 'primary',
      color: LINE_NAVY,
      height: 'sm',
      action: {
        type: 'postback',
        label: 'ยืนยันตัดสต๊อก',
        data: `action=COMMIT_REQ&id=${requisition.id}`,
      },
    });
  }
  footerContents.push({
    type: 'button',
    style: 'secondary',
    height: 'sm',
    action: {
      type: 'uri',
      label: 'เปิดในแอปพัสดุ',
      uri: buildLiffDeepLink({tab: 'inspect', docId: requisition.id}),
    },
  });

  return {
    type: 'flex',
    altText: `${headline} ใบเบิกที่ ${requisition.requisitionRunningNo}/${requisition.fiscalYearBE}`,
    contents: {
      type: 'bubble',
      body: {
        type: 'box',
        layout: 'vertical',
        spacing: 'xs',
        contents: bodyContents,
      },
      footer: {
        type: 'box',
        layout: 'vertical',
        spacing: 'xs',
        contents: footerContents,
      },
    },
  };
}

export function buildDocumentShareFlex(input: {
  title: string;
  subtitle: string;
  viewUrl: string;
  docxUrl?: string;
}): LineFlexMessage {
  const buttons: Array<Record<string, unknown>> = [
    {
      type: 'button',
      style: 'primary',
      color: LINE_NAVY,
      height: 'sm',
      action: {
        type: 'uri',
        label: 'เปิดดู / พิมพ์ A4',
        uri: input.viewUrl,
      },
    },
  ];
  if (input.docxUrl) {
    buttons.push({
      type: 'button',
      style: 'secondary',
      height: 'sm',
      action: {
        type: 'uri',
        label: 'ดาวน์โหลด Word (.docx)',
        uri: input.docxUrl,
      },
    });
  }
  return {
    type: 'flex',
    altText: `เอกสาร A4: ${input.title}`,
    contents: {
      type: 'bubble',
      header: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: LINE_NAVY,
        contents: [
          {type: 'text', text: input.title, color: '#FFFFFF', weight: 'bold', size: 'sm', wrap: true},
          {type: 'text', text: input.subtitle, color: '#CBD5E1', size: 'xxs', wrap: true},
        ],
      },
      footer: {
        type: 'box',
        layout: 'vertical',
        spacing: 'xs',
        contents: buttons,
      },
    },
  };
}

export async function replyLineMessage(
  replyToken: string,
  messages: LineMessagePayload[],
  options: {accessToken?: string; fetchImpl?: typeof fetch} = {},
): Promise<boolean> {
  const token = (options.accessToken ?? process.env.LINE_CHANNEL_ACCESS_TOKEN ?? '').trim();
  if (!token || !replyToken || messages.length === 0) return false;
  try {
    const fetchFn = options.fetchImpl ?? fetch;
    const res = await fetchFn('https://api.line.me/v2/bot/message/reply', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({replyToken, messages: messages.slice(0, 5)}),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function pushLineMessage(
  to: string,
  messages: LineMessagePayload[],
  options: {accessToken?: string; fetchImpl?: typeof fetch} = {},
): Promise<boolean> {
  const token = (options.accessToken ?? process.env.LINE_CHANNEL_ACCESS_TOKEN ?? '').trim();
  if (!token || !to || messages.length === 0) return false;
  try {
    const fetchFn = options.fetchImpl ?? fetch;
    const res = await fetchFn('https://api.line.me/v2/bot/message/push', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({to, messages: messages.slice(0, 5)}),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export function findLowStockMaterialNames(state: InventoryDomainState): string[] {
  const qtyByMat = new Map<string, number>();
  for (const lot of state.lots) {
    qtyByMat.set(lot.materialId, (qtyByMat.get(lot.materialId) ?? 0) + lot.remainingQty);
  }
  return state.materials
    .filter(m => !m.isArchived && m.minStockQty > 0 && (qtyByMat.get(m.id) ?? 0) <= m.minStockQty)
    .map(m => m.name);
}

/**
 * Non-blocking, fail-open LINE notification dispatcher.
 * Immediately no-ops when LINE_CHANNEL_ACCESS_TOKEN is unset and never throws.
 */
export function triggerLineNotification(input: {
  bindings: LineBinding[] | undefined;
  kind: 'requisition' | 'low_stock' | 'intake' | 'asset';
  messages: LineMessagePayload[];
  accessToken?: string;
  fetchImpl?: typeof fetch;
}): void {
  const token = (input.accessToken ?? process.env.LINE_CHANNEL_ACCESS_TOKEN ?? '').trim();
  if (!token || !input.bindings?.length || input.messages.length === 0) return;
  const targets = input.bindings.filter(b => {
    if (!b.isActive || !b.lineUserId) return false;
    if (input.kind === 'low_stock') return b.notifyLowStock;
    return b.notifyRequisition;
  });
  if (targets.length === 0) return;
  void Promise.allSettled(
    targets.map(target =>
      pushLineMessage(target.lineUserId, input.messages, {
        accessToken: token,
        fetchImpl: input.fetchImpl,
      }),
    ),
  ).catch(() => {});
}
