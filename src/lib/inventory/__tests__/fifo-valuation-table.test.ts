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
import {buildMaterialStockCard} from '../reports';
import {MaterialItemSchema} from '../schema';
import {buildInv02StockCardForm, buildInv04CutOffSummaryForm} from '../templates/build-forms';
import {renderInventoryDocx} from '../templates/docx/render-inv-docx';
import {renderInventoryPdf} from '../templates/html/render-inv-pdf';

async function extractPdfText(pdfBytes: Buffer): Promise<string> {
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
  return pages.join('\n').replace(/\s+/g, ' ');
}

async function extractDocxText(docxBytes: Buffer): Promise<string> {
  const zip = await JSZip.loadAsync(docxBytes);
  const xml = await zip.file('word/document.xml')!.async('string');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  return Array.from(doc.getElementsByTagName('w:t'))
    .map(n => n.textContent ?? '')
    .join('');
}

function buildPhase13SplitScenario() {
  const postIt = MaterialItemSchema.parse({
    id: 'mat-postit-p13',
    ledgerSeqNo: 1,
    code: '01-002',
    name: 'กระดาษโพสอิท คั่นหน้า',
    categoryCode: '01',
    categoryType: 'วัสดุสำนักงาน',
    specification: 'คละสี',
    unit: 'แผง',
    storageLocation: 'กองสวัสดิการสังคม',
    maxStockQty: 50,
    minStockQty: 5,
  });

  let state = {...createEmptyInventoryState(), materials: [postIt]};

  // 1. Opening 10 units @ 65.00 THB (650.00 THB)
  state = recordStockIntake(state, {
    lotId: 'LOT-OPEN-65',
    materialId: postIt.id,
    fiscalYearBE: 2569,
    receivedDate: '2025-10-01',
    createdOrder: 1,
    sourceType: 'OPENING_BALANCE',
    referenceDocNo: 'ปี 2568',
    unitPrice: 65,
    initialQty: 10,
  }).state;

  // 2. Issue #1: 6 units @ 65.00 = 390.00 THB -> remaining 4 units / 260.00 THB
  const req1 = createRequisitionDraft(state, {
    id: 'req-p13-1',
    requisitionRunningNo: '01',
    fiscalYearBE: 2569,
    requestDate: '2025-11-10',
    requesterName: 'นางสุธาสินี อ่อนสด',
    requesterPosition: 'นักพัฒนาชุมชน',
    lines: [{materialId: postIt.id, requestedQty: 6}],
  });
  state = transitionRequisitionStatus(req1.state, 'req-p13-1', 'SUBMIT_FOR_SIGNATURE').state;
  state = transitionRequisitionStatus(state, 'req-p13-1', 'COMMIT_AFTER_SIGNATURE', {
    committedDate: '2025-11-10',
  }).state;

  // 3. Intake #2: 12 units @ 48.00 = 576.00 THB -> remaining 16 units / 836.00 THB
  state = recordStockIntake(state, {
    lotId: 'LOT-IN-48',
    materialId: postIt.id,
    fiscalYearBE: 2569,
    receivedDate: '2025-12-05',
    createdOrder: 2,
    sourceType: 'PROCUREMENT_PO',
    sourceLabel: 'รับจาก (ร้านดินสอสี)',
    referenceDocNo: 'สว 08/2569',
    unitPrice: 48,
    initialQty: 12,
  }).state;

  // 4. Issue #2: 7 units (single requisition crossing lots)
  //    Row A: 4 @ 65.00 = 260.00, remaining 12 / 576.00
  //    Row B: 3 @ 48.00 = 144.00, remaining 9 / 432.00
  const req2 = createRequisitionDraft(state, {
    id: 'req-p13-2',
    requisitionRunningNo: '02',
    fiscalYearBE: 2569,
    requestDate: '2026-01-15',
    requesterName: 'นางสาวณกัญญา ดีเบา',
    requesterPosition: 'ผู้ช่วยนักพัฒนาชุมชน',
    lines: [{materialId: postIt.id, requestedQty: 7}],
  });
  state = transitionRequisitionStatus(req2.state, 'req-p13-2', 'SUBMIT_FOR_SIGNATURE').state;
  state = transitionRequisitionStatus(state, 'req-p13-2', 'COMMIT_AFTER_SIGNATURE', {
    committedDate: '2026-01-15',
  }).state;

  return {state, postIt};
}

afterAll(async () => {
  await closeProcurementBrowser();
});

describe('Phase 13 FIFO Valuation Table, Multi-Lot Price Split & Summary Footer', () => {
  it('computes exact per-row remaining Qty & Baht valuation, splits crossing lot prices strictly FIFO, and reconciles summary footer', () => {
    const {state, postIt} = buildPhase13SplitScenario();
    const card = buildMaterialStockCard(state, postIt.id, {fiscalYearBE: 2569});

    expect(card.rows).toHaveLength(5);

    // Row 0: Opening 10 @ 65 = 650
    expect(card.rows[0].inQty).toBe(10);
    expect(card.rows[0].inAmount).toBe(650);
    expect(card.rows[0].balanceQty).toBe(10);
    expect(card.rows[0].balanceAmount).toBe(650);

    // Row 1: Issue #1: 6 @ 65 = 390 -> remaining 4 / 260
    expect(card.rows[1].outQty).toBe(6);
    expect(card.rows[1].outAmount).toBe(390);
    expect(card.rows[1].balanceQty).toBe(4);
    expect(card.rows[1].balanceAmount).toBe(260);
    expect(card.rows[1].isSplitRow).toBe(false);

    // Row 2: Intake #2: 12 @ 48 = 576 -> remaining 16 / 836
    expect(card.rows[2].inQty).toBe(12);
    expect(card.rows[2].inAmount).toBe(576);
    expect(card.rows[2].balanceQty).toBe(16);
    expect(card.rows[2].balanceAmount).toBe(836);

    // Row 3 (Split A): 4 @ 65 = 260 -> remaining 12 / 576
    expect(card.rows[3].unitPrice).toBe(65);
    expect(card.rows[3].outQty).toBe(4);
    expect(card.rows[3].outAmount).toBe(260);
    expect(card.rows[3].balanceQty).toBe(12);
    expect(card.rows[3].balanceAmount).toBe(576);
    expect(card.rows[3].isSplitRow).toBe(true);
    expect(card.rows[3].lotSplitLabel).toBe('(ตัด Lot เดิมหมด)');

    // Row 4 (Split B): 3 @ 48 = 144 -> remaining 9 / 432
    expect(card.rows[4].unitPrice).toBe(48);
    expect(card.rows[4].outQty).toBe(3);
    expect(card.rows[4].outAmount).toBe(144);
    expect(card.rows[4].balanceQty).toBe(9);
    expect(card.rows[4].balanceAmount).toBe(432);
    expect(card.rows[4].isSplitRow).toBe(true);
    expect(card.rows[4].lotSplitLabel).toBe('(ต่อ Lot ใหม่)');

    // Mandatory Summary Footer
    expect(card.totals.totalInQty).toBe(22);
    expect(card.totals.totalInAmount).toBe(1226);
    expect(card.totals.totalOutQty).toBe(13);
    expect(card.totals.totalOutAmount).toBe(794);
    expect(card.totals.closingQty).toBe(9);
    expect(card.totals.closingAmount).toBe(432);
    expect(card.totals.lotValuationAmount).toBe(432);
    expect(card.totals.reconciled).toBe(true);
  });

  it('renders INV-02 and INV-04 in both PDF and DOCX with FIFO split rows, summary totals, Thai Baht text, and zero Arabic digits', async () => {
    const {state, postIt} = buildPhase13SplitScenario();

    const inv02 = buildInv02StockCardForm(state, 2569, {materialId: postIt.id, landscape: true});
    const inv04 = buildInv04CutOffSummaryForm(state, 2569, {asOfDate: '2026-09-30'});

    // DOCX verification
    const inv02DocxText = await extractDocxText(await renderInventoryDocx(inv02));
    expect(inv02DocxText).toContain('รวมทั้งสิ้น');
    expect(inv02DocxText).toContain('๑,๒๒๖.๐๐');
    expect(inv02DocxText).toContain('๗๙๔.๐๐');
    expect(inv02DocxText).toContain('๔๓๒.๐๐');
    expect(inv02DocxText).toContain('(ตัด Lot เดิมหมด)');
    expect(inv02DocxText).toContain('(ต่อ Lot ใหม่)');
    expect(inv02DocxText).not.toMatch(/[0-9]/);

    const inv04DocxText = await extractDocxText(await renderInventoryDocx(inv04));
    expect(inv04DocxText).toContain('รวมทั้งสิ้น');
    expect(inv04DocxText).toContain('๔๓๒.๐๐');
    expect(inv04DocxText).toContain('สี่ร้อยสามสิบสองบาทถ้วน');
    expect(inv04DocxText).not.toMatch(/[0-9]/);

    // PDF verification
    const inv02PdfText = await extractPdfText((await renderInventoryPdf(inv02)).pdfBytes);
    expect(inv02PdfText).toContain('รวมทั้งสิ้น');
    expect(inv02PdfText).toContain('๑,๒๒๖.๐๐');
    expect(inv02PdfText).toContain('๗๙๔.๐๐');
    expect(inv02PdfText).toContain('๔๓๒.๐๐');
    expect(inv02PdfText).not.toMatch(/[0-9]/);

    const inv04PdfText = await extractPdfText((await renderInventoryPdf(inv04)).pdfBytes);
    expect(inv04PdfText).toContain('รวมทั้งสิ้น');
    expect(inv04PdfText).toContain('๔๓๒.๐๐');
    expect(inv04PdfText).toContain('สี่ร้อยสามสิบสองบาทถ้วน');
    expect(inv04PdfText).not.toMatch(/[0-9]/);
  }, 90000);
});
