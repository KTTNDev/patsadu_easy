import {z} from 'zod';
import {requireUser} from '@/lib/auth';
import {getSetting, setSetting} from '@/lib/db';
import {PRIVATE_HEADERS} from '@/lib/procurement/exporters/api';
import {sqliteRepository} from '@/lib/procurement/storage/sqlite';
import {collectDueWorkflowReminders, formatThaiShortDate} from '@/lib/procurement/workspace/tracker';
import {getActiveInventoryRepository} from '@/lib/inventory/server-context';
import {
  buildProcurementReminderFlex,
  pushLineMessage,
  resolveLineChannelAccessToken,
  type ProcurementReminderCardItem,
} from '@/lib/inventory/line-client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TOKEN_KEY = 'line_channel_access_token';
const AUTO_KEY = 'line_reminder_auto_daily';
const LAST_SENT_KEY = 'line_reminder_last_auto_date';

function todayBangkokIso(): string {
  return new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
}

async function loadStatus() {
  const envToken = process.env.LINE_CHANNEL_ACCESS_TOKEN?.trim() || '';
  const dbToken = getSetting(TOKEN_KEY)?.trim() || '';
  const tokenSource = envToken ? 'env' : dbToken ? 'db' : 'none';
  const autoDaily = getSetting(AUTO_KEY) !== 'false';
  const lastAutoSentDate = getSetting(LAST_SENT_KEY) || '';

  const invRepo = getActiveInventoryRepository();
  const invState = (await invRepo.load()).data;
  const recipients = (invState.lineBindings ?? [])
    .filter(b => b.isActive && b.lineUserId)
    .map(b => ({name: b.displayName || 'ผู้ใช้ LINE', lineUserId: b.lineUserId}));

  const todayIso = todayBangkokIso();
  const due = collectDueWorkflowReminders(sqliteRepository.listCases(), todayIso);

  return {
    hasToken: Boolean(envToken || dbToken),
    tokenSource,
    autoDaily,
    lastAutoSentDate,
    recipients,
    dueCount: due.length,
    todayIso,
  };
}

export async function GET() {
  try {
    await requireUser();
  } catch {
    return Response.json({error: 'กรุณาเข้าสู่ระบบใหม่'}, {status: 401, headers: PRIVATE_HEADERS});
  }
  return Response.json(await loadStatus(), {headers: PRIVATE_HEADERS});
}

const PostSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('saveConfig'),
    accessToken: z.string().max(1000).optional(),
    clearToken: z.boolean().optional(),
    autoDaily: z.boolean(),
  }),
  z.object({
    action: z.literal('sendTest'),
    accessToken: z.string().max(1000).optional(),
  }),
  z.object({
    action: z.literal('autoCheck'),
  }),
]);

export async function POST(request: Request) {
  try {
    await requireUser();
  } catch {
    return Response.json({error: 'กรุณาเข้าสู่ระบบใหม่'}, {status: 401, headers: PRIVATE_HEADERS});
  }

  try {
    const body = PostSchema.parse(await request.json());

    if (body.action === 'saveConfig') {
      if (body.clearToken) {
        setSetting(TOKEN_KEY, '');
      } else if (body.accessToken && body.accessToken.trim()) {
        setSetting(TOKEN_KEY, body.accessToken.trim());
      }
      setSetting(AUTO_KEY, body.autoDaily ? 'true' : 'false');
      return Response.json(
        {...(await loadStatus()), message: 'บันทึกการตั้งค่าแจ้งเตือน LINE แล้ว'},
        {headers: PRIVATE_HEADERS},
      );
    }

    if (body.action === 'sendTest') {
      const token = resolveLineChannelAccessToken(body.accessToken);
      if (!token) {
        return Response.json(
          {error: 'กรุณาวาง LINE Channel Access Token ก่อนกดทดสอบส่ง'},
          {status: 400, headers: PRIVATE_HEADERS},
        );
      }
      if (body.accessToken && body.accessToken.trim()) {
        setSetting(TOKEN_KEY, body.accessToken.trim());
      }

      const status = await loadStatus();
      if (status.recipients.length === 0) {
        return Response.json(
          {error: 'ยังไม่มีบัญชี LINE ที่ผูกไว้ในระบบ'},
          {status: 400, headers: PRIVATE_HEADERS},
        );
      }

      const todayLabel = formatThaiShortDate(status.todayIso);
      const sampleItems: ProcurementReminderCardItem[] = [
        {
          projectTitle: 'จัดซื้อวัสดุสำนักงาน (ข้อความทดสอบ)',
          procurementType: 'BUY',
          stage: 1,
          stageTitle: 'ช่วงที่ 1 · ขออนุมัติจัดซื้อ/จัดจ้าง',
          remindDateLabel: todayLabel,
          urgencyLabel: 'วันนี้',
          urgencyColor: '#D97706',
          note: 'อย่าลืมจองเลขหนังสือขออนุมัติจัดซื้อ (6.1) และคำสั่งแต่งตั้งตรวจรับ (6.2) ตามลายแทงวันนี้',
          missingDocs: [
            {docId: '6.1', label: 'รายงานขอซื้อ', trackLabel: 'สมุดบันทึกข้อความ'},
            {docId: '6.2', label: 'คำสั่งแต่งตั้งผู้ตรวจรับ', trackLabel: 'สมุดคำสั่งเทศบาล'},
          ],
        },
        {
          projectTitle: 'จัดซื้อวัสดุคอมพิวเตอร์ (ข้อความทดสอบ)',
          procurementType: 'BUY',
          stage: 3,
          stageTitle: 'ช่วงที่ 3 · ตรวจรับพัสดุ',
          remindDateLabel: todayLabel,
          urgencyLabel: 'วันนี้',
          urgencyColor: '#0284C7',
          note: 'วันนี้ถึงกำหนดจองเลขรายงานผลการตรวจรับพัสดุ (11.1) ตามลายแทงที่ตั้งไว้',
          missingDocs: [
            {docId: '11.1', label: 'รายงานผลการตรวจรับ', trackLabel: 'สมุดบันทึกข้อความ'},
          ],
        },
      ];

      const flex = buildProcurementReminderFlex({
        headline: 'ทดสอบแจ้งเตือนลายแทงออกเลขวันนี้',
        items: sampleItems,
      });

      const results = await Promise.all(
        status.recipients.map(r => pushLineMessage(r.lineUserId, [flex], {accessToken: token})),
      );
      const sent = results.filter(Boolean).length;
      if (sent === 0) {
        return Response.json(
          {error: 'ส่งข้อความทดสอบไม่สำเร็จ กรุณาตรวจสอบว่า LINE Channel Access Token ถูกต้องและยังไม่หมดอายุ'},
          {status: 502, headers: PRIVATE_HEADERS},
        );
      }

      return Response.json(
        {
          ...(await loadStatus()),
          sent,
          message: `ส่งการ์ดทดสอบเข้า LINE เรียบร้อยแล้ว (${sent} บัญชี: ${status.recipients.map(r => r.name).join(', ')})`,
        },
        {headers: PRIVATE_HEADERS},
      );
    }

    // autoCheck — silent once-per-day push when opening the app
    const status = await loadStatus();
    if (
      !status.autoDaily ||
      !status.hasToken ||
      status.recipients.length === 0 ||
      status.lastAutoSentDate === status.todayIso ||
      status.dueCount === 0
    ) {
      return Response.json({...status, skipped: true}, {headers: PRIVATE_HEADERS});
    }

    const due = collectDueWorkflowReminders(sqliteRepository.listCases(), status.todayIso);
    const items: ProcurementReminderCardItem[] = due.map(d => ({
      projectTitle: d.projectTitle,
      procurementType: d.procurementType,
      stage: d.stage,
      stageTitle: d.stageTitle,
      remindDateLabel: formatThaiShortDate(d.remindDate),
      urgencyLabel:
        d.urgency === 'OVERDUE' ? 'เลยกำหนด' : d.urgency === 'DUE_TODAY' ? 'วันนี้' : 'ใกล้ถึงกำหนด',
      urgencyColor:
        d.urgency === 'OVERDUE' ? '#DC2626' : d.urgency === 'DUE_TODAY' ? '#D97706' : '#0284C7',
      note: d.note,
      missingDocs: d.missingDocs,
    }));

    const flex = buildProcurementReminderFlex({
      headline: 'แจ้งเตือนลายแทงออกเลขประจำวัน',
      items,
    });

    const results = await Promise.all(
      status.recipients.map(r => pushLineMessage(r.lineUserId, [flex])),
    );
    const sent = results.filter(Boolean).length;
    if (sent > 0) {
      setSetting(LAST_SENT_KEY, status.todayIso);
    }
    return Response.json(
      {...(await loadStatus()), skipped: sent === 0, sent},
      {headers: PRIVATE_HEADERS},
    );
  } catch (e) {
    return Response.json(
      {error: e instanceof Error ? e.message : 'ดำเนินการไม่สำเร็จ'},
      {status: 400, headers: PRIVATE_HEADERS},
    );
  }
}
