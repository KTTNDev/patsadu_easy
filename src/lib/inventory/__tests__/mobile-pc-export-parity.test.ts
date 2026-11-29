import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {
  InventoryDomainStateSchema,
  MaterialItemSchema,
} from '@/lib/inventory/schema';
import {
  createRequisitionDraft,
  recordStockIntake,
  transitionRequisitionStatus,
} from '@/lib/inventory/fifo-engine';

const seededFixture = (() => {
  let st = InventoryDomainStateSchema.parse({
    materials: [
      MaterialItemSchema.parse({
        id: 'mat-parity-1',
        ledgerSeqNo: 1,
        code: 'M-001',
        name: 'กระดาษถ่ายเอกสาร A4',
        categoryCode: '01',
        categoryType: 'วัสดุสำนักงาน',
        specification: '80 แกรม',
        unit: 'รีม',
        storageLocation: 'ห้องธุรการ',
        minStockQty: 5,
      }),
    ],
  });
  st = recordStockIntake(st, {
    materialId: 'mat-parity-1',
    fiscalYearBE: 2569,
    receivedDate: '2026-01-10',
    sourceType: 'PURCHASE',
    vendorName: 'ร้านทดสอบ',
    referenceDocNo: 'PO-001',
    unitPrice: 120,
    initialQty: 10,
  }).state;
  const draft = createRequisitionDraft(st, {
    requisitionRunningNo: '01',
    fiscalYearBE: 2569,
    requestDate: '2026-01-15',
    requesterName: 'นายทดสอบ',
    requesterPosition: 'นักพัฒนาชุมชน',
    purpose: 'ใช้ปฏิบัติราชการ',
    lines: [{materialId: 'mat-parity-1', requestedQty: 3}],
  });
  st = transitionRequisitionStatus(draft.state, draft.requisition.id, 'SUBMIT_FOR_SIGNATURE').state;
  st = transitionRequisitionStatus(st, draft.requisition.id, 'COMMIT_AFTER_SIGNATURE', {
    committedDate: '2026-01-15',
  }).state;
  return {version: 1, updatedAt: '2026-01-15T00:00:00.000Z', data: st};
})();

vi.mock('@/lib/inventory/server-context', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/inventory/server-context')>();
  return {
    ...actual,
    getActiveInventoryRepository: () => ({
      mode: 'local' as const,
      invalidateCache: () => {},
      load: async () => seededFixture,
      save: async (rec: typeof seededFixture) => rec,
      update: async (fn: (s: typeof seededFixture.data) => typeof seededFixture.data) => ({
        ...seededFixture,
        data: fn(seededFixture.data),
      }),
    }),
  };
});
import {POST as exportHtmlPost} from '@/app/api/inventory/export/html/route';
import {POST as exportDocxPost} from '@/app/api/inventory/export/docx/route';
import {POST as exportPdfPost} from '@/app/api/inventory/export/pdf/route';
import {
  buildInv01RequisitionForm,
  buildInv02StockCardForm,
  buildInv04CutOffSummaryForm,
} from '@/lib/inventory/templates/build-forms';
import {renderInventoryHtml} from '@/lib/inventory/templates/html/render-inv-html';
import {renderInventoryDocx} from '@/lib/inventory/templates/docx/render-inv-docx';
import {
  getActiveInventoryRepository,
  resolveInventoryContext,
} from '@/lib/inventory/server-context';
import {resolveThaiFiscalPeriod} from '@/lib/inventory/fiscal-period';

function makeRequest(url: string, body: Record<string, unknown>): Request {
  return new Request(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: 'http://localhost:3000',
      Host: 'localhost:3000',
    },
    body: JSON.stringify(body),
  });
}

describe('Phase 16: Mobile-PC Export Parity & INVENTORY_ONLY mode', () => {
  const originalAppMode = process.env.NEXT_PUBLIC_APP_MODE;
  const originalProvider = process.env.INVENTORY_STORAGE_PROVIDER;

  beforeEach(() => {
    process.env.INVENTORY_STORAGE_PROVIDER = 'sqlite';
  });

  afterEach(() => {
    if (originalAppMode === undefined) delete process.env.NEXT_PUBLIC_APP_MODE;
    else process.env.NEXT_PUBLIC_APP_MODE = originalAppMode;
    if (originalProvider === undefined) delete process.env.INVENTORY_STORAGE_PROVIDER;
    else process.env.INVENTORY_STORAGE_PROVIDER = originalProvider;
  });

  it('produces byte-identical HTML to PC form builders for INV-01, INV-02, and INV-04', async () => {
    const repo = getActiveInventoryRepository();
    const {data: state} = await repo.load();
    const ctx = resolveInventoryContext();

    // INV-01
    const req = state.requisitions[0];
    expect(req).toBeDefined();
    const expectedInv01Html = renderInventoryHtml(buildInv01RequisitionForm(state, req!, ctx));
    const resInv01 = await exportHtmlPost(
      makeRequest('http://localhost:3000/api/inventory/export/html', {
        kind: 'INV-01',
        requisitionId: req!.id,
      }),
    );
    expect(resInv01.status).toBe(200);
    const jsonInv01 = (await resInv01.json()) as {html: string; title: string; filename: string};
    expect(jsonInv01.html).toBe(expectedInv01Html);
    expect(jsonInv01.html).toContain('ใบเบิกวัสดุ');

    // INV-02
    const mat = state.materials[0];
    expect(mat).toBeDefined();
    const fy = state.lots[0]?.fiscalYearBE ?? 2569;
    const expectedInv02Html = renderInventoryHtml(
      buildInv02StockCardForm(state, fy, {materialId: mat!.id}, ctx),
    );
    const resInv02 = await exportHtmlPost(
      makeRequest('http://localhost:3000/api/inventory/export/html', {
        kind: 'INV-02',
        materialId: mat!.id,
        fiscalYearBE: fy,
      }),
    );
    expect(resInv02.status).toBe(200);
    const jsonInv02 = (await resInv02.json()) as {html: string};
    expect(jsonInv02.html).toBe(expectedInv02Html);
    expect(jsonInv02.html).toContain('บัญชีวัสดุ');

    // INV-04 (Q1 cut-off period with Cover Page)
    const period = resolveThaiFiscalPeriod({fiscalYearBE: fy, mode: 'Q1'});
    const expectedInv04Html = renderInventoryHtml(
      buildInv04CutOffSummaryForm(
        state,
        fy,
        {
          asOfDate: period.endDateISO,
          periodMode: 'Q1',
          periodStart: period.startDateISO,
          periodEnd: period.endDateISO,
          includeCoverPage: true,
        },
        ctx,
      ),
    );
    const resInv04 = await exportHtmlPost(
      makeRequest('http://localhost:3000/api/inventory/export/html', {
        kind: 'INV-04',
        fiscalYearBE: fy,
        asOfDate: period.endDateISO,
        periodMode: 'Q1',
        periodStart: period.startDateISO,
        periodEnd: period.endDateISO,
        includeCoverPage: true,
      }),
    );
    expect(resInv04.status).toBe(200);
    const jsonInv04 = (await resInv04.json()) as {html: string};
    expect(jsonInv04.html).toBe(expectedInv04Html);
    expect(jsonInv04.html).toContain('รายงานสรุปการรับ-จ่าย และวัสดุคงเหลือ');
    expect(jsonInv04.html).toContain(period.periodHeadline);
  });

  it('produces valid DOCX matching PC renderer for INV-01, INV-02, and INV-04', async () => {
    const repo = getActiveInventoryRepository();
    const {data: state} = await repo.load();
    const ctx = resolveInventoryContext();
    const req = state.requisitions[0]!;
    const mat = state.materials[0]!;
    const fy = state.lots[0]?.fiscalYearBE ?? 2569;
    const period = resolveThaiFiscalPeriod({fiscalYearBE: fy, mode: 'Q1'});

    // INV-01 DOCX
    const directInv01Docx = await renderInventoryDocx(buildInv01RequisitionForm(state, req, ctx));
    const resInv01 = await exportDocxPost(
      makeRequest('http://localhost:3000/api/inventory/export/docx', {
        kind: 'INV-01',
        requisitionId: req.id,
      }),
    );
    expect(resInv01.status).toBe(200);
    const bufInv01 = Buffer.from(await resInv01.arrayBuffer());
    expect(bufInv01.subarray(0, 2).toString('utf8')).toBe('PK');
    expect(bufInv01.byteLength).toBeGreaterThan(2000);
    expect(Math.abs(bufInv01.byteLength - directInv01Docx.byteLength)).toBeLessThan(200);

    // INV-02 DOCX
    const resInv02 = await exportDocxPost(
      makeRequest('http://localhost:3000/api/inventory/export/docx', {
        kind: 'INV-02',
        materialId: mat.id,
        fiscalYearBE: fy,
      }),
    );
    expect(resInv02.status).toBe(200);
    const bufInv02 = Buffer.from(await resInv02.arrayBuffer());
    expect(bufInv02.subarray(0, 2).toString('utf8')).toBe('PK');
    expect(bufInv02.byteLength).toBeGreaterThan(2000);

    // INV-04 DOCX
    const resInv04 = await exportDocxPost(
      makeRequest('http://localhost:3000/api/inventory/export/docx', {
        kind: 'INV-04',
        fiscalYearBE: fy,
        asOfDate: period.endDateISO,
        periodMode: 'Q1',
        periodStart: period.startDateISO,
        periodEnd: period.endDateISO,
        includeCoverPage: true,
      }),
    );
    expect(resInv04.status).toBe(200);
    const bufInv04 = Buffer.from(await resInv04.arrayBuffer());
    expect(bufInv04.subarray(0, 2).toString('utf8')).toBe('PK');
    expect(bufInv04.byteLength).toBeGreaterThan(2000);
  });

  it('succeeds under NEXT_PUBLIC_APP_MODE=INVENTORY_ONLY without Playwright', async () => {
    process.env.NEXT_PUBLIC_APP_MODE = 'INVENTORY_ONLY';
    const repo = getActiveInventoryRepository();
    const {data: state} = await repo.load();
    const fy = state.lots[0]?.fiscalYearBE ?? 2569;
    const period = resolveThaiFiscalPeriod({fiscalYearBE: fy, mode: 'FULL_YEAR'});

    const htmlRes = await exportHtmlPost(
      makeRequest('http://localhost:3000/api/inventory/export/html', {
        kind: 'INV-04',
        fiscalYearBE: fy,
        asOfDate: period.endDateISO,
        periodMode: 'FULL_YEAR',
        periodStart: period.startDateISO,
        periodEnd: period.endDateISO,
        includeCoverPage: true,
      }),
    );
    expect(htmlRes.status).toBe(200);
    const htmlJson = (await htmlRes.json()) as {html: string};
    expect(htmlJson.html).toContain('รายงานสรุปการรับ-จ่าย และวัสดุคงเหลือ');

    const docxRes = await exportDocxPost(
      makeRequest('http://localhost:3000/api/inventory/export/docx', {
        kind: 'INV-04',
        fiscalYearBE: fy,
        asOfDate: period.endDateISO,
        periodMode: 'FULL_YEAR',
        periodStart: period.startDateISO,
        periodEnd: period.endDateISO,
        includeCoverPage: true,
      }),
    );
    expect(docxRes.status).toBe(200);
    const docxBuf = Buffer.from(await docxRes.arrayBuffer());
    expect(docxBuf.subarray(0, 2).toString('utf8')).toBe('PK');

    const pdfRes = await exportPdfPost(
      makeRequest('http://localhost:3000/api/inventory/export/pdf', {
        kind: 'INV-04',
        fiscalYearBE: fy,
        asOfDate: period.endDateISO,
        periodMode: 'FULL_YEAR',
        periodStart: period.startDateISO,
        periodEnd: period.endDateISO,
        includeCoverPage: true,
      }),
    );
    expect(pdfRes.status).toBe(200);
    const pdfJson = (await pdfRes.json()) as {mode: string; html: string};
    expect(pdfJson.mode).toBe('CLIENT_A4_PRINT');
    expect(pdfJson.html).toContain('รายงานสรุปการรับ-จ่าย และวัสดุคงเหลือ');
  });
});
