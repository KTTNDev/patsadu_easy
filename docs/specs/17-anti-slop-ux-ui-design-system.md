# Phase 17: Anti-Slop UX/UI Design System Refactor (Linear / Shopify POS / Vaul / shadcn-Inspired)

> **Target Repository:** `sarabun-workspace` (Next.js 16.4, React 19, TypeScript 5.9, Tailwind CSS, Lucide React, Vitest 5, Playwright 1.63)
> **Prerequisite:** Phases 9–16 (`MobileInventoryShell`, `VisualItemCard`, `RequisitionFormSheet`, `MaterialFifoTab`, `MaterialDetailDrawer`, `AnnualAuditTab`) are implemented and functional.
> **Objective:** Refactor the **Visual Presentation, Microcopy, Typography, and Touch/Desktop Interaction Affordances** across both Mobile (`/m/inventory`) and PC (`InventoryWorkspace`) to eliminate "AI Slop" and achieve commercial-grade usability (inspired by **shadcn/ui, Linear, Shopify POS, Tremor, and Vaul**).
> **Strict Non-Destructive Rule:** Do **NOT** alter FIFO math, API contracts, Google Sheets/Drive sync, `procurement-bridge.ts`, or A4 print templates. This phase is a pure UX/UI, CSS, layout, and microcopy upgrade.

---

## 1. Anti-Slop Design Tokens & Strict Rules (`mobile-inventory.css` & `inventory-fifo.css`)

Enforce these 6 design rules across every component in `src/components/inventory/`:

1. **Zero Instructional Prose (Microcopy Cap ≤ 4 Words):**
   - Delete all multi-word helper sentences, onboarding banners, and explanatory subtitles (e.g., delete *"กรุณากดปุ่ม + เบิก เพื่อเพิ่มรายการ..."*, *"เลือกรายการที่ต้องการ..."*).
   - Use crisp 1–4 word action labels (`+ เบิก`, `รับพัสดุเข้า`, `รอเซ็นรับ ๒`, `เบิกเลย`, `พิมพ์ใบเบิก`).
2. **Ban Emojis in UI Chrome:**
   - Remove all Unicode emojis (`🟢`, `🟡`, `🔴`, `🛒`, `📝`, `📦`, `🗑️`, `✅`) from buttons, badges, tabs, and headers.
   - Replace exclusively with `lucide-react` icons (`size={16}` or `18`, `strokeWidth={1.75}`) and crisp `6px` geometric status dots (`bg-emerald-500`, `bg-amber-500`, `bg-zinc-400`).
3. **Disciplined Monochrome Canvas + Single Semantic Accent:**
   - Eliminate rainbow gradients, purple/indigo SaaS glows, and thick colored card borders.
   - Canvas: `bg-zinc-50` (`#FAFAFA`), Surface: `bg-white` (`#FFFFFF`), Hairline Borders: `border border-zinc-200/80` (`1px`), Primary Brand Accent: Deep Slate/Emerald (`emerald-700` for primary actions, `zinc-900` for active pills/tabs).
4. **Strict `tabular-nums` for All Quantities & Currency:**
   - Apply `tabular-nums` (`font-variant-numeric: tabular-nums`) to every stock counter, stepper badge, Baht price, and table numeric cell so numbers never jitter when incremented/decremented.
5. **No Card-in-Card Nesting:**
   - Flatten nested bordered boxes into clean hairline dividers (`divide-y divide-zinc-100`) and generous whitespace (`p-4`, `gap-3`).
6. **Zero-Fluff Empty States:**
   - Empty views render ONLY: muted `24px` Lucide icon + 3-word label (e.g., `ไม่มีรายการรอเซ็นรับ`) + 1 optional action button.

---

## 2. Mobile Field UX/UI Overhaul (`src/components/inventory/mobile/`)

### 2.1 Edge-to-Edge Thumb-First Header (`MobileInventoryShell.tsx`)
- Collapse multi-row banners into a single sticky `56px` glass header (`bg-white/90 backdrop-blur-md border-b border-zinc-200/80`):
  - Left: Compact title `คลังพัสดุ` + `6px` live sync status dot (green = synced, amber pulsing = syncing, gray = offline).
  - Right: Compact icon buttons for `รายชื่อ จนท.` (`Users` icon) and `รีเฟรช` (`RefreshCw` icon).
- Immediately below: `40px` pill search bar + horizontal snap-scroll category chips (`ทั้งหมด`, `๐๑ สำนักงาน`, `๑๒ คอมฯ`, ...).

### 2.2 Shopify-POS-Style Visual Item Cards (`VisualItemCard.tsx`)
- Clean `2-column` grid (`gap-2.5 px-3`):
  - **Edge-to-Edge `4:3` or `1:1` Photo Top:** Crisp rounded-t-xl image with zero inner padding. Top-left subtle glass badge showing available stock (`๑๒ แผง` in emerald glass pill; `ใกล้หมด ๒` in amber pill; `หมด` in muted pill).
  - **Tap-Card-to-Add Affordance:** Tapping anywhere on an available card adds `1` unit immediately and highlights the card with a crisp `ring-2 ring-emerald-600` active border.
  - **Compact 2-Line Metadata:** 1-line bold item name (`text-[14px] font-semibold text-zinc-900 truncate`) + 1-line spec (`text-[12px] text-zinc-500 truncate`).
  - **Integrated Bottom Stepper (`38px` height):**
    - Unselected: Subtle full-width `+ เบิก` button (`bg-zinc-100 hover:bg-zinc-200 text-zinc-900 font-medium`).
    - Selected (`qty > 0`): High-contrast `bg-emerald-700 text-white` bar with `[ − ]` | `tappable numeric qty (tabular-nums)` | `[ + ]`.
    - Out of stock (`availableQty === 0`): Card automatically dims (`opacity-55`) with disabled `หมดสต๊อก` label—zero explanatory text needed.

### 2.3 Floating Dynamic-Island Cart Pill & Vaul-Style Bottom Sheets
- **Floating Cart Pill:** Floats `12px` above the bottom navigation bar (`rounded-full bg-zinc-900 text-white shadow-lg px-4 py-3`):
  - Left: `๒ รายการ · ๕ ชิ้น` (`tabular-nums`)
  - Right: `เบิกเลย` + `ArrowRight` icon.
- **Physics-Feel Bottom Sheets (`RequisitionFormSheet.tsx`, `ItemFormSheet.tsx`, `MobileA4PrintSheet.tsx`):**
  - Top centered drag pill (`w-10 h-1 rounded-full bg-zinc-300 mx-auto mt-2.5 mb-1`) + swipe-down gesture or backdrop tap to dismiss.
  - **Staff Avatar Chips (`StaffQuickPicker.tsx`):** Render circular 2-character Thai initial avatars (`ณก`, `สธ`) beside nickname chips (`rounded-full border px-3 py-1.5`) so officers identify colleagues visually in 1 tap.

---

## 3. PC Desktop Workspace Overhaul (`src/components/inventory/`)

### 3.1 Linear-Style Hairline Table & Keyboard Speed (`MaterialFifoTab.tsx`)
- Replace heavy shadowed boxes with a crisp full-bleed `bg-white border border-zinc-200/80 rounded-xl overflow-hidden` table:
  - Press `/` anywhere on the page (when not typing in an input) to focus the search bar automatically.
  - Sticky `40px` `bg-zinc-50/90` header (`text-[12px] font-medium text-zinc-500`).
  - `52px` table rows (`hover:bg-zinc-50/80 transition-colors cursor-pointer`) with `36x36px` rounded-lg photo thumb, right-aligned `tabular-nums` quantities, and subtle inline quick-action buttons on hover.
- **Right Slide-Over Inspector (`MaterialDetailDrawer.tsx`):**
  - Slides smoothly from the right (`w-[460px] max-w-full border-l border-zinc-200 shadow-2xl`) with clean segmented tabs (`สต๊อก FIFO`, `ประวัติ`, `แก้ไข/ลบ`) and zero redundant helper paragraphs.

---

## 4. Verification Gate (Phase 17)

1. Audit all strings in `src/components/inventory/` to confirm zero emoji UI icons remain and no multi-sentence instructional prose clutters cards or headers.
2. Verify all existing unit tests and Playwright E2E tests (`mobile-inventory-portable.spec.ts`, `mobile-ux-staff-crud.spec.ts`, `inventory-ux-and-safe-delete.spec.ts`, `mobile-reports-and-print.spec.ts`) pass cleanly with the upgraded UI selectors/aria-labels.
3. Run full checks:

```bash
npm run typecheck
npm test
npm run test:e2e
npm run build
```