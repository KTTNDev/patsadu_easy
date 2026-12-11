import {serializeCustomTableToken, type CustomTableCell} from '../custom-table';
import {documentSchema, type Draft} from '../document';
import {planActionLabel} from '../plan-defaults';
import {toThaiDigits} from '../procurement/formatting';
import type {PlanPackInput, StoredPlanPack} from './schema';

export type PlanPackDocRole = 'memo' | 'form';

export interface MappedPlanPackDrafts {
  memo: Draft;
  form: Draft;
}

const cleanCellText = (s: string) => s.replace(/\r\n/g, '\n').trim();

/**
 * Generates the official Approval Memo (`บันทึกข้อความขออนุมัติจัดทำร่างแผนพัฒนาท้องถิ่น`)
 * matching the municipality's exact `.doc` templates for all 3 legal modes:
 * - `add` (เพิ่มเติม — ระเบียบ มท. ข้อ 22)
 * - `change` (เปลี่ยนแปลง — ระเบียบ มท. ข้อ 22/1)
 * - `edit` (แก้ไข — ระเบียบ มท. ข้อ 21)
 */
export function buildPlanPackMemoDraft(pack: PlanPackInput): Draft {
  const isP03 = pack.formKind === 'p03';
  const mode = pack.actionMode;
  const actionLabel = planActionLabel(mode);
  const org = pack.organization.trim() || 'เทศบาลตำบลฉลอง';
  const dept = pack.department.trim() || 'กองสวัสดิการสังคม';
  const period = pack.planPeriod.trim() || '2566 - 2570';
  const round = pack.roundNo.trim();
  const latest = pack.latestExistingEdition.trim();
  const formRef = isP03 ? 'แบบ ผ.03' : 'แบบ ผ.02';
  const count = pack.items.length;

  const subject = `ขออนุมัติจัดทำร่างแผนพัฒนาท้องถิ่น (พ.ศ. ${period}) ${actionLabel}${round ? ` ครั้งที่ ${round}` : ''}`;

  // 1. เรื่องเดิม
  const background =
    mode === 'add'
      ? `ตามที่${org} ได้ประกาศใช้แผนพัฒนาท้องถิ่น (พ.ศ. ${period})${latest ? ` และฉบับเพิ่มเติมถึง ${latest}` : ''} เพื่อใช้เป็นแนวทางในการพัฒนาท้องถิ่นและเป็นกรอบในการจัดทำงบประมาณรายจ่ายประจำปี งบประมาณรายจ่ายเพิ่มเติม และงบประมาณจากเงินสะสม นั้น`
      : `ตามที่${org} ได้ประกาศใช้แผนพัฒนาท้องถิ่น (พ.ศ. ${period}) และแผนพัฒนาท้องถิ่น (พ.ศ. ${period}) ฉบับเพิ่มเติม เพื่อใช้เป็นแนวทางในการพัฒนาท้องถิ่น และเป็นกรอบในการจัดทำงบประมาณรายจ่ายประจำปี งบประมาณรายจ่ายเพิ่มเติม และงบประมาณจากเงินสะสม นั้น`;

  // 2. ข้อเท็จจริง + ตาราง 4 คอลัมน์ที่ข้อมูลตรงกับแบบ ผ.02/ผ.03 100%
  const itemKindText = isP03
    ? `ครุภัณฑ์บริการสาธารณะ จำนวน ${count} รายการ`
    : `โครงการบริการสาธารณะ จำนวน ${count} โครงการ`;

  const editionSuffix =
    mode === 'add'
      ? ''
      : latest
        ? ` / ${latest}`
        : mode === 'change'
          ? ' / ฉบับเพิ่มเติม'
          : ' / ฉบับแก้ไข';

  const factsIntro = `${dept} ขอ${actionLabel}แผนพัฒนาท้องถิ่น (พ.ศ. ${period})${editionSuffix} ซึ่งเป็น${itemKindText} ดังรายละเอียดต่อไปนี้`;

  const col2Header = isP03 ? 'ครุภัณฑ์บริการสาธารณะ' : 'โครงการบริการสาธารณะ';
  const col4Header = mode === 'add' ? 'แหล่งเงิน' : 'หมายเหตุ';
  const headerRow: CustomTableCell[] = [
    {text: 'ลำดับที่', align: 'center', bold: true},
    {text: col2Header, align: 'center', bold: true},
    {text: 'เหตุผล / ความจำเป็น', align: 'center', bold: true},
    {text: col4Header, align: 'center', bold: true},
  ];
  const dataRows: CustomTableCell[][] = pack.items.map((item, idx) => {
    const title = cleanCellText(item.current.name || item.oldData.name || '-');
    const reason = cleanCellText(item.reason || '-');
    const col4 = cleanCellText(item.fundingOrNote || (mode === 'add' ? 'งบประมาณรายจ่ายประจำปี' : '-'));
    return [
      {text: toThaiDigits(String(idx + 1)), align: 'center'},
      {text: toThaiDigits(title), align: 'left'},
      {text: toThaiDigits(reason), align: 'left'},
      {text: toThaiDigits(col4), align: 'center'},
    ];
  });

  const factsTable = serializeCustomTableToken({
    widthPct: 100,
    align: 'center',
    fontPt: 15,
    compact: false,
    bordered: true,
    headerRow: true,
    colWidths: [10, 27, 45, 18],
    rows: [headerRow, ...dataRows],
  });

  // 3. ข้อระเบียบ/กฎหมาย (ตรงตามระเบียบ มท. พ.ศ. 2548 แก้ไขเพิ่มเติมถึงฉบับที่ 3 พ.ศ. 2561)
  let legalBasis: string;
  if (mode === 'add') {
    legalBasis = [
      'ระเบียบกระทรวงมหาดไทยว่าด้วยการจัดทำแผนพัฒนาขององค์กรปกครองส่วนท้องถิ่น พ.ศ. 2548 แก้ไขเพิ่มเติม (ฉบับที่ 3) พ.ศ. 2561 ข้อ 22 เพื่อประโยชน์ของประชาชน การเพิ่มเติมแผนพัฒนาท้องถิ่น ให้องค์กรปกครองส่วนท้องถิ่นดำเนินการตามขั้นตอน ดังนี้',
      '(1) คณะกรรมการสนับสนุนการจัดทำแผนพัฒนาท้องถิ่น จัดทำร่างแผนพัฒนาท้องถิ่นที่เพิ่มเติมพร้อมเหตุผลและความจำเป็นเสนอคณะกรรมการพัฒนาท้องถิ่น',
      '(2) คณะกรรมการพัฒนาท้องถิ่นและประชาคมท้องถิ่นพิจารณาร่างแผนพัฒนาท้องถิ่นที่เพิ่มเติม สำหรับองค์การบริหารส่วนตำบลให้ส่งร่างแผนพัฒนาท้องถิ่นที่เพิ่มเติมให้สภาองค์การบริหารส่วนตำบลพิจารณาตามมาตรา 46 แห่งพระราชบัญญัติสภาตำบลและองค์การบริหารส่วนตำบล พ.ศ. 2537 ด้วย',
      'เมื่อผู้บริหารท้องถิ่นได้เห็นชอบแผนพัฒนาท้องถิ่นที่เพิ่มเติมแล้ว ให้ปิดประกาศให้ประชาชนทราบโดยเปิดเผยไม่น้อยกว่าสามสิบวันนับแต่วันที่ผู้บริหารท้องถิ่นเห็นชอบ พร้อมทั้งแจ้งสภาท้องถิ่น อำเภอ และจังหวัดทราบด้วย',
    ].join('\n');
  } else if (mode === 'change') {
    legalBasis = [
      'ระเบียบกระทรวงมหาดไทยว่าด้วยการจัดทำแผนพัฒนาขององค์กรปกครองส่วนท้องถิ่น พ.ศ. 2548 แก้ไขเพิ่มเติม (ฉบับที่ 2) พ.ศ. 2559 (ฉบับที่ 3) พ.ศ. 2561 ข้อ 22/1 เพื่อประโยชน์ของประชาชน การเปลี่ยนแปลงแผนพัฒนาท้องถิ่น ให้เป็นอำนาจของคณะกรรมการพัฒนาท้องถิ่น',
      'เมื่อแผนพัฒนาท้องถิ่นได้รับความเห็นชอบแล้ว ให้ส่งแผนพัฒนาท้องถิ่นดังกล่าวให้ผู้บริหารท้องถิ่นประกาศใช้ พร้อมทั้งปิดประกาศให้ประชาชนทราบโดยเปิดเผยไม่น้อยกว่าสามสิบวัน นับแต่วันที่ผู้บริหารท้องถิ่นประกาศใช้',
    ].join('\n');
  } else {
    legalBasis = [
      'ระเบียบกระทรวงมหาดไทยว่าด้วยการจัดทำแผนพัฒนาขององค์กรปกครองส่วนท้องถิ่น พ.ศ. 2548 แก้ไขเพิ่มเติมถึง (ฉบับที่ 3) พ.ศ. 2561 ข้อ 21 การแก้ไขแผนพัฒนาท้องถิ่นเป็นอำนาจของผู้บริหารท้องถิ่น',
      'เมื่อผู้บริหารท้องถิ่นได้เห็นชอบแผนพัฒนาท้องถิ่นที่แก้ไขแล้ว ให้ปิดประกาศให้ประชาชนทราบโดยเปิดเผยไม่น้อยกว่าสามสิบวัน นับแต่วันที่ผู้บริหารท้องถิ่นเห็นชอบ พร้อมทั้งแจ้งสภาท้องถิ่น อำเภอ และจังหวัดทราบด้วย',
    ].join('\n');
  }

  // 4. ข้อพิจารณา / ข้อเสนอแนะ
  const considerationHeading = mode === 'add' ? 'ข้อพิจารณา' : 'ข้อเสนอแนะ';
  const roundClause = round ? ` ครั้งที่ ${round}` : '';
  const considerationText =
    mode === 'add'
      ? `เพื่อให้การดำเนินงานถูกต้องตามระเบียบฯ และเกิดประโยชน์สูงสุดกับประชาชนในพื้นที่ เห็นควรพิจารณาให้ดำเนินการเพิ่มเติมแผนพัฒนาท้องถิ่น (พ.ศ. ${period}) เพื่อจัดทำร่างแผนพัฒนาท้องถิ่น (พ.ศ. ${period}) ฉบับเพิ่มเติม${roundClause} รายละเอียดตาม${formRef} ที่แนบมาพร้อมนี้`
      : mode === 'change'
        ? `เพื่อให้การดำเนินงานถูกต้องตามระเบียบฯ และเกิดประโยชน์สูงสุดกับประชาชนในพื้นที่ จึงเห็นควรพิจารณาให้เปลี่ยนแปลงแผนพัฒนาท้องถิ่น (พ.ศ. ${period}) เพื่อจัดทำร่างแผนพัฒนาท้องถิ่น (พ.ศ. ${period}) ฉบับเปลี่ยนแปลง${roundClause} รายละเอียดตาม${formRef} และเอกสารประกอบที่แนบมาพร้อมนี้`
        : `เพื่อให้การดำเนินงานถูกต้องตามระเบียบฯ และเกิดประโยชน์สูงสุดกับประชาชนในพื้นที่ จึงเห็นควรพิจารณาให้แก้ไขแผนพัฒนาท้องถิ่น (พ.ศ. ${period}) เพื่อจัดทำร่างแผนพัฒนาท้องถิ่น (พ.ศ. ${period}) ฉบับแก้ไข${roundClause} รายละเอียดตาม${formRef} และเอกสารประกอบที่แนบมาพร้อมนี้`;

  // Keep [[TABLE:...]] JSON numbers in ASCII so parseCustomTableToken parses cleanly,
  // while converting all prose sections and table cell texts to Thai digits.
  const body = [
    toThaiDigits('## เรื่องเดิม'),
    toThaiDigits(background),
    toThaiDigits('## ข้อเท็จจริง'),
    toThaiDigits(factsIntro),
    factsTable,
    toThaiDigits('## ข้อระเบียบ/กฎหมาย'),
    toThaiDigits(legalBasis),
    toThaiDigits(`## ${considerationHeading}`),
    toThaiDigits(considerationText),
    toThaiDigits('จึงเรียนมาเพื่อโปรดพิจารณา'),
  ].join('\n\n');

  return documentSchema.parse({
    type: 'internal',
    subject: toThaiDigits(subject),
    number: pack.memoNo.trim() ? toThaiDigits(pack.memoNo.trim()) : '',
    date: pack.memoDate || '',
    organization: org,
    department: `${dept} ${org}`,
    phone: pack.phone.trim(),
    salutation: 'เรียน',
    recipient: pack.recipient.trim() || `นายก${org}`,
    attachments: toThaiDigits(`${formRef} (${isP03 ? 'บัญชีครุภัณฑ์' : 'รายละเอียดโครงการพัฒนา'}) จำนวน 1 ชุด`),
    body,
    bodyMode: 'free',
    numeralStyle: 'thai',
    firstPageTop: '15',
    signer: pack.signer.trim(),
    position: pack.signerPosition.trim(),
    planPackSource: {packId: pack.id, docRole: 'memo'},
  });
}

/**
 * Generates the companion A4 Landscape Core `Draft` (`type: 'plan'` — แบบ ผ.02 or แบบ ผ.03)
 * with 100% synchronized strategy headers, items, budgets, and round references.
 */
export function buildPlanPackFormDraft(pack: PlanPackInput): Draft {
  const isP03 = pack.formKind === 'p03';
  const actionLabel = planActionLabel(pack.actionMode);
  const badge = isP03 ? 'แบบ ผ.03' : 'แบบ ผ.02';
  const round = pack.roundNo.trim();
  const subject = `${badge} ${actionLabel}${round ? ` ครั้งที่ ${round}` : ''} — ${pack.title.trim()}`;

  return documentSchema.parse({
    type: 'plan',
    subject: toThaiDigits(subject),
    date: pack.memoDate || '',
    organization: pack.organization.trim() || 'เทศบาลตำบลฉลอง',
    department: pack.department.trim() || 'กองสวัสดิการสังคม',
    numeralStyle: 'thai',
    firstPageTop: '15',
    planDoc: {
      formKind: pack.formKind,
      actionMode: pack.actionMode,
      planPeriod: pack.planPeriod,
      roundNo: pack.roundNo,
      years: pack.years,
      nationalStrategy: pack.nationalStrategy,
      nesdpMilestone: pack.nesdpMilestone,
      sdgGoal: pack.sdgGoal,
      provinceStrategy: pack.provinceStrategy,
      localProvinceStrategy: pack.localProvinceStrategy,
      municipalityStrategy: pack.municipalityStrategy,
      municipalityStrategyNew: pack.municipalityStrategyNew,
      strategySub: pack.strategySub,
      workPlan: pack.workPlan,
      assetCategory: pack.assetCategory,
      assetStrategy: pack.assetStrategy,
      assetWorkPlan: pack.assetWorkPlan,
      items: pack.items.map(it => ({
        id: it.id,
        oldRefPage: it.oldRefPage,
        oldRefOrder: it.oldRefOrder,
        oldRefEdition: it.oldRefEdition,
        oldData: it.oldData,
        newRefPage: it.newRefPage,
        newRefOrder: it.newRefOrder,
        newRefEdition: it.newRefEdition,
        current: it.current,
      })),
      note: pack.note,
    },
    planPackSource: {packId: pack.id, docRole: 'form'},
  });
}

export function mapPlanPackToCoreDrafts(stored: StoredPlanPack): MappedPlanPackDrafts {
  return {
    memo: buildPlanPackMemoDraft(stored.packInput),
    form: buildPlanPackFormDraft(stored.packInput),
  };
}
