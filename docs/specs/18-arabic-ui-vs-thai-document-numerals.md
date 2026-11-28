# Phase 18: Arabic Numerals (`0-9`) Across All UX/UI Screens vs. Thai Numerals (`๐-๙`) Strictly for Official Document Outputs

> **Target Repository:** `sarabun-workspace` (Next.js 16.4, React 19, TypeScript 5.9, Zod v4, Vitest 5, Playwright 1.63)
> **Prerequisite:** Phases 9–17 (`src/lib/inventory/` and `src/components/inventory/`) are implemented.
> **Objective:** Enforce a clean boundary between **Interactive UX/UI** and **Printable Official Documents**:
> 1. **All Interactive UX/UI Screens (PC & Mobile):** Convert all displayed numbers, quantities, Baht prices, running document numbers, timestamps, category badges, and period selector labels to **standard Arabic numerals (`0-9`)** (`tabular-nums`).
> 2. **Official Document Outputs ONLY (`INV-01` through `INV-05`, Cover Page, A4 Print Preview, PDF, and DOCX):** Keep **Thai numerals (`๐-๙`)** intact inside `build-forms.ts`, `render-inv-html.ts`, `render-inv-pdf.ts`, `render-inv-docx.ts`, and the scaled A4 paper viewport inside `MobileA4PrintSheet.tsx`.

---

## 1. Domain & Formatter Separation (`src/lib/inventory/`)

1. **`src/lib/inventory/fiscal-period.ts`:**
   - Return dual-formatted labels from `resolveThaiFiscalPeriod()`:
     - **UI fields (Arabic `0-9`):** `uiFiscalYearLabel` (`"ปีงบประมาณ 2569"`), `uiPeriodLabel` (`"ไตรมาสที่ 1 (ต.ค. 2568 – ธ.ค. 2568)"`), `uiDateRangeLabel` (`"1 ต.ค. 2568 – 31 ธ.ค. 2568"`).
     - **Document fields (Thai `๐-๙`):** `docFiscalYearHeadline` (`"ประจำปีงบประมาณ พ.ศ. ๒๕๖๙"`), `docPeriodHeadline` (`"ไตรมาสที่ ๑ (เดือนตุลาคม ๒๕๖๘ – เดือนธันวาคม ๒๕๖๘)"`), `docExactDateRangeLine` (`"ตั้งแต่วันที่ ๑ ตุลาคม ๒๕๖๘ ถึงวันที่ ๓๑ ธันวาคม ๒๕๖๘"`).
2. **`src/lib/inventory/catalog/standard-units.ts` & Display Formatters:**
   - Expose Arabic category codes (`"01"`, `"03"`, `"12"`) for UI filter pills and table tags (`01 สำนักงาน`, `12 คอมพิวเตอร์`), while preserving Thai-digit formatting inside `build-forms.ts` for printed reports.
   - Ensure UI date/time helpers format dates and timestamps in Arabic numerals (e.g., `28 พ.ย. 2569 · 14:20`), currency in Arabic (`1,226.00 บาท`), and running numbers in Arabic (`บว. 05/2569`).

---

## 2. UI Component Audit (`src/components/inventory/`)

Audit and remove `toThaiDigits()` calls from **all** interactive UI components across both Desktop PC and Mobile (`/m/inventory`):

1. **Mobile Components (`src/components/inventory/mobile/`):**
   - `MobileInventoryShell.tsx`: Category pills (`01 สำนักงาน`), badge counts (`2`), sync/header numbers in Arabic `0-9`.
   - `VisualItemCard.tsx`: Stock availability pill (`พร้อมเบิก 12 แผง`, `ใกล้หมด 2`), stepper value (`2`), and numeric input in Arabic `0-9`.
   - `RequisitionFormSheet.tsx`, `MobileCartSheet.tsx`, `PendingQueueView.tsx`, `StockManageView.tsx`, `QuickIntakeSheet.tsx`, `ItemFormSheet.tsx`, `QuickAssetView.tsx`, `StaffDirectorySheet.tsx`: All quantities, unit prices, FIFO lot split previews (`Lot 107/5339 @ 48.00 บ.`), document numbers (`บว. 05/2569`), and timestamps in Arabic `0-9`.
   - `MobileReportsCutOffView.tsx`: Fiscal year dropdown (`ปีงบประมาณ 2569`), quarter chips (`ไตรมาส 1 (ต.ค.–ธ.ค.)`), summary card numbers, and expandable table values in Arabic `0-9`.
   - **Exception (`MobileA4PrintSheet.tsx`):** The inner A4 paper preview (`renderInvHtml()`) represents the actual printed official form, so it MUST retain **Thai numerals (`๐-๙`)** matching the exported PDF/DOCX.
2. **Desktop PC Components (`src/components/inventory/`):**
   - `InventoryWorkspace.tsx`, `MaterialFifoTab.tsx`, `AssetRegistryTab.tsx`, `AnnualAuditTab.tsx`, `MaterialDetailDrawer.tsx`, `StockIntakeModal.tsx`, `RequisitionModal.tsx`, `CommitSignatureModal.tsx`, `AssetLoanModal.tsx`, `DeleteMaterialConfirmModal.tsx`: Convert all UI labels, KPI counters, table rows, timestamps, and summary footers on screen to **Arabic numerals (`0-9`)** with `tabular-nums`.

---

## 3. Official Print & Export Templates (Keep 100% Thai Numerals `๐-๙`)

Verify that **NO** Arabic digits leak into official printed document renderers:
- `src/lib/inventory/templates/build-forms.ts`
- `src/lib/inventory/templates/render-inv-html.ts`
- `src/lib/inventory/templates/render-inv-pdf.ts`
- `src/lib/inventory/templates/render-inv-docx.ts`

All quantities, unit prices, Baht totals, Thai Baht text, running document numbers (`บว. ๐๕/๒๕๖๙`), Thai Buddhist dates (`๒๘ พฤศจิกายน ๒๕๖๙`), and Cover Page fiscal year/quarter headings in PDF, DOCX, and A4 Print Preview MUST remain formatted in **Thai numerals (`๐-๙`)**.

---

## 4. Verification Gate (Phase 18)

1. Update any UI test assertions that previously expected Thai digits (`๑๒`, `๒๕๖๙`) in DOM cards/tables to assert Arabic digits (`12`, `2569`), while keeping Thai-digit assertions (`๑๒`, `๒๕๖๙`) on all PDF/DOCX/A4-HTML document export tests (`mobile-pc-export-parity.test.ts`, `fifo-valuation-table.test.ts`, `fiscal-period-cover.test.ts`).
2. Run all checks cleanly:

```bash
npm run typecheck
npm test
npm run test:e2e
npm run build
```