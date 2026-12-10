import {
  HOLIDAY_COVERAGE,
  isWorkingDay,
  nextWorkingDay,
  THAI_PUBLIC_HOLIDAYS,
  type HolidayCalendar,
} from '../holidays';
import {formatThaiDate} from '../formatting';
import {
  ACTION_KIND_LABELS,
  CIRCULAR_DEFINITIONS,
  W119_TABLE1_ITEMS,
  W119_TABLE2_ITEMS,
  type CircularChecklistTemplate,
  type CircularType,
} from './regulations';
import {
  addWorkingDays,
  computeCircularAmounts,
  countWorkingDaysAfter,
  type CircularCaseInput,
} from './schema';

export type CircularIssueSeverity = 'ERROR' | 'WARNING' | 'INFO';

export interface CircularValidationIssue {
  code: string;
  severity: CircularIssueSeverity;
  field?: string;
  messageTh: string;
  detailTh?: string;
  suggestedCircular?: CircularType;
  suggestedFixDate?: {field: keyof CircularCaseInput['dates']; value: string};
}

export interface CircularComplianceSummary {
  eligible: boolean;
  issues: CircularValidationIssue[];
  deadlines: {
    reportMaxDate: string | null;
    workingDaysUsedForReport: number | null;
    loanClearanceDueDate: string | null;
  };
  activeChecklist: CircularChecklistTemplate[];
  recommendedCircular: CircularType | null;
}

function isDateWorking(iso: string, calendar: HolidayCalendar): {ok: boolean; label: string; next: string} {
  if (iso < HOLIDAY_COVERAGE.from || iso > HOLIDAY_COVERAGE.to) {
    return {ok: true, label: '', next: iso};
  }
  if (isWorkingDay(iso, calendar)) return {ok: true, label: '', next: iso};
  const holidayName =
    calendar[iso] ||
    THAI_PUBLIC_HOLIDAYS[iso] ||
    ([0, 6].includes(new Date(iso + 'T00:00:00Z').getUTCDay()) ? 'วันเสาร์/อาทิตย์' : 'วันหยุดราชการ');
  return {ok: false, label: holidayName, next: nextWorkingDay(iso, calendar)};
}

export function validateCircularCase(
  input: CircularCaseInput,
  calendar: HolidayCalendar = THAI_PUBLIC_HOLIDAYS,
): CircularComplianceSummary {
  const def = CIRCULAR_DEFINITIONS[input.circularType];
  const amounts = computeCircularAmounts(input);
  const issues: CircularValidationIssue[] = [];
  let recommendedCircular: CircularType | null = null;

  const add = (issue: CircularValidationIssue) => issues.push(issue);

  // 1. ตรวจสอบวงเงินตามเกณฑ์ของหนังสือเวียน
  if (amounts.grandTotal <= 0) {
    add({
      code: 'ZERO_AMOUNT',
      severity: 'ERROR',
      field: 'items',
      messageTh: 'กรุณาระบุจำนวนและราคาต่อหน่วยของรายการ (ยอดรวมต้องมากกว่า 0 บาท)',
    });
  }

  if (amounts.grandTotal > amounts.budgetRemainingBefore) {
    add({
      code: 'BUDGET_EXCEEDED',
      severity: 'ERROR',
      field: 'budgetSpentBefore',
      messageTh: `ยอดรวม ${amounts.grandTotal.toLocaleString('th-TH', {minimumFractionDigits: 2})} บาท เกินงบประมาณคงเหลือ (${amounts.budgetRemainingBefore.toLocaleString('th-TH', {minimumFractionDigits: 2})} บาท)`,
    });
  }

  if (input.circularType === 'W804' && amounts.grandTotal > 50_000) {
    add({
      code: 'W804_EXCEEDS_50000',
      severity: 'ERROR',
      field: 'items',
      messageTh: `วงเงิน ${amounts.grandTotal.toLocaleString('th-TH', {minimumFractionDigits: 2})} บาท เกินเกณฑ์ ว 804 (ไม่เกิน 50,000 บาท)`,
      detailTh: 'ต้องไปใช้กระบวนการจัดซื้อจัดจ้างวิธีเฉพาะเจาะจงปกติในระบบ e-GP แทน',
    });
  }

  if (input.circularType === 'W119_TABLE1' && amounts.grandTotal > 10_000) {
    const canUseW804 = input.actionKind === 'BUY' && amounts.grandTotal <= 50_000;
    if (canUseW804) recommendedCircular = 'W804';
    add({
      code: 'W119T1_EXCEEDS_10000',
      severity: 'ERROR',
      field: 'items',
      messageTh: `วงเงิน ${amounts.grandTotal.toLocaleString('th-TH', {minimumFractionDigits: 2})} บาท เกินเกณฑ์ ว 119 ตาราง 1 (ไม่เกิน 10,000 บาท)`,
      detailTh: canUseW804
        ? 'รายการนี้เป็นการจัดซื้อวงเงินไม่เกิน 50,000 บาท สามารถสลับไปใช้แนวทาง ว 804 ได้ทันที'
        : 'ต้องใช้กระบวนการจัดซื้อจัดจ้างตาม พ.ร.บ.ฯ ปกติ (หากเข้าข่ายตาราง 2 ไม่จำกัดวงเงิน ให้สลับไป ว 119 ตาราง 2)',
      suggestedCircular: canUseW804 ? 'W804' : undefined,
    });
  }

  // 2. ตรวจสอบประเภทการดำเนินการ (ซื้อ / จ้าง / เช่า / เบิกจ่าย)
  if (!def.allowedActions.includes(input.actionKind)) {
    const canSwitchT1 =
      input.circularType === 'W804' &&
      (input.actionKind === 'HIRE' || input.actionKind === 'RENT') &&
      amounts.grandTotal <= 10_000;
    if (canSwitchT1) recommendedCircular = 'W119_TABLE1';
    add({
      code: 'ACTION_NOT_ALLOWED',
      severity: 'ERROR',
      field: 'actionKind',
      messageTh: `${def.shortCode} ไม่รองรับ "${ACTION_KIND_LABELS[input.actionKind]}"`,
      detailTh:
        input.circularType === 'W804'
          ? 'ว 804 ใช้ได้เฉพาะ "การจัดซื้อ" เท่านั้น ไม่รวมงานจ้างเหมาบริการ/จ้างทำของ/จ้างก่อสร้าง' +
            (canSwitchT1 ? ' (หากเป็นค่าใช้จ่ายบริหารงาน 15 รายการ ≤ 10,000 บาท สามารถสลับไป ว 119 ตาราง 1 ได้)' : '')
          : input.circularType === 'W119_TABLE2'
            ? 'ว 119 ตาราง 2 ไม่ถือเป็นการจัดซื้อจัดจ้างตาม พ.ร.บ.ฯ ให้เลือกเบิกจ่ายตามระเบียบการเงินโดยตรง'
            : 'กรุณาเลือกประเภทการดำเนินการที่อยู่ในขอบเขตของหนังสือเวียน',
      suggestedCircular: canSwitchT1 ? 'W119_TABLE1' : undefined,
    });
  }

  // 3. ตรวจสอบวิธีจ่ายเงิน/ยืมเงิน
  if (!def.allowedPaymentModes.includes(input.paymentMode)) {
    add({
      code: 'PAYMENT_MODE_NOT_ALLOWED',
      severity: 'WARNING',
      field: 'paymentMode',
      messageTh: `${def.shortCode} แนะนำให้ใช้ "เบิกจ่ายตรง" หรือ "ยืมเงินทดรองราชการ" แทนการสำรองจ่ายเงินส่วนตัว`,
      detailTh: 'ตามแนวทางปฏิบัติ ว 119 ตาราง 1 ควรให้ร้านค้าส่งของแล้ววางบิล หรือทำสัญญายืมเงินทดรองราชการไปดำเนินการ',
    });
  }

  // 4. ตรวจจับคีย์เวิร์ดข้ามหนังสือเวียน (Smart Auto-Alert เมื่อกรอกข้อมูลเข้าข่ายอีก ว!)
  const combinedText = [
    input.title,
    input.purposeText,
    ...input.items.map(i => i.description),
  ]
    .join(' ')
    .toLowerCase();

  const matchedT2 = W119_TABLE2_ITEMS.find(item =>
    item.keywords.some(kw => combinedText.includes(kw.toLowerCase())),
  );
  if (matchedT2 && input.circularType !== 'W119_TABLE2') {
    if (!recommendedCircular) recommendedCircular = 'W119_TABLE2';
    add({
      code: 'MATCHES_W119_TABLE2',
      severity: 'WARNING',
      field: 'title',
      messageTh: `รายการที่กรอกอาจเข้าข่าย "ว 119 ตาราง 2" (${matchedT2.label})`,
      detailTh: 'รายการในตาราง 2 ไม่ถือเป็นการจัดซื้อจัดจ้างตาม พ.ร.บ.ฯ ไม่จำกัดวงเงิน และไม่ต้องทำรายงานขอซื้อ/ขอจ้าง สามารถสลับไปใช้ชุดเอกสาร ว 119 ตาราง 2 ได้',
      suggestedCircular: 'W119_TABLE2',
    });
  }

  if (input.circularType === 'W804' && amounts.grandTotal > 0 && amounts.grandTotal <= 10_000) {
    const matchedT1 = W119_TABLE1_ITEMS.find(item =>
      item.keywords.some(kw => combinedText.includes(kw.toLowerCase())),
    );
    if (matchedT1) {
      add({
        code: 'ALSO_ELIGIBLE_W119_TABLE1',
        severity: 'INFO',
        field: 'circularType',
        messageTh: `รายการนี้เข้าข่าย "ว 119 ตาราง 1" ด้วย (${matchedT1.label} วงเงินไม่เกิน 10,000 บาท)`,
        detailTh: 'หากเป็นกรณีเร่งด่วนที่ต้องจัดหาไปก่อนโดยยังไม่ทันขออนุมัติ สามารถสลับใช้ ว 119 ตาราง 1 แล้วรายงานขอความเห็นชอบภายใน 5 วันทำการได้ (หรือใช้ ว 804 ต่อได้หากขออนุมัติก่อนซื้อแล้ว)',
        suggestedCircular: 'W119_TABLE1',
      });
    }
  }

  // ตรวจคำเตือนเฉพาะ อปท. ของ ว 119 ตาราง 1 (ข้อ 5 ของขวัญเทศกาล / ข้อ 14 ค่ารับรอง)
  if (input.circularType === 'W119_TABLE1') {
    const selectedItem = W119_TABLE1_ITEMS.find(i => i.code === input.expenseItemCode);
    if (selectedItem?.optCaution) {
      add({
        code: 'OPT_LOCAL_REGULATION_CAUTION',
        severity: 'WARNING',
        field: 'expenseItemCode',
        messageTh: selectedItem.optCaution,
      });
    }
  }

  // 5. ตรวจสอบลำดับวันที่และระยะเวลาทำการ (จุดต่างสำคัญระหว่าง ว 804, ว 119 ตาราง 1, ตาราง 2!)
  const {dates} = input;
  let reportMaxDate: string | null = null;
  let workingDaysUsedForReport: number | null = null;
  let loanClearanceDueDate: string | null = null;

  if (input.circularType === 'W804') {
    if (!dates.beforeApprovalDate) {
      add({
        code: 'W804_MISSING_APPROVAL_DATE',
        severity: 'ERROR',
        field: 'dates.beforeApprovalDate',
        messageTh: 'ว 804 ต้องระบุวันที่ "บันทึกขออนุมัติจัดซื้อก่อนดำเนินการ"',
      });
    }
    if (!dates.executionDate) {
      add({
        code: 'W804_MISSING_EXECUTION_DATE',
        severity: 'ERROR',
        field: 'dates.executionDate',
        messageTh: 'กรุณาระบุวันที่ดำเนินการจัดซื้อ (วันที่บนใบเสร็จ/ใบกำกับภาษี)',
      });
    }
    if (dates.beforeApprovalDate && dates.executionDate && dates.executionDate < dates.beforeApprovalDate) {
      add({
        code: 'W804_PURCHASE_BEFORE_APPROVAL',
        severity: 'ERROR',
        field: 'dates.executionDate',
        messageTh: 'ว 804 ห้ามจัดซื้อก่อนได้รับอนุมัติ (วันที่ซื้อมาก่อนวันขออนุมัติจัดซื้อ)',
        detailTh: 'แตกต่างจาก ว 119 ตาราง 1 ที่ซื้อก่อนได้ — สำหรับ ว 804 ต้องขออนุมัติจัดซื้อก่อนวันจัดซื้อทุกครั้ง',
      });
    }
    if (input.paymentMode === 'ADVANCE_LOAN') {
      if (!dates.loanRequestDate) {
        add({
          code: 'MISSING_LOAN_DATE',
          severity: 'ERROR',
          field: 'dates.loanRequestDate',
          messageTh: 'เลือกวิธียืมเงินทดรองราชการ กรุณาระบุวันที่ขออนุมัติยืมเงิน',
        });
      } else {
        if (dates.beforeApprovalDate && dates.loanRequestDate < dates.beforeApprovalDate) {
          add({
            code: 'LOAN_BEFORE_APPROVAL',
            severity: 'ERROR',
            field: 'dates.loanRequestDate',
            messageTh: 'วันที่ขอยืมเงินต้องอยู่หลังหรือวันเดียวกับวันที่ได้รับอนุมัติขอซื้อ',
          });
        }
        if (dates.executionDate && dates.loanRequestDate > dates.executionDate) {
          add({
            code: 'LOAN_AFTER_PURCHASE',
            severity: 'WARNING',
            field: 'dates.loanRequestDate',
            messageTh: 'วันที่ขอยืมเงินอยู่หลังวันที่จัดซื้อ โปรดตรวจลำดับเอกสารยืมเงิน',
          });
        }
      }
    }
    if (dates.executionDate) {
      reportMaxDate = addWorkingDays(dates.executionDate, 5, calendar);
      if (!dates.afterReportDate) {
        add({
          code: 'W804_MISSING_SUMMARY_DATE',
          severity: 'ERROR',
          field: 'dates.afterReportDate',
          messageTh: `กรุณาระบุวันที่รายงานสรุปผลการจัดซื้อ (ต้องไม่เกิน 5 วันทำการ: ${formatThaiDate(reportMaxDate)})`,
        });
      } else {
        workingDaysUsedForReport = countWorkingDaysAfter(dates.executionDate, dates.afterReportDate, calendar);
        if (dates.afterReportDate < dates.executionDate) {
          add({
            code: 'REPORT_BEFORE_EXECUTION',
            severity: 'ERROR',
            field: 'dates.afterReportDate',
            messageTh: 'วันที่รายงานสรุปผลการจัดซื้อย้อนหลังก่อนวันจัดซื้อ',
          });
        } else if (workingDaysUsedForReport > 5) {
          add({
            code: 'W804_OVER_5_WORKING_DAYS',
            severity: 'ERROR',
            field: 'dates.afterReportDate',
            messageTh: `รายงานสรุปผลการจัดซื้อเกินกำหนด 5 วันทำการ (ใช้เวลา ${workingDaysUsedForReport} วันทำการ · ครบกำหนด ${formatThaiDate(reportMaxDate)})`,
            detailTh: 'ว 804 กำหนดให้เสนอรายงานสรุปผลการจัดซื้อต่อหัวหน้าหน่วยงานภายใน 5 วันทำการนับถัดจากวันที่ดำเนินการจัดซื้อ',
            suggestedFixDate: {field: 'afterReportDate', value: reportMaxDate},
          });
        }
      }
    }
    if (dates.disbursementDate && dates.afterReportDate && dates.disbursementDate < dates.afterReportDate) {
      add({
        code: 'DISBURSE_BEFORE_REPORT',
        severity: 'ERROR',
        field: 'dates.disbursementDate',
        messageTh: 'วันที่บันทึกขออนุมัติเบิกจ่าย/ส่งใช้เงินยืมต้องไม่ก่อนวันรายงานสรุปผล',
      });
    }
    if (dates.executionDate && input.paymentMode === 'ADVANCE_LOAN') {
      loanClearanceDueDate = addWorkingDays(dates.executionDate, dates.loanClearanceDays || 15, calendar);
    }
  } else if (input.circularType === 'W119_TABLE1') {
    if (!dates.executionDate) {
      add({
        code: 'W119T1_MISSING_EXECUTION_DATE',
        severity: 'ERROR',
        field: 'dates.executionDate',
        messageTh: 'กรุณาระบุวันที่ดำเนินการจัดซื้อ/จัดจ้าง/รับมอบพัสดุ',
      });
    }
    if (input.paymentMode === 'ADVANCE_LOAN') {
      if (!dates.loanRequestDate) {
        add({
          code: 'MISSING_LOAN_DATE',
          severity: 'ERROR',
          field: 'dates.loanRequestDate',
          messageTh: 'เลือกวิธียืมเงินทดรองราชการ กรุณาระบุวันที่ขออนุมัติยืมเงิน',
        });
      } else if (dates.executionDate && dates.loanRequestDate > dates.executionDate) {
        add({
          code: 'LOAN_AFTER_EXECUTION',
          severity: 'WARNING',
          field: 'dates.loanRequestDate',
          messageTh: 'วันที่ขอยืมเงินอยู่หลังวันดำเนินการจัดหา โปรดตรวจสอบลำดับวันที่',
        });
      }
    }
    if (dates.executionDate) {
      reportMaxDate = addWorkingDays(dates.executionDate, 5, calendar);
      if (!dates.afterReportDate) {
        add({
          code: 'W119T1_MISSING_REPORT_DATE',
          severity: 'ERROR',
          field: 'dates.afterReportDate',
          messageTh: `กรุณาระบุวันที่รายงานขอความเห็นชอบ (ภายใน 5 วันทำการ: ไม่เกิน ${formatThaiDate(reportMaxDate)})`,
        });
      } else {
        workingDaysUsedForReport = countWorkingDaysAfter(dates.executionDate, dates.afterReportDate, calendar);
        if (dates.afterReportDate < dates.executionDate) {
          add({
            code: 'W119T1_REPORT_BEFORE_EXECUTION',
            severity: 'WARNING',
            field: 'dates.afterReportDate',
            messageTh: 'วันที่รายงานขอความเห็นชอบมาก่อนวันดำเนินการ (ว 119 ตาราง 1 เป็นการดำเนินการก่อนแล้วรายงานภายหลังภายใน 5 วันทำการ)',
          });
        } else if (workingDaysUsedForReport > 5) {
          add({
            code: 'W119T1_OVER_5_WORKING_DAYS',
            severity: 'ERROR',
            field: 'dates.afterReportDate',
            messageTh: `รายงานขอความเห็นชอบเกินกำหนด 5 วันทำการ (ใช้เวลา ${workingDaysUsedForReport} วันทำการ · ครบกำหนด ${formatThaiDate(reportMaxDate)})`,
            detailTh: 'ว 119 ตาราง 1 กำหนดให้รีบรายงานขอความเห็นชอบต่อหัวหน้าหน่วยงานภายใน 5 วันทำการนับถัดจากวันดำเนินการ',
            suggestedFixDate: {field: 'afterReportDate', value: reportMaxDate},
          });
        }
      }
      if (input.paymentMode === 'ADVANCE_LOAN') {
        loanClearanceDueDate = addWorkingDays(dates.executionDate, dates.loanClearanceDays || 15, calendar);
      }
    }
    if (dates.disbursementDate && dates.afterReportDate && dates.disbursementDate < dates.afterReportDate) {
      add({
        code: 'DISBURSE_BEFORE_REPORT',
        severity: 'ERROR',
        field: 'dates.disbursementDate',
        messageTh: 'วันที่บันทึกเบิกจ่ายต้องไม่มาก่อนวันรายงานขอความเห็นชอบ',
      });
    }
  } else {
    // W119_TABLE2
    if (!dates.beforeApprovalDate) {
      add({
        code: 'W119T2_MISSING_APPROVAL_DATE',
        severity: 'ERROR',
        field: 'dates.beforeApprovalDate',
        messageTh: 'กรุณาระบุวันที่บันทึกขออนุมัติดำเนินการ/อนุมัติค่าใช้จ่ายตามระเบียบฯ',
      });
    }
    if (dates.beforeApprovalDate && dates.executionDate && dates.executionDate < dates.beforeApprovalDate) {
      add({
        code: 'W119T2_EXEC_BEFORE_APPROVAL',
        severity: 'WARNING',
        field: 'dates.executionDate',
        messageTh: 'วันจัดกิจกรรม/วันใช้จ่ายมาก่อนวันขออนุมัติโครงการหรือค่าใช้จ่าย โปรดตรวจสอบ',
      });
    }
    if (input.paymentMode === 'ADVANCE_LOAN' && !dates.loanRequestDate) {
      add({
        code: 'MISSING_LOAN_DATE',
        severity: 'ERROR',
        field: 'dates.loanRequestDate',
        messageTh: 'กรุณาระบุวันที่บันทึกขออนุมัติยืมเงินทดรองราชการ',
      });
    }
    if (dates.executionDate && input.paymentMode === 'ADVANCE_LOAN') {
      loanClearanceDueDate = addWorkingDays(dates.executionDate, dates.loanClearanceDays || 15, calendar);
      if (dates.disbursementDate && dates.disbursementDate > loanClearanceDueDate) {
        add({
          code: 'LOAN_CLEARANCE_OVERDUE',
          severity: 'WARNING',
          field: 'dates.disbursementDate',
          messageTh: `วันส่งใช้คืนเงินยืมเกินกำหนด ${dates.loanClearanceDays || 15} วันทำการ (ครบกำหนด ${formatThaiDate(loanClearanceDueDate)})`,
        });
      }
    }
    if (dates.disbursementDate && dates.executionDate && dates.disbursementDate < dates.executionDate) {
      add({
        code: 'DISBURSE_BEFORE_EXECUTION',
        severity: 'ERROR',
        field: 'dates.disbursementDate',
        messageTh: 'วันที่ขอเบิกจ่าย/ส่งใช้เงินยืมต้องไม่มาก่อนวันจัดกิจกรรม/วันใช้จ่าย',
      });
    }
  }

  // 6. ตรวจวันหยุดราชการ/เสาร์-อาทิตย์สำหรับวันที่หนังสือทุกฉบับ
  const dateFieldsToCheck: Array<{field: keyof CircularCaseInput['dates']; label: string; value: string}> = [
    {field: 'beforeApprovalDate', label: 'วันบันทึกขออนุมัติก่อนดำเนินการ', value: dates.beforeApprovalDate},
    {field: 'loanRequestDate', label: 'วันบันทึกขอยืมเงิน', value: dates.loanRequestDate},
    {field: 'afterReportDate', label: 'วันรายงานผล/ขอความเห็นชอบ', value: dates.afterReportDate},
    {field: 'disbursementDate', label: 'วันบันทึกเบิกจ่าย/ส่งใช้เงินยืม', value: dates.disbursementDate},
  ];
  for (const df of dateFieldsToCheck) {
    if (!df.value) continue;
    const chk = isDateWorking(df.value, calendar);
    if (!chk.ok) {
      add({
        code: 'DATE_ON_NON_WORKING_DAY',
        severity: 'WARNING',
        field: `dates.${df.field}`,
        messageTh: `${df.label} (${formatThaiDate(df.value)}) ตรงกับ${chk.label}`,
        suggestedFixDate: {field: df.field, value: chk.next},
      });
    }
  }

  // 7. ตรวจข้อมูลผู้ประกอบการ / หลักฐานภาษีตาม ว 804
  if (input.circularType === 'W804') {
    if (!input.assignedOfficerName.trim()) {
      add({
        code: 'W804_MISSING_ASSIGNED_OFFICER',
        severity: 'ERROR',
        field: 'assignedOfficerName',
        messageTh: 'ว 804 ต้องระบุชื่อ "ผู้ได้รับมอบหมายให้ไปดำเนินการจัดซื้อและตรวจรับพัสดุ"',
      });
    }
    add({
      code: 'W804_RECEIPT_RULE_INFO',
      severity: 'INFO',
      field: 'vendor.isVatRegistered',
      messageTh: input.vendor.isVatRegistered
        ? 'ร้านค้าจดทะเบียน VAT: ต้องเรียก "ใบกำกับภาษีแบบเต็มรูป" และผู้รับมอบหมายเขียน "ได้รับมอบพัสดุไว้ครบถ้วนถูกต้องแล้ว" พร้อมลงชื่อกำกับ'
        : 'ร้านค้าไม่จด VAT: เรียก "ใบเสร็จรับเงิน/ใบรับ" และผู้รับมอบหมายเขียน "ได้รับมอบพัสดุไว้ครบถ้วนถูกต้องแล้ว" พร้อมลงชื่อกำกับ',
    });
  } else if (input.circularType === 'W119_TABLE1') {
    add({
      code: 'W119T1_INSPECTION_INFO',
      severity: 'INFO',
      messageTh: 'ว 119 ตาราง 1: ไม่ต้องตั้งคณะกรรมการตรวจรับ เมื่อนายกฯ/หัวหน้าหน่วยงานเห็นชอบรายงาน ให้ถือเป็นหลักฐานตรวจรับโดยอนุโลม',
    });
  } else {
    add({
      code: 'W119T2_NO_PROCUREMENT_INFO',
      severity: 'INFO',
      messageTh: 'ว 119 ตาราง 2: ไม่ต้องทำรายงานขอซื้อ/ขอจ้าง และไม่ต้องลง e-GP ใช้หลักฐานการจ่ายตามระเบียบการเงินโดยตรง',
    });
  }

  // Active checklist filtered by paymentMode & vendor VAT
  const activeChecklist = def.checklist.filter(item => {
    if (item.requiredWhen === 'ADVANCE_LOAN') return input.paymentMode === 'ADVANCE_LOAN';
    if (item.requiredWhen === 'VAT_VENDOR') return input.vendor.isVatRegistered;
    if (item.requiredWhen === 'NON_VAT_VENDOR') return !input.vendor.isVatRegistered;
    return true;
  });

  const eligible = !issues.some(i => i.severity === 'ERROR');
  return {
    eligible,
    issues,
    deadlines: {reportMaxDate, workingDaysUsedForReport, loanClearanceDueDate},
    activeChecklist,
    recommendedCircular,
  };
}
