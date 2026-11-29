import {expect, test} from '@playwright/test';

test.describe('Phase 19: Mobile Official A4 Forms (แบบ อปท. - วส. Portrait & บัญชีวัสดุ Landscape @ 390x844)', () => {
  test.use({viewport: {width: 390, height: 844}});

  test('renders both แบบ อปท. - วส. (Portrait) and บัญชีวัสดุ (Landscape) in MobileA4PrintSheet with zero overflow', async ({
    page,
  }) => {
    await page.goto('/m/inventory');
    await expect(page.getByRole('heading', {name: 'คลังพัสดุกองสวัสดิการฯ'})).toBeVisible();

    const origin = new URL(page.url()).origin;
    const itemRes = await page.request.post('/api/inventory/items', {
      headers: {Origin: origin},
      data: {
        name: 'กระดาษ A4 แบบฟอร์ม อปท.',
        categoryCode: '01',
        categoryType: 'วัสดุสำนักงาน',
        specification: '80 แกรม',
        unit: 'รีม',
        storageLocation: 'ตู้ 1',
        minStockQty: 3,
      },
    });
    expect(itemRes.ok()).toBeTruthy();
    const itemJson = (await itemRes.json()) as {
      material?: {id: string};
      sync?: {materials: Array<{id: string; name: string}>};
    };
    const matId =
      itemJson.material?.id ??
      itemJson.sync?.materials.find(m => m.name === 'กระดาษ A4 แบบฟอร์ม อปท.')?.id;
    expect(matId).toBeTruthy();

    const intakeRes = await page.request.post('/api/inventory/intake', {
      headers: {Origin: origin},
      data: {
        materialId: matId,
        initialQty: 12,
        unitPrice: 115,
        vendorName: 'ร้านเครื่องเขียนฉลอง',
        referenceDocNo: 'สว 19/2569',
      },
    });
    expect(intakeRes.ok()).toBeTruthy();

    await page.reload();
    await expect(page.getByRole('heading', {name: 'คลังพัสดุกองสวัสดิการฯ'})).toBeVisible();

    // Open Tab 5 "รายงาน / ตัดพัสดุ"
    await page.locator('nav[aria-label="เมนูหลักมือถือ"]').getByRole('button', {name: /รายงาน/}).click();
    await expect(page.getByTestId('mobile-print-optws-btn')).toBeVisible();

    // 1. Trigger แบบ อปท. - วส. (A4 Portrait)
    await page.getByTestId('mobile-print-optws-btn').click();
    const printSheet = page.getByTestId('mobile-a4-print-sheet');
    await expect(printSheet).toBeVisible();
    const previewIframe = page.getByTestId('mobile-a4-preview-iframe');
    await expect(previewIframe).toBeVisible({timeout: 15000});

    const optWsHtml = await previewIframe.getAttribute('srcdoc');
    expect(optWsHtml).toContain('size: A4 portrait');
    expect(optWsHtml).toContain('แบบ อปท. - วส.');
    expect(optWsHtml).toContain('รายงานวัสดุคงเหลือ');
    expect(optWsHtml).toContain('ราคาต่อหน่วย (บาท)');
    expect(optWsHtml).toContain('background-color:#D9D9D9');
    expect(optWsHtml).toContain('ผู้อำนวยการกองคลัง');
    expect(optWsHtml).toContain('ปลัดองค์กรปกครองส่วนท้องถิ่น');
    expect(optWsHtml).toContain('ผู้บริหารองค์กรปกครองส่วนท้องถิ่น');

    const portraitOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(portraitOverflow).toBeLessThanOrEqual(1);

    await printSheet.getByRole('button', {name: 'ปิดหน้าต่างพิมพ์เอกสาร'}).click();
    await expect(printSheet).toBeHidden();

    // 2. Trigger เล่มบัญชีวัสดุทั้งกอง (INV-02 Binder A4 Landscape — identical to PC)
    await page.getByTestId('mobile-print-stockcard-binder-btn').click();
    await expect(printSheet).toBeVisible();
    await expect(previewIframe).toBeVisible({timeout: 15000});

    const stockCardHtml = await previewIframe.getAttribute('srcdoc');
    expect(stockCardHtml).toContain('size: A4 landscape');
    expect(stockCardHtml).toContain('บัญชีวัสดุ');
    expect(stockCardHtml).toContain('รับจาก');
    expect(stockCardHtml).toContain('จำนวนเงิน');
    expect(stockCardHtml).toContain('รวมทั้งสิ้น');
    expect(stockCardHtml).toContain('จำนวนอย่างสูง');
    expect(stockCardHtml).toContain('จำนวนอย่างต่ำ');

    const landscapeOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(landscapeOverflow).toBeLessThanOrEqual(1);

    await printSheet.getByRole('button', {name: 'ปิดหน้าต่างพิมพ์เอกสาร'}).click();
    await expect(printSheet).toBeHidden();
  });
});
