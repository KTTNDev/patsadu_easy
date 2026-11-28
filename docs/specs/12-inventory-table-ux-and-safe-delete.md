# Phase 12: Progressive-Disclosure Inventory UX/UI & Two-Step Safe Delete Guard (Codebase-Aligned)

> **Target Repository:** `sarabun-workspace` (Next.js 16.4, React 19, TypeScript 5.9, Zod v4, Vitest 5, Playwright 1.63)
> **Prerequisite:** Existing `src/lib/inventory/`, `src/app/api/inventory/`, `src/components/inventory/` (PC), and `src/components/inventory/mobile/` (`/m/inventory`).
> **Critical Non-Destructive Guardrails:**
> 1. **Do NOT modify or remove `sourceProcurementCaseId`** in `StockLot` or break `src/lib/inventory/procurement-bridge.ts` (`DuplicateProcurementImportError`).
> 2. **Keep `try/catch` fallbacks intact** in `src/lib/inventory/server-context.ts` so `NEXT_PUBLIC_APP_MODE=INVENTORY_ONLY` on Vercel never crashes when local procurement SQLite tables are absent.
> 3. **Do NOT touch legacy SQLite tables** (`inventory_items`, `inventory_movements`, `inventory_files` in `inventory-db.ts`) or change the prop signature of `InventoryWorkspace` (`organization, department, connected, onDirty, onBusy`).
> 4. **Keep mobile routes lightweight:** NEVER import Playwright or heavy Core rendering modules into `/m/inventory`, `src/components/inventory/mobile/*`, or mobile `/api/inventory/*` endpoints.

---

## 1. Progressive-Disclosure UX/UI Upgrade (PC & Mobile)

### 1.1 Four Unified View Tabs (Inside `MaterialFifoTab.tsx` on PC & `StockManageView.tsx` on Mobile)
Add a clean 4-tab segmented switcher + compact filter bar (Keyword Search + 18-Category Pills + Timeframe Chips: `วันนี้`, `๗ วันล่าสุด`, `เดือนนี้`, `ปีงบปัจจุบัน`):
1. **`คงเหลือพร้อมเบิก` (Default):** Shows active (`!isArchived`) materials with `availableQty > 0`, sorted by most recent movement or lowest stock first.
2. **`ใกล้หมด / หมด`:** Shows active materials where `availableQty <= minStockQty` (including `0` stock) for quick reorder review.
3. **`ประวัติเบิก-รับเข้า`:** Chronological movement timeline sorted by timestamp `DESC`, displaying:
   - Exact Thai date & time (`๒๘ พ.ย. ๖๙ · ๑๔:๒๐`) + Document No. (`บว. ๐๕/๒๕๖๙` or `สว ๑๓/๒๕๗๐`)
   - Movement badge (`เบิกออก` amber / `รับเข้า` emerald) + photo thumbnail + material name
   - Quantity delta (`- ๓ แผง` / `+ ๓๐ รีม`) + post-movement balance sub-label
   - Requester name (`พี่ณกัญญา`) or vendor/source label
   - Status pill (`รอเซ็นรับ` amber / `ตัดสต๊อกแล้ว` green)
4. **`รายการทั้งหมด`:** Shows the entire division catalog, with a toggle switch `"แสดงรายการที่ปิดใช้งาน (Archived)"`.

### 1.2 Clean 5-Column Main Display (Zero Accounting Clutter)
Hide `ledgerSeqNo`, `storageLocation`, `maxStockQty`, `บันทึกบัญชีเดบิท`, and multi-lot cost breakdowns from the main table/list. Show ONLY:
1. **พัสดุ & รูปภาพ:** `44x44px` rounded photo thumbnail (`ItemPhotoThumb` / `/api/inventory/photos/[fileId]`) + bold material name + 1-line size/spec.
2. **หมวดหมู่:** Compact category tag (`๐๑ สำนักงาน`).
3. **ยอดพร้อมเบิก:** Bold Thai numeral `availableQty` + unit + status dot (`🟢 ๑๒ แผง`, `🟡 ๒ รีม`, `🔴 หมด`), with muted sub-label `จองรอเซ็น X` only when `reservedQty > 0`.
4. **อัปเดตล่าสุด:** Formatted Thai date + time + latest action (`๒๘ พ.ย. ๖๙ · ๑๔:๒๐ · เบิกออก`).
5. **ทำงานด่วน:** Quick `+ เบิก` / `- [ qty ] +` action button (and quick `+ รับเข้า` on PC). **NO delete/trash button on main rows or cards!**

### 1.3 Slide-Over Detail Drawer (PC) & Bottom Detail Sheet (Mobile)
Clicking any material row/card opens a 3-tab detail panel (`MaterialDetailDrawer.tsx`):
- **Tab 1 (`สต๊อก & Lot ราคา FIFO`):** Large zoomable photo, active FIFO `StockLot` list (`Lot / เลขที่เอกสาร / ราคาต่อหน่วย / คงเหลือ`), and administrative metadata (`ลำดับที่ในเล่ม`, `รหัสวัสดุ`, `ที่เก็บ`, `จำนวนอย่างสูง / อย่างต่ำ`).
- **Tab 2 (`ประวัติเฉพาะชิ้นนี้`):** Timestamped intake and requisition history for this material + button `ดูบัญชีวัสดุ (INV-02)` on PC.
- **Tab 3 (`แก้ไข / ลบรายการ`):** Edit material fields, retake/replace photo (`drive-photo-service.ts`), `+ รับของเข้าชิ้นนี้`, and at the very bottom inside a red-bordered **Danger Zone**: button **`ลบรายการพัสดุนี้`**.

---

## 2. Two-Step Safe Material Deletion (`src/lib/inventory/delete-guard.ts`)

### 2.1 Remove 1-Click Delete & Enforce Domain Rules
1. **Remove immediate 1-click delete** from `StockManageView.tsx` and `MobileInventoryShell.tsx`. Deletion can ONLY be initiated from inside `MaterialDetailDrawer` / `ItemFormSheet` Danger Zone.
2. Implement `evaluateMaterialDeletion(state, materialId)` and `executeMaterialDeletion(state, materialId, confirmationText, reason?)`:
   - **Rule A (`BLOCKED_BY_PENDING`):** If any `DRAFT` or `PENDING_SIGNATURE` requisition contains `materialId`, block deletion/archiving completely and return the list of blocking requisition numbers (e.g., `บว. ๐๒/๒๕๖๙`).
   - **Rule B (`ARCHIVE_ONLY`):** If the material has `>= 1` `COMMITTED` issue entry in `LedgerEntries` (or `remainingQty > 0` from committed history), forbid permanent hard-delete so `INV-02` and `INV-04` fiscal year reports never break. Transition `isArchived = true` instead.
   - **Rule C (`HARD_DELETE_ALLOWED`):** If the material has **zero `COMMITTED` issue entries** (e.g., newly added by mistake, even if an initial unissued `StockLot` was created), permanently delete the `MaterialItem`, its unissued `StockLot`s, and its unissued `LedgerEntries`, and return `photoDriveFileId` / local file path for cleanup.
   - **Typed Confirmation Check:** Require `confirmationText.trim()` to equal either `material.name.trim()` OR `"ยืนยันการลบ"`. Reject mismatches with a validation error.

### 2.2 API & Storage Enforcement
- Update `DELETE /api/inventory/items` (and `src/app/api/inventory/domain/route.ts` for PC delete action):
  - Require JSON body `{ id: string, confirmationText: string, reason?: string }`.
  - Run `evaluateMaterialDeletion()` & `executeMaterialDeletion()` across both `GoogleSheetsInventoryRepository` (`sheets-repository.ts`) and `LocalFileInventoryRepository` (`local-repository.ts` / `repository.ts`), cleaning up the image via `drive-photo-service.ts` when hard-deleted.
- Update `DeleteMaterialConfirmModal.tsx` (shared across PC & Mobile):
  - Shows photo thumbnail, material name, current quantity, deletion mode badge (`ลบถาวร` vs `ปิดใช้งานถาวร`), optional reason input, and mandatory text input requiring the user to type **`ยืนยันการลบ`** or the exact material name before enabling the red confirm button.

### 2.3 Timestamps on Movements
- Ensure `StockLot`, `Requisition`, and `StockLedgerEntry` include `createdAt` / `updatedAt` ISO timestamps (defaulting cleanly for existing records without breaking Zod parsing of older `inventory_domain_state` rows) so timestamps render accurately across all views.

---

## 3. Verification Gate (Phase 12)

Codex / Antigravity MUST write and pass:
1. **`src/lib/inventory/__tests__/delete-guard.test.ts`:**
   - Rejects deletion when `confirmationText` does not match `material.name` or `"ยืนยันการลบ"`.
   - Blocks deletion when referenced by a `PENDING_SIGNATURE` requisition (`BLOCKED_BY_PENDING`).
   - Hard-deletes mistakenly added item with 0 committed issues (removing unissued lots & ledger rows).
   - Soft-archives (`isArchived: true`) item that has `COMMITTED` issue history (`ARCHIVE_ONLY`).
2. **`e2e/inventory-ux-and-safe-delete.spec.ts`:**
   - Tests the 4 view tabs and timestamp display on both PC (`InventoryWorkspace`) and Mobile (`/m/inventory`).
   - Verifies the 1-click trash button is gone from main cards, opens the Detail Drawer Danger Zone, verifies confirm button stays disabled until `"ยืนยันการลบ"` is typed, and confirms deletion.
3. Run all release checks cleanly:

```bash
npm run typecheck
npm test
npm run test:e2e
npm run build
```