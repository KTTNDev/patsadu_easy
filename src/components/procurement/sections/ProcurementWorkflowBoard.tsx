'use client';
import {useMemo,useState} from 'react';
import {Bell,BellRing,CalendarCheck2,CheckCircle2,Clock,Hash,Send,Sparkles} from 'lucide-react';
import {
  defaultCaseTracker,
  smartTimeline,
  suggestNumbers,
  TIMELINE,
  type RegistryEntry,
  type WorkflowStageReminder,
} from '@/lib/procurement/workspace/model';
import {
  formatThaiShortDate,
  getStageReminder,
  getStageReminderUrgency,
  REGISTRY_TRACK_META,
  summarizeStageNumbers,
  WORKFLOW_STAGES,
} from '@/lib/procurement/workspace/tracker';
import type {ComputedProcurementCase} from '@/lib/procurement/types';
import {procurementJson} from '@/lib/procurement/storage/client-request';
import type {EditorProps} from '../fields';
import {SmartDatePlannerCard} from './SmartDatePlannerCard';

interface Props extends EditorProps {
  computed: ComputedProcurementCase | null;
  registry: RegistryEntry[];
  busy: boolean;
  onFlush: () => Promise<number | undefined>;
  onError: (message: string) => void;
  onMessage: (message: string) => void;
}

export function ProcurementWorkflowBoard({
  record,
  update,
  computed,
  registry,
  busy,
  onFlush,
  onError,
  onMessage,
}: Props) {
  const [sendingStage, setSendingStage] = useState<number | 'ALL' | null>(null);
  const d = record.caseInput;
  const isEgp = computed?.workflowMode === 'EGP_OVER_5000';

  const stageSummaries = useMemo(
    () =>
      WORKFLOW_STAGES.map(st => {
        const summary = summarizeStageNumbers(record, st.stage);
        const reminder = getStageReminder(record, st.stage);
        const urgency = getStageReminderUrgency(reminder, summary.complete);
        return {...st, summary, reminder, urgency};
      }),
    [record],
  );

  const totalFilled = stageSummaries.reduce((n, s) => n + s.summary.filled, 0);
  const totalDocs = stageSummaries.reduce((n, s) => n + s.summary.total, 0);

  function patchReminder(stage: 1 | 2 | 3 | 4, patch: Partial<WorkflowStageReminder>) {
    update(n => {
      const tracker = n.tracker ?? defaultCaseTracker();
      const existing = [...(tracker.workflowReminders ?? [])];
      const idx = existing.findIndex(r => r.stage === stage);
      const current: WorkflowStageReminder =
        idx >= 0 ? existing[idx] : {stage, enabled: false, remindDate: '', note: ''};
      const next: WorkflowStageReminder = {...current, ...patch, stage};
      if (idx >= 0) existing[idx] = next;
      else existing.push(next);
      existing.sort((a, b) => a.stage - b.stage);
      n.tracker = {...tracker, workflowReminders: existing};
    });
  }

  function autoPlanRemindersFromDates() {
    let applied = 0;
    update(n => {
      const tracker = n.tracker ?? defaultCaseTracker();
      const list = [...(tracker.workflowReminders ?? [])];
      for (const st of WORKFLOW_STAGES) {
        const sum = summarizeStageNumbers(n, st.stage);
        if (sum.complete || !sum.earliestDate) continue;
        const idx = list.findIndex(r => r.stage === st.stage);
        const cur = idx >= 0 ? list[idx] : {stage: st.stage, enabled: false, remindDate: '', note: ''};
        if (!cur.remindDate) {
          const next: WorkflowStageReminder = {
            ...cur,
            enabled: true,
            remindDate: sum.earliestDate,
          };
          if (idx >= 0) list[idx] = next;
          else list.push(next);
          applied++;
        }
      }
      list.sort((a, b) => a.stage - b.stage);
      n.tracker = {...tracker, workflowReminders: list};
    });
    onMessage(
      applied > 0
        ? `ตั้งวันแจ้งเตือนอัตโนมัติจากวันที่เอกสารแล้ว ${applied} ช่วง`
        : 'ทุกช่วงที่ค้างออกเลขมีวันแจ้งเตือนแล้ว หรือยังไม่มีวันที่เอกสารให้ดึง',
    );
  }

  async function sendLineReminder(stage?: 1 | 2 | 3 | 4) {
    if (sendingStage !== null || busy) return;
    setSendingStage(stage ?? 'ALL');
    onError('');
    try {
      await onFlush();
      const res = await procurementJson<{ok: boolean; sent: number; message: string}>(
        '/api/procurement/reminders',
        {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            mode: 'SINGLE_CASE',
            caseId: record.caseInput.id,
            ...(stage ? {stage} : {}),
          }),
        },
        'ส่งแจ้งเตือน LINE ไม่สำเร็จ',
      );
      onMessage(res.message);
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    } finally {
      setSendingStage(null);
    }
  }

  function urgencyLabel(u: ReturnType<typeof getStageReminderUrgency>, remindDate: string): string {
    if (u === 'DONE') return 'ออกเลขครบแล้ว';
    if (u === 'OVERDUE') return `เลยกำหนด (${formatThaiShortDate(remindDate)})`;
    if (u === 'DUE_TODAY') return 'ต้องออกเลขวันนี้';
    if (u === 'UPCOMING') return `ใกล้ถึง (${formatThaiShortDate(remindDate)})`;
    if (u === 'SCHEDULED') return `เตือน ${formatThaiShortDate(remindDate)}`;
    return 'ยังไม่ตั้งเตือน';
  }

  return (
    <section className="pw-card pw-wf-shell" id="pw-section-workflow">
      <SmartDatePlannerCard record={record} update={update} busy={busy} />
      <div className="pw-wf-head">
        <div className="pw-wf-title-wrap">
          <h2>ลายแทงออกเลข &amp; แผนแจ้งเตือนกันลืม</h2>
          <span className={`pw-pill ${totalFilled === totalDocs ? 'pw-num-ok' : 'pw-num-wait'}`}>
            ออกเลขแล้ว {totalFilled}/{totalDocs} ฉบับ
          </span>
        </div>
        <div className="pw-row">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              try {
                update(n => {
                  n.caseInput = smartTimeline(n.caseInput);
                });
                onMessage('จัดวันที่อัตโนมัติตามวันทำการแล้ว');
              } catch (e) {
                onError(e instanceof Error ? e.message : String(e));
              }
            }}
          >
            <CalendarCheck2 size={14} strokeWidth={1.75} />
            <span>จัดวันที่ตามวันทำการ</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              update(n => {
                n.caseInput = suggestNumbers(n.caseInput, registry);
              });
              onMessage('เติมเลขถัดไปจากทะเบียนคุมแล้ว');
            }}
          >
            <Hash size={14} strokeWidth={1.75} />
            <span>รันเลขถัดไป</span>
          </button>
          <button type="button" disabled={busy} onClick={autoPlanRemindersFromDates}>
            <Sparkles size={14} strokeWidth={1.75} />
            <span>ตั้งวันเตือนจากวันที่เอกสาร</span>
          </button>
          <button
            type="button"
            className="pw-primary"
            disabled={busy || sendingStage !== null}
            onClick={() => void sendLineReminder()}
          >
            <Send size={14} strokeWidth={1.75} />
            <span>{sendingStage === 'ALL' ? 'กำลังส่ง LINE…' : 'ส่งเตือนเข้า LINE'}</span>
          </button>
        </div>
      </div>

      {/* 4-Stage Visual Roadmap Stepper */}
      <div className="pw-wf-stepper" role="navigation" aria-label="แผนผัง 4 ช่วงการออกเลข">
        {stageSummaries.map(st => (
          <a
            key={st.stage}
            href={`#pw-wf-stage-${st.stage}`}
            className={`pw-wf-step is-${st.urgency.toLowerCase()}`}
          >
            <div className="pw-wf-step-top">
              <span className="pw-wf-step-num">ช่วง {st.stage}</span>
              <span className="pw-wf-step-count">
                {st.summary.filled}/{st.summary.total}
              </span>
            </div>
            <strong>{st.shortTitle}</strong>
            <span className={`pw-wf-step-badge is-${st.urgency.toLowerCase()}`}>
              {st.urgency === 'DONE' ? (
                <CheckCircle2 size={11} strokeWidth={2} />
              ) : st.urgency === 'OVERDUE' || st.urgency === 'DUE_TODAY' ? (
                <BellRing size={11} strokeWidth={2} />
              ) : st.urgency === 'NONE' ? (
                <Clock size={11} strokeWidth={1.75} />
              ) : (
                <Bell size={11} strokeWidth={1.75} />
              )}
              <span>{urgencyLabel(st.urgency, st.reminder.remindDate)}</span>
            </span>
          </a>
        ))}
      </div>

      {/* 4 Stage Cards with Inline Numbering & Reminder Controls */}
      <div className="pw-wf-stages">
        {stageSummaries.map(st => {
          const rows = TIMELINE.filter(r => r[3] === st.stage);
          return (
            <div
              key={st.stage}
              id={`pw-wf-stage-${st.stage}`}
              className={`pw-wf-card is-${st.urgency.toLowerCase()}`}
            >
              <div className="pw-wf-card-head">
                <div className="pw-wf-card-title">
                  <span className="pw-wf-stage-pill">ช่วงที่ {st.stage}</span>
                  <strong>{st.title}</strong>
                  <span className={`pw-pill ${st.summary.complete ? 'pw-num-ok' : 'pw-num-wait'}`}>
                    {st.summary.complete
                      ? `ครบ ${st.summary.filled}/${st.summary.total}`
                      : `ค้าง ${st.summary.total - st.summary.filled} ฉบับ`}
                  </span>
                </div>

                {/* Per-Stage Reminder Bar */}
                <div className="pw-wf-rem-bar">
                  <label className="pw-wf-rem-toggle">
                    <input
                      type="checkbox"
                      checked={st.reminder.enabled}
                      onChange={e =>
                        patchReminder(st.stage, {
                          enabled: e.target.checked,
                          remindDate:
                            st.reminder.remindDate || st.summary.earliestDate || '',
                        })
                      }
                    />
                    <span>แจ้งเตือนกันลืม</span>
                  </label>
                  <input
                    type="date"
                    aria-label={`วันที่แจ้งเตือนช่วงที่ ${st.stage}`}
                    className="pw-wf-rem-date"
                    value={st.reminder.remindDate}
                    onChange={e =>
                      patchReminder(st.stage, {
                        remindDate: e.target.value,
                        enabled: Boolean(e.target.value),
                      })
                    }
                  />
                  <input
                    type="text"
                    aria-label={`โน้ตเตือนช่วงที่ ${st.stage}`}
                    className="pw-wf-rem-note"
                    placeholder="โน้ตเตือน เช่น จองเลขคำสั่งที่สำนักปลัด…"
                    value={st.reminder.note}
                    onChange={e => patchReminder(st.stage, {note: e.target.value})}
                  />
                  {!st.summary.complete && (
                    <button
                      type="button"
                      className="pw-wf-rem-send"
                      disabled={busy || sendingStage !== null}
                      title={`ส่งแจ้งเตือนช่วงที่ ${st.stage} เข้า LINE`}
                      onClick={() => void sendLineReminder(st.stage)}
                    >
                      <Send size={12} strokeWidth={1.75} />
                      <span>{sendingStage === st.stage ? 'กำลังส่ง…' : 'เตือน LINE'}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Inline Document Numbering Table */}
              <div className="pw-table-scroll pw-wf-table-wrap">
                <table className="pw-wf-table">
                  <colgroup>
                    <col style={{width: 52}} />
                    <col />
                    <col style={{width: 144}} />
                    <col style={{width: 136}} />
                    <col style={{width: 152}} />
                  </colgroup>
                  <thead>
                    <tr>
                      <th>ข้อ</th>
                      <th>เอกสาร</th>
                      <th>สมุดคุมที่ต้องลงเลข</th>
                      <th>เลขที่หนังสือ / ทะเบียน</th>
                      <th>วันที่ลงนาม</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(([docId, key, label, , track]) => {
                      const entry = d.docs[key];
                      const numKey = key === 'doc8_winnerAnnouncement' ? 'registryLogNo' : 'runningNo';
                      const numVal =
                        key === 'doc8_winnerAnnouncement'
                          ? d.docs.doc8_winnerAnnouncement.registryLogNo ?? ''
                          : 'runningNo' in entry
                            ? entry.runningNo ?? ''
                            : '';
                      const dateVal = entry.date ?? '';
                      const done = Boolean(numVal && dateVal);
                      const trackMeta = REGISTRY_TRACK_META[track];
                      const isEgpRef = isEgp && !['6.2', '10'].includes(docId) && ['6.1', '7', '8', '9', '12'].includes(docId);

                      return (
                        <tr key={key} className={done ? 'is-done' : isEgpRef ? 'is-egp-muted' : undefined}>
                          <td className="pw-wf-docid">
                            <span className={`pw-wf-dot ${done ? 'is-ok' : 'is-wait'}`} aria-hidden="true" />
                            <strong>{docId}</strong>
                          </td>
                          <td>
                            <div className="pw-wf-doc-label">{label}</div>
                            {key === 'doc6_2_inspectorOrder' && (
                              <div className="pw-wf-sub-inline">
                                <span>ปีคำสั่ง พ.ศ.</span>
                                <input
                                  type="number"
                                  className="pw-wf-year-input"
                                  value={d.docs.doc6_2_inspectorOrder.yearBE ?? ''}
                                  placeholder="2570"
                                  onChange={e =>
                                    update(n => {
                                      n.caseInput.docs.doc6_2_inspectorOrder.yearBE = e.target.value
                                        ? Number(e.target.value)
                                        : undefined;
                                    })
                                  }
                                />
                              </div>
                            )}
                            {key === 'doc10_purchaseOrder' && (
                              <div className="pw-wf-sub-inline">
                                <span>ปีงบใบสั่ง พ.ศ.</span>
                                <input
                                  type="number"
                                  className="pw-wf-year-input"
                                  value={d.docs.doc10_purchaseOrder.fiscalYearBE ?? ''}
                                  placeholder="2570"
                                  onChange={e =>
                                    update(n => {
                                      n.caseInput.docs.doc10_purchaseOrder.fiscalYearBE = e.target.value
                                        ? Number(e.target.value)
                                        : undefined;
                                    })
                                  }
                                />
                              </div>
                            )}
                          </td>
                          <td>
                            <span className={`pw-track-pill pw-track-${trackMeta.tone}`}>
                              {trackMeta.shortLabel}
                            </span>
                          </td>
                          <td>
                            <input
                              type="text"
                              inputMode="numeric"
                              className="pw-wf-num-input"
                              aria-label={`เลขที่เอกสาร ${docId}`}
                              placeholder="กรอกเลข…"
                              value={numVal}
                              onChange={e => {
                                const cleaned = e.target.value
                                  .replace(/[๐-๙]/g, ch => String('๐๑๒๓๔๕๖๗๘๙'.indexOf(ch)))
                                  .replace(/\D/g, '');
                                update(n => {
                                  Object.assign(n.caseInput.docs[key], {[numKey]: cleaned});
                                });
                              }}
                            />
                          </td>
                          <td>
                            <input
                              type="date"
                              className="pw-wf-date-input"
                              aria-label={`วันที่เอกสาร ${docId}`}
                              value={dateVal}
                              onChange={e =>
                                update(n => {
                                  n.caseInput.docs[key].date = e.target.value;
                                  n.dueAcknowledged = false;
                                })
                              }
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
