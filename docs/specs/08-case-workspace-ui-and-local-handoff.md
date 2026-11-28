# Phase 8 (Core-Native Refactor): Save-to-Folder in Core DocumentForm, Folder Roadmap UI & Local Word Handoff

> **Target Repository:** `sarabun-workspace` (Next.js 16.4 App Router, React 19, TypeScript 5.9, Zod v4, Playwright 1.63, `pdf-lib`, `docx`, `jszip`)
> **Prerequisite:** Phase 7 (`src/lib/cases/` Core-pointer model, `migrate-to-core.ts`, `resolver.ts`, `roadmap.ts`) is completed and passing tests.
> **Objective:** Embed Case Folder grouping directly into Core's native document creation/saving flow (`DocumentForm` & `DocumentDashboard`), upgrade the `cases` menu into a focused **Roadmap & Binder Management Workspace** (zero duplicate form editor!), and wire all PDF/Word/Local-Handoff exports directly through Core's `renderPdf()` and `renderWord()` engines.

---

## 1. File Architecture (`Phase 8`)

```text
src/lib/cases/exporters/
├── case-pdf-binder.ts              # Calls Core `renderPdf()` for each CORE_DOCUMENT (with 1x/2x/3x copies), embeds Core `document_attachments` or divider sheets, and merges linked Procurement/Inventory PDFs via `pdf-lib`
├── local-handoff-zip.ts            # Builds offline "Local Word Handoff Kit" .zip using Core `renderWord()` (with optional `highlightBlanks: true`) + `00_ลายแทงและเช็กลิสต์แฟ้มงาน.docx` + linked files
└── portable-archive.ts             # Exports/Imports `.sarabun-case.json` bundling CaseFolder + its Core SavedDrafts for cross-PC transfer & Google Drive backup (`drive.ts`)

src/app/api/cases/
├── route.ts                        # GET list / POST create CaseFolder (and optional instant assign of existing Core documentId)
├── [id]/
│   ├── route.ts                    # GET folder + resolved live roadmap / PATCH reorder stages & items / DELETE
│   ├── attach-core-doc/route.ts    # POST: Link an existing Core `documentId` (or create new Core SavedDraft in folder)
│   └── clone/route.ts              # POST: Execute `cloneCaseFolderSafely()`
└── export/
    ├── pdf-binder/route.ts         # POST: Merged PDF binder via Core `renderPdf()`
    ├── local-handoff/route.ts      # POST: Offline Local Word Handoff Kit (.zip) via Core `renderWord()`
    ├── blank-word/route.ts         # POST: Quick Blank Local Word Form (.docx) for ANY of Core's 13 templates via `newDraft(templateId)` + `renderWord()`
    └── portable/route.ts           # POST/PUT: Portable archive export/import

src/components/cases/
├── CaseFolderListPage.tsx          # Folder cards/table (filter by fiscal year/status) + "+ สร้างแฟ้มงานใหม่" + "สร้าง Word เปล่าแจกเพื่อน (ทั้ง 13 แบบ)"
├── CaseFolderWorkspace.tsx         # Focused 2-pane Folder Workspace: Left/Center Live Roadmap ("ลายแทง") & Variables | Right Live Core A4 Preview (`documentHtml`) & Validator
├── roadmap/
│   ├── RoadmapStageList.tsx        # Stage-grouped roadmap reading live Core `documents` + Procurement + Inventory, with up/down reorder, copy count selector, and 1-click "แก้ไขใน Core (DocumentForm)"
│   └── CaseVariablesPanel.tsx      # Manage folder-level shared variables (`{{var.*}}`)
└── modals/
    ├── AttachExistingDocModal.tsx  # Search & attach existing Core `documents` (`SavedDraft`s) into the folder
    ├── LinkModuleModal.tsx         # Link existing Procurement cases or Inventory requisitions into the folder
    ├── QuickBlankWordModal.tsx     # Pick ANY of Core's 13 official templates (`templates.ts`) + toggle `highlightBlanks` -> calls Core `renderWord()`
    └── ExportCaseModal.tsx         # Unified export dialog: (1) Print PDF Binder, (2) Local Word Handoff Kit (.zip), (3) Portable Backup / Google Drive

e2e/
└── case-core-integration.spec.ts   # Playwright E2E test verifying Save-to-Folder in Core DocumentForm, live @ref sync, and Local Handoff ZIP
```

---

## 2. Core UI Integration (`DocumentForm` & `DocumentDashboard`)

### 2.1 Inside Core's `DocumentForm` (`src/components/document-form.tsx`)
1. **Save-to-Folder Selector ("จัดเก็บเข้าแฟ้มงาน"):**
   - Add a clean selector bar/dropdown in `DocumentForm`'s save panel:
     - Default: `"ไม่จัดเข้าแฟ้ม (เอกสารเดี่ยว)"`
     - Existing active `CaseFolder`s (e.g. `โครงการอบรมพัฒนาศักยภาพผู้สูงอายุ ปี ๒๕๗๐`)
     - Action option: **`"+ สร้างแฟ้มงานใหม่..."`** (inline compact input for Folder Title + Stage Name).
   - When the user clicks **บันทึก (Save)** in Core:
     - Saves the `SavedDraft` to Core's `documents` table as usual.
     - Automatically links/updates its `CORE_DOCUMENT` pointer inside the selected `CaseFolder` (and clears it if set back to `"ไม่จัดเข้าแฟ้ม"`).
2. **Case Folder Context Toolbar (Shown automatically when `draft.caseFolderSource` is active):**
   - Displays a subtle top banner inside `DocumentForm`:
     - Folder badge + **`"← กลับไปดูลายแทงแฟ้ม"`** button + Prev/Next document switcher within the same folder.
     - **`"+ แทรกตัวแปรแฟ้ม"`** dropdown: inserts `{{var.<key>}}` into the active text field.
     - **`"@ อ้างอิงเอกสารในแฟ้ม"`** dropdown: lists sibling Core documents in the same folder and inserts live `{{ref:<siblingDocId>:full}}` so `อ้างถึง` / `เรื่องเดิม` stays 100% synchronized.
   - All native Core capabilities (**ทั้ง 13 แบบหนังสือ, ภาคผนวกภาพ, วางลายเซ็น/กล่องข้อความอิสระ, คลังกฎหมาย, ตัวช่วยเขียน AI, ตรวจคำไทย**) remain 100% intact because the user is editing inside Core's own `DocumentForm`!

### 2.2 Inside Core's `DocumentDashboard` (`src/components/document-dashboard.tsx`)
- Add a **"แฟ้มงาน (Case Folder)"** filter dropdown alongside existing status/template filters, and display a small folder badge on document cards/rows that belong to a `CaseFolder`.

---

## 3. Focused `cases` Menu Workspace (`CaseFolderWorkspace.tsx`)

Because `DocumentForm` handles all document editing, the `cases` workspace stays clean, fast, and focused on **organizing and exporting the dossier**:

1. **Live Roadmap ("ลายแทงประจำแฟ้ม"):**
   - Grouped by `Stage` (`รอบที่ 1`, `รอบที่ 2`, ...), displaying exact filing order (`1, 2, 3...`), Core template label (e.g. `บันทึกข้อความ`, `คำสั่ง`, `หนังสือภายนอก`), live `docNumber`, live `docDate`, copy count (`1 / 2 / 3 ชุด`), and Core status (`ร่าง` / `เสนอเซ็น` / `เซ็นแล้ว`).
   - Action buttons on each row:
     - **`แก้ไขใน Core`**: Navigates directly to Core's `DocumentForm` for that `documentId` (with return-to-folder context preserved).
     - **`โหลด Word / PDF ฉบับนี้`**: Exports that single doc via Core `renderWord()` / `renderPdf()`.
     - **`แนบฉบับแก้ไขภายนอก (Override)`**: Attaches an externally edited `.docx`/`.pdf` in Core `document_attachments`.
   - Top/Bottom Folder Action Bar:
     - **`+ สร้างเอกสารใหม่เข้าแฟ้ม`** -> Opens Core `DocumentForm` (allowing selection from all **13** Core templates in `templates.ts`) pre-bound to this folder.
     - **`+ ดึงเอกสารที่มีอยู่แล้วใน Core เข้าแฟ้ม`** -> Opens `AttachExistingDocModal` to link existing `SavedDraft`s without duplicating them.
     - **`+ แทรกไฟล์แนบ / แผ่นคั่น`** -> Uses Core `document_attachments`.
     - **`+ ผูกงานจัดซื้อจัดจ้าง / พัสดุ`** -> Links `procurement_domain_cases` or `inventory_domain_state`.
2. **Right-Pane Live Preview:**
   - Clicking any row in the roadmap previews that document on the right using Core's native `documentHtml` (`render-document.ts`) with `resolveCaseTokensForDraft` applied — zero duplicate preview renderer!
3. **Quick Blank Local Word (`QuickBlankWordModal.tsx`):**
   - Exposes all **13** Core templates from `templates.ts` (`external`, `internal`, `stamped`, `order`, `regulation`, `rule`, `announcement`, `statement`, `news`, `certificate`, `minutes`, `memorandum`, `other`), creates an in-memory `newDraft(templateId)` pre-filled with Core's agency & signatory settings, and downloads a clean `.docx` via Core's `renderWord()`.

---

## 4. Verification Gate (Phase 8)

1. Confirm zero imports remain to deleted `DocumentFormEditor.tsx`, `all-doc-builders.ts`, `render-case-html.ts`, or `render-case-docx.ts`.
2. **`e2e/case-core-integration.spec.ts` (Playwright E2E):**
   - Open Core `DocumentForm` (`internal` memo) -> fill subject & select **"+ สร้างแฟ้มงานใหม่"** (`"โครงการทดสอบ Core-Native"`) -> click Save.
   - Verify the document appears automatically in the `cases` Roadmap (`ลายแทง`) with live subject and number.
   - Add a second Core document (`order`) into the same folder using **`@ อ้างอิงเอกสารในแฟ้ม`** -> change Doc 1's running number in Core -> verify Doc 2's live preview updates automatically.
   - Trigger `Local Word Handoff Kit (.zip)` and `Print PDF Binder` -> assert HTTP `200` valid ZIP and PDF outputs generated via Core's `renderWord()` and `renderPdf()`.
3. Run all release gates cleanly:

```bash
npm run typecheck
npm test
npm run test:e2e
npm run build
```