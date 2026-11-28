# Phase 15: Enforce "ซื้อ" (Purchase) vs. "ยอดยกมา" (Fiscal Year-End Carry-Forward) Semantics

> **Target Repository:** `sarabun-workspace` (Next.js 16.4, React 19, TypeScript 5.9, Zod v4, Vitest 5)
> **Prerequisite:** Existing `src/lib/inventory/` (`schema.ts`, `fifo-engine.ts`, `reports.ts`, `mobile-service.ts`, `templates/build-forms.ts`) and UI components (`StockIntakeModal.tsx`, `QuickIntakeSheet.tsx`, `ItemFormSheet.tsx`, `AnnualAuditTab.tsx`).
> **Objective:** Audit and fix stock-in labeling and accounting classification across the entire inventory system so that:
> 1. All regular stock-ins (manual intake on PC/Mobile, initial stock when adding a new material, and Procurement imports) are classified as **`PURCHASE` (`"ซื้อ"`)** and counted under **In-Period Purchases (`รับระหว่างงวด`)** — NEVER labeled `"ยอดยกมา"` even if it is the very first lot of an item.
> 2. **`OPENING_BALANCE` (`"ยอดยกมา"`)** is strictly reserved for remaining stock carried forward from a closed fiscal year (`30 กันยายน` -> `1 ตุลาคม` of the next Thai fiscal year) and counted under **Opening Balance (`ยอดยกมาต้นงวด`)**.

---

## 1. Domain & Schema Audit (`schema.ts` & `fifo-engine.ts`)

1. **Explicit Lot & Ledger Source Classification:**
   - Ensure `StockLot` and `StockLedgerEntry` store `sourceType: z.enum(["PURCHASE", "OPENING_BALANCE", "DONATION_OR_OTHER"]).default("PURCHASE")`.
   - Default all standard stock intake functions (`recordStockIntake`, `quickMobileIntake`, `importProcurementToInventory`, and initial stock creation in `createMaterialItem`) to `sourceType: "PURCHASE"`.
2. **Legacy Record Normalization Helper (`normalizeIntakeSourceTypes`):**
   - Inspect existing `StockLot` / `StockLedgerEntry` records on load: any entry linked to `sourceProcurementCaseId` or created as a normal intake (not explicitly marked as fiscal-year carry-forward) must resolve to `"PURCHASE"` (`"ซื้อ"`).

---

## 2. Report & Form Labeling Rules (`reports.ts` & `build-forms.ts`)

Audit `buildMaterialStockCard()` (`INV-02`) and `buildCutOffReport()` (`INV-04`) to remove any index-based assumption (such as treating row `0` as `"ยอดยกมา"`):

1. **`INV-02` (บัญชีวัสดุ) — `รับจาก / จ่ายให้` Column:**
   - When `entry.sourceType === "PURCHASE"`:
     - If `vendorName` is present -> render **`"ซื้อจาก " + vendorName`** (e.g., `"ซื้อจาก ร้านดินสอสี"`).
     - If `vendorName` is empty -> render **`"ซื้อ"`**.
   - When `entry.sourceType === "OPENING_BALANCE"`:
     - Render **`"ยอดยกมา"`** (or **`"ยอดยกมา (คงเหลือจากปีงบประมาณ พ.ศ. " + prevFiscalYearTh + ")"`**).
2. **`INV-04` (รายงานตัดพัสดุ) — Accounting Bucket Routing:**
   - Entries with `sourceType === "OPENING_BALANCE"` (or remaining balance carried into `startDateISO` from before the selected reporting period) go strictly into **`ยอดยกมาต้นงวด` (`openingQty`, `openingAmount`)**.
   - Entries with `sourceType === "PURCHASE"` inside the selected reporting period go strictly into **`รับระหว่างงวด` (`inQty`, `inAmount`)** — even if `openingQty === 0`!
   - Verify the accounting equation holds on every row and summary footer:
     `openingAmount + periodPurchaseAmount - periodIssueAmount === closingAmount`.

---

## 3. UI Intake Defaults & Fiscal Year Rollover (`PC & Mobile`)

1. **Default Intake UI (`StockIntakeModal.tsx`, `QuickIntakeSheet.tsx`, `ItemFormSheet.tsx`):**
   - Set default intake type to **`ซื้อ (รับพัสดุเข้าใหม่)`** (`PURCHASE`) with an optional `ชื่อร้านค้า / ผู้ขาย` field (leaving blank prints `"ซื้อ"`).
   - Remove `"ยอดยกมา"` from the everyday quick-intake radio/dropdown options so officers cannot accidentally misclassify a new purchase as carried-forward stock.
2. **Dedicated Fiscal Year-End Rollover (`rolloverFiscalYear` in `fifo-engine.ts` + button in `AnnualAuditTab.tsx`):**
   - Add a dedicated button **`ปิดยอดสิ้นปีงบประมาณ (ยกยอดคงเหลือไปปีงบถัดไป)`** inside `AnnualAuditTab.tsx`.
   - When triggered for a closing fiscal year (e.g., `FY 2569` ending `30 กันยายน 2569`), snapshot every active material's remaining `StockLot`s (preserving exact per-lot unit prices for strict FIFO) and generate `OPENING_BALANCE` (`"ยอดยกมา"`) entries dated **`1 ตุลาคม 2569`** (`FY 2570`), with idempotency protection so running rollover twice for the same fiscal year cannot duplicate opening balances.

---

## 4. Verification Gate (Phase 15)

Write and pass `src/lib/inventory/__tests__/purchase-vs-carry-forward.test.ts` verifying:
1. Adding a brand-new material and recording its very first intake (`sourceType: "PURCHASE"`) prints **`"ซื้อ"`** (not `"ยอดยกมา"`) in `INV-02` and counts under **`รับระหว่างงวด`** (`openingQty = 0`, `inQty > 0`) in `INV-04`.
2. Running `rolloverFiscalYear(2569)` carries remaining multi-price FIFO lots from `30 กันยายน 2569` into `1 ตุลาคม 2569` (`FY 2570`) labeled **`"ยอดยกมา"`** and counted under **`ยอดยกมาต้นงวด`**.
3. Both PDF and DOCX outputs render `"ซื้อ"` and `"ยอดยกมา"` in the exact right columns and totals.

Run:
```bash
npm run typecheck
npm test
npm run build
```