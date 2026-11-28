# Phase 16: Full Mobile Reports, Cut-Off Management & PC-Identical A4 Print/Export (`/m/inventory`)

> **Target Repository:** `sarabun-workspace` (Next.js 16.4, React 19, TypeScript 5.9, Zod v4, Vitest 5, Playwright 1.63)
> **Prerequisite:** Phases 9–15 (`MobileInventoryShell`, `build-forms.ts`, `render-inv-html.ts`, `render-inv-docx.ts`, `fiscal-period.ts`, and `reports.ts`) are implemented.
> **Architectural Rule (100% Identical Output):**
> Mobile `/m/inventory` MUST reuse the **exact same form builders and renderers** (`buildForms()` -> `renderInvHtml()` and `renderInvDocx()`) used by the PC desktop workspace. NEVER create separate mobile report layouts or simplified print templates.

---

## 1. Shared A4 HTML & Vercel-Safe Export Endpoints (`src/app/api/inventory/export/`)

1. **New Endpoint `POST /api/inventory/export/html` (`src/app/api/inventory/export/html/route.ts`):**
   - Accepts the exact same report/form request payload (`INV-01` Requisition, `INV-02` Stock Card, `INV-03` Asset Registry/Loan, `INV-04` Cut-Off Report with Fiscal Period & Cover Page, `INV-05` Annual Inspection).
   - Calls `buildForms()` -> `renderInvHtml()` (with embedded `@font-face` rules for `TH Sarabun IT๙` and strict `@page { size: A4 ... }` print CSS) and returns `{ html, title, pageOrientation }`.
   - Lightweight pure TypeScript — works 100% in both local PC mode and Vercel `NEXT_PUBLIC_APP_MODE=INVENTORY_ONLY`!
2. **Keep `POST /api/inventory/export/docx` Active on Mobile & Vercel:**
   - Ensure `/api/inventory/export/docx` remains enabled when `NEXT_PUBLIC_APP_MODE=INVENTORY_ONLY` (uses pure JS `renderInvDocx()` with zero heavy binaries) so mobile users can download identical `.docx` files directly.
3. **Graceful PDF Fallback on `POST /api/inventory/export/pdf`:**
   - When running locally on PC, render PDF via Playwright as usual.
   - When running on Vercel (`INVENTORY_ONLY` without Chromium binary), return HTTP `200` with `{ mode: "CLIENT_A4_PRINT", html, title }` instead of a `501` error, so the mobile client automatically opens the A4 Print-to-PDF sheet seamlessly.

---

## 2. Mobile A4 Print & Export Sheet (`MobileA4PrintSheet.tsx`)

Create `src/components/inventory/mobile/sheets/MobileA4PrintSheet.tsx`:
1. **Scaled Live A4 Preview:**
   - Fetches the exact A4 HTML from `/api/inventory/export/html`.
   - Renders it inside a responsive viewport container that scales the `210mm` (`794px`) A4 document cleanly to fit mobile widths (`360px–430px`) with pinch-to-zoom support so the user sees the **exact page layout, cover page, Thai numerals `๐-๙`, FIFO price-split rows, summary footers, and signature blocks** identical to PC.
2. **One-Tap Print & Download Actions:**
   - **`สั่งพิมพ์ / บันทึกเป็น PDF (A4)`:** Injects the unscaled `210mm × 297mm` HTML into a hidden print `<iframe>` and calls `iframe.contentWindow.print()`, invoking iOS AirPrint / Android Print Service / Save-as-PDF with exact A4 margins and fonts.
   - **`ดาวน์โหลด Word (.docx)`:** Downloads the identical `.docx` file from `/api/inventory/export/docx`.

---

## 3. Bring Cut-Off Reports & 1-Tap Print Triggers into `/m/inventory`

### 3.1 Add 5th Bottom Navigation Tab: `รายงาน / ตัดพัสดุ` (`MobileReportsCutOffView.tsx`)
Update `MobileInventoryShell.tsx` bottom navigation to 5 compact thumb tabs (`เบิกด่วน`, `รอเซ็นรับ`, `นำเข้า/จัดการ`, `ยืมครุภัณฑ์`, `รายงาน/ตัดพัสดุ`):
- **`MobileReportsCutOffView.tsx`:**
  - **Fiscal Year & Period Selector:** Choose Fiscal Year (`๒๕๖๘`, `๒๕๖๙`, `๒๕๗๐`) + Period (`ไตรมาส ๑–๔`, `ครึ่งปีแรก/หลัง`, `ทั้งปีงบประมาณ`, `กำหนดวันที่เอง`) using `resolveThaiFiscalPeriod()` from Phase 14.
  - **Live Cover Page Summary Card:** Shows the exact cover page headline (`ประจำปีงบประมาณ พ.ศ. ...`, `ไตรมาสที่ ... เดือน... ถึง เดือน...`) and the 4 financial totals (`ยอดยกมา`, `รับซื้อระหว่างงวด`, `เบิกจ่ายระหว่างงวด`, `คงเหลือสุทธิ`).
  - **Expandable Cut-Off Valuation List:** Displays each material's opening, purchased (`ซื้อ`), withdrawn (`เบิก`), and closing quantities + Baht values (with expandable FIFO lot price splits from Phase 13) + sticky bottom **`สรุปยอดรวมทั้งงวด`**.
  - **Action Buttons:**
    - **`ดู / พิมพ์รายงานตัดพัสดุ (INV-04)`** -> opens `MobileA4PrintSheet` with Cover Page + Cut-Off Valuation Table.
    - **`โหลด Word รายงานตัดพัสดุ (.docx)`** -> downloads identical `.docx`.
    - **`ปิดยอดสิ้นปีงบประมาณ (ยกยอดไปปีถัดไป)`** -> triggers `rolloverFiscalYear()` from Phase 15 with confirmation dialog.

### 3.2 Instant Requisition (`INV-01`) & Stock Card (`INV-02`) Print Buttons on Mobile
1. **In `RequisitionFormSheet.tsx` & `PendingQueueView.tsx`:**
   - After submitting a requisition (both `PENDING_SIGNATURE` and `COMMITTED`), display a prominent **"พิมพ์ใบเบิกวัสดุ (INV-01)"** button right inside the confirmation banner AND on every card in `PendingQueueView.tsx` so the officer can immediately print the A4 requisition form for signature on the spot.
2. **In `MaterialDetailDrawer.tsx` (Mobile Detail Sheet):**
   - Add **"ดู / พิมพ์บัญชีวัสดุ (INV-02)"** and **"โหลด Word (.docx)"** buttons inside the item detail sheet.

---

## 4. Verification Gate (Phase 16)

Codex / Antigravity MUST write and pass:
1. **`src/lib/inventory/__tests__/mobile-pc-export-parity.test.ts`:**
   - Calls `/api/inventory/export/html` and `/api/inventory/export/docx` for `INV-01` (Requisition), `INV-02` (Stock Card with multi-lot FIFO price split), and `INV-04` (Cut-Off Report with Fiscal Quarter Cover Page) and asserts byte/string parity with the PC renderer outputs.
   - Verifies `/api/inventory/export/html` and `/api/inventory/export/docx` succeed when `NEXT_PUBLIC_APP_MODE=INVENTORY_ONLY`.
2. **`e2e/mobile-reports-and-print.spec.ts` (Playwright Mobile Viewport `390x844`):**
   - Submits a requisition on `/m/inventory` -> clicks **`พิมพ์ใบเบิกวัสดุ (INV-01)`** -> verifies `MobileA4PrintSheet` opens with the exact A4 requisition HTML (`TH Sarabun IT๙`, Thai numerals, requester & signature block) and zero horizontal viewport overflow.
   - Switches to the **`รายงาน / ตัดพัสดุ`** tab -> selects `ไตรมาสที่ ๑` -> verifies the Cover Page preview (`เดือนตุลาคม – เดือนธันวาคม`) and valuation totals render accurately -> opens **`ดู / พิมพ์รายงานตัดพัสดุ (INV-04)`** A4 preview.

Run all release checks cleanly:
```bash
npm run typecheck
npm test
npm run test:e2e
npm run build
```