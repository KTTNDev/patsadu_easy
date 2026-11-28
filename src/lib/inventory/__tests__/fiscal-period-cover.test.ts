import {afterAll, describe, expect, it} from 'vitest';
import JSZip from 'jszip';
import {DOMParser} from '@xmldom/xmldom';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
import {closeProcurementBrowser} from '../../procurement/exporters/pdf/browser-pool';
import {
  createEmptyInventoryState,
  createRequisitionDraft,
  recordStockIntake,
  transitionRequisitionStatus,
} from '../fifo-engine';
import {resolveThaiFiscalPeriod} from '../fiscal-period';
import {buildFiscalYearSummary} from '../reports';
import {MaterialItemSchema} from '../schema';
import {buildInv02StockCardForm, buildInv04CutOffSummaryForm} from '../templates/build-forms';
import {renderInventoryDocx} from '../templates/docx/render-inv-docx';
import {renderInventoryHtml} from '../templates/html/render-inv-html';
import {renderInventoryPdf} from '../templates/html/render-inv-pdf';

async function extractPdfPageTexts(pdfBytes: Buffer): Promise<string[]> {
  const doc = await getDocument({data: new Uint8Array(pdfBytes), useSystemFonts: true}).promise;
  const pages: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    pages.push(
      content.items
        .map(item => ('str' in item ? item.str : ''))
        .join('')
        .replace(/\u0e4d([\u0e48-\u0e4b]?)\u0e32/g, '$1\u0e33'),
    );
  }
  await doc.cleanup();
  return pages;
}

async function extractDocxXml(docxBytes: Buffer) {
  const zip = await JSZip.loadAsync(docxBytes);
  const xml = await zip.file('word/document.xml')!.async('string');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const text = Array.from(doc.getElementsByTagName('w:t'))
    .map(n => n.textContent ?? '')
    .join('');
  return {xml, text};
}

function buildMultiQuarterScenario() {
  const a4 = MaterialItemSchema.parse({
    id: 'mat-a4-p14',
    ledgerSeqNo: 1,
    code: '01-001',
    name: 'กระดาษถ่ายเอกสาร เอสี่',
    categoryCode: '01',
    categoryType: 'วัสดุสำนักงาน',
    specification: 'แปดสิบ แกรม',
    unit: 'รีม',
    storageLocation: 'กองสวัสดิการสังคม',
    maxStockQty: 50,
    minStockQty: 5,
  });

  let state = {...createEmptyInventoryState(), materials: [a4]};

  // Q1 (Oct 2025): Opening 10 @ 100 = 1,000 + Issue 2 @ 100 = 200 -> Q1 closing = 8 / 800
  state = recordStockIntake(state, {
    lotId: 'LOT-Q1',
    materialId: a4.id,
    fiscalYearBE: 2569,
    receivedDate: '2025-10-01',
    createdOrder: 1,
    sourceType: 'OPENING_BALANCE',
    referenceDocNo: 'ปี 2568',
    unitPrice: 100,
    initialQty: 10,
  }).state;

  const r1 = createRequisitionDraft(state, {
    id: 'req-q1',
    requisitionRunningNo: '01',
    fiscalYearBE: 2569,
    requestDate: '2025-11-15',
    requesterName: 'นางสาวณกัญญา ดีเบา',
    requesterPosition: 'ผู้ช่วยนักพัฒนาชุมชน',
    lines: [{materialId: a4.id, requestedQty: 2}],
  });
  state = transitionRequisitionStatus(r1.state, 'req-q1', 'SUBMIT_FOR_SIGNATURE').state;
  state = transitionRequisitionStatus(state, 'req-q1', 'COMMIT_AFTER_SIGNATURE', {
    committedDate: '2025-11-15',
  }).state;

  // Q2 (Jan–Mar 2026): Intake 5 @ 120 = 600 + Issue 3 @ 100 = 300 -> Q2 closing = 10 / 1,100
  state = recordStockIntake(state, {
    lotId: 'LOT-Q2',
    materialId: a4.id,
    fiscalYearBE: 2569,
    receivedDate: '2026-01-20',
    createdOrder: 2,
    sourceType: 'PROCUREMENT_PO',
    sourceLabel: 'รับจาก (ร้านดินสอสี)',
    referenceDocNo: 'สว 05/2569',
    unitPrice: 120,
    initialQty: 5,
  }).state;

  const r2 = createRequisitionDraft(state, {
    id: 'req-q2',
    requisitionRunningNo: '02',
    fiscalYearBE: 2569,
    requestDate: '2026-02-10',
    requesterName: 'นางสาวณกัญญา ดีเบา',
    requesterPosition: 'ผู้ช่วยนักพัฒนาชุมชน',
    lines: [{materialId: a4.id, requestedQty: 3}],
  });
  state = transitionRequisitionStatus(r2.state, 'req-q2', 'SUBMIT_FOR_SIGNATURE').state;
  state = transitionRequisitionStatus(state, 'req-q2', 'COMMIT_AFTER_SIGNATURE', {
    committedDate: '2026-02-10',
  }).state;

  return {state, a4};
}

afterAll(async () => {
  await closeProcurementBrowser();
});

describe('Phase 14 Thai Fiscal Period Resolver & Formal Report Cover Page', () => {
  it('resolves Q1–Q4, H1, H2, FULL_YEAR, and CUSTOM for Fiscal Year 2569 accurately', () => {
    const q1 = resolveThaiFiscalPeriod({mode: 'Q1', fiscalYearBE: 2569});
    expect(q1.fiscalYearHeadline).toBe('ประจำปีงบประมาณ พ.ศ. ๒๕๖๙');
    expect(q1.periodHeadline).toBe('ไตรมาสที่ ๑ (เดือนตุลาคม ๒๕๖๘ – เดือนธันวาคม ๒๕๖๘)');
    expect(q1.exactDateRangeLine).toBe('ตั้งแต่วันที่ ๑ ตุลาคม ๒๕๖๘ ถึงวันที่ ๓๑ ธันวาคม ๒๕๖๘');
    expect(q1.startDateISO).toBe('2025-10-01');
    expect(q1.endDateISO).toBe('2025-12-31');

    const q2 = resolveThaiFiscalPeriod({mode: 'Q2', fiscalYearBE: 2569});
    expect(q2.periodHeadline).toBe('ไตรมาสที่ ๒ (เดือนมกราคม ๒๕๖๙ – เดือนมีนาคม ๒๕๖๙)');
    expect(q2.startDateISO).toBe('2026-01-01');
    expect(q2.endDateISO).toBe('2026-03-31');

    const q3 = resolveThaiFiscalPeriod({mode: 'Q3', fiscalYearBE: 2569});
    expect(q3.periodHeadline).toBe('ไตรมาสที่ ๓ (เดือนเมษายน ๒๕๖๙ – เดือนมิถุนายน ๒๕๖๙)');

    const q4 = resolveThaiFiscalPeriod({mode: 'Q4', fiscalYearBE: 2569});
    expect(q4.periodHeadline).toBe('ไตรมาสที่ ๔ (เดือนกรกฎาคม ๒๕๖๙ – เดือนกันยายน ๒๕๖๙)');

    const h1 = resolveThaiFiscalPeriod({mode: 'H1', fiscalYearBE: 2569});
    expect(h1.periodHeadline).toBe('รอบครึ่งปีงบประมาณแรก (เดือนตุลาคม ๒๕๖๘ – เดือนมีนาคม ๒๕๖๙)');

    const h2 = resolveThaiFiscalPeriod({mode: 'H2', fiscalYearBE: 2569});
    expect(h2.periodHeadline).toBe('รอบครึ่งปีงบประมาณหลัง (เดือนเมษายน ๒๕๖๙ – เดือนกันยายน ๒๕๖๙)');

    const fy = resolveThaiFiscalPeriod({mode: 'FULL_YEAR', fiscalYearBE: 2569});
    expect(fy.periodHeadline).toBe('รอบปีงบประมาณเต็มปี (เดือนตุลาคม ๒๕๖๘ – เดือนกันยายน ๒๕๖๙)');

    const custom = resolveThaiFiscalPeriod({
      mode: 'CUSTOM',
      startDate: '2025-11-01',
      endDate: '2026-02-28',
    });
    expect(custom.fiscalYearBE).toBe(2569);
    expect(custom.periodHeadline).toBe('ช่วงระหว่างเดือนพฤศจิกายน ๒๕๖๘ – เดือนกุมภาพันธ์ ๒๕๖๙');
  });

  it('filters opening balance before startDateISO and period movements within startDateISO..endDateISO', () => {
    const {state} = buildMultiQuarterScenario();
    const q2 = resolveThaiFiscalPeriod({mode: 'Q2', fiscalYearBE: 2569});
    const summaryQ2 = buildFiscalYearSummary(state, 2569, {
      periodLabel: q2.periodHeadline,
      periodStart: q2.startDateISO,
      periodEnd: q2.endDateISO,
    });

    // Q1 ended with 8 units / 800 THB -> becomes Q2 opening!
    expect(summaryQ2.totals.openingQty).toBe(8);
    expect(summaryQ2.totals.openingAmount).toBe(800);
    // Q2 received 5 @ 120 = 600, issued 3 @ 100 = 300 -> Q2 closing = 10 / 1,100
    expect(summaryQ2.totals.totalInQty).toBe(5);
    expect(summaryQ2.totals.totalInAmount).toBe(600);
    expect(summaryQ2.totals.totalOutQty).toBe(3);
    expect(summaryQ2.totals.totalOutAmount).toBe(300);
    expect(summaryQ2.totals.closingQty).toBe(10);
    expect(summaryQ2.totals.closingAmount).toBe(1100);
    expect(summaryQ2.allBalanced).toBe(true);
  });

  it('renders formal A4 cover page with Thai fiscal year/quarter text and clean page break before Page 2 table in PDF and DOCX', async () => {
    const {state} = buildMultiQuarterScenario();
    const inv04Q1 = buildInv04CutOffSummaryForm(state, 2569, {
      asOfDate: '2025-12-31',
      periodMode: 'Q1',
      includeCoverPage: true,
    });

    // HTML includes .inv-cover-page with page-break-after
    const html = renderInventoryHtml(inv04Q1);
    expect(html).toContain('inv-cover-page');
    expect(html).toContain('ไตรมาสที่ ๑ (เดือนตุลาคม ๒๕๖๘ – เดือนธันวาคม ๒๕๖๘)');

    // PDF has Cover Page on Page 1 and Valuation Table on Page 2
    const pdf = await renderInventoryPdf(inv04Q1);
    expect(pdf.pageCount).toBeGreaterThanOrEqual(2);
    const pdfPages = await extractPdfPageTexts(pdf.pdfBytes);
    expect(pdfPages[0]).toContain('ประจำปีงบประมาณ พ.ศ. ๒๕๖๙');
    expect(pdfPages[0]).toContain('ไตรมาสที่ ๑ (เดือนตุลาคม ๒๕๖๘ – เดือนธันวาคม ๒๕๖๘)');
    expect(pdfPages[0]).toContain('ยอดยกมาต้นงวด');
    expect(pdfPages[1]).toContain('รายงานสรุปการรับ-จ่าย');
    expect(pdfPages[1]).toContain('รวมทั้งสิ้น');
    expect(pdfPages.join('')).not.toMatch(/[0-9]/);

    // DOCX includes explicit <w:br w:type="page"/> after cover page and Thai numerals only
    const docx = await extractDocxXml(await renderInventoryDocx(inv04Q1));
    expect(docx.xml).toContain('w:type="page"');
    expect(docx.text).toContain('ประจำปีงบประมาณ พ.ศ. ๒๕๖๙');
    expect(docx.text).toContain('ไตรมาสที่ ๑ (เดือนตุลาคม ๒๕๖๘ – เดือนธันวาคม ๒๕๖๘)');
    expect(docx.text).not.toMatch(/[0-9]/);

    // Multi-item INV-02 bundle also includes cover page by default
    const inv02Bundle = buildInv02StockCardForm(state, 2569, {periodMode: 'Q1'});
    expect(inv02Bundle.coverPage).toBeDefined();
    expect(inv02Bundle.coverPage!.periodHeadline).toContain('ไตรมาสที่ ๑');
  }, 60000);
});
