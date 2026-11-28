import {z} from 'zod';
import {formatThaiDate, toThaiDigits} from '../procurement/formatting';
import {ISODateSchema} from './schema';

export const ReportPeriodModeSchema = z.enum([
  'Q1',
  'Q2',
  'Q3',
  'Q4',
  'H1',
  'H2',
  'FULL_YEAR',
  'CUSTOM',
]);

export type ReportPeriodMode = z.infer<typeof ReportPeriodModeSchema>;

export const ReportPeriodFilterSchema = z.object({
  mode: ReportPeriodModeSchema.default('FULL_YEAR'),
  fiscalYearBE: z.number().int().min(2400).max(2742).optional(),
  startDate: ISODateSchema.optional(),
  endDate: ISODateSchema.optional(),
});

export type ReportPeriodFilter = z.input<typeof ReportPeriodFilterSchema>;

export interface ResolvedFiscalPeriod {
  mode: ReportPeriodMode;
  fiscalYearBE: number;
  /** Official document Cover Page headlines (Thai digits ๐-๙) */
  fiscalYearHeadline: string;
  periodHeadline: string;
  exactDateRangeLine: string;
  docFiscalYearHeadline: string;
  docPeriodHeadline: string;
  docExactDateRangeLine: string;
  /** Interactive UI labels (Arabic digits 0-9) */
  uiFiscalYearLabel: string;
  uiPeriodLabel: string;
  uiDateRangeLabel: string;
  startDateISO: string;
  endDateISO: string;
}

const THAI_MONTHS_SHORT = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
];

function formatArabicDateShort(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  return `${d} ${THAI_MONTHS_SHORT[m - 1] ?? m} ${y + 543}`;
}

function formatArabicMonthYearShort(isoDate: string): string {
  const [y, m] = isoDate.split('-').map(Number);
  if (!y || !m) return isoDate;
  return `${THAI_MONTHS_SHORT[m - 1] ?? m} ${y + 543}`;
}

const THAI_MONTHS_FULL = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
];

export function deriveThaiFiscalYearFromIso(isoDate: string): number {
  const [y, m] = isoDate.split('-').map(Number);
  if (!y || !m) {
    const now = new Date();
    return now.getFullYear() + 543 + (now.getMonth() >= 9 ? 1 : 0);
  }
  return y + 543 + (m >= 10 ? 1 : 0);
}

function formatThaiMonthYear(isoDate: string): string {
  const [y, m] = isoDate.split('-').map(Number);
  const monthName = THAI_MONTHS_FULL[(m ?? 1) - 1] ?? '';
  const yearBE = (y ?? 2025) + 543;
  return toThaiDigits(`${monthName} ${yearBE}`);
}

/**
 * Resolves any Thai municipal fiscal period selection (Q1–Q4, H1, H2, FULL_YEAR, CUSTOM)
 * into exact ISO date bounds and formal Thai administrative cover-page labels (Thai digits ๐-๙).
 */
export function resolveThaiFiscalPeriod(input: ReportPeriodFilter): ResolvedFiscalPeriod {
  const parsed = ReportPeriodFilterSchema.parse(input);
  const mode = parsed.mode;

  const currentFy = deriveThaiFiscalYearFromIso(
    new Date().toLocaleDateString('en-CA', {timeZone: 'Asia/Bangkok'}),
  );

  let fiscalYearBE = parsed.fiscalYearBE;
  if (!fiscalYearBE) {
    if (mode === 'CUSTOM' && (parsed.endDate || parsed.startDate)) {
      fiscalYearBE = deriveThaiFiscalYearFromIso(parsed.endDate ?? parsed.startDate!);
    } else {
      fiscalYearBE = currentFy;
    }
  }

  const fyAD = fiscalYearBE - 543;
  const prevFyAD = fyAD - 1;
  const prevFyBE = fiscalYearBE - 1;
  const fyBETh = toThaiDigits(fiscalYearBE);
  const prevFyBETh = toThaiDigits(prevFyBE);

  let startDateISO: string;
  let endDateISO: string;
  let periodHeadline: string;
  let uiPeriodLabel: string;

  switch (mode) {
    case 'Q1':
      startDateISO = `${prevFyAD}-10-01`;
      endDateISO = `${prevFyAD}-12-31`;
      periodHeadline = `ไตรมาสที่ ๑ (เดือนตุลาคม ${prevFyBETh} – เดือนธันวาคม ${prevFyBETh})`;
      uiPeriodLabel = `ไตรมาสที่ 1 (ต.ค. ${prevFyBE} – ธ.ค. ${prevFyBE})`;
      break;
    case 'Q2':
      startDateISO = `${fyAD}-01-01`;
      endDateISO = `${fyAD}-03-31`;
      periodHeadline = `ไตรมาสที่ ๒ (เดือนมกราคม ${fyBETh} – เดือนมีนาคม ${fyBETh})`;
      uiPeriodLabel = `ไตรมาสที่ 2 (ม.ค. ${fiscalYearBE} – มี.ค. ${fiscalYearBE})`;
      break;
    case 'Q3':
      startDateISO = `${fyAD}-04-01`;
      endDateISO = `${fyAD}-06-30`;
      periodHeadline = `ไตรมาสที่ ๓ (เดือนเมษายน ${fyBETh} – เดือนมิถุนายน ${fyBETh})`;
      uiPeriodLabel = `ไตรมาสที่ 3 (เม.ย. ${fiscalYearBE} – มิ.ย. ${fiscalYearBE})`;
      break;
    case 'Q4':
      startDateISO = `${fyAD}-07-01`;
      endDateISO = `${fyAD}-09-30`;
      periodHeadline = `ไตรมาสที่ ๔ (เดือนกรกฎาคม ${fyBETh} – เดือนกันยายน ${fyBETh})`;
      uiPeriodLabel = `ไตรมาสที่ 4 (ก.ค. ${fiscalYearBE} – ก.ย. ${fiscalYearBE})`;
      break;
    case 'H1':
      startDateISO = `${prevFyAD}-10-01`;
      endDateISO = `${fyAD}-03-31`;
      periodHeadline = `รอบครึ่งปีงบประมาณแรก (เดือนตุลาคม ${prevFyBETh} – เดือนมีนาคม ${fyBETh})`;
      uiPeriodLabel = `ครึ่งปีแรก (ต.ค. ${prevFyBE} – มี.ค. ${fiscalYearBE})`;
      break;
    case 'H2':
      startDateISO = `${fyAD}-04-01`;
      endDateISO = `${fyAD}-09-30`;
      periodHeadline = `รอบครึ่งปีงบประมาณหลัง (เดือนเมษายน ${fyBETh} – เดือนกันยายน ${fyBETh})`;
      uiPeriodLabel = `ครึ่งปีหลัง (เม.ย. ${fiscalYearBE} – ก.ย. ${fiscalYearBE})`;
      break;
    case 'FULL_YEAR':
      startDateISO = `${prevFyAD}-10-01`;
      endDateISO = `${fyAD}-09-30`;
      periodHeadline = `รอบปีงบประมาณเต็มปี (เดือนตุลาคม ${prevFyBETh} – เดือนกันยายน ${fyBETh})`;
      uiPeriodLabel = `ทั้งปีงบประมาณ (ต.ค. ${prevFyBE} – ก.ย. ${fiscalYearBE})`;
      break;
    case 'CUSTOM': {
      startDateISO = parsed.startDate ?? `${prevFyAD}-10-01`;
      endDateISO = parsed.endDate ?? `${fyAD}-09-30`;
      if (startDateISO > endDateISO) {
        const tmp = startDateISO;
        startDateISO = endDateISO;
        endDateISO = tmp;
      }
      const startMY = formatThaiMonthYear(startDateISO);
      const endMY = formatThaiMonthYear(endDateISO);
      periodHeadline = `ช่วงระหว่างเดือน${startMY} – เดือน${endMY}`;
      uiPeriodLabel = `กำหนดเอง (${formatArabicMonthYearShort(startDateISO)} – ${formatArabicMonthYearShort(endDateISO)})`;
      break;
    }
  }

  const fiscalYearHeadline = `ประจำปีงบประมาณ พ.ศ. ${fyBETh}`;
  const exactDateRangeLine = `ตั้งแต่วันที่ ${formatThaiDate(startDateISO)} ถึงวันที่ ${formatThaiDate(endDateISO)}`;

  return {
    mode,
    fiscalYearBE,
    fiscalYearHeadline,
    periodHeadline,
    exactDateRangeLine,
    docFiscalYearHeadline: fiscalYearHeadline,
    docPeriodHeadline: periodHeadline,
    docExactDateRangeLine: exactDateRangeLine,
    uiFiscalYearLabel: `ปีงบประมาณ ${fiscalYearBE}`,
    uiPeriodLabel,
    uiDateRangeLabel: `${formatArabicDateShort(startDateISO)} – ${formatArabicDateShort(endDateISO)}`,
    startDateISO,
    endDateISO,
  };
}
