# Phase 10: Enhanced Visual Mobile UX/UI, Full Requisition Form CRUD & Staff Directory Database

> **Target Repository:** `sarabun-workspace` (Next.js 16.4, React 19, TypeScript 5.9, Zod 4.6, Lucide React 1.43, Vitest 5, Playwright 1.63)
> **Prerequisite:** Phase 9 (`docs/specs/09-portable-mobile-inventory-and-sheets.md` — `/m/inventory` and `GoogleSheetsInventoryRepository`) is implemented.
> **Objective:** Upgrade the mobile field companion (`/m/inventory`) with:
> 1. **High-Clarity Visual Equipment UX/UI** — prominent item photography on selection cards, cart lines, and pending forms; instant `- [ qty ] +` steppers with direct numeric keypad entry; and clear visual FIFO lot-split indicators.
> 2. **Complete Requisition Form CRUD (`Create / Edit / Delete`)** — allow officers to add, edit quantities, remove lines, or cancel/delete requisitions effortlessly *both* in the cart and after submission while in `DRAFT` or `PENDING_SIGNATURE` status (safely recalculating FIFO reservations atomically).
> 3. **Staff Directory Database (`StaffDirectory`)** — persistent Google Sheets tab (`StaffDirectory`) + local fallback storing municipal staff (`fullName`, `position`, `subUnit`, `nickname`, `usageCount`, `isActive`) with 1-tap "เบิกบ่อย" (Frequent Staff) chips, instant search, inline "+ เพิ่มเจ้าหน้าที่ใหม่", and full CRUD management.

---

## 1. File Architecture (`Phase 10`)

```text
src/lib/inventory/
├── schema.ts                       # Extend with StaffMemberSchema & update Requisition edit payload schemas
├── fifo-engine.ts                  # Add atomic updatePendingRequisition() (release old reservation -> re-allocate FIFO -> lock new)
├── storage/
│   ├── sheets-repository.ts        # Add StaffDirectory tab CRUD + incrementStaffUsage() + atomic requisition update/delete
│   └── local-repository.ts         # Matching StaffDirectory & requisition CRUD methods for local/offline mode
└── __tests__/
    ├── staff-directory.test.ts     # Tests Staff CRUD, usageCount auto-ranking, soft-deactivate
    └── requisition-crud.test.ts    # Tests editing quantities/lines on PENDING_SIGNATURE requisition & FIFO reservation diffing

src/app/api/inventory/
├── staff/
│   └── route.ts                    # GET (active sorted by usageCount), POST (create), PATCH (edit), DELETE (deactivate/delete)
└── requisitions/
    └── [id]/route.ts               # PATCH (edit lines/requester/receiver on DRAFT/PENDING_SIGNATURE), DELETE (cancel & release stock)

src/components/inventory/mobile/
├── components/
│   ├── VisualItemCard.tsx          # Large 1:1 photo card, stock status pill, inline "- [ qty ] +" stepper with direct numeric edit
│   ├── StaffQuickPicker.tsx        # Top 5 frequent staff chips + instant search + 1-tap inline "+ เพิ่มชื่อเจ้าหน้าที่ใหม่"
│   └── ItemPhotoThumb.tsx          # Crisp thumbnail with graceful category-icon fallback & tap-to-zoom lightbox
├── sheets/
│   ├── RequisitionFormSheet.tsx    # Unified Create & Edit Requisition sheet (visual photo rows, + add item picker, -/+ qty, delete line, FIFO breakdown)
│   └── StaffDirectorySheet.tsx     # Full Staff Directory manager (Add / Edit / Delete staff members stored in DB)
└── views/
    ├── QuickWithdrawView.tsx       # Upgraded to use VisualItemCard + RequisitionFormSheet
    └── PendingQueueView.tsx        # Upgraded with "แก้ไขใบเบิก" (Edit), "ลบ/ยกเลิก" (Delete), and "ยืนยันเซ็นรับแล้ว" (Commit)

e2e/
└── mobile-ux-staff-crud.spec.ts    # Playwright mobile viewport (390x844) E2E test for visual cards, form edit/delete & staff directory
```

---

## 2. Staff Directory Database Schema & API (`StaffDirectory`)

### 2.1 Zod Schema (`schema.ts`)
```ts
export const StaffMemberSchema = z.object({
  id: z.string(),
  prefix: z.string().default(""),            // e.g. "นาย", "นาง", "นางสาว"
  fullName: z.string().min(1),               // e.g. "นางสาวณกัญญา ดีเบา"
  nickname: z.string().default(""),          // Short label for mobile quick-pick chip e.g. "พี่ณกัญญา"
  position: z.string().min(1),               // e.g. "ผู้ช่วยนักพัฒนาชุมชน"
  subUnit: z.string().default("กองสวัสดิการสังคม"), // e.g. "ฝ่ายสังคมสงเคราะห์", "งานธุรการ"
  usageCount: z.number().int().nonnegative().default(0), // Auto-incremented each time they withdraw
  isActive: z.boolean().default(true),
});
```

### 2.2 Google Sheets Tab (`StaffDirectory`)
- Auto-create sheet tab `StaffDirectory` with headers:
  `id | prefix | fullName | nickname | position | subUnit | usageCount | isActive | updatedAt`
- Seed default division staff on first initialization (matching existing agency personnel in `default-agency.ts` so the picker works out-of-the-box).
- **Auto-Ranking Rule:** Whenever a requisition is submitted or committed, increment `usageCount` by `1` for `requesterId` (and `receiverId` if different) so frequent withdrawers automatically surface as top quick-pick chips.

---

## 3. Atomic Requisition Form Edit & Delete Engine (`fifo-engine.ts`)

Officers frequently need to adjust a requisition *after* creating/printing it (`PENDING_SIGNATURE`) when the recipient picks up a different quantity at the storage cabinet:

1. **`updateRequisitionDraftOrPending(state, reqId, updatedPayload)`:**
   - Guard: Only allowed when `requisition.status === "DRAFT" || requisition.status === "PENDING_SIGNATURE"`. Throw `RequisitionLockedError` if `COMMITTED` or `CANCELLED`.
   - Step 1 (Virtual Release): Temporarily subtract the requisition's previous `allocations` from `lot.reservedQty` in memory.
   - Step 2 (Re-Allocate FIFO): Run `previewFifoAllocation()` for every line in `updatedPayload.lines` against the released lot pool (throws `InsufficientStockError` cleanly without corrupting state if requested quantity exceeds stock).
   - Step 3 (Apply New Reservation): If `status === "PENDING_SIGNATURE"`, lock the newly computed `allocations` onto `lot.reservedQty` and save updated `lines`, `requesterName`, `requesterPosition`, `receiverName`, and `purpose`.
2. **`deleteOrCancelRequisition(state, reqId)`:**
   - Guard: Forbidden if `COMMITTED`.
   - Releases all `reservedQty` held by that requisition back to `StockLots` and marks `status = "CANCELLED"` (or removes if still `DRAFT`).
3. **`cloneRequisitionAsNewDraft(existingRequisition)`:**
   - Copies the item list and staff details of any past requisition (including `COMMITTED` ones) into a fresh cart/draft with live available stock re-checked.

---

## 4. Mobile UX/UI Specifications (`390x844` Viewport)

### 4.1 `VisualItemCard.tsx` (Equipment Photo-First Grid)
- **Card Layout:**
  - Top: Full-width `aspect-square` rounded image container (`object-cover` with tap-to-preview full photo modal so officers can verify exact model/color). If no photo is uploaded yet, show a clean high-contrast category badge + quick camera icon badge `"เพิ่มรูป"`.
  - Middle: Bold 2-line clamped item title (`15px–16px`), subtle 1-line size/spec (`13px` muted), and high-contrast availability pill:
    - Green (`พร้อมเบิก ๑๒ แผง`) when `availableQty > minStockQty`
    - Amber (`ใกล้หมด ๒ แผง`) when `0 < availableQty <= minStockQty`
    - Gray (`หมดสต๊อก`) when `availableQty === 0`
  - Bottom Action Zone (`min-height: 44px` touch target):
    - When `qtyInCart === 0`: Full-width **`+ เบิก`** button (disabled when out of stock).
    - When `qtyInCart > 0`: Highlighted border around card + 3-part stepper **`[ − ]  [ ๒ ]  [ + ]`**, where tapping the center number opens a clean inline numeric input (`inputMode="numeric"`) for fast direct quantity typing.

### 4.2 `RequisitionFormSheet.tsx` (Unified Create & Edit Form Sheet)
- Opens as a full-height mobile bottom sheet (`92vh`) both when tapping **"เปิดฟอร์มเบิก"** from the cart AND when tapping **"แก้ไขใบเบิก"** on any card in the `รอเซ็นรับ` (Pending) tab:
  1. **Header:** Shows mode (`สร้างใบเบิกวัสดุใหม่` vs `แก้ไขใบเบิก เลขที่ ๐๒/๒๕๖๙`), date picker, and close button.
  2. **Staff Selection Section (`StaffQuickPicker`):**
     - Label `ผู้เบิกพัสดุ` + button `จัดการรายชื่อ (DB)` (opens `StaffDirectorySheet`).
     - Horizontal row of **Top 5 Frequent Staff Chips** (`พี่ณกัญญา`, `คุณสุธาสินี`, ...) — tapping a chip highlights it and auto-fills `fullName`, `position`, and `subUnit`.
     - Searchable dropdown input + inline **`+ เพิ่มชื่อเจ้าหน้าที่ใหม่ลงฐานข้อมูล`** mini-drawer (fields: `ชื่อ-สกุล`, `ชื่อเล่น/ปุ่มลัด`, `ตำแหน่ง`, `ฝ่าย/งาน` -> saves directly to `StaffDirectory` and selects immediately).
     - Checkbox `[x] ผู้รับของเป็นคนเดียวกับผู้เบิก` (unchecking reveals a second `StaffQuickPicker` for `ผู้รับของ`).
  3. **Visual Line-Item Editor List:**
     - Each selected item renders as a horizontal card containing:
       - **`48x48px` Equipment Photo Thumbnail**
       - Item name + available stock caption (`พร้อมเบิก ๑๒ แผง`)
       - Inline **`[ − ] [ qty ] [ + ]`** stepper + red trash icon button **`ลบรายการ`**
       - Expandable/compact FIFO breakdown line showing exact lot/price splits (e.g., `Lot ยกมา: ๒ แผง @ ๖๕ บ. | Lot 107/5339: ๑ แผง @ ๔๘ บ.`).
     - Prominent dashed button below the list: **`+ เพิ่มรายการพัสดุเข้าฟอร์มนี้`** (opens compact visual item search modal to add more items right inside the edit sheet).
  4. **Sticky Footer Action Bar:**
     - In Create mode:
       - **`จองยอดไว้ (รอพิมพ์ใบเบิกที่ PC)`** (`PENDING_SIGNATURE`)
       - **`ยืนยันตัดสต๊อกทันที`** (`COMMITTED`)
     - In Edit Pending mode:
       - **`บันทึกการแก้ไขใบเบิก`** (updates reservation & FIFO split)
       - **`ยกเลิกใบเบิกนี้ (คืนสต๊อก)`** (with 1-tap confirmation).

### 4.3 `StaffDirectorySheet.tsx` (Staff Database Manager)
- Accessible from the top bar (`รายชื่อ จนท.`) or inside `RequisitionFormSheet`.
- Searchable list of all saved staff showing avatar initials, `fullName`, `nickname`, `position`, `subUnit`, and badge `เบิกแล้ว X ครั้ง`.
- Supports **Add New**, **Edit**, and **Delete/Deactivate** with immediate sync to Google Sheets `StaffDirectory`.

---

## 5. Acceptance Criteria & Verification Tests (Phase 10)

Codex MUST write and pass:
1. **`staff-directory.test.ts`:**
   - Creates staff members, verifies sorting by `usageCount DESC` for frequent quick-pick chips, updates position/sub-unit, and deactivates/deletes cleanly.
2. **`requisition-crud.test.ts`:**
   - Creates a `PENDING_SIGNATURE` requisition for 5 units (reserving 5 of 10).
   - Edits the pending requisition to 3 units and adds a second item -> verifies old reservation releases cleanly, new reservation locks 3 units, and `availableQty` updates to `7`.
   - Deletes/cancels the pending requisition -> verifies `reservedQty` returns to `0` (`availableQty === 10`).
3. **`e2e/mobile-ux-staff-crud.spec.ts` (Playwright Mobile `390x844`):**
   - Opens `/m/inventory` -> verifies equipment photos render on cards -> adds a new staff member via inline "+ เพิ่มชื่อเจ้าหน้าที่ใหม่" -> selects two items via visual cards -> submits requisition -> opens `รอเซ็นรับ` tab -> taps **`แก้ไขใบเบิก`**, changes quantity and removes 1 line -> saves -> taps **`ยืนยันเซ็นรับแล้ว`** and verifies final stock balance.

Run all release gates with zero errors:
```bash
npm run typecheck
npm test
npm run test:e2e
npm run build
```