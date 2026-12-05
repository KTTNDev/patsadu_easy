import JSZip from 'jszip';
import {describe, expect, it} from 'vitest';
import {
  buildMaterialStockCardForm,
  buildOptWsRemainingForm,
} from '@/lib/inventory/templates/build-forms';
import {renderInventoryHtml} from '@/lib/inventory/templates/html/render-inv-html';
import {renderInventoryDocx} from '@/lib/inventory/templates/docx/render-inv-docx';
import {
  createRequisitionDraft,
  recordStockIntake,
  transitionRequisitionStatus,
} from '@/lib/inventory/fifo-engine';
import type {InventoryDomainState} from '@/lib/inventory/types';

function makeMultiLotState(): InventoryDomainState {
  let state: InventoryDomainState = {
    materials: [
      {
        id: 'mat-paper',
        ledgerSeqNo: 1,
        code: '01-001',
        name: 'กระดาษถ่ายเอกสาร A4',
        categoryCode: '01',
        categoryType: 'วัสดุสำนักงาน',
        specification: '80 แกรม 500 แผ่น',
        unit: 'รีม',
        storageLocation: 'ตู้พัสดุ 1',
        maxStockQty: 50,
        minStockQty: 5,
        isArchived: false,
      },
    ],
    lots: [],
    requisitions: [],
    ledger: [],
    assets: [],
    assetLoans: [],
    staffDirectory: [],
    reportSettings: {
      divisionName: 'กองสวัสดิการสังคม',
      localOrgName: 'เทศบาลตำบลฉลอง',
      parentGovName: 'เทศบาลตำบลฉลอง',
      district: 'เมืองภูเก็ต',
      province: 'ภูเก็ต',
      postalCode: '83130',
      coordinatorName: 'นายกิตตินันท์ พลรบ',
      coordinatorPosition: 'เจ้าพนักงานธุรการปฏิบัติงาน',
      phone: '076-383555',
      fax: '076-383556',
      preparerName: 'นายกิตตินันท์ พลรบ',
      preparerPosition: 'เจ้าพนักงานธุรการปฏิบัติงาน',
      financeDirectorName: 'นางสาวการคลัง ทดสอบ',
      clerkName: 'นายปลัด ทดสอบ',
      executiveName: 'นายนายก ทดสอบ',
      defaultIssuerName: 'นางสาววีนัส ลิมปนะวิทย์',
      defaultIssuerPosition: 'ผู้ช่วยเจ้าพนักงานธุรการ',
    },
  };

  // Lot 1: 10 reams @ 110.00
  state = recordStockIntake(state, {
    materialId: 'mat-paper',
    fiscalYearBE: 2569,
    receivedDate: '2025-11-10',
    sourceType: 'PURCHASE',
    vendorName: 'ร้านเครื่องเขียนภูเก็ต',
    referenceDocNo: 'สว 10/2569',
    unitPrice: 110,
    initialQty: 10,
  }).state;

  // Lot 2: 8 reams @ 125.00
  state = recordStockIntake(state, {
    materialId: 'mat-paper',
    fiscalYearBE: 2569,
    receivedDate: '2026-02-15',
    sourceType: 'PURCHASE',
    vendorName: 'ร้านเครื่องเขียนอันดามัน',
    referenceDocNo: 'สว 25/2569',
    unitPrice: 125,
    initialQty: 8,
  }).state;

  // Issue 6 reams -> leaves 4 reams @ 110 (440.00) + 8 reams @ 125 (1,000.00) = 1,440.00
  const reqRes = createRequisitionDraft(state, {
    fiscalYearBE: 2569,
    requisitionRunningNo: '01',
    requestDate: '2026-03-01',
    requesterName: 'นางสาวณกัญญา ดีเบา',
    requesterPosition: 'ผู้ช่วยนักพัฒนาชุมชน',
    purpose: 'ใช้ในงานสารบรรณ',
    lines: [{materialId: 'mat-paper', requestedQty: 6}],
  });
  state = transitionRequisitionStatus(
    reqRes.state,
    reqRes.requisition.id,
    'SUBMIT_FOR_SIGNATURE',
  ).state;
  state = transitionRequisitionStatus(state, reqRes.requisition.id, 'COMMIT_AFTER_SIGNATURE', {
    committedDate: '2026-03-01',
  }).state;

  return state;
}

describe('Phase 19: Official A4 Forms (แบบ อปท. - วส. Portrait & บัญชีวัสดุ Landscape)', () => {
  it('renders แบบ อปท. - วส. A4 Portrait HTML & DOCX with 7 columns, multi-lot FIFO split, #D9D9D9 remarks cell, and 4 signatures in Thai digits', async () => {
    const state = makeMultiLotState();
    const form = buildOptWsRemainingForm(state, 2569, {asOfDate: '2026-09-30'});
    const html = renderInventoryHtml(form);

    // Portrait A4 + official headings & dotted header fields
    expect(html).toContain('size: A4 portrait');
    expect(html).toContain('แบบ อปท. - วส.');
    expect(html).toContain('รายงานวัสดุคงเหลือ');
    expect(html).toContain('ณ วันที่ ๓๐ กันยายน ๒๕๖๙');
    expect(html).toContain('ชื่อหน่วยงาน');
    expect(html).toContain('เทศบาลตำบลฉลอง');
    expect(html).toContain('อำเภอ');
    expect(html).toContain('จังหวัด');
    expect(html).toContain('รหัสไปรษณีย์');
    expect(html).toContain('ชื่อเจ้าหน้าที่ประสานงาน');
    expect(html).toContain('โทรศัพท์');
    expect(html).toContain('โทรสาร');

    // All 7 columns
    for (const col of [
      'ลำดับ',
      'รายการ',
      'ปริมาณ',
      'หน่วยนับ',
      'ราคาต่อหน่วย (บาท)',
      'จำนวนเงิน (บาท)',
      'หมายเหตุ',
    ]) {
      expect(html).toContain(col);
    }

    // Separate FIFO multi-price rows: 4 * 110.00 = 440.00 and 8 * 125.00 = 1,000.00 -> Grand Total 1,440.00
    expect(html).toContain('๑๑๐.๐๐');
    expect(html).toContain('๔๔๐.๐๐');
    expect(html).toContain('๑๒๕.๐๐');
    expect(html).toContain('๑,๐๐๐.๐๐');
    expect(html).toContain('รวมทั้งสิ้น');
    expect(html).toContain('๑,๔๔๐.๐๐');
    expect(html).toContain('background-color:#D9D9D9');

    // All 4 executive signature blocks
    expect(html).toContain('ผู้จัดทำ');
    expect(html).toContain('ผู้อำนวยการกองคลัง');
    expect(html).toContain('ปลัดองค์กรปกครองส่วนท้องถิ่น');
    expect(html).toContain('ผู้บริหารองค์กรปกครองส่วนท้องถิ่น');

    // DOCX parity check
    const docx = await renderInventoryDocx(form);
    expect(docx.subarray(0, 2).toString('utf8')).toBe('PK');
    const zip = await JSZip.loadAsync(docx);
    const xml = await zip.file('word/document.xml')!.async('string');
    expect(xml).toContain('แบบ อปท. - วส.');
    expect(xml).toContain('รายงานวัสดุคงเหลือ');
    expect(xml).toContain('w:fill="D9D9D9"');
    expect(xml).toContain('๑,๔๔๐.๐๐');
    expect(xml).toContain('ผู้อำนวยการกองคลัง');
    expect(xml).toContain('ปลัดองค์กรปกครองส่วนท้องถิ่น');
    expect(xml).toContain('ผู้บริหารองค์กรปกครองส่วนท้องถิ่น');
  });

  it('renders บัญชีวัสดุ A4 Landscape HTML & DOCX with exact 8-column header, full metadata block, and 12+ ruled rows', async () => {
    const state = makeMultiLotState();
    const form = buildMaterialStockCardForm(state, 2569, {materialId: 'mat-paper'});
    const html = renderInventoryHtml(form);

    // Landscape A4 + exact metadata block
    expect(html).toContain('size: A4 landscape');
    for (const label of [
      'บัญชีวัสดุ',
      'ส่วนราชการ',
      'หน่วยงาน',
      'แผ่นที่',
      'ประเภท',
      'ชื่อหรือชนิดวัสดุ',
      'ขนาดหรือลักษณะ',
      'หน่วยที่นับ',
      'ที่เก็บ',
      'รหัส',
      'จำนวนอย่างสูง',
      'จำนวนอย่างต่ำ',
    ]) {
      expect(html).toContain(label);
    }

    // Exact 8-column 2-tier header under จำนวน
    for (const col of [
      'วัน เดือน ปี',
      'รับจาก/จ่ายให้',
      'เลขที่เอกสาร',
      'ราคาต่อหน่วย บาท',
      'จำนวน',
      'รับ',
      'จ่าย',
      'คงเหลือ',
      'หมายเหตุ',
    ]) {
      expect(html).toContain(col);
    }
    expect(html).toContain('colspan="3"');
    expect(form.cards[0]!.table.bodyRows.length).toBeGreaterThanOrEqual(12);

    // DOCX parity check (Landscape + 8-column table)
    const docx = await renderInventoryDocx(form);
    expect(docx.subarray(0, 2).toString('utf8')).toBe('PK');
    const zip = await JSZip.loadAsync(docx);
    const xml = await zip.file('word/document.xml')!.async('string');
    expect(xml).toContain('w:orient="landscape"');
    expect(xml).toContain('บัญชีวัสดุ');
    expect(xml).toContain('ส่วนราชการ');
    expect(xml).toContain('รับจาก/จ่ายให้');
    expect(xml).toContain('จำนวนอย่างสูง');
    expect(xml).toContain('จำนวนอย่างต่ำ');
  });
});
