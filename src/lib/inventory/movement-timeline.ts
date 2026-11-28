import {toThaiDigits} from '../procurement/formatting';
import type {MaterialItem, Requisition, StockLedgerEntry, StockLot} from './types';

export type InventoryViewTab = 'available' | 'low' | 'history' | 'all';
export type TimeframeFilter = 'ALL' | 'TODAY' | '7D' | 'MONTH' | 'FY';

const THAI_SHORT_MONTHS = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
];

export function formatThaiDateTime(isoOrDate?: string): string {
  if (!isoOrDate) return '—';
  const trimmed = isoOrDate.trim();
  const dateOnly = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnly) {
    const yearBE = Number(dateOnly[1]) + 543;
    const month = THAI_SHORT_MONTHS[Number(dateOnly[2]) - 1] ?? dateOnly[2];
    const day = Number(dateOnly[3]);
    const shortYear = String(yearBE).slice(-2);
    return toThaiDigits(`${day} ${month} ${shortYear}`);
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return toThaiDigits(trimmed);
  }
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(parsed);

  const get = (type: string) => parts.find(p => p.type === type)?.value ?? '';
  const day = Number(get('day'));
  const monthIdx = Number(get('month')) - 1;
  const yearBE = Number(get('year')) + 543;
  const shortYear = String(yearBE).slice(-2);
  const hh = get('hour');
  const mm = get('minute');
  const monthLabel = THAI_SHORT_MONTHS[monthIdx] ?? get('month');
  return toThaiDigits(`${day} ${monthLabel} ${shortYear} · ${hh}:${mm}`);
}

export interface InventoryMovementEvent {
  id: string;
  materialId: string;
  materialName: string;
  materialUnit: string;
  categoryCode: string;
  photoUrl?: string;
  kind: 'IN' | 'OUT';
  timestamp: string;
  dateIso: string;
  formattedTime: string;
  docNo: string;
  deltaQty: number;
  amountBaht: number;
  balanceAfter?: number;
  balanceAmountAfter?: number;
  actorOrSource: string;
  status: 'COMMITTED' | 'PENDING_SIGNATURE' | 'DRAFT' | 'CANCELLED' | 'RECEIVED';
  statusLabel: string;
  fiscalYearBE: number;
}

export function buildMovementTimeline(input: {
  materials: readonly Pick<MaterialItem, 'id' | 'name' | 'unit' | 'categoryCode' | 'photoUrl'>[];
  lots: readonly StockLot[];
  requisitions: readonly Requisition[];
  ledger?: readonly StockLedgerEntry[];
}): InventoryMovementEvent[] {
  const matMap = new Map(input.materials.map(m => [m.id, m]));
  const ledgerByLot = new Map<string, StockLedgerEntry>();
  const ledgerByReqDocAndMat = new Map<string, StockLedgerEntry>();
  for (const entry of input.ledger ?? []) {
    if (entry.inQty > 0 && !ledgerByLot.has(entry.lotId)) {
      ledgerByLot.set(entry.lotId, entry);
    }
    if (entry.outQty > 0) {
      // Keep the LAST split row for this doc + material so balanceAfter reflects post-issue balance
      ledgerByReqDocAndMat.set(`${entry.docNo.trim()}|${entry.materialId}`, entry);
    }
  }

  const events: InventoryMovementEvent[] = [];

  for (const lot of input.lots) {
    const mat = matMap.get(lot.materialId);
    const ledgerMatch = ledgerByLot.get(lot.id);
    const ts = lot.createdAt || `${lot.receivedDate}T08:00:00+07:00`;
    const amountBaht = Math.round(lot.initialQty * lot.unitPrice * 100) / 100;
    events.push({
      id: `in-${lot.id}`,
      materialId: lot.materialId,
      materialName: mat?.name ?? lot.materialId,
      materialUnit: mat?.unit ?? '',
      categoryCode: mat?.categoryCode ?? '01',
      photoUrl: mat?.photoUrl,
      kind: 'IN',
      timestamp: ts,
      dateIso: lot.receivedDate,
      formattedTime: formatThaiDateTime(lot.createdAt || lot.receivedDate),
      docNo: lot.referenceDocNo
        ? toThaiDigits(lot.referenceDocNo)
        : lot.sourceType === 'OPENING_BALANCE'
          ? 'ยอดยกมา'
          : 'รับเข้าคลัง',
      deltaQty: lot.initialQty,
      amountBaht,
      balanceAfter: ledgerMatch?.balanceQty,
      balanceAmountAfter: ledgerMatch?.balanceAmount,
      actorOrSource: lot.sourceLabel,
      status: 'RECEIVED',
      statusLabel: 'รับเข้าแล้ว',
      fiscalYearBE: lot.fiscalYearBE,
    });
  }

  for (const req of input.requisitions) {
    if (req.status === 'CANCELLED') continue;
    const baseDate = req.committedDate || req.requestDate;
    const ts = req.updatedAt || req.createdAt || `${baseDate}T12:00:00+07:00`;
    const rawDocNo = `บว. ${req.requisitionRunningNo}/${req.fiscalYearBE}`;
    const docLabel = `บว. ${toThaiDigits(req.requisitionRunningNo)}/${toThaiDigits(String(req.fiscalYearBE))}`;
    for (const line of req.lines) {
      const mat = matMap.get(line.materialId);
      const qty = line.approvedQty > 0 ? line.approvedQty : line.requestedQty;
      const lastAlloc = line.allocations.at(-1);
      const amountBaht =
        Math.round(
          line.allocations.reduce((sum, a) => sum + (a.lineAmount ?? a.allocatedQty * a.unitPrice), 0) * 100,
        ) / 100;
      const ledgerMatch =
        ledgerByReqDocAndMat.get(`${rawDocNo}|${line.materialId}`) ??
        ledgerByReqDocAndMat.get(`${req.requisitionRunningNo}/${req.fiscalYearBE}|${line.materialId}`);
      events.push({
        id: `out-${req.id}-${line.id}`,
        materialId: line.materialId,
        materialName: mat?.name ?? line.materialId,
        materialUnit: mat?.unit ?? '',
        categoryCode: mat?.categoryCode ?? '01',
        photoUrl: mat?.photoUrl,
        kind: 'OUT',
        timestamp: ts,
        dateIso: baseDate,
        formattedTime: formatThaiDateTime(req.updatedAt || req.createdAt || baseDate),
        docNo: docLabel,
        deltaQty: qty,
        amountBaht,
        balanceAfter: ledgerMatch?.balanceQty ?? lastAlloc?.balanceAfterThisSplit,
        balanceAmountAfter: ledgerMatch?.balanceAmount,
        actorOrSource: req.receiverName?.trim() || req.requesterName,
        status: req.status,
        statusLabel:
          req.status === 'COMMITTED'
            ? 'ตัดสต๊อกแล้ว'
            : req.status === 'PENDING_SIGNATURE'
              ? 'รอเซ็นรับ'
              : 'ร่าง',
        fiscalYearBE: req.fiscalYearBE,
      });
    }
  }

  return events.sort((a, b) => b.timestamp.localeCompare(a.timestamp) || b.id.localeCompare(a.id));
}

export function getLatestMovementByMaterial(
  timeline: readonly InventoryMovementEvent[],
): Map<string, InventoryMovementEvent> {
  const map = new Map<string, InventoryMovementEvent>();
  for (const ev of timeline) {
    if (!map.has(ev.materialId)) {
      map.set(ev.materialId, ev);
    }
  }
  return map;
}

export function currentThaiFiscalYear(now = new Date()): number {
  return now.getFullYear() + 543 + (now.getMonth() >= 9 ? 1 : 0);
}

export function matchesTimeframe(
  dateIso: string,
  timeframe: TimeframeFilter,
  now = new Date(),
): boolean {
  if (timeframe === 'ALL') return true;
  if (!dateIso) return false;
  const todayIso = now.toLocaleDateString('en-CA', {timeZone: 'Asia/Bangkok'});
  if (timeframe === 'TODAY') {
    return dateIso.slice(0, 10) === todayIso;
  }
  const target = new Date(`${dateIso.slice(0, 10)}T00:00:00+07:00`);
  const todayStart = new Date(`${todayIso}T00:00:00+07:00`);
  if (Number.isNaN(target.getTime())) return false;

  if (timeframe === '7D') {
    const diffDays = (todayStart.getTime() - target.getTime()) / (1000 * 60 * 60 * 24);
    return diffDays >= -1 && diffDays <= 7;
  }
  if (timeframe === 'MONTH') {
    return dateIso.slice(0, 7) === todayIso.slice(0, 7);
  }
  // 'FY'
  const fy = currentThaiFiscalYear(now);
  const fyStartCE = fy - 544;
  const fyEndCE = fy - 543;
  const isoDay = dateIso.slice(0, 10);
  return isoDay >= `${fyStartCE}-10-01` && isoDay <= `${fyEndCE}-09-30`;
}
