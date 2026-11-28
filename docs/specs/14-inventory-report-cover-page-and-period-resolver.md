# Phase 14: Fiscal-Year & Period-Aware Inventory Report Cover Page (PDF, DOCX & UI Preview)

> **Target Repository:** `sarabun-workspace` (Next.js 16.4, React 19, TypeScript 5.9, Zod v4, Vitest 5, Playwright 1.63)
> **Prerequisite:** Phase 13 (`docs/specs/13-inventory-ledger-table-valuation-and-fifo-split.md`) is implemented across `src/lib/inventory/reports.ts`, `src/lib/inventory/templates/`, and `src/components/inventory/AnnualAuditTab.tsx`.
> **Objective:** Add a formal, dynamic **Report Cover Page (`ใบปะหน้ารายงาน`)** to inventory cut-off and ledger exports (`INV-04` and multi-item `INV-02` bundles) and display it as a live preview in `AnnualAuditTab.tsx`. The cover page MUST automatically compute and spell out the **Thai Fiscal Year (`ประจำปีงบประมาณ พ.ศ. ....`)** and the exact **Thai month & date range** corresponding to the user's selected reporting period (Quarter 1–4, Half-Year, Full Fiscal Year, or Custom Date Range).

---

## 1. Thai Fiscal Period Resolver (`src/lib/inventory/fiscal-period.ts`)

Create a dedicated, pure utility module `src/lib/inventory/fiscal-period.ts` that resolves any period selection into exact ISO date bounds and formal Thai administrative cover-page labels (formatted in Thai numerals `๐-๙`):

### 1.1 Supported Period Modes (`ReportPeriodFilterSchema`)
```ts
export const ReportPeriodModeSchema = z.enum([
  "Q1",          // ไตรมาสที่ ๑: ๑ ต.ค. (FY-1) – ๓๑ ธ.ค. (FY-1)
  "Q2",          // ไตรมาสที่ ๒: ๑ ม.ค. (FY)   – ๓๑ มี.ค. (FY)
  "Q3",          // ไตรมาสที่ ๓: ๑ เม.ย. (FY)  – ๓๐ มิ.ย. (FY)
  "Q4",          // ไตรมาสที่ ๔: ๑ ก.ค. (FY)   – ๓๐ ก.ย. (FY)
  "H1",          // ครึ่งปีงบประมาณแรก: ๑ ต.ค. (FY-1) – ๓๑ มี.ค. (FY)
  "H2",          // ครึ่งปีงบประมาณหลัง: ๑ เม.ย. (FY) – ๓๐ ก.ย. (FY)
  "FULL_YEAR",   // ทั้งปีงบประมาณ: ๑ ต.ค. (FY-1) – ๓๐ ก.ย. (FY)
  "CUSTOM",      // กำหนดช่วงวันที่เอง (startDate..endDate, auto-derives fiscalYearBE if omitted)
]);
```

### 1.2 Resolved Cover Labels (`ResolvedFiscalPeriod`)
`resolveThaiFiscalPeriod(input)` MUST return:
- `fiscalYearBE`: number (e.g. `2569`)
- `fiscalYearHeadline`: `"ประจำปีงบประมาณ พ.ศ. ๒๕๖๙"`
- `periodHeadline`:
  - `Q1` -> `"ไตรมาสที่ ๑ (เดือนตุลาคม ๒๕๖๘ – เดือนธันวาคม ๒๕๖๘)"`
  - `Q2` -> `"ไตรมาสที่ ๒ (เดือนมกราคม ๒๕๖๙ – เดือนมีนาคม ๒๕๖๙)"`
  - `Q3` -> `"ไตรมาสที่ ๓ (เดือนเมษายน ๒๕๖๙ – เดือนมิถุนายน ๒๕๖๙)"`
  - `Q4` -> `"ไตรมาสที่ ๔ (เดือนกรกฎาคม ๒๕๖๙ – เดือนกันยายน ๒๕๖๙)"`
  - `H1` -> `"รอบครึ่งปีงบประมาณแรก (เดือนตุลาคม ๒๕๖๘ – เดือนมีนาคม ๒๕๖๙)"`
  - `H2` -> `"รอบครึ่งปีงบประมาณหลัง (เดือนเมษายน ๒๕๖๙ – เดือนกันยายน ๒๕๖๙)"`
  - `FULL_YEAR` -> `"รอบปีงบประมาณเต็มปี (เดือนตุลาคม ๒๕๖๘ – เดือนกันยายน ๒๕๖๙)"`
  - `CUSTOM` -> `"ช่วงระหว่างเดือน<startMonthYearTh> – เดือน<endMonthYearTh>"`
- `exactDateRangeLine`: `"ตั้งแต่วันที่ ๑ ตุลาคม ๒๕๖๘ ถึงวันที่ ๓๑ ธันวาคม ๒๕๖๘"`
- `startDateISO` & `endDateISO` (used to filter opening balance vs. in-period movements accurately in `reports.ts`!)

---

## 2. Cover Page Structure in IR, HTML/PDF & DOCX (`src/lib/inventory/templates/`)

Update `ir.ts`, `build-forms.ts`, `render-inv-html.ts`, and `render-inv-docx.ts` to support an optional `coverPage` block (`includeCoverPage: boolean`, default `true` for `INV-04` Cut-Off Reports and multi-material `INV-02` Ledger bundles):

### 2.1 Visual & Layout Specification (A4 `TH Sarabun IT๙`)
1. **Clean Formal Frame:** Double-line or clean classic border framing the A4 cover sheet with balanced vertical spacing (`30mm / 20mm / 25mm / 20mm` margins).
2. **Header & Dynamic Period Titles (Centered):**
   - Report Title (`22pt` Bold): e.g. `"รายงานสรุปการรับ-จ่าย และวัสดุคงเหลือ (รายงานตัดพัสดุ)"` or `"บัญชีวัสดุประจำงวด"`
   - Fiscal Year (`18pt` Bold): `{{resolvedPeriod.fiscalYearHeadline}}` (e.g. `ประจำปีงบประมาณ พ.ศ. ๒๕๖๙`)
   - Quarter / Month Range (`18pt` Bold): `{{resolvedPeriod.periodHeadline}}` (e.g. `ไตรมาสที่ ๑ (เดือนตุลาคม ๒๕๖๘ – เดือนธันวาคม ๒๕๖๘)`)
   - Exact Date Span (`16pt`): `{{resolvedPeriod.exactDateRangeLine}}`
   - Division & Organization (`16pt` Bold): e.g. `กองสวัสดิการสังคม เทศบาลตำบลฉลอง` (read from active `agencyConfig` / `Procurement Master`)
3. **Period Financial Summary Box (Centered Table, `16pt`):**
   - Summarizes the exact numbers for the selected period (`Thai numerals ๐-๙`, 2 decimal places):
     - `ยอดยกมาต้นงวด` (`จำนวนรายการ` / `จำนวนเงินบาท`)
     - `รับเข้าคลังระหว่างงวด` (`จำนวนเงินบาท`)
     - `เบิกจ่ายใช้ไประหว่างงวด` (`จำนวนเงินบาท`)
     - `คงเหลือยกไป ณ วันสิ้นงวด` (`จำนวนเงินบาท`)
4. **Two-Tier Signatory Block at Bottom of Cover Page:**
   - Compiler (`ผู้จัดทำรายงาน` — Supply Officer)
   - Reviewer / Approver (`ผู้ตรวจสอบ / หัวหน้าส่วนราชการ` — Division Director, pre-filled from `signatories` config)
5. **Mandatory Page Break After Cover Page:**
   - **HTML / PDF (`render-inv-html.ts`):** Wrap cover page in `.inv-cover-page { page-break-after: always; break-after: page; }` so the valuation table always starts cleanly at the top of Page 2.
   - **Word DOCX (`render-inv-docx.ts`):** Emit an explicit paragraph page break (`new PageBreak()`) immediately after the cover page so Microsoft Word never merges Page 2's table onto the cover page.

---

## 3. UI Controls & Live Cover Preview (`AnnualAuditTab.tsx`)

Update `src/components/inventory/AnnualAuditTab.tsx` (and `/api/inventory/export/pdf` & `/api/inventory/export/docx` payload schemas):
1. **Period Selector Bar:**
   - Fiscal Year dropdown (`ปีงบประมาณ ๒๕๖๘`, `๒๕๖๙`, `๒๕๗๐`, ...)
   - Period Mode segmented pills / dropdown: `ไตรมาส ๑ (ต.ค.–ธ.ค.)`, `ไตรมาส ๒ (ม.ค.–มี.ค.)`, `ไตรมาส ๓ (เม.ย.–มิ.ย.)`, `ไตรมาส ๔ (ก.ค.–ก.ย.)`, `ครึ่งปีแรก`, `ทั้งปีงบประมาณ`, `กำหนดวันที่เอง`
   - Toggle checkbox: `[x] แนบใบปะหน้ารายงาน (ระบุปีงบประมาณและช่วงเดือน)` (checked by default).
2. **Live Cover Page Preview Card:**
   - Above the cut-off valuation table, render a clean visual preview banner/card showing the exact resolved cover text (`ประจำปีงบประมาณ พ.ศ. ...`, `ไตรมาสที่ ... เดือน... ถึง เดือน...`, and the 4 period totals) so the officer verifies the exact cover wording before clicking **ส่งออก PDF** or **ส่งออก Word (.docx)**.

---

## 4. Verification Gate (Phase 14)

Codex / Antigravity MUST write and pass:
1. **`src/lib/inventory/__tests__/fiscal-period-cover.test.ts`:**
   - Verifies all 4 quarters (`Q1`–`Q4`), `H1`, `H2`, `FULL_YEAR`, and `CUSTOM` for Fiscal Year `2569` (confirming `Q1` resolves to `เดือนตุลาคม ๒๕๖๘ – เดือนธันวาคม ๒๕๖๘` and `Q2` resolves to `เดือนมกราคม ๒๕๖๙ – เดือนมีนาคม ๒๕๖๙`).
   - Verifies period filtering accurately calculates opening balance before `startDateISO` and period movements within `startDateISO..endDateISO`.
   - Verifies both PDF (`render-inv-html.ts` / `render-inv-pdf.ts`) and DOCX (`render-inv-docx.ts`) include the cover page with Thai fiscal year/quarter text and a clean page break before Page 2's table.
2. Run all checks cleanly:

```bash
npm run typecheck
npm test
npm run build
```