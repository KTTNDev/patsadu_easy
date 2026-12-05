import {expect, test} from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';

test.skip(!process.env.SARABUN_E2E_DATA_ROOT, 'Disposable installation only');

function seedPhase12State(dbPath: string) {
  const nowIso = new Date().toISOString();
  const todayIso = nowIso.slice(0, 10);

  const state = {
    materials: [
      {
        id: 'p12-mat-mistake',
        ledgerSeqNo: 1,
        code: '01-901',
        name: 'แฟ้มเพิ่มผิดรายการ',
        categoryCode: '01',
        categoryType: 'วัสดุสำนักงาน',
        specification: 'สันกว้าง 2 นิ้ว',
        unit: 'แฟ้ม',
        storageLocation: 'ตู้ 1',
        maxStockQty: 50,
        minStockQty: 5,
        isArchived: false,
        updatedAt: nowIso,
      },
      {
        id: 'p12-mat-used',
        ledgerSeqNo: 2,
        code: '01-902',
        name: 'กระดาษถ่ายเอกสาร A4 กองสวัสดิการ',
        categoryCode: '01',
        categoryType: 'วัสดุสำนักงาน',
        specification: '80 แกรม Double A',
        unit: 'รีม',
        storageLocation: 'ตู้ 2',
        maxStockQty: 100,
        minStockQty: 5,
        isArchived: false,
        updatedAt: nowIso,
      },
    ],
    lots: [
      {
        id: 'LOT-70-p12-1',
        materialId: 'p12-mat-mistake',
        fiscalYearBE: 2570,
        receivedDate: todayIso,
        createdOrder: 1,
        sourceType: 'PROCUREMENT_PO',
        sourceLabel: 'รับจาก (ร้านทดสอบ)',
        referenceDocNo: 'สว 10/2570',
        unitPrice: 45,
        initialQty: 6,
        remainingQty: 6,
        reservedQty: 0,
        rowVersion: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 'LOT-70-p12-2',
        materialId: 'p12-mat-used',
        fiscalYearBE: 2570,
        receivedDate: todayIso,
        createdOrder: 2,
        sourceType: 'PROCUREMENT_PO',
        sourceLabel: 'รับจาก (ร้านดินสอสี)',
        referenceDocNo: 'สว 13/2570',
        unitPrice: 120,
        initialQty: 20,
        remainingQty: 17,
        reservedQty: 0,
        rowVersion: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ],
    requisitions: [
      {
        id: 'req-p12-committed',
        requisitionRunningNo: '05',
        fiscalYearBE: 2570,
        requestDate: todayIso,
        requesterName: 'นางสาวณกัญญา ดีเบา',
        requesterPosition: 'ผู้ช่วยนักพัฒนาชุมชน',
        purpose: 'ใช้ในงานสารบรรณ',
        status: 'COMMITTED',
        committedDate: todayIso,
        createdAt: nowIso,
        updatedAt: nowIso,
        lines: [
          {
            id: 'line-p12-1',
            materialId: 'p12-mat-used',
            requestedQty: 3,
            approvedQty: 3,
            allocations: [
              {
                lotId: 'LOT-70-p12-2',
                referenceDocNo: 'สว 13/2570',
                unitPrice: 120,
                allocatedQty: 3,
                lineAmount: 360,
                balanceAfterThisSplit: 17,
              },
            ],
          },
        ],
      },
    ],
    ledger: [
      {
        id: 'led-p12-1',
        materialId: 'p12-mat-mistake',
        fiscalYearBE: 2570,
        entryDate: todayIso,
        partyDescription: 'รับจาก (ร้านทดสอบ)',
        docNo: 'สว 10/2570',
        lotId: 'LOT-70-p12-1',
        unitPrice: 45,
        inQty: 6,
        inAmount: 270,
        outQty: 0,
        outAmount: 0,
        balanceQty: 6,
        balanceAmount: 270,
        accountingNote: 'บันทึกบัญชีเดบิท',
        createdAt: nowIso,
      },
      {
        id: 'led-p12-2',
        materialId: 'p12-mat-used',
        fiscalYearBE: 2570,
        entryDate: todayIso,
        partyDescription: 'รับจาก (ร้านดินสอสี)',
        docNo: 'สว 13/2570',
        lotId: 'LOT-70-p12-2',
        unitPrice: 120,
        inQty: 20,
        inAmount: 2400,
        outQty: 0,
        outAmount: 0,
        balanceQty: 20,
        balanceAmount: 2400,
        accountingNote: 'บันทึกบัญชีเดบิท',
        createdAt: nowIso,
      },
      {
        id: 'led-p12-3',
        materialId: 'p12-mat-used',
        fiscalYearBE: 2570,
        entryDate: todayIso,
        partyDescription: 'จ่ายให้ นางสาวณกัญญา ดีเบา',
        docNo: 'บว. 05/2570',
        lotId: 'LOT-70-p12-2',
        unitPrice: 120,
        inQty: 0,
        inAmount: 0,
        outQty: 3,
        outAmount: 360,
        balanceQty: 17,
        balanceAmount: 2040,
        accountingNote: 'เบิกใช้ราชการ',
        createdAt: nowIso,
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

test('Phase 12 UX & Two-Step Safe Delete across Mobile (/m/inventory) and PC (MaterialFifoTab)', async ({
  page,
}) => {
  test.setTimeout(120000);

  const root = process.env.SARABUN_E2E_DATA_ROOT!;
  expect(fs.existsSync(path.join(root, 'SAFETY-TEST-ONLY'))).toBe(true);
  seedPhase12State(path.join(root, 'data/sarabun.sqlite'));

  // ── Part 1: Mobile (/m/inventory @ 390x844) ──
  await page.setViewportSize({width: 390, height: 844});
  await page.goto('/m/inventory');
  await expect(page.getByRole('heading', {name: 'คลังพัสดุกองสวัสดิการฯ'})).toBeVisible({
    timeout: 15000,
  });

  await page.getByRole('button', {name: 'ตรวจพัสดุ'}).click();
  await page.getByRole('tab', {name: /รับเข้า\/เพิ่มพัสดุ/}).click();

  // Verify 4 unified view tabs exist inside Filter Bottom Sheet (Phase 24.3)
  await page.getByTestId('mobile-manage-filter-btn').click();
  const mobileTabs = page.getByTestId('mobile-manage-view-tabs');
  await expect(mobileTabs.getByRole('tab', {name: 'คงเหลือพร้อมเบิก'})).toBeVisible();
  await expect(mobileTabs.getByRole('tab', {name: 'ใกล้หมด / หมด'})).toBeVisible();
  await expect(mobileTabs.getByRole('tab', {name: 'ประวัติเบิก-รับเข้า'})).toBeVisible();
  await expect(mobileTabs.getByRole('tab', {name: 'รายการทั้งหมด'})).toBeVisible();
  await page.getByRole('button', {name: 'ตกลง'}).click();

  // Verify NO 1-click delete/trash button on main cards
  const mistakeCard = page.locator('[data-manage-material-id="p12-mat-mistake"]');
  await expect(mistakeCard).toBeVisible();
  await expect(mistakeCard.getByRole('button', {name: /ลบ/})).toHaveCount(0);

  // Verify movement timeline tab displays timestamps via Filter Bottom Sheet
  await page.getByTestId('mobile-manage-filter-btn').click();
  await page.getByTestId('mobile-manage-view-tabs').getByRole('tab', {name: 'ประวัติเบิก-รับเข้า'}).click();
  await page.getByRole('button', {name: 'ตกลง'}).click();
  await expect(page.getByTestId('mobile-movement-timeline')).toContainText('นางสาวณกัญญา ดีเบา');
  await expect(page.getByTestId('mobile-movement-timeline')).toContainText('ตัดสต๊อกแล้ว');

  // Switch back -> open Detail Sheet -> Tab 3 -> Danger Zone -> 2-step typed confirm hard-delete
  await page.getByRole('button', {name: 'ล้างตัวกรองสถานะ'}).click();
  await mistakeCard.getByRole('button', {name: /รายละเอียด/}).click();

  const drawer = page.getByTestId('material-detail-drawer');
  await expect(drawer).toBeVisible();
  await drawer.getByRole('tab', {name: 'แก้ไข / ลบรายการ'}).click();
  await expect(drawer.getByTestId('material-danger-zone')).toBeVisible();
  await drawer.getByTestId('open-delete-confirm-btn').click();

  const confirmModal = page.getByTestId('delete-material-confirm-modal');
  await expect(confirmModal).toBeVisible();
  await expect(confirmModal.getByTestId('delete-mode-badge')).toHaveText('ลบถาวร');

  const submitBtn = confirmModal.getByTestId('delete-confirm-submit');
  await expect(submitBtn).toBeDisabled();

  await confirmModal.getByTestId('delete-confirm-input').fill('คำผิด');
  await expect(submitBtn).toBeDisabled();

  await confirmModal.getByTestId('delete-confirm-input').fill('ยืนยันการลบ');
  await expect(submitBtn).toBeEnabled();
  await submitBtn.click();

  await expect(confirmModal).toHaveCount(0);
  await expect(page.locator('[data-manage-material-id="p12-mat-mistake"]')).toHaveCount(0);

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);

  // ── Part 2: PC (/?view=inventory @ 1440x1000) ──
  await page.setViewportSize({width: 1440, height: 1000});
  await page.goto('/?view=inventory');
  await expect(page.getByTestId('pc-inventory-view-tabs')).toBeVisible({timeout: 20000});

  // Verify clean 5-column table
  const thCount = await page.getByTestId('pc-clean-5col-table').locator('thead th').count();
  expect(thCount).toBe(5);

  const usedRow = page.getByTestId('material-row-p12-mat-used');
  await expect(usedRow).toBeVisible();
  await expect(usedRow.getByRole('button', {name: /ลบ/})).toHaveCount(0);

  // Verify PC timeline tab shows Arabic timestamp & running doc no
  const pcTabs = page.getByTestId('pc-inventory-view-tabs');
  await pcTabs.getByRole('tab', {name: 'ประวัติเบิก-รับเข้า'}).click();
  await expect(page.getByTestId('pc-movement-timeline')).toContainText('บว. 05/2570');

  // Switch back -> open Slide-Over Drawer -> Danger Zone -> Soft-Archive item with committed history
  await pcTabs.getByRole('tab', {name: 'คงเหลือพร้อมเบิก'}).click();
  await usedRow.click();

  const pcDrawer = page.getByTestId('material-detail-drawer');
  await expect(pcDrawer).toBeVisible();
  await pcDrawer.getByRole('tab', {name: 'แก้ไข / ลบรายการ'}).click();
  await pcDrawer.getByTestId('open-delete-confirm-btn').click();

  const pcConfirm = page.getByTestId('delete-material-confirm-modal');
  await expect(pcConfirm.getByTestId('delete-mode-badge')).toHaveText('ปิดใช้งานถาวร');
  await expect(pcConfirm.getByTestId('delete-confirm-submit')).toBeDisabled();
  await pcConfirm.getByTestId('delete-confirm-input').fill('ยืนยันการลบ');
  await expect(pcConfirm.getByTestId('delete-confirm-submit')).toBeEnabled();
  await pcConfirm.getByTestId('delete-confirm-submit').click();

  await expect(pcConfirm).toHaveCount(0);
  await expect(page.getByTestId('material-row-p12-mat-used')).toHaveCount(0);

  // Verify archived item appears when toggling "แสดงรายการที่ปิดใช้งาน (Archived)" in Tab 4
  await pcTabs.getByRole('tab', {name: 'รายการทั้งหมด'}).click();
  await page.getByLabel('แสดงรายการที่ปิดใช้งาน (Archived)').check();
  await expect(page.getByTestId('material-row-p12-mat-used')).toBeVisible();
});
