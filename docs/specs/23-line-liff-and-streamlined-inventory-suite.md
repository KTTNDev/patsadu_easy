# Phase 23: Codebase-Aligned LINE LIFF Inventory Suite & Messaging API Integration

> **Target Repository:** `sarabun-workspace` (Next.js 16.4 App Router, React 19, TypeScript 5.9, Zod v4, `jose@6.2.12`, `lucide-react@1.43.0`, Vitest 5, Playwright 1.63)
> **Prerequisite:** Existing 9-tab Google Sheets + SQLite dual-mode inventory system (`src/lib/inventory/`, `src/lib/auth/inventory-auth.ts`, `src/proxy.ts`, `src/components/inventory/mobile/`).
> **Objective:** Enable end-to-end mobile inventory operations (**เบิกพัสดุ**, **ตรวจพัสดุ**, **ดูรายงาน A4**, **ครุภัณฑ์**) directly inside **LINE LIFF** and **LINE Official Account Chat (`/api/line/webhook`)**, reusing existing `INVENTORY_TOKEN_COOKIE` sessions, Google Sheets/Drive storage, and A4 official document renderers (`INV-01`, `แบบ อปท. - วส.`, `บัญชีวัสดุ`, `INV-04`).

---

## 1. Non-Destructive Architectural Rules (From Codebase Audit)

1. **Zero Changes to Existing 9 Google Sheets Tabs (`INVENTORY_SHEET_TABS`):**
   - Do **NOT** insert or reorder columns in the existing 9 tabs (`Materials`, `StockLots`, `Requisitions`, `LedgerEntries`, `Assets`, `AssetLoans`, `StaffDirectory`, `AuthorizedUsers`, `AuditLog`) because row parsers rely on positional indices `r[0]..r[N]`.
   - Instead, append a dedicated **10th tab named `LineBindings`** (9 columns) in `sheets-client.ts` & `sheets-repository.ts`, with a matching `lineBindings` array in `InventoryDomainState` (`schema.ts` with `.default([])`) for SQLite local fallback.
2. **Proxy Guard Whitelisting (`src/proxy.ts`):**
   - Keep `INVENTORY_TOKEN_COOKIE` enforcement intact for `/m/inventory/*` and `/api/inventory/*`, while explicitly whitelisting:
     - `/api/line/webhook` (authenticated via `x-line-signature` HMAC-SHA256 instead of browser cookies)
     - `/api/inventory/auth/line` (public token-exchange endpoint that verifies LIFF `idToken` and issues `INVENTORY_TOKEN_COOKIE`)
     - `/m/inventory/liff` and `/m/inventory/login` (public LIFF bootstrap/login routes so `@line/liff` can load before a session cookie exists).
3. **Backward-Compatible `InventorySessionUser` (`src/lib/auth/inventory-auth.ts`):**
   - Extend `authMethod` to `'google' | 'pin' | 'line'` and add optional `lineUserId?: string`.
   - In `verifyInventorySessionToken`, add an explicit `if (payload.authMethod === 'line')` branch **without altering** existing `'google'` or `'pin'` verification logic.
4. **Fail-Open / Non-Blocking Notifications (Desktop Electron Safe):**
   - Every LINE Push / Flex Message helper MUST execute as non-blocking fire-and-forget wrapped in `try/catch` and immediately no-op when `LINE_CHANNEL_ACCESS_TOKEN` is unset, ensuring Desktop Electron offline mode and core API latency are never degraded.
5. **Dependencies & Environment Variables:**
   - Install `@line/liff` for the client LIFF provider. On the server, use built-in `fetch` + `node:crypto` (`createHmac('sha256', LINE_CHANNEL_SECRET)`) with zero extra SDK bloat.
   - Use the exact environment variable names already defined in `.env.example`:
     `NEXT_PUBLIC_LIFF_ID`, `LINE_CHANNEL_ID`, `LINE_CHANNEL_SECRET`, `LINE_CHANNEL_ACCESS_TOKEN`.
6. **UI Numerals & Anti-Slop Standards:**
   - Interactive UI screens use **Arabic numerals (`0-9`)** with `tabular-nums`, zero instructional prose, zero Unicode emojis in UI chrome (`lucide-react` icons only), `border-zinc-200/80` hairline borders, and `pb-[env(safe-area-inset-bottom)]`.
   - Printed/exported A4 documents (`INV-01`, `แบบ อปท. - วส.`, `บัญชีวัสดุ`, `INV-04`) use **Thai numerals (`๐-๙`)**.

---

## 2. Database Schema: 10th Tab `LineBindings` (`schema.ts`, `sheets-client.ts`, `sheets-repository.ts`)

Add `LineBindingSchema` to `src/lib/inventory/schema.ts` and `lineBindings: z.array(LineBindingSchema).default([])` to `InventoryDomainStateSchema`:

```ts
export const LineBindingSchema = z.object({
  lineUserId: z.string().min(1),       // r[0] Primary LINE User ID (U...)
  email: z.string().default(""),        // r[1] Linked AuthorizedUsers.email (for role & audit log)
  staffId: z.string().default(""),      // r[2] Linked StaffDirectory.id (for auto-selecting requester)
  displayName: z.string().default(""),  // r[3] LINE profile display name
  pictureUrl: z.string().default(""),   // r[4] LINE profile picture URL
  notifyRequisition: z.boolean().default(true), // r[5] Receive new requisition & commit alerts
  notifyLowStock: z.boolean().default(true),    // r[6] Receive low-stock alerts
  linkedAt: z.string(),                 // r[7] ISO timestamp
  isActive: z.boolean().default(true),  // r[8] Active toggle
});
```

- Register `'LineBindings'` as the 10th tab in `INVENTORY_SHEET_TABS` (`sheets-client.ts`) and ensure `sheets-repository.ts` auto-creates the header row if the tab does not yet exist in an existing spreadsheet.

---

## 3. LINE LIFF Auto-Login & Account Linking (`src/app/api/inventory/auth/line/route.ts`)

1. **`POST /api/inventory/auth/line`:**
   - **Action `"EXCHANGE_TOKEN"`:** Accepts `{ idToken: string }`.
     - Verifies `idToken` via `POST https://api.line.me/oauth2/v2.1/verify` with `id_token` and `client_id = process.env.LINE_CHANNEL_ID`.
     - Extracts `sub` (`lineUserId`), `name` (`displayName`), and `picture` (`pictureUrl`).
     - Looks up an active record in `LineBindings` matching `lineUserId`:
       - **If bound:** Resolves user details from `AuthorizedUsers` (by `email`) and/or `StaffDirectory` (by `staffId`), mints the standard 14-day `INVENTORY_TOKEN_COOKIE` (`authMethod: 'line'`, `role: 'ADMIN' | 'STAFF'`, `lineUserId`), and returns `{ status: "AUTHENTICATED", user }`.
       - **If unbound:** Returns `{ status: "NEEDS_BINDING", profile: { lineUserId, displayName, pictureUrl }, staffOptions, authorizedOptions }`.
   - **Action `"BIND_ACCOUNT"`:** Accepts `{ idToken: string, staffId: string, email?: string, pin?: string, notifyRequisition?: boolean, notifyLowStock?: boolean }`.
     - Re-verifies `idToken` server-side so `lineUserId` cannot be spoofed.
     - If binding to an `ADMIN` account (`AuthorizedUsers` with `role === 'ADMIN'`) or when `email` is outside `AuthorizedUsers`, validates the workspace PIN (`security-service.ts`) before granting `ADMIN` role; otherwise binds as `STAFF` (`ผู้เบิกทั่วไป`).
     - Saves the `LineBinding` row to Google Sheets (`LineBindings` tab) / SQLite fallback, writes an `AuditLog` entry (`LINK_LINE_ACCOUNT`), and sets `INVENTORY_TOKEN_COOKIE`.
2. **LIFF Bootstrap Page & Provider (`src/app/m/inventory/liff/page.tsx` & `LiffSessionProvider.tsx`):**
   - Initializes `@line/liff` using `NEXT_PUBLIC_LIFF_ID`.
   - Supports deep links (`?tab=withdraw|inspect|reports|assets&itemId=...&docId=...`) so Rich Menu buttons and Flex Message cards open directly to the target screen.
   - Displays a clean 1-step **`ผูกบัญชีเจ้าหน้าที่`** bottom sheet on first-ever visit (`เลือกชื่อของคุณ` + optional `รหัส PIN เจ้าหน้าที่พัสดุ` for Admin access).

---

## 4. Streamlined 4-Tab LINE LIFF Workspace (`MobileInventoryShell.tsx`)

Organize `/m/inventory` bottom navigation into **4 LINE-ready tabs** (`เบิกพัสดุ`, `ตรวจพัสดุ`, `ดูรายงาน`, `ครุภัณฑ์`) with `pb-[env(safe-area-inset-bottom)]`:

1. **Tab 1 — `เบิกพัสดุ` (`QuickWithdrawView.tsx`):**
   - Photo-first 2-column grid (`0-9` Arabic numerals, tap card to add `+1`, floating cart pill).
   - Pre-selects the logged-in LINE user's linked `StaffDirectory` profile as requester (with 1-tap avatar chips to switch if withdrawing for a colleague).
2. **Tab 2 — `ตรวจพัสดุ` (`StockInspectAndManageView.tsx`):**
   - 3 clean sub-pills:
     1. **`ตรวจนับสต๊อก` (Shelf Cycle Count):** Lists items with `ยอดในระบบ` (`tabular-nums`) alongside a fast `ยอดนับได้จริง` stepper (`− [ actual ] +`), auto-highlighting variance (`ตรงกัน` emerald / `ขาด -X` rose / `เกิน +X` amber) and logging inspection timestamp & inspector in `AuditLog`.
     2. **`รับเข้า / เพิ่มพัสดุ`:** Default `sourceType: "PURCHASE"` (`ซื้อ`), camera photo upload (`sharp` -> Google Drive), and two-step safe delete (`พิมพ์ "ยืนยันการลบ"`).
     3. **`ใบเบิกค้างเซ็น`:** View pending requisitions, commit FIFO deduction, or open A4 `INV-01`.
3. **Tab 3 — `ดูรายงาน` (`MobileReportsCutOffView.tsx`):**
   - Fiscal Year & Quarter selector (`ปีงบประมาณ 2569 · ไตรมาส 1` in Arabic digits on UI) + live valuation totals.
   - 1-tap A4 report triggers (rendered in **Thai numerals `๐-๙`** via `build-forms.ts` & `render-inv-html.ts`):
     - **`รายงานวัสดุคงเหลือ (แบบ อปท. - วส.)`** (A4 Portrait)
     - **`บัญชีวัสดุ (A4 แนวนอน)`** (A4 Landscape)
     - **`รายงานสรุปตัดพัสดุ + ใบปะหน้า`**
4. **Tab 4 — `ครุภัณฑ์` (`QuickAssetView.tsx`):**
   - Photo-first asset cards with `storageLocation` badge, 1-tap **`ย้ายที่เก็บ`** (`locationHistoryJson`), and loan/return actions.

---

## 5. LINE In-App WebView Export & Print Support (`MobileA4PrintSheet.tsx`)

Because LINE's in-app WebView restricts blob file downloads and native print dialogs, add 3 clear actions in `MobileA4PrintSheet.tsx`:
1. **`ส่งเข้าแชท LINE` (`POST /api/line/send-document`):** Sends a Flex Message directly to the logged-in user's `lineUserId` containing the document title, fiscal period/summary, and signed/tokenized links to view/print the A4 document or download `.docx` in their system browser.
2. **`เปิดในเบราว์เซอร์เพื่อพิมพ์ A4`:** Calls `liff.openWindow({ url, external: true })` when `liff.isInClient()` is true so Safari/Chrome opens the A4 sheet for native AirPrint / Android Print Service.
3. **`ดาวน์โหลด Word (.docx)`:** Direct download in standard browsers.

---

## 6. LINE Messaging API Webhook & Fire-and-Forget Alerts

1. **`src/lib/inventory/line-client.ts`:**
   - Server-only helper using `fetch` + `node:crypto` (`createHmac('sha256', LINE_CHANNEL_SECRET)`).
   - Flex Message builders (clean Monochrome/Coastal Navy `#05386B` styling, zero emojis, Arabic numerals `0-9` in chat cards) for:
     - **Material Search Carousel:** Photo thumbnail, item name, `พร้อมเบิก X หน่วย`, `ที่เก็บ`, and LIFF URI buttons (`เบิกชิ้นนี้`, `ตรวจนับ`).
     - **Period Summary Card:** Fiscal quarter totals (`ยอดยกมา`, `ซื้อ`, `เบิกจ่าย`, `คงเหลือ`) + LIFF URI button (`เปิดดูรายงาน A4`).
     - **Requisition & Low-Stock Alert Cards:** Includes Postback button `action=COMMIT_REQ&id=<reqId>` for 1-tap approval in chat.
2. **`POST /api/line/webhook` (`src/app/api/line/webhook/route.ts`):**
   - Verifies `x-line-signature` with `LINE_CHANNEL_SECRET` (returns `401` on invalid signature; returns `200` on LINE Console verification empty events).
   - Handles Thai text commands:
     - `เช็ก <คำค้น>` or `ค้นหา <คำค้น>` -> queries `Materials` and replies with Flex Carousel.
     - `รายงาน` or `สรุปยอด` -> computes current fiscal quarter summary and replies with Flex Summary Card.
     - `ค้างเซ็น` or `ใบเบิก` -> lists `PENDING_SIGNATURE` requisitions with `ยืนยันตัดสต๊อก` Postback buttons.
   - Handles `postback` (`COMMIT_REQ`): verifies `event.source.userId` is bound in `LineBindings` with `role === 'ADMIN'`, commits the requisition atomically via `fifo-engine.ts`, writes `AuditLog`, and replies with confirmation.
3. **Wire Non-Blocking Alerts into Existing API Triggers:**
   - Hook `triggerLineNotification(...)` (wrapped in `try/catch`, fire-and-forget) into:
     - `POST /api/inventory/requisitions` (new requisition created + check `remainingQty <= minStockQty` if `COMMIT_NOW`)
     - `PATCH /api/inventory/requisitions` (`COMMIT_AFTER_SIGNATURE` / `CANCEL` + low-stock check)
     - `PATCH / DELETE /api/inventory/requisitions/[id]`
     - `POST /api/inventory/intake`
     - `POST /api/inventory/domain` & `POST /api/inventory/assets-quick` (asset loan/return/location transfer).

---

## 7. Verification Gate (Phase 23)

Codex / Antigravity MUST install `@line/liff` and write + pass:
1. **`src/lib/inventory/__tests__/line-webhook-and-liff.test.ts`:**
   - Tests `HMAC-SHA256` signature verification on `/api/line/webhook` (`401` on mismatch, `200` on valid).
   - Tests Thai commands (`เช็ก กระดาษ`, `รายงาน`, `ค้างเซ็น`) returning valid Flex Message JSON with Arabic numerals (`0-9`) and LIFF deep links.
   - Tests `postback` (`COMMIT_REQ`) verifying `LineBindings` `ADMIN` permission and executing atomic FIFO deduction.
   - Tests `POST /api/inventory/auth/line` (`EXCHANGE_TOKEN` -> `NEEDS_BINDING` -> `BIND_ACCOUNT` -> `AUTHENTICATED` with `INVENTORY_TOKEN_COOKIE`) and verifies existing `'google'` and `'pin'` JWT verification remain 100% unaffected.
   - Tests Fail-Open behavior when `LINE_CHANNEL_ACCESS_TOKEN` is undefined (zero errors thrown during requisition/intake/asset actions).
2. **`e2e/mobile-line-liff-flow.spec.ts` (Playwright Mobile `390x844`):**
   - Tests `/m/inventory/liff` binding flow -> tests the 4 tabs (`เบิกพัสดุ`, `ตรวจพัสดุ` cycle count, `ดูรายงาน` `แบบ อปท. - วส.` & `บัญชีวัสดุ`, `ครุภัณฑ์`) -> verifies zero horizontal viewport overflow and clean `NEXT_PUBLIC_APP_MODE=INVENTORY_ONLY` build.

Run all release checks cleanly:
```bash
npm run typecheck
npm test
npm run test:e2e
npm run build
```