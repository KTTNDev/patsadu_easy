import {z} from 'zod';
import {serializeCustomTableToken, type CustomTableCell} from '../custom-table';
import {documentSchema, type Draft} from '../document';
import {formatThaiDate, toThaiDigits} from '../procurement/formatting';
import {addWorkingDays} from '../procurement/circulars/schema';
import type {AssetCondition, AssetItem} from './types';
import {effectiveAssetLocation} from './asset-service';

export const AuditCommitteeMemberSchema = z.object({
  fullName: z.string().trim().min(1).max(200),
  position: z.string().trim().min(1).max(200),
});

export const AnnualAssetAuditConfigSchema = z.object({
  fiscalYearBE: z.number().int().min(2500).max(2700).default(2569),
  memoNo: z.string().trim().max(100).default(''),
  memoDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).default('2026-10-29'),
  orderNo: z.string().trim().max(80).default('1848/2569'),
  orderDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).default('2026-09-21'),
  deadlineDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).default('2026-11-02'),
  organizationName: z.string().trim().max(200).default('เทศบาลตำบลฉลอง'),
  divisionName: z.string().trim().max(200).default('กองสวัสดิการสังคม'),
  provinceAddress: z.string().trim().max(250).default('อำเภอเมืองภูเก็ต จังหวัดภูเก็ต'),
  chairperson: AuditCommitteeMemberSchema.default({
    fullName: 'นางอรวรรณ สุขเลี้ยง',
    position: 'หัวหน้าฝ่ายพัฒนาชุมชน',
  }),
  member1: AuditCommitteeMemberSchema.default({
    fullName: 'นางสาวยุวพา ไชยสวัสดิ์',
    position: 'นักพัฒนาชุมชนปฏิบัติการ',
  }),
  member2: AuditCommitteeMemberSchema.default({
    fullName: 'นายปฐมพงษ์ ไกรสันติ',
    position: 'นักพัฒนาชุมชนปฏิบัติการ',
  }),
});

export type AnnualAssetAuditConfig = z.infer<typeof AnnualAssetAuditConfigSchema>;

export interface AssetCategoryAuditBreakdown {
  category: string;
  goodCount: number;
  goodValue: number;
  damagedCount: number;
  damagedValue: number;
  missingCount: number;
  missingValue: number;
  totalCount: number;
  totalValue: number;
}

export interface AnnualAssetAuditSummary {
  allActive: AssetItem[];
  goodAssets: AssetItem[];
  repairableAssets: AssetItem[];
  unserviceableAssets: AssetItem[];
  damagedAssets: AssetItem[]; // repairable + unserviceable
  missingAssets: AssetItem[];
  totalCount: number;
  totalValue: number;
  goodCount: number;
  goodValue: number;
  damagedCount: number;
  damagedValue: number;
  missingCount: number;
  missingValue: number;
  byCategory: AssetCategoryAuditBreakdown[];
  byLocation: Array<{location: string; goodCount: number; damagedCount: number; totalCount: number; totalValue: number}>;
}

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const assetPrice = (a: AssetItem) => Number(a.acquisitionPrice || a.acquisitionCost || 0);
const fmtMoneyThai = (n: number) =>
  toThaiDigits(n.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2}));

export function assetConditionLabelTh(condition: AssetCondition): string {
  switch (condition) {
    case 'GOOD':
      return 'สภาพดี ใช้งานได้';
    case 'DAMAGED_REPAIRABLE':
      return 'ชำรุด (ซ่อมได้)';
    case 'UNSERVICEABLE_DISPOSE':
      return 'ชำรุด เสื่อมสภาพ (รอจำหน่าย)';
    case 'MISSING':
      return 'สูญหาย';
  }
}

export function defaultAuditDeadlineISO(fiscalYearBE: number): string {
  const startNextFy = `${fiscalYearBE - 543}-10-01`;
  try {
    return addWorkingDays(startNextFy, 22); // ~30 calendar / standard early Nov working day
  } catch {
    return `${fiscalYearBE - 543}-11-02`;
  }
}

export function summarizeAssetsForAnnualAudit(assets: readonly AssetItem[]): AnnualAssetAuditSummary {
  const allActive = assets.filter(a => !a.isArchived);
  const goodAssets: AssetItem[] = [];
  const repairableAssets: AssetItem[] = [];
  const unserviceableAssets: AssetItem[] = [];
  const missingAssets: AssetItem[] = [];

  const catMap = new Map<string, AssetCategoryAuditBreakdown>();
  const locMap = new Map<string, {location: string; goodCount: number; damagedCount: number; totalCount: number; totalValue: number}>();

  for (const a of allActive) {
    const val = assetPrice(a);
    const cat = (a.categoryCode || 'ครุภัณฑ์อื่น').trim() || 'ครุภัณฑ์อื่น';
    const loc = effectiveAssetLocation(a) || 'กองสวัสดิการสังคม';

    const catRow = catMap.get(cat) ?? {
      category: cat,
      goodCount: 0,
      goodValue: 0,
      damagedCount: 0,
      damagedValue: 0,
      missingCount: 0,
      missingValue: 0,
      totalCount: 0,
      totalValue: 0,
    };
    const locRow = locMap.get(loc) ?? {
      location: loc,
      goodCount: 0,
      damagedCount: 0,
      totalCount: 0,
      totalValue: 0,
    };

    if (a.condition === 'GOOD') {
      goodAssets.push(a);
      catRow.goodCount += 1;
      catRow.goodValue = round2(catRow.goodValue + val);
      locRow.goodCount += 1;
    } else if (a.condition === 'DAMAGED_REPAIRABLE') {
      repairableAssets.push(a);
      catRow.damagedCount += 1;
      catRow.damagedValue = round2(catRow.damagedValue + val);
      locRow.damagedCount += 1;
    } else if (a.condition === 'UNSERVICEABLE_DISPOSE') {
      unserviceableAssets.push(a);
      catRow.damagedCount += 1;
      catRow.damagedValue = round2(catRow.damagedValue + val);
      locRow.damagedCount += 1;
    } else {
      missingAssets.push(a);
      catRow.missingCount += 1;
      catRow.missingValue = round2(catRow.missingValue + val);
    }

    catRow.totalCount += 1;
    catRow.totalValue = round2(catRow.totalValue + val);
    catMap.set(cat, catRow);

    locRow.totalCount += 1;
    locRow.totalValue = round2(locRow.totalValue + val);
    locMap.set(loc, locRow);
  }

  const damagedAssets = [...unserviceableAssets, ...repairableAssets];
  const sumVal = (list: AssetItem[]) => round2(list.reduce((s, a) => s + assetPrice(a), 0));

  return {
    allActive,
    goodAssets,
    repairableAssets,
    unserviceableAssets,
    damagedAssets,
    missingAssets,
    totalCount: allActive.length,
    totalValue: sumVal(allActive),
    goodCount: goodAssets.length,
    goodValue: sumVal(goodAssets),
    damagedCount: damagedAssets.length,
    damagedValue: sumVal(damagedAssets),
    missingCount: missingAssets.length,
    missingValue: sumVal(missingAssets),
    byCategory: [...catMap.values()].sort((a, b) => b.totalCount - a.totalCount),
    byLocation: [...locMap.values()].sort((a, b) => b.totalCount - a.totalCount),
  };
}

function formatAssetThaiShortDate(iso?: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '-';
  const [y, m, d] = iso.split('-').map(Number);
  const months = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  return toThaiDigits(`${String(d).padStart(2, '0')} ${months[m - 1]} ${String((y + 543) % 100).padStart(2, '0')}`);
}

function extractNoteField(note: string, prefix: string): string {
  const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = note.match(new RegExp(`${escaped}\\s*([^|]+)`));
  return m ? m[1].trim() : '';
}

/**
 * Builds the official Core `Draft` matching the municipality's uploaded Annual Inventory Audit Memo
 * (บันทึกข้อความ การตรวจสอบพัสดุ ประจำปีงบประมาณ พ.ศ. ...) with 3-committee signatures.
 */
export function buildAnnualAssetAuditMemoDraft(
  assets: readonly AssetItem[],
  rawCfg: Partial<AnnualAssetAuditConfig>,
): Draft {
  const cfg = AnnualAssetAuditConfigSchema.parse(rawCfg);
  const summary = summarizeAssetsForAnnualAudit(assets);
  const fyTh = toThaiDigits(cfg.fiscalYearBE);

  const summaryRows: CustomTableCell[][] = [
    [
      {text: 'สถานะครุภัณฑ์', align: 'center', bold: true},
      {text: 'จำนวน (รายการ)', align: 'center', bold: true},
      {text: 'มูลค่ารวม (บาท)', align: 'center', bold: true},
    ],
    [
      {text: 'ครุภัณฑ์คงเหลือสภาพดี ใช้งานได้ (บัญชี ob ให้คลัง)', align: 'left'},
      {text: toThaiDigits(summary.goodCount), align: 'center'},
      {text: fmtMoneyThai(summary.goodValue), align: 'right'},
    ],
    [
      {text: 'ครุภัณฑ์ชำรุด / เสื่อมสภาพ รอจำหน่าย (บัญชีชำรุด)', align: 'left'},
      {text: toThaiDigits(summary.damagedCount), align: 'center'},
      {text: fmtMoneyThai(summary.damagedValue), align: 'right'},
    ],
    ...(summary.missingCount > 0
      ? [
          [
            {text: 'ครุภัณฑ์สูญหาย', align: 'left' as const},
            {text: toThaiDigits(summary.missingCount), align: 'center' as const},
            {text: fmtMoneyThai(summary.missingValue), align: 'right' as const},
          ],
        ]
      : []),
    [
      {text: 'รวมครุภัณฑ์ตามทะเบียนทั้งสิ้น', align: 'left', bold: true},
      {text: toThaiDigits(summary.totalCount), align: 'center', bold: true},
      {text: fmtMoneyThai(summary.totalValue), align: 'right', bold: true},
    ],
  ];

  const summaryTable = serializeCustomTableToken({
    widthPct: 100,
    align: 'center',
    fontPt: 15,
    compact: false,
    bordered: true,
    headerRow: true,
    colWidths: [58, 18, 24],
    rows: summaryRows,
  });

  const categoryRows: CustomTableCell[][] = [
    [
      {text: 'ประเภทครุภัณฑ์', align: 'center', bold: true},
      {text: 'สภาพดี', align: 'center', bold: true},
      {text: 'ชำรุด', align: 'center', bold: true},
      {text: 'รวม', align: 'center', bold: true},
      {text: 'มูลค่ารวม (บาท)', align: 'center', bold: true},
    ],
    ...summary.byCategory.map(row => [
      {text: toThaiDigits(row.category), align: 'left' as const},
      {text: toThaiDigits(row.goodCount), align: 'center' as const},
      {text: toThaiDigits(row.damagedCount), align: 'center' as const},
      {text: toThaiDigits(row.totalCount), align: 'center' as const},
      {text: fmtMoneyThai(row.totalValue), align: 'right' as const},
    ]),
  ];

  const categoryTable = serializeCustomTableToken({
    widthPct: 100,
    align: 'center',
    fontPt: 14,
    compact: true,
    bordered: true,
    headerRow: true,
    colWidths: [42, 11, 11, 12, 24],
    rows: categoryRows,
  });

  const background = toThaiDigits(
    `ตามคำสั่ง${cfg.organizationName} ที่ ${cfg.orderNo} เรื่อง แต่งตั้งคณะกรรมการตรวจสอบพัสดุประจำปีงบประมาณ พ.ศ. ${fyTh} ลงวันที่ ${formatThaiDate(cfg.orderDate)} เพื่อตรวจสอบการรับจ่ายพัสดุในงวด ๑ ปี ที่ผ่านมา และตรวจนับพัสดุประเภทที่คงเหลืออยู่เพียงวันสิ้นงวด โดยให้เริ่มดำเนินการตรวจสอบพัสดุในวันเปิดทำการวันแรกของปีงบประมาณเป็นต้นไป ว่าการรับจ่ายถูกต้องหรือไม่ พัสดุคงเหลือมีตัวอยู่ตรงตามบัญชีหรือทะเบียนหรือไม่ มีพัสดุใดชำรุด เสื่อมคุณภาพ หรือสูญไปเพราะเหตุใด หรือพัสดุใดไม่จำเป็นต้องใช้ในหน่วยงานของรัฐต่อไป แล้วให้เสนอรายงานผลการตรวจสอบดังกล่าวต่อผู้แต่งตั้งภายใน ๓๐ วันทำการ (ภายในวันที่ ${formatThaiDate(cfg.deadlineDate)}) นับแต่วันเริ่มดำเนินการตรวจสอบพัสดุนั้น`,
  );

  const facts = [
    toThaiDigits(`ในการนี้ คณะกรรมการตรวจสอบพัสดุ ประจำปีงบประมาณ พ.ศ. ${fyTh} ของ${cfg.divisionName} ได้ดำเนินการตรวจสอบพัสดุและตรวจนับครุภัณฑ์ประจำปีเรียบร้อยแล้ว สรุปยอดได้ดังนี้`),
    summaryTable,
    toThaiDigits('สรุปจำแนกตามประเภทครุภัณฑ์'),
    categoryTable,
  ].join('\n\n');

  const legalBasis = toThaiDigits(
    'ระเบียบกระทรวงการคลังว่าด้วยการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ. ๒๕๖๐ ข้อ ๒๑๓ ภายในเดือนสุดท้ายก่อนสิ้นปีงบประมาณของทุกปี ให้หัวหน้าหน่วยงานของรัฐแต่งตั้งผู้รับผิดชอบการตรวจสอบพัสดุซึ่งมิใช่เจ้าหน้าที่เพื่อตรวจสอบการรับจ่ายพัสดุในงวด ๑ ปี ที่ผ่านมา และตรวจนับพัสดุประเภทที่คงเหลืออยู่เพียงวันสิ้นงวดนั้น และให้เสนอรายงานผลการตรวจสอบต่อผู้แต่งตั้งภายใน ๓๐ วันทำการนับแต่วันเริ่มดำเนินการตรวจสอบพัสดุนั้น',
  );

  const consideration =
    'รายละเอียดรายการครุภัณฑ์คงเหลือใช้งานได้และบัญชีรายการครุภัณฑ์ชำรุด ปรากฏตามเอกสารที่แนบมาพร้อมนี้';

  return documentSchema.parse({
    type: 'internal',
    subject: toThaiDigits(`การตรวจสอบพัสดุ ประจำปีงบประมาณ พ.ศ. ${cfg.fiscalYearBE}`),
    number: cfg.memoNo ? toThaiDigits(cfg.memoNo) : '',
    date: cfg.memoDate,
    organization: cfg.organizationName,
    department: `${cfg.divisionName} ${cfg.organizationName}`,
    salutation: 'เรียน',
    recipient: `นายก${cfg.organizationName}`,
    attachments: toThaiDigits(
      `1. รายงานทะเบียนสังหาริมทรัพย์คงเหลือใช้งานได้ (จำนวน ${summary.goodCount} รายการ)\n2. บัญชีรายการครุภัณฑ์ชำรุด (จำนวน ${summary.damagedCount} รายการ)`,
    ),
    body: '',
    bodyMode: 'structured',
    sectionHeadings: true,
    background,
    facts,
    legalBasis,
    consideration,
    proposal: 'จึงเรียนมาเพื่อทราบ และดำเนินการในส่วนที่เกี่ยวข้องต่อไป',
    numeralStyle: 'thai',
    firstPageTop: '15',
    signer: cfg.chairperson.fullName,
    position: `ประธานกรรมการ\n${cfg.chairperson.position}`,
    proposers: [
      {name: cfg.member1.fullName, position: `กรรมการ\n${cfg.member1.position}`},
      {name: cfg.member2.fullName, position: `กรรมการ\n${cfg.member2.position}`},
    ],
  });
}

/**
 * Builds an official A4 Landscape Core `Draft` (`layout: 'asset-register-landscape'`) matching the municipality's PDF:
 * - `GOOD`: รายงานทะเบียนสังหาริมทรัพย์ (แบบ ob ให้คลัง — ตาราง 12 คอลัมน์ แนวนอน + ลายเซ็นคณะกรรมการ 3 ท่าน)
 * - `DAMAGED`: รายงานทะเบียนสังหาริมทรัพย์ชำรุด (แบบชีต ชำรุด — ตาราง 8 คอลัมน์ แนวนอน + ลายเซ็นคณะกรรมการ 3 ท่าน)
 */
export function buildAssetRegisterCoreDraft(
  assets: readonly AssetItem[],
  rawCfg: Partial<AnnualAssetAuditConfig>,
  mode: 'GOOD' | 'DAMAGED',
): Draft {
  const cfg = AnnualAssetAuditConfigSchema.parse(rawCfg);
  const summary = summarizeAssetsForAnnualAudit(assets);
  const list = mode === 'DAMAGED' ? summary.damagedAssets : summary.goodAssets;
  const totalVal = mode === 'DAMAGED' ? summary.damagedValue : summary.goodValue;

  const title = `รายงานทะเบียนสังหาริมทรัพย์ ประจำปีงบประมาณ พ.ศ.${cfg.fiscalYearBE}`;
  const subtitle =
    mode === 'DAMAGED'
      ? `${cfg.organizationName} ${cfg.provinceAddress}`
      : `${cfg.divisionName}  ${cfg.organizationName}  ${cfg.provinceAddress}`;

  const clean = (s: string) => s.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();

  let tableMarkdown: string;
  if (mode === 'DAMAGED') {
    const deptShort = cfg.divisionName.replace(/^กอง/, '');
    const header =
      '| ลำดับ | เลขรหัสครุภัณฑ์ | ยี่ห้อ ชนิด แบบ ขนาดและลักษณะ | จำนวน | วันเดือนปี ที่ได้มา | ราคา/หน่วย | สำนัก/กอง | หมายเหตุ |';
    const sep = '| --- | --- | --- | --- | --- | --- | --- | --- |';
    const rows = list.map((a, idx) => {
      const price = assetPrice(a);
      const priceText = price > 0 ? fmtMoneyThai(price) : '-';
      const remark = a.condition === 'DAMAGED_REPAIRABLE' ? 'ชำรุด (ซ่อมได้)' : 'ชำรุด';
      return `| ${toThaiDigits(idx + 1)} | ${toThaiDigits(clean(a.assetCode))} | ${toThaiDigits(clean(a.name))} | ๑ | ${formatAssetThaiShortDate(a.acquisitionDate || a.acquiredDate)} | ${priceText} | ${clean(deptShort)} | ${remark} |`;
    });
    rows.push(
      `| | | **รวมทั้งสิ้น ${toThaiDigits(list.length)} รายการ** | **${toThaiDigits(list.length)}** | | **${fmtMoneyThai(totalVal)}** | | |`,
    );
    tableMarkdown = [header, sep, ...rows].join('\n');
  } else {
    const header =
      '| ลำดับ | เลขที่รหัส | ยี่ห้อ ชนิด แบบ ขนาด<br>และลักษณะ | จำนวน | วัน เดือน ปี<br>ที่ได้ กรรมสิทธิ์ | ราคา / หน่วย | หมายเลข<br>ทะเบียน | วิธีการได้มา<br>ซึ่งกรรมสิทธิ์ | เลขที่เอกสาร | ใช้ประจำที่ | รายการ<br>เปลี่ยนแปลง | หมายเหตุ |';
    const sep = '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |';
    const rows = list.map((a, idx) => {
      const note = a.note || '';
      const price = assetPrice(a);
      const method = extractNoteField(note, 'วิธีการได้มา:') || '-';
      const regNo = extractNoteField(note, 'ทะเบียน:') || '-';
      const docNo = extractNoteField(note, 'เอกสาร:') || '-';
      const changeNote = extractNoteField(note, 'เปลี่ยนแปลง:') || '';
      const priceText =
        price > 0
          ? fmtMoneyThai(price)
          : /บริจาค|รับโอน/.test(method) || /บริจาค/.test(note)
            ? 'บริจาค'
            : '-';
      const locationText = effectiveAssetLocation(a) || cfg.divisionName;
      const officialRemark =
        extractNoteField(note, 'ทะเบียนคลัง 69:') ||
        extractNoteField(note, 'ทะเบียนคลังระบุ:') ||
        a.custodianName ||
        '';
      return `| ${toThaiDigits(idx + 1)} | ${toThaiDigits(clean(a.assetCode))} | ${toThaiDigits(clean(a.name))} | ๑ | ${formatAssetThaiShortDate(a.acquisitionDate || a.acquiredDate)} | ${priceText} | ${toThaiDigits(clean(regNo))} | ${toThaiDigits(clean(method))} | ${toThaiDigits(clean(docNo))} | ${toThaiDigits(clean(locationText))} | ${toThaiDigits(clean(changeNote))} | ${toThaiDigits(clean(officialRemark))} |`;
    });
    rows.push(
      `| | | **รวมทั้งสิ้น ${toThaiDigits(list.length)} รายการ** | **${toThaiDigits(list.length)}** | | **${fmtMoneyThai(totalVal)}** | | | | | | |`,
    );
    tableMarkdown = [header, sep, ...rows].join('\n');
  }

  return documentSchema.parse({
    type: 'other',
    layout: 'asset-register-landscape',
    subject: toThaiDigits(title),
    headerSubtitle: toThaiDigits(subtitle),
    date: cfg.memoDate,
    organization: cfg.organizationName,
    department: cfg.divisionName,
    body: toThaiDigits(tableMarkdown),
    bodyMode: 'free',
    numeralStyle: 'thai',
    firstPageTop: '15',
    otherShowSignatures: true,
    signer: cfg.chairperson.fullName,
    position: `ประธานกรรมการ\n${cfg.chairperson.position}`,
    proposers: [
      {name: cfg.member1.fullName, position: `กรรมการ\n${cfg.member1.position}`},
      {name: cfg.member2.fullName, position: `กรรมการ\n${cfg.member2.position}`},
    ],
  });
}
