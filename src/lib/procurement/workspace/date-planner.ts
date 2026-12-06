import {
  addCalendarDays,
  calculateDeliveryDueDate,
  isWorkingDay,
  nextWorkingDay,
  THAI_PUBLIC_HOLIDAYS,
  type HolidayCalendar,
} from '../holidays';
import {formatThaiShortDate} from './tracker';
import {TIMELINE, type DraftCase, type TimelineKey} from './model';

export type PlannerStepKey = TimelineKey | 'laasDate' | 'deliveryDate';

export type StepDateStatus = 'OK' | 'EMPTY' | 'BEFORE_MIN' | 'AFTER_DEADLINE' | 'ON_HOLIDAY';

export interface PlannedStepDate {
  key: PlannerStepKey;
  docId: string;
  label: string;
  stage: 1 | 2 | 3 | 4;
  currentDate: string;
  recommendedDate: string;
  minDate: string;
  maxDate: string;
  status: StepDateStatus;
  warningTh?: string;
}

export interface ProcurementDatePlan {
  startDate: string;
  deliveryDays: number;
  hardDeadline: string;
  poDate: string;
  deliveryDue: {rawDueDate: string; effectiveDueDate: string; shiftedForHoliday: boolean} | null;
  steps: PlannedStepDate[];
  stepByKey: Record<string, PlannedStepDate>;
  outOfOrderCount: number;
  holidayCount: number;
  deadlineExceeded: boolean;
  workingDaysToDeadline: number | null;
}

const ORDERED_KEYS: Array<{key: PlannerStepKey; docId: string; label: string; stage: 1 | 2 | 3 | 4}> = [
  {key: 'doc1_approvePrinciple', docId: '1', label: 'ขออนุมัติหลักการ', stage: 1},
  {key: 'doc2_assignSpec', docId: '2', label: 'มอบหมายกำหนดคุณลักษณะ', stage: 1},
  {key: 'doc3_reportSpec', docId: '3', label: 'รายงานกำหนดคุณลักษณะ (TOR)', stage: 1},
  {key: 'laasDate', docId: '5.1', label: 'วันที่ e-LAAS / สัญญา', stage: 2},
  {key: 'doc6_1_purchaseRequest', docId: '6.1', label: 'รายงานขอซื้อ / จ้าง', stage: 2},
  {key: 'doc6_2_inspectorOrder', docId: '6.2', label: 'คำสั่งแต่งตั้งผู้ตรวจรับ', stage: 2},
  {key: 'doc7_evalReport', docId: '7', label: 'รายงานพิจารณาผล', stage: 2},
  {key: 'doc8_winnerAnnouncement', docId: '8', label: 'ประกาศผู้ชนะ', stage: 2},
  {key: 'doc9_contractNotice', docId: '9', label: 'หนังสือแจ้งผู้ชนะ', stage: 2},
  {key: 'doc10_purchaseOrder', docId: '10', label: 'ใบสั่งซื้อ / ใบสั่งจ้าง', stage: 2},
  {key: 'deliveryDate', docId: '11.0', label: 'วันส่งมอบพัสดุจริง', stage: 3},
  {key: 'doc11_1_inspectionReport', docId: '11.1', label: 'รายงานผลตรวจรับ', stage: 3},
  {key: 'doc12_finalSummary', docId: '12', label: 'รายละเอียดวิธีการ / ตั้งหนี้', stage: 3},
  {key: 'doc13_disbursement', docId: '13', label: 'ขออนุมัติเบิกจ่ายเงิน', stage: 4},
];

function isIso(v: string | undefined): v is string {
  return Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v));
}

function safeNextWorkingDay(iso: string, calendar: HolidayCalendar): string {
  try {
    return nextWorkingDay(iso, calendar);
  } catch {
    return iso;
  }
}

function safeAddWorkingDays(iso: string, workingDays: number, calendar: HolidayCalendar): string {
  let cursor = safeNextWorkingDay(iso, calendar);
  let remaining = workingDays;
  while (remaining > 0) {
    cursor = safeNextWorkingDay(addCalendarDays(cursor, 1), calendar);
    remaining--;
  }
  return cursor;
}

function safeIsWorkingDay(iso: string, calendar: HolidayCalendar): boolean {
  try {
    return isWorkingDay(iso, calendar);
  } catch {
    return true;
  }
}

function maxIso(a: string, b: string): string {
  if (!a) return b;
  if (!b) return a;
  return a >= b ? a : b;
}

function minIso(a: string, b: string): string {
  if (!a) return b;
  if (!b) return a;
  return a <= b ? a : b;
}

export function countWorkingDaysBetween(
  fromIso: string,
  toIso: string,
  calendar: HolidayCalendar = THAI_PUBLIC_HOLIDAYS,
): number {
  if (!isIso(fromIso) || !isIso(toIso)) return 0;
  if (fromIso === toIso) return 0;
  const forward = toIso > fromIso;
  let cursor = forward ? fromIso : toIso;
  const target = forward ? toIso : fromIso;
  let count = 0;
  let guard = 0;
  while (cursor < target && guard < 1500) {
    cursor = addCalendarDays(cursor, 1);
    if (safeIsWorkingDay(cursor, calendar)) count++;
    guard++;
  }
  return forward ? count : -count;
}

function readStepDate(input: DraftCase, key: PlannerStepKey): string {
  if (key === 'laasDate') return input.docs.laasDate ?? '';
  if (key === 'deliveryDate') return input.inspectionResult.deliveryDate ?? '';
  return input.docs[key].date ?? '';
}

function writeStepDate(input: DraftCase, key: PlannerStepKey, value: string): void {
  if (key === 'laasDate') {
    input.docs.laasDate = value;
  } else if (key === 'deliveryDate') {
    input.inspectionResult.deliveryDate = value;
  } else {
    input.docs[key].date = value;
  }
}

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Computes a complete holiday-aware, chronologically valid procurement schedule
 * with per-document min/max bounds and deadline slack.
 */
export function computeProcurementDatePlan(
  input: DraftCase,
  options: {
    startDate?: string;
    hardDeadline?: string;
    calendar?: HolidayCalendar;
  } = {},
): ProcurementDatePlan {
  const calendar = options.calendar ?? THAI_PUBLIC_HOLIDAYS;
  const deliveryDays = Math.max(1, Math.floor(input.deliveryDays || 3));
  const rawStart =
    (isIso(options.startDate) && options.startDate) ||
    (isIso(input.docs.doc1_approvePrinciple.date) && input.docs.doc1_approvePrinciple.date) ||
    todayIso();
  const startDate = safeNextWorkingDay(rawStart, calendar);
  const hardDeadline = isIso(options.hardDeadline) ? options.hardDeadline : '';

  // Compute recommended & minimum chronological dates dynamically from actual filled dates where present
  const rec: Record<PlannerStepKey, string> = {} as Record<PlannerStepKey, string>;
  const minD: Record<PlannerStepKey, string> = {} as Record<PlannerStepKey, string>;
  const maxD: Record<PlannerStepKey, string> = {} as Record<PlannerStepKey, string>;

  // Stage 1
  minD.doc1_approvePrinciple = startDate;
  rec.doc1_approvePrinciple = startDate;
  const eff1 = isIso(readStepDate(input, 'doc1_approvePrinciple'))
    ? readStepDate(input, 'doc1_approvePrinciple')
    : rec.doc1_approvePrinciple;

  minD.doc2_assignSpec = eff1;
  rec.doc2_assignSpec = eff1;
  const eff2 = maxIso(
    eff1,
    isIso(readStepDate(input, 'doc2_assignSpec')) ? readStepDate(input, 'doc2_assignSpec') : rec.doc2_assignSpec,
  );

  minD.doc3_reportSpec = eff2;
  rec.doc3_reportSpec = safeAddWorkingDays(eff2, 1, calendar);
  if (hardDeadline && rec.doc3_reportSpec > hardDeadline) rec.doc3_reportSpec = eff2;
  const eff3 = maxIso(
    eff2,
    isIso(readStepDate(input, 'doc3_reportSpec')) ? readStepDate(input, 'doc3_reportSpec') : rec.doc3_reportSpec,
  );

  // Stage 2: LAAS & Purchase Order chain
  const stage2Default = safeAddWorkingDays(eff3, 1, calendar);
  const stage2Base = hardDeadline && stage2Default > hardDeadline ? eff3 : stage2Default;

  minD.laasDate = eff3;
  rec.laasDate = stage2Base;
  const effLaas = maxIso(
    eff3,
    isIso(readStepDate(input, 'laasDate')) ? readStepDate(input, 'laasDate') : rec.laasDate,
  );

  minD.doc6_1_purchaseRequest = eff3;
  rec.doc6_1_purchaseRequest = maxIso(stage2Base, effLaas);
  const eff61 = maxIso(
    minD.doc6_1_purchaseRequest,
    isIso(readStepDate(input, 'doc6_1_purchaseRequest'))
      ? readStepDate(input, 'doc6_1_purchaseRequest')
      : rec.doc6_1_purchaseRequest,
  );

  minD.doc6_2_inspectorOrder = eff61;
  rec.doc6_2_inspectorOrder = eff61;
  const eff62 = maxIso(
    eff61,
    isIso(readStepDate(input, 'doc6_2_inspectorOrder'))
      ? readStepDate(input, 'doc6_2_inspectorOrder')
      : rec.doc6_2_inspectorOrder,
  );

  minD.doc7_evalReport = eff61;
  rec.doc7_evalReport = eff62;
  const eff7 = maxIso(
    eff61,
    isIso(readStepDate(input, 'doc7_evalReport')) ? readStepDate(input, 'doc7_evalReport') : rec.doc7_evalReport,
  );

  minD.doc8_winnerAnnouncement = eff7;
  rec.doc8_winnerAnnouncement = eff7;
  const eff8 = maxIso(
    eff7,
    isIso(readStepDate(input, 'doc8_winnerAnnouncement'))
      ? readStepDate(input, 'doc8_winnerAnnouncement')
      : rec.doc8_winnerAnnouncement,
  );

  minD.doc9_contractNotice = eff8;
  rec.doc9_contractNotice = eff8;
  const eff9 = maxIso(
    eff8,
    isIso(readStepDate(input, 'doc9_contractNotice'))
      ? readStepDate(input, 'doc9_contractNotice')
      : rec.doc9_contractNotice,
  );

  minD.doc10_purchaseOrder = eff9;
  rec.doc10_purchaseOrder = eff9;
  const poDate = maxIso(
    eff9,
    isIso(readStepDate(input, 'doc10_purchaseOrder'))
      ? readStepDate(input, 'doc10_purchaseOrder')
      : rec.doc10_purchaseOrder,
  );

  // Delivery due date based on PO date + deliveryDays
  let deliveryDue: ProcurementDatePlan['deliveryDue'] = null;
  try {
    deliveryDue = calculateDeliveryDueDate(poDate, deliveryDays, calendar);
  } catch {
    deliveryDue = null;
  }

  // Stage 3: Delivery + Inspection + Final Summary
  minD.deliveryDate = poDate;
  const suggestedDelivery = deliveryDue
    ? deliveryDue.effectiveDueDate
    : safeNextWorkingDay(addCalendarDays(poDate, deliveryDays), calendar);
  rec.deliveryDate =
    hardDeadline && suggestedDelivery > hardDeadline ? maxIso(poDate, safeNextWorkingDay(hardDeadline, calendar)) : suggestedDelivery;
  const effDelivery = maxIso(
    poDate,
    isIso(readStepDate(input, 'deliveryDate')) ? readStepDate(input, 'deliveryDate') : rec.deliveryDate,
  );

  minD.doc11_1_inspectionReport = effDelivery;
  rec.doc11_1_inspectionReport = effDelivery;
  const eff11 = maxIso(
    effDelivery,
    isIso(readStepDate(input, 'doc11_1_inspectionReport'))
      ? readStepDate(input, 'doc11_1_inspectionReport')
      : rec.doc11_1_inspectionReport,
  );

  minD.doc12_finalSummary = eff11;
  rec.doc12_finalSummary = eff11;
  const eff12 = maxIso(
    eff11,
    isIso(readStepDate(input, 'doc12_finalSummary'))
      ? readStepDate(input, 'doc12_finalSummary')
      : rec.doc12_finalSummary,
  );

  // Stage 4: Disbursement
  minD.doc13_disbursement = eff12;
  const defaultDisburse = safeAddWorkingDays(eff12, 1, calendar);
  rec.doc13_disbursement = hardDeadline && defaultDisburse > hardDeadline ? eff12 : defaultDisburse;

  // Max bounds
  for (const item of ORDERED_KEYS) {
    if (item.key === 'deliveryDate' && deliveryDue) {
      maxD[item.key] = minIso(deliveryDue.effectiveDueDate, hardDeadline);
    } else {
      maxD[item.key] = hardDeadline;
    }
  }

  // Build steps with status diagnostics
  let outOfOrderCount = 0;
  let holidayCount = 0;
  let deadlineExceeded = false;
  const steps: PlannedStepDate[] = [];
  const stepByKey: Record<string, PlannedStepDate> = {};

  for (const meta of ORDERED_KEYS) {
    const currentDate = readStepDate(input, meta.key);
    const minDate = minD[meta.key];
    const maxDate = maxD[meta.key];
    const recommendedDate = rec[meta.key];

    let status: StepDateStatus = 'OK';
    let warningTh: string | undefined;

    if (!isIso(currentDate)) {
      status = 'EMPTY';
    } else if (currentDate < minDate) {
      status = 'BEFORE_MIN';
      outOfOrderCount++;
      warningTh = `วันที่มาก่อนเอกสารก่อนหน้า (ไม่ควรเร็วกว่า ${formatThaiShortDate(minDate)})`;
    } else if (maxDate && currentDate > maxDate) {
      status = 'AFTER_DEADLINE';
      deadlineExceeded = true;
      warningTh =
        meta.key === 'deliveryDate' && deliveryDue && currentDate > deliveryDue.effectiveDueDate
          ? `ส่งมอบเลยวันครบกำหนด (${formatThaiShortDate(deliveryDue.effectiveDueDate)}) อาจมีค่าปรับ`
          : `เกินวันเส้นตาย (${formatThaiShortDate(maxDate)})`;
    } else if (meta.key !== 'deliveryDate' && !safeIsWorkingDay(currentDate, calendar)) {
      status = 'ON_HOLIDAY';
      holidayCount++;
      const holidayName = calendar[currentDate] || 'วันหยุดเสาร์-อาทิตย์';
      warningTh = `ตรงกับ${holidayName} (ควรเลื่อนเป็น ${formatThaiShortDate(safeNextWorkingDay(currentDate, calendar))})`;
    }

    const row: PlannedStepDate = {
      key: meta.key,
      docId: meta.docId,
      label: meta.label,
      stage: meta.stage,
      currentDate,
      recommendedDate,
      minDate,
      maxDate,
      status,
      warningTh,
    };
    steps.push(row);
    stepByKey[meta.key] = row;
  }

  const finalDate = isIso(readStepDate(input, 'doc13_disbursement'))
    ? readStepDate(input, 'doc13_disbursement')
    : rec.doc13_disbursement;
  const workingDaysToDeadline = hardDeadline ? countWorkingDaysBetween(finalDate, hardDeadline, calendar) : null;
  if (workingDaysToDeadline !== null && workingDaysToDeadline < 0) {
    deadlineExceeded = true;
  }

  return {
    startDate,
    deliveryDays,
    hardDeadline,
    poDate,
    deliveryDue,
    steps,
    stepByKey,
    outOfOrderCount,
    holidayCount,
    deadlineExceeded,
    workingDaysToDeadline,
  };
}

/**
 * Cascades downstream document dates forward whenever an earlier step is shifted
 * (or fixes out-of-order / holiday dates), while respecting hardDeadline warnings.
 */
export function cascadeDatesFrom(
  input: DraftCase,
  anchorKey: PlannerStepKey,
  newDate: string,
  options: {
    hardDeadline?: string;
    calendar?: HolidayCalendar;
  } = {},
): {
  nextInput: DraftCase;
  shiftedKeys: PlannerStepKey[];
  deadlineExceeded: boolean;
  summaryTh: string;
} {
  const calendar = options.calendar ?? THAI_PUBLIC_HOLIDAYS;
  const next = structuredClone(input);
  if (isIso(newDate)) {
    const snapped = anchorKey === 'deliveryDate' ? newDate : safeNextWorkingDay(newDate, calendar);
    writeStepDate(next, anchorKey, snapped);
  }

  const anchorIdx = ORDERED_KEYS.findIndex(k => k.key === anchorKey);
  const shiftedKeys: PlannerStepKey[] = [];

  for (let i = Math.max(0, anchorIdx + 1); i < ORDERED_KEYS.length; i++) {
    const stepKey = ORDERED_KEYS[i].key;
    const plan = computeProcurementDatePlan(next, {
      hardDeadline: options.hardDeadline,
      calendar,
    });
    const info = plan.stepByKey[stepKey];
    if (!info) continue;

    const cur = readStepDate(next, stepKey);
    // Shift downstream date if it is already filled AND now earlier than minDate (or on a holiday)
    if (isIso(cur)) {
      if (cur < info.minDate) {
        const nextVal =
          stepKey === 'deliveryDate' ? info.recommendedDate : safeNextWorkingDay(info.minDate, calendar);
        writeStepDate(next, stepKey, nextVal);
        shiftedKeys.push(stepKey);
      } else if (stepKey !== 'deliveryDate' && !safeIsWorkingDay(cur, calendar)) {
        writeStepDate(next, stepKey, safeNextWorkingDay(cur, calendar));
        shiftedKeys.push(stepKey);
      }
    }
  }

  // Keep yearBE / fiscalYearBE in sync with shifted dates
  if (isIso(next.docs.doc6_2_inspectorOrder.date)) {
    next.docs.doc6_2_inspectorOrder.yearBE = Number(next.docs.doc6_2_inspectorOrder.date.slice(0, 4)) + 543;
  }
  if (isIso(next.docs.doc10_purchaseOrder.date)) {
    const y = Number(next.docs.doc10_purchaseOrder.date.slice(0, 4));
    const m = Number(next.docs.doc10_purchaseOrder.date.slice(5, 7));
    next.docs.doc10_purchaseOrder.fiscalYearBE = y + 543 + (m >= 10 ? 1 : 0);
  }

  const finalPlan = computeProcurementDatePlan(next, {
    hardDeadline: options.hardDeadline,
    calendar,
  });

  const summaryTh =
    shiftedKeys.length > 0
      ? `ขยับวันที่เอกสารต่อเนื่องให้อัตโนมัติ ${shiftedKeys.length} ฉบับ${finalPlan.deadlineExceeded ? ' (คำเตือน: เลยกำหนดเส้นตายแล้ว)' : ''}`
      : 'วันที่เอกสารต่อเนื่องสอดคล้องกันทั้งหมดแล้ว';

  return {
    nextInput: next,
    shiftedKeys,
    deadlineExceeded: finalPlan.deadlineExceeded,
    summaryTh,
  };
}

/**
 * Applies the full recommended schedule across all 12 documents + LAAS + Delivery Date.
 */
export function applyFullDatePlan(
  input: DraftCase,
  startDate: string,
  options: {
    hardDeadline?: string;
    overwriteExisting?: boolean;
    calendar?: HolidayCalendar;
  } = {},
): {nextInput: DraftCase; filledCount: number; deadlineExceeded: boolean} {
  const calendar = options.calendar ?? THAI_PUBLIC_HOLIDAYS;
  const overwrite = options.overwriteExisting ?? false;
  const next = structuredClone(input);

  if (overwrite) {
    next.docs.laasDate = '';
    next.inspectionResult.deliveryDate = '';
    for (const [, key] of TIMELINE) {
      next.docs[key].date = '';
    }
  }

  let filledCount = 0;
  for (const meta of ORDERED_KEYS) {
    const plan = computeProcurementDatePlan(next, {
      startDate,
      hardDeadline: options.hardDeadline,
      calendar,
    });
    const info = plan.stepByKey[meta.key];
    if (!info) continue;
    const cur = readStepDate(next, meta.key);
    if (overwrite || !isIso(cur) || cur < info.minDate || (meta.key !== 'deliveryDate' && !safeIsWorkingDay(cur, calendar))) {
      writeStepDate(next, meta.key, info.recommendedDate);
      filledCount++;
    }
  }

  if (isIso(next.docs.doc6_2_inspectorOrder.date)) {
    next.docs.doc6_2_inspectorOrder.yearBE = Number(next.docs.doc6_2_inspectorOrder.date.slice(0, 4)) + 543;
  }
  if (isIso(next.docs.doc10_purchaseOrder.date)) {
    const y = Number(next.docs.doc10_purchaseOrder.date.slice(0, 4));
    const m = Number(next.docs.doc10_purchaseOrder.date.slice(5, 7));
    next.docs.doc10_purchaseOrder.fiscalYearBE = y + 543 + (m >= 10 ? 1 : 0);
  }

  const finalPlan = computeProcurementDatePlan(next, {
    startDate,
    hardDeadline: options.hardDeadline,
    calendar,
  });

  return {
    nextInput: next,
    filledCount,
    deadlineExceeded: finalPlan.deadlineExceeded,
  };
}
