# Phase 13: Inventory Ledger & Cut-Off Report Valuation Table (Per-Issue Balance, FIFO Price Split & Summary Footer)

> **Target Repository:** `sarabun-workspace` (Next.js 16.4, React 19, TypeScript 5.9, Zod v4, Vitest 5, Playwright 1.63)
> **Prerequisite:** Existing `src/lib/inventory/` (`fifo-engine.ts`, `reports.ts`, `templates/build-forms.ts`, `render-inv-html.ts`, `render-inv-docx.ts`) and `src/components/inventory/` (`AnnualAuditTab.tsx`, `MaterialFifoTab.tsx`, `MaterialDetailDrawer.tsx`).
> **Objective:** Upgrade both the **UI Movement/Audit Tables** and the **Printable Official Reports (`INV-02 บัญชีวัสดุ` & `INV-04 รายงานสรุปตัดพัสดุประจำปี`)** so every single stock transaction explicitly displays:
> 1. **Per-transaction Remaining Quantity AND Remaining Monetary Value (`คงเหลือ: จำนวน / ยอดเงิน`)**.
> 2. **Per-transaction Deducted Monetary Value (`เบิก/จ่าย: จำนวน / ยอดเงิน`)** using **strict FIFO lot-by-lot price deduction** (never weighted-average pricing).
> 3. **Automatic Multi-Row FIFO Price Splitting** whenever a single requisition spans two or more `StockLot`s with different unit prices—depleting the older price lot completely before deducting from the newer lot.
> 4. **Mandatory Table Summary Footer (`สรุปยอดรวมท้ายตาราง`)** summarizing Total Received (`จำนวน / ยอดเงิน`), Total Issued (`จำนวน / ยอดเงิน`), and Net Closing Balance (`จำนวน / ยอดเงิน`), plus an accounting reconciliation check (`ยอดยกมา + รับเข้า - เบิกจ่าย === คงเหลือ`).

---

## 1. Strict FIFO Valuation & Multi-Lot Split Rules (`src/lib/inventory/reports.ts`)

### 1.1 Per-Row Ledger Calculation (`StockCardRowViewModel`)
Ensure `buildMaterialStockCard(state, materialId, options?)` outputs ordered rows where every row (Opening Balance, Stock-In, and each FIFO Lot Split of an Issue) contains exact 2-decimal precision values:
- `entryDate` & `entryDateTh` (and `timestamp` for UI display)
- `partyDescription` (e.g., `"ยอดยกมา"`, `"รับจาก (ร้านดินสอสี)"`, `"จ่ายให้ นางสุธาสินี อ่อนสด"`)
- `lotSplitLabel` (e.g., `"(ตัด Lot เดิมหมด)"` / `"(ต่อ Lot ใหม่)"` when an issue splits across `>= 2` lots)
- `docNo` (e.g., `"บว. ๐๒/๒๕๖๙"`, `"สว ๐๘/๒๕๖๙"`)
- `unitPrice` (exact lot unit price, e.g., `65.00` or `48.00`)
- `inQty`, `inAmount` (`round2(inQty * unitPrice)`)
- `outQty`, `outAmount` (`round2(outQty * unitPrice)`)
- `balanceQty` (exact post-row total remaining units for this material)
- `balanceAmount` (exact post-row total remaining Baht valuation across all remaining lots of this material: `round2(prevBalanceAmount + inAmount - outAmount)`)
- `accountingNote` (`"บันทึกบัญชีเดบิท"` for opening/in | `"ค่าวัสดุใช้ไป"` for out)

### 1.2 Mandatory Table Summary Footer (`StockCardTotals`)
Every single-material Stock Card (`INV-02`) and every category/grand-total section of the Cut-Off Report (`INV-04`) MUST compute and append a bold summary footer row (`รวมทั้งสิ้น / สรุปยอดประจำงวด`):
- `totalInQty` (including opening balance for period-to-date reconciliation, plus separate breakdown of `openingQty/Amount` vs `periodInQty/Amount` in `INV-04`)
- `totalInAmount` (`round2(sum(row.inAmount))`)
- `totalOutQty` (`sum(row.outQty)`)
- `totalOutAmount` (`round2(sum(row.outAmount))`)
- `closingQty` (`totalInQty - totalOutQty`)
- `closingAmount` (`round2(totalInAmount - totalOutAmount)`)
- **Accounting Invariant Assertion:** `closingAmount === round2(sum(activeLots.remainingQty * activeLots.unitPrice))` MUST hold to the exact satang (`0.00`).

---

## 2. Printable Official Form Updates (PDF & DOCX via Shared IR)

Update `src/lib/inventory/templates/build-forms.ts`, `render-inv-html.ts`, and `render-inv-docx.ts` (all numbers formatted in Thai numerals `๐-๙` for print):

### 2.1 `INV-02` — บัญชีวัสดุ (Material Stock Card)
Upgrade the table columns so both **Quantity** and **Monetary Amount (บาท)** are visible on every row and in the summary footer:
- **2-Tier Repeated Header (`<thead>` / `<w:tblHeader/>`):**
  - Top row: `วัน เดือน ปี` (rowspan 2) | `รับจาก / จ่ายให้` (rowspan 2) | `เลขที่เอกสาร` (rowspan 2) | `ราคาต่อหน่วย` (rowspan 2) | **`รับ`** (colspan 2) | **`จ่าย (เบิก)`** (colspan 2) | **`คงเหลือ`** (colspan 2) | `หมายเหตุ` (rowspan 2)
  - Sub-row under `รับ`, `จ่าย`, `คงเหลือ`: **`จำนวน` | `จำนวนเงิน`** (for each of the 3 groups = 11 columns total; use clean `14pt` `TH Sarabun IT๙` on A4 Landscape or compact A4 Portrait so numbers never wrap awkwardly).
- **Split-Lot Clarity:** When a requisition withdraws from 2 lots at different prices, render consecutive rows under the same date & `เลขที่เอกสาร` showing the exact deduction and post-row remaining balance (`จำนวน` and `จำนวนเงิน`) after each lot deduction.
- **Bold Footer Row (`รวมทั้งสิ้น`):** Displays `totalInQty`, `totalInAmount`, `totalOutQty`, `totalOutAmount`, and final `closingQty`, `closingAmount` across the bottom of the table (repeating or anchored cleanly at the end of the material's card).

### 2.2 `INV-04` — รายงานสรุปการรับ-จ่าย และวัสดุคงเหลือ (รายงานตัดพัสดุ)
- Ensure every material row displays:
  `ลำดับ | รายการวัสดุ | หน่วย | ยอดยกมา (จำนวน / ยอดเงิน) | รับระหว่างงวด (จำนวน / ยอดเงิน) | เบิกจ่ายระหว่างงวด (จำนวน / ยอดเงิน) | คงเหลือสุทธิ (จำนวน / ยอดเงิน)`
- Include **Category Subtotal Rows** (grouped by the 18 official categories) AND a **Grand Total Summary Row (`รวมเป็นเงินทั้งสิ้น`)** at the bottom of the table, followed by Thai Baht text (`({{closingGrandTotalText}})`).

---

## 3. UI Table Upgrades (`PC InventoryWorkspace`)

Update the PC desktop views in `src/components/inventory/`:
1. **`AnnualAuditTab.tsx` (หน้าจอรายงานตัดพัสดุ & ตรวจนับประจำปี):**
   - Render the full valuation table directly on screen (with expandable rows per material to inspect individual FIFO lot price splits) and a sticky bottom **`สรุปยอดรวมทั้งตาราง`** footer bar showing Total Received (Qty + Baht), Total Withdrawn (Qty + Baht), and Net Remaining (Qty + Baht).
2. **`MaterialDetailDrawer.tsx` — Tab 2 (`ประวัติเฉพาะชิ้นนี้`):**
   - Display the per-material ledger table with `ราคา/หน่วย`, `รับ (จำนวน / เงิน)`, `เบิก (จำนวน / เงิน)`, `คงเหลือหลังเบิก (จำนวน / เงิน)`, clear visual badges when a withdrawal splits across old vs. new lot prices, and the bold **`สรุปยอดรวมท้ายตาราง`** row.
3. **`MaterialFifoTab.tsx` — Tab 3 (`ประวัติเบิก-รับเข้า`):**
   - Show both the deducted/added Baht amount (`- ๔๐๔.๐๐ บ.`) and post-transaction remaining stock (`คงเหลือ ๙ แผง · ๔๓๒.๐๐ บ.`) on every movement row.

---

## 4. Non-Destructive Guardrails & Verification Gate

- Preserve all existing Phase 1–12 behaviors (`procurement-bridge.ts`, `delete-guard.ts`, legacy `inventory-db.ts` tables, and `NEXT_PUBLIC_APP_MODE=INVENTORY_ONLY` compatibility).
- **Mandatory Vitest Test (`src/lib/inventory/__tests__/fifo-valuation-table.test.ts`):**
  - Reproduces the exact multi-price FIFO split scenario:
    1. Opening `10` units @ `65.00` THB (`650.00` THB).
    2. Issue #1: `6` units @ `65.00` = `390.00` THB -> remaining `4` units / `260.00` THB.
    3. Intake #2: `12` units @ `48.00` = `576.00` THB -> remaining `16` units / `836.00` THB.
    4. Issue #2: `7` units (single requisition crossing lots) -> splits into Row A (`4` @ `65.00` = `260.00`, remaining `12` / `576.00`) and Row B (`3` @ `48.00` = `144.00`, remaining `9` / `432.00`).
    5. Asserts Summary Footer equals: `Total In = 22 units / 1,226.00 THB`, `Total Out = 13 units / 794.00 THB`, `Closing = 9 units / 432.00 THB`.
    6. Verifies both PDF (`INV-02`, `INV-04`) and DOCX (`INV-02`, `INV-04`) render the split rows and summary totals in Thai numerals (`๐-๙`).

Run all checks cleanly:
```bash
npm run typecheck
npm test
npm run test:e2e
npm run build
```