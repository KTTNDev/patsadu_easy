import 'server-only';
import {createHmac, timingSafeEqual} from 'node:crypto';
import {getSetting} from '@/lib/db';
import type {InventoryDomainState, LineBinding, Requisition} from './types';
import {toArabicDigits} from './arabic-format';

const LINE_NAVY = '#05386B';
const LINE_INK = '#18181B';
const LINE_MUTED = '#71717A';

export interface LineQuickReplyItem {
  type: 'action';
  action:
    | {type: 'message'; label: string; text: string}
    | {type: 'postback'; label: string; data: string; displayText?: string}
    | {type: 'uri'; label: string; uri: string};
}

export interface LineQuickReply {
  items: LineQuickReplyItem[];
}

export interface LineFlexMessage {
  type: 'flex';
  altText: string;
  contents: Record<string, unknown>;
  quickReply?: LineQuickReply;
}

export interface LineTextMessage {
  type: 'text';
  text: string;
  quickReply?: LineQuickReply;
}

export type LineMessagePayload = LineFlexMessage | LineTextMessage;

export function buildDefaultQuickReply(): LineQuickReply {
  return {
    items: [
      {type: 'action', action: {type: 'message', label: 'ไทม์ไลน์ล่าสุด', text: 'ไทม์ไลน์ล่าสุด'}},
      {type: 'action', action: {type: 'message', label: 'พัสดุใกล้หมด', text: 'พัสดุใกล้หมด'}},
      {type: 'action', action: {type: 'message', label: 'สรุปยอดคลัง', text: 'สรุปยอด'}},
      {type: 'action', action: {type: 'message', label: 'ใบเบิกค้างเซ็น', text: 'ค้างเซ็น'}},
      {
        type: 'action',
        action: {
          type: 'postback',
          label: 'ร่างโพสต์ LINE VOOM',
          data: 'action=VOOM_DRAFT',
          displayText: 'สร้างข้อความโพสต์ LINE VOOM',
        },
      },
    ],
  };
}

export interface VerifiedLineProfile {
  lineUserId: string;
  displayName: string;
  pictureUrl: string;
  email?: string;
}

export function resolveLineChannelAccessToken(
  override?: string,
  env: Record<string, string | undefined> = process.env,
): string {
  const direct = override?.trim();
  if (direct) return direct;
  const fromEnv = env.LINE_CHANNEL_ACCESS_TOKEN?.trim();
  if (fromEnv) return fromEnv;
  if (env === process.env) {
    try {
      const fromDb = getSetting('line_channel_access_token')?.trim();
      if (fromDb) return fromDb;
    } catch {
      // ignore in pure unit tests without DB
    }
  }
  return '';
}

export function isLineMessagingConfigured(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return Boolean(resolveLineChannelAccessToken(undefined, env));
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
    reservedQty?: number;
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
    const bodyContents: Array<Record<string, unknown>> = [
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
    ];
    if (item.reservedQty && item.reservedQty > 0) {
      bodyContents.push({
        type: 'text',
        text: `จองรอเซ็น ${fmtNum(item.reservedQty)} ${item.unit}`,
        size: 'xxs',
        color: '#B45309',
      });
    }
    bodyContents.push({
      type: 'text',
      text: `ที่เก็บ: ${item.storageLocation?.trim() || 'ไม่ได้ระบุ'}`,
      size: 'xxs',
      color: LINE_MUTED,
      wrap: true,
    });
    return {
      type: 'bubble',
      size: 'kilo',
      ...(hero ? {hero} : {}),
      body: {
        type: 'box',
        layout: 'vertical',
        spacing: 'xs',
        contents: bodyContents,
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

export interface TimelineEventItem {
  date: string;
  kind: 'INTAKE' | 'REQUISITION_COMMITTED' | 'REQUISITION_PENDING' | 'ASSET_MOVE';
  title: string;
  detail: string;
}

const TIMELINE_DOT_COLORS: Record<TimelineEventItem['kind'], string> = {
  INTAKE: '#0F766E',
  REQUISITION_COMMITTED: LINE_NAVY,
  REQUISITION_PENDING: '#D97706',
  ASSET_MOVE: '#4F46E5',
};

export function buildActivityTimelineFlex(events: TimelineEventItem[]): LineFlexMessage {
  const visible = events.slice(0, 8);
  const rows: Array<Record<string, unknown>> =
    visible.length === 0
      ? [
          {
            type: 'text',
            text: 'ยังไม่มีความเคลื่อนไหวในระบบคลังพัสดุ',
            size: 'xs',
            color: LINE_MUTED,
            wrap: true,
          },
        ]
      : visible.map((ev, idx) => {
          const isLast = idx === visible.length - 1;
          const dotColor = TIMELINE_DOT_COLORS[ev.kind];
          return {
            type: 'box',
            layout: 'horizontal',
            spacing: 'md',
            contents: [
              {
                type: 'box',
                layout: 'vertical',
                width: '14px',
                alignItems: 'center',
                contents: [
                  {
                    type: 'box',
                    layout: 'vertical',
                    width: '10px',
                    height: '10px',
                    cornerRadius: '5px',
                    backgroundColor: dotColor,
                    margin: 'xs',
                    contents: [],
                  },
                  ...(isLast
                    ? []
                    : [
                        {
                          type: 'box',
                          layout: 'vertical',
                          width: '2px',
                          flex: 1,
                          backgroundColor: '#CBD5E1',
                          margin: 'xs',
                          contents: [],
                        },
                      ]),
                ],
              },
              {
                type: 'box',
                layout: 'vertical',
                flex: 1,
                paddingBottom: isLast ? 'none' : 'md',
                contents: [
                  {
                    type: 'text',
                    text: toArabicDigits(ev.date),
                    size: 'xxs',
                    color: LINE_MUTED,
                  },
                  {
                    type: 'text',
                    text: ev.title,
                    size: 'xs',
                    weight: 'bold',
                    color: LINE_INK,
                    wrap: true,
                  },
                  {
                    type: 'text',
                    text: ev.detail,
                    size: 'xxs',
                    color: LINE_MUTED,
                    wrap: true,
                  },
                ],
              },
            ],
          };
        });

  return {
    type: 'flex',
    altText: `ไทม์ไลน์ความเคลื่อนไหวคลังพัสดุ (${fmtNum(visible.length)} รายการล่าสุด)`,
    quickReply: buildDefaultQuickReply(),
    contents: {
      type: 'bubble',
      header: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: LINE_NAVY,
        contents: [
          {
            type: 'text',
            text: 'ไทม์ไลน์คลังพัสดุล่าสุด',
            color: '#FFFFFF',
            weight: 'bold',
            size: 'sm',
          },
          {
            type: 'text',
            text: 'รับเข้า · เบิกจ่าย · ย้ายครุภัณฑ์แบบเรียลไทม์',
            color: '#CBD5E1',
            size: 'xxs',
          },
        ],
      },
      body: {
        type: 'box',
        layout: 'vertical',
        contents: rows,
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
              label: 'สร้างข้อความโพสต์ LINE VOOM',
              data: 'action=VOOM_DRAFT',
              displayText: 'สร้างข้อความโพสต์ LINE VOOM',
            },
          },
          {
            type: 'button',
            style: 'secondary',
            height: 'sm',
            action: {
              type: 'uri',
              label: 'เปิดดูในแอปคลังพัสดุ',
              uri: buildLiffDeepLink({tab: 'inspect'}),
            },
          },
        ],
      },
    },
  };
}

export function buildLowStockListFlex(
  items: Array<{
    id: string;
    name: string;
    unit: string;
    availableQty: number;
    minStockQty: number;
    storageLocation?: string;
  }>,
): LineFlexMessage {
  const rows: Array<Record<string, unknown>> =
    items.length === 0
      ? [
          {
            type: 'text',
            text: 'พัสดุทุกรายการยังมีคงเหลือสูงกว่าเกณฑ์ขั้นต่ำ',
            size: 'xs',
            color: '#0F766E',
            wrap: true,
          },
        ]
      : items.slice(0, 10).map(item => ({
          type: 'box',
          layout: 'horizontal',
          spacing: 'sm',
          contents: [
            {
              type: 'text',
              text: item.name,
              size: 'xs',
              color: LINE_INK,
              flex: 3,
              wrap: true,
            },
            {
              type: 'text',
              text: `${fmtNum(item.availableQty)}/${fmtNum(item.minStockQty)} ${item.unit}`,
              size: 'xs',
              weight: 'bold',
              color: '#BE123C',
              align: 'end',
              flex: 2,
            },
          ],
        }));

  return {
    type: 'flex',
    altText: `พัสดุใกล้หมด (${fmtNum(items.length)} รายการ)`,
    quickReply: buildDefaultQuickReply(),
    contents: {
      type: 'bubble',
      header: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: items.length > 0 ? '#9F1239' : '#0F766E',
        contents: [
          {
            type: 'text',
            text: items.length > 0 ? `พัสดุใกล้หมด (${fmtNum(items.length)} รายการ)` : 'สถานะสต็อกปกติ',
            color: '#FFFFFF',
            weight: 'bold',
            size: 'sm',
          },
          {
            type: 'text',
            text: 'คงเหลือพร้อมเบิก / เกณฑ์ขั้นต่ำ',
            color: '#F1F5F9',
            size: 'xxs',
          },
        ],
      },
      body: {
        type: 'box',
        layout: 'vertical',
        spacing: 'sm',
        contents: rows,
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
              label: 'เปิดหน้าตรวจพัสดุ / รับเข้า',
              uri: buildLiffDeepLink({tab: 'inspect'}),
            },
          },
        ],
      },
    },
  };
}

const ASSET_CONDITION_LABELS: Record<string, string> = {
  GOOD: 'ปกติ ใช้งานได้',
  DAMAGED_REPAIRABLE: 'ชำรุด (ซ่อมได้)',
  UNSERVICEABLE_DISPOSE: 'เสื่อมสภาพ / จำหน่าย',
  MISSING: 'สูญหาย',
};

export function buildAssetSearchCarouselFlex(
  assets: Array<{
    id: string;
    assetCode: string;
    name: string;
    storageLocation: string;
    custodianName: string;
    condition: string;
    photoUrl?: string;
    latestMove?: {fromLocation: string; toLocation: string; movedAt: string};
  }>,
  query: string,
): LineFlexMessage {
  const bubbles = assets.slice(0, 10).map(asset => {
    const hero =
      asset.photoUrl && /^https:\/\//i.test(asset.photoUrl)
        ? {
            type: 'image',
            url: asset.photoUrl,
            size: 'full',
            aspectRatio: '16:10',
            aspectMode: 'cover',
          }
        : undefined;
    const bodyContents: Array<Record<string, unknown>> = [
      {
        type: 'text',
        text: asset.name,
        weight: 'bold',
        size: 'sm',
        color: LINE_INK,
        wrap: true,
      },
      {
        type: 'text',
        text: `รหัส: ${toArabicDigits(asset.assetCode)}`,
        size: 'xxs',
        color: LINE_NAVY,
        weight: 'bold',
      },
      {
        type: 'text',
        text: `ที่เก็บ: ${asset.storageLocation || 'ไม่ได้ระบุ'}`,
        size: 'xs',
        color: LINE_INK,
        wrap: true,
      },
      {
        type: 'text',
        text: `สภาพ: ${ASSET_CONDITION_LABELS[asset.condition] ?? asset.condition}`,
        size: 'xxs',
        color: LINE_MUTED,
      },
    ];
    if (asset.latestMove) {
      bodyContents.push({
        type: 'text',
        text: `ย้ายล่าสุด: ${asset.latestMove.fromLocation || '-'} -> ${asset.latestMove.toLocation} (${toArabicDigits(asset.latestMove.movedAt.slice(0, 10))})`,
        size: 'xxs',
        color: '#4F46E5',
        wrap: true,
      });
    }
    return {
      type: 'bubble',
      size: 'kilo',
      ...(hero ? {hero} : {}),
      body: {
        type: 'box',
        layout: 'vertical',
        spacing: 'xs',
        contents: bodyContents,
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
              label: 'ดูข้อมูลครุภัณฑ์',
              uri: buildLiffDeepLink({tab: 'assets'}),
            },
          },
        ],
      },
    };
  });

  return {
    type: 'flex',
    altText: `ผลการค้นหาครุภัณฑ์ "${query}" (${fmtNum(assets.length)} รายการ)`,
    quickReply: buildDefaultQuickReply(),
    contents: {
      type: 'carousel',
      contents: bubbles,
    },
  };
}

export function buildUnboundAccountFlex(): LineFlexMessage {
  return {
    type: 'flex',
    altText: 'กรุณาผูกบัญชีเจ้าหน้าที่ผ่าน LINE ก่อนตรวจสอบข้อมูลคลังพัสดุ',
    contents: {
      type: 'bubble',
      header: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: LINE_NAVY,
        contents: [
          {
            type: 'text',
            text: 'จำกัดสิทธิ์เฉพาะเจ้าหน้าที่',
            color: '#FFFFFF',
            weight: 'bold',
            size: 'sm',
          },
          {
            type: 'text',
            text: 'คลังพัสดุฉลอง · ยืนยันตัวตนครั้งแรก',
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
          {
            type: 'text',
            text: 'บัญชี LINE ของคุณยังไม่ได้ผูกกับรายชื่อเจ้าหน้าที่ในระบบ กรุณากดปุ่มด้านล่างเพื่อผูกบัญชี 1 ครั้งก่อนสอบถามยอดพัสดุและรายงานครับ',
            size: 'xs',
            color: LINE_INK,
            wrap: true,
          },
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
              label: 'ผูกบัญชีเจ้าหน้าที่',
              uri: buildLiffDeepLink({tab: 'withdraw'}),
            },
          },
        ],
      },
    },
  };
}

export function buildBotHelpFlex(): LineFlexMessage {
  const item = (cmd: string, desc: string) => ({
    type: 'box',
    layout: 'vertical',
    spacing: 'none',
    contents: [
      {type: 'text', text: cmd, size: 'xs', weight: 'bold', color: LINE_NAVY, wrap: true},
      {type: 'text', text: desc, size: 'xxs', color: LINE_MUTED, wrap: true},
    ],
  });

  return {
    type: 'flex',
    altText: 'คู่มือถามบอทคลังพัสดุฉลอง',
    quickReply: buildDefaultQuickReply(),
    contents: {
      type: 'bubble',
      header: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: LINE_NAVY,
        contents: [
          {type: 'text', text: 'ผู้ช่วยคลังพัสดุฉลอง', color: '#FFFFFF', weight: 'bold', size: 'sm'},
          {type: 'text', text: 'พิมพ์ถามภาษาไทยได้ทันที', color: '#CBD5E1', size: 'xxs'},
        ],
      },
      body: {
        type: 'box',
        layout: 'vertical',
        spacing: 'sm',
        contents: [
          item('"กระดาษเหลือเท่าไหร่" / "ปากกามีไหม"', 'ถามยอดคงเหลือและที่เก็บพัสดุได้ทันที'),
          item('"ไทม์ไลน์ล่าสุด"', 'ดูความเคลื่อนไหว รับเข้า-เบิกจ่าย-ย้ายครุภัณฑ์'),
          item('"พัสดุใกล้หมด"', 'เช็กรายการที่ต่ำกว่าเกณฑ์ขั้นต่ำ'),
          item('"ครุภัณฑ์ คอมพิวเตอร์"', 'เช็กที่เก็บ สภาพ และประวัติย้ายครุภัณฑ์'),
          item('"สรุปยอด" / "ค้างเซ็น"', 'ดูสรุปงบประมาณและใบเบิกรอเซ็น'),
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
              label: 'เปิดระบบคลังพัสดุ',
              uri: buildLiffDeepLink({tab: 'withdraw'}),
            },
          },
        ],
      },
    },
  };
}

export function buildVoomAnnouncementDraftText(state: InventoryDomainState): string {
  const matMap = new Map(state.materials.map(m => [m.id, m]));
  const recentPurchases = [...state.lots]
    .filter(l => l.sourceType !== 'OPENING_BALANCE')
    .sort((a, b) => b.receivedDate.localeCompare(a.receivedDate))
    .slice(0, 5);
  const lowStockNames = findLowStockMaterialNames(state);
  const liffUrl = buildLiffDeepLink({tab: 'withdraw'});

  const lines: string[] = [
    '[ประกาศอัปเดตคลังพัสดุฉลอง]',
    '',
  ];
  if (recentPurchases.length > 0) {
    lines.push('พัสดุรับเข้าล่าสุด:');
    for (const lot of recentPurchases) {
      const mat = matMap.get(lot.materialId);
      const name = mat?.name ?? lot.materialId;
      const unit = mat?.unit ?? 'หน่วย';
      lines.push(`- ${name} จำนวน ${fmtNum(lot.initialQty)} ${unit} (${toArabicDigits(lot.receivedDate)})`);
    }
    lines.push('');
  }
  if (lowStockNames.length > 0) {
    lines.push(`รายการใกล้หมด (${fmtNum(lowStockNames.length)} รายการ): ${lowStockNames.slice(0, 5).join(', ')}`);
    lines.push('');
  }
  lines.push(`เจ้าหน้าที่สามารถตรวจสอบยอดและยื่นเบิกออนไลน์ได้ที่:`);
  lines.push(liffUrl);
  lines.push('#คลังพัสดุฉลอง #เทศบาลตำบลฉลอง');

  return lines.join('\n');
}

export async function replyLineMessage(
  replyToken: string,
  messages: LineMessagePayload[],
  options: {accessToken?: string; fetchImpl?: typeof fetch} = {},
): Promise<boolean> {
  const token = resolveLineChannelAccessToken(options.accessToken);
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
  const token = resolveLineChannelAccessToken(options.accessToken);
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
  const token = resolveLineChannelAccessToken(input.accessToken);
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

export interface ProcurementReminderCardItem {
  projectTitle: string;
  procurementType: 'BUY' | 'HIRE' | 'RENT';
  stage: number;
  stageTitle: string;
  remindDateLabel: string;
  urgencyLabel: string;
  urgencyColor: string;
  note?: string;
  missingDocs: Array<{docId: string; label: string; trackLabel: string}>;
}

/**
 * Clean LINE Flex Card alerting procurement officers which ledger book numbers
 * need to be reserved on the planned date so numbering never falls out of order.
 */
export function buildProcurementReminderFlex(input: {
  headline: string;
  items: ProcurementReminderCardItem[];
}): LineFlexMessage {
  const shown = input.items.slice(0, 6);
  const bodyContents: Record<string, unknown>[] = [];

  for (const item of shown) {
    const docLines = item.missingDocs.slice(0, 5).map(d => ({
      type: 'box',
      layout: 'baseline',
      spacing: 'sm',
      contents: [
        {
          type: 'text',
          text: `• ${d.docId} ${d.label}`,
          size: 'xs',
          color: '#1E293B',
          flex: 3,
          wrap: true,
        },
        {
          type: 'text',
          text: d.trackLabel,
          size: 'xxs',
          color: '#05386B',
          weight: 'bold',
          align: 'end',
          flex: 2,
          wrap: true,
        },
      ],
    }));
    if (item.missingDocs.length > 5) {
      docLines.push({
        type: 'box',
        layout: 'baseline',
        spacing: 'sm',
        contents: [
          {
            type: 'text',
            text: `และอีก ${item.missingDocs.length - 5} ฉบับ`,
            size: 'xxs',
            color: '#64748B',
            flex: 1,
            wrap: true,
          },
        ],
      });
    }

    bodyContents.push({
      type: 'box',
      layout: 'vertical',
      backgroundColor: '#F8FAFC',
      cornerRadius: 'md',
      paddingAll: 'md',
      spacing: 'xs',
      contents: [
        {
          type: 'box',
          layout: 'baseline',
          spacing: 'sm',
          contents: [
            {
              type: 'text',
              text: `${item.procurementType === 'HIRE' ? 'จัดจ้าง' : 'จัดซื้อ'} · ${item.projectTitle}`,
              weight: 'bold',
              size: 'sm',
              color: '#0F172A',
              flex: 4,
              wrap: true,
            },
            {
              type: 'text',
              text: item.urgencyLabel,
              size: 'xxs',
              weight: 'bold',
              color: item.urgencyColor,
              align: 'end',
              flex: 2,
            },
          ],
        },
        {
          type: 'text',
          text: `ช่วงที่ ${item.stage}: ${item.stageTitle} · กำหนด ${item.remindDateLabel}`,
          size: 'xs',
          color: '#475569',
          wrap: true,
        },
        ...(item.note?.trim()
          ? [
              {
                type: 'text',
                text: `บันทึก: ${item.note.trim()}`,
                size: 'xs',
                color: '#0F766E',
                wrap: true,
              },
            ]
          : []),
        ...docLines,
      ],
    });
  }

  if (input.items.length > shown.length) {
    bodyContents.push({
      type: 'text',
      text: `+ อีก ${input.items.length - shown.length} รายการในระบบจัดซื้อจัดจ้าง`,
      size: 'xs',
      color: '#64748B',
      align: 'center',
    });
  }

  return {
    type: 'flex',
    altText: `${input.headline} (${input.items.length} รายการ)`,
    contents: {
      type: 'bubble',
      size: 'mega',
      header: {
        type: 'box',
        layout: 'vertical',
        backgroundColor: '#0F172A',
        paddingAll: 'lg',
        contents: [
          {
            type: 'text',
            text: 'แจ้งเตือนลายแทงออกเลขจัดซื้อจัดจ้าง',
            color: '#00E664',
            size: 'xs',
            weight: 'bold',
          },
          {
            type: 'text',
            text: input.headline,
            color: '#FFFFFF',
            size: 'md',
            weight: 'bold',
            wrap: true,
            margin: 'xs',
          },
        ],
      },
      body: {
        type: 'box',
        layout: 'vertical',
        spacing: 'md',
        paddingAll: 'lg',
        contents: bodyContents.length
          ? bodyContents
          : [{type: 'text', text: 'ไม่มีรายการค้างออกเลขที่ถึงกำหนดวันนี้', size: 'sm', color: '#475569'}],
      },
    },
  };
}
