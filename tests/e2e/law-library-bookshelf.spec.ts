import {expect, test} from '@playwright/test';

test.describe('Phase 22: Law Library eBook Bookshelf UX (In-Place)', () => {
  test('renders eBook bookshelf, supports / search, grid toggle, reader drawer, and 2-step delete', async ({page}) => {
    await page.setViewportSize({width: 1440, height: 900});
    await page.goto('/?view=laws');

    const root = page.getByTestId('law-library-bookshelf');
    await expect(root).toBeVisible();
    await expect(root).toHaveAttribute('data-ready', 'true');
    await expect(page.getByTestId('law-total-count')).toContainText('เล่ม');

    const uniqueTitle = `ระเบียบทดสอบชั้นวางหนังสือ ${Date.now()}`;

    // Create a law via existing SQLite-backed modal
    await root.getByRole('button', {name: 'เพิ่มหนังสือ'}).first().click();
    const dialog = page.locator('dialog[open]');
    await expect(dialog).toBeVisible();
    await dialog.locator('input[name="title"]').fill(uniqueTitle);
    await dialog.locator('input[name="category"]').fill('พัสดุและจัดซื้อจัดจ้าง');
    await dialog.locator('input[name="year"]').fill('2569');
    await dialog.locator('input[name="section"]').fill('ข้อ 79');
    await dialog.locator('textarea[name="notes"]').fill('บันทึกสรุปสำหรับทดสอบ eBook Reader Drawer');
    await dialog.getByRole('button', {name: 'บันทึกเข้าคลัง'}).click();

    // Reader drawer opens automatically for the newly saved book
    const drawer = page.getByTestId('law-reader-drawer');
    await expect(drawer).toBeVisible();
    await expect(drawer).toContainText(uniqueTitle);
    await expect(drawer).toContainText('คัดลอกคำอ้างอิง');
    await expect(drawer).toContainText('แทรกเข้าเอกสารร่าง');

    // Close drawer via Escape
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();

    // Press '/' shortcut to focus instant search and find the new book cover
    await page.keyboard.press('/');
    const searchInput = page.getByLabel('ค้นหาหนังสือ');
    await expect(searchInput).toBeFocused();
    await searchInput.fill(uniqueTitle);

    const cover = page.getByTestId('law-book-cover').filter({hasText: uniqueTitle});
    await expect(cover).toHaveCount(1);
    await expect(cover).toHaveAttribute('data-law-kind', 'regulation');

    // Toggle to Dense Grid mode
    await page.getByRole('button', {name: 'แผงรวมทั้งหมด'}).click();
    await expect(page.getByTestId('law-dense-grid')).toBeVisible();
    await expect(cover).toBeVisible();

    // Click cover to reopen Reader Drawer & clean up via 2-step SafeDeleteDialog
    await cover.click();
    await expect(drawer).toBeVisible();
    await drawer.getByRole('button', {name: 'ลบ'}).click();

    const confirmDialog = page.getByRole('dialog', {name: 'ยืนยันการลบหนังสือออกจากคลัง'});
    await expect(confirmDialog).toBeVisible();
    await confirmDialog.getByRole('textbox').fill('ยืนยันการลบ');
    await confirmDialog.getByRole('button', {name: 'ลบหนังสือ'}).click();

    await expect(drawer).toBeHidden();
    await expect(cover).toHaveCount(0);
  });
});
