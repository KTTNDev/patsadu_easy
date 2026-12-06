import {requireUser} from '@/lib/auth';
import {db} from '@/lib/db';
import {sqliteCaseRepository} from '@/lib/cases/server-context';
import {calculateDeliveryDueDate} from '@/lib/procurement/holidays';
import {sqliteRepository as procurementRepo} from '@/lib/procurement/storage/sqlite';
import {WORKFLOW_STAGES} from '@/lib/procurement/workspace/tracker';
import {PRIVATE_HEADERS} from '@/lib/procurement/exporters/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export type UnifiedCalendarCategory = 'procurement' | 'deadline' | 'case' | 'task' | 'event';

export interface UnifiedCalendarEvent {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  subtitle: string;
  badge: string;
  category: UnifiedCalendarCategory;
  targetView: 'procurement' | 'cases' | 'tasks' | 'calendar';
}

function isIsoDate(v: unknown): v is string {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.trim());
}

export async function GET() {
  try {
    await requireUser();
  } catch {
    return Response.json({error: 'กรุณาเข้าสู่ระบบใหม่'}, {status: 401, headers: PRIVATE_HEADERS});
  }

  const events: UnifiedCalendarEvent[] = [];

  // 1. Procurement Cases (Export sign date, Hard deadline, Workflow reminders, Delivery due date)
  try {
    const cases = procurementRepo.listCases();
    for (const rec of cases) {
      const ci = rec.caseInput;
      const title = ci.projectTitleShort || ci.budgetLine.categoryType || 'งานจัดซื้อจัดจ้าง';
      const vendor = ci.vendor.shopName || '';
      const contractTag = ci.docs.laasContractNo?.trim() ? ` · ${ci.docs.laasContractNo.trim()}` : '';
      const sub = `${vendor || 'จัดซื้อจัดจ้าง'}${contractTag}`;

      if (isIsoDate(rec.tracker?.exportSignDate)) {
        events.push({
          id: `proc-export-${ci.id}`,
          date: rec.tracker!.exportSignDate,
          title,
          subtitle: sub,
          badge: 'กำหนด Export เสนอเซ็น',
          category: 'procurement',
          targetView: 'procurement',
        });
      }

      if (isIsoDate(rec.tracker?.hardDeadline)) {
        events.push({
          id: `proc-deadline-${ci.id}`,
          date: rec.tracker!.hardDeadline!,
          title,
          subtitle: sub,
          badge: 'เส้นตายจริง (Deadline)',
          category: 'deadline',
          targetView: 'procurement',
        });
      }

      for (const rem of rec.tracker?.workflowReminders ?? []) {
        if (rem.enabled && isIsoDate(rem.remindDate)) {
          const st = WORKFLOW_STAGES.find(s => s.stage === rem.stage);
          events.push({
            id: `proc-rem-${ci.id}-${rem.stage}`,
            date: rem.remindDate,
            title,
            subtitle: rem.note || st?.title || `ช่วงที่ ${rem.stage}`,
            badge: `เตือนออกเลข ช่วง ${rem.stage}`,
            category: 'procurement',
            targetView: 'procurement',
          });
        }
      }

      if (isIsoDate(ci.docs.doc10_purchaseOrder.date) && ci.deliveryDays > 0) {
        try {
          const due = calculateDeliveryDueDate(ci.docs.doc10_purchaseOrder.date, ci.deliveryDays);
          events.push({
            id: `proc-due-${ci.id}`,
            date: due.effectiveDueDate,
            title,
            subtitle: `ครบกำหนดส่งมอบ (${ci.deliveryDays} วัน)${contractTag}`,
            badge: 'ครบกำหนดส่งมอบ',
            category: 'deadline',
            targetView: 'procurement',
          });
        } catch {
          // ignore out-of-range dates
        }
      }
    }
  } catch {
    // non-fatal
  }

  // 2. Case Folders (date variables like meetingDate / eventDate)
  try {
    const state = sqliteCaseRepository.load().data;
    for (const folder of state.folders) {
      if (folder.status === 'ARCHIVED') continue;
      for (const v of folder.variables ?? []) {
        if (v.kind === 'date' && isIsoDate(v.value)) {
          events.push({
            id: `case-var-${folder.id}-${v.key}`,
            date: v.value,
            title: folder.title,
            subtitle: `${v.label} · ปีงบ ${folder.fiscalYearBE}`,
            badge: v.label || 'กำหนดการแฟ้มงาน',
            category: 'case',
            targetView: 'cases',
          });
        }
      }
    }
  } catch {
    // non-fatal
  }

  // 3. Office Tasks & Custom Calendar Events
  try {
    const conn = db();
    const hasOffice = conn
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='office_items'")
      .get();
    if (hasOffice) {
      const rows = conn.prepare('SELECT id, data FROM office_items').all() as Array<{id: string; data: string}>;
      for (const r of rows) {
        try {
          const item = JSON.parse(r.data) as {
            kind?: string;
            title?: string;
            due?: string;
            status?: string;
            archived?: boolean;
            owner?: string;
          };
          if (!item.archived && item.status !== 'done' && isIsoDate(item.due)) {
            events.push({
              id: `office-${r.id}`,
              date: item.due,
              title: item.title || 'รายการงาน',
              subtitle: item.owner || 'งานของฉัน',
              badge: item.kind === 'project' ? 'กำหนดโครงการ' : 'กำหนดเสร็จงาน',
              category: 'task',
              targetView: 'tasks',
            });
          }
        } catch {
          // skip malformed
        }
      }
    }

    const hasCal = conn
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='calendar_events'")
      .get();
    if (hasCal) {
      const rows = conn.prepare('SELECT id, data FROM calendar_events').all() as Array<{id: string; data: string}>;
      for (const r of rows) {
        try {
          const ev = JSON.parse(r.data) as {title?: string; date?: string; location?: string; time?: string};
          if (isIsoDate(ev.date)) {
            events.push({
              id: `cal-${r.id}`,
              date: ev.date,
              title: ev.title || 'นัดหมาย',
              subtitle: [ev.time, ev.location].filter(Boolean).join(' · ') || 'ปฏิทินงาน',
              badge: 'นัดหมาย',
              category: 'event',
              targetView: 'calendar',
            });
          }
        } catch {
          // skip
        }
      }
    }
  } catch {
    // non-fatal
  }

  events.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title, 'th'));

  return Response.json({events}, {headers: PRIVATE_HEADERS});
}
