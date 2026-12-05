import {expect, test} from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import sharp from 'sharp';

test.skip(!process.env.SARABUN_E2E_DATA_ROOT, 'Disposable installation only');

test.use({viewport: {width: 390, height: 844}});

test('Phase 10 Mobile Visual UX, Requisition Form Edit/Delete & Staff Directory CRUD (390x844)', async ({
  page,
}) => {
  test.setTimeout(120000);

  const root = process.env.SARABUN_E2E_DATA_ROOT!;
  expect(fs.existsSync(path.join(root, 'SAFETY-TEST-ONLY'))).toBe(true);

  // Reset disposable inventory_domain_state
  const dbPath = path.join(root, 'data/sarabun.sqlite');
  const conn = new DatabaseSync(dbPath);
  conn.exec(
    'CREATE TABLE IF NOT EXISTS inventory_domain_state (id TEXT PRIMARY KEY, data TEXT NOT NULL, version INTEGER NOT NULL, updated_at TEXT NOT NULL)',
  );
  conn.prepare("DELETE FROM inventory_domain_state WHERE id = 'default'").run();
  conn.close();

  const photoBlue = await sharp({
    create: {width: 400, height: 400, channels: 3, background: {r: 37, g: 99, b: 235}},
  })
    .png()
    .toBuffer();

  // Seed 2 items with real photos + 10 stock each via mobile API so we can test the visual UX immediately
  await page.goto('/m/inventory');
  await expect(page.getByRole('heading', {name: 'คลังพัสดุกองสวัสดิการฯ'})).toBeVisible({
    timeout: 15000,
  });

  // Upload photo once & create 2 visual items + stock-in 10 each
  await page.getByRole('button', {name: 'ตรวจพัสดุ'}).click();
  await page.getByRole('tab', {name: /รับเข้า\/เพิ่มพัสดุ/}).click();

  for (const [name, unit] of [
    ['กระดาษ A4 รูปภาพ', 'รีม'],
    ['ปากกาน้ำเงิน รูปภาพ', 'แท่ง'],
  ] as const) {
    // Phase 24.3: Open FAB -> Mini Action Sheet -> เพิ่มรายการวัสดุใหม่
    await page.getByTestId('mobile-inspect-fab').click();
    await page.getByRole('button', {name: /เพิ่มรายการวัสดุใหม่/}).click();
    const dlg = page.getByRole('dialog', {name: 'เพิ่มรายการวัสดุใหม่'});
    await dlg.locator('input[type="file"]').setInputFiles({
      name: 'item.png',
      mimeType: 'image/png',
      buffer: photoBlue,
    });
    await expect(dlg.getByText('แตะเพื่อเปลี่ยนรูปอุปกรณ์')).toBeVisible({timeout: 15000});
    await dlg.getByLabel('ชื่อวัสดุ *').fill(name);
    await dlg.getByLabel('หน่วยนับ *').fill(unit);
    await dlg.getByRole('button', {name: 'บันทึกรายการวัสดุใหม่'}).click();
    await expect(dlg).toHaveCount(0);

    // Intake 10 units
    await page
      .locator('[data-manage-material-id]', {hasText: name})
      .first()
      .getByRole('button', {name: 'รับเข้า'})
      .click();
    const intakeDlg = page.getByRole('dialog', {name: 'รับพัสดุเข้าคลัง'});
    await intakeDlg.getByLabel('จำนวนรับเข้า *').fill('10');
    await intakeDlg.getByLabel('ราคาต่อหน่วย (บาท) *').fill('50');
    await intakeDlg.getByRole('button', {name: 'ยืนยันรับเข้าคลัง'}).click();
    await expect(intakeDlg).toHaveCount(0);
  }

  // 1. Visual Grid: verify both equipment photos render & select both items (2 + 1)
  await page.getByRole('button', {name: 'เบิกพัสดุ'}).click();
  const card1 = page.locator('[data-mobile-material-id]', {hasText: 'กระดาษ A4 รูปภาพ'});
  const card2 = page.locator('[data-mobile-material-id]', {hasText: 'ปากกาน้ำเงิน รูปภาพ'});
  await expect(card1.locator('img')).toBeVisible();
  await expect(card2.locator('img')).toBeVisible();

  await card1.getByRole('button', {name: 'เบิก'}).click();
  await card1.getByRole('button', {name: /เพิ่มจำนวน/}).click();
  await card2.getByRole('button', {name: 'เบิก'}).click();

  // 2. Open RequisitionFormSheet -> verify 48x48 photo thumbs inside form -> inline "+ เพิ่มชื่อเจ้าหน้าที่ใหม่ลงฐานข้อมูล"
  await page.getByRole('button', {name: /ดำเนินการเบิก/}).click();
  const formDlg = page.getByRole('dialog', {name: 'ยืนยันการเบิกพัสดุ'});
  await expect(formDlg).toBeVisible();
  await expect(formDlg.locator('[data-form-line-id] img')).toHaveCount(2);

  await formDlg.getByRole('button', {name: 'เพิ่มรายชื่อ'}).click();
  await formDlg.getByLabel('ชื่อ-สกุลเจ้าหน้าที่ใหม่').fill('นายธนพล ทดสอบมือถือ');
  await formDlg.getByLabel('ชื่อเล่น/ปุ่มลัด').fill('พี่ธนพล');
  await formDlg.getByRole('button', {name: 'บันทึก', exact: true}).click();
  await expect(formDlg.getByLabel('ชื่อผู้เบิก *', {exact: true})).toHaveValue('นายธนพล ทดสอบมือถือ');

  await formDlg.getByRole('button', {name: /จองยอดรอเซ็น/}).click();
  await expect(formDlg).toHaveCount(0);

  // 3. Pending Queue -> tap "แก้ไขใบเบิก" -> change item 1 qty 2 -> 3 & delete item 2 -> save -> commit!
  await page.getByRole('button', {name: 'ตรวจพัสดุ'}).click();
  await page.getByRole('tab', {name: /ใบเบิกค้างเซ็น/}).click();
  await expect(page.getByText('นายธนพล ทดสอบมือถือ')).toBeVisible();
  await page.getByRole('button', {name: 'แก้ไขใบเบิก'}).click();

  const editDlg = page.getByRole('dialog', {name: 'แก้ไขใบเบิกพัสดุ'});
  await expect(editDlg).toBeVisible();
  await editDlg.locator('[data-form-line-id]', {hasText: 'กระดาษ A4 รูปภาพ'}).getByRole('button', {name: /เพิ่มจำนวนในฟอร์ม/}).click();
  await editDlg.getByRole('button', {name: /ลบรายการ ปากกาน้ำเงิน รูปภาพ/}).click();
  await expect(editDlg.locator('[data-form-line-id]')).toHaveCount(1);

  await editDlg.getByRole('button', {name: 'บันทึกการแก้ไขใบเบิก'}).click();
  await expect(editDlg).toHaveCount(0);

  // Commit signature
  await page.getByRole('button', {name: /ยืนยันเซ็นรับแล้ว/}).click();
  await expect(page.getByText('ไม่มีใบเบิกรอเซ็นรับ')).toBeVisible({timeout: 15000});

  // 4. Verify final stock: item 1 = 7 (10 - 3), item 2 = 10 (deleted from form, reservation released!) + zero overflow
  await page.getByRole('button', {name: 'เบิกพัสดุ'}).click();
  await expect(card1).toContainText('พร้อมเบิก 7 รีม');
  await expect(card2).toContainText('พร้อมเบิก 10 แท่ง');

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
});
