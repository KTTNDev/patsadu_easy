import {expect, test} from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';

test.skip(!process.env.SARABUN_E2E_DATA_ROOT, 'Disposable installation only');

function seedPhase13ValuationState(dbPath: string) {
  const nowIso = new Date().toISOString();
  const state = {
    materials: [
      {
        id: 'p13-postit',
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
        isArchived: false,
        updatedAt: nowIso,
      },
    ],
    lots: [
      {
        id: 'LOT-P13-1',
        materialId: 'p13-postit',
        fiscalYearBE: 2569,
        receivedDate: '2025-10-01',
        createdOrder: 1,
        sourceType: 'OPENING_BALANCE',
        sourceLabel: 'ยอดยกมา',
        referenceDocNo: 'ปี 2568',
        unitPrice: 65,
        initialQty: 10,
        remainingQty: 0,
        reservedQty: 0,
        rowVersion: 0,
        createdAt: '2025-10-01T08:00:00.000Z',
      },
      {
        id: 'LOT-P13-2',
        materialId: 'p13-postit',
        fiscalYearBE: 2569,
        receivedDate: '2025-12-05',
        createdOrder: 2,
        sourceType: 'PROCUREMENT_PO',
        sourceLabel: 'รับจาก (ร้านดินสอสี)',
        referenceDocNo: 'สว 08/2569',
        unitPrice: 48,
        initialQty: 12,
        remainingQty: 9,
        reservedQty: 0,
        rowVersion: 0,
        createdAt: '2025-12-05T09:30:00.000Z',
      },
    ],
    requisitions: [
      {
        id: 'req-p13-01',
        requisitionRunningNo: '01',
        fiscalYearBE: 2569,
        requestDate: '2025-11-10',
        committedDate: '2025-11-10',
        requesterName: 'นางสุธาสินี อ่อนสด',
        requesterPosition: 'นักพัฒนาชุมชน',
        purpose: 'ใช้งานราชการ',
        status: 'COMMITTED',
        createdAt: '2025-11-10T10:00:00.000Z',
        updatedAt: '2025-11-10T10:15:00.000Z',
        lines: [
          {
            id: 'line-1',
            materialId: 'p13-postit',
            requestedQty: 6,
            approvedQty: 6,
            allocations: [
              {
                lotId: 'LOT-P13-1',
                referenceDocNo: 'ปี 2568',
                unitPrice: 65,
                allocatedQty: 6,
                lineAmount: 390,
                balanceAfterThisSplit: 4,
              },
            ],
          },
        ],
      },
      {
        id: 'req-p13-02',
        requisitionRunningNo: '02',
        fiscalYearBE: 2569,
        requestDate: '2026-01-15',
        committedDate: '2026-01-15',
        requesterName: 'นางสาวณกัญญา ดีเบา',
        requesterPosition: 'ผู้ช่วยนักพัฒนาชุมชน',
        purpose: 'ใช้งานราชการ',
        status: 'COMMITTED',
        createdAt: '2026-01-15T14:00:00.000Z',
        updatedAt: '2026-01-15T14:20:00.000Z',
        lines: [
          {
            id: 'line-2',
            materialId: 'p13-postit',
            requestedQty: 7,
            approvedQty: 7,
            allocations: [
              {
                lotId: 'LOT-P13-1',
                referenceDocNo: 'ปี 2568',
                unitPrice: 65,
                allocatedQty: 4,
                lineAmount: 260,
                balanceAfterThisSplit: 12,
              },
              {
                lotId: 'LOT-P13-2',
                referenceDocNo: 'สว 08/2569',
                unitPrice: 48,
                allocatedQty: 3,
                lineAmount: 144,
                balanceAfterThisSplit: 9,
              },
            ],
          },
        ],
      },
    ],
    ledger: [
      {
        id: 'led-1',
        materialId: 'p13-postit',
        fiscalYearBE: 2569,
        entryDate: '2025-10-01',
        partyDescription: 'ยอดยกมา',
        docNo: 'ปี 2568',
        lotId: 'LOT-P13-1',
        unitPrice: 65,
        inQty: 10,
        inAmount: 650,
        outQty: 0,
        outAmount: 0,
        balanceQty: 10,
        balanceAmount: 650,
        accountingNote: 'บันทึกบัญชีเดบิท',
      },
      {
        id: 'led-2',
        materialId: 'p13-postit',
        fiscalYearBE: 2569,
        entryDate: '2025-11-10',
        partyDescription: 'จ่ายให้ นางสุธาสินี อ่อนสด',
        docNo: 'บว. 01/2569',
        lotId: 'LOT-P13-1',
        unitPrice: 65,
        inQty: 0,
        inAmount: 0,
        outQty: 6,
        outAmount: 390,
        balanceQty: 4,
        balanceAmount: 260,
        accountingNote: 'ค่าวัสดุใช้ไป',
      },
      {
        id: 'led-3',
        materialId: 'p13-postit',
        fiscalYearBE: 2569,
        entryDate: '2025-12-05',
        partyDescription: 'รับจาก (ร้านดินสอสี)',
        docNo: 'สว 08/2569',
        lotId: 'LOT-P13-2',
        unitPrice: 48,
        inQty: 12,
        inAmount: 576,
        outQty: 0,
        outAmount: 0,
        balanceQty: 16,
        balanceAmount: 836,
        accountingNote: 'บันทึกบัญชีเดบิท',
      },
      {
        id: 'led-4',
        materialId: 'p13-postit',
        fiscalYearBE: 2569,
        entryDate: '2026-01-15',
        partyDescription: 'จ่ายให้ นางสาวณกัญญา ดีเบา',
        docNo: 'บว. 02/2569',
        lotId: 'LOT-P13-1',
        unitPrice: 65,
        inQty: 0,
        inAmount: 0,
        outQty: 4,
        outAmount: 260,
        balanceQty: 12,
        balanceAmount: 576,
        accountingNote: 'ค่าวัสดุใช้ไป',
      },
      {
        id: 'led-5',
        materialId: 'p13-postit',
        fiscalYearBE: 2569,
        entryDate: '2026-01-15',
        partyDescription: 'จ่ายให้ นางสาวณกัญญา ดีเบา',
        docNo: 'บว. 02/2569',
        lotId: 'LOT-P13-2',
        unitPrice: 48,
        inQty: 0,
        inAmount: 0,
        outQty: 3,
        outAmount: 144,
        balanceQty: 9,
        balanceAmount: 432,
        accountingNote: 'ค่าวัสดุใช้ไป',
      },
    ],
    assets: [],
    assetLoans: [],
    staffDirectory: [],
  };

  const conn = new DatabaseSync(dbPath);
  conn.exec(
    'CREATE TABLE IF NOT EXISTS inventory_domain_state (id TEXT PRIMARY KEY, data TEXT NOT NULL, version INTEGER NOT NULL, updated_at TEXT NOT NULL)',
  );
  conn
    .prepare(
      'INSERT INTO inventory_domain_state (id, data, version, updated_at) VALUES (?, ?, 1, ?) ON CONFLICT(id) DO UPDATE SET data=excluded.data, version=1, updated_at=excluded.updated_at',
    )
    .run('default', JSON.stringify(state), nowIso);
  conn.close();
}

test('Phase 13 PC UI: FIFO split valuation, per-issue remaining Baht, and summary footers across MaterialFifoTab, MaterialDetailDrawer, and AnnualAuditTab', async ({
  page,
}) => {
  test.setTimeout(90000);

  const root = process.env.SARABUN_E2E_DATA_ROOT!;
  expect(fs.existsSync(path.join(root, 'SAFETY-TEST-ONLY'))).toBe(true);
  seedPhase13ValuationState(path.join(root, 'data/sarabun.sqlite'));

  await page.setViewportSize({width: 1440, height: 1000});
  await page.goto('/?view=inventory');
  await expect(page.getByTestId('pc-inventory-view-tabs')).toBeVisible({timeout: 20000});

  // 1. Tab 3 (ประวัติเบิก-รับเข้า): check Baht amount (- ๔๐๔.๐๐ บ.) & post-issue remaining (๙ แผง · ๔๓๒.๐๐ บ.)
  await page.getByTestId('pc-inventory-view-tabs').getByRole('tab', {name: 'ประวัติเบิก-รับเข้า'}).click();
  const timeline = page.getByTestId('pc-movement-timeline');
  await expect(timeline).toContainText('๔๐๔.๐๐ บ.');
  await expect(timeline).toContainText('คงเหลือ ๙ แผง · ๔๓๒.๐๐ บ.');

  // 2. MaterialDetailDrawer Tab 2 (ประวัติเฉพาะชิ้นนี้): check FIFO split labels & summary footer
  await page.getByTestId('pc-inventory-view-tabs').getByRole('tab', {name: 'คงเหลือพร้อมเบิก'}).click();
  await page.getByTestId('material-row-p13-postit').click();

  const drawer = page.getByTestId('material-detail-drawer');
  await expect(drawer).toBeVisible();
  await drawer.getByRole('tab', {name: 'ประวัติเฉพาะชิ้นนี้'}).click();

  const drawerLedger = drawer.getByTestId('drawer-valuation-ledger');
  await expect(drawerLedger).toContainText('(ตัด Lot เดิมหมด)');
  await expect(drawerLedger).toContainText('(ต่อ Lot ใหม่)');

  const drawerFooter = drawer.getByTestId('drawer-valuation-footer');
  await expect(drawerFooter).toContainText('สรุปยอดรวมท้ายตาราง');
  await expect(drawerFooter).toContainText('๒๒ / ๑,๒๒๖.๐๐');
  await expect(drawerFooter).toContainText('๑๓ / ๗๙๔.๐๐');
  await expect(drawerFooter).toContainText('๔๓๒.๐๐ บ.');
  await drawer.getByRole('button', {name: 'ปิดรายละเอียดพัสดุ'}).click();

  // 3. AnnualAuditTab: expandable FIFO split sub-table & sticky summary footer bar
  await page.getByRole('button', {name: 'รายงานตัดพัสดุ & ตรวจนับประจำปี'}).click();
  await expect(page.getByTestId('audit-valuation-table')).toBeVisible();

  // Select FY 2569 where our seeded data lives
  await page.locator('select').first().selectOption('2569');

  const stickyFooter = page.getByTestId('audit-sticky-footer');
  await expect(stickyFooter).toContainText('สรุปยอดรวมทั้งตาราง');
  await expect(stickyFooter).toContainText('๒๒ หน่วย · ๑,๒๒๖.๐๐ บ.');
  await expect(stickyFooter).toContainText('๑๓ หน่วย · ๗๙๔.๐๐ บ.');
  await expect(stickyFooter).toContainText('๙ หน่วย · ๔๓๒.๐๐ บ.');

  // Expand material row to inspect FIFO split rows inline
  await page.getByTestId('audit-item-row-p13-postit').click();
  const expanded = page.getByTestId('audit-expanded-p13-postit');
  await expect(expanded).toBeVisible();
  await expect(expanded).toContainText('(ตัด Lot เดิมหมด)');
  await expect(expanded).toContainText('(ต่อ Lot ใหม่)');
  await expect(expanded).toContainText('สรุปยอดรวมท้ายตาราง');
});
