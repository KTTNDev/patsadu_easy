import {expect, test} from '@playwright/test';
import JSZip from 'jszip';
import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {PDFDocument} from 'pdf-lib';
import {templateFixture} from '../../src/lib/procurement/__tests__/templates-fixtures';
import {defaultAgency} from '../../src/lib/procurement/presets/default-agency';
import {domainSql} from '../../src/lib/procurement/storage/sql-schema';
import {pdfDefaults, type StoredCase} from '../../src/lib/procurement/workspace/model';

test.skip(!process.env.SARABUN_E2E_DATA_ROOT, 'Disposable installation only');

test('Phase 8 Core-Native Case Folder E2E: Save-to-Folder in Core DocumentForm, live @ref sync, Procurement link, Local Word Handoff ZIP, PDF Binder, Quick Blank Word, Safe Clone, and Dashboard filter', async ({
  page,
}) => {
  test.setTimeout(240000);

  const root = process.env.SARABUN_E2E_DATA_ROOT!;
  expect(fs.existsSync(path.join(root, 'SAFETY-TEST-ONLY'))).toBe(true);

  // Seed deterministic disposable procurement case (PO สว 13/2570, 1,520.00 THB) & reset case_folder_domain_state
  const seededCaseInput = templateFixture(1520);
  const storedCase: StoredCase = {
    caseInput: seededCaseInput,
    agency: defaultAgency,
    version: 1,
    updatedAt: '2026-10-16T09:00:00.000Z',
    dueAcknowledged: false,
    pdfDefaults,
    tracker: {status: 'COMPLETED', workMonth: '2026-10', exportSignDate: '2026-10-15', sortOrder: 1, note: 'E2E Case Folder Link fixture', workflowReminders: []},
    externalFiles: [],
  };

  const dbPath = path.join(root, 'data/sarabun.sqlite');
  const conn = new DatabaseSync(dbPath);
  for (const [table, sql] of Object.entries(domainSql)) {
    conn.exec(`CREATE TABLE IF NOT EXISTS ${table} (${sql})`);
  }
  conn.exec(
    'CREATE TABLE IF NOT EXISTS case_folder_domain_state (id TEXT PRIMARY KEY, data TEXT NOT NULL, version INTEGER NOT NULL, updated_at TEXT NOT NULL)',
  );
  conn.prepare("DELETE FROM case_folder_domain_state WHERE id = 'default'").run();
  conn
    .prepare(
      'INSERT OR REPLACE INTO procurement_domain_cases (id, data, version, updated_at) VALUES (?, ?, ?, ?)',
    )
    .run(storedCase.caseInput.id, JSON.stringify(storedCase), 1, storedCase.updatedAt);
  conn.close();

  // -------------------------------------------------------------------------
  // 1. Save-to-Folder directly inside Core DocumentForm (`internal` memo)
  // -------------------------------------------------------------------------
  await page.goto('/?view=dashboard');
  await page.getByRole('button', {name: 'หนังสือภายใน'}).first().click();
  await expect(page.getByRole('heading', {name: 'จัดทำร่างหนังสือใหม่'})).toBeVisible({timeout: 15000});

  const casePanel = page.locator('[data-case-panel="true"]');
  await expect(casePanel).toBeVisible();

  // Create a brand new CaseFolder inline via "+ สร้างแฟ้มงานใหม่..."
  await casePanel.getByLabel('จัดเก็บเข้าแฟ้มงาน').selectOption('__CREATE_NEW__');
  await casePanel
    .getByLabel('ชื่อแฟ้มงานใหม่')
    .fill('โครงการอบรมพัฒนาศักยภาพผู้สูงอายุ ประจำปี ๒๕๗๐');
  await casePanel.getByRole('button', {name: 'สร้างและผูกแฟ้ม'}).click();
  await expect(casePanel.getByRole('button', {name: 'กลับไปดูลายแทงแฟ้ม'})).toBeVisible({timeout: 15000});

  // Fill Core DocumentForm fields for Doc 1
  await page.getByLabel('ส่วนราชการเจ้าของหนังสือ').fill('เทศบาลตำบลฉลอง');
  await page.getByLabel('เลขที่หนังสือ').fill('ภก ๕๒๘๐๖/1510');
  await page.getByLabel('วันที่หนังสือ').fill('2026-10-15');
  await page.getByLabel('เรื่อง / ชื่อร่าง').fill('ขออนุมัติดำเนินการโครงการอบรมผู้สูงอายุ');
  await page.getByLabel('ผู้รับหนังสือ').fill('นายกเทศมนตรีตำบลฉลอง');
  await page.locator('#document-body').fill('ขออนุมัติดำเนินการจัดอบรมตามโครงการดังกล่าว');
  await page.getByLabel('ชื่อ–นามสกุลผู้ลงนาม').fill('นายสมชาย ใจดี');
  await page.getByRole('textbox', {name: 'ตำแหน่ง *'}).fill('ผู้อำนวยการกองสวัสดิการสังคม');

  await page.getByRole('button', {name: 'บันทึกร่าง'}).click();
  await expect(page.getByText('บันทึกแล้ว', {exact: true})).toBeVisible({timeout: 15000});

  // Jump straight to Case Folder Roadmap from Core DocumentForm!
  await casePanel.getByRole('button', {name: 'กลับไปดูลายแทงแฟ้ม'}).click();
  await expect(page.getByRole('heading', {name: /โครงการอบรมพัฒนาศักยภาพผู้สูงอายุ/})).toBeVisible({
    timeout: 15000,
  });

  const roadmap = page.getByRole('complementary', {name: 'ลายแทงประจำแฟ้ม'});
  await expect(roadmap).toContainText('ขออนุมัติดำเนินการโครงการอบรมผู้สูงอายุ');
  await expect(roadmap).toContainText('๑๕๑๐');

  // Set shared variable `eventDate`, leaving `eventLocation` empty to trigger yellow blank highlight in Word ZIP
  await page.locator('#cf-var-eventDate').fill('2026-11-20');
  await page.getByRole('button', {name: 'บันทึกแฟ้มงาน'}).click();
  await expect(page.locator('.cf-notice')).toContainText('บันทึกแฟ้มงานสารบรรณเรียบร้อยแล้ว');

  // -------------------------------------------------------------------------
  // 2. Create Doc 2 (`order`) in Core from Roadmap + Live `@ อ้างอิงเอกสารในแฟ้ม`
  // -------------------------------------------------------------------------
  await roadmap.getByRole('button', {name: /\+ สร้างเอกสารในระบบ Core/}).click();
  await roadmap.getByRole('button', {name: 'คำสั่ง', exact: true}).click();
  await expect(page.getByRole('heading', {name: 'แก้ไขร่างหนังสือ'})).toBeVisible({timeout: 15000});

  await page.getByLabel('เลขที่หนังสือ').fill('250/2570');
  await page.getByLabel('วันที่หนังสือ').fill('2026-10-16');
  await page.getByLabel('เรื่อง / ชื่อร่าง').fill('แต่งตั้งคณะกรรมการดำเนินงานโครงการอบรมผู้สูงอายุ');

  // Focus body & insert live @ref to Doc 1 + empty {{var.eventLocation}}
  const coreBody = page.locator('#document-body');
  await coreBody.fill('อาศัยอำนาจตาม ');
  await coreBody.click();
  const refSelect = casePanel.getByLabel('อ้างอิงเอกสารในแฟ้ม');
  const firstRefValue = await refSelect.locator('option').nth(1).getAttribute('value');
  expect(firstRefValue).toContain('{{ref:');
  await refSelect.selectOption(firstRefValue!);

  const varSelect = casePanel.getByLabel('แทรกตัวแปรแฟ้ม');
  await varSelect.selectOption('eventLocation');

  await page.getByLabel('ชื่อ–นามสกุลผู้ลงนาม').fill('นายธนพร องค์สันติภาพ');
  await page.getByRole('textbox', {name: 'ตำแหน่ง *'}).fill('นายกเทศมนตรีตำบลฉลอง');

  await page.getByRole('button', {name: 'บันทึกร่าง'}).click();
  await expect(page.getByText('บันทึกแล้ว', {exact: true})).toBeVisible({timeout: 15000});

  // Verify live Core A4 Preview inside DocumentForm resolves `๑๕๑๐`!
  const editorPreviewFrame = page.frameLocator('iframe[title="ตัวอย่างหนังสือ A4"]');
  await expect(editorPreviewFrame.locator('body')).toContainText('๑๕๑๐', {timeout: 15000});

  // Return to Case Folder Roadmap
  await casePanel.getByRole('button', {name: 'กลับไปดูลายแทงแฟ้ม'}).click();
  await expect(page.getByRole('heading', {name: /โครงการอบรมพัฒนาศักยภาพผู้สูงอายุ/})).toBeVisible({
    timeout: 15000,
  });

  // Open Doc 1 in Core Editor -> change number 1510 -> 1515 -> Save -> Return -> verify Doc 2 updates to ๑๕๑๕!
  const doc1Row = roadmap.locator('[data-roadmap-item-id]').nth(0);
  const doc2Row = roadmap.locator('[data-roadmap-item-id]').nth(1);
  await doc1Row.click();
  await page.getByRole('button', {name: /แก้ไขใน Core Editor/}).click();
  await expect(page.getByRole('heading', {name: 'แก้ไขร่างหนังสือ'})).toBeVisible({timeout: 15000});
  await page.getByLabel('เลขที่หนังสือ').fill('ภก ๕๒๘๐๖/1515');
  await page.getByRole('button', {name: 'บันทึกร่าง'}).click();
  await expect(page.getByText('บันทึกแล้ว', {exact: true})).toBeVisible({timeout: 15000});
  await casePanel.getByRole('button', {name: 'กลับไปดูลายแทงแฟ้ม'}).click();
  await expect(page.getByRole('heading', {name: /โครงการอบรมพัฒนาศักยภาพผู้สูงอายุ/})).toBeVisible({
    timeout: 15000,
  });

  await doc2Row.click();
  const casePreviewFrame = page.frameLocator('iframe[title="พรีวิวเอกสาร A4 (Core)"]');
  await expect(casePreviewFrame.locator('body')).toContainText('๑๕๑๕', {timeout: 15000});

  // -------------------------------------------------------------------------
  // 3. Link Seeded Procurement Case into Stage 2 + Save Blueprint
  // -------------------------------------------------------------------------
  const stage2Option = await roadmap
    .locator('#cf-target-stage option')
    .nth(1)
    .getAttribute('value');
  await roadmap.locator('#cf-target-stage').selectOption(stage2Option!);
  await roadmap.getByRole('button', {name: '+ ผูกงานจัดซื้อจัดจ้าง / พัสดุ'}).click();

  const linkDialog = page.getByRole('dialog', {name: 'ผูกงานจัดซื้อจัดจ้างหรือพัสดุ'});
  await expect(linkDialog).toBeVisible();
  await expect(linkDialog).toContainText('1,520.00 บาท');
  await linkDialog.getByRole('button', {name: 'ผูกเข้าแฟ้ม'}).first().click();
  await expect(linkDialog).toHaveCount(0);

  await expect(roadmap).toContainText('สว ๑๓/๒๕๗๐');
  await expect(roadmap).toContainText('1,520.00 บาท');

  await page.getByRole('button', {name: 'บันทึกแฟ้มงาน'}).click();
  await expect(page.locator('.cf-notice')).toContainText('บันทึกแฟ้มงานสารบรรณเรียบร้อยแล้ว');
  await page.getByRole('button', {name: 'บันทึกเป็นแม่แบบ'}).click();
  await expect(page.locator('.cf-notice')).toContainText('บันทึกแฟ้มงานนี้เป็นแม่แบบ');

  // -------------------------------------------------------------------------
  // 4. Local Word Handoff Kit (.zip) + Print PDF Binder (Core renderWord / renderPdf)
  // -------------------------------------------------------------------------
  await page.getByRole('button', {name: 'ส่งออก PDF / ชุด Word (.zip)'}).click();
  const exportDialog = page.getByRole('dialog', {name: 'ส่งออกและสำรองแฟ้มงาน'});
  await expect(exportDialog).toBeVisible();

  await exportDialog.getByRole('tab', {name: /ชุดส่งต่อ Word/}).click();
  const [handoffResp, handoffDownload] = await Promise.all([
    page.waitForResponse(
      r => r.url().includes('/api/cases/export/local-handoff') && r.request().method() === 'POST',
      {timeout: 120000},
    ),
    page.waitForEvent('download', {timeout: 120000}),
    exportDialog.getByRole('button', {name: /ดาวน์โหลดชุดส่งต่อ Word/}).click(),
  ]);
  expect(handoffResp.status()).toBe(200);
  const handoffPath = await handoffDownload.path();
  expect(handoffPath).toBeTruthy();

  const handoffZip = await JSZip.loadAsync(fs.readFileSync(handoffPath!));
  const zipEntries = Object.keys(handoffZip.files);
  expect(zipEntries).toContain('00_ลายแทงและเช็กลิสต์แฟ้มงาน.docx');
  expect(zipEntries).toContain('00_ลายแทงและเช็กลิสต์แฟ้มงาน.txt');

  const doc2ZipName = zipEntries.find(n => n.includes('02_') && n.endsWith('.docx'));
  expect(doc2ZipName).toBeDefined();
  const doc2Docx = await JSZip.loadAsync(await handoffZip.file(doc2ZipName!)!.async('nodebuffer'));
  const doc2Xml = await doc2Docx.file('word/document.xml')!.async('string');
  expect(doc2Xml).toContain('๑๕๑๕');
  expect(doc2Xml).toContain('<w:highlight w:val="yellow"/>');

  // Print-Ready PDF Binder
  await exportDialog.getByRole('tab', {name: /PDF พร้อมพิมพ์เข้าแฟ้ม/}).click();
  const [pdfResp, pdfDownload] = await Promise.all([
    page.waitForResponse(
      r => r.url().includes('/api/cases/export/pdf-binder') && r.request().method() === 'POST',
      {timeout: 120000},
    ),
    page.waitForEvent('download', {timeout: 120000}),
    exportDialog.getByRole('button', {name: /ดาวน์โหลด PDF พร้อมพิมพ์เข้าแฟ้ม/}).click(),
  ]);
  expect(pdfResp.status()).toBe(200);
  const pdfBytes = fs.readFileSync((await pdfDownload.path())!);
  expect(pdfBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-');
  const pdfDoc = await PDFDocument.load(pdfBytes);
  expect(pdfDoc.getPageCount()).toBeGreaterThanOrEqual(3);

  await exportDialog.getByRole('button', {name: 'ปิด', exact: true}).click();
  await expect(exportDialog).toHaveCount(0);

  // -------------------------------------------------------------------------
  // 5. Quick Blank Word (13 Core templates) + Safe Clone + Dashboard Case Filter
  // -------------------------------------------------------------------------
  await page.getByRole('button', {name: 'กลับรายการแฟ้ม'}).click();
  await page.getByRole('button', {name: /สร้างฟอร์ม Word เปล่า/}).click();
  const quickDialog = page.getByRole('dialog', {name: 'สร้างฟอร์ม Word เปล่าสำหรับคนนอกระบบ'});
  await expect(quickDialog).toBeVisible();
  await expect(quickDialog.locator('#cf-quick-doctype option')).toHaveCount(13);
  await quickDialog.locator('#cf-quick-doctype').selectOption('external');

  const [blankResp, blankDownload] = await Promise.all([
    page.waitForResponse(
      r => r.url().includes('/api/cases/export/blank-word') && r.request().method() === 'POST',
      {timeout: 60000},
    ),
    page.waitForEvent('download', {timeout: 60000}),
    quickDialog.getByRole('button', {name: 'ดาวน์โหลด .docx ทันที'}).click(),
  ]);
  expect(blankResp.status()).toBe(200);
  const blankZip = await JSZip.loadAsync(fs.readFileSync((await blankDownload.path())!));
  const blankXml = await blankZip.file('word/document.xml')!.async('string');
  expect(blankXml).toContain('TH SarabunIT๙');
  expect(blankXml).toContain('<w:highlight w:val="yellow"/>');

  // Safe Clone
  const originalCard = page
    .locator('[data-folder-card-id]', {hasText: 'โครงการอบรมพัฒนาศักยภาพผู้สูงอายุ'})
    .first();
  await originalCard.getByRole('button', {name: 'Safe Clone'}).click();
  await expect(page.getByRole('heading', {name: /\(สำเนา\)/})).toBeVisible({timeout: 15000});

  const clonedRoadmap = page.getByRole('complementary', {name: 'ลายแทงประจำแฟ้ม'});
  await expect(clonedRoadmap.locator('[data-roadmap-item-id]')).toHaveCount(3);
  await expect(clonedRoadmap.locator('[data-roadmap-item-id]').nth(0)).toContainText('รอจองเลข');
  await expect(clonedRoadmap.locator('[data-roadmap-item-id]').nth(1)).toContainText('รอจองเลข');

  // DocumentDashboard Case Folder Filter
  await page.goto('/?view=dashboard');
  await page.getByRole('button', {name: /ตัวกรอง/}).click();
  const folderFilter = page.getByLabel('แฟ้มงาน', {exact: true});
  await expect(folderFilter).toBeVisible();
  await folderFilter.selectOption('in-folder');
  await expect(page.getByText('ขออนุมัติดำเนินการโครงการอบรมผู้สูงอายุ').first()).toBeVisible();
});
