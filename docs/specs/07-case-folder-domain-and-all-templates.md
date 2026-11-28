# Phase 7 (Core-Native Refactor): Case Folder Container, Core Document Linking & Roadmap Engine

> **Target Repository:** `sarabun-workspace` (Next.js 16.4, React 19, TypeScript 5.9, Zod v4, `node:sqlite`, Vitest 5)
> **Architectural Rule (STRICT CORE-FIRST):**
> Do **NOT** maintain separate document schemas, separate form editors, or separate HTML/DOCX renderers inside `src/lib/cases/`.
> Every generated document inside a Case Folder MUST be a real `SavedDraft` in Core's `documents` table (`document.ts` + `templates.ts` supporting all **13** official Core document types) and rendered exclusively via Core's `render-document.ts`, `pdf.ts` (`renderPdf`), and `word.ts` (`renderWord`).

---

## 1. Refactoring & Deduplication Scope

### 1.1 Migrate & Remove Redundant Parallel Modules
1. **Idempotent SQLite Migration (`src/lib/cases/migrate-to-core.ts`):**
   - Before removing legacy tables/fields, run an automatic startup/load migration that:
     - Converts any legacy inline document payloads inside `case_folder_domain_state` into real `SavedDraft` records in Core's `documents` table (setting `caseFolderSource: { caseId, itemId, stageId }`).
     - Migrates any records from `case_external_files` into Core's `document_attachments` (`attachments.ts`).
     - Rewrites `CaseItem` entries into lightweight pointers (`CORE_DOCUMENT` pointing to `documentId`).
2. **Delete Dead / Duplicate Files:**
   - Delete `src/components/cases/editor/DocumentFormEditor.tsx` (replaced 100% by Core `DocumentForm` in `document-form.tsx`).
   - Delete `src/lib/cases/templates/all-doc-builders.ts`, `render-case-html.ts`, `render-case-docx.ts`, `blank-local-form.ts`, and `all-templates.test.ts` (replaced 100% by Core `templates.ts`, `render-document.ts`, and `word.ts`).
   - Drop/retire duplicate `case_core_drafts` and `case_external_files` tables after migration completes.
   - Remove duplicate `CaseFolder.agency` and `CaseFolder.signatories` snapshots; read live agency & personnel data directly from Core `settings` / `organization-directory`.

### 1.2 Target File Structure (`src/lib/cases/`)
```text
src/lib/cases/
├── types.ts                      # Lightweight CaseFolder, Stage, CaseItem pointer types
├── schema.ts                     # Zod v4 schemas (Zero duplicate doc payloads!)
├── migrate-to-core.ts            # Idempotent migration from legacy case payloads -> Core documents & document_attachments
├── resolver.ts                   # Resolves {{var.key}} & live @ref(documentId) citations against Core SavedDrafts + Thai numerals
├── cross-module-linker.ts        # Live read-only bridge to Core documents, procurement_domain_cases & inventory_domain_state
├── validator.ts                  # Validates cross-doc @ref chronology, holidays, and Core document_numbers track order
├── roadmap.ts                    # Builds live "ลายแทง" table from Core documents + linked Procurement/Inventory records
├── blueprint.ts                  # saveAsBlueprint() & cloneCaseFolderSafely() (clones Core SavedDrafts with wiped numbers/dates)
├── repository.ts                 # SQLite persistence for lightweight case_folders + blueprints (links directly to Core documents)
└── __tests__/
    ├── migrate-to-core.test.ts   # Verifies legacy inline case docs migrate cleanly into Core documents without data loss
    ├── resolver.test.ts          # Tests {{var.*}} & live @ref(documentId) resolution directly on Core SavedDraft fields
    ├── roadmap-validator.test.ts # Tests live roadmap generation, cross-module linking, and chronology/holiday validation
    └── blueprint-clone.test.ts   # Tests Safe Clone creating clean Core SavedDraft copies with wiped numbers/dates
```

---

## 2. Lightweight Core-Pointer Data Model (`schema.ts`)

A `CaseFolder` is purely a **Grouping Container + Shared Variables + Roadmap + Binder Plan**:

```ts
export const CaseVariableSchema = z.object({
  key: z.string().min(1),              // e.g. "projectName", "eventDate", "eventLocation", "budgetAmount"
  label: z.string().min(1),            // e.g. "ชื่อโครงการ", "วันที่จัดกิจกรรม"
  value: z.string(),
});

export const CaseStageSchema = z.object({
  id: z.string(),
  title: z.string().min(1),            // e.g. "รอบที่ 1 ขออนุมัติหลักการ", "รอบที่ 2 ดำเนินการ"
  order: z.number().int().nonnegative(),
});

// CaseItem stores NO duplicate document content — only pointers!
export const CaseItemSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("CORE_DOCUMENT"),
    id: z.string(),
    stageId: z.string(),
    order: z.number().int().nonnegative(),
    documentId: z.string(),            // Foreign key -> Core `documents.id` (SavedDraft)
    copies: z.number().int().positive().default(1),
    externalOverrideAttachmentId: z.string().optional(), // Optional Core `document_attachments.id` for round-trip edited .docx/.pdf
  }),
  z.object({
    kind: z.literal("EXTERNAL_FILE_SLOT"),
    id: z.string(),
    stageId: z.string(),
    order: z.number().int().nonnegative(),
    title: z.string().min(1),
    externalDocNo: z.string().optional(),
    externalDate: z.string().optional(),
    stampReminderNote: z.string().optional(),
    copies: z.number().int().positive().default(1),
    attachmentId: z.string().optional(), // Stored in Core `document_attachments`
    binderBehavior: z.enum(["EMBED_UPLOADED_FILE", "PRINT_DIVIDER_CHECKLIST"]).default("PRINT_DIVIDER_CHECKLIST"),
  }),
  z.object({
    kind: z.literal("LINKED_MODULE_REF"),
    id: z.string(),
    stageId: z.string(),
    order: z.number().int().nonnegative(),
    targetModule: z.enum(["PROCUREMENT", "INVENTORY_REQUISITION", "INVENTORY_ASSET_LOAN"]),
    targetId: z.string(),              // ID in `procurement_domain_cases` or `inventory_domain_state`
    includePdfInBinder: z.boolean().default(true),
  }),
]);

export const CaseFolderSchema = z.object({
  id: z.string(),
  title: z.string().min(1),            // e.g. "โครงการอบรมพัฒนาศักยภาพผู้สูงอายุ ประจำปี ๒๕๗๐"
  fiscalYearBE: z.number().int(),
  status: z.enum(["ACTIVE", "COMPLETED", "ARCHIVED"]).default("ACTIVE"),
  stages: z.array(CaseStageSchema).min(1),
  variables: z.array(CaseVariableSchema).default([]),
  items: z.array(CaseItemSchema).default([]),
  createdAt: z.string(),
  updatedAt: z.string(),
});
```

---

## 3. Core Integration Rules (`resolver.ts`, `roadmap.ts`, `blueprint.ts`)

1. **Bidirectional Core Link (`caseFolderSource` in `document.ts`):**
   - Ensure Core's `documentSchema` (`caseFolderSource?: { caseId: string; itemId: string; stageId?: string }`) stays in sync whenever a document is added to or removed from a `CaseFolder`.
   - When a user deletes a `SavedDraft` in Core (`deleted_at` soft-delete in `db.ts`), automatically flag or clean up its pointer in `CaseFolder` gracefully without crashing the roadmap.
2. **Live Variable & `@ref` Resolution inside Core Renderers (`resolver.ts`):**
   - Hook `resolveCaseTokensForDraft(draft, caseFolder, allFolderDrafts)` directly into Core's rendering pipeline (`render-document.ts`, `pdf.ts`, `word.ts`) whenever `draft.caseFolderSource` is present:
     - Replaces `{{var.<key>}}` with the folder's variable value (formatted in Thai numerals `๐-๙` where numeric/date).
     - Replaces `{{ref:<documentId>:full}}` and `{{ref:<documentId>:short}}` with live metadata (`ประเภทหนังสือ + ส่วนราชการ + ที่ + ลงวันที่ + เรื่อง`) read directly from the referenced Core `SavedDraft` in `documents`!
     - Supports `highlightBlanks: boolean` option so unresolved `{{var.*}}` or blank running numbers render with yellow highlight in Word (`word.ts`) for Local Word Handoff.
3. **Live Roadmap (`roadmap.ts`):**
   - Builds the folder's roadmap dynamically by joining `CaseItem` pointers against:
     - Core `documents` table (reads live `templateId` from all 13 Core types, `subject`, `docNumber`, `docDate`, `status`, and `signed_scans`).
     - `procurement_domain_cases` (reads live project title, PO number `สว xx/25xx`, total Baht, and workflow status).
     - `inventory_domain_state` (reads live requisition number `บว. xx/25xx`, requester, and status).
4. **Blueprint & Safe Clone (`blueprint.ts`):**
   - `cloneCaseFolderSafely(sourceCaseId, newTitle)`:
     - Duplicates the `CaseFolder` structure, stages, and variable keys.
     - For every `CORE_DOCUMENT` item, clones the underlying Core `SavedDraft` via Core's draft cloning helper while **wiping `docNumber`, `docDate`, `signed_scans`, and `externalOverrideAttachmentId`** cleanly so zero stale numbers/dates leak into the new job.

---

## 4. Verification Gate (Phase 7)

Codex MUST write and pass Vitest suites covering:
1. **`migrate-to-core.test.ts`:** Verifies legacy inline case documents migrate into Core `documents` table with `caseFolderSource` intact.
2. **`resolver.test.ts`:** Verifies `{{var.*}}` and `{{ref:docId:full}}` resolve live from Core `SavedDraft`s and update immediately when the referenced Core document's `docNumber` or `docDate` changes.
3. **`roadmap-validator.test.ts`:** Verifies roadmap builds accurately across Core's 13 document types + linked Procurement/Inventory items, and catches backward `@ref` dates or holiday dates.
4. **`blueprint-clone.test.ts`:** Verifies Safe Clone creates fresh Core `SavedDraft`s with wiped running numbers and dates.

Run:
```bash
npm run typecheck
npm test
```