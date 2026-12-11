import {z} from 'zod';

export const SPENDING_PLAN_STANDARD_ROWS = [
  {order: 1, key: 'central', label: 'รายจ่ายงบกลาง'},
  {order: 2, key: 'salary_political', label: 'เงินเดือน (ฝ่ายการเมือง)'},
  {order: 3, key: 'salary_regular', label: 'เงินเดือน (ฝ่ายประจำ)'},
  {order: 4, key: 'remuneration', label: 'ค่าตอบแทน'},
  {order: 5, key: 'services', label: 'ค่าใช้สอย'},
  {order: 6, key: 'materials', label: 'ค่าวัสดุ'},
  {order: 7, key: 'utilities', label: 'ค่าสาธารณูปโภค'},
  {order: 8, key: 'equipment', label: 'ค่าครุภัณฑ์'},
  {order: 9, key: 'land_construction', label: 'ค่าที่ดินและสิ่งก่อสร้าง'},
  {order: 10, key: 'subsidies', label: 'เงินอุดหนุน'},
  {order: 11, key: 'other', label: 'รายจ่ายอื่น ๆ'},
] as const;

export const DEFAULT_WORK_UNIT_NAMES = [
  'งานบริหารทั่วไปเกี่ยวกับสังคมสงเคราะห์',
  'งานสวัสดิการสังคมและสังคมสงเคราะห์',
  'งานส่งเสริมและสนับสนุนความเข้มแข็งชุมชน',
] as const;

export const SpendingPlanRowSchema = z.object({
  order: z.number().int().min(1).max(30),
  label: z.string().trim().min(1).max(200),
  m1: z.number().finite().min(0).default(0),
  m2: z.number().finite().min(0).default(0),
  m3: z.number().finite().min(0).default(0),
});

export const SpendingPlanWorkUnitSchema = z.object({
  id: z.string().min(1).max(120),
  workName: z.string().trim().min(1, 'กรุณาระบุชื่องาน').max(300),
  rows: z.array(SpendingPlanRowSchema).min(1).max(30),
  note: z.string().max(1500).default(''),
});

export const SpendingPlanInputSchema = z.object({
  id: z.string().min(1).max(120),
  fiscalYearBE: z.number().int().min(2500).max(2700).default(2569),
  quarter: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).default(2),
  organization: z.string().trim().max(300).default('เทศบาลตำบลฉลอง'),
  divisionName: z.string().trim().max(300).default('กองสวัสดิการสังคม'),
  sectionName: z.string().trim().max(300).default('งานธุรการ'),
  phone: z.string().trim().max(120).default('0-7638-3775 ต่อ 27, 31'),
  memoNo: z.string().trim().max(120).default(''),
  memoDate: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/).default(''),
  dueDate: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/).default(''),
  recipient: z.string().trim().max(200).default('ผู้อำนวยการกองคลัง'),
  reporterName: z.string().trim().max(200).default('นางสาววีนัส ลิมปนะวิทย์'),
  reporterPosition: z.string().trim().max(200).default('ผู้ช่วยเจ้าพนักงานธุรการ'),
  directorName: z.string().trim().max(200).default('นางกุลวดี ส่งแสง'),
  directorPosition: z.string().trim().max(200).default('ผู้อำนวยการกองสวัสดิการสังคม'),
  workUnits: z.array(SpendingPlanWorkUnitSchema).min(1, 'ต้องมีอย่างน้อย 1 งาน').max(20),
});

export const StoredSpendingPlanSchema = z.object({
  version: z.number().int().min(1).default(1),
  createdAt: z.string().default(''),
  updatedAt: z.string().default(''),
  planInput: SpendingPlanInputSchema,
});

export type SpendingPlanRow = z.infer<typeof SpendingPlanRowSchema>;
export type SpendingPlanWorkUnit = z.infer<typeof SpendingPlanWorkUnitSchema>;
export type SpendingPlanInput = z.infer<typeof SpendingPlanInputSchema>;
export type StoredSpendingPlan = z.infer<typeof StoredSpendingPlanSchema>;

export interface QuarterMeta {
  quarter: 1 | 2 | 3 | 4;
  months: [string, string, string];
  calendarYearBE: number;
  rangeLabel: string;
  shortRangeLabel: string;
}

export function getQuarterMeta(quarter: 1 | 2 | 3 | 4, fiscalYearBE: number): QuarterMeta {
  if (quarter === 1) {
    const y = fiscalYearBE - 1;
    return {
      quarter: 1,
      months: ['ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'],
      calendarYearBE: y,
      rangeLabel: `ตั้งแต่เดือนตุลาคม ${y} ถึง เดือนธันวาคม ${y}`,
      shortRangeLabel: `เดือนตุลาคม – ธันวาคม ${y}`,
    };
  }
  if (quarter === 2) {
    return {
      quarter: 2,
      months: ['มกราคม', 'กุมภาพันธ์', 'มีนาคม'],
      calendarYearBE: fiscalYearBE,
      rangeLabel: `ตั้งแต่เดือนมกราคม ${fiscalYearBE} ถึง เดือนมีนาคม ${fiscalYearBE}`,
      shortRangeLabel: `เดือนมกราคม – มีนาคม ${fiscalYearBE}`,
    };
  }
  if (quarter === 3) {
    return {
      quarter: 3,
      months: ['เมษายน', 'พฤษภาคม', 'มิถุนายน'],
      calendarYearBE: fiscalYearBE,
      rangeLabel: `ตั้งแต่เดือนเมษายน ${fiscalYearBE} ถึง เดือนมิถุนายน ${fiscalYearBE}`,
      shortRangeLabel: `เดือนเมษายน – มิถุนายน ${fiscalYearBE}`,
    };
  }
  return {
    quarter: 4,
    months: ['กรกฎาคม', 'สิงหาคม', 'กันยายน'],
    calendarYearBE: fiscalYearBE,
    rangeLabel: `ตั้งแต่เดือนกรกฎาคม ${fiscalYearBE} ถึง เดือนกันยายน ${fiscalYearBE}`,
    shortRangeLabel: `เดือนกรกฎาคม – กันยายน ${fiscalYearBE}`,
  };
}

export function createStandardRows(): SpendingPlanRow[] {
  return SPENDING_PLAN_STANDARD_ROWS.map(r => ({
    order: r.order,
    label: r.label,
    m1: 0,
    m2: 0,
    m3: 0,
  }));
}

export function createWorkUnit(workName: string): SpendingPlanWorkUnit {
  return {
    id: `wu-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    workName,
    rows: createStandardRows(),
    note: '',
  };
}

export function createDefaultSpendingPlan(
  id: string,
  defaults?: {organization?: string; divisionName?: string; phone?: string; fiscalYearBE?: number; quarter?: 1 | 2 | 3 | 4},
): StoredSpendingPlan {
  const now = new Date();
  const autoFy = (now.getMonth() >= 9 ? now.getFullYear() + 1 : now.getFullYear()) + 543;
  const nowIso = now.toISOString();
  return {
    version: 1,
    createdAt: nowIso,
    updatedAt: nowIso,
    planInput: {
      id,
      fiscalYearBE: defaults?.fiscalYearBE ?? autoFy,
      quarter: defaults?.quarter ?? 2,
      organization: defaults?.organization?.trim() || 'เทศบาลตำบลฉลอง',
      divisionName: defaults?.divisionName?.trim() || 'กองสวัสดิการสังคม',
      sectionName: 'งานธุรการ',
      phone: defaults?.phone?.trim() || '0-7638-3775 ต่อ 27, 31',
      memoNo: '',
      memoDate: nowIso.slice(0, 10),
      dueDate: '',
      recipient: 'ผู้อำนวยการกองคลัง',
      reporterName: 'นางสาววีนัส ลิมปนะวิทย์',
      reporterPosition: 'ผู้ช่วยเจ้าพนักงานธุรการ',
      directorName: 'นางกุลวดี ส่งแสง',
      directorPosition: 'ผู้อำนวยการกองสวัสดิการสังคม',
      workUnits: DEFAULT_WORK_UNIT_NAMES.map(name => createWorkUnit(name)),
    },
  };
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function sumWorkUnit(unit: SpendingPlanWorkUnit): {m1: number; m2: number; m3: number; total: number} {
  let m1 = 0;
  let m2 = 0;
  let m3 = 0;
  for (const row of unit.rows) {
    m1 = r2(m1 + (Number(row.m1) || 0));
    m2 = r2(m2 + (Number(row.m2) || 0));
    m3 = r2(m3 + (Number(row.m3) || 0));
  }
  return {m1, m2, m3, total: r2(m1 + m2 + m3)};
}

export function sumSpendingPlan(plan: SpendingPlanInput): {m1: number; m2: number; m3: number; total: number} {
  let m1 = 0;
  let m2 = 0;
  let m3 = 0;
  for (const u of plan.workUnits) {
    const s = sumWorkUnit(u);
    m1 = r2(m1 + s.m1);
    m2 = r2(m2 + s.m2);
    m3 = r2(m3 + s.m3);
  }
  return {m1, m2, m3, total: r2(m1 + m2 + m3)};
}
