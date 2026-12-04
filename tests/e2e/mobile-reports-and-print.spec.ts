import {expect, test} from '@playwright/test';

test.describe('Phase 16: Mobile Full Reports, Cut-Off Tab & Identical A4 Print (390x844)', () => {
  test.use({viewport: {width: 390, height: 844}});

  test('1-tap INV-01 print after requisition + INV-04 Q1 cut-off report + INV-02 stock card with zero overflow', async ({
    page,
  }) => {
    // Seed a self-contained material + FIFO lot so the test passes even on an empty E2E DB
    await page.goto('/m/inventory');
    await expect(page.getByRole('heading', {name: 'คลังพัสดุกองสวัสดิการฯ'})).toBeVisible();

    const origin = new URL(page.url()).origin;
    const createItemRes = await page.request.post('/api/inventory/items', {
      headers: {Origin: origin},
      data: {
        name: 'กระดาษถ่ายเอกสาร A4 ทดสอบพิมพ์',
        categoryCode: '01',
        categoryType: 'วัสดุสำนักงาน',
        specification: '80 แกรม 500 แผ่น',
        unit: 'รีม',
        storageLocation: 'ตู้พัสดุ ๑',
        minStockQty: 2,
      },
    });
    expect(createItemRes.ok()).toBeTruthy();
    const createdItemJson = (await createItemRes.json()) as {
      material?: {id: string};
      sync?: {materials: Array<{id: string; name: string}>};
    };
    const matId =
      createdItemJson.material?.id ??
      createdItemJson.sync?.materials.find(m => m.name === 'กระดาษถ่ายเอกสาร A4 ทดสอบพิมพ์')?.id;
    expect(matId).toBeTruthy();

    const intakeRes = await page.request.post('/api/inventory/intake', {
      headers: {Origin: origin},
      data: {
        materialId: matId,
        initialQty: 15,
        unitPrice: 120,
        vendorName: 'ร้านทดสอบพัสดุ',
        referenceDocNo: 'สว 16/2569',
      },
    });
    expect(intakeRes.ok()).toBeTruthy();

    await page.reload();
    await expect(page.getByRole('heading', {name: 'คลังพัสดุกองสวัสดิการฯ'})).toBeVisible();

    // Ensure 4 streamlined LINE-ready bottom nav tabs render cleanly with zero horizontal overflow
    const navButtons = page.locator('nav[aria-label="เมนูหลักมือถือ"] button');
    await expect(navButtons).toHaveCount(4);
    const initialOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(initialOverflow).toBeLessThanOrEqual(1);

    // 1. Submit a requisition from Quick Withdraw and verify 1-tap INV-01 A4 Print Sheet
    const card = page.locator(`[data-mobile-material-id="${matId}"]`);
    await expect(card).toBeVisible({timeout: 15000});
    await card.getByRole('button', {name: 'เบิก'}).click();

    await page.getByRole('button', {name: /ดำเนินการเบิก/}).click();
    const reqDialog = page.getByRole('dialog', {name: 'ยืนยันการเบิกพัสดุ'});
    await expect(reqDialog).toBeVisible();

    await reqDialog.getByLabel('ชื่อผู้เบิก *', {exact: true}).fill('นางสาวทดสอบ ระบบมือถือ');
    await reqDialog.getByRole('button', {name: /จองยอด & รอกลับไปพิมพ์ใบเบิกที่ PC/}).click();
    await expect(reqDialog).toHaveCount(0, {timeout: 15000});

    // Confirmation banner with 1-tap "พิมพ์ใบเบิกวัสดุ (INV-01)" button
    const printInv01Btn = page.getByRole('button', {name: /พิมพ์ใบเบิกวัสดุ \(INV-01\)/});
    await expect(printInv01Btn).toBeVisible({timeout: 10000});
    await printInv01Btn.click();

    const printSheet = page.getByTestId('mobile-a4-print-sheet');
    await expect(printSheet).toBeVisible();
    const previewIframe = page.getByTestId('mobile-a4-preview-iframe');
    await expect(previewIframe).toBeVisible({timeout: 15000});
    const inv01Html = await previewIframe.getAttribute('srcdoc');
    expect(inv01Html).toContain('ใบเบิกวัสดุ');
    expect(inv01Html).toContain('@page');

    const sheetOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(sheetOverflow).toBeLessThanOrEqual(1);

    await printSheet.getByRole('button', {name: 'ปิดหน้าต่างพิมพ์เอกสาร'}).click();
    await expect(printSheet).toBeHidden();

    // 2. Switch to 5th tab "รายงาน / ตัดพัสดุ" and verify Q1 Cover Page & INV-04 A4 Print Sheet
    await page.locator('nav[aria-label="เมนูหลักมือถือ"]').getByRole('button', {name: /รายงาน/}).click();
    const coverCard = page.getByTestId('mobile-live-cover-preview');
    await expect(coverCard).toBeVisible();

    await page.getByRole('tab', {name: 'ไตรมาส 1 (ต.ค.–ธ.ค.)'}).click();
    await expect(coverCard).toContainText('ไตรมาสที่ 1');
    await expect(coverCard).toContainText('ต.ค.');
    await expect(coverCard).toContainText('ธ.ค.');
    await expect(coverCard).toContainText('รับซื้อระหว่างงวด');
    await expect(coverCard).toContainText('เบิกจ่ายระหว่างงวด');
    await expect(coverCard).toContainText('คงเหลือสุทธิ');

    const reportsOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(reportsOverflow).toBeLessThanOrEqual(1);

    // Open INV-04 A4 Preview
    await page.getByRole('button', {name: /ดู \/ พิมพ์รายงานตัดพัสดุ \(INV-04\)/}).click();
    await expect(printSheet).toBeVisible();
    await expect(previewIframe).toBeVisible({timeout: 15000});
    const inv04Html = await previewIframe.getAttribute('srcdoc');
    expect(inv04Html).toContain('รายงานสรุปการรับ-จ่าย และวัสดุคงเหลือ');
    expect(inv04Html).toContain('ไตรมาสที่ ๑');
    expect(inv04Html).toContain('เดือนตุลาคม');
    expect(inv04Html).toContain('เดือนธันวาคม');

    await printSheet.getByRole('button', {name: 'ปิดหน้าต่างพิมพ์เอกสาร'}).click();
    await expect(printSheet).toBeHidden();

    // 3. Switch to "ตรวจพัสดุ" -> "รับเข้า/เพิ่มพัสดุ" -> open MaterialDetailDrawer -> Tab 2 -> open INV-02 A4 Preview
    await page.getByRole('button', {name: 'ตรวจพัสดุ'}).click();
    await page.getByRole('tab', {name: /รับเข้า\/เพิ่มพัสดุ/}).click();
    const firstCard = page.locator('.mi-list-card').first();
    await expect(firstCard).toBeVisible();
    await firstCard.getByRole('button', {name: /รายละเอียด|ดูรายละเอียด|ประวัติ/}).first().click();

    const drawer = page.getByRole('dialog');
    await expect(drawer).toBeVisible();
    await drawer.getByRole('tab', {name: /ประวัติเฉพาะชิ้นนี้/}).click();
    const printInv02Btn = drawer.getByRole('button', {name: /ดู \/ พิมพ์บัญชีวัสดุ \(INV-02\)/});
    await expect(printInv02Btn).toBeVisible();
    await printInv02Btn.click();

    await expect(printSheet).toBeVisible();
    await expect(previewIframe).toBeVisible({timeout: 15000});
    const inv02Html = await previewIframe.getAttribute('srcdoc');
    expect(inv02Html).toContain('บัญชีวัสดุ');

    await printSheet.getByRole('button', {name: 'ปิดหน้าต่างพิมพ์เอกสาร'}).click();
    await expect(printSheet).toBeHidden();
  });
});
