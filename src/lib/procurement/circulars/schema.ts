import {z} from 'zod';
import {
  AgencyConfigSchema,
  BudgetLineSchema,
  ISODateSchema,
  LineItemSchema,
  SignatoryChainSchema,
  VendorSchema,
} from '../schema';
import {addCalendarDays, HOLIDAY_COVERAGE, isWorkingDay, nextWorkingDay, THAI_PUBLIC_HOLIDAYS, type HolidayCalendar} from '../holidays';
import type {CircularActionKind, CircularPaymentMode, CircularType} from './regulations';

const optionalIso = z.union([ISODateSchema, z.literal('')]).default('');
const optionalRunningNo = z.union([z.string().regex(/^\d+$/), z.literal('')]).default('');

export const CircularTypeSchema = z.enum(['W804', 'W119_TABLE1', 'W119_TABLE2']);
export const CircularActionKindSchema = z.enum(['BUY', 'HIRE', 'RENT', 'DISBURSE_ONLY']);
export const CircularPaymentModeSchema = z.enum(['DIRECT_DISBURSE', 'ADVANCE_LOAN', 'OUT_OF_POCKET']);

export const CircularDatesSchema = z.object({
  // ก่อนดำเนินการ (ว 804: ขออนุมัติจัดซื้อก่อน / ว 119 ตาราง 2: ขออนุมัติโครงการ-ค่าใช้จ่ายก่อน)
  beforeApprovalNo: optionalRunningNo,
  beforeApprovalDate: optionalIso,
  // ยืมเงิน (แสดงเมื่อเลือก ADVANCE_LOAN)
  loanRequestNo: optionalRunningNo,
  loanRequestDate: optionalIso,
  loanContractNo: z.string().max(80).default(''),
  loanClearanceDays: z.number().int().min(1).max(60).default(15),
  // วันดำเนินการจัดซื้อ / จ้าง / รับของ / จัดกิจกรรม
  executionDate: optionalIso,
  receiptNo: z.string().max(120).default(''),
  receiptDate: optionalIso,
  // หลังดำเนินการ (ว 804: รายงานสรุปผลภายใน 5 วันทำการ / ว 119 ตาราง 1: รายงานขอความเห็นชอบภายใน 5 วันทำการ)
  afterReportNo: optionalRunningNo,
  afterReportDate: optionalIso,
  // บันทึกขออนุมัติเบิกจ่าย / ส่งใช้คืนเงินยืม
  disbursementNo: optionalRunningNo,
  disbursementDate: optionalIso,
});

export const CircularVendorLiteSchema = VendorSchema.extend({
  taxId: z.string().max(20).default(''),
  address: z.string().max(500).default(''),
  phone: z.string().max(80).default(''),
  contactPersonName: z.string().max(150).default(''),
  shopName: z.string().max(250).default(''),
});

export const CircularCaseInputSchema = z.object({
  id: z.string().min(1).max(200),
  circularType: CircularTypeSchema.default('W804'),
  actionKind: CircularActionKindSchema.default('BUY'),
  paymentMode: CircularPaymentModeSchema.default('DIRECT_DISBURSE'),
  expenseItemCode: z.string().max(40).default('W804_01'),
  title: z.string().trim().min(1, 'กรุณาระบุชื่อเรื่อง/รายการ').max(300),
  purposeText: z.string().trim().min(1, 'กรุณาระบุเหตุผลความจำเป็น').max(2000),
  assignedOfficerName: z.string().trim().max(200).default(''),
  assignedOfficerPosition: z.string().trim().max(200).default(''),
  budgetLine: BudgetLineSchema,
  budgetSpentBefore: z.number().finite().nonnegative().default(0),
  items: z.array(LineItemSchema).min(1, 'ต้องมีอย่างน้อย 1 รายการ').max(200),
  vendor: CircularVendorLiteSchema,
  dates: CircularDatesSchema,
  signatories: SignatoryChainSchema,
  checkedEvidenceIds: z.array(z.string()).default([]),
  note: z.string().max(2000).default(''),
});

export const StoredCircularCaseSchema = z.object({
  version: z.number().int().positive().default(1),
  createdAt: z.string().default(''),
  updatedAt: z.string().default(''),
  agency: AgencyConfigSchema,
  caseInput: CircularCaseInputSchema,
});

export type CircularDates = z.infer<typeof CircularDatesSchema>;
export type CircularCaseInput = z.infer<typeof CircularCaseInputSchema>;
export type StoredCircularCase = z.infer<typeof StoredCircularCaseSchema>;

/** Add N Thai government working days after `startIso` (skipping Sat/Sun & THAI_PUBLIC_HOLIDAYS). */
export function addWorkingDays(
  startIso: string,
  workingDays: number,
  calendar: HolidayCalendar = THAI_PUBLIC_HOLIDAYS,
): string {
  ISODateSchema.parse(startIso);
  if (workingDays <= 0) return startIso;
  let cur = startIso;
  let added = 0;
  while (added < workingDays) {
    cur = addCalendarDays(cur, 1);
    const inCoverage = cur >= HOLIDAY_COVERAGE.from && cur <= HOLIDAY_COVERAGE.to;
    const wd = inCoverage
      ? isWorkingDay(cur, calendar)
      : ![0, 6].includes(new Date(cur + 'T00:00:00Z').getUTCDay());
    if (wd) added++;
  }
  return cur;
}

/** Count Thai working days strictly after `fromIso` up to and including `toIso`. Negative if toIso < fromIso. */
export function countWorkingDaysAfter(
  fromIso: string,
  toIso: string,
  calendar: HolidayCalendar = THAI_PUBLIC_HOLIDAYS,
): number {
  ISODateSchema.parse(fromIso);
  ISODateSchema.parse(toIso);
  if (toIso === fromIso) return 0;
  const sign = toIso > fromIso ? 1 : -1;
  let cur = sign === 1 ? fromIso : toIso;
  const end = sign === 1 ? toIso : fromIso;
  let count = 0;
  while (cur < end) {
    cur = addCalendarDays(cur, 1);
    const inCoverage = cur >= HOLIDAY_COVERAGE.from && cur <= HOLIDAY_COVERAGE.to;
    const wd = inCoverage
      ? isWorkingDay(cur, calendar)
      : ![0, 6].includes(new Date(cur + 'T00:00:00Z').getUTCDay());
    if (wd) count++;
  }
  return count * sign;
}

export function computeCircularAmounts(input: Pick<CircularCaseInput, 'items' | 'vendor' | 'budgetLine' | 'budgetSpentBefore'>) {
  const rawTotal = Math.round(
    input.items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0) * 100,
  ) / 100;
  const isVat = input.vendor.isVatRegistered;
  const preVat = isVat ? Math.round((rawTotal / 1.07) * 100) / 100 : rawTotal;
  const vatAmount = isVat ? Math.round((rawTotal - preVat) * 100) / 100 : 0;
  const budgetAvailable =
    input.budgetLine.allocatedAmount + input.budgetLine.transferInAmount - input.budgetLine.transferOutAmount;
  const budgetRemainingBefore = Math.round((budgetAvailable - input.budgetSpentBefore) * 100) / 100;
  const budgetRemainingAfter = Math.round((budgetRemainingBefore - rawTotal) * 100) / 100;
  return {
    grandTotal: rawTotal,
    preVat,
    vatAmount,
    budgetAvailable,
    budgetRemainingBefore,
    budgetRemainingAfter,
  };
}

export function planCircularDates(
  circularType: CircularType,
  paymentMode: CircularPaymentMode,
  anchorIso: string,
  calendar: HolidayCalendar = THAI_PUBLIC_HOLIDAYS,
): Partial<CircularDates> {
  const safeAnchor = anchorIso >= HOLIDAY_COVERAGE.from && anchorIso <= HOLIDAY_COVERAGE.to
    ? nextWorkingDay(anchorIso, calendar)
    : anchorIso;

  if (circularType === 'W804') {
    const beforeApprovalDate = safeAnchor;
    const loanRequestDate = paymentMode === 'ADVANCE_LOAN' ? safeAnchor : '';
    const executionDate = paymentMode === 'ADVANCE_LOAN'
      ? addWorkingDays(safeAnchor, 1, calendar)
      : safeAnchor;
    const afterReportDate = addWorkingDays(executionDate, 1, calendar);
    const disbursementDate = addWorkingDays(afterReportDate, 1, calendar);
    return {
      beforeApprovalDate,
      loanRequestDate,
      executionDate,
      receiptDate: executionDate,
      afterReportDate,
      disbursementDate,
    };
  }

  if (circularType === 'W119_TABLE1') {
    // ว 119 ตาราง 1: ดำเนินการก่อนได้ แล้วรายงานขอความเห็นชอบภายใน 5 วันทำการ
    const loanRequestDate = paymentMode === 'ADVANCE_LOAN' ? safeAnchor : '';
    const executionDate = paymentMode === 'ADVANCE_LOAN'
      ? addWorkingDays(safeAnchor, 1, calendar)
      : safeAnchor;
    const afterReportDate = addWorkingDays(executionDate, 1, calendar);
    const disbursementDate = addWorkingDays(afterReportDate, 1, calendar);
    return {
      beforeApprovalDate: '',
      loanRequestDate,
      executionDate,
      receiptDate: executionDate,
      afterReportDate,
      disbursementDate,
    };
  }

  // W119_TABLE2: ขออนุมัติโครงการ/ค่าใช้จ่ายก่อน -> ยืมเงิน (ถ้ามี) -> จัดกิจกรรม/ใช้จ่าย -> เบิกจ่าย/ล้างเงินยืม
  const beforeApprovalDate = safeAnchor;
  const loanRequestDate = paymentMode === 'ADVANCE_LOAN' ? safeAnchor : '';
  const executionDate = addWorkingDays(safeAnchor, 2, calendar);
  const disbursementDate = addWorkingDays(executionDate, 2, calendar);
  return {
    beforeApprovalDate,
    loanRequestDate,
    executionDate,
    receiptDate: executionDate,
    afterReportDate: '',
    disbursementDate,
  };
}

export function defaultActionForCircular(type: CircularType): CircularActionKind {
  if (type === 'W804') return 'BUY';
  if (type === 'W119_TABLE2') return 'DISBURSE_ONLY';
  return 'BUY';
}

export function defaultExpenseItemForCircular(type: CircularType): string {
  if (type === 'W804') return 'W804_01';
  if (type === 'W119_TABLE1') return 'T1_15';
  return 'T2_01';
}
