# Phase 21: Desktop PC Workspace Max-Canvas Redesign & Anti-Slop Design System

> **Target Repository:** `sarabun-workspace` (Next.js 16.4 App Router, React 19, TypeScript 5.9, Tailwind CSS, Lucide React, Vitest 5, Playwright 1.63)
> **Prerequisite:** Phases 1–20 (`workspace.tsx`, `workspace-navigation.tsx`, `document-form.tsx`, `document-dashboard.tsx`, `CaseFolderWorkspace.tsx`, `Procurement`, `Inventory`) are implemented.
> **Objective:** Overhaul the **Desktop PC Workspace UX/UI** to eliminate AI slop, maximize usable screen area (`>= 85%` canvas for form editing and live A4 preview), introduce a global `Ctrl+K / Cmd+K` Command Palette, establish a disciplined Coastal Navy & Slate color/typography system, and enforce **Arabic numerals (`0-9`)** across all interactive UI chrome while keeping **Thai numerals (`๐-๙`)** strictly inside the A4 paper canvas.
> **Non-Destructive Guardrail:** Preserve all Core schemas (`document.ts`, `templates.ts`), SQLite tables, `procurement-bridge.ts`, `cases` Core-Native pointers, and `NEXT_PUBLIC_APP_MODE=INVENTORY_ONLY` compatibility.

---

## 1. Anti-Slop Design Tokens & Typography (`src/app/globals.css` & `workspace-theme.ts`)

1. **Color Palette Tokens (No Rainbow Gradients, No Heavy Drop Shadows):**
   - `--bg-canvas: #F8FAFC` (crisp neutral app background)
   - `--bg-surface: #FFFFFF` (editor & table surfaces with `1px solid #E2E8F0` hairline borders)
   - `--bg-a4-desk: #EDF1F5` (neutral drafting desk backdrop framing white `210mm × 297mm` A4 paper)
   - `--accent-primary: #05386B` (Deep Coastal Navy for primary actions & active indicators)
   - `--accent-hover: #03254C`
   - `--semantic-success: #0D9488` / `#10B981` (used strictly for `6px` status dots and stock availability badges)
2. **Typography & Strict Numeral Separation:**
   - **Interactive UI Chrome:** Load/configure `IBM Plex Sans Thai` + `Inter` (`font-variant-numeric: tabular-nums`) with a tight 3-tier scale (`12px` labels/headers, `14px` inputs/table rows, `16px` page title). Render **all UI numbers, dates, counters, and badges in Arabic numerals (`0-9`)**.
   - **A4 Paper Preview & Print Output:** Keep `TH Sarabun IT๙` (`16pt`) and **Thai numerals (`๐-๙`)** strictly isolated inside the A4 paper preview container (`render-document.ts` / `render-inv-html.ts`) and PDF/DOCX exports.
3. **Zero-Slop Microcopy & Iconography Rules:**
   - Remove all multi-sentence instructional prose, helper callout boxes, and onboarding banners across `workspace.tsx`, `document-form.tsx`, `document-dashboard.tsx`, `CaseFolderWorkspace.tsx`, `procurement`, and `inventory`.
   - Remove all Unicode emojis from UI chrome; use `lucide-react` (`size={16}`–`18`, `strokeWidth={1.75}`) exclusively.
   - Flatten nested card-in-card wrappers into clean `1px` hairline dividers (`divide-y divide-slate-200/80`).

---

## 2. Max-Canvas Shell & Navigation (`workspace.tsx` & `workspace-navigation.tsx`)

1. **Collapsible Slim Icon Rail (`52px` Default / `200px` Expanded):**
   - Replace wide multi-group sidebars with a sleek `52px` vertical icon rail on the left (expandable to `200px` via toggle button or `[` shortcut, persisted in `localStorage`).
   - Group into clean, uncrowded primary icons with crisp tooltips:
     - `ค้นหาด่วน (⌘K)`
     - `สร้างหนังสือใหม่` (`templates`)
     - `เอกสาร & แฟ้มงาน` (`dashboard` & `cases`)
     - `จัดซื้อจัดจ้าง` (`procurement`)
     - `คลังพัสดุ` (`inventory`)
     - Bottom-pinned: `คลังกฎหมาย` (`laws`) & `ตั้งค่าระบบ` (`settings`)
2. **Single-Line Top Utility Bar (`44px` Height):**
   - Consolidate page title/breadcrumb, save state indicator (`บันทึกแล้ว` / `ยังไม่บันทึก`), and primary document export actions (`บันทึก`, `PDF`, `Word`) into one compact `44px` horizontal bar—eliminating stacked multi-row headers.
3. **Global Command Palette (`src/components/command/WorkspaceCommandPalette.tsx`):**
   - Triggered via `Ctrl+K` / `Cmd+K` or clicking the rail search icon (implement cleanly with `cmdk` if installed or lightweight accessible keyboard-navigable dialog matching `cmdk` UX).
   - Instant fuzzy search across:
     - All **13 official Core document templates** (`สร้างบันทึกข้อความ`, `สร้างคำสั่ง`, `สร้างหนังสือภายนอก`, ...)
     - Recent Core `SavedDraft`s (`documents`)
     - Active `CaseFolder`s (`แฟ้มงาน`)
     - Quick workspace actions (`เบิกพัสดุ`, `รับพัสดุเข้าคลัง`, `สร้างคดีจัดซื้อจัดจ้างใหม่`).

---

## 3. Resizable Split-Pane Document Studio (`src/components/document-form.tsx`)

Upgrade `DocumentForm` so writing and formatting official Thai government documents feels like **Linear + Craft Docs**:

1. **Draggable Split-Pane Workspace (`Editor` + `Live A4 Preview`):**
   - Implement a draggable vertical splitter (`35%` to `65%` range, default `50% / 50%`, persisted in `localStorage`) with 1-click pane toggles (`เน้นพิมพ์ฟอร์ม`, `แบ่งครึ่งจอ`, `ดู A4 เต็มจอ`, shortcut `Ctrl+\`).
2. **Collapsible Section Accordions in Form Pane:**
   - Organize form fields into clean, compact collapsible sections with `1px` borders:
     1. `หัวหนังสือ & เลขที่` (ส่วนราชการ, ที่, วันที่, เรื่อง, เรียน — collapsed automatically once filled when focusing on body)
     2. `เนื้อหา & ตาราง` (expands to fill available vertical viewport height with comfortable `1.65` line-height)
     3. `ผู้เสนอ / กล่องความเห็น / ผู้ลงนาม`
     4. `ภาคผนวกภาพ / ไฟล์แนบ / วางลายเซ็นอิสระ`
3. **Floating A4 Desk Controls (Right Pane):**
   - Render the A4 sheet centered on `--bg-a4-desk` (`#EDF1F5`) with a slim floating bottom-center zoom pill (`พอดีความกว้าง`, `85%`, `100%`, page indicator `หน้า 1 / N`).

---

## 4. Clean Toast Feedback & Unified Dashboard Polish

1. **Non-Blocking Toast Notifications:** Replace intrusive alert banners on save/export/sync with sleek bottom-right toast notifications (`3s` auto-dismiss).
2. **Hairline Dashboard (`document-dashboard.tsx` & `CaseFolderListPage.tsx`):**
   - Convert bulky multi-line cards into crisp `48px` hairline table rows with Arabic numerals (`0-9`), template badge, folder badge, last-updated timestamp, and hover quick-actions (`แก้ไข`, `PDF`, `Word`).

---

## 5. Verification Gate (Phase 21)

1. Verify `DocumentForm` split-pane resizing, pane collapse (`Ctrl+\`), and `Ctrl+K` / `Cmd+K` Command Palette navigation work smoothly on desktop viewports (`1280×800` and `1920×1080`).
2. Confirm interactive UI renders Arabic numerals (`0-9`) while the live A4 preview and exported PDF/DOCX render Thai numerals (`๐-๙`).
3. Run all release checks cleanly:

```bash
npm run typecheck
npm test
npm run test:e2e
npm run build
```