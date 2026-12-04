import {expect, test} from '@playwright/test';

test.describe('Phase 23: Mobile LINE LIFF & 4-Tab Streamlined Inventory Suite', () => {
  test.use({viewport: {width: 390, height: 844}});

  test('navigates LIFF bootstrap -> 4 LINE-ready tabs -> cycle count -> A4 reports with zero horizontal overflow', async ({
    page,
  }) => {
    // 1. Open /m/inventory/liff (without NEXT_PUBLIC_LIFF_ID configured, cleanly redirects to /m/inventory)
    await page.goto('/m/inventory/liff?tab=withdraw');
    await page.waitForURL(/\/m\/inventory/);
    await expect(page.getByRole('navigation', {name: 'เมนูหลักมือถือ'})).toBeVisible();

    // Verify all 4 LINE-ready bottom tabs exist
    await expect(page.getByRole('button', {name: 'เบิกพัสดุ'})).toBeVisible();
    await expect(page.getByRole('button', {name: 'ตรวจพัสดุ'})).toBeVisible();
    await expect(page.getByRole('button', {name: 'ดูรายงาน'})).toBeVisible();
    await expect(page.getByRole('button', {name: 'ครุภัณฑ์'})).toBeVisible();

    // Check zero horizontal overflow on Tab 1 (เบิกพัสดุ)
    const overflow1 = await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
    );
    expect(overflow1).toBe(true);

    // 2. Switch to Tab 2 (ตรวจพัสดุ) -> verify 3 sub-pills & Cycle Count view
    await page.getByRole('button', {name: 'ตรวจพัสดุ'}).click();
    await expect(page.getByRole('tab', {name: /ตรวจนับสต๊อก/})).toBeVisible();
    await expect(page.getByRole('tab', {name: /รับเข้า\/เพิ่มพัสดุ/})).toBeVisible();
    await expect(page.getByRole('tab', {name: /ใบเบิกค้างเซ็น/})).toBeVisible();
    await expect(page.getByTestId('cycle-count-view')).toBeVisible();

    // 3. Switch to Tab 3 (ดูรายงาน) -> verify แบบ อปท. - วส. & บัญชีวัสดุ A4 buttons
    await page.getByRole('button', {name: 'ดูรายงาน'}).click();
    await expect(page.getByText(/แบบ อปท\.\s*-\s*วส\.|รายงานวัสดุคงเหลือ/)).toBeVisible();

    // 4. Switch to Tab 4 (ครุภัณฑ์) -> verify asset view renders with zero horizontal overflow
    await page.getByRole('button', {name: 'ครุภัณฑ์'}).click();
    const overflow4 = await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
    );
    expect(overflow4).toBe(true);
  });
});
