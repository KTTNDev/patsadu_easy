import {z} from 'zod';
import {requireUser} from '@/lib/auth';
import {
  exportFailure,
  guardExportRequest,
  PRIVATE_HEADERS,
  readExportJson,
} from '@/lib/procurement/exporters/api';
import {sqliteRepository} from '@/lib/procurement/storage/sqlite';
import {
  collectDueWorkflowReminders,
  formatThaiShortDate,
  getStageReminder,
  summarizeStageNumbers,
  WORKFLOW_STAGES,
} from '@/lib/procurement/workspace/tracker';
import {getActiveInventoryRepository} from '@/lib/inventory/server-context';
import {
  buildProcurementReminderFlex,
  isLineMessagingConfigured,
  pushLineMessage,
  type ProcurementReminderCardItem,
} from '@/lib/inventory/line-client';

export const runtime = 'nodejs';

function todayBangkokIso(): string {
  const now = new Date();
  const bkk = new Date(now.getTime() + 7 * 3_600_000);
  return bkk.toISOString().slice(0, 10);
}

const SendReminderSchema = z.object({
  mode: z.enum(['SINGLE_CASE', 'DAILY_DIGEST']).default('SINGLE_CASE'),
  caseId: z.string().min(1).optional(),
  stage: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).optional(),
});

export async function GET() {
  try {
    await requireUser();
  } catch {
    return Response.json({error: 'กรุณาเข้าสู่ระบบใหม่'}, {status: 401, headers: PRIVATE_HEADERS});
  }
  try {
    const todayIso = todayBangkokIso();
    const cases = sqliteRepository.listCases();
    const reminders = collectDueWorkflowReminders(cases, todayIso);
    const counts = {
      overdue: reminders.filter(r => r.urgency === 'OVERDUE').length,
      dueToday: reminders.filter(r => r.urgency === 'DUE_TODAY').length,
      upcoming: reminders.filter(r => r.urgency === 'UPCOMING').length,
    };
    return Response.json(
      {
        todayIso,
        lineConfigured: isLineMessagingConfigured(),
        counts,
        reminders,
      },
      {headers: PRIVATE_HEADERS},
    );
  } catch (e) {
    return exportFailure(e);
  }
}

export async function POST(request: Request) {
  try {
    await guardExportRequest(request);
    const input = SendReminderSchema.parse(await readExportJson(request));
    const todayIso = todayBangkokIso();
    const cases = sqliteRepository.listCases();

    const items: ProcurementReminderCardItem[] = [];
    let headline = 'รายการที่ต้องออกเลขสมุดคุมวันนี้';

    if (input.mode === 'SINGLE_CASE' && input.caseId) {
      const target = cases.find(c => c.caseInput.id === input.caseId);
      if (!target) {
        return Response.json({error: 'ไม่พบงานจัดซื้อจัดจ้างที่เลือก'}, {status: 404, headers: PRIVATE_HEADERS});
      }
      const title =
        target.caseInput.projectTitleShort?.trim() ||
        target.caseInput.budgetLine.categoryType?.trim() ||
        (target.caseInput.procurementType === 'HIRE' ? 'งานจัดจ้าง' : target.caseInput.procurementType === 'RENT' ? 'งานเช่า' : 'งานจัดซื้อ');
      headline = `เตือนออกเลข: ${title}`;
      const stagesToCheck = input.stage
        ? WORKFLOW_STAGES.filter(s => s.stage === input.stage)
        : WORKFLOW_STAGES;
      for (const st of stagesToCheck) {
        const sum = summarizeStageNumbers(target, st.stage);
        if (sum.complete) continue;
        const rem = getStageReminder(target, st.stage);
        const dateLabel = rem.remindDate ? formatThaiShortDate(rem.remindDate) : 'ยังไม่ระบุวัน';
        items.push({
          projectTitle: title,
          procurementType: target.caseInput.procurementType,
          stage: st.stage,
          stageTitle: st.shortTitle,
          remindDateLabel: dateLabel,
          urgencyLabel:
            rem.remindDate && rem.remindDate < todayIso
              ? 'เลยกำหนด'
              : rem.remindDate === todayIso
                ? 'วันนี้'
                : 'รอดำเนินการ',
          urgencyColor:
            rem.remindDate && rem.remindDate < todayIso
              ? '#DC2626'
              : rem.remindDate === todayIso
                ? '#D97706'
                : '#0284C7',
          note: rem.note,
          missingDocs: sum.missingDocs,
        });
      }
    } else {
      const due = collectDueWorkflowReminders(cases, todayIso);
      for (const d of due) {
        items.push({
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
        });
      }
    }

    if (items.length === 0) {
      return Response.json(
        {ok: true, sent: 0, message: 'โครงการนี้ออกเลขครบทุกช่วงแล้ว ไม่มีรายการค้างส่งแจ้งเตือน'},
        {headers: PRIVATE_HEADERS},
      );
    }

    if (!isLineMessagingConfigured()) {
      return Response.json(
        {error: 'ยังไม่ได้ตั้งค่า LINE_CHANNEL_ACCESS_TOKEN ในระบบ'},
        {status: 400, headers: PRIVATE_HEADERS},
      );
    }

    const invRepo = getActiveInventoryRepository();
    const invState = (await invRepo.load()).data;
    const targets = (invState.lineBindings ?? []).filter(b => b.isActive && b.lineUserId);
    if (targets.length === 0) {
      return Response.json(
        {error: 'ยังไม่มีบัญชี LINE ที่ผูกไว้ในระบบ กรุณาผูก LINE ก่อนส่งแจ้งเตือน'},
        {status: 400, headers: PRIVATE_HEADERS},
      );
    }

    const flex = buildProcurementReminderFlex({headline, items});
    const results = await Promise.all(
      targets.map(t => pushLineMessage(t.lineUserId, [flex])),
    );
    const sent = results.filter(Boolean).length;
    if (sent === 0) {
      return Response.json(
        {error: 'ส่งแจ้งเตือน LINE ไม่สำเร็จ กรุณาตรวจสอบ Token หรือการผูกบัญชี'},
        {status: 502, headers: PRIVATE_HEADERS},
      );
    }

    return Response.json(
      {
        ok: true,
        sent,
        itemCount: items.length,
        message: `ส่งแจ้งเตือนลายแทงออกเลขเข้า LINE เรียบร้อยแล้ว (${sent} บัญชี · ${items.length} ช่วงงาน)`,
      },
      {headers: PRIVATE_HEADERS},
    );
  } catch (e) {
    return exportFailure(e);
  }
}
