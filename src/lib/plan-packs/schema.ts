import {z} from 'zod';
import {createEmptyPlanRow, parseBudgetCell, type PlanActionMode, type PlanFormKind} from '../plan-defaults';

export const PlanPackRowSchema = z.object({
  name: z.string().max(1000).default(''),
  objective: z.string().max(2000).default(''),
  target: z.string().max(3000).default(''),
  y1: z.string().max(40).default('-'),
  y2: z.string().max(40).default('-'),
  y3: z.string().max(40).default('-'),
  y4: z.string().max(40).default('-'),
  y5: z.string().max(40).default(''),
  kpi: z.string().max(2000).default(''),
  outcome: z.string().max(2000).default(''),
  agency: z.string().max(300).default('กองสวัสดิการสังคม'),
});

export const PlanPackItemSchema = z.object({
  id: z.string().min(1).max(120),
  /** เหตุผล / ความจำเป็น (แสดงในคอลัมน์ 3 ของตารางในบันทึกข้อความขออนุมัติ) */
  reason: z.string().max(4000).default(''),
  /** แหล่งเงิน (โหมดเพิ่มเติม) หรือ หมายเหตุ (โหมดเปลี่ยนแปลง/แก้ไข) — คอลัมน์ 4 ในบันทึกข้อความ */
  fundingOrNote: z.string().max(500).default('งบประมาณรายจ่ายประจำปี 2570'),
  oldRefPage: z.string().max(60).default(''),
  oldRefOrder: z.string().max(60).default(''),
  oldRefEdition: z.string().max(200).default(''),
  oldData: PlanPackRowSchema,
  newRefPage: z.string().max(60).default(''),
  newRefOrder: z.string().max(60).default(''),
  newRefEdition: z.string().max(200).default(''),
  current: PlanPackRowSchema,
});

export const PlanPackInputSchema = z.object({
  id: z.string().min(1).max(120),
  title: z.string().trim().min(1, 'กรุณาระบุชื่อชุดงานแผนพัฒนาท้องถิ่น').max(300),
  formKind: z.enum(['p02', 'p03']).default('p03'),
  actionMode: z.enum(['add', 'change', 'edit']).default('add'),
  planPeriod: z.string().max(100).default('2566 - 2570'),
  roundNo: z.string().max(100).default('1/2570'),
  /** ฉบับอ้างอิงเดิม เช่น "ครั้งที่ 2/2569" หรือ "ฉบับเพิ่มเติม ครั้งที่ 1/2569" */
  latestExistingEdition: z.string().max(200).default('ครั้งที่ 2/2569'),
  years: z.tuple([
    z.string().max(20),
    z.string().max(20),
    z.string().max(20),
    z.string().max(20),
    z.string().max(20),
  ]).default(['2566', '2567', '2568', '2569', '2570']),
  // Memo header fields
  organization: z.string().max(300).default('เทศบาลตำบลฉลอง'),
  department: z.string().max(300).default('กองสวัสดิการสังคม'),
  phone: z.string().max(120).default('0-7638-3775 ต่อ 27, 31'),
  memoNo: z.string().max(120).default(''),
  memoDate: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/).default(''),
  recipient: z.string().max(200).default('นายกเทศมนตรีตำบลฉลอง'),
  signer: z.string().max(200).default(''),
  signerPosition: z.string().max(300).default('ผู้อำนวยการกองสวัสดิการสังคม'),
  // ผ.02 strategy fields
  nationalStrategy: z.string().max(500).default(''),
  nesdpMilestone: z.string().max(500).default(''),
  sdgGoal: z.string().max(500).default(''),
  provinceStrategy: z.string().max(500).default(''),
  localProvinceStrategy: z.string().max(500).default(''),
  municipalityStrategy: z.string().max(500).default(''),
  municipalityStrategyNew: z.string().max(500).default(''),
  strategySub: z.string().max(500).default(''),
  workPlan: z.string().max(500).default(''),
  // ผ.03 asset register fields
  assetCategory: z.string().max(500).default('ครุภัณฑ์โฆษณาและเผยแพร่'),
  assetStrategy: z.string().max(500).default('การพัฒนาและปรับปรุงเครื่องมือ เครื่องใช้ สิ่งอำนวยความสะดวกและอาคารสถานที่'),
  assetWorkPlan: z.string().max(500).default('แผนงานสังคมสงเคราะห์'),
  // Shared items & footer note
  items: z.array(PlanPackItemSchema).min(1, 'ต้องมีอย่างน้อย 1 รายการ').max(100),
  note: z.string().max(2000).default(''),
  linkedCaseFolderId: z.string().max(120).optional(),
});

export const StoredPlanPackSchema = z.object({
  version: z.number().int().min(1).default(1),
  createdAt: z.string().default(''),
  updatedAt: z.string().default(''),
  packInput: PlanPackInputSchema,
});

export type PlanPackItemInput = z.infer<typeof PlanPackItemSchema>;
export type PlanPackInput = z.infer<typeof PlanPackInputSchema>;
export type StoredPlanPack = z.infer<typeof StoredPlanPackSchema>;

export function createPlanPackItem(
  formKind: PlanFormKind = 'p03',
  agency = 'กองสวัสดิการสังคม',
  actionMode: PlanActionMode = 'add',
): PlanPackItemInput {
  return {
    id: `ppi-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    reason: '',
    fundingOrNote: actionMode === 'add' ? 'งบประมาณรายจ่ายประจำปี 2570' : '',
    oldRefPage: '',
    oldRefOrder: '',
    oldRefEdition: '',
    oldData: createEmptyPlanRow(formKind, agency),
    newRefPage: '',
    newRefOrder: '',
    newRefEdition: '',
    current: createEmptyPlanRow(formKind, agency),
  };
}

export function createDefaultPlanPack(
  id: string,
  defaults?: {organization?: string; department?: string; phone?: string},
): StoredPlanPack {
  const org = defaults?.organization?.trim() || 'เทศบาลตำบลฉลอง';
  const dept = defaults?.department?.trim() || 'กองสวัสดิการสังคม';
  const phone = defaults?.phone?.trim() || '0-7638-3775 ต่อ 27, 31';
  const today = new Date().toISOString().slice(0, 10);
  const now = new Date().toISOString();
  return {
    version: 1,
    createdAt: now,
    updatedAt: now,
    packInput: {
      id,
      title: 'เพิ่มเติมบัญชีครุภัณฑ์ (แบบ ผ.03) ครั้งที่ 1/2570',
      formKind: 'p03',
      actionMode: 'add',
      planPeriod: '2566 - 2570',
      roundNo: '1/2570',
      latestExistingEdition: 'ครั้งที่ 2/2569',
      years: ['2566', '2567', '2568', '2569', '2570'],
      organization: org,
      department: dept,
      phone,
      memoNo: '',
      memoDate: today,
      recipient: `นายก${org}`,
      signer: '',
      signerPosition: dept.startsWith('กอง') ? `ผู้อำนวยการ${dept}` : `หัวหน้า${dept}`,
      nationalStrategy: '',
      nesdpMilestone: '',
      sdgGoal: '',
      provinceStrategy: '',
      localProvinceStrategy: '',
      municipalityStrategy: '',
      municipalityStrategyNew: '',
      strategySub: '',
      workPlan: '',
      assetCategory: 'ครุภัณฑ์โฆษณาและเผยแพร่',
      assetStrategy: 'การพัฒนาและปรับปรุงเครื่องมือ เครื่องใช้ สิ่งอำนวยความสะดวกและอาคารสถานที่',
      assetWorkPlan: 'แผนงานสังคมสงเคราะห์',
      items: [createPlanPackItem('p03', dept, 'add')],
      note: '',
    },
  };
}

export function planPackTotalBudget(pack: PlanPackInput): number {
  let sum = 0;
  for (const item of pack.items) {
    const r = item.current;
    sum +=
      parseBudgetCell(r.y1) +
      parseBudgetCell(r.y2) +
      parseBudgetCell(r.y3) +
      parseBudgetCell(r.y4) +
      parseBudgetCell(r.y5);
  }
  return Math.round((sum + Number.EPSILON) * 100) / 100;
}

export function planPackRegulationSummary(mode: PlanActionMode): {
  clause: string;
  authority: string;
  col4Label: string;
  shortLabel: string;
} {
  if (mode === 'change') {
    return {
      clause: 'ข้อ 22/1',
      authority: 'คณะกรรมการพัฒนาท้องถิ่นเห็นชอบ → ผู้บริหารท้องถิ่นประกาศใช้ (ปิดประกาศไม่น้อยกว่า 30 วัน)',
      col4Label: 'หมายเหตุ',
      shortLabel: 'เปลี่ยนแปลง',
    };
  }
  if (mode === 'edit') {
    return {
      clause: 'ข้อ 21',
      authority: 'อำนาจผู้บริหารท้องถิ่น (ปิดประกาศไม่น้อยกว่า 30 วัน + แจ้งสภาฯ อำเภอ และจังหวัด)',
      col4Label: 'หมายเหตุ',
      shortLabel: 'แก้ไข',
    };
  }
  return {
    clause: 'ข้อ 22',
    authority: 'กก.สนับสนุนฯ จัดทำร่าง → กก.พัฒนาฯ และประชาคมพิจารณา → ผู้บริหารท้องถิ่นเห็นชอบ (ปิดประกาศไม่น้อยกว่า 30 วัน)',
    col4Label: 'แหล่งเงิน',
    shortLabel: 'เพิ่มเติม',
  };
}
