# Phase 9: Portable Mobile-First Inventory Companion & Google Sheets/Drive Cloud Adapter

> **Target Repository:** `sarabun-workspace` (Next.js 16.4 App Router, React 19, TypeScript 5.9, Zod 4.6, `@googleapis/drive` 22.0, `jose` 6.2, `sharp` 0.35, Vitest 5)
> **Prerequisite:** Phases 5–6 (`src/lib/inventory/` FIFO engine, 18-category catalog, and PC forms/UI) are implemented.
> **Objective:**
> 1. Replace the local-only inventory storage with a **Cloud-Synced Google Sheets + Google Drive Adapter** (`GoogleSheetsInventoryRepository`) with seamless local JSON fallback when offline/unconfigured.
> 2. Build an ultra-lightweight, **Portable Mobile-First Web/PWA Companion (`/m/inventory`)** strictly focused on fast field actions (**Quick FIFO Requisition, Pending-Signature Confirmation, Camera Stock-In, Item Add/Edit/Delete, and Quick Asset Loan**) — deliberately excluding heavy tables, annual audit reports, and PDF/DOCX print engines (which stay exclusively on the PC desktop UI).
> **Dependency Constraint:** Use ONLY existing packages in `package.json` (`jose` + native `fetch` for Google Sheets REST API v4, `@googleapis/drive` for photo storage, `sharp` for mobile image compression). Do NOT install heavy new packages.

---

## 1. Architecture & Portability Rules

### 1.1 Dual-Adapter Repository (`src/lib/inventory/storage/`)
Upgrade `src/lib/inventory/repository.ts` to support a pluggable `InventoryRepository` interface with automatic environment detection:
1. **`GoogleSheetsInventoryRepository` (Active when `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY`, `INVENTORY_SPREADSHEET_ID`, and `INVENTORY_DRIVE_FOLDER_ID` are set):**
   - Authenticates via Service Account JWT signed with `jose` (`RS256`, scopes: `https://www.googleapis.com/auth/spreadsheets` and `https://www.googleapis.com/auth/drive.file`).
   - Calls **Google Sheets API v4** via native `fetch` across 6 structured tabs (auto-initialized with header rows if missing):
     - `Materials` (includes `photoDriveFileId`, `photoUrl`, `isArchived`, `updatedAt`)
     - `StockLots` (includes `rowVersion` integer for optimistic concurrency locking!)
     - `Requisitions` (JSON-serialized `lines` + status + `signedPhotoUrl`)
     - `LedgerEntries` (append-only immutable rows)
     - `Assets` (includes `photoUrl`)
     - `AssetLoans`
   - **Optimistic Locking on FIFO Deduction:** Before committing or reserving a requisition, verify `rowVersion` of affected `StockLots` rows; if changed concurrently by another device, re-read and retry up to 3 times before returning a clear conflict error.
   - **Short-Lived Server Cache (15s TTL):** Cache read responses in memory for instant mobile browsing, invalidating immediately on any write (`POST`/`PATCH`/`DELETE`).
2. **`LocalFileInventoryRepository` (Automatic Fallback):**
   - Used seamlessly during local development, Vitest runs, or offline desktop mode when Google env vars are absent.

### 1.2 Photo Storage & Mobile Compression (`media/drive-photo-service.ts`)
- Never store Base64 images inside Google Sheets cells.
- Mobile camera uploads (`<input type="file" accept="image/*" capture="environment">`) POST to `/api/inventory/photos`:
  1. Process with `sharp`: `.rotate()` (fix phone EXIF orientation) -> `.resize({ width: 900, height: 900, fit: "inside", withoutEnlargement: true })` -> `.jpeg({ quality: 80, mozjpeg: true })` (~80–120 KB per photo for fast 4G/5G mobile loading).
  2. Upload to Google Drive folder (`INVENTORY_DRIVE_FOLDER_ID`) via `@googleapis/drive` (or local `public/uploads/inventory/` in fallback mode).
  3. Return `{ fileId, previewUrl }` (serve Drive images via a lightweight cached proxy route `/api/inventory/photos/[fileId]` so private Drive files display reliably in mobile `<img>` tags without public link permission issues).

---

## 2. File Structure for Phase 9

```text
src/lib/inventory/
├── storage/
│   ├── sheets-auth.ts              # JWT token generator & cache using jose (RS256)
│   ├── sheets-client.ts            # Typed Google Sheets v4 REST helper (batchGet, append, update, auto-init headers)
│   ├── sheets-repository.ts        # Full InventoryRepository backed by Google Sheets + optimistic rowVersion lock
│   └── local-repository.ts         # Fallback local storage adapter
├── media/
│   └── drive-photo-service.ts      # sharp mobile resize + @googleapis/drive upload & stream reader
└── __tests__/
    ├── sheets-repository.test.ts   # Unit tests with mocked Sheets/Drive HTTP responses + optimistic lock retry test
    └── mobile-item-crud.test.ts    # Tests item photo update, soft-archive delete protection, and mobile quick-requisition

src/app/
├── manifest.ts                     # Next.js PWA Web App Manifest ("พัสดุกองสวัสดิการฯ" standalone mobile icon)
├── m/
│   └── inventory/
│       └── page.tsx                # Dedicated ultra-lightweight Mobile Field App route
└── api/
    └── inventory/
        ├── mobile-sync/route.ts    # GET: Single compact payload (materials + stock summary + pending requisitions + active loans)
        ├── items/route.ts          # POST (create), PATCH (edit), DELETE (archive/delete with active-stock guard)
        ├── requisitions/route.ts   # POST (quick create reserve/commit), PATCH (confirm signature / cancel)
        ├── intake/route.ts         # POST (quick stock-in + photo)
        └── photos/
            ├── route.ts            # POST: Mobile camera upload -> sharp -> Drive
            └── [fileId]/route.ts   # GET: Cached image stream proxy for fast mobile thumbnails

src/components/inventory/mobile/
├── MobileInventoryShell.tsx        # Sticky top search/category bar + 4-tab bottom thumb navigation + PC mode switch link
├── views/
│   ├── QuickWithdrawView.tsx       # Visual photo cards + inline "- 1 +" stepper + sticky bottom Requisition Cart
│   ├── PendingQueueView.tsx        # Pending-signature cards with 1-tap "ยืนยันเซ็นรับแล้ว" + camera snap for signed sheet
│   ├── StockManageView.tsx         # "+ รับของเข้า / เพิ่มรายการใหม่" + Edit/Delete item cards with camera capture
│   └── QuickAssetView.tsx          # Lightweight equipment loan/return cards (no annual audit clutter)
└── sheets/
    ├── MobileCartSheet.tsx         # Bottom slide-up sheet: pick requester/receiver, preview FIFO split, Reserve vs Instant Commit
    └── ItemFormSheet.tsx           # Bottom slide-up sheet: Camera photo box, 18-category unit autocomplete, Add/Edit/Delete

e2e/
└── mobile-inventory-portable.spec.ts # Playwright mobile viewport (390x844) E2E test
```

---

## 3. Portable Mobile UI/UX Specification (`/m/inventory`)

Design strictly for **one-handed smartphone operation (`360px–430px` viewport)** with large touch targets (`min-height: 44px`), zero horizontal scrolling, and zero heavy report tables:

### 3.1 Top Bar & Offline Cache
- Compact header: `"คลังพัสดุกองสวัสดิการฯ"` + live sync indicator dot (`ซิงก์แล้ว` / `กำลังบันทึก...` / `ออฟไลน์`) + manual refresh icon + subtle desktop icon link (`เปิดโหมด PC พิมพ์ฟอร์ม`).
- Instant search input (`ค้นหาชื่อพัสดุ...`) + horizontal scrollable category pills (`ทั้งหมด`, `๐๑ สำนักงาน`, `๑๒ คอมพิวเตอร์`, `๐๓ งานบ้านฯ`, ...).
- Persist last fetched snapshot in `localStorage` so opening `/m/inventory` renders cards in `< 100ms` while background sync refreshes from Google Sheets.

### 3.2 Bottom Thumb Navigation (4 Tabs Only)
1. **`เบิกด่วน` (Quick Withdraw — Default Landing Tab):**
   - 2-column visual card grid (or clean list toggle):
     - Crisp square photo thumbnail (or clean category icon placeholder if no photo yet).
     - Item name + size/spec + unit.
     - High-contrast availability pill: `พร้อมเบิก ๑๒ แผง` (Green), `ใกล้หมด ๒ แผง` (Amber), `หมด` (Gray/Red, disabled).
     - Direct **`+ เบิก`** button that transforms into **`- [ 2 ] +`** stepper right on the card!
   - **Sticky Bottom Cart Bar** (appears when `cart.length > 0`):
     - Shows `เลือกแล้ว X รายการ (รวม Y ชิ้น)` + **`ดำเนินการเบิก >`** button.
     - Opens `MobileCartSheet`:
       - Pick `ผู้เบิก` (quick-select frequent staff chips or type name) + optional `ผู้รับของ` (if different).
       - Live **FIFO Price/Lot Split Preview** (transparently shows if an item splits across 2 prices).
       - Two clear action buttons:
         - **`จองยอด & รอกลับไปพิมพ์ใบเบิกที่ PC`** (`PENDING_SIGNATURE`)
         - **`ยืนยันตัดสต๊อกทันที (เซ็นใบเบิกแล้ว)`** (`COMMITTED`)
2. **`รอเซ็นรับ` (Pending Queue — with Badge Count):**
   - Shows only `PENDING_SIGNATURE` requisitions waiting for physical paper signature.
   - Each card shows requisition no. (`๐๒/๒๕๖๙`), requester name, itemized list, and 2 large buttons:
     - **`ยืนยันเซ็นรับแล้ว (ตัดสต๊อก)`** (with optional camera icon to snap the signed sheet)
     - **`ยกเลิกคืนยอด`**
3. **`นำเข้า / จัดการ` (Stock-In & Item CRUD):**
   - Two prominent top action cards:
     - **`+ รับพัสดุเข้าคลัง (ซื้อเพิ่ม / ยกมา)`** -> pick existing item (or create new) + enter Qty, Unit Price, PO/Receipt ref -> creates new FIFO `StockLot`.
     - **`+ เพิ่มรายการวัสดุใหม่`** -> opens `ItemFormSheet` with large **"ถ่ายรูปอุปกรณ์"** camera button, 18-category standard unit autocomplete, storage location, and `minStockQty`.
   - Below: searchable list of all items with **`แก้ไข`** (update name, spec, photo, minStock) and **`ลบ / ปิดใช้งาน`**:
     - **Safe Delete Rule:** If an item has `0` historical ledger entries, allow permanent `DELETE`; if it has historical stock movements, soft-archive (`isArchived: true`) so past fiscal year reports on PC never break!
4. **`ยืมครุภัณฑ์` (Quick Equipment Loan/Return):**
   - Compact cards showing division equipment photo, asset code, current holder, and 1-tap **`ยืมออก`** / **`รับคืน`** bottom sheet.

---

## 4. Acceptance Criteria & Verification Gate (Phase 9)

1. **`sheets-repository.test.ts`:**
   - Verifies Google Sheets v4 batchGet/update payload formatting, optimistic `rowVersion` conflict detection & retry, and automatic fallback to `LocalFileInventoryRepository` when env vars are unset.
2. **`mobile-item-crud.test.ts`:**
   - Tests adding a new material with a `sharp`-processed photo, updating item details, permanent delete of unused item vs. safe soft-archive of item with ledger history.
3. **`e2e/mobile-inventory-portable.spec.ts` (Playwright Mobile Viewport `390x844`):**
   - Opens `/m/inventory` -> adds a new item with photo -> records stock-in (`10` units @ `120` THB) -> taps `+ เบิก` (`3` units) from visual card -> submits requisition -> verifies `Pending Queue` badge increments -> taps `ยืนยันเซ็นรับแล้ว` -> verifies available stock drops to `7` with zero horizontal overflow on mobile screen.
4. Run all checks with zero errors:

```bash
npm run typecheck
npm test
npm run test:e2e
npm run build
```
