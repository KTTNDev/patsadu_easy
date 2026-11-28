# Phase 19: Pixel-Accurate Official A4 Forms ("แบบ อปท. - วส." & Landscape "บัญชีวัสดุ") on Mobile & PC

> **Target Repository:** `sarabun-workspace` (Next.js 16.4, React 19, TypeScript 5.9, Zod v4, Vitest 5, Playwright 1.63)
> **Prerequisite:** Phases 9–18 (`src/lib/inventory/`, `build-forms.ts`, `render-inv-html.ts`, `render-inv-docx.ts`, `MobileA4PrintSheet.tsx`, `MobileReportsCutOffView.tsx`) are implemented.
> **Objective:** Implement exact, regulation-grade A4 layouts for two official Thai Local Administrative Organization (อปท.) inventory forms—available directly from **Mobile `/m/inventory`** as well as PC—with 100% layout parity across A4 HTML Print Preview, PDF, and DOCX:
> 1. **`OPT_WS_REMAINING` (`แบบ อปท. - วส. — รายงานวัสดุคงเหลือ`)** in **A4 Portrait (`210mm × 297mm`)**.
> 2. **`MATERIAL_STOCK_CARD` (`บัญชีวัสดุ`)** in **A4 Landscape (`297mm × 210mm`)**.
> **Numeral Rule (Phase 18):** Interactive UI inputs/selectors use Arabic numerals (`0-9`); all rendered text, dates, quantities, prices, and totals inside the A4 forms use **Thai numerals (`๐-๙`)**.

---

## 1. Agency & 4-Signatory Configuration Extension (`schema.ts` & `server-context.ts`)

Extend the persistent inventory report settings (`InventoryReportSettingsSchema`, saved alongside `inventory_domain_state` / `Settings` tab in Google Sheets) so officers enter contact details and the 4 executive signatories once:

```ts
export const OptWsAgencyMetaSchema = z.object({
  divisionName: z.string().default("กองสวัสดิการสังคม"),         // ชื่อหน่วยงาน
  localOrgName: z.string().default(""),                          // (ชื่อองค์กรปกครองส่วนท้องถิ่น) e.g. เทศบาลตำบลราไวย์
  parentGovName: z.string().default(""),                         // ส่วนราชการ (for บัญชีวัสดุ)
  district: z.string().default(""),                              // อำเภอ
  province: z.string().default(""),                              // จังหวัด
  postalCode: z.string().default(""),                            // รหัสไปรษณีย์
  coordinatorName: z.string().default(""),                       // ชื่อเจ้าหน้าที่ประสานงาน
  coordinatorPosition: z.string().default(""),                   // ตำแหน่ง
  phone: z.string().default(""),                                 // โทรศัพท์
  fax: z.string().default(""),                                   // โทรสาร
  preparerName: z.string().default(""),                          // ผู้จัดทำ
  preparerPosition: z.string().default(""),
  financeDirectorName: z.string().default(""),                   // ผู้อำนวยการกองคลัง
  clerkName: z.string().default(""),                             // ปลัดองค์กรปกครองส่วนท้องถิ่น
  executiveName: z.string().default(""),                         // ผู้บริหารองค์กรปกครองส่วนท้องถิ่น
});
```
- Pre-populate defaults automatically from existing `Procurement Master` / Core `settings` wherever available, and provide a compact slide-up settings drawer (`ตั้งค่าหัวแบบฟอร์ม & ผู้ลงนาม`) accessible directly from Mobile `รายงาน / ตัดพัสดุ`.

---

## 2. Exact A4 Form Specifications (`build-forms.ts`, `render-inv-html.ts`, `render-inv-docx.ts`)

### 2.1 Form 1: `แบบ อปท. - วส.` (`รายงานวัสดุคงเหลือ` — A4 Portrait `210mm × 297mm`)
Reproduce the exact official layout (`TH Sarabun IT๙`, `16pt`, margins `20mm` top/bottom, `20mm` left/right):
1. **Top-Right Label:** `แบบ อปท. - วส.` right-aligned at top.
2. **Centered Title:**
   - `รายงานวัสดุคงเหลือ` (Bold)
   - `ณ วันที่ {{asOfDateThai}}` (defaults to `๓๐ กันยายน ๒๕xx` of the selected fiscal year, or user-picked cut-off date).
3. **4-Row Dotted-Leader Header Block:**
   - Row 1: `ชื่อหน่วยงาน ......................... ({{localOrgName}}) ..........................`
   - Row 2: `อำเภอ .................... จังหวัด .................... รหัสไปรษณีย์ ....................`
   - Row 3: `ชื่อเจ้าหน้าที่ประสานงาน ........................................ ตำแหน่ง ..............................`
   - Row 4: `โทรศัพท์ ........................................ โทรสาร ........................................`
4. **7-Column Valuation Table (`border: 1px solid #000`):**
   - Columns:
     1. `ลำดับ` (width `7%`, center)
     2. `รายการ` (width `33%`, left — item name + spec)
     3. `ปริมาณ` (width `10%`, right)
     4. `หน่วยนับ` (width `10%`, center)
     5. `ราคาต่อหน่วย (บาท)` (width `13%`, right — 2 decimal places)
     6. `จำนวนเงิน (บาท)` (width `14%`, right — exact `round2(qty * unitPrice)`)
     7. `หมายเหตุ` (width `13%`, left)
   - **FIFO Multi-Price Lot Rule:** Compute remaining lots as of `asOfDateISO`. If a material has remaining stock split across two or more `StockLot`s with *different* `unitPrice`s, emit separate consecutive rows per price lot so `ปริมาณ × ราคาต่อหน่วย === จำนวนเงิน` holds with zero rounding discrepancy.
   - **Summary Footer Row:**
     - Columns 1–5 merged (`colspan="5"`, right-aligned bold): `รวมทั้งสิ้น`
     - Column 6 (right-aligned bold): grand total Baht (`{{grandTotalBahtThai}}`)
     - Column 7: **solid gray shaded cell (`background-color: #D9D9D9` / Word `<w:shd w:fill="D9D9D9"/>`)** matching the official form!
5. **Bottom 2×2 Four-Signatory Grid (4 Signature Blocks):**
   - **Row 1 Left:** `ลงชื่อ........................................ผู้จัดทำ` / `({{preparerName}})` / `ตำแหน่ง {{preparerPosition}}` / `วันที่........................................`
   - **Row 1 Right:** `ลงชื่อ........................................` / `({{financeDirectorName}})` / `ตำแหน่ง ผู้อำนวยการกองคลัง` / `วันที่........................................`
   - **Row 2 Left:** `ลงชื่อ........................................` / `({{clerkName}})` / `ตำแหน่ง ปลัดองค์กรปกครองส่วนท้องถิ่น` / `วันที่........................................`
   - **Row 2 Right:** `ลงชื่อ........................................` / `({{executiveName}})` / `ตำแหน่ง ผู้บริหารองค์กรปกครองส่วนท้องถิ่น` / `วันที่........................................`

### 2.2 Form 2: `บัญชีวัสดุ` (Official Material Stock Card — A4 Landscape `297mm × 210mm`)
Reproduce the exact official 8-column landscape stock card (`TH Sarabun IT๙`, `15pt–16pt`, `@page { size: A4 landscape; margin: 15mm 18mm; }`):
1. **Top Header:**
   - Centered Title: `บัญชีวัสดุ` (Bold, `18pt`)
   - Top-Right Block: `ส่วนราชการ .........................` / `หน่วยงาน .........................`
2. **2-Side Dotted-Leader Metadata Block:**
   - **Left Column:**
     - `แผ่นที่ ..........................` (auto-numbered `๑`, `๒`, ... per material)
     - `ประเภท ..........................` + `ชื่อหรือชนิดวัสดุ ..........................`
     - `ขนาดหรือลักษณะ ..................................................................`
     - `หน่วยที่นับ ..........................` + `ที่เก็บ ..........................`
   - **Right Column:**
     - `รหัส ..........................`
     - `จำนวนอย่างสูง ..........................`
     - `จำนวนอย่างต่ำ ..........................`
3. **Exact 8-Column Ledger Table (`border: 1px solid #000`):**
   - **2-Tier Header (`<thead>` / `<w:tblHeader/>`):**
     1. `วัน เดือน ปี` (`rowspan="2"`, width `11%`)
     2. `รับจาก/จ่ายให้` (`rowspan="2"`, width `27%` — renders `"ซื้อ"` / `"ซื้อจาก ..."` / `"ยอดยกมา"` / `"จ่ายให้ ..."`)
     3. `เลขที่เอกสาร` (`rowspan="2"`, width `12%`)
     4. `ราคาต่อหน่วย` / `บาท` (`rowspan="2"`, width `11%`)
     5. **`จำนวน` (`colspan="3"`)**:
        - `รับ` (width `8%`)
        - `จ่าย` (width `8%`)
        - `คงเหลือ` (width `9%`)
     6. `หมายเหตุ` (`rowspan="2"`, width `14%`)
   - **FIFO Multi-Price Split Rows:** When a single requisition deducts across 2 lots of different unit prices, emit consecutive rows under the same date & `เลขที่เอกสาร` showing each lot's `ราคาต่อหน่วย`, deducted `จ่าย`, and post-row `คงเหลือ`.
   - **Ruled Stationery Grid Padding:** Pad trailing empty bordered rows (minimum 12 data rows per landscape page) so short stock cards look like complete ruled stationery pages.

---

## 3. Mobile Integration (`/m/inventory` & `MobileA4PrintSheet.tsx`)

1. **Support Both Portrait (`210mm × 297mm`) and Landscape (`297mm × 210mm`) in `MobileA4PrintSheet.tsx`:**
   - Detect `pageOrientation: "portrait" | "landscape"` from `/api/inventory/export/html`.
   - Dynamically scale `794px` (portrait) or `1123px` (landscape) to fit the mobile screen width cleanly without horizontal clipping, and inject matching `@page { size: A4 portrait; }` or `@page { size: A4 landscape; }` into the hidden print `<iframe>` so mobile AirPrint / Android Save-as-PDF outputs exact A4 Portrait or A4 Landscape pages.
2. **One-Tap Mobile Triggers:**
   - In `MobileReportsCutOffView.tsx` (`รายงาน / ตัดพัสดุ` tab):
     - Add prominent button **`รายงานวัสดุคงเหลือ (แบบ อปท. - วส.)`** (with cut-off date selector defaulting to `30 กันยายน` of selected fiscal year) -> opens `MobileA4PrintSheet` + Word `.docx` download.
     - Add **`พิมพ์เล่มบัญชีวัสดุ (A4 แนวนอน)`** (all active items or selected category) + compact button **`ตั้งค่าหัวแบบฟอร์ม / ผู้ลงนาม 4 ตำแหน่ง`**.
   - In `MaterialDetailDrawer.tsx` (Item Detail Sheet on Mobile & PC):
     - Wire **`ดู / พิมพ์บัญชีวัสดุ (A4 แนวนอน)`** and **`โหลด Word บัญชีวัสดุ (.docx)`** directly to this exact `MATERIAL_STOCK_CARD` template.

---

## 4. Verification Gate (Phase 19)

Codex / Antigravity MUST write and pass:
1. **`src/lib/inventory/__tests__/opt-ws-and-stock-card-forms.test.ts`:**
   - Verifies `แบบ อปท. - วส.` generates A4 Portrait HTML & DOCX containing `แบบ อปท. - วส.`, `รายงานวัสดุคงเหลือ`, all 7 columns (`ลำดับ`, `รายการ`, `ปริมาณ`, `หน่วยนับ`, `ราคาต่อหน่วย (บาท)`, `จำนวนเงิน (บาท)`, `หมายเหตุ`), separate rows when remaining stock spans multiple FIFO price lots, `รวมทั้งสิ้น` with gray-shaded remarks cell (`#D9D9D9`), and all 4 signature blocks (`ผู้จัดทำ`, `ผู้อำนวยการกองคลัง`, `ปลัดองค์กรปกครองส่วนท้องถิ่น`, `ผู้บริหารองค์กรปกครองส่วนท้องถิ่น`) in Thai numerals (`๐-๙`).
   - Verifies `บัญชีวัสดุ` generates A4 Landscape HTML & DOCX containing `บัญชีวัสดุ`, `ส่วนราชการ`, `หน่วยงาน`, `แผ่นที่`, `ประเภท`, `ชื่อหรือชนิดวัสดุ`, `ขนาดหรือลักษณะ`, `หน่วยที่นับ`, `ที่เก็บ`, `รหัส`, `จำนวนอย่างสูง`, `จำนวนอย่างต่ำ`, and the exact 8-column table (`วัน เดือน ปี`, `รับจาก/จ่ายให้`, `เลขที่เอกสาร`, `ราคาต่อหน่วย บาท`, `จำนวน [รับ | จ่าย | คงเหลือ]`, `หมายเหตุ`).
2. **`e2e/mobile-official-a4-forms.spec.ts` (Playwright Mobile `390x844`):**
   - Opens `/m/inventory` -> triggers both `แบบ อปท. - วส.` (Portrait) and `บัญชีวัสดุ` (Landscape) previews inside `MobileA4PrintSheet` -> verifies exact table headers, signature blocks, and zero horizontal overflow on the mobile viewport.

Run all checks cleanly:
```bash
npm run typecheck
npm test
npm run test:e2e
npm run build
```