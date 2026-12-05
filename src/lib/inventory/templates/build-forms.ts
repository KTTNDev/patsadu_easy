import {formatThaiDate, toThaiBahtText, toThaiDigits} from '../../procurement/formatting';
import {defaultAgency} from '../../procurement/presets/default-agency';
import type {AgencyConfig, Person, SignatoryChain} from '../../procurement/types';
import {effectiveReceiverName, getMaterialStockTotals, round2, roundQty, sortLotsFifo} from '../fifo-engine';
import {resolveThaiFiscalPeriod, type ReportPeriodMode} from '../fiscal-period';
import {OptWsAgencyMetaSchema} from '../schema';
import {
  buildAnnualAudit213Report,
  buildFiscalYearSummary,
  buildMaterialStockCard,
  type StockCardRowViewModel,
  type StockCardTotals,
} from '../reports';
import {THAI_MONTHS_SHORT} from '../../procurement/workspace/tracker';
import type {
  AssetCondition,
  AssetLoan,
  InventoryDomainState,
  MaterialItem,
  OptWsAgencyMeta,
  Requisition,
  StockLedgerEntry,
} from '../types';
import type {
  Inv01RequisitionForm,
  Inv02StockCardForm,
  Inv02StockCardPage,
  Inv03AssetLoanForm,
  Inv04CutOffSummaryForm,
  Inv05AnnualAudit213Form,
  InvReportCoverPage,
  InvSignaturePerson,
  InvTableRow,
  MaterialStockCardForm,
  MaterialStockCardPage,
  OptWsRemainingForm,
} from './ir';

export interface InventoryFormContext {
  agency?: AgencyConfig;
  signatories?: Partial<SignatoryChain>;
}

const DEFAULT_SIGNATORIES: SignatoryChain = {
  procurementOfficer: {
    id: 'officer',
    fullName: 'นางสาววีนัส ลิมปนะวิทย์',
    position: 'ผู้ช่วยเจ้าพนักงานธุรการ',
  },
  divisionDirector: {
    id: 'director',
    fullName: 'นางกุลวดี ส่งแสง',
    position: 'ผู้อำนวยการกองสวัสดิการสังคม',
  },
  municipalClerk: {
    id: 'clerk',
    fullName: 'นายชัยณิวัฒน์ สายสุวรรณ์',
    position: 'รองปลัดเทศบาล',
    actingLine: 'ปฏิบัติราชการแทน',
    actingTarget: 'ปลัดเทศบาลตำบลฉลอง',
  },
  mayor: {
    id: 'mayor',
    fullName: 'นายชัยรัตน์ ตันทวีวงศ์',
    position: 'รองนายกเทศมนตรี',
    actingLine: 'ปฏิบัติราชการแทน',
    actingTarget: 'นายกเทศมนตรีตำบลฉลอง',
  },
};

function resolveAgency(ctx?: InventoryFormContext): AgencyConfig {
  return ctx?.agency ?? defaultAgency;
}

function resolveSignatories(ctx?: InventoryFormContext): SignatoryChain {
  return {
    procurementOfficer: ctx?.signatories?.procurementOfficer ?? DEFAULT_SIGNATORIES.procurementOfficer,
    divisionDirector: ctx?.signatories?.divisionDirector ?? DEFAULT_SIGNATORIES.divisionDirector,
    municipalClerk: ctx?.signatories?.municipalClerk ?? DEFAULT_SIGNATORIES.municipalClerk,
    mayor: ctx?.signatories?.mayor ?? DEFAULT_SIGNATORIES.mayor,
  };
}

function personPositionLines(person: Person): string[] {
  const lines = [person.position];
  if (person.actingLine && person.actingTarget) {
    lines.push(`${person.actingLine} ${person.actingTarget}`);
  } else if (person.actingLine) {
    lines.push(person.actingLine);
  }
  return lines.map(line => toThaiDigits(line)).filter(Boolean);
}

function toSig(roleLabel: string, person: Person): InvSignaturePerson {
  return {
    roleLabel,
    fullName: toThaiDigits(person.fullName),
    positionLines: personPositionLines(person),
  };
}

/** Converts all digits to Thai ๐-๙; strips Arabic digits completely. */
export const thaiText = (value: string | number): string => toThaiDigits(String(value));

export function thaiQty(value: number): string {
  const rounded = roundQty(value);
  const str = Number.isInteger(rounded)
    ? rounded.toLocaleString('en-US')
    : rounded.toLocaleString('en-US', {maximumFractionDigits: 2});
  return toThaiDigits(str);
}

export function thaiMoney(value: number): string {
  const str = round2(value).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return toThaiDigits(str);
}

/** Short official Thai date in Thai digits e.g. "๑ ต.ค. ๖๘", "๑๒ ม.ค. ๖๙". */
export function formatThaiCompactStockDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return toThaiDigits(iso);
  const yearShort = String(y + 543).slice(-2);
  return toThaiDigits(`${d} ${THAI_MONTHS_SHORT[m - 1]} ${yearShort}`);
}

function agencyDistrictLine(agency: AgencyConfig): string {
  if (agency.deliveryAddressFull.includes('อำเภอเมืองภูเก็ต') || agency.deliveryAddressFull.includes('อ.เมืองภูเก็ต')) {
    return 'อำเภอเมืองภูเก็ต จังหวัดภูเก็ต';
  }
  return thaiText(agency.externalAddressLine);
}

/**
 * Form INV-01: ใบเบิกวัสดุ (Exact Chalong 5-Column Layout)
 * Columns: ลำดับ (8%) | รายการ (42%) | จำนวน (14%) | คงเหลือ (14%) | หมายเหตุ (22%)
 */
export function buildInv01RequisitionForm(
  state: InventoryDomainState,
  requisition: Requisition,
  ctx?: InventoryFormContext,
): Inv01RequisitionForm {
  const agency = resolveAgency(ctx);
  const sigs = resolveSignatories(ctx);
  const materialsById = new Map(state.materials.map(m => [m.id, m]));
  const lotsById = new Map(state.lots.map(l => [l.id, l]));

  const bodyRows: InvTableRow[] = [];
  let rowIndex = 0;

  for (const line of requisition.lines) {
    const material = materialsById.get(line.materialId);
    const matName = material ? material.name : line.materialId;
    const matSpec = material?.specification?.trim() ? ` (${material.specification.trim()})` : '';
    const unit = material?.unit ?? 'หน่วย';

    if (line.allocations.length <= 1) {
      rowIndex += 1;
      const alloc = line.allocations[0];
      const lot = alloc ? lotsById.get(alloc.lotId) : undefined;
      const qty = alloc ? alloc.allocatedQty : line.approvedQty || line.requestedQty;
      const refText = alloc
        ? lot?.sourceType === 'OPENING_BALANCE'
          ? `ยอดยกมา${alloc.referenceDocNo ? ` ${alloc.referenceDocNo}` : ''}`
          : alloc.referenceDocNo || lot?.sourceLabel || ''
        : '';
      const remark =
        line.remarkOverride?.trim() ||
        (alloc ? `ราคา ${thaiMoney(alloc.unitPrice)} บ.${refText ? ` (${thaiText(refText)})` : ''}` : '');

      const fallbackBalance = getMaterialStockTotals(state.lots, line.materialId).remainingQty;
      const balanceDisplay =
        alloc && typeof alloc.balanceAfterThisSplit === 'number'
          ? `${thaiQty(alloc.balanceAfterThisSplit)} ${thaiText(unit)}`
          : `${thaiQty(fallbackBalance)} ${thaiText(unit)}`;

      bodyRows.push({
        cells: [
          {text: thaiQty(rowIndex), align: 'center'},
          {text: thaiText(`${matName}${matSpec}`), align: 'left'},
          {text: `${thaiQty(qty)} ${thaiText(unit)}`, align: 'center'},
          {text: balanceDisplay, align: 'center'},
          {text: thaiText(remark), align: 'left'},
        ],
      });
    } else {
      // Multi-lot FIFO split: render 1 row per price lot so FIFO cost & running balance are 100% transparent.
      line.allocations.forEach((alloc, splitIdx) => {
        rowIndex += 1;
        const lot = lotsById.get(alloc.lotId);
        const refText =
          lot?.sourceType === 'OPENING_BALANCE'
            ? `ยอดยกมา${alloc.referenceDocNo ? ` ${alloc.referenceDocNo}` : ''}`
            : alloc.referenceDocNo || lot?.sourceLabel || '';
        const remark =
          line.remarkOverride?.trim() && splitIdx === 0
            ? `${line.remarkOverride.trim()} · ราคา ${thaiMoney(alloc.unitPrice)} บ. (${thaiText(refText)})`
            : `ราคา ${thaiMoney(alloc.unitPrice)} บ.${refText ? ` (${thaiText(refText)})` : ''}`;

        bodyRows.push({
          cells: [
            {text: thaiQty(rowIndex), align: 'center'},
            {text: thaiText(`${matName}${matSpec}`), align: 'left'},
            {text: `${thaiQty(alloc.allocatedQty)} ${thaiText(unit)}`, align: 'center'},
            {text: `${thaiQty(alloc.balanceAfterThisSplit)} ${thaiText(unit)}`, align: 'center'},
            {text: thaiText(remark), align: 'left'},
          ],
        });
      });
    }
  }

  // Pad to minimum 8 visual rows when single-page so voucher looks crisp and balanced.
  const minRows = 8;
  while (bodyRows.length < minRows) {
    bodyRows.push({
      isFiller: true,
      cells: [
        {text: '', align: 'center'},
        {text: '', align: 'left'},
        {text: '', align: 'center'},
        {text: '', align: 'center'},
        {text: '', align: 'left'},
      ],
    });
  }

  const receiverName = effectiveReceiverName(requisition);
  const runningNo = thaiText(`${requisition.requisitionRunningNo}/${requisition.fiscalYearBE}`);
  const requesterPositionText = requisition.requesterPosition?.trim() ?? '';
  const sameAsRequester =
    !requisition.receiverName?.trim() ||
    requisition.receiverName.trim() === requisition.requesterName.trim();
  const matchedReceiverStaff = !sameAsRequester
    ? (state.staffDirectory ?? []).find(
        s =>
          (requisition.receiverId && s.id === requisition.receiverId) ||
          s.fullName.trim() === receiverName.trim(),
      )
    : undefined;
  const receiverPositionText =
    requisition.receiverPosition?.trim() ||
    (sameAsRequester ? requesterPositionText : matchedReceiverStaff?.position?.trim() ?? '');

  return {
    formCode: 'INV-01',
    title: 'ใบเบิกวัสดุ',
    requisitionNoDisplay: `เลขที่ใบเบิกพัสดุ ${runningNo}`,
    agencyOfficeTitle: thaiText(agency.officeTitle),
    agencyLocationLine: agencyDistrictLine(agency),
    requestDateDisplay: `วันที่ ${formatThaiDate(requisition.requestDate)}`,
    requesterLine: `ข้าพเจ้า ${thaiText(requisition.requesterName)} ตำแหน่ง ${thaiText(requisition.requesterPosition)}`,
    purposeCertification: thaiText(
      `ขอเบิกวัสดุตามรายการข้างล่างนี้${requisition.purpose ? requisition.purpose : `เพื่อใช้ในการปฏิบัติราชการ งาน${agency.divisionName} ${agency.municipalityName}`} และขอรับรองว่าได้นำไปใช้ในราชการด้วยความสัตย์จริง`,
    ),
    table: {
      columnWidthsPct: [8, 42, 14, 14, 22],
      headerRows: [
        [
          {text: 'ลำดับ', align: 'center', bold: true},
          {text: 'รายการ', align: 'center', bold: true},
          {text: 'จำนวน', align: 'center', bold: true},
          {text: 'คงเหลือ', align: 'center', bold: true},
          {text: 'หมายเหตุ', align: 'center', bold: true},
        ],
      ],
      bodyRows,
      fontPt: 15,
    },
    signatures: {
      requester: {
        roleLabel: 'ผู้เบิก',
        fullName: thaiText(requisition.requesterName),
        positionLines: requesterPositionText ? [thaiText(requesterPositionText)] : [],
      },
      approver: toSig('ผู้อนุมัติ', sigs.divisionDirector),
      issuer: (() => {
        const customName =
          requisition.issuerName?.trim() ||
          state.reportSettings?.defaultIssuerName?.trim();
        const customPos =
          requisition.issuerPosition?.trim() ||
          state.reportSettings?.defaultIssuerPosition?.trim();
        if (customName) {
          return {
            roleLabel: 'ผู้จ่ายวัสดุ',
            fullName: thaiText(customName),
            positionLines: customPos ? [thaiText(customPos)] : [],
          };
        }
        return toSig('ผู้จ่ายวัสดุ', sigs.procurementOfficer);
      })(),
      receiver: {
        roleLabel: 'ผู้รับของ',
        fullName: thaiText(receiverName),
        positionLines: receiverPositionText ? [thaiText(receiverPositionText)] : [],
      },
    },
  };
}

function buildStockCardRows(
  rowsModel: readonly StockCardRowViewModel[],
  totals?: StockCardTotals,
  padToRows = 0,
): InvTableRow[] {
  const rows: InvTableRow[] = rowsModel.map(entry => ({
    cells: [
      {text: entry.entryDateTh, align: 'center'},
      {
        text: thaiText(
          entry.lotSplitLabel
            ? `${entry.partyDescription} ${entry.lotSplitLabel}`
            : entry.partyDescription,
        ),
        align: 'left',
      },
      {text: thaiText(entry.docNo || '-'), align: 'center'},
      {text: thaiMoney(entry.unitPrice), align: 'right'},
      {text: entry.inQty > 0 ? thaiQty(entry.inQty) : '-', align: 'right'},
      {text: entry.inQty > 0 ? thaiMoney(entry.inAmount) : '-', align: 'right'},
      {text: entry.outQty > 0 ? thaiQty(entry.outQty) : '-', align: 'right'},
      {text: entry.outQty > 0 ? thaiMoney(entry.outAmount) : '-', align: 'right'},
      {text: thaiQty(entry.balanceQty), align: 'right', bold: true},
      {text: thaiMoney(entry.balanceAmount), align: 'right', bold: true},
      {text: thaiText(entry.accountingNote), align: 'left'},
    ],
  }));

  while (rows.length < padToRows) {
    rows.push({
      isFiller: true,
      cells: Array.from({length: 11}, () => ({text: ''})),
    });
  }

  if (totals) {
    rows.push({
      isGrandTotal: true,
      cells: [
        {text: 'รวมทั้งสิ้น', align: 'right', bold: true, colSpan: 4},
        {text: thaiQty(totals.totalInQty), align: 'right', bold: true},
        {text: thaiMoney(totals.totalInAmount), align: 'right', bold: true},
        {text: thaiQty(totals.totalOutQty), align: 'right', bold: true},
        {text: thaiMoney(totals.totalOutAmount), align: 'right', bold: true},
        {text: thaiQty(totals.closingQty), align: 'right', bold: true},
        {text: thaiMoney(totals.closingAmount), align: 'right', bold: true},
        {text: '', align: 'left', bold: true},
      ],
    });
  }

  return rows;
}

function buildStockCardPage(
  material: MaterialItem,
  rowsModel: readonly StockCardRowViewModel[],
  totals: StockCardTotals | undefined,
  pageNo: number,
  sheetNo: number,
  agency: AgencyConfig,
  padSingleSheet: boolean,
): Inv02StockCardPage {
  return {
    pageNoDisplay: thaiQty(pageNo),
    ledgerSeqNoDisplay: thaiQty(material.ledgerSeqNo),
    sheetNoDisplay: thaiQty(sheetNo),
    municipalityName: thaiText(agency.municipalityName),
    headerFields: {
      name: thaiText(material.name),
      specification: thaiText(material.specification.trim() || '-'),
      storageLocation: thaiText(material.storageLocation || agency.divisionName),
      categoryType: thaiText(material.categoryType),
      code: thaiText(material.code.trim() || '-'),
      unit: thaiText(material.unit),
      maxStock: material.maxStockQty === null ? '-' : thaiQty(material.maxStockQty),
      minStock: thaiQty(material.minStockQty),
    },
    table: {
      columnWidthsPct: [10.5, 16.5, 10, 8, 6, 8.5, 6, 8.5, 6, 9, 11],
      headerRows: [
        [
          {text: 'วัน เดือน ปี', align: 'center', bold: true, rowSpan: 2},
          {text: 'รับจาก/จ่ายให้', align: 'center', bold: true, rowSpan: 2},
          {text: 'เลขที่เอกสาร', align: 'center', bold: true, rowSpan: 2},
          {text: 'ราคาต่อหน่วย', align: 'center', bold: true, rowSpan: 2},
          {text: 'รับ', align: 'center', bold: true, colSpan: 2},
          {text: 'จ่าย (เบิก)', align: 'center', bold: true, colSpan: 2},
          {text: 'คงเหลือ', align: 'center', bold: true, colSpan: 2},
          {text: 'หมายเหตุ', align: 'center', bold: true, rowSpan: 2},
        ],
        [
          {text: 'จำนวน', align: 'center', bold: true},
          {text: 'จำนวนเงิน', align: 'center', bold: true},
          {text: 'จำนวน', align: 'center', bold: true},
          {text: 'จำนวนเงิน', align: 'center', bold: true},
          {text: 'จำนวน', align: 'center', bold: true},
          {text: 'จำนวนเงิน', align: 'center', bold: true},
        ],
      ],
      bodyRows: buildStockCardRows(rowsModel, totals, padSingleSheet ? 8 : 0),
      fontPt: 13.5,
      compact: true,
    },
  };
}

function buildInventoryReportCoverPage(params: {
  reportTitle: string;
  state: InventoryDomainState;
  fiscalYearBE: number;
  periodMode?: ReportPeriodMode;
  periodStart?: string;
  periodEnd?: string;
  agency: AgencyConfig;
  sigs: SignatoryChain;
}): InvReportCoverPage {
  const mode: ReportPeriodMode =
    params.periodMode ??
    (params.periodStart || params.periodEnd ? 'CUSTOM' : 'FULL_YEAR');
  const resolved = resolveThaiFiscalPeriod({
    mode,
    fiscalYearBE: params.fiscalYearBE,
    startDate: params.periodStart,
    endDate: params.periodEnd,
  });

  const summary = buildFiscalYearSummary(params.state, resolved.fiscalYearBE, {
    periodLabel: resolved.periodHeadline,
    periodStart: mode === 'FULL_YEAR' ? undefined : resolved.startDateISO,
    periodEnd: mode === 'FULL_YEAR' ? undefined : resolved.endDateISO,
  });

  const activeItemCount = summary.items.filter(
    i => i.openingQty > 0 || i.totalInQty > 0 || i.totalOutQty > 0 || i.closingQty > 0,
  ).length;

  return {
    reportTitle: thaiText(params.reportTitle),
    fiscalYearHeadline: resolved.fiscalYearHeadline,
    periodHeadline: resolved.periodHeadline,
    exactDateRangeLine: resolved.exactDateRangeLine,
    agencyLine: thaiText(`${params.agency.divisionName} ${params.agency.municipalityName}`),
    summaryRows: [
      {
        label: 'ยอดยกมาต้นงวด',
        detail: `${thaiQty(activeItemCount)} รายการ (${thaiQty(summary.totals.openingQty)} หน่วย)`,
        amountDisplay: `${thaiMoney(summary.totals.openingAmount)} บาท`,
      },
      {
        label: 'รับเข้าคลังระหว่างงวด',
        detail: `${thaiQty(summary.totals.totalInQty)} หน่วย`,
        amountDisplay: `${thaiMoney(summary.totals.totalInAmount)} บาท`,
      },
      {
        label: 'เบิกจ่ายใช้ไประหว่างงวด',
        detail: `${thaiQty(summary.totals.totalOutQty)} หน่วย`,
        amountDisplay: `${thaiMoney(summary.totals.totalOutAmount)} บาท`,
      },
      {
        label: 'คงเหลือยกไป ณ วันสิ้นงวด',
        detail: `${thaiQty(summary.totals.closingQty)} หน่วย`,
        amountDisplay: `${thaiMoney(summary.totals.closingAmount)} บาท`,
        isTotal: true,
      },
    ],
    signatures: [
      toSig('ผู้จัดทำรายงาน', params.sigs.procurementOfficer),
      toSig('ผู้ตรวจสอบ / หัวหน้าส่วนราชการ', params.sigs.divisionDirector),
    ],
  };
}

/**
 * Form INV-02: บัญชีวัสดุ (Phase 13 11-Column Valuation Layout with Summary Footer + Phase 14 Cover Page)
 * Pass `materialId` for a single material OR omit `materialId` for the Full Division Stock Card Binder.
 */
export function buildInv02StockCardForm(
  state: InventoryDomainState,
  fiscalYearBE: number,
  options: {
    materialId?: string;
    landscape?: boolean;
    rowsPerSheet?: number;
    periodMode?: ReportPeriodMode;
    periodStart?: string;
    periodEnd?: string;
    includeCoverPage?: boolean;
  } = {},
  ctx?: InventoryFormContext,
): Inv02StockCardForm {
  const agency = resolveAgency(ctx);
  const sigs = resolveSignatories(ctx);
  const targets = options.materialId
    ? state.materials.filter(m => m.id === options.materialId)
    : [...state.materials].sort((a, b) => a.ledgerSeqNo - b.ledgerSeqNo || a.id.localeCompare(b.id));

  if (!targets.length) {
    throw new Error(options.materialId ? `ไม่พบรายการวัสดุรหัส ${options.materialId}` : 'ยังไม่มีรายการวัสดุในคลัง');
  }

  const cards: Inv02StockCardPage[] = [];
  let runningPageNo = 0;

  for (const material of targets) {
    const cardModel = buildMaterialStockCard(state, material.id, {fiscalYearBE});
    if (options.rowsPerSheet && options.rowsPerSheet > 0) {
      const totalSheets = Math.max(1, Math.ceil(cardModel.rows.length / options.rowsPerSheet));
      for (let idx = 0; idx < totalSheets; idx++) {
        runningPageNo += 1;
        const slice = cardModel.rows.slice(idx * options.rowsPerSheet, (idx + 1) * options.rowsPerSheet);
        const isLastSheet = idx === totalSheets - 1;
        cards.push(
          buildStockCardPage(
            material,
            slice,
            isLastSheet ? cardModel.totals : undefined,
            runningPageNo,
            idx + 1,
            agency,
            totalSheets === 1,
          ),
        );
      }
    } else {
      // Single continuous table per material so CSS thead & DOCX w:tblHeader repeat naturally across pages!
      runningPageNo += 1;
      cards.push(
        buildStockCardPage(
          material,
          cardModel.rows,
          cardModel.totals,
          runningPageNo,
          1,
          agency,
          cardModel.rows.length < 8,
        ),
      );
    }
  }

  const shouldIncludeCover = options.includeCoverPage ?? !options.materialId;
  const coverPage = shouldIncludeCover
    ? buildInventoryReportCoverPage({
        reportTitle: 'บัญชีวัสดุประจำงวด',
        state,
        fiscalYearBE,
        periodMode: options.periodMode,
        periodStart: options.periodStart,
        periodEnd: options.periodEnd,
        agency,
        sigs,
      })
    : undefined;

  return {
    formCode: 'INV-02',
    title: 'บัญชีวัสดุ',
    landscape: options.landscape ?? true,
    coverPage,
    cards,
  };
}

/**
 * Form INV-03: ใบยืม-คืนครุภัณฑ์ (Equipment Loan & Return Form)
 */
export function buildInv03AssetLoanForm(
  state: InventoryDomainState,
  loan: AssetLoan,
  ctx?: InventoryFormContext,
): Inv03AssetLoanForm {
  const agency = resolveAgency(ctx);
  const sigs = resolveSignatories(ctx);
  const asset = state.assets.find(a => a.id === loan.assetId);
  const assetCode = asset?.assetCode ?? loan.assetId;
  const assetLabel = asset ? `${asset.name}${asset.brandModel ? ` (${asset.brandModel})` : ''}` : loan.assetId;

  const bodyRows: InvTableRow[] = [
    {
      cells: [
        {text: thaiQty(1), align: 'center'},
        {text: thaiText(assetCode), align: 'center'},
        {text: thaiText(assetLabel), align: 'left'},
        {text: thaiText(loan.conditionBefore), align: 'center'},
        {text: formatThaiDate(loan.dueReturnDate), align: 'center'},
        {text: thaiText(asset?.note || '-'), align: 'left'},
      ],
    },
  ];

  return {
    formCode: 'INV-03',
    title: 'ใบยืมครุภัณฑ์',
    loanNoDisplay: thaiText(`เลขที่ ยค. ${loan.loanRunningNo}/${loan.fiscalYearBE}`),
    divisionHeader: thaiText(`${agency.divisionName} ${agency.municipalityName}`),
    loanDateDisplay: `วันที่ ${formatThaiDate(loan.loanDate)}`,
    borrowerInfoLines: [
      thaiText(`ผู้ยืม: ${loan.borrowerName}   ตำแหน่ง: ${loan.borrowerPosition}`),
      thaiText(`สังกัด: ${loan.borrowerDepartment}   วัตถุประสงค์การยืม: ${loan.purpose}`),
    ],
    table: {
      columnWidthsPct: [7, 19, 30, 15, 16, 13],
      headerRows: [
        [
          {text: 'ลำดับ', align: 'center', bold: true},
          {text: 'เลขครุภัณฑ์', align: 'center', bold: true},
          {text: 'รายการครุภัณฑ์ / ยี่ห้อ-รุ่น', align: 'center', bold: true},
          {text: 'สภาพก่อนยืม', align: 'center', bold: true},
          {text: 'กำหนดส่งคืน', align: 'center', bold: true},
          {text: 'หมายเหตุ', align: 'center', bold: true},
        ],
      ],
      bodyRows,
      fontPt: 15,
    },
    loanSignatures: [
      {roleLabel: 'ผู้ยืม', fullName: thaiText(loan.borrowerName), positionLines: [thaiText(loan.borrowerPosition)]},
      toSig('ผู้อนุญาตให้ยืม', sigs.divisionDirector),
      toSig('ผู้ส่งมอบ', sigs.procurementOfficer),
    ],
    returnSection: {
      actualReturnDateDisplay: loan.actualReturnDate
        ? `วันที่ส่งคืนจริง ${formatThaiDate(loan.actualReturnDate)}`
        : 'วันที่ส่งคืนจริง ................................................................',
      conditionAfterDisplay: loan.conditionAfter
        ? `สภาพหลังส่งคืน ${thaiText(loan.conditionAfter)}`
        : 'สภาพหลังส่งคืน ................................................................',
      returner: {roleLabel: 'ผู้ส่งคืน', fullName: thaiText(loan.borrowerName), positionLines: []},
      inspector: toSig('ผู้ตรวจรับคืน', sigs.procurementOfficer),
    },
  };
}

/**
 * Form INV-04: รายงานสรุปการรับ-จ่าย-คงเหลือวัสดุ (Grouped by Category 01–18)
 */
export function buildInv04CutOffSummaryForm(
  state: InventoryDomainState,
  fiscalYearBE: number,
  options: {
    asOfDate: string;
    periodLabel?: string;
    periodStart?: string;
    periodEnd?: string;
    periodMode?: ReportPeriodMode;
    includeCoverPage?: boolean;
  },
  ctx?: InventoryFormContext,
): Inv04CutOffSummaryForm {
  const agency = resolveAgency(ctx);
  const sigs = resolveSignatories(ctx);
  const resolvedPeriod = options.periodMode
    ? resolveThaiFiscalPeriod({
        mode: options.periodMode,
        fiscalYearBE,
        startDate: options.periodStart,
        endDate: options.periodEnd,
      })
    : null;
  const effectiveStart =
    options.periodStart ??
    (resolvedPeriod && resolvedPeriod.mode !== 'FULL_YEAR' ? resolvedPeriod.startDateISO : undefined);
  const effectiveEnd =
    options.periodEnd ??
    (resolvedPeriod && resolvedPeriod.mode !== 'FULL_YEAR' ? resolvedPeriod.endDateISO : undefined);
  const summary = buildFiscalYearSummary(state, fiscalYearBE, {
    periodLabel: options.periodLabel ?? resolvedPeriod?.periodHeadline,
    periodStart: effectiveStart,
    periodEnd: effectiveEnd,
  });

  // Group items by categoryCode (01..18)
  const grouped = new Map<string, typeof summary.items>();
  for (const item of summary.items) {
    const key = `${item.categoryCode} ${item.categoryType}`;
    const list = grouped.get(key) ?? [];
    list.push(item);
    grouped.set(key, list);
  }
  const sortedGroups = Array.from(grouped.entries()).sort(([a], [b]) => a.localeCompare(b));

  const bodyRows: InvTableRow[] = [];
  let seq = 0;

  for (const [groupTitle, items] of sortedGroups) {
    bodyRows.push({
      isSubtotal: true,
      cells: [
        {text: thaiText(`หมวด ${groupTitle}`), align: 'left', bold: true, colSpan: 11},
      ],
    });

    let gOpenQty = 0, gOpenAmt = 0, gInQty = 0, gInAmt = 0, gOutQty = 0, gOutAmt = 0, gCloseQty = 0, gCloseAmt = 0;
    for (const item of items) {
      seq += 1;
      gOpenQty = roundQty(gOpenQty + item.openingQty);
      gOpenAmt = round2(gOpenAmt + item.openingAmount);
      gInQty = roundQty(gInQty + item.totalInQty);
      gInAmt = round2(gInAmt + item.totalInAmount);
      gOutQty = roundQty(gOutQty + item.totalOutQty);
      gOutAmt = round2(gOutAmt + item.totalOutAmount);
      gCloseQty = roundQty(gCloseQty + item.closingQty);
      gCloseAmt = round2(gCloseAmt + item.closingAmount);

      bodyRows.push({
        cells: [
          {text: thaiQty(seq), align: 'center'},
          {text: thaiText(item.name), align: 'left'},
          {text: thaiText(item.unit), align: 'center'},
          {text: thaiQty(item.openingQty), align: 'right'},
          {text: thaiMoney(item.openingAmount), align: 'right'},
          {text: thaiQty(item.totalInQty), align: 'right'},
          {text: thaiMoney(item.totalInAmount), align: 'right'},
          {text: thaiQty(item.totalOutQty), align: 'right'},
          {text: thaiMoney(item.totalOutAmount), align: 'right'},
          {text: thaiQty(item.closingQty), align: 'right'},
          {text: thaiMoney(item.closingAmount), align: 'right'},
        ],
      });
    }

    bodyRows.push({
      isSubtotal: true,
      cells: [
        {text: thaiText(`รวมหมวด ${groupTitle}`), align: 'right', bold: true, colSpan: 3},
        {text: thaiQty(gOpenQty), align: 'right', bold: true},
        {text: thaiMoney(gOpenAmt), align: 'right', bold: true},
        {text: thaiQty(gInQty), align: 'right', bold: true},
        {text: thaiMoney(gInAmt), align: 'right', bold: true},
        {text: thaiQty(gOutQty), align: 'right', bold: true},
        {text: thaiMoney(gOutAmt), align: 'right', bold: true},
        {text: thaiQty(gCloseQty), align: 'right', bold: true},
        {text: thaiMoney(gCloseAmt), align: 'right', bold: true},
      ],
    });
  }

  bodyRows.push({
    isGrandTotal: true,
    cells: [
      {text: 'รวมทั้งสิ้น', align: 'right', bold: true, colSpan: 3},
      {text: thaiQty(summary.totals.openingQty), align: 'right', bold: true},
      {text: thaiMoney(summary.totals.openingAmount), align: 'right', bold: true},
      {text: thaiQty(summary.totals.totalInQty), align: 'right', bold: true},
      {text: thaiMoney(summary.totals.totalInAmount), align: 'right', bold: true},
      {text: thaiQty(summary.totals.totalOutQty), align: 'right', bold: true},
      {text: thaiMoney(summary.totals.totalOutAmount), align: 'right', bold: true},
      {text: thaiQty(summary.totals.closingQty), align: 'right', bold: true},
      {text: thaiMoney(summary.totals.closingAmount), align: 'right', bold: true},
    ],
  });

  const closingGrandTotalText = `(${toThaiBahtText(Math.max(0, summary.totals.closingAmount))})`;
  const shouldIncludeCover = options.includeCoverPage ?? true;
  const coverPage = shouldIncludeCover
    ? buildInventoryReportCoverPage({
        reportTitle: 'รายงานสรุปการรับ-จ่าย และวัสดุคงเหลือ (รายงานตัดพัสดุ)',
        state,
        fiscalYearBE,
        periodMode: options.periodMode,
        periodStart: effectiveStart,
        periodEnd: effectiveEnd,
        agency,
        sigs,
      })
    : undefined;

  const optMeta = resolveOptWsAgencyMeta(state, ctx);

  return {
    formCode: 'INV-04',
    title: 'รายงานสรุปการรับ-จ่าย และวัสดุคงเหลือ',
    topRightLabel: 'แบบ อปท. - วส.',
    headingLine1: thaiText(`รายงานสรุปการรับ-จ่าย และวัสดุคงเหลือ ประจำปีงบประมาณ พ.ศ. ${fiscalYearBE}`),
    headingLine2: thaiText(`ณ วันที่ ${formatThaiDate(options.asOfDate)}`),
    optWsHeader: {
      divisionName: thaiText(optMeta.divisionName),
      localOrgName: thaiText(optMeta.localOrgName),
      district: thaiText(optMeta.district),
      province: thaiText(optMeta.province),
      postalCode: thaiText(optMeta.postalCode),
      coordinatorName: thaiText(optMeta.coordinatorName),
      coordinatorPosition: thaiText(optMeta.coordinatorPosition),
      phone: thaiText(optMeta.phone),
      fax: thaiText(optMeta.fax),
    },
    coverPage,
    closingGrandTotalText,
    table: {
      columnWidthsPct: [5, 23, 6, 7, 9.5, 7, 9.5, 7, 9.5, 7, 9.5],
      headerRows: [
        [
          {text: 'ลำดับ', align: 'center', bold: true, rowSpan: 2},
          {text: 'รายการวัสดุ', align: 'center', bold: true, rowSpan: 2},
          {text: 'หน่วย', align: 'center', bold: true, rowSpan: 2},
          {text: 'ยอดยกมา', align: 'center', bold: true, colSpan: 2},
          {text: 'รับระหว่างงวด', align: 'center', bold: true, colSpan: 2},
          {text: 'เบิกจ่ายระหว่างงวด', align: 'center', bold: true, colSpan: 2},
          {text: 'คงเหลือสุทธิ', align: 'center', bold: true, colSpan: 2},
        ],
        [
          {text: 'จำนวน', align: 'center', bold: true},
          {text: 'ยอดเงิน', align: 'center', bold: true},
          {text: 'จำนวน', align: 'center', bold: true},
          {text: 'ยอดเงิน', align: 'center', bold: true},
          {text: 'จำนวน', align: 'center', bold: true},
          {text: 'ยอดเงิน', align: 'center', bold: true},
          {text: 'จำนวน', align: 'center', bold: true},
          {text: 'ยอดเงิน', align: 'center', bold: true},
        ],
      ],
      bodyRows,
      fontPt: 13.5,
      compact: true,
    },
    signatures: [
      toSig('ผู้จัดทำรายงาน', sigs.procurementOfficer),
      toSig('ผู้รับรองความถูกต้อง', sigs.divisionDirector),
    ],
    optWsSignatures: {
      preparer: {
        roleSuffix: 'ผู้จัดทำ',
        fullName: thaiText(optMeta.preparerName),
        positionLine: thaiText(optMeta.preparerPosition || 'เจ้าพนักงานธุรการ'),
      },
      financeDirector: {
        roleSuffix: '',
        fullName: thaiText(optMeta.financeDirectorName),
        positionLine: 'ผู้อำนวยการกองคลัง',
      },
      clerk: {
        roleSuffix: '',
        fullName: thaiText(optMeta.clerkName),
        positionLine: 'ปลัดองค์กรปกครองส่วนท้องถิ่น',
      },
      executive: {
        roleSuffix: '',
        fullName: thaiText(optMeta.executiveName),
        positionLine: 'ผู้บริหารองค์กรปกครองส่วนท้องถิ่น',
      },
    },
  };
}

const CONDITION_LABELS: Record<AssetCondition, string> = {
  GOOD: 'ใช้งานได้',
  DAMAGED_REPAIRABLE: 'ชำรุดรอซ่อม',
  UNSERVICEABLE_DISPOSE: 'เสื่อมสภาพขอจำหน่าย',
  MISSING: 'สูญหาย',
};

/**
 * Form INV-05: รายงานผลการตรวจสอบพัสดุประจำปี (ระเบียบฯ พ.ศ. ๒๕๖๐ ข้อ ๒๑๓)
 */
export function buildInv05AnnualAudit213Form(
  state: InventoryDomainState,
  fiscalYearBE: number,
  options: {auditDate?: string; docNo?: string; committeeName?: string; committeePosition?: string} = {},
  ctx?: InventoryFormContext,
): Inv05AnnualAudit213Form {
  const agency = resolveAgency(ctx);
  const sigs = resolveSignatories(ctx);
  const defaultAuditIso = `${fiscalYearBE - 543}-09-30`;
  const auditDate = options.auditDate ?? defaultAuditIso;
  const audit = buildAnnualAudit213Report(state, fiscalYearBE, auditDate);
  const t = audit.materialSummary.totals;

  const materialOverviewTable = {
    columnWidthsPct: [40, 20, 40],
    headerRows: [
      [
        {text: 'รายการสรุปวัสดุคงคลัง', align: 'center' as const, bold: true},
        {text: 'จำนวนรวม', align: 'center' as const, bold: true},
        {text: 'มูลค่ารวม (บาท)', align: 'center' as const, bold: true},
      ],
    ],
    bodyRows: [
      {cells: [{text: 'ยอดวัสดุยกมาต้นปีงบประมาณ', align: 'left' as const}, {text: thaiQty(t.openingQty), align: 'right' as const}, {text: thaiMoney(t.openingAmount), align: 'right' as const}]},
      {cells: [{text: 'รับวัสดุเข้าคลังระหว่างปีงบประมาณ', align: 'left' as const}, {text: thaiQty(t.totalInQty), align: 'right' as const}, {text: thaiMoney(t.totalInAmount), align: 'right' as const}]},
      {cells: [{text: 'จ่ายวัสดุใช้ไปในราชการระหว่างปี', align: 'left' as const}, {text: thaiQty(t.totalOutQty), align: 'right' as const}, {text: thaiMoney(t.totalOutAmount), align: 'right' as const}]},
      {
        isGrandTotal: true,
        cells: [
          {text: 'ยอดวัสดุคงเหลือยกไปปีงบประมาณถัดไป', align: 'left' as const, bold: true},
          {text: thaiQty(t.closingQty), align: 'right' as const, bold: true},
          {text: thaiMoney(t.closingAmount), align: 'right' as const, bold: true},
        ],
      },
    ],
    fontPt: 15,
  };

  const conditionOrder: AssetCondition[] = ['GOOD', 'DAMAGED_REPAIRABLE', 'UNSERVICEABLE_DISPOSE', 'MISSING'];
  const assetConditionTable = {
    columnWidthsPct: [10, 55, 15, 20],
    headerRows: [
      [
        {text: 'ลำดับ', align: 'center' as const, bold: true},
        {text: 'สภาพครุภัณฑ์ประจำกอง', align: 'center' as const, bold: true},
        {text: 'จำนวน (รายการ)', align: 'center' as const, bold: true},
        {text: 'มูลค่ารวม (บาท)', align: 'center' as const, bold: true},
      ],
    ],
    bodyRows: [
      ...conditionOrder.map((cond, idx) => {
        const subset = audit.assets.items.filter(a => a.condition === cond);
        const sum = round2(subset.reduce((s, a) => s + a.acquisitionCost, 0));
        return {
          cells: [
            {text: thaiQty(idx + 1), align: 'center' as const},
            {text: CONDITION_LABELS[cond], align: 'left' as const},
            {text: thaiQty(subset.length), align: 'right' as const},
            {text: thaiMoney(sum), align: 'right' as const},
          ],
        };
      }),
      {
        isGrandTotal: true,
        cells: [
          {text: 'รวมครุภัณฑ์ทั้งสิ้น', align: 'right' as const, bold: true, colSpan: 2},
          {text: thaiQty(audit.assets.totalCount), align: 'right' as const, bold: true},
          {text: thaiMoney(audit.assets.totalAcquisitionCost), align: 'right' as const, bold: true},
        ],
      },
    ],
    fontPt: 15,
  };

  const assetDetailRows: InvTableRow[] = audit.assets.items.length
    ? audit.assets.items.map((asset, idx) => ({
        cells: [
          {text: thaiQty(idx + 1), align: 'center'},
          {text: thaiText(asset.assetCode), align: 'center'},
          {text: thaiText(`${asset.name}${asset.brandModel ? ` (${asset.brandModel})` : ''}`), align: 'left'},
          {text: thaiMoney(asset.acquisitionCost), align: 'right'},
          {text: thaiText(asset.custodianName), align: 'left'},
          {text: CONDITION_LABELS[asset.condition], align: 'center'},
        ],
      }))
    : [{cells: [{text: 'ไม่มีรายการครุภัณฑ์คงเหลือในทะเบียน', align: 'center', colSpan: 6}]}];

  const assetDetailTable = {
    columnWidthsPct: [7, 20, 31, 14, 15, 13],
    headerRows: [
      [
        {text: 'ลำดับ', align: 'center' as const, bold: true},
        {text: 'เลขครุภัณฑ์', align: 'center' as const, bold: true},
        {text: 'รายการครุภัณฑ์', align: 'center' as const, bold: true},
        {text: 'มูลค่า (บาท)', align: 'center' as const, bold: true},
        {text: 'ผู้รับผิดชอบ', align: 'center' as const, bold: true},
        {text: 'สภาพ', align: 'center' as const, bold: true},
      ],
    ],
    bodyRows: assetDetailRows,
    fontPt: 14,
    compact: true,
  };

  const sep30Display = `๓๐ กันยายน พ.ศ. ${thaiText(fiscalYearBE)}`;

  return {
    formCode: 'INV-05',
    title: 'รายงานผลการตรวจสอบพัสดุประจำปี',
    memoHeader: {
      governmentUnit: thaiText(`${agency.sectionName} ${agency.divisionName} ${agency.municipalityName} โทร. ${agency.phoneDisplay}`),
      docNo: thaiText(options.docNo || `${agency.codes.internalMemoPrefix}/`),
      dateDisplay: formatThaiDate(auditDate),
      subject: thaiText(`รายงานผลการตรวจสอบพัสดุประจำปีงบประมาณ พ.ศ. ${fiscalYearBE}`),
      recipient: thaiText(`นายก${agency.municipalityName}`),
    },
    paragraphs: [
      thaiText(
        `ตามระเบียบกระทรวงการคลังว่าด้วยการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ. ๒๕๖๐ ข้อ ๒๑๓ กำหนดให้หัวหน้าหน่วยงานของรัฐแต่งตั้งผู้รับผิดชอบการตรวจสอบพัสดุ เพื่อตรวจสอบการรับจ่ายพัสดุในงวดหนึ่งปีที่ผ่านมา และตรวจนับพัสดุประเภทที่คงเหลืออยู่เพียงวันสิ้นงวดนั้น ณ วันที่ ${sep30Display}`,
      ),
      thaiText(
        `บัดนี้ ผู้ตรวจสอบพัสดุประจำ${agency.divisionName} ได้ดำเนินการตรวจสอบบัญชีวัสดุและทะเบียนครุภัณฑ์ประจำปีงบประมาณ พ.ศ. ${fiscalYearBE} ณ วันที่ ${sep30Display} เสร็จเรียบร้อยแล้ว มีวัสดุคงเหลือจำนวน ${audit.materialSummary.items.length} รายการ (มูลค่ารวม ${thaiMoney(t.closingAmount)} บาท · สถานะกระทบยอด${audit.materialSummary.allBalanced ? 'ถูกต้องตรงกันครบถ้วน' : 'พบรายการต้องตรวจสอบเพิ่มเติม'}) และครุภัณฑ์ประจำกองจำนวน ${audit.assets.totalCount} รายการ (มูลค่ารวม ${thaiMoney(audit.assets.totalAcquisitionCost)} บาท) รายละเอียดปรากฏตามตารางสรุปด้านล่างนี้`,
      ),
      'จึงเรียนมาเพื่อโปรดทราบ และพิจารณาสั่งการตามระเบียบฯ ต่อไป',
    ],
    materialOverviewTable,
    assetConditionTable,
    assetDetailTable,
    signatures: {
      committee: {
        roleLabel: 'ผู้ตรวจสอบพัสดุ / คณะกรรมการตรวจสอบพัสดุประจำปี',
        fullName: thaiText(options.committeeName || sigs.divisionDirector.fullName),
        positionLines: [thaiText(options.committeePosition || sigs.divisionDirector.position)],
      },
      clerk: toSig('ปลัดเทศบาล', sigs.municipalClerk),
      mayor: toSig('นายกเทศมนตรี', sigs.mayor),
    },
  };
}

/**
 * Resolves persistent OPT-WS / Stock Card agency & 4-signatory metadata by layering
 * saved `state.reportSettings` on top of Procurement Master / defaultAgency presets.
 */
export function resolveOptWsAgencyMeta(
  state: InventoryDomainState,
  ctx?: InventoryFormContext,
): OptWsAgencyMeta {
  const agency = resolveAgency(ctx);
  const sigs = resolveSignatories(ctx);
  const saved = state.reportSettings;
  const fallback: OptWsAgencyMeta = OptWsAgencyMetaSchema.parse({
    divisionName: agency.divisionName || 'กองสวัสดิการสังคม',
    localOrgName: agency.municipalityName || 'เทศบาลตำบลฉลอง',
    parentGovName: agency.municipalityName || 'เทศบาลตำบลฉลอง',
    district: 'เมืองภูเก็ต',
    province: 'ภูเก็ต',
    postalCode: '83130',
    coordinatorName: sigs.procurementOfficer.fullName,
    coordinatorPosition: sigs.procurementOfficer.position,
    phone: agency.phoneDisplay || '',
    fax: agency.fax || '',
    preparerName: sigs.procurementOfficer.fullName,
    preparerPosition: sigs.procurementOfficer.position,
    financeDirectorName: '',
    clerkName: sigs.municipalClerk.fullName,
    executiveName: sigs.mayor.fullName,
  });

  if (!saved) return fallback;
  return {
    divisionName: saved.divisionName || fallback.divisionName,
    localOrgName: saved.localOrgName || fallback.localOrgName,
    parentGovName: saved.parentGovName || fallback.parentGovName,
    district: saved.district || fallback.district,
    province: saved.province || fallback.province,
    postalCode: saved.postalCode || fallback.postalCode,
    coordinatorName: saved.coordinatorName || fallback.coordinatorName,
    coordinatorPosition: saved.coordinatorPosition || fallback.coordinatorPosition,
    phone: saved.phone || fallback.phone,
    fax: saved.fax || fallback.fax,
    preparerName: saved.preparerName || fallback.preparerName,
    preparerPosition: saved.preparerPosition || fallback.preparerPosition,
    financeDirectorName: saved.financeDirectorName || fallback.financeDirectorName,
    clerkName: saved.clerkName || fallback.clerkName,
    executiveName: saved.executiveName || fallback.executiveName,
    defaultIssuerName: saved.defaultIssuerName || fallback.defaultIssuerName,
    defaultIssuerPosition: saved.defaultIssuerPosition || fallback.defaultIssuerPosition,
  };
}

/**
 * Phase 19 Form 1: "แบบ อปท. - วส." (รายงานวัสดุคงเหลือ — A4 Portrait 210mm × 297mm)
 * Replays FIFO lots as of `asOfDate` and emits separate consecutive rows whenever
 * a material's remaining stock spans multiple distinct unit prices.
 */
export function buildOptWsRemainingForm(
  state: InventoryDomainState,
  fiscalYearBE: number,
  options: {asOfDate?: string; categoryCode?: string} = {},
  ctx?: InventoryFormContext,
): OptWsRemainingForm {
  const asOfDate = options.asOfDate || `${fiscalYearBE - 543}-09-30`;
  const meta = resolveOptWsAgencyMeta(state, ctx);

  // Compute committed OUT quantity per lotId up to asOfDate
  const outByLot = new Map<string, number>();
  for (const entry of state.ledger) {
    if (entry.outQty <= 0) continue;
    if (entry.entryDate > asOfDate) continue;
    if (!entry.lotId) continue;
    outByLot.set(entry.lotId, roundQty((outByLot.get(entry.lotId) ?? 0) + entry.outQty));
  }

  const materials = [...state.materials]
    .filter(m => !m.isArchived && (!options.categoryCode || m.categoryCode === options.categoryCode))
    .sort((a, b) => a.categoryCode.localeCompare(b.categoryCode) || a.ledgerSeqNo - b.ledgerSeqNo || a.id.localeCompare(b.id));

  const bodyRows: InvTableRow[] = [];
  let seq = 0;
  let grandTotal = 0;

  for (const mat of materials) {
    const matLots = sortLotsFifo(
      state.lots.filter(l => l.materialId === mat.id && l.receivedDate <= asOfDate),
    );
    // Group remaining qty by distinct unitPrice in FIFO order
    const priceBuckets: Array<{unitPrice: number; qty: number; notes: string[]}> = [];
    for (const lot of matLots) {
      const issued = outByLot.get(lot.id) ?? 0;
      const rem = roundQty(Math.max(0, lot.initialQty - issued));
      if (rem <= 0) continue;
      const existing = priceBuckets.find(b => Math.abs(b.unitPrice - lot.unitPrice) < 0.005);
      if (existing) {
        existing.qty = roundQty(existing.qty + rem);
      } else {
        priceBuckets.push({
          unitPrice: lot.unitPrice,
          qty: rem,
          notes: [],
        });
      }
    }

    const itemLabel = mat.specification ? `${mat.name} (${mat.specification})` : mat.name;
    for (const bucket of priceBuckets) {
      seq += 1;
      const lineAmount = round2(bucket.qty * bucket.unitPrice);
      grandTotal = round2(grandTotal + lineAmount);
      bodyRows.push({
        cells: [
          {text: thaiQty(seq), align: 'center'},
          {text: thaiText(itemLabel), align: 'left'},
          {text: thaiQty(bucket.qty), align: 'right'},
          {text: thaiText(mat.unit), align: 'center'},
          {text: thaiMoney(bucket.unitPrice), align: 'right'},
          {text: thaiMoney(lineAmount), align: 'right'},
          {text: bucket.notes.length ? thaiText(bucket.notes.join(', ')) : '', align: 'left'},
        ],
      });
    }
  }

  if (bodyRows.length === 0) {
    bodyRows.push({
      cells: [{text: 'ไม่มีวัสดุคงเหลือ ณ วันที่รายงาน', align: 'center', colSpan: 7}],
    });
  } else {
    // Pad light ruled rows up to 8 minimum for clean official stationery appearance
    const minDataRows = 8;
    for (let i = bodyRows.length; i < minDataRows; i++) {
      bodyRows.push({
        isFiller: true,
        cells: Array.from({length: 7}, () => ({text: ''})),
      });
    }
  }

  // Official summary row with gray-shaded remarks cell (#D9D9D9)
  bodyRows.push({
    isGrandTotal: true,
    cells: [
      {text: 'รวมทั้งสิ้น', align: 'right', bold: true, colSpan: 5},
      {text: thaiMoney(grandTotal), align: 'right', bold: true},
      {text: '', align: 'center', shadingHex: 'D9D9D9'},
    ],
  });

  return {
    formCode: 'OPT_WS_REMAINING',
    title: 'รายงานวัสดุคงเหลือ (แบบ อปท. - วส.)',
    topRightLabel: 'แบบ อปท. - วส.',
    asOfDateLine: `ณ วันที่ ${formatThaiDate(asOfDate)}`,
    headerRows: {
      divisionName: thaiText(meta.divisionName),
      localOrgName: thaiText(meta.localOrgName),
      district: thaiText(meta.district),
      province: thaiText(meta.province),
      postalCode: thaiText(meta.postalCode),
      coordinatorName: thaiText(meta.coordinatorName),
      coordinatorPosition: thaiText(meta.coordinatorPosition),
      phone: thaiText(meta.phone),
      fax: thaiText(meta.fax),
    },
    table: {
      columnWidthsPct: [7, 33, 10, 10, 13, 14, 13],
      headerRows: [
        [
          {text: 'ลำดับ', align: 'center', bold: true},
          {text: 'รายการ', align: 'center', bold: true},
          {text: 'ปริมาณ', align: 'center', bold: true},
          {text: 'หน่วยนับ', align: 'center', bold: true},
          {text: 'ราคาต่อหน่วย (บาท)', align: 'center', bold: true},
          {text: 'จำนวนเงิน (บาท)', align: 'center', bold: true},
          {text: 'หมายเหตุ', align: 'center', bold: true},
        ],
      ],
      bodyRows,
      fontPt: 15,
    },
    signatures: {
      preparer: {
        roleSuffix: 'ผู้จัดทำ',
        fullName: thaiText(meta.preparerName),
        positionLine: thaiText(meta.preparerPosition || 'เจ้าพนักงานธุรการ'),
      },
      financeDirector: {
        roleSuffix: '',
        fullName: thaiText(meta.financeDirectorName),
        positionLine: 'ผู้อำนวยการกองคลัง',
      },
      clerk: {
        roleSuffix: '',
        fullName: thaiText(meta.clerkName),
        positionLine: 'ปลัดองค์กรปกครองส่วนท้องถิ่น',
      },
      executive: {
        roleSuffix: '',
        fullName: thaiText(meta.executiveName),
        positionLine: 'ผู้บริหารองค์กรปกครองส่วนท้องถิ่น',
      },
    },
  };
}

/**
 * Phase 19 Form 2: Official 8-Column Landscape "บัญชีวัสดุ" (A4 Landscape 297mm × 210mm)
 * Columns: วัน เดือน ปี | รับจาก/จ่ายให้ | เลขที่เอกสาร | ราคาต่อหน่วย บาท | จำนวน [รับ | จ่าย | คงเหลือ] | หมายเหตุ
 */
export function buildMaterialStockCardForm(
  state: InventoryDomainState,
  fiscalYearBE: number,
  options: {materialId?: string; categoryCode?: string; rowsPerPage?: number} = {},
  ctx?: InventoryFormContext,
): MaterialStockCardForm {
  const meta = resolveOptWsAgencyMeta(state, ctx);
  const rowsPerPage = options.rowsPerPage ?? 14;
  const targets = options.materialId
    ? state.materials.filter(m => m.id === options.materialId)
    : [...state.materials]
        .filter(m => !m.isArchived && (!options.categoryCode || m.categoryCode === options.categoryCode))
        .sort((a, b) => a.ledgerSeqNo - b.ledgerSeqNo || a.id.localeCompare(b.id));

  if (targets.length === 0) {
    throw new Error(options.materialId ? `ไม่พบรายการวัสดุรหัส ${options.materialId}` : 'ยังไม่มีรายการวัสดุในคลัง');
  }

  const cards: MaterialStockCardPage[] = [];

  for (const material of targets) {
    const cardModel = buildMaterialStockCard(state, material.id, {fiscalYearBE});
    const totalSheets = Math.max(1, Math.ceil(cardModel.rows.length / rowsPerPage));

    for (let sheetIdx = 0; sheetIdx < totalSheets; sheetIdx++) {
      const slice = cardModel.rows.slice(sheetIdx * rowsPerPage, (sheetIdx + 1) * rowsPerPage);
      const bodyRows: InvTableRow[] = slice.map(row => {
        const noteParts = [
          row.lotSplitLabel ? thaiText(row.lotSplitLabel) : '',
          row.accountingNote ? thaiText(row.accountingNote) : '',
        ].filter(Boolean);
        return {
          cells: [
            {text: thaiText(row.entryDateTh), align: 'center'},
            {text: thaiText(row.partyDescription), align: 'left'},
            {text: thaiText(row.docNo || '-'), align: 'center'},
            {text: thaiMoney(row.unitPrice), align: 'right'},
            {text: row.inQty > 0 ? thaiQty(row.inQty) : '', align: 'right'},
            {text: row.outQty > 0 ? thaiQty(row.outQty) : '', align: 'right'},
            {text: thaiQty(row.balanceQty), align: 'right', bold: true},
            {text: noteParts.join(' · '), align: 'left'},
          ],
        };
      });

      // Pad trailing empty bordered rows (minimum 12 data rows per landscape page)
      const minRows = 12;
      for (let i = bodyRows.length; i < minRows; i++) {
        bodyRows.push({
          isFiller: true,
          cells: Array.from({length: 8}, () => ({text: ''})),
        });
      }

      cards.push({
        sheetNoDisplay: thaiQty(sheetIdx + 1),
        parentGovName: thaiText(meta.parentGovName),
        divisionName: thaiText(meta.divisionName),
        categoryType: thaiText(`${material.categoryCode} ${material.categoryType}`),
        materialName: thaiText(material.name),
        specification: thaiText(material.specification || '-'),
        unit: thaiText(material.unit),
        storageLocation: thaiText(material.storageLocation || meta.divisionName),
        code: thaiText(material.code || '-'),
        maxStock: material.maxStockQty != null ? thaiQty(material.maxStockQty) : '-',
        minStock: thaiQty(material.minStockQty),
        table: {
          columnWidthsPct: [11, 27, 12, 11, 8, 8, 9, 14],
          headerRows: [
            [
              {text: 'วัน เดือน ปี', align: 'center', bold: true, rowSpan: 2},
              {text: 'รับจาก/จ่ายให้', align: 'center', bold: true, rowSpan: 2},
              {text: 'เลขที่เอกสาร', align: 'center', bold: true, rowSpan: 2},
              {text: 'ราคาต่อหน่วย บาท', align: 'center', bold: true, rowSpan: 2},
              {text: 'จำนวน', align: 'center', bold: true, colSpan: 3},
              {text: 'หมายเหตุ', align: 'center', bold: true, rowSpan: 2},
            ],
            [
              {text: 'รับ', align: 'center', bold: true},
              {text: 'จ่าย', align: 'center', bold: true},
              {text: 'คงเหลือ', align: 'center', bold: true},
            ],
          ],
          bodyRows,
          fontPt: 15,
          compact: true,
        },
      });
    }
  }

  return {
    formCode: 'MATERIAL_STOCK_CARD',
    title: 'บัญชีวัสดุ',
    cards,
  };
}
