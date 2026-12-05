import {expect, test} from '@playwright/test';

test.use({viewport: {width: 390, height: 844}});

test('Phase 24: Mobile Native-App UX/UI Refinement Verification (390x844)', async ({page}) => {
  await page.goto('/m/inventory');
  await expect(page.getByRole('heading', {name: 'คลังพัสดุกองสวัสดิการฯ'})).toBeVisible({
    timeout: 15000,
  });
  await expect(page.getByTestId('chalong-loading-overlay')).toHaveCount(0, {timeout: 15000});

  // 1. Sub-Phase 24.1: Bottom Nav flush at bottom, zero horizontal overflow, uniform Active/Inactive
  const nav = page.locator('nav[aria-label="เมนูหลักมือถือ"]');
  await expect(nav).toBeVisible();
  const navBox = await nav.boundingBox();
  expect(navBox).not.toBeNull();
  expect(Math.round((navBox?.y ?? 0) + (navBox?.height ?? 0))).toBe(844);

  const withdrawNavBtn = nav.getByRole('button', {name: 'เบิกพัสดุ'});
  const inspectNavBtn = nav.getByRole('button', {name: 'ตรวจพัสดุ'});
  const activeStyle = await withdrawNavBtn.evaluate(el => {
    const cs = getComputedStyle(el);
    return {color: cs.color, bg: cs.backgroundColor, fw: cs.fontWeight};
  });
  const inactiveStyle = await inspectNavBtn.evaluate(el => {
    const cs = getComputedStyle(el);
    return {color: cs.color, bg: cs.backgroundColor};
  });
  expect(activeStyle.bg).toBe('rgba(0, 0, 0, 0)');
  expect(activeStyle.color).toBe('rgb(5, 56, 107)');
  expect(inactiveStyle.color).toBe('rgb(148, 163, 184)');

  // 2. Sub-Phase 24.2: Compact header overflow menu + Horizontal Category Pills
  await page.getByRole('button', {name: 'เมนูเพิ่มเติม'}).click();
  await expect(page.getByRole('menuitem', {name: 'รายชื่อเจ้าหน้าที่'})).toBeVisible();
  await expect(page.getByRole('menuitem', {name: 'ความปลอดภัยและประวัติการใช้งาน'})).toBeVisible();
  await page.locator('.mi-menu-backdrop').click({position: {x: 20, y: 300}});

  const catStrip = page.getByRole('tablist', {name: 'หมวดวัสดุ'});
  await expect(catStrip).toBeVisible();
  const firstPillHeight = await catStrip.locator('.mi-cat-pill').first().evaluate(el => el.getBoundingClientRect().height);
  expect(firstPillHeight).toBeGreaterThanOrEqual(34);

  // 3. Sub-Phase 24.4a: 2-column grid + min-h-[40px] withdraw button on QuickWithdrawView
  const gridCols = await page.locator('.mi-grid').first().evaluate(el => {
    const cols = getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/);
    return cols.length;
  });
  expect(gridCols).toBe(2);

  const firstWithdrawBtn = page.locator('.mi-card .mi-btn-subtle').first();
  if ((await firstWithdrawBtn.count()) > 0) {
    const btnH = await firstWithdrawBtn.evaluate(el => el.getBoundingClientRect().height);
    expect(btnH).toBeGreaterThanOrEqual(40);
  }

  // 4. Sub-Phase 24.2c & 24.3: Inspect tab -> hide categories on PendingQueueView, FAB + Filter Sheet
  await inspectNavBtn.click();
  await expect(page.getByTestId('mobile-inspect-fab')).toBeVisible();

  // Switch to Pending sub-tab -> category pills MUST disappear
  await page.getByRole('tab', {name: /ใบเบิกค้างเซ็น/}).click();
  await expect(catStrip).toHaveCount(0);

  // Switch to Manage sub-tab -> FAB Mini Action Sheet & Filter Bottom Sheet
  await page.getByRole('tab', {name: /รับเข้า\/เพิ่มพัสดุ/}).click();
  await expect(catStrip).toBeVisible();

  await page.getByTestId('mobile-inspect-fab').click();
  const fabDialog = page.getByRole('dialog', {name: 'เพิ่มหรือรับพัสดุ'});
  await expect(fabDialog).toBeVisible();
  await expect(fabDialog.getByRole('button', {name: /รับพัสดุเข้าคลัง/})).toBeVisible();
  await expect(fabDialog.getByRole('button', {name: /เพิ่มรายการวัสดุใหม่/})).toBeVisible();
  await fabDialog.getByRole('button', {name: 'ปิด'}).click();
  await expect(fabDialog).toHaveCount(0);

  await page.getByTestId('mobile-manage-filter-btn').click();
  const filterDialog = page.getByRole('dialog', {name: 'ตัวกรองรายการพัสดุ'});
  await expect(filterDialog).toBeVisible();
  await filterDialog.getByRole('tab', {name: 'ใกล้หมด / หมด'}).click();
  await filterDialog.getByRole('button', {name: 'ตกลง'}).click();
  await expect(filterDialog).toHaveCount(0);
  await expect(page.getByRole('button', {name: 'ล้างตัวกรองสถานะ'})).toBeVisible();
  await page.getByRole('button', {name: 'ล้างตัวกรองสถานะ'}).click();

  // 5. Sub-Phase 24.4b: Reports tab -> non-wrapping ใบปะหน้า checkbox
  await nav.getByRole('button', {name: 'ดูรายงาน'}).click();
  const coverLabel = page.locator('label', {hasText: 'ใบปะหน้า'});
  await expect(coverLabel).toBeVisible();
  const coverLabelMetrics = await coverLabel.locator('span').evaluate(el => {
    const cs = getComputedStyle(el);
    return {height: el.getBoundingClientRect().height, whiteSpace: cs.whiteSpace};
  });
  expect(coverLabelMetrics.whiteSpace).toBe('nowrap');
  expect(coverLabelMetrics.height).toBeLessThanOrEqual(24);

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
});
