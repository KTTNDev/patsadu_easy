'use client';
import {useMemo, useState} from 'react';
import {
  AlertTriangle,
  CalendarCheck2,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  Wand2,
} from 'lucide-react';
import {
  applyFullDatePlan,
  cascadeDatesFrom,
  computeProcurementDatePlan,
  type PlannerStepKey,
} from '@/lib/procurement/workspace/date-planner';
import {defaultCaseTracker, type StoredCase} from '@/lib/procurement/workspace/model';
import {formatThaiShortDate} from '@/lib/procurement/workspace/tracker';
import {appConfirm} from '@/components/ui/AppDialogProvider';

interface Props {
  record: StoredCase;
  update: (fn: (draft: StoredCase) => void) => void;
  busy?: boolean;
}

export function SmartDatePlannerCard({record, update, busy}: Props) {
  const [expanded, setExpanded] = useState(true);
  const [statusMsg, setStatusMsg] = useState('');
  const d = record.caseInput;
  const hardDeadline = record.tracker?.hardDeadline ?? '';
  const startDate = d.docs.doc1_approvePrinciple.date || '';

  const plan = useMemo(
    () =>
      computeProcurementDatePlan(d, {
        startDate: startDate || undefined,
        hardDeadline: hardDeadline || undefined,
      }),
    [d, startDate, hardDeadline],
  );

  const hasAnyFilledDate = useMemo(
    () => plan.steps.some(s => Boolean(s.currentDate)),
    [plan.steps],
  );

  const issueSteps = useMemo(
    () => plan.steps.filter(s => s.status === 'BEFORE_MIN' || s.status === 'ON_HOLIDAY' || s.status === 'AFTER_DEADLINE'),
    [plan.steps],
  );

  async function handleApplyPlan(overwriteExisting: boolean) {
    if (overwriteExisting && hasAnyFilledDate) {
      const ok = await appConfirm({
        title: 'จัดเรียงวันที่เอกสารทั้งชุดใหม่?',
        description: `ระบบจะคำนวณและตั้งวันที่ใหม่ให้เอกสารทั้ง 14 ขั้นตอน เริ่มจากวันที่ ${formatThaiShortDate(plan.startDate)} โดยหลบเสาร์-อาทิตย์และวันหยุดราชการอัตโนมัติ`,
        warnings: [
          'วันที่เอกสารที่คุณเคยกรอกไว้ก่อนหน้านี้ทั้งหมดจะถูกปรับตามแผนใหม่',
          'เลขที่หนังสือ รายการสินค้า และข้อมูลร้านค้าจะยังคงเดิมทั้งหมด',
        ],
        variant: 'warning',
        confirmLabel: 'จัดเรียงวันที่ทั้งชุดใหม่',
        cancelLabel: 'ยกเลิก',
      });
      if (!ok) return;
    }

    const res = applyFullDatePlan(d, plan.startDate, {
      hardDeadline: hardDeadline || undefined,
      overwriteExisting,
    });
    update(n => {
      n.caseInput = res.nextInput;
      n.dueAcknowledged = false;
    });
    setStatusMsg(
      res.deadlineExceeded
        ? `จัดวันที่อัตโนมัติแล้ว ${res.filledCount} รายการ (คำเตือน: ปลายทางเลยเส้นตาย ${formatThaiShortDate(hardDeadline)})`
        : `จัดวันที่อัตโนมัติตามวันทำการเรียบร้อยแล้ว ${res.filledCount} รายการ`,
    );
  }

  function handleAutoCascadeFix() {
    const firstAnchor: PlannerStepKey = 'doc1_approvePrinciple';
    const anchorDate = d.docs.doc1_approvePrinciple.date || plan.startDate;
    const res = cascadeDatesFrom(d, firstAnchor, anchorDate, {
      hardDeadline: hardDeadline || undefined,
    });
    update(n => {
      n.caseInput = res.nextInput;
      n.dueAcknowledged = false;
    });
    setStatusMsg(res.summaryTh);
  }

  function handleStepDateChange(key: PlannerStepKey, nextDate: string) {
    if (!nextDate) {
      update(n => {
        if (key === 'laasDate') n.caseInput.docs.laasDate = '';
        else if (key === 'deliveryDate') n.caseInput.inspectionResult.deliveryDate = '';
        else n.caseInput.docs[key].date = '';
      });
      return;
    }
    const res = cascadeDatesFrom(d, key, nextDate, {
      hardDeadline: hardDeadline || undefined,
    });
    update(n => {
      n.caseInput = res.nextInput;
      n.dueAcknowledged = false;
    });
    if (res.shiftedKeys.length > 0 || res.deadlineExceeded) {
      setStatusMsg(res.summaryTh);
    }
  }

  return (
    <section
      aria-label="วางแผนและขยับวันที่อัตโนมัติ"
      style={{
        background: '#F2F4F7',
        border: `1px solid ${plan.deadlineExceeded || plan.outOfOrderCount > 0 ? '#FCA5A5' : '#CBD5E1'}`,
        borderRadius: 12,
        padding: '12px 14px',
        marginBottom: 12,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      {/* Header Row */}
      <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap'}}>
        <button
          type="button"
          onClick={() => setExpanded(v => !v)}
          aria-expanded={expanded}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            background: 'transparent',
            border: 'none',
            padding: 0,
            color: '#0F172A',
            fontWeight: 700,
            fontSize: '0.92rem',
            cursor: 'pointer',
          }}
        >
          <CalendarClock size={17} strokeWidth={1.8} color="#05386B" />
          <span>วางแผนและขยับวันที่อัตโนมัติ (หลบวันหยุดราชการ)</span>
          {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
        </button>

        <div style={{display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap'}}>
          {plan.deadlineExceeded ? (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '3px 9px',
                borderRadius: 999,
                background: '#FEE2E2',
                border: '1px solid #FCA5A5',
                color: '#991B1B',
                fontSize: '0.76rem',
                fontWeight: 700,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <AlertTriangle size={12} />
              เลยเส้นตาย {plan.workingDaysToDeadline !== null ? `${Math.abs(plan.workingDaysToDeadline)} วันทำการ` : ''}
            </span>
          ) : plan.outOfOrderCount > 0 || plan.holidayCount > 0 ? (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '3px 9px',
                borderRadius: 999,
                background: '#FEF3C7',
                border: '1px solid #FCD34D',
                color: '#92400E',
                fontSize: '0.76rem',
                fontWeight: 700,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <AlertTriangle size={12} />
              พบวันที่ต้องแก้ {plan.outOfOrderCount + plan.holidayCount} จุด
            </span>
          ) : (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '3px 9px',
                borderRadius: 999,
                background: '#DCFCE7',
                border: '1px solid #86EFAC',
                color: '#166534',
                fontSize: '0.76rem',
                fontWeight: 700,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <CheckCircle2 size={12} />
              {plan.workingDaysToDeadline !== null
                ? `สอดคล้อง · เหลือ ${plan.workingDaysToDeadline} วันทำการก่อนเส้นตาย`
                : 'ลำดับวันที่สอดคล้อง'}
            </span>
          )}
        </div>
      </div>

      {statusMsg && (
        <div
          role="status"
          style={{
            padding: '7px 10px',
            borderRadius: 8,
            background: '#EFF6FF',
            border: '1px solid #BFDBFE',
            color: '#1E3A8A',
            fontSize: '0.8rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
          }}
        >
          <span>{statusMsg}</span>
          <button
            type="button"
            onClick={() => setStatusMsg('')}
            style={{background: 'transparent', border: 'none', color: '#1E3A8A', fontSize: '0.76rem', cursor: 'pointer'}}
          >
            ปิด
          </button>
        </div>
      )}

      {expanded && (
        <>
          {/* Controls Bar: Start Date, Delivery Days, Hard Deadline, Action Buttons */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
              gap: 10,
              padding: 10,
              borderRadius: 9,
              background: '#E6EBF0',
              border: '1px solid #CBD5E1',
            }}
          >
            <label style={{display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.78rem', fontWeight: 600, color: '#334155', margin: 0}}>
              <span>วันเริ่มเรื่อง (เอกสาร 1)</span>
              <input
                type="date"
                disabled={busy}
                value={startDate}
                onChange={e => handleStepDateChange('doc1_approvePrinciple', e.target.value)}
                style={{
                  padding: '6px 8px',
                  borderRadius: 7,
                  border: '1px solid #CBD5E1',
                  background: '#FFFFFF',
                  fontSize: '0.82rem',
                  fontVariantNumeric: 'tabular-nums',
                }}
              />
            </label>

            <label style={{display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.78rem', fontWeight: 600, color: '#334155', margin: 0}}>
              <span>กำหนดส่งมอบ (วัน)</span>
              <input
                type="number"
                min={1}
                max={365}
                disabled={busy}
                value={d.deliveryDays}
                onChange={e => {
                  const days = Math.max(1, Math.min(365, Math.floor(Number(e.target.value) || 1)));
                  update(n => {
                    n.caseInput.deliveryDays = days;
                    n.dueAcknowledged = false;
                  });
                }}
                style={{
                  padding: '6px 8px',
                  borderRadius: 7,
                  border: '1px solid #CBD5E1',
                  background: '#FFFFFF',
                  fontSize: '0.82rem',
                  fontVariantNumeric: 'tabular-nums',
                }}
              />
            </label>

            <label style={{display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.78rem', fontWeight: 600, color: '#334155', margin: 0}}>
              <span>วันเส้นตายจริง (Hard Deadline)</span>
              <input
                type="date"
                disabled={busy}
                value={hardDeadline}
                onChange={e =>
                  update(n => {
                    const cur = n.tracker ?? defaultCaseTracker();
                    n.tracker = {...cur, hardDeadline: e.target.value};
                  })
                }
                style={{
                  padding: '6px 8px',
                  borderRadius: 7,
                  border: `1px solid ${plan.deadlineExceeded ? '#DC2626' : '#CBD5E1'}`,
                  background: '#FFFFFF',
                  fontSize: '0.82rem',
                  fontVariantNumeric: 'tabular-nums',
                }}
              />
            </label>

            <div style={{display: 'flex', flexDirection: 'column', gap: 4, justifyContent: 'flex-end'}}>
              <span style={{fontSize: '0.75rem', color: '#475569', fontVariantNumeric: 'tabular-nums'}}>
                ครบกำหนดส่งมอบ:{' '}
                <strong style={{color: '#05386B'}}>
                  {plan.deliveryDue ? formatThaiShortDate(plan.deliveryDue.effectiveDueDate) : '-'}
                </strong>
                {plan.deliveryDue?.shiftedForHoliday ? ' (เลื่อนหนีวันหยุด)' : ''}
              </span>
              <div style={{display: 'flex', gap: 6, flexWrap: 'wrap'}}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleApplyPlan(false)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '6px 10px',
                    borderRadius: 7,
                    border: '1px solid #05386B',
                    background: '#05386B',
                    color: '#FFFFFF',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <Wand2 size={13} strokeWidth={1.75} />
                  เติมวันที่อัตโนมัติ
                </button>
                {hasAnyFilledDate && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleApplyPlan(true)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      padding: '6px 10px',
                      borderRadius: 7,
                      border: '1px solid #CBD5E1',
                      background: '#FFFFFF',
                      color: '#334155',
                      fontSize: '0.78rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    <RefreshCw size={12} strokeWidth={1.75} />
                    จัดใหม่ทั้งชุด
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Instant Cascade Fix Banner when out-of-order / holiday issues exist */}
          {issueSteps.length > 0 && (
            <div
              style={{
                background: '#FEF2F2',
                border: '1px solid #FECACA',
                borderRadius: 9,
                padding: '9px 12px',
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                gap: 10,
                flexWrap: 'wrap',
              }}
            >
              <div style={{fontSize: '0.8rem', color: '#991B1B', flex: '1 1 280px'}}>
                <strong>พบวันที่ไม่สอดคล้อง {issueSteps.length} รายการ:</strong>
                <ul style={{margin: '4px 0 0', paddingLeft: 18}}>
                  {issueSteps.slice(0, 5).map(s => (
                    <li key={s.key}>
                      <strong>{s.docId} {s.label}:</strong> {s.warningTh}
                    </li>
                  ))}
                </ul>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleAutoCascadeFix}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '6px 12px',
                  borderRadius: 7,
                  border: '1px solid #DC2626',
                  background: '#DC2626',
                  color: '#FFFFFF',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <CalendarCheck2 size={13} strokeWidth={1.75} />
                ขยับวันเอกสารต่อเนื่องอัตโนมัติ
              </button>
            </div>
          )}

          {/* Compact Interactive Schedule Matrix (edit any date -> cascades downstream!) */}
          <div style={{overflowX: 'auto', border: '1px solid #CBD5E1', borderRadius: 9, background: '#FFFFFF'}}>
            <table style={{width: '100%', borderCollapse: 'collapse', fontSize: '0.79rem'}}>
              <thead>
                <tr style={{background: '#E6EBF0', color: '#475569', textAlign: 'left'}}>
                  <th style={{padding: '6px 8px', width: 54}}>ฉบับ</th>
                  <th style={{padding: '6px 8px'}}>รายการเอกสาร</th>
                  <th style={{padding: '6px 8px', width: 145}}>วันที่ใช้งาน (แก้เพื่อขยับต่อ)</th>
                  <th style={{padding: '6px 8px', width: 120}}>วันที่แนะนำ</th>
                  <th style={{padding: '6px 8px'}}>ช่วงวันที่ถูกต้อง / สถานะ</th>
                </tr>
              </thead>
              <tbody>
                {plan.steps.map(step => {
                  const isBad = step.status === 'BEFORE_MIN' || step.status === 'AFTER_DEADLINE';
                  const isWarn = step.status === 'ON_HOLIDAY';
                  return (
                    <tr
                      key={step.key}
                      style={{
                        borderTop: '1px solid #EEF2F6',
                        background: isBad ? '#FEF2F2' : isWarn ? '#FFFBEB' : undefined,
                      }}
                    >
                      <td style={{padding: '5px 8px', fontWeight: 700, color: '#05386B', fontVariantNumeric: 'tabular-nums'}}>
                        {step.docId}
                      </td>
                      <td style={{padding: '5px 8px', color: '#0F172A', fontWeight: 500}}>{step.label}</td>
                      <td style={{padding: '4px 8px'}}>
                        <input
                          type="date"
                          aria-label={`วันที่ ${step.docId} ${step.label}`}
                          disabled={busy}
                          value={step.currentDate}
                          onChange={e => handleStepDateChange(step.key, e.target.value)}
                          style={{
                            width: '100%',
                            padding: '4px 6px',
                            borderRadius: 6,
                            border: `1px solid ${isBad ? '#DC2626' : isWarn ? '#D97706' : '#CBD5E1'}`,
                            background: '#FFFFFF',
                            fontSize: '0.78rem',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        />
                      </td>
                      <td style={{padding: '5px 8px', color: '#475569', fontVariantNumeric: 'tabular-nums'}}>
                        {formatThaiShortDate(step.recommendedDate)}
                      </td>
                      <td style={{padding: '5px 8px', fontSize: '0.75rem'}}>
                        {step.warningTh ? (
                          <span style={{color: isBad ? '#B91C1C' : '#92400E', fontWeight: 600}}>
                            {step.warningTh}
                          </span>
                        ) : (
                          <span style={{color: '#64748B', fontVariantNumeric: 'tabular-nums'}}>
                            ไม่ก่อน {formatThaiShortDate(step.minDate)}
                            {step.maxDate ? ` · ไม่เกิน ${formatThaiShortDate(step.maxDate)}` : ''}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
