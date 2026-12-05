import 'server-only';
import {PDFDocument} from 'pdf-lib';
import {withProcurementPage} from '../../../procurement/exporters/pdf/browser-pool';
import {normalizeThaiCMaps} from '../../../procurement/exporters/pdf/thai-cmap';
import type {InventoryFormIR} from '../ir';
import {loadInventoryPrintAssets, renderInventoryHtml} from './render-inv-html';

export interface InventoryPdfResult {
  pdfBytes: Buffer;
  pageCount: number;
}

function combineInventoryHtmlPages(htmlDocs: readonly string[]): string {
  if (htmlDocs.length === 1) return htmlDocs[0]!;
  const first = htmlDocs[0]!;
  const headMatch = first.match(/<head[\s\S]*?<\/head>/i);
  const headHtml = headMatch ? headMatch[0] : '<head><meta charset="utf-8"></head>';
  const bodies = htmlDocs.map((doc, idx) => {
    const m = doc.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    const inner = m ? m[1] : doc;
    return idx === 0
      ? `<div class="inv-binder-page">${inner}</div>`
      : `<div class="inv-binder-page" style="page-break-before: always; break-before: page;">${inner}</div>`;
  });
  return `<!DOCTYPE html><html lang="th">${headHtml}<body>${bodies.join('\n')}</body></html>`;
}

function isFormLandscape(form: InventoryFormIR): boolean {
  return (form.formCode === 'INV-02' && !!form.landscape) || form.formCode === 'MATERIAL_STOCK_CARD';
}

export async function renderInventoryPdf(form: InventoryFormIR): Promise<InventoryPdfResult> {
  const assets = loadInventoryPrintAssets();
  const html = renderInventoryHtml(form, assets);
  const isLandscape = isFormLandscape(form);

  return withProcurementPage(async page => {
    await page.setContent(html, {waitUntil: 'load'});
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all(Array.from(document.images).map(img => img.decode().catch(() => {})));
    });
    const raw = await page.pdf({
      format: 'A4',
      landscape: isLandscape,
      printBackground: true,
      preferCSSPageSize: true,
    });
    const pdf = await PDFDocument.load(raw);
    normalizeThaiCMaps(pdf);
    const pdfBytes = Buffer.from(await pdf.save());
    return {pdfBytes, pageCount: pdf.getPageCount()};
  });
}

/**
 * High-speed multi-form PDF binder:
 * Batches consecutive same-orientation forms (e.g., all INV-01 pages) into a SINGLE
 * Chromium print pass + single font load, cutting 20-page binder time by ~10-20x.
 */
export async function mergeInventoryPdfs(forms: readonly InventoryFormIR[]): Promise<InventoryPdfResult> {
  if (!forms.length) throw new Error('ไม่มีเอกสารสำหรับส่งออก PDF');
  if (forms.length === 1) return renderInventoryPdf(forms[0]!);

  const assets = loadInventoryPrintAssets();

  // Group consecutive forms with identical page orientation into single-pass HTML batches
  const batches: Array<{isLandscape: boolean; htmlDocs: string[]}> = [];
  for (const form of forms) {
    const landscape = isFormLandscape(form);
    const html = renderInventoryHtml(form, assets);
    const last = batches.at(-1);
    if (last && last.isLandscape === landscape) {
      last.htmlDocs.push(html);
    } else {
      batches.push({isLandscape: landscape, htmlDocs: [html]});
    }
  }

  return withProcurementPage(async page => {
    // Fast path: all forms share one orientation (e.g., INV-01_BINDER) -> 1 Chromium pass total!
    if (batches.length === 1) {
      const batch = batches[0]!;
      const combinedHtml = combineInventoryHtmlPages(batch.htmlDocs);
      await page.setContent(combinedHtml, {waitUntil: 'load'});
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all(Array.from(document.images).map(img => img.decode().catch(() => {})));
      });
      const raw = await page.pdf({
        format: 'A4',
        landscape: batch.isLandscape,
        printBackground: true,
        preferCSSPageSize: true,
      });
      const pdf = await PDFDocument.load(raw);
      normalizeThaiCMaps(pdf);
      const pdfBytes = Buffer.from(await pdf.save());
      return {pdfBytes, pageCount: pdf.getPageCount()};
    }

    // Mixed orientation path (e.g., Portrait INV-05 + Landscape INV-02): reuse 1 page & normalize once
    const binder = await PDFDocument.create();
    for (const batch of batches) {
      const combinedHtml = combineInventoryHtmlPages(batch.htmlDocs);
      await page.setContent(combinedHtml, {waitUntil: 'load'});
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all(Array.from(document.images).map(img => img.decode().catch(() => {})));
      });
      const raw = await page.pdf({
        format: 'A4',
        landscape: batch.isLandscape,
        printBackground: true,
        preferCSSPageSize: true,
      });
      const part = await PDFDocument.load(raw);
      for (const copied of await binder.copyPages(part, part.getPageIndices())) {
        binder.addPage(copied);
      }
    }
    normalizeThaiCMaps(binder);
    return {pdfBytes: Buffer.from(await binder.save()), pageCount: binder.getPageCount()};
  });
}
