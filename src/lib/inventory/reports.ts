import {toThaiDigits} from '../procurement/formatting';
import {THAI_MONTHS_SHORT} from '../procurement/workspace/tracker';
import {availableQty, round2, roundQty} from './fifo-engine';
import type {
  AssetCondition,
  Audit213Report,
  FiscalYearSummary,
  InventoryDomainState,
  MaterialFiscalSummary,
  MaterialItem,
  StockCardReport,
  StockCardSheet,
  StockLedgerEntry,
  StockLot,
} from './types';

export interface StockCardRowViewModel {
  id: string;
  entryDate: string;
  entryDateTh: string;
  timestamp?: string;
  partyDescription: string;
  lotSplitLabel?: string;
  isSplitRow: boolean;
  splitIndex?: number;
  splitTotal?: number;
  docNo: string;
  lotId: string;
  unitPrice: number;
  inQty: number;
  inAmount: number;
  outQty: number;
  outAmount: number;
  balanceQty: number;
  balanceAmount: number;
  accountingNote: string;
  isOpening: boolean;
}

export interface StockCardTotals {
  openingQty: number;
  openingAmount: number;
  periodInQty: number;
  periodInAmount: number;
  totalInQty: number;
  totalInAmount: number;
  totalOutQty: number;
  totalOutAmount: number;
  closingQty: number;
  closingAmount: number;
  lotValuationAmount: number;
  reconciled: boolean;
}

export interface MaterialStockCardViewModel {
  material: MaterialItem;
  fiscalYearBE?: number;
  rows: StockCardRowViewModel[];
  totals: StockCardTotals;
}

function formatCompactThaiDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return toThaiDigits(iso);
  const yearShort = String(y + 543).slice(-2);
  return toThaiDigits(`${d} ${THAI_MONTHS_SHORT[m - 1]} ${yearShort}`);
}

function isOpeningEntry(entry: StockLedgerEntry, lotsById: ReadonlyMap<string, StockLot>): boolean {
  if (entry.sourceType) {
    return entry.sourceType === 'OPENING_BALANCE';
  }
  const lot = lotsById.get(entry.lotId);
  if (lot) {
    if (lot.sourceProcurementCaseId) return false;
    return lot.sourceType === 'OPENING_BALANCE';
  }
  return entry.partyDescription === 'ยอดยกมา';
}

function resolveStockCardPartyDescription(
  entry: StockLedgerEntry,
  lotsById: ReadonlyMap<string, StockLot>,
  isOpening: boolean,
): string {
  if (isOpening) return 'ยอดยกมา';
  if (entry.inQty > 0) {
    const lot = lotsById.get(entry.lotId);
    const sourceType = entry.sourceType ?? lot?.sourceType ?? 'PURCHASE';
    const vendor = entry.vendorName?.trim() || lot?.vendorName?.trim();
    if (sourceType === 'PURCHASE' || sourceType === 'PROCUREMENT_PO') {
      if (vendor) return `ซื้อจาก ${vendor}`;
      const raw = entry.partyDescription.trim();
      if (!raw || raw === 'รับเข้าพัสดุ' || raw === 'รับพัสดุเข้าคลัง (มือถือ)') {
        return 'ซื้อ';
      }
      return raw;
    }
  }
  return entry.partyDescription;
}

export function getThaiFiscalQuarterRange(
  fiscalYearBE: number,
  quarter: 1 | 2 | 3 | 4,
): {periodLabel: string; periodStart: string; periodEnd: string} {
  const yearAD = fiscalYearBE - 543;
  switch (quarter) {
    case 1:
      return {
        periodLabel: `ไตรมาส 1 ปีงบประมาณ ${fiscalYearBE} (ต.ค.–ธ.ค. ${fiscalYearBE - 1})`,
        periodStart: `${yearAD - 1}-10-01`,
        periodEnd: `${yearAD - 1}-12-31`,
      };
    case 2:
      return {
        periodLabel: `ไตรมาส 2 ปีงบประมาณ ${fiscalYearBE} (ม.ค.–มี.ค. ${fiscalYearBE})`,
        periodStart: `${yearAD}-01-01`,
        periodEnd: `${yearAD}-03-31`,
      };
    case 3:
      return {
        periodLabel: `ไตรมาส 3 ปีงบประมาณ ${fiscalYearBE} (เม.ย.–มิ.ย. ${fiscalYearBE})`,
        periodStart: `${yearAD}-04-01`,
        periodEnd: `${yearAD}-06-30`,
      };
    case 4:
      return {
        periodLabel: `ไตรมาส 4 ปีงบประมาณ ${fiscalYearBE} (ก.ค.–ก.ย. ${fiscalYearBE})`,
        periodStart: `${yearAD}-07-01`,
        periodEnd: `${yearAD}-09-30`,
      };
  }
}

export function buildStockCard(
  state: InventoryDomainState,
  materialId: string,
  fiscalYearBE: number,
  rowsPerSheet = 20,
): StockCardReport {
  const material = state.materials.find(m => m.id === materialId);
  if (!material) throw new Error(`ไม่พบรายการวัสดุรหัส ${materialId}`);
  if (!Number.isInteger(rowsPerSheet) || rowsPerSheet < 1) {
    throw new RangeError('จำนวนแถวต่อแผ่นต้องเป็นจำนวนเต็มตั้งแต่ 1 ขึ้นไป');
  }

  const lotsById = new Map(state.lots.map(lot => [lot.id, lot]));
  const entries = state.ledger.filter(e => e.materialId === materialId && e.fiscalYearBE === fiscalYearBE);

  let openingQty = 0;
  let openingAmount = 0;
  let totalInQty = 0;
  let totalInAmount = 0;
  let totalOutQty = 0;
  let totalOutAmount = 0;

  for (const entry of entries) {
    if (entry.inQty > 0) {
      if (isOpeningEntry(entry, lotsById)) {
        openingQty = roundQty(openingQty + entry.inQty);
        openingAmount = round2(openingAmount + entry.inAmount);
      } else {
        totalInQty = roundQty(totalInQty + entry.inQty);
        totalInAmount = round2(totalInAmount + entry.inAmount);
      }
    }
    if (entry.outQty > 0) {
      totalOutQty = roundQty(totalOutQty + entry.outQty);
      totalOutAmount = round2(totalOutAmount + entry.outAmount);
    }
  }

  const lastEntry = entries.at(-1);
  const closingQty = lastEntry ? lastEntry.balanceQty : openingQty;
  const closingAmount = lastEntry ? lastEntry.balanceAmount : openingAmount;

  const totalSheets = Math.max(1, Math.ceil(entries.length / rowsPerSheet));
  const sheets: StockCardSheet[] = Array.from({length: totalSheets}, (_, index) => ({
    sheetNo: index + 1,
    totalSheets,
    rows: entries.slice(index * rowsPerSheet, (index + 1) * rowsPerSheet),
  }));

  return {
    material,
    fiscalYearBE,
    entries,
    sheets,
    openingQty,
    openingAmount,
    totalInQty,
    totalInAmount,
    totalOutQty,
    totalOutAmount,
    closingQty,
    closingAmount,
  };
}

/**
 * Phase 13: Builds an exact per-transaction FIFO valuation stock card with
 * multi-lot split annotations, per-row remaining Qty & Baht valuation,
 * and a mandatory reconciled summary footer (`StockCardTotals`).
 */
export function buildMaterialStockCard(
  state: InventoryDomainState,
  materialId: string,
  options: {fiscalYearBE?: number} = {},
): MaterialStockCardViewModel {
  const material = state.materials.find(m => m.id === materialId);
  if (!material) throw new Error(`ไม่พบรายการวัสดุรหัส ${materialId}`);

  const lotsById = new Map(state.lots.map(lot => [lot.id, lot]));
  const ledgerEntries = state.ledger.filter(
    e =>
      e.materialId === materialId &&
      (options.fiscalYearBE === undefined || e.fiscalYearBE === options.fiscalYearBE),
  );

  // Synthesize opening balance / missing lot intake rows when viewing a fiscal year
  // that carries stock forward from prior fiscal years (or has lots without ledger rows).
  const syntheticEntries: StockLedgerEntry[] = [];
  if (options.fiscalYearBE !== undefined) {
    const targetFy = options.fiscalYearBE;
    const fyStartIso = `${targetFy - 544}-10-01`;
    const hasExplicitOpening = ledgerEntries.some(
      e => e.inQty > 0 && isOpeningEntry(e, lotsById),
    );
    const seenInLotIds = new Set(
      ledgerEntries.filter(e => e.inQty > 0 && e.lotId).map(e => e.lotId),
    );

    // 1) Any StockLots belonging to targetFy that are missing an IN ledger entry
    for (const lot of state.lots) {
      if (lot.materialId !== materialId || lot.fiscalYearBE !== targetFy) continue;
      if (seenInLotIds.has(lot.id)) continue;
      const isOpen = lot.sourceType === 'OPENING_BALANCE';
      syntheticEntries.push({
        id: `syn-lot-${lot.id}`,
        materialId,
        fiscalYearBE: targetFy,
        entryDate: lot.receivedDate || fyStartIso,
        partyDescription: isOpen ? 'ยอดยกมา' : lot.vendorName ? `ซื้อจาก ${lot.vendorName}` : lot.sourceLabel || 'ซื้อ',
        docNo: lot.referenceDocNo || (isOpen ? `ปี ${targetFy - 1}` : '-'),
        lotId: lot.id,
        unitPrice: lot.unitPrice,
        inQty: lot.initialQty,
        inAmount: round2(lot.initialQty * lot.unitPrice),
        outQty: 0,
        outAmount: 0,
        balanceQty: lot.initialQty,
        balanceAmount: round2(lot.initialQty * lot.unitPrice),
        accountingNote: isOpen ? 'ยอดยกมา' : 'รับเข้าคลัง',
        sourceType: lot.sourceType,
        vendorName: lot.vendorName,
        createdAt: lot.createdAt,
      });
    }

    // 2) Carry-forward from prior fiscal years if targetFy has no explicit OPENING_BALANCE row yet
    const hasOpeningNow =
      hasExplicitOpening || syntheticEntries.some(e => e.sourceType === 'OPENING_BALANCE');
    if (!hasOpeningNow) {
      const priorLedger = state.ledger.filter(
        e => e.materialId === materialId && e.fiscalYearBE < targetFy,
      );
      if (priorLedger.length > 0) {
        let priorQty = 0;
        let priorAmt = 0;
        for (const pe of priorLedger) {
          priorQty = roundQty(priorQty + pe.inQty - pe.outQty);
          priorAmt = round2(priorAmt + pe.inAmount - pe.outAmount);
        }
        if (priorQty > 0) {
          const avgPrice = round2(priorAmt / priorQty);
          syntheticEntries.unshift({
            id: `syn-open-${materialId}-${targetFy}`,
            materialId,
            fiscalYearBE: targetFy,
            entryDate: fyStartIso,
            partyDescription: 'ยอดยกมา',
            docNo: `ปี ${targetFy - 1}`,
            lotId: '',
            unitPrice: avgPrice,
            inQty: priorQty,
            inAmount: priorAmt,
            outQty: 0,
            outAmount: 0,
            balanceQty: priorQty,
            balanceAmount: priorAmt,
            accountingNote: `ยกมาจากปีงบ ${targetFy - 1}`,
            sourceType: 'OPENING_BALANCE',
          });
        }
      } else {
        // Fallback: prior-year lots that have remaining stock (e.g. seeded directly in Sheets without prior ledger)
        const priorLots = state.lots.filter(
          l => l.materialId === materialId && l.fiscalYearBE < targetFy && l.remainingQty > 0,
        );
        for (const lot of priorLots) {
          const remAmt = round2(lot.remainingQty * lot.unitPrice);
          syntheticEntries.unshift({
            id: `syn-open-lot-${lot.id}-${targetFy}`,
            materialId,
            fiscalYearBE: targetFy,
            entryDate: fyStartIso,
            partyDescription: 'ยอดยกมา',
            docNo: lot.referenceDocNo || `ปี ${lot.fiscalYearBE}`,
            lotId: lot.id,
            unitPrice: lot.unitPrice,
            inQty: lot.remainingQty,
            inAmount: remAmt,
            outQty: 0,
            outAmount: 0,
            balanceQty: lot.remainingQty,
            balanceAmount: remAmt,
            accountingNote: `ยกมาจากปีงบ ${lot.fiscalYearBE}`,
            sourceType: 'OPENING_BALANCE',
          });
        }
      }
    }
  }

  const rawEntries = [...syntheticEntries, ...ledgerEntries];

  // Identify multi-lot FIFO split groups (same issue docNo & entryDate with >= 2 rows)
  const splitGroupCounts = new Map<string, number>();
  for (const entry of rawEntries) {
    if (entry.outQty > 0 && entry.docNo.trim()) {
      const key = `${entry.entryDate}|${entry.docNo.trim()}`;
      splitGroupCounts.set(key, (splitGroupCounts.get(key) ?? 0) + 1);
    }
  }
  const splitGroupSeen = new Map<string, number>();

  let runningQty = 0;
  let runningAmount = 0;
  let openingQty = 0;
  let openingAmount = 0;
  let periodInQty = 0;
  let periodInAmount = 0;
  let totalInQty = 0;
  let totalInAmount = 0;
  let totalOutQty = 0;
  let totalOutAmount = 0;

  const rows: StockCardRowViewModel[] = rawEntries.map(entry => {
    const isOpening = entry.inQty > 0 && isOpeningEntry(entry, lotsById);
    const inQty = roundQty(entry.inQty);
    const inAmount = inQty > 0 ? round2(entry.inAmount || inQty * entry.unitPrice) : 0;
    const outQty = roundQty(entry.outQty);
    const outAmount = outQty > 0 ? round2(entry.outAmount || outQty * entry.unitPrice) : 0;

    runningQty = roundQty(runningQty + inQty - outQty);
    runningAmount = round2(runningAmount + inAmount - outAmount);

    if (inQty > 0) {
      totalInQty = roundQty(totalInQty + inQty);
      totalInAmount = round2(totalInAmount + inAmount);
      if (isOpening) {
        openingQty = roundQty(openingQty + inQty);
        openingAmount = round2(openingAmount + inAmount);
      } else {
        periodInQty = roundQty(periodInQty + inQty);
        periodInAmount = round2(periodInAmount + inAmount);
      }
    }
    if (outQty > 0) {
      totalOutQty = roundQty(totalOutQty + outQty);
      totalOutAmount = round2(totalOutAmount + outAmount);
    }

    let isSplitRow = false;
    let splitIndex: number | undefined;
    let splitTotal: number | undefined;
    let lotSplitLabel: string | undefined;

    if (outQty > 0 && entry.docNo.trim()) {
      const key = `${entry.entryDate}|${entry.docNo.trim()}`;
      const total = splitGroupCounts.get(key) ?? 1;
      if (total >= 2) {
        const idx = splitGroupSeen.get(key) ?? 0;
        splitGroupSeen.set(key, idx + 1);
        isSplitRow = true;
        splitIndex = idx;
        splitTotal = total;
        lotSplitLabel = idx === 0 ? '(ตัด Lot เดิมหมด)' : '(ต่อ Lot ใหม่)';
      }
    }

    return {
      id: entry.id,
      entryDate: entry.entryDate,
      entryDateTh: formatCompactThaiDate(entry.entryDate),
      timestamp: entry.createdAt,
      partyDescription: resolveStockCardPartyDescription(entry, lotsById, isOpening),
      lotSplitLabel,
      isSplitRow,
      splitIndex,
      splitTotal,
      docNo: entry.docNo,
      lotId: entry.lotId,
      unitPrice: round2(entry.unitPrice),
      inQty,
      inAmount,
      outQty,
      outAmount,
      balanceQty: runningQty,
      balanceAmount: runningAmount,
      accountingNote: entry.accountingNote,
      isOpening,
    };
  });

  const closingQty = roundQty(totalInQty - totalOutQty);
  const closingAmount = round2(totalInAmount - totalOutAmount);

  const activeLots = state.lots.filter(
    l =>
      l.materialId === materialId &&
      l.remainingQty > 0 &&
      (options.fiscalYearBE === undefined || l.fiscalYearBE <= options.fiscalYearBE),
  );
  const lotValuationAmount = round2(
    activeLots.reduce((sum, lot) => sum + round2(lot.remainingQty * lot.unitPrice), 0),
  );

  return {
    material,
    fiscalYearBE: options.fiscalYearBE,
    rows,
    totals: {
      openingQty,
      openingAmount,
      periodInQty,
      periodInAmount,
      totalInQty,
      totalInAmount,
      totalOutQty,
      totalOutAmount,
      closingQty,
      closingAmount,
      lotValuationAmount,
      reconciled: Math.abs(closingAmount - lotValuationAmount) < 0.005,
    },
  };
}

export function buildFiscalYearSummary(
  state: InventoryDomainState,
  fiscalYearBE: number,
  options: {periodLabel?: string; periodStart?: string; periodEnd?: string} = {},
): FiscalYearSummary {
  const lotsById = new Map(state.lots.map(lot => [lot.id, lot]));
  const sortedMaterials = [...state.materials].sort((a, b) => a.ledgerSeqNo - b.ledgerSeqNo || a.id.localeCompare(b.id));
  const isPeriodCutOff = Boolean(options.periodStart || options.periodEnd);

  const items: MaterialFiscalSummary[] = sortedMaterials.map(material => {
    const yearEntries = state.ledger.filter(e => e.materialId === material.id && e.fiscalYearBE === fiscalYearBE);
    const materialLots = state.lots.filter(l => l.materialId === material.id && l.fiscalYearBE <= fiscalYearBE);

    let openingQty = 0;
    let openingAmount = 0;
    let totalInQty = 0;
    let totalInAmount = 0;
    let totalOutQty = 0;
    let totalOutAmount = 0;
    let closingQty = 0;
    let closingAmount = 0;

    if (isPeriodCutOff) {
      const start = options.periodStart ?? '0000-01-01';
      const end = options.periodEnd ?? '9999-12-31';
      const priorEntries = yearEntries.filter(e => e.entryDate < start);
      const periodEntries = yearEntries.filter(e => e.entryDate >= start && e.entryDate <= end);

      const priorLast = priorEntries.at(-1);
      openingQty = priorLast ? priorLast.balanceQty : 0;
      openingAmount = priorLast ? priorLast.balanceAmount : 0;

      for (const entry of periodEntries) {
        if (entry.inQty > 0) {
          if (priorEntries.length === 0 && isOpeningEntry(entry, lotsById)) {
            openingQty = roundQty(openingQty + entry.inQty);
            openingAmount = round2(openingAmount + entry.inAmount);
          } else {
            totalInQty = roundQty(totalInQty + entry.inQty);
            totalInAmount = round2(totalInAmount + entry.inAmount);
          }
        }
        if (entry.outQty > 0) {
          totalOutQty = roundQty(totalOutQty + entry.outQty);
          totalOutAmount = round2(totalOutAmount + entry.outAmount);
        }
      }

      const periodLast = periodEntries.at(-1) ?? priorLast;
      closingQty = periodLast ? periodLast.balanceQty : 0;
      closingAmount = periodLast ? periodLast.balanceAmount : 0;
    } else {
      for (const entry of yearEntries) {
        if (entry.inQty > 0) {
          if (isOpeningEntry(entry, lotsById)) {
            openingQty = roundQty(openingQty + entry.inQty);
            openingAmount = round2(openingAmount + entry.inAmount);
          } else {
            totalInQty = roundQty(totalInQty + entry.inQty);
            totalInAmount = round2(totalInAmount + entry.inAmount);
          }
        }
        if (entry.outQty > 0) {
          totalOutQty = roundQty(totalOutQty + entry.outQty);
          totalOutAmount = round2(totalOutAmount + entry.outAmount);
        }
      }
      const last = yearEntries.at(-1);
      closingQty = last ? last.balanceQty : openingQty;
      closingAmount = last ? last.balanceAmount : openingAmount;
    }

    const lotRemainingQty = roundQty(materialLots.reduce((sum, lot) => sum + lot.remainingQty, 0));
    const lotRemainingAmount = round2(
      materialLots.reduce((sum, lot) => sum + round2(lot.remainingQty * lot.unitPrice), 0),
    );
    const reservedQty = roundQty(materialLots.reduce((sum, lot) => sum + lot.reservedQty, 0));
    const availQty = roundQty(materialLots.reduce((sum, lot) => sum + availableQty(lot), 0));

    const expectedClosingQty = roundQty(openingQty + totalInQty - totalOutQty);
    const expectedClosingAmount = round2(openingAmount + totalInAmount - totalOutAmount);

    const carriedRefDoc = `ปี ${fiscalYearBE}`;
    const carriedForwardToNext = state.lots.some(
      l => l.fiscalYearBE === fiscalYearBE + 1 && l.sourceType === 'OPENING_BALANCE' && l.referenceDocNo === carriedRefDoc,
    );
    const carriedNextLots = carriedForwardToNext
      ? state.lots.filter(
          l =>
            l.materialId === material.id &&
            l.fiscalYearBE === fiscalYearBE + 1 &&
            l.sourceType === 'OPENING_BALANCE' &&
            l.referenceDocNo === carriedRefDoc,
        )
      : [];
    const checkClosingQty = carriedForwardToNext
      ? roundQty(carriedNextLots.reduce((sum, lot) => sum + lot.initialQty, 0))
      : lotRemainingQty;
    const checkClosingAmount = carriedForwardToNext
      ? round2(carriedNextLots.reduce((sum, lot) => sum + round2(lot.initialQty * lot.unitPrice), 0))
      : lotRemainingAmount;

    const qtyBalanced = isPeriodCutOff
      ? Math.abs(expectedClosingQty - closingQty) < 1e-6
      : Math.abs(expectedClosingQty - closingQty) < 1e-6 && Math.abs(closingQty - checkClosingQty) < 1e-6;
    const amountBalanced = isPeriodCutOff
      ? Math.abs(expectedClosingAmount - closingAmount) < 0.005
      : Math.abs(expectedClosingAmount - closingAmount) < 0.005 &&
        Math.abs(closingAmount - checkClosingAmount) < 0.005;

    return {
      materialId: material.id,
      ledgerSeqNo: material.ledgerSeqNo,
      name: material.name,
      categoryCode: material.categoryCode,
      categoryType: material.categoryType,
      unit: material.unit,
      openingQty,
      openingAmount,
      totalInQty,
      totalInAmount,
      totalOutQty,
      totalOutAmount,
      closingQty,
      closingAmount,
      lotRemainingQty,
      lotRemainingAmount,
      reservedQty,
      availableQty: availQty,
      qtyBalanced,
      amountBalanced,
      isBelowMinStock: closingQty <= material.minStockQty,
    };
  });

  const totals = {
    openingQty: roundQty(items.reduce((s, i) => s + i.openingQty, 0)),
    openingAmount: round2(items.reduce((s, i) => s + i.openingAmount, 0)),
    totalInQty: roundQty(items.reduce((s, i) => s + i.totalInQty, 0)),
    totalInAmount: round2(items.reduce((s, i) => s + i.totalInAmount, 0)),
    totalOutQty: roundQty(items.reduce((s, i) => s + i.totalOutQty, 0)),
    totalOutAmount: round2(items.reduce((s, i) => s + i.totalOutAmount, 0)),
    closingQty: roundQty(items.reduce((s, i) => s + i.closingQty, 0)),
    closingAmount: round2(items.reduce((s, i) => s + i.closingAmount, 0)),
    lotRemainingQty: roundQty(items.reduce((s, i) => s + i.lotRemainingQty, 0)),
    lotRemainingAmount: round2(items.reduce((s, i) => s + i.lotRemainingAmount, 0)),
  };

  return {
    fiscalYearBE,
    periodLabel: options.periodLabel ?? `ปีงบประมาณ ${fiscalYearBE}`,
    periodStart: options.periodStart,
    periodEnd: options.periodEnd,
    items,
    totals,
    lowStockMaterialIds: items.filter(i => i.isBelowMinStock).map(i => i.materialId),
    allBalanced: items.every(i => i.qtyBalanced && i.amountBalanced),
  };
}

export function buildQuarterlyCutOffReport(
  state: InventoryDomainState,
  fiscalYearBE: number,
  quarter: 1 | 2 | 3 | 4,
): FiscalYearSummary {
  const range = getThaiFiscalQuarterRange(fiscalYearBE, quarter);
  return buildFiscalYearSummary(state, fiscalYearBE, range);
}

/**
 * Annual physical inspection & reconciliation report per
 * ระเบียบกระทรวงการคลังว่าด้วยการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ. 2560 ข้อ 213.
 */
export function buildAnnualAudit213Report(
  state: InventoryDomainState,
  fiscalYearBE: number,
  auditDate: string,
): Audit213Report {
  const materialSummary = buildFiscalYearSummary(state, fiscalYearBE);
  const byCondition: Record<AssetCondition, number> = {
    GOOD: 0,
    DAMAGED_REPAIRABLE: 0,
    UNSERVICEABLE_DISPOSE: 0,
    MISSING: 0,
  };
  let totalAcquisitionCost = 0;
  for (const asset of state.assets) {
    byCondition[asset.condition] += 1;
    totalAcquisitionCost = round2(totalAcquisitionCost + asset.acquisitionCost);
  }
  const activeLoans = state.assetLoans.filter(l => l.status === 'ACTIVE_LOAN');
  const overdueLoans = activeLoans.filter(l => l.dueReturnDate < auditDate);

  return {
    fiscalYearBE,
    auditDate,
    regulationRef: 'ระเบียบกระทรวงการคลังว่าด้วยการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ. 2560 ข้อ 213',
    materialSummary,
    assets: {
      totalCount: state.assets.length,
      totalAcquisitionCost,
      byCondition,
      activeLoanCount: activeLoans.length,
      overdueLoanCount: overdueLoans.length,
      items: [...state.assets].sort((a, b) => a.assetCode.localeCompare(b.assetCode)),
      overdueLoans,
    },
  };
}
