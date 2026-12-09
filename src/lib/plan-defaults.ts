export type PlanFormKind = 'p02' | 'p03';
export type PlanActionMode = 'add' | 'change' | 'edit';

export interface PlanRowData {
  name: string;
  objective: string;
  target: string;
  y1: string;
  y2: string;
  y3: string;
  y4: string;
  y5: string;
  kpi: string;
  outcome: string;
  agency: string;
}

export interface PlanItem {
  id: string;
  oldRefPage: string;
  oldRefOrder: string;
  oldRefEdition: string;
  oldData: PlanRowData;
  newRefPage: string;
  newRefOrder: string;
  newRefEdition: string;
  current: PlanRowData;
}

export interface PlanDoc {
  formKind: PlanFormKind;
  actionMode: PlanActionMode;
  planPeriod: string;
  roundNo: string;
  years: [string, string, string, string, string];
  // Header fields for ผ.02 (โครงการพัฒนา)
  nationalStrategy: string;
  nesdpMilestone: string;
  sdgGoal: string;
  provinceStrategy: string;
  localProvinceStrategy: string;
  municipalityStrategy: string;
  municipalityStrategyNew: string;
  strategySub: string;
  workPlan: string;
  // Header fields for ผ.03 (บัญชีครุภัณฑ์)
  assetCategory: string;
  assetStrategy: string;
  assetWorkPlan: string;
  // Table items + footer note
  items: PlanItem[];
  note: string;
}

export function createEmptyPlanRow(formKind: PlanFormKind = 'p02', agency = 'กองสวัสดิการสังคม'): PlanRowData {
  if (formKind === 'p03') {
    return {
      name: 'ครุภัณฑ์...',
      objective: '',
      target: '- จัดซื้อ... จำนวน ... (เป็นไปตามที่เทศบาลตำบลฉลองกำหนด)',
      y1: '-',
      y2: '-',
      y3: '-',
      y4: '-',
      y5: '',
      kpi: '',
      outcome: '- ช่วยเพิ่มประสิทธิภาพในการปฏิบัติงาน และเพิ่มความคล่องตัวอำนวยความสะดวกในการปฏิบัติงานมากขึ้น',
      agency,
    };
  }
  return {
    name: '',
    objective: '',
    target: '',
    y1: '-',
    y2: '-',
    y3: '-',
    y4: '-',
    y5: '',
    kpi: '',
    outcome: '',
    agency,
  };
}

export function createPlanItem(formKind: PlanFormKind = 'p02', agency = 'กองสวัสดิการสังคม'): PlanItem {
  return {
    id: `plan-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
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

export function createDefaultPlanDoc(): PlanDoc {
  return {
    formKind: 'p02',
    actionMode: 'add',
    planPeriod: '2566 - 2570',
    roundNo: '1/2570',
    years: ['2566', '2567', '2568', '2569', '2570'],
    nationalStrategy: '',
    nesdpMilestone: '',
    sdgGoal: '',
    provinceStrategy: '',
    localProvinceStrategy: '',
    municipalityStrategy: '',
    municipalityStrategyNew: '',
    strategySub: '',
    workPlan: '',
    assetCategory: '',
    assetStrategy: 'การพัฒนาและปรับปรุงเครื่องมือ เครื่องใช้ สิ่งอำนวยความสะดวกและอาคารสถานที่',
    assetWorkPlan: '',
    items: [createPlanItem('p02', 'กองสวัสดิการสังคม')],
    note: '',
  };
}

export function parseBudgetCell(raw: string): number {
  const thaiToArabic = (raw || '').replace(/[๐-๙]/g, c => String('๐๑๒๓๔๕๖๗๘๙'.indexOf(c)));
  const cleaned = thaiToArabic.replace(/[,\sบาท]/g, '').trim();
  if (!cleaned || cleaned === '-') return 0;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

export function formatBudgetCell(amount: number): string {
  if (!amount) return '-';
  const hasDecimal = Math.round(amount * 100) % 100 !== 0;
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: hasDecimal ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function planActionLabel(mode: PlanActionMode): string {
  if (mode === 'change') return 'เปลี่ยนแปลง';
  if (mode === 'edit') return 'แก้ไข';
  return 'เพิ่มเติม';
}

export function planChangeBannerPrefix(mode: PlanActionMode): string {
  return mode === 'edit' ? 'ขอแก้ไขเป็น' : 'ขอเปลี่ยนแปลงเป็น';
}
