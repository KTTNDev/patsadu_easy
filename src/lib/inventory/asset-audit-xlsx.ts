import JSZip from 'jszip';
import type {AssetItem} from './types';
import {effectiveAssetLocation} from './asset-service';
import {
  AnnualAssetAuditConfigSchema,
  assetConditionLabelTh,
  summarizeAssetsForAnnualAudit,
  type AnnualAssetAuditConfig,
} from './asset-audit-report';

type CellVal = string | number;
interface SheetData {
  name: string;
  rows: CellVal[][];
  colWidths?: number[];
}

function xmlEscape(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colLetter(idx: number): string {
  let n = idx + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function formatThaiShortDate(iso?: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const [y, m, d] = iso.split('-').map(Number);
  const months = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  return `${String(d).padStart(2, '0')} ${months[m - 1]} ${String((y + 543) % 100).padStart(2, '0')}`;
}

function extractFieldFromNote(note: string, prefix: string): string {
  const m = note.match(new RegExp(`${prefix}\\s*([^|]+)`));
  return m ? m[1].trim() : '';
}

function buildWorksheetXml(sheet: SheetData): string {
  const colsXml = sheet.colWidths?.length
    ? `<cols>${sheet.colWidths
        .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
        .join('')}</cols>`
    : '';

  const rowsXml = sheet.rows
    .map((row, rIdx) => {
      const rNum = rIdx + 1;
      const cellsXml = row
        .map((val, cIdx) => {
          const ref = `${colLetter(cIdx)}${rNum}`;
          if (typeof val === 'number' && Number.isFinite(val)) {
            return `<c r="${ref}"><v>${val}</v></c>`;
          }
          const str = String(val ?? '');
          if (!str) return '';
          return `<c r="${ref}" t="inlineStr"><is><t>${xmlEscape(str)}</t></is></c>`;
        })
        .filter(Boolean)
        .join('');
      return `<row r="${rNum}">${cellsXml}</row>`;
    })
    .join('');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  ${colsXml}
  <sheetData>${rowsXml}</sheetData>
</worksheet>`;
}

/**
 * Generates a valid multi-sheet `.xlsx` workbook matching the municipality's annual asset audit format:
 * 1. `สรุปยอดตรวจสอบประจำปี` (Summary by status & category)
 * 2. `ob ให้คลัง` (Good/usable assets register + 3-committee signatures)
 * 3. `ชำรุด` (Damaged/unserviceable assets register + 3-committee signatures)
 * 4. `ทะเบียนทั้งหมด` (All active assets with status column)
 */
export async function buildAnnualAssetAuditXlsx(
  assets: readonly AssetItem[],
  rawCfg: Partial<AnnualAssetAuditConfig>,
): Promise<Buffer> {
  const cfg = AnnualAssetAuditConfigSchema.parse(rawCfg);
  const summary = summarizeAssetsForAnnualAudit(assets);
  const priceOf = (a: AssetItem) => Number(a.acquisitionPrice || a.acquisitionCost || 0);

  const committeeFooter = (colCount: number): CellVal[][] => {
    const empty = () => Array(colCount).fill('');
    const r1 = empty();
    r1[1] = 'ลงชื่อ............................................................ประธานกรรมการ';
    const r2 = empty();
    r2[1] = `(${cfg.chairperson.fullName})`;
    const r3 = empty();
    r3[1] = cfg.chairperson.position;
    const r4 = empty();
    r4[1] = 'ลงชื่อ............................................................กรรมการ';
    r4[Math.min(5, colCount - 1)] = 'ลงชื่อ............................................................กรรมการ';
    const r5 = empty();
    r5[1] = `(${cfg.member1.fullName})`;
    r5[Math.min(5, colCount - 1)] = `(${cfg.member2.fullName})`;
    const r6 = empty();
    r6[1] = cfg.member1.position;
    r6[Math.min(5, colCount - 1)] = cfg.member2.position;
    return [[], r1, r2, r3, [], r4, r5, r6];
  };

  // Sheet 1: สรุปยอดตรวจสอบประจำปี
  const sheetSummary: SheetData = {
    name: 'สรุปยอดตรวจสอบประจำปี',
    colWidths: [8, 38, 16, 16, 18, 22],
    rows: [
      ['', `สรุปผลการตรวจสอบพัสดุ (ครุภัณฑ์) ประจำปีงบประมาณ พ.ศ. ${cfg.fiscalYearBE}`],
      ['', `${cfg.divisionName} ${cfg.organizationName} ${cfg.provinceAddress}`],
      ['', `อ้างอิงคำสั่งที่ ${cfg.orderNo} ลงวันที่ ${formatThaiShortDate(cfg.orderDate)}`],
      [],
      ['ลำดับ', 'สถานะครุภัณฑ์', 'จำนวน (รายการ)', 'สัดส่วน (%)', 'มูลค่ารวม (บาท)', 'เอกสารแนบ'],
      [1, 'สภาพดี ใช้งานได้', summary.goodCount, summary.totalCount ? Number(((summary.goodCount / summary.totalCount) * 100).toFixed(1)) : 0, summary.goodValue, 'ชีต ob ให้คลัง'],
      [2, 'ชำรุด เสื่อมสภาพ (รอจำหน่าย)', summary.unserviceableAssets.length, summary.totalCount ? Number(((summary.unserviceableAssets.length / summary.totalCount) * 100).toFixed(1)) : 0, Math.round(summary.unserviceableAssets.reduce((s, a) => s + priceOf(a), 0) * 100) / 100, 'ชีต ชำรุด'],
      [3, 'ชำรุด (ซ่อมแซมได้)', summary.repairableAssets.length, summary.totalCount ? Number(((summary.repairableAssets.length / summary.totalCount) * 100).toFixed(1)) : 0, Math.round(summary.repairableAssets.reduce((s, a) => s + priceOf(a), 0) * 100) / 100, 'ชีต ชำรุด'],
      [4, 'สูญหาย', summary.missingCount, summary.totalCount ? Number(((summary.missingCount / summary.totalCount) * 100).toFixed(1)) : 0, summary.missingValue, '-'],
      ['', 'รวมครุภัณฑ์ทั้งสิ้น', summary.totalCount, 100, summary.totalValue, ''],
      [],
      ['ลำดับ', 'จำแนกตามประเภทครุภัณฑ์', 'สภาพดี', 'ชำรุด', 'รวม (รายการ)', 'มูลค่ารวม (บาท)'],
      ...summary.byCategory.map((c, i) => [i + 1, c.category, c.goodCount, c.damagedCount, c.totalCount, c.totalValue]),
      ...committeeFooter(6),
    ],
  };

  // Sheet 2: ob ให้คลัง (exact 12-column structure matching uploaded FY2569 sheet)
  const sheetOb: SheetData = {
    name: 'ob ให้คลัง',
    colWidths: [8, 20, 34, 10, 14, 16, 14, 16, 14, 22, 16, 20],
    rows: [
      ['', `รายงานทะเบียนสังหาริมทรัพย์ ประจำปีงบประมาณ พ.ศ. ${cfg.fiscalYearBE}`],
      ['', `${cfg.divisionName} ${cfg.organizationName} ${cfg.provinceAddress}`],
      [],
      ['ลำดับ', 'เลขที่รหัส', 'ยี่ห้อ ชนิด แบบ ขนาด และลักษณะ', 'จำนวน', 'วัน เดือน ปี ที่ได้กรรมสิทธิ์', 'ราคา / หน่วย', 'หมายเลขทะเบียน', 'วิธีการได้มา', 'เลขที่เอกสาร', 'ใช้ประจำที่', 'รายการเปลี่ยนแปลง', 'หมายเหตุ'],
      ...summary.goodAssets.map((a, idx) => [
        idx + 1,
        a.assetCode,
        a.name,
        1,
        formatThaiShortDate(a.acquisitionDate || a.acquiredDate),
        priceOf(a),
        extractFieldFromNote(a.note || '', 'ทะเบียน:') || '-',
        extractFieldFromNote(a.note || '', 'วิธีการได้มา:') || '-',
        '-',
        effectiveAssetLocation(a) || cfg.divisionName,
        '',
        a.custodianName || '',
      ]),
      ['', 'รวมครุภัณฑ์สภาพดีทั้งสิ้น', `${summary.goodCount} รายการ`, summary.goodCount, '', summary.goodValue, '', '', '', '', '', ''],
      ...committeeFooter(12),
    ],
  };

  // Sheet 3: ชำรุด (exact 8-column structure matching uploaded ชำรุด sheet)
  const deptShort = cfg.divisionName.replace(/^กอง/, '');
  const sheetDamaged: SheetData = {
    name: 'ชำรุด',
    colWidths: [8, 20, 34, 10, 16, 16, 18, 24],
    rows: [
      [`รายงานทะเบียนสังหาริมทรัพย์ ประจำปีงบประมาณ พ.ศ. ${cfg.fiscalYearBE}`],
      [`${cfg.organizationName} ${cfg.provinceAddress}`],
      ['ลำดับ', 'เลขรหัสครุภัณฑ์', 'ยี่ห้อ ชนิด แบบ ขนาดและลักษณะ', 'จำนวน', 'วันเดือนปี ที่ได้มา', 'ราคา/หน่วย', 'สำนัก/กอง', 'หมายเหตุ'],
      ...summary.damagedAssets.map((a, idx) => [
        idx + 1,
        a.assetCode,
        a.name,
        1,
        formatThaiShortDate(a.acquisitionDate || a.acquiredDate),
        priceOf(a),
        deptShort,
        a.condition === 'DAMAGED_REPAIRABLE' ? 'ชำรุด (ซ่อมได้)' : 'ชำรุด',
      ]),
      ['', 'รวมครุภัณฑ์ชำรุดทั้งสิ้น', `${summary.damagedCount} รายการ`, summary.damagedCount, '', summary.damagedValue, '', ''],
      ...committeeFooter(8),
    ],
  };

  // Sheet 4: ทะเบียนทั้งหมด
  const sheetAll: SheetData = {
    name: 'ทะเบียนทั้งหมด',
    colWidths: [8, 20, 34, 22, 14, 16, 22, 18, 24],
    rows: [
      [`ทะเบียนครุภัณฑ์ทั้งหมด ประจำปีงบประมาณ พ.ศ. ${cfg.fiscalYearBE} (${cfg.divisionName})`],
      ['ลำดับ', 'เลขรหัสครุภัณฑ์', 'รายการ', 'ประเภทครุภัณฑ์', 'วันที่ได้มา', 'ราคาทุน (บาท)', 'จุดเก็บ/สถานที่', 'ผู้รับผิดชอบ', 'สภาพครุภัณฑ์'],
      ...summary.allActive.map((a, idx) => [
        idx + 1,
        a.assetCode,
        a.name,
        a.categoryCode || 'ครุภัณฑ์อื่น',
        formatThaiShortDate(a.acquisitionDate || a.acquiredDate),
        priceOf(a),
        effectiveAssetLocation(a) || cfg.divisionName,
        a.custodianName || '-',
        assetConditionLabelTh(a.condition),
      ]),
      ['', 'รวมทั้งสิ้น', `${summary.totalCount} รายการ`, '', '', summary.totalValue, '', '', ''],
    ],
  };

  const sheets = [sheetSummary, sheetOb, sheetDamaged, sheetAll];
  const zip = new JSZip();

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  ${sheets
    .map(
      (_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
    )
    .join('\n  ')}
</Types>`,
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`,
  );

  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    ${sheets
      .map((s, i) => `<sheet name="${xmlEscape(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
      .join('\n    ')}
  </sheets>
</workbook>`,
  );

  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${sheets
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
    )
    .join('\n  ')}
</Relationships>`,
  );

  sheets.forEach((s, i) => {
    zip.file(`xl/worksheets/sheet${i + 1}.xml`, buildWorksheetXml(s));
  });

  return zip.generateAsync({type: 'nodebuffer', compression: 'DEFLATE'});
}
