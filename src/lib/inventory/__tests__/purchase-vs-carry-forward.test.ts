import {afterAll, describe, expect, it} from 'vitest';
import JSZip from 'jszip';
import {DOMParser} from '@xmldom/xmldom';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
import {closeProcurementBrowser} from '../../procurement/exporters/pdf/browser-pool';
import {
  createEmptyInventoryState,
  createRequisitionDraft,
  InvalidRequisitionTransitionError,
  normalizeIntakeSourceTypes,
  recordStockIntake,
  rolloverFiscalYear,
  transitionRequisitionStatus,
} from '../fifo-engine';
import {createMaterialItem, recordMobileStockIntake} from '../mobile-service';
import {buildFiscalYearSummary, buildMaterialStockCard} from '../reports';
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

afterAll(async () => {
  await closeProcurementBrowser();
});

describe('Phase 15 Purchase ("ซื้อ") vs. Fiscal Year-End Carry-Forward ("ยอดยกมา") Semantics', () => {
  it('labels a brand-new material first intake as "ซื้อ" (or "ซื้อจาก <vendor>") and routes it to รับระหว่างงวด (openingQty = 0)', () => {
    let state = createEmptyInventoryState();
    const created = createMaterialItem(state, {
      name: 'ปากกาลูกลื่นหมึกน้ำเงิน',
      categoryCode: '01',
      categoryType: 'วัสดุสำนักงาน',
      unit: 'ด้าม',
    });
    state = created.state;

    // Very first lot (blank vendor -> must print "ซื้อ", NOT "ยอดยกมา")
    state = recordMobileStockIntake(state, {
      materialId: created.material.id,
      fiscalYearBE: 2569,
      receivedDate: '2025-10-15',
      initialQty: 20,
      unitPrice: 12,
      referenceDocNo: 'สว 01/2569',
    }).state;

    // Second purchase with vendorName -> must print "ซื้อจาก ร้านดินสอสี"
    state = recordStockIntake(state, {
      materialId: created.material.id,
      fiscalYearBE: 2569,
      receivedDate: '2025-11-20',
      sourceType: 'PURCHASE',
      vendorName: 'ร้านดินสอสี',
      referenceDocNo: 'สว 05/2569',
      initialQty: 10,
      unitPrice: 15,
    }).state;

    const card = buildMaterialStockCard(state, created.material.id, {fiscalYearBE: 2569});
    expect(card.rows).toHaveLength(2);
    expect(card.rows[0].partyDescription).toBe('ซื้อ');
    expect(card.rows[0].isOpening).toBe(false);
    expect(card.rows[1].partyDescription).toBe('ซื้อจาก ร้านดินสอสี');
    expect(card.rows[1].isOpening).toBe(false);

    const summary = buildFiscalYearSummary(state, 2569);
    expect(summary.totals.openingQty).toBe(0);
    expect(summary.totals.openingAmount).toBe(0);
    expect(summary.totals.totalInQty).toBe(30);
    expect(summary.totals.totalInAmount).toBe(390);
    expect(summary.totals.closingQty).toBe(30);
    expect(summary.totals.closingAmount).toBe(390);
    expect(summary.allBalanced).toBe(true);
  });

  it('rolloverFiscalYear(2569) carries multi-price FIFO lots into 1 Oct 2569 (FY 2570) as "ยอดยกมา" under ยอดยกมาต้นงวด and blocks duplicate rollover', () => {
    let state = createEmptyInventoryState();
    const created = createMaterialItem(state, {
      name: 'กระดาษถ่ายเอกสาร เอสี่',
      categoryCode: '01',
      categoryType: 'วัสดุสำนักงาน',
      unit: 'รีม',
    });
    state = created.state;

    // FY 2569: Purchase Lot 1 (10 @ 100) and Lot 2 (8 @ 120), issue 6 from Lot 1 -> 4 @ 100 + 8 @ 120 remain
    state = recordStockIntake(state, {
      materialId: created.material.id,
      fiscalYearBE: 2569,
      receivedDate: '2025-10-10',
      sourceType: 'PURCHASE',
      referenceDocNo: 'สว 01/2569',
      initialQty: 10,
      unitPrice: 100,
    }).state;
    state = recordStockIntake(state, {
      materialId: created.material.id,
      fiscalYearBE: 2569,
      receivedDate: '2026-02-12',
      sourceType: 'PURCHASE',
      vendorName: 'ร้านเครื่องเขียน',
      referenceDocNo: 'สว 12/2569',
      initialQty: 8,
      unitPrice: 120,
    }).state;

    const req = createRequisitionDraft(state, {
      id: 'req-p15-1',
      requisitionRunningNo: '01',
      fiscalYearBE: 2569,
      requestDate: '2026-05-05',
      requesterName: 'นางสาวณกัญญา ดีเบา',
      requesterPosition: 'ผู้ช่วยนักพัฒนาชุมชน',
      lines: [{materialId: created.material.id, requestedQty: 6}],
    });
    state = transitionRequisitionStatus(req.state, 'req-p15-1', 'SUBMIT_FOR_SIGNATURE').state;
    state = transitionRequisitionStatus(state, 'req-p15-1', 'COMMIT_AFTER_SIGNATURE', {
      committedDate: '2026-05-05',
    }).state;

    // Rollover FY 2569 -> FY 2570 (dated 2026-10-01 = 1 ต.ค. 2569)
    const rolled = rolloverFiscalYear(state, 2569);
    expect(rolled.toFiscalYearBE).toBe(2570);
    expect(rolled.openingDate).toBe('2026-10-01');
    expect(rolled.carriedLotCount).toBe(2);
    expect(rolled.totalCarriedQty).toBe(12);
    expect(rolled.totalCarriedAmount).toBe(1360); // 4*100 + 8*120
    state = rolled.state;

    // Duplicate rollover must be rejected
    expect(() => rolloverFiscalYear(state, 2569)).toThrowError(InvalidRequisitionTransitionError);

    // FY 2570 card shows "ยอดยกมา" and INV-04 puts 12 / 1,360 under openingQty/Amount (with totalInQty = 0)
    const card70 = buildMaterialStockCard(state, created.material.id, {fiscalYearBE: 2570});
    expect(card70.rows).toHaveLength(2);
    expect(card70.rows[0].partyDescription).toBe('ยอดยกมา');
    expect(card70.rows[0].unitPrice).toBe(100);
    expect(card70.rows[1].partyDescription).toBe('ยอดยกมา');
    expect(card70.rows[1].unitPrice).toBe(120);

    const summary70 = buildFiscalYearSummary(state, 2570);
    expect(summary70.totals.openingQty).toBe(12);
    expect(summary70.totals.openingAmount).toBe(1360);
    expect(summary70.totals.totalInQty).toBe(0);
    expect(summary70.totals.closingAmount).toBe(1360);
    expect(summary70.allBalanced).toBe(true);

    // Normalization helper preserves clean state
    const normalized = normalizeIntakeSourceTypes(state);
    expect(normalized.lots.length).toBe(state.lots.length);
  });

  it('renders "ซื้อ" in FY 2569 and "ยอดยกมา" in FY 2570 accurately across both PDF and DOCX', async () => {
    let state = createEmptyInventoryState();
    const created = createMaterialItem(state, {
      name: 'แฟ้มเอกสาร',
      categoryCode: '01',
      categoryType: 'วัสดุสำนักงาน',
      unit: 'แฟ้ม',
    });
    state = recordStockIntake(created.state, {
      materialId: created.material.id,
      fiscalYearBE: 2569,
      receivedDate: '2025-10-12',
      sourceType: 'PURCHASE',
      referenceDocNo: 'สว 03/2569',
      initialQty: 5,
      unitPrice: 50,
    }).state;
    state = rolloverFiscalYear(state, 2569).state;

    const inv02Fy69 = buildInv02StockCardForm(state, 2569, {materialId: created.material.id});
    const inv02Fy70 = buildInv02StockCardForm(state, 2570, {materialId: created.material.id});
    const inv04Fy69 = buildInv04CutOffSummaryForm(state, 2569, {asOfDate: '2026-09-30', includeCoverPage: false});

    // DOCX checks
    const docx69 = await extractDocxText(await renderInventoryDocx(inv02Fy69));
    expect(docx69).toContain('ซื้อ');
    expect(docx69).not.toContain('ยอดยกมา');
    expect(docx69).not.toMatch(/[0-9]/);

    const docx70 = await extractDocxText(await renderInventoryDocx(inv02Fy70));
    expect(docx70).toContain('ยอดยกมา');
    expect(docx70).not.toMatch(/[0-9]/);

    const docx04 = await extractDocxText(await renderInventoryDocx(inv04Fy69));
    expect(docx04).toContain('๒๕๐.๐๐');
    expect(docx04).not.toMatch(/[0-9]/);

    // PDF checks
    const pdf69 = await extractPdfText((await renderInventoryPdf(inv02Fy69)).pdfBytes);
    expect(pdf69).toContain('ซื้อ');
    expect(pdf69).not.toContain('ยอดยกมา');
    expect(pdf69).not.toMatch(/[0-9]/);

    const pdf70 = await extractPdfText((await renderInventoryPdf(inv02Fy70)).pdfBytes);
    expect(pdf70).toContain('ยอดยกมา');
    expect(pdf70).not.toMatch(/[0-9]/);
  }, 60000);
});
