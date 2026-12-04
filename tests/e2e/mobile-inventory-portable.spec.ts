import {expect, test} from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import sharp from 'sharp';

test.skip(!process.env.SARABUN_E2E_DATA_ROOT, 'Disposable installation only');

test.use({viewport: {width: 390, height: 844}});

test('Phase 9 Portable Mobile Inventory (/m/inventory @ 390x844): add item with photo, stock-in, quick FIFO withdraw, pending queue commit, zero horizontal overflow', async ({
  page,
}) => {
  test.setTimeout(120000);

  const root = process.env.SARABUN_E2E_DATA_ROOT!;
  expect(fs.existsSync(path.join(root, 'SAFETY-TEST-ONLY'))).toBe(true);

  // Reset disposable inventory_domain_state for deterministic test run
  const dbPath = path.join(root, 'data/sarabun.sqlite');
  const conn = new DatabaseSync(dbPath);
  conn.exec(
    'CREATE TABLE IF NOT EXISTS inventory_domain_state (id TEXT PRIMARY KEY, data TEXT NOT NULL, version INTEGER NOT NULL, updated_at TEXT NOT NULL)',
  );
  conn.prepare("DELETE FROM inventory_domain_state WHERE id = 'default'").run();
  conn.close();

  // Generate a real sample PNG photo in memory
  const samplePng = await sharp({
    create: {width: 600, height: 600, channels: 3, background: {r: 37, g: 99, b: 235}},
  })
    .png()
    .toBuffer();

  await page.goto('/m/inventory');
  await expect(page.getByRole('heading', {name: 'คลังพัสดุกองสวัสดิการฯ'})).toBeVisible({
    timeout: 15000,
  });

  // 1. Go to "ตรวจพัสดุ" -> "รับเข้า/เพิ่มพัสดุ" -> add a new material item with photo
  await page.getByRole('button', {name: 'ตรวจพัสดุ'}).click();
  await page.getByRole('tab', {name: /รับเข้า\/เพิ่มพัสดุ/}).click();
  await page.getByRole('button', {name: '+ เพิ่มรายการวัสดุใหม่'}).click();

  const itemDialog = page.getByRole('dialog', {name: 'เพิ่มรายการวัสดุใหม่'});
  await expect(itemDialog).toBeVisible();

  await itemDialog.locator('input[type="file"]').setInputFiles({
    name: 'paper-a4.png',
    mimeType: 'image/png',
    buffer: samplePng,
  });
  await expect(itemDialog.getByText('แตะเพื่อเปลี่ยนรูปอุปกรณ์')).toBeVisible({timeout: 15000});

  await itemDialog.getByLabel('ชื่อวัสดุ *').fill('กระดาษ A4 มือถือ');
  await itemDialog.getByLabel('หน่วยนับ *').fill('รีม');
  await itemDialog.getByRole('button', {name: 'บันทึกรายการวัสดุใหม่'}).click();
  await expect(itemDialog).toHaveCount(0);
  await expect(page.getByText('กระดาษ A4 มือถือ').first()).toBeVisible();

  // 2. Record Stock-In: 10 units @ 120 THB
  await page.getByRole('button', {name: '+ รับพัสดุเข้าคลัง (ซื้อเพิ่ม / ยกมา)'}).click();
  const intakeDialog = page.getByRole('dialog', {name: 'รับพัสดุเข้าคลัง'});
  await expect(intakeDialog).toBeVisible();
  await intakeDialog.getByLabel('จำนวนรับเข้า *').fill('10');
  await intakeDialog.getByLabel('ราคาต่อหน่วย (บาท) *').fill('120');
  await intakeDialog.getByLabel('เลขที่ใบสั่งซื้อ / ใบเสร็จ (ถ้ามี)').fill('สว 88/2569');
  await intakeDialog.getByRole('button', {name: 'ยืนยันรับเข้าคลัง'}).click();
  await expect(intakeDialog).toHaveCount(0);

  // 3. Switch to "เบิกพัสดุ" -> verify photo card & 10 available -> tap "+ เบิก" and increment to 3
  await page.getByRole('button', {name: 'เบิกพัสดุ'}).click();
  const card = page.locator('[data-mobile-material-id]', {hasText: 'กระดาษ A4 มือถือ'}).first();
  await expect(card).toContainText('กระดาษ A4 มือถือ');
  await expect(card).toContainText('พร้อมเบิก 10 รีม');
  await expect(card.locator('img')).toBeVisible();

  await card.getByRole('button', {name: 'เบิก'}).click();
  await card.getByRole('button', {name: /เพิ่มจำนวน/}).click();
  await card.getByRole('button', {name: /เพิ่มจำนวน/}).click();
  await expect(card.locator('.mi-stepper span')).toHaveText('3');

  // Open Cart Sheet -> Reserve (PENDING_SIGNATURE)
  await page.getByRole('button', {name: /ดำเนินการเบิก/}).click();
  const cartDialog = page.getByRole('dialog', {name: 'ยืนยันการเบิกพัสดุ'});
  await expect(cartDialog).toBeVisible();
  await expect(cartDialog).toContainText('360.00');
  await cartDialog.getByLabel('ชื่อผู้เบิก *', {exact: true}).fill('นายสมชาย ภาคสนาม');
  await cartDialog.getByRole('button', {name: /จองยอด & รอกลับไปพิมพ์ใบเบิกที่ PC/}).click();
  await expect(cartDialog).toHaveCount(0);

  // 4. Verify Pending Queue badge increments to 1 -> commit signature -> stock drops to 7
  await expect(page.getByTestId('pending-badge')).toHaveText('1');
  await page.getByRole('button', {name: 'ตรวจพัสดุ'}).click();
  await page.getByRole('tab', {name: /ใบเบิกค้างเซ็น/}).click();
  await expect(page.getByText('นายสมชาย ภาคสนาม')).toBeVisible();
  await page.getByRole('button', {name: /ยืนยันเซ็นรับแล้ว/}).click();
  await expect(page.getByText('ไม่มีใบเบิกรอเซ็นรับ')).toBeVisible({timeout: 15000});

  // Switch back to "เบิกพัสดุ" -> assert 7 units remaining AND zero horizontal overflow at 390px!
  await page.getByRole('button', {name: 'เบิกพัสดุ'}).click();
  await expect(card).toContainText('พร้อมเบิก 7 รีม');

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
});
