import {serializeCustomTableToken, type CustomTableCell} from '../custom-table';
import {documentSchema, type Draft} from '../document';
import {formatThaiDate, toThaiDigits} from '../procurement/formatting';
import {
  getQuarterMeta,
  sumWorkUnit,
  type SpendingPlanInput,
  type SpendingPlanWorkUnit,
  type StoredSpendingPlan,
} from './schema';

export interface MappedSpendingPlanDraft {
  docKey: string;
  kind: 'memo' | 'unit';
  title: string;
  draft: Draft;
}

function fmtAmountArabic(n: number): string {
  const val = Number(n) || 0;
  if (val === 0) return '0';
  const hasDecimals = Math.abs(val - Math.round(val)) > 0.001;
  return val.toLocaleString('en-US', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: hasDecimals ? 2 : 0,
  });
}

/**
 * Builds the official cover memo (`บันทึกข้อความ ขอส่งรายงานแผนการใช้จ่ายเงินรวม ไตรมาสที่ ...`)
 * matching the municipality's exact uploaded template 1:1.
 */
export function buildSpendingPlanMemoDraft(plan: SpendingPlanInput): Draft {
  const qm = getQuarterMeta(plan.quarter, plan.fiscalYearBE);
  const org = plan.organization.trim() || 'เทศบาลตำบลฉลอง';
  const div = plan.divisionName.trim() || 'กองสวัสดิการสังคม';
  const sec = plan.sectionName.trim();
  const deptLine = [sec, div, org].filter(Boolean).join('  ');

  const subject = `ขอส่งรายงานแผนการใช้จ่ายเงินรวม ไตรมาสที่ ${plan.quarter} ประจำปีงบประมาณ พ.ศ. ${plan.fiscalYearBE}`;
  const dueClause = plan.dueDate ? ` ภายในวันที่ ${formatThaiDate(plan.dueDate)}` : '';

  const background = `ตามที่งานการเงิน และบัญชี กองคลัง แจ้งรายการส่งแผนการใช้จ่ายเงินรวม ไตรมาสที่ ${plan.quarter} (${qm.shortRangeLabel})${dueClause} นั้น`;
  const facts = `ในการนี้${div} ได้ดำเนินการจัดทำรายงานแผนการใช้จ่ายเงินรวม ไตรมาสที่ ${plan.quarter} ประจำปีงบประมาณ พ.ศ. ${plan.fiscalYearBE} เรียบร้อยแล้ว รายละเอียดตามเอกสารที่แนบมาพร้อมนี้`;
  const proposal = 'จึงเรียนมาเพื่อทราบและดำเนินการในส่วนที่เกี่ยวข้องต่อไป';

  const attachments = plan.workUnits
    .map((u, i) => `${i + 1}. แผนการใช้จ่ายเงินรวม ${u.workName} จำนวน 1 ชุด`)
    .join('\n');

  return documentSchema.parse({
    type: 'internal',
    subject: toThaiDigits(subject),
    number: plan.memoNo.trim() ? toThaiDigits(plan.memoNo.trim()) : '',
    date: plan.memoDate || '',
    organization: org,
    department: deptLine,
    phone: plan.phone.trim(),
    salutation: 'เรียน',
    recipient: plan.recipient.trim() || 'ผู้อำนวยการกองคลัง',
    attachments: toThaiDigits(attachments),
    body: '',
    bodyMode: 'structured',
    sectionHeadings: false,
    background: toThaiDigits(background),
    facts: toThaiDigits(facts),
    legalBasis: '',
    consideration: '',
    proposal,
    numeralStyle: 'thai',
    firstPageTop: '15',
    signer: plan.directorName.trim(),
    position: plan.directorPosition.trim(),
    spendingPlanSource: {planId: plan.id, docKey: 'memo'},
  });
}

/**
 * Builds one official A4 Portrait Core `Draft` (`layout: 'spending-plan-quarterly'`)
 * matching the exact uploaded 11-row quarterly spending plan table, dotted notes, and 2-column signatures.
 */
export function buildSpendingPlanUnitDraft(
  plan: SpendingPlanInput,
  unit: SpendingPlanWorkUnit,
): Draft {
  const qm = getQuarterMeta(plan.quarter, plan.fiscalYearBE);
  const org = plan.organization.trim() || 'เทศบาลตำบลฉลอง';
  const totals = sumWorkUnit(unit);

  const headerLines = [
    org,
    'แผนการใช้จ่ายเงินรวม',
    `งบประมาณรายจ่าย ประจำปีงบประมาณ ${plan.fiscalYearBE}`,
    `ไตรมาสที่ ${plan.quarter} ${qm.rangeLabel}`,
    unit.workName.trim(),
  ].join('\n');

  const headRow1: CustomTableCell[] = [
    {text: 'ลำดับที่', align: 'center', bold: true, rowSpan: 2},
    {text: 'รายการ', align: 'center', bold: true, rowSpan: 2},
    {text: 'ประมาณการค่าใช้จ่าย', align: 'center', bold: true, colSpan: 4},
    {text: '', hidden: true},
    {text: '', hidden: true},
    {text: '', hidden: true},
  ];
  const headRow2: CustomTableCell[] = [
    {text: '', hidden: true},
    {text: '', hidden: true},
    {text: 'รวม', align: 'center', bold: true},
    {text: `เดือน ${qm.months[0]}`, align: 'center', bold: true},
    {text: `เดือน ${qm.months[1]}`, align: 'center', bold: true},
    {text: `เดือน ${qm.months[2]}`, align: 'center', bold: true},
  ];

  const dataRows: CustomTableCell[][] = unit.rows.map(row => {
    const rowSum = Math.round(((Number(row.m1) || 0) + (Number(row.m2) || 0) + (Number(row.m3) || 0) + Number.EPSILON) * 100) / 100;
    return [
      {text: String(row.order), align: 'center'},
      {text: row.label, align: 'left'},
      {text: fmtAmountArabic(rowSum), align: 'right'},
      {text: fmtAmountArabic(row.m1), align: 'right'},
      {text: fmtAmountArabic(row.m2), align: 'right'},
      {text: fmtAmountArabic(row.m3), align: 'right'},
    ];
  });

  const totalRow: CustomTableCell[] = [
    {text: 'รวม', align: 'center', bold: true, colSpan: 2},
    {text: '', hidden: true},
    {text: fmtAmountArabic(totals.total), align: 'right', bold: true},
    {text: fmtAmountArabic(totals.m1), align: 'right', bold: true},
    {text: fmtAmountArabic(totals.m2), align: 'right', bold: true},
    {text: fmtAmountArabic(totals.m3), align: 'right', bold: true},
  ];

  const tableToken = serializeCustomTableToken({
    widthPct: 100,
    align: 'center',
    fontPt: 15,
    compact: false,
    bordered: true,
    headerRow: true,
    colWidths: [8, 30, 16, 15, 16, 15],
    rows: [headRow1, headRow2, ...dataRows, totalRow],
  });

  const dottedLine = '........................................................................................................................................................';
  const noteBlock = unit.note.trim()
    ? `หมายเหตุ\n${unit.note.trim()}`
    : `หมายเหตุ\n${dottedLine}\n${dottedLine}`;

  const body = [tableToken, noteBlock].join('\n\n');
  const subject = `แผนการใช้จ่ายเงินรวม ไตรมาสที่ ${plan.quarter}/${plan.fiscalYearBE} — ${unit.workName.trim()}`;

  return documentSchema.parse({
    type: 'other',
    layout: 'spending-plan-quarterly',
    subject,
    headerSubtitle: headerLines,
    date: plan.memoDate || '',
    organization: org,
    department: plan.divisionName.trim(),
    body,
    bodyMode: 'free',
    numeralStyle: 'arabic',
    firstPageTop: '15',
    otherShowSignatures: true,
    signer: plan.reporterName.trim(),
    position: `ผู้รายงาน\n${plan.reporterPosition.trim()}`,
    proposers: [
      {
        name: plan.directorName.trim(),
        position: `หัวหน้าหน่วยงาน\n${plan.directorPosition.trim()}`,
      },
    ],
    spendingPlanSource: {planId: plan.id, docKey: `unit:${unit.id}`},
  });
}

export function mapSpendingPlanToCoreDrafts(stored: StoredSpendingPlan): MappedSpendingPlanDraft[] {
  const p = stored.planInput;
  const memo = buildSpendingPlanMemoDraft(p);
  const units: MappedSpendingPlanDraft[] = p.workUnits.map((unit, idx) => ({
    docKey: `unit:${unit.id}`,
    kind: 'unit',
    title: `${idx + 1}. ${unit.workName}`,
    draft: buildSpendingPlanUnitDraft(p, unit),
  }));
  return [
    {
      docKey: 'memo',
      kind: 'memo',
      title: `บันทึกข้อความขอส่งรายงานแผนการใช้จ่ายเงินรวม ไตรมาสที่ ${p.quarter}/${p.fiscalYearBE}`,
      draft: memo,
    },
    ...units,
  ];
}
