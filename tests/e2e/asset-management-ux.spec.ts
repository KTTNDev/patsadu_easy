import {expect, test} from '@playwright/test';

const TEST_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

test.describe('Phase 20: Asset Management Visual UX & Location Tracking', () => {
  test('Mobile 390x844: add asset with photo & location -> move location -> verify timeline -> two-step safe delete', async ({
    page,
  }) => {
    await page.setViewportSize({width: 390, height: 844});

    // Sign in via demo auth if redirected, or go directly to /m/inventory
    await page.goto('/m/inventory');
    if (page.url().includes('/login')) {
      await page.getByLabel(/ชื่อผู้ใช้|Username/i).fill('admin');
      await page.getByLabel(/รหัสผ่าน|Password/i).fill('sarabun2568');
      await page.getByRole('button', {name: /เข้าสู่ระบบ/i}).click();
      await page.waitForURL(/\/m\/inventory/);
    }

    // Wait for bottom navigation and switch to ครุภัณฑ์ tab
    await expect(page.getByRole('navigation', {name: 'เมนูหลักมือถือ'})).toBeVisible({timeout: 15000});
    await page.getByRole('button', {name: /ครุภัณฑ์/i}).click();
    await expect(page.getByRole('button', {name: 'เพิ่มครุภัณฑ์', exact: true})).toBeVisible();

    const uniqueSuffix = String(Date.now()).slice(-5);
    const assetName = `โปรเจกเตอร์ทดสอบ-${uniqueSuffix}`;
    const assetCode = `7440-999-${uniqueSuffix}/69`;

    // 1. Add new asset with photo and storageLocation = "ห้องธุรการ"
    await page.getByRole('button', {name: 'เพิ่มครุภัณฑ์', exact: true}).click();
    const addDialog = page.getByRole('dialog', {name: /เพิ่มครุภัณฑ์|แก้ไขครุภัณฑ์/i});
    await expect(addDialog).toBeVisible();

    // Upload 1x1 PNG photo
    const fileInput = addDialog.locator('input[type="file"]');
    await fileInput.setInputFiles({
      name: 'projector.png',
      mimeType: 'image/png',
      buffer: Buffer.from(TEST_PNG_BASE64, 'base64'),
    });

    await addDialog.locator('#mi-asset-code').fill(assetCode);
    await addDialog.locator('#mi-asset-name').fill(assetName);
    await addDialog.locator('#mi-asset-loc').fill('ห้องธุรการ');
    await addDialog.getByRole('button', {name: /บันทึก/i}).click();
    await expect(addDialog).not.toBeVisible({timeout: 15000});

    // 2. Verify visual card appears with "ห้องธุรการ"
    const assetCard = page.locator('article').filter({hasText: assetName}).first();
    await expect(assetCard).toBeVisible({timeout: 10000});
    await expect(assetCard).toContainText('ห้องธุรการ');

    // 3. Open Asset Detail Sheet and execute "ย้ายที่เก็บ" to "ห้องประชุม"
    await assetCard.getByText(assetName).click();
    const detailDialog = page.getByRole('dialog', {name: new RegExp(`รายละเอียดครุภัณฑ์.*${assetName}`)});
    await expect(detailDialog).toBeVisible();
    await expect(detailDialog.getByTestId('asset-detail-location')).toContainText('ห้องธุรการ');

    await detailDialog.getByRole('button', {name: 'ย้ายที่เก็บ'}).click();
    const moveDialog = page.getByRole('dialog', {name: /ย้ายที่เก็บครุภัณฑ์/i});
    await expect(moveDialog).toBeVisible();
    await moveDialog.locator('#mi-move-to').fill('ห้องประชุม');
    await moveDialog.getByRole('button', {name: /ยืนยันย้ายที่เก็บ/i}).click();
    await expect(moveDialog).not.toBeVisible({timeout: 15000});

    // 4. Verify badge updated to "ห้องประชุม" and locationHistory shows "ห้องธุรการ" -> "ห้องประชุม"
    await expect(detailDialog.getByTestId('asset-detail-location')).toContainText('ห้องประชุม');
    await detailDialog.getByRole('tab', {name: /ประวัติ/i}).click();
    const timeline = detailDialog.getByTestId('asset-location-timeline');
    await expect(timeline).toBeVisible();
    await expect(timeline).toContainText('ห้องธุรการ');
    await expect(timeline).toContainText('ห้องประชุม');

    // 5. Switch to "แก้ไข / ลบ" tab -> verify two-step typed confirmation safe delete
    await detailDialog.getByRole('tab', {name: /แก้ไข \/ ลบ/i}).click();
    await detailDialog.getByRole('button', {name: /จัดเก็บ \(Archive\) ครุภัณฑ์|ลบครุภัณฑ์ถาวร/i}).click();

    const confirmBtn = detailDialog.getByTestId('asset-confirm-delete-btn');
    await expect(confirmBtn).toBeDisabled();

    const confirmInput = detailDialog.getByLabel('พิมพ์คำยืนยันการลบครุภัณฑ์');
    await confirmInput.fill('ผิดพลาด');
    await expect(confirmBtn).toBeDisabled();

    await confirmInput.fill('ยืนยันการลบ');
    await expect(confirmBtn).toBeEnabled();
    await confirmBtn.click();

    // After archiving/deleting, detail sheet closes and asset is no longer in visible grid
    await expect(detailDialog).not.toBeVisible({timeout: 15000});
    await expect(page.locator('article').filter({hasText: assetName})).toHaveCount(0);
  });
});
