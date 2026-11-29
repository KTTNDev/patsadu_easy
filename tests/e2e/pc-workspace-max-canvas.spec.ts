import {expect, test} from '@playwright/test';

test.describe('Phase 21: Desktop PC Workspace Max-Canvas & Anti-Slop', () => {
  test('1280x800: 52px rail toggle, 44px topbar, Ctrl+K Command Palette, split-pane studio & Ctrl+\\', async ({
    page,
  }) => {
    await page.setViewportSize({width: 1280, height: 800});
    await page.goto('/');

    if (page.url().includes('/login')) {
      await page.getByLabel(/ชื่อผู้ใช้|Username/i).fill('admin');
      await page.getByLabel(/รหัสผ่าน|Password/i).fill('sarabun2568');
      await page.getByRole('button', {name: /เข้าสู่ระบบ/i}).click();
      await page.waitForURL(url => !url.pathname.includes('/login'));
    }

    // 1. Verify 52px collapsed icon rail by default & 44px single-line top bar
    const sidebar = page.locator('#workspace-navigation');
    await expect(sidebar).toBeVisible({timeout: 15000});
    const collapsedBox = await sidebar.boundingBox();
    expect(collapsedBox?.width).toBeLessThanOrEqual(60);

    const topbar = page.locator('header.topbar.workspace-control-deck');
    await expect(topbar).toBeVisible();
    const topbarBox = await topbar.boundingBox();
    expect(topbarBox?.height).toBeLessThanOrEqual(50);

    // Press `[` to expand rail to ~200px, then `[` again to collapse back to 52px
    await page.keyboard.press('[');
    await expect(sidebar).toHaveAttribute('data-rail-collapsed', 'false');
    await page.keyboard.press('[');
    await expect(sidebar).toHaveAttribute('data-rail-collapsed', 'true');

    // 2. Open Command Palette via Ctrl+K, search "บันทึกข้อความ", and create document
    await page.keyboard.press('Control+k');
    const palette = page.getByTestId('workspace-command-palette');
    await expect(palette).toBeVisible();

    const searchInput = palette.getByRole('textbox');
    await searchInput.fill('หนังสือภายใน');
    await expect(palette.getByRole('option', {name: /สร้างหนังสือภายใน/i}).first()).toBeVisible();
    await palette.getByRole('option', {name: /สร้างหนังสือภายใน/i}).first().click();
    await expect(palette).not.toBeVisible();

    // 3. Verify 50/50 Split-Pane Document Studio + draggable separator + Ctrl+\ mode cycling
    const layout = page.locator('.editor-layout.adjustable-layout');
    await expect(layout).toBeVisible({timeout: 15000});
    await expect(layout).toHaveAttribute('data-pane-mode', 'split');
    await expect(page.getByRole('separator', {name: 'ปรับความกว้างพื้นที่กรอก'})).toBeVisible();

    // Verify floating A4 desk controls with Arabic numerals (0-9)
    const deskControls = page.getByTestId('a4-desk-controls');
    await expect(deskControls).toBeVisible();
    await expect(deskControls).toContainText('พอดีความกว้าง');
    await expect(deskControls).toContainText('85%');
    await expect(deskControls).toContainText('100%');

    // Cycle pane modes with Ctrl+\
    await page.keyboard.press('Control+\\');
    await expect(layout).toHaveAttribute('data-pane-mode', 'form');
    await page.keyboard.press('Control+\\');
    await expect(layout).toHaveAttribute('data-pane-mode', 'preview');
    await page.keyboard.press('Control+\\');
    await expect(layout).toHaveAttribute('data-pane-mode', 'split');

    // Verify A4 iframe renders cleanly
    const iframe = page.locator('iframe[title="ตัวอย่างหนังสือ A4"]');
    await expect(iframe).toBeVisible({timeout: 15000});
  });
});
