import {z} from 'zod';
import {
  exportFailure,
  guardExportRequest,
  PRIVATE_HEADERS,
  readExportJson,
} from '@/lib/procurement/exporters/api';
import {ReportPeriodModeSchema} from '@/lib/inventory/fiscal-period';
import {ISODateSchema} from '@/lib/inventory/schema';
import {
  getActiveInventoryRepository,
  resolveInventoryContext,
} from '@/lib/inventory/server-context';
import {
  buildInv01RequisitionForm,
  buildInv02StockCardForm,
  buildInv03AssetLoanForm,
  buildInv04CutOffSummaryForm,
  buildInv05AnnualAudit213Form,
  buildMaterialStockCardForm,
  buildOptWsRemainingForm,
} from '@/lib/inventory/templates/build-forms';
import {renderInventoryHtml} from '@/lib/inventory/templates/html/render-inv-html';
import type {InventoryFormIR} from '@/lib/inventory/templates/ir';

export const runtime = 'nodejs';

const HtmlExportSchema = z.discriminatedUnion('kind', [
  z.object({kind: z.literal('INV-01'), requisitionId: z.string().min(1)}),
  z.object({
    kind: z.literal('INV-01_BINDER'),
    fiscalYearBE: z.number().int().min(2400).max(2742),
    includePending: z.boolean().optional(),
  }),
  z.object({
    kind: z.literal('INV-02'),
    fiscalYearBE: z.number().int().min(2400).max(2742),
    materialId: z.string().optional(),
    landscape: z.boolean().optional(),
    periodMode: ReportPeriodModeSchema.optional(),
    periodStart: ISODateSchema.optional(),
    periodEnd: ISODateSchema.optional(),
    includeCoverPage: z.boolean().optional(),
  }),
  z.object({kind: z.literal('INV-03'), loanId: z.string().min(1)}),
  z.object({
    kind: z.literal('INV-04'),
    fiscalYearBE: z.number().int().min(2400).max(2742),
    asOfDate: ISODateSchema,
    periodLabel: z.string().optional(),
    periodStart: ISODateSchema.optional(),
    periodEnd: ISODateSchema.optional(),
    periodMode: ReportPeriodModeSchema.optional(),
    includeCoverPage: z.boolean().optional(),
  }),
  z.object({
    kind: z.literal('INV-05'),
    fiscalYearBE: z.number().int().min(2400).max(2742),
    auditDate: ISODateSchema.optional(),
    docNo: z.string().optional(),
    committeeName: z.string().optional(),
    committeePosition: z.string().optional(),
  }),
  z.object({
    kind: z.literal('OPT_WS_REMAINING'),
    fiscalYearBE: z.number().int().min(2400).max(2742),
    asOfDate: ISODateSchema.optional(),
    categoryCode: z.string().optional(),
  }),
  z.object({
    kind: z.literal('MATERIAL_STOCK_CARD'),
    fiscalYearBE: z.number().int().min(2400).max(2742),
    materialId: z.string().optional(),
    categoryCode: z.string().optional(),
  }),
]);

export async function POST(request: Request) {
  try {
    await guardExportRequest(request);
    const req = HtmlExportSchema.parse(await readExportJson(request));
    const state = (await getActiveInventoryRepository().load({bypassCache: true})).data;
    const ctx = resolveInventoryContext();

    let form: InventoryFormIR;
    let filename = 'inventory-form.docx';

    switch (req.kind) {
      case 'INV-01_BINDER': {
        const list = state.requisitions
          .filter(
            r =>
              r.fiscalYearBE === req.fiscalYearBE &&
              r.status !== 'CANCELLED' &&
              (req.includePending ? true : r.status === 'COMMITTED'),
          )
          .sort(
            (a, b) =>
              a.requisitionRunningNo.localeCompare(b.requisitionRunningNo, 'en', {numeric: true}) ||
              a.requestDate.localeCompare(b.requestDate),
          );
        if (list.length === 0) {
          throw new Error(`ยังไม่มีใบเบิกวัสดุในปีงบประมาณ ${req.fiscalYearBE}`);
        }
        const docs = list.map(item => renderInventoryHtml(buildInv01RequisitionForm(state, item, ctx)));
        const firstDoc = docs[0]!;
        const headMatch = firstDoc.match(/<head[\s\S]*?<\/head>/i);
        const headHtml = headMatch ? headMatch[0] : '<head><meta charset="utf-8"></head>';
        const bodies = docs.map((d, idx) => {
          const m = d.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
          const inner = m ? m[1] : d;
          return idx === 0
            ? `<div class="inv-binder-page">${inner}</div>`
            : `<div class="inv-binder-page" style="page-break-before: always; break-before: page;">${inner}</div>`;
        });
        const combinedHtml = `<!DOCTYPE html><html lang="th">${headHtml}<body>${bodies.join('\n')}</body></html>`;
        return Response.json(
          {
            html: combinedHtml,
            title: `รวมใบเบิกวัสดุ ปีงบ ${req.fiscalYearBE} (${list.length} ใบ)`,
            formCode: 'INV-01',
            pageOrientation: 'portrait',
            filename: `รวมใบเบิกวัสดุ-${req.fiscalYearBE}.docx`,
          },
          {headers: PRIVATE_HEADERS},
        );
      }
      case 'INV-01': {
        const item = state.requisitions.find(r => r.id === req.requisitionId);
        if (!item) throw new Error('ไม่พบใบเบิกวัสดุที่เลือก');
        form = buildInv01RequisitionForm(state, item, ctx);
        filename = `ใบเบิกวัสดุ-${item.requisitionRunningNo}-${item.fiscalYearBE}.docx`;
        break;
      }
      case 'INV-02': {
        form = buildInv02StockCardForm(
          state,
          req.fiscalYearBE,
          {
            materialId: req.materialId,
            landscape: req.landscape,
            periodMode: req.periodMode,
            periodStart: req.periodStart,
            periodEnd: req.periodEnd,
            includeCoverPage: req.includeCoverPage,
          },
          ctx,
        );
        filename = req.materialId
          ? `บัญชีวัสดุ-${req.fiscalYearBE}.docx`
          : `บัญชีวัสดุทั้งกอง-${req.fiscalYearBE}.docx`;
        break;
      }
      case 'INV-03': {
        const loan = state.assetLoans.find(l => l.id === req.loanId);
        if (!loan) throw new Error('ไม่พบใบยืมครุภัณฑ์ที่เลือก');
        form = buildInv03AssetLoanForm(state, loan, ctx);
        filename = `ใบยืมครุภัณฑ์-${loan.loanRunningNo}-${loan.fiscalYearBE}.docx`;
        break;
      }
      case 'INV-04': {
        form = buildInv04CutOffSummaryForm(
          state,
          req.fiscalYearBE,
          {
            asOfDate: req.asOfDate,
            periodLabel: req.periodLabel,
            periodStart: req.periodStart,
            periodEnd: req.periodEnd,
            periodMode: req.periodMode,
            includeCoverPage: req.includeCoverPage,
          },
          ctx,
        );
        filename = `รายงานสรุปตัดพัสดุ-${req.fiscalYearBE}.docx`;
        break;
      }
      case 'INV-05': {
        form = buildInv05AnnualAudit213Form(
          state,
          req.fiscalYearBE,
          {
            auditDate: req.auditDate,
            docNo: req.docNo,
            committeeName: req.committeeName,
            committeePosition: req.committeePosition,
          },
          ctx,
        );
        filename = `รายงานตรวจสอบพัสดุข้อ213-${req.fiscalYearBE}.docx`;
        break;
      }
      case 'OPT_WS_REMAINING': {
        form = buildOptWsRemainingForm(
          state,
          req.fiscalYearBE,
          {asOfDate: req.asOfDate, categoryCode: req.categoryCode},
          ctx,
        );
        filename = `รายงานวัสดุคงเหลือ-อปท-วส-${req.fiscalYearBE}.docx`;
        break;
      }
      case 'MATERIAL_STOCK_CARD': {
        form = buildMaterialStockCardForm(
          state,
          req.fiscalYearBE,
          {materialId: req.materialId, categoryCode: req.categoryCode},
          ctx,
        );
        filename = req.materialId
          ? `บัญชีวัสดุ-แนวนอน-${req.fiscalYearBE}.docx`
          : `เล่มบัญชีวัสดุ-แนวนอน-${req.fiscalYearBE}.docx`;
        break;
      }
    }

    const html = renderInventoryHtml(form);
    const pageOrientation =
      (form.formCode === 'INV-02' && form.landscape) || form.formCode === 'MATERIAL_STOCK_CARD'
        ? 'landscape'
        : 'portrait';

    return Response.json(
      {
        html,
        title: form.title,
        formCode: form.formCode,
        pageOrientation,
        filename,
      },
      {headers: PRIVATE_HEADERS},
    );
  } catch (e) {
    return exportFailure(e);
  }
}
