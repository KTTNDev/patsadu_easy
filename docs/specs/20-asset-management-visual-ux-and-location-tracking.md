# Phase 20: Visual Asset Management UX/UI, Storage Location Tracking & Full Asset CRUD (PC & Mobile)

> **Target Repository:** `sarabun-workspace` (Next.js 16.4, React 19, TypeScript 5.9, Zod v4, Lucide React, Vitest 5, Playwright 1.63)
> **Prerequisite:** Phases 9–19 (`src/lib/inventory/`, `drive-photo-service.ts`, `sheets-repository.ts`, `delete-guard.ts`, `AssetRegistryTab.tsx`, `QuickAssetView.tsx`, `MobileA4PrintSheet.tsx`) are implemented.
> **Objective:** Upgrade the **Equipment / Fixed Asset (`ครุภัณฑ์`)** experience across both **PC (`AssetRegistryTab.tsx`)** and **Mobile (`/m/inventory` — `QuickAssetView.tsx`)** to match the visual polish and usability of the Materials system, adding:
> 1. **Photo-First Visual Cards (Mobile) & Hairline Data Table (PC)** with 4 progressive-disclosure filter tabs and Arabic numerals (`0-9`) across all interactive UI.
> 2. **Storage / Installation Location (`storageLocation`) + 1-Tap Location Transfer (`ย้ายที่เก็บ`)** with persistent chronological `locationHistory` logs.
> 3. **Complete Asset CRUD (Add / Edit / Camera Photo Upload / Two-Step Safe Delete)** and **Slide-Over Detail Drawer (PC) / Bottom Detail Sheet (Mobile)** with direct `INV-03` A4 print/export triggers.

---

## 1. Domain Schema & Storage Extensions (`src/lib/inventory/`)

### 1.1 Extend `AssetItemSchema` & `AssetLocationLogSchema` (`schema.ts` & `types.ts`)
Maintain full backward compatibility with existing `Assets` rows in Google Sheets and SQLite `inventory_domain_state` by using `.default(...)` / `.optional()`:

```ts
export const AssetLocationLogSchema = z.object({
  id: z.string(),
  fromLocation: z.string().default(""),
  toLocation: z.string().min(1),
  movedBy: z.string().default(""),
  note: z.string().default(""),
  movedAt: z.string(), // ISO timestamp
});

// Extend AssetItemSchema with:
// - storageLocation: z.string().default("")          // ที่เก็บ / จุดติดตั้งปัจจุบัน e.g. "ห้องธุรการ ชั้น 2"
// - photoDriveFileId: z.string().optional()
// - photoUrl: z.string().optional()
// - categoryCode: z.string().default("")
// - brandModel: z.string().default("")               // ยี่ห้อ / รุ่น / หมายเลขเครื่อง (Serial)
// - acquisitionDate: z.string().default("")          // วันที่ได้มา
// - acquisitionPrice: z.number().nonnegative().default(0) // ราคาได้มา (บาท)
// - conditionStatus: z.enum(["AVAILABLE", "LOANED", "MAINTENANCE", "DISPOSED"]).default("AVAILABLE")
// - locationHistory: z.array(AssetLocationLogSchema).default([])
// - isArchived: z.boolean().default(false)
// - updatedAt: z.string().default("")
```

### 1.2 Domain Operations (`mobile-service.ts` / `asset-service.ts`)
1. **`createAssetItem` & `updateAssetItem`:**
   - Supports photo attachment (`photoDriveFileId`, `photoUrl` via `drive-photo-service.ts`), `assetCode`, `name`, `brandModel`, `storageLocation`, `acquisitionDate`, `acquisitionPrice`, and `conditionStatus`.
   - When `storageLocation` changes during `updateAssetItem`, automatically append an `AssetLocationLog` entry to `locationHistory`.
2. **`moveAssetLocation(state, assetId, { toLocation, movedBy, note })`:**
   - Dedicated fast action that updates `asset.storageLocation`, updates `asset.updatedAt`, and prepends a timestamped `AssetLocationLog` record (`fromLocation -> toLocation`).
3. **`evaluateAssetDeletion` & `executeAssetDeletion` (`delete-guard.ts`):**
   - **Rule A (`BLOCKED_BY_ACTIVE_LOAN`):** If `asset.conditionStatus === "LOANED"` or an unreturned `AssetLoan` exists, block deletion/archiving and name the current borrower.
   - **Rule B (`ARCHIVE_ONLY`):** If the asset has `>= 1` historical `AssetLoan` record, forbid hard-delete and set `isArchived = true` to preserve `INV-03` audit history.
   - **Rule C (`HARD_DELETE_ALLOWED`):** If zero loan history exists, permanently remove the `AssetItem` and clean up its photo via `drive-photo-service.ts` after verifying typed confirmation (`asset.name` or `"ยืนยันการลบ"`).

### 1.3 Google Sheets & Local Repository Sync (`sheets-repository.ts` & `local-repository.ts`)
- Update `Assets` sheet column mapping to persist `storageLocation`, `photoDriveFileId`, `photoUrl`, `brandModel`, `acquisitionDate`, `acquisitionPrice`, `conditionStatus`, `locationHistoryJson`, `isArchived`, and `updatedAt` without breaking existing rows.

---

## 2. API Endpoints (`src/app/api/inventory/`)

1. **Upgrade `src/app/api/inventory/assets-quick/route.ts` (or add `src/app/api/inventory/assets/route.ts`):**
   - `POST` (action: `"CREATE"` | `"UPDATE"` | `"MOVE_LOCATION"` | `"LOAN"` | `"RETURN"`)
   - `DELETE` (requires `{ id, confirmationText, reason? }` with two-step typed confirmation guard)
2. **Ensure `src/app/api/inventory/domain/route.ts` & `mobile-sync/route.ts`:**
   - Include updated `assets`, `assetLoans`, and `savedLocations` (deduplicated list of previously used `storageLocation` strings for 1-tap location chips).

---

## 3. Anti-Slop UX/UI Implementation (PC & Mobile)

Follow all Phase 17 & 18 design standards (zero instructional prose, zero UI emojis—use `lucide-react` icons only, `border-zinc-200/80` hairline borders, `tabular-nums`, and **Arabic numerals `0-9`** on all UI screens; **Thai numerals `๐-๙`** strictly in A4 print outputs):

### 3.1 Mobile Asset Experience (`src/components/inventory/mobile/`)
1. **Upgrade `QuickAssetView.tsx`:**
   - Top `+ เพิ่มครุภัณฑ์` button + search input + 4 segmented filter tabs (`ทั้งหมด`, `พร้อมใช้`, `ถูกยืม`, `ชำรุด/ซ่อม`) + location filter pills.
   - **2-Column Photo-First Asset Grid (`VisualAssetCard.tsx`):**
     - Crisp `aspect-square` photo thumbnail (`ItemPhotoThumb` with `Package` / `Monitor` fallback icon).
     - Status pill (`พร้อมใช้` emerald dot / `ถูกยืม` amber dot / `ชำรุด` rose dot).
     - Bold asset name + muted `assetCode` + **Location badge (`MapPin` icon + `storageLocation` or `ยังไม่ระบุที่เก็บ`)**.
     - Bottom quick action row: **`ยืม / คืน`** + **`ย้ายที่เก็บ`** icon button (tapping the card opens `AssetDetailSheet`).
2. **New Mobile Bottom Sheets (`src/components/inventory/mobile/sheets/`):**
   - **`AssetFormSheet.tsx`:** Vaul-style bottom sheet for Add / Edit asset with large camera photo box (`ถ่ายรูปครุภัณฑ์`), inputs for `รหัสครุภัณฑ์`, `ชื่อครุภัณฑ์`, `ยี่ห้อ/รุ่น`, `ที่เก็บ / จุดติดตั้ง` (with quick-pick location chips), `ราคาได้มา`, `วันที่ได้มา`, and `สถานะ`.
   - **`AssetLocationMoveSheet.tsx`:** Compact 1-hand bottom sheet showing current location (`MapPin`) -> saved location chips (`ห้องธุรการ`, `ห้องประชุม`, ...) or custom input + staff picker (`StaffQuickPicker`) + note -> saves immediately.
   - **`AssetDetailSheet.tsx`:** 3-tab bottom sheet (`ข้อมูล & รูปภาพ`, `ประวัติย้ายที่ & ยืม-คืน`, `แก้ไข / ลบ`) with **`พิมพ์ทะเบียน / ใบยืม (INV-03)`** (`MobileA4PrintSheet`) and Danger Zone **`ลบครุภัณฑ์นี้`** (`DeleteConfirmModal` requiring `"ยืนยันการลบ"`).

### 3.2 PC Desktop Asset Experience (`src/components/inventory/`)
1. **Upgrade `AssetRegistryTab.tsx`:**
   - Top bar: Search (`/` shortcut), 4 segmented tabs (`ทั้งหมด / พร้อมใช้`, `กำลังถูกยืม`, `ชำรุด / ซ่อมบำรุง`, `ประวัติย้ายที่ & ยืม-คืน`), location filter dropdown, `+ เพิ่มครุภัณฑ์`, and `พิมพ์ทะเบียนคุมครุภัณฑ์ (INV-03)`.
   - **Linear-Style Hairline Table:**
     1. `ครุภัณฑ์ & รูปภาพ` (`36×36px` rounded photo + name + brand/model)
     2. `รหัสครุภัณฑ์` (`tabular-nums`)
     3. `ที่เก็บ / จุดติดตั้ง` (`MapPin` badge + inline quick `ย้ายที่` button on hover)
     4. `สถานะ / ผู้ถือครอง` (`พร้อมใช้งาน` / `ถูกยืมโดย ...`)
     5. `อัปเดตล่าสุด` (`29 พ.ย. 2569 · 10:15` in Arabic numerals)
     6. `จัดการ` (`ยืม / คืน` quick action)
2. **New PC Slide-Over Inspector (`AssetDetailDrawer.tsx`):**
   - Right-hand drawer (`460px`) matching `MaterialDetailDrawer.tsx` with large zoomable photo, full metadata, **Location Movement Timeline (`ประวัติการย้ายที่เก็บ`)**, **Loan History**, quick `ย้ายที่เก็บ` form, edit form, `พิมพ์ INV-03`, and two-step safe delete (`DeleteConfirmModal`).

---

## 4. Verification Gate (Phase 20)

Codex / Antigravity MUST write and pass:
1. **`src/lib/inventory/__tests__/asset-location-and-crud.test.ts`:**
   - Tests creating/updating an asset with photo metadata and `storageLocation`.
   - Tests `moveAssetLocation()` updating `storageLocation` and appending chronological `locationHistory` entries (`fromLocation -> toLocation`).
   - Tests two-step asset deletion (`BLOCKED_BY_ACTIVE_LOAN` when loaned out, `ARCHIVE_ONLY` when loan history exists, `HARD_DELETE_ALLOWED` when unused and typed confirmation matches `"ยืนยันการลบ"`).
   - Verifies backward compatibility when parsing legacy `AssetItem` records lacking `locationHistory` or `storageLocation`.
2. **`e2e/asset-management-ux.spec.ts` (Playwright Mobile `390x844` & Desktop):**
   - Opens `/m/inventory` -> switches to `ครุภัณฑ์` tab -> adds a new asset with photo and `storageLocation = "ห้องธุรการ"` -> opens asset detail -> executes **`ย้ายที่เก็บ`** to `"ห้องประชุม"` -> verifies location badge updates and `locationHistory` shows `"ห้องธุรการ → ห้องประชุม"` -> tests two-step delete modal disabled until `"ยืนยันการลบ"` is typed.

Run all checks cleanly:
```bash
npm run typecheck
npm test
npm run test:e2e
npm run build
```