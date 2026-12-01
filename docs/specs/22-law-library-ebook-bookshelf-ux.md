# Phase 22: Law Library eBook Bookshelf UX/UI Redesign (In-Place Replacement)

> **Target Repository:** `sarabun-workspace` (Next.js 16.4 App Router, React 19, TypeScript 5.9, Tailwind CSS, Lucide React, Vitest 5, Playwright 1.63)
> **Critical In-Place Replacement Rule:**
> Do **NOT** create a new database table, new storage backend, or parallel route for laws.
> First inspect the existing `laws` view (`workspace.tsx` where `view === "laws"`), its existing components, API endpoints, SQLite tables, and Google Drive integration—then **upgrade and replace the existing Law Library UI components directly in-place** while preserving 100% of existing law records, full-text search, PDF/Drive viewing, and Core document citation actions.

---

## 1. Pre-Implementation Audit (Mandatory First Step)

Before modifying files, locate the existing Law Library implementation in `sarabun-workspace`:
1. Locate the component rendered for `view === "laws"` in `workspace.tsx` and its supporting files (`src/components/...`, `src/lib/...`, `src/app/api/...`).
2. Identify the existing data fields on each law record (e.g., `id`, `title`, `category`, `docType` / hierarchy, `yearBE`, `docNumber`, `content` / sections, `fileId` / `driveFileId`, `updatedAt`) and existing actions (create/upload law, edit, delete, search, copy citation, insert citation into Core `DocumentForm`).
3. Keep all backend APIs, storage adapters (SQLite + Google Drive), and Core document integration intact—replace ONLY the presentation/UX layer in-place.

---

## 2. Anti-Slop eBook Bookshelf Design System (`IBM Plex Sans Thai` + `Lucide`)

Follow all Phase 17, 18, and 21 design standards:
- **Zero Instructional Prose:** Remove multi-sentence helper descriptions or onboarding banners. Use concise 1–4 word labels (`ค้นหาหนังสือ`, `เพิ่มหนังสือ`, `คัดลอกอ้างอิง`, `เปิดไฟล์ PDF`).
- **Zero Emojis in UI Chrome:** Use `lucide-react` icons (`BookOpen`, `Search`, `ChevronLeft`, `ChevronRight`, `LayoutGrid`, `Rows3`, `FileText`, `Copy`, `Plus`, `SlidersHorizontal`) exclusively (`strokeWidth={1.75}`).
- **Arabic Numerals (`0-9`) on Shelf & UI Chrome:** Display book counts (`48 เล่ม`), shelf totals (`14 เล่ม`), years on cover badges (`2566`), and search match counts in **Arabic numerals (`0-9`)** with `tabular-nums`, while preserving authentic Thai legal text inside the reader body and copied citations.

---

## 3. Typographic eBook Cover Component (`LawBookCoverCard.tsx`)

Render each law item as a compact, high-craft typographic eBook cover (`aspect-[3/4]`, width `136px–152px` on desktop so **12–18 books** fit cleanly in a single viewport):

1. **Realistic Subtle Spine & Paper Edge:**
   - Left `6px` vertical spine gradient overlay (`bg-gradient-to-r from-black/20 via-black/5 to-transparent`) + `1px` crisp border + subtle bottom page-edge highlight (`shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all duration-150`).
2. **Semantic Cover Palette by Legal Hierarchy (Derived from existing category/title keywords):**
   - **พ.ร.บ. / พระราชกำหนด (Acts):** Deep Coastal Navy (`bg-[#05386B] text-white`)
   - **กฎกระทรวง / ระเบียบ (Regulations):** Deep Emerald Slate (`bg-[#134E4A] text-white`)
   - **ประกาศ / ข้อบัญญัติ / คำสั่ง (Announcements/Orders):** Crisp Warm Paper (`bg-white text-slate-900 border-slate-300` with `#05386B` top accent bar)
   - **หนังสือสั่งการ / ว. ซักซ้อม (Circulars/Guidelines):** Refined Slate (`bg-slate-800 text-white`)
3. **Cover Typography Layout (Zero External Cover Image Needed):**
   - **Top Row:** Compact pill badge showing legal type + year in Arabic numerals (e.g., `ระเบียบ มท. · 2566`) + subtle `FileText` icon if a PDF/Drive file is attached.
   - **Center Title Area:** Full law/regulation title rendered in `IBM Plex Sans Thai` (`text-[13px] font-semibold leading-snug line-clamp-4`) directly on the cover so every book is immediately identifiable without hovering.
   - **Bottom Footer Strip:** Muted category/tag label (`text-[11px] opacity-80 truncate`, e.g., `จัดซื้อจัดจ้าง`, `พัสดุ`, `สวัสดิการสังคม`).

---

## 4. Interactive Bookshelf Layout & Reader Drawer

### 4.1 Sticky Top Search & Category Bar
- Compact single-row header (`48px`) matching Phase 21 Max-Canvas layout:
  - Title `คลังกฎหมาย` + total book badge (`48 เล่ม`).
  - Instant search input (`/` keyboard shortcut to focus) filtering live across title, category, document number, and full legal text/sections.
  - View mode toggle: **`ชั้นวางแยกหมวด` (Horizontal Bookshelves)** vs **`แผงรวมทั้งหมด` (Dense Grid)**.
  - Primary `+ เพิ่มกฎหมาย / อัปโหลด PDF` button (wired to the existing upload/create modal).
- Horizontal category filter pills (`ทั้งหมด`, plus all existing categories in the database).

### 4.2 Smooth Horizontal Bookshelves (`BookshelfRow.tsx`)
- In **Bookshelf Mode**, group books by category/shelf:
  - Shelf header: Category name + count (`14 เล่ม`) + left/right scroll buttons (`ChevronLeft`, `ChevronRight`) that smoothly scroll the shelf horizontally (`scroll-smooth snap-x`).
  - Horizontal book row (`flex gap-3.5 overflow-x-auto pb-3 pt-1 px-1 scrollbar-thin`) resting above a clean architectural **shelf ledge** (`h-2 rounded-full bg-gradient-to-b from-slate-200/90 to-slate-100 border-t border-slate-300/70`).
- When a search query is active, automatically highlight matching terms and surface matching shelves/books immediately.

### 4.3 Slide-Over eBook Reader & Citation Inspector (`LawReaderDrawer.tsx`)
- Clicking any book cover opens a sleek right slide-over drawer (`w-[520px] max-w-full border-l border-slate-200 bg-white shadow-2xl`) without losing the user's scroll position on the bookshelf:
  - Displays the mini eBook cover, full title, document number, category, and attached PDF/Google Drive preview button.
  - Renders searchable full text / sections with highlighted search hits.
  - Preserves all existing action buttons: **`คัดลอกคำอ้างอิง`**, **`แทรกเข้าเอกสารร่างใน Core`**, **`เปิดไฟล์ PDF`**, **`แก้ไข`**, and **`ลบ`**.

---

## 5. Verification Gate (Phase 22)

1. Confirm the existing `laws` view renders the new eBook bookshelf UI directly in-place with zero duplicate database tables or parallel law routes.
2. Verify high visual density (`>= 12` book covers visible on `1440×900` desktop viewport), horizontal shelf scrolling (`<` / `>` buttons), instant keyword search (`/` shortcut), category filtering, and clicking a cover to open the slide-over reader & citation drawer.
3. Run all release checks cleanly:

```bash
npm run typecheck
npm test
npm run test:e2e
npm run build
```