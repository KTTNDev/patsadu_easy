# Phase 11: Standalone Inventory Deployment Mode (Vercel-Ready) & PIN Authentication

> **Target Repository:** `sarabun-workspace` (Next.js 16.4 App Router, TypeScript 5.9, `jose` 6.2)
> **Prerequisite:** Phases 5, 6, 9, and 10 (`src/lib/inventory/` and `/m/inventory`) are implemented.
> **Objective:** Configure `sarabun-workspace` so it can be deployed to **Vercel** as a **standalone, lightweight Inventory & Requisition tool** (`APP_MODE=INVENTORY_ONLY`) backed by Google Sheets + Google Drive, protected by a PIN login screen, and completely decoupled from heavy local-only Playwright PDF binaries during cloud builds.

---

## 1. Environment Configuration (`.env.example`)

Create/update `.env.example` documenting the exact variables needed for Vercel deployment:

```env
# Deployment Mode: "FULL" (local PC desktop with all modules) | "INVENTORY_ONLY" (cloud mobile/web inventory tool)
NEXT_PUBLIC_APP_MODE=INVENTORY_ONLY

# Simple Access PIN for Vercel public URL protection
INVENTORY_ACCESS_PIN=123456
INVENTORY_AUTH_SECRET=replace-with-random-32-char-secret

# Google Cloud Service Account (Sheets + Drive)
GOOGLE_SERVICE_ACCOUNT_EMAIL=your-service-account@project.iam.gserviceaccount.com
GOOGLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
INVENTORY_SPREADSHEET_ID=your-google-sheet-id
INVENTORY_DRIVE_FOLDER_ID=your-google-drive-folder-id
```

---

## 2. Standalone Inventory Routing & Build Safety

1. **Root & Non-Inventory Route Guard (`src/proxy.ts` or `src/middleware.ts` per Next.js 16 convention):**
   - Inspect existing middleware/proxy setup in `sarabun-workspace` first.
   - When `process.env.NEXT_PUBLIC_APP_MODE === "INVENTORY_ONLY"`:
     - Visiting `/` automatically redirects (`307`) to `/m/inventory`.
     - Visiting `/procurement/*` or `/cases/*` redirects cleanly to `/m/inventory` (and hides those links from navigation).
     - Hide "เปิดโหมด PC พิมพ์ฟอร์ม" link in `MobileInventoryShell` when `NEXT_PUBLIC_APP_MODE === "INVENTORY_ONLY"`, replacing it with a subtle badge `"โหมดคลังพัสดุออนไลน์ (ซิงก์ Google Sheets)"`.
2. **Prevent Playwright Bundle Bloat on Vercel (`next.config.ts` & Dynamic Imports):**
   - Ensure `playwright` is NEVER statically imported at the top level of shared modules.
   - In any PDF export route (`/api/procurement/export/pdf` or `/api/inventory/export/pdf`), use dynamic `await import(...)` and return a clear `501` JSON message (`"การพิมพ์ PDF รองรับเฉพาะโหมด PC Local กรุณาสั่งพิมพ์จากเครื่องคอมพิวเตอร์สำนักงาน"`) if `NEXT_PUBLIC_APP_MODE === "INVENTORY_ONLY"` or Chromium binary is unavailable.
   - Note: Lightweight `.docx` export (`/api/inventory/export/docx`) uses pure JS (`docx` + `jszip`) and CAN remain active on Vercel if the user wants to download an editable Word requisition form directly!

---

## 3. Lightweight PIN Authentication (`src/lib/auth/pin-auth.ts`)

Protect the public Vercel URL without needing complex OAuth sign-in for every staff member:

1. **Auth Helper (`src/lib/auth/pin-auth.ts` using `jose`):**
   - If `INVENTORY_ACCESS_PIN` is unset or empty (e.g., local offline dev), bypass login automatically so existing E2E tests work seamlessly.
   - When `INVENTORY_ACCESS_PIN` is set:
     - `POST /api/inventory/auth/login` verifies `{ pin }` (constant-time comparison), signs a `HS256` JWT via `jose` (`exp: "30d"`), and sets an `HttpOnly; SameSite=Lax; Secure` cookie (`sarabun_inv_token`).
     - `POST /api/inventory/auth/logout` clears the cookie.
     - Middleware/Proxy checks `sarabun_inv_token` on `/m/inventory/*` and `/api/inventory/*` (excluding `/api/inventory/auth/*`):
       - Unauthenticated page visits redirect to `/m/inventory/login`.
       - Unauthenticated API calls return `401 Unauthorized`.
2. **Mobile-Friendly PIN Keypad Screen (`src/app/m/inventory/login/page.tsx`):**
   - Clean, high-contrast numeric keypad UI (`0–9` + Backspace) styled for one-handed phone entry, showing `"คลังพัสดุกองสวัสดิการสังคม — กรุณากรอกรหัส PIN เข้าใช้งาน"`.

---

## 4. Verification Gate (Phase 11)

1. Unit test verifying `pin-auth.ts` signs/verifies `jose` tokens and rejects invalid PINs.
2. Build verification confirming `NEXT_PUBLIC_APP_MODE=INVENTORY_ONLY npm run build` completes cleanly with zero Playwright/Chromium bundling errors.
3. Run:
```bash
npm run typecheck
npm test
npm run build
```