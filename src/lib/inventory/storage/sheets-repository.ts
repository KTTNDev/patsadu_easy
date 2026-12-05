import {InventoryConflictError, type InventoryStateRecord} from '../repository';
import {InventoryDomainStateSchema} from '../schema';
import type {
  AssetItem,
  AssetLoan,
  InventoryDomainState,
  LineBinding,
  MaterialItem,
  Requisition,
  StaffMember,
  StockLedgerEntry,
  StockLot,
} from '../types';
import {
  GoogleSheetsClient,
  type InventorySheetTab,
} from './sheets-client';

export interface AsyncInventoryRepository {
  readonly mode: 'google-sheets' | 'local';
  load(options?: {bypassCache?: boolean}): Promise<InventoryStateRecord>;
  save(record: InventoryStateRecord): Promise<InventoryStateRecord>;
  update(
    mutator: (current: InventoryDomainState) => InventoryDomainState,
    options?: {maxRetries?: number},
  ): Promise<InventoryStateRecord>;
  invalidateCache(): void;
}

const num = (v: string | undefined, fallback = 0): number => {
  if (v === undefined || v === '') return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

const optStr = (v: string | undefined): string | undefined => {
  const s = (v ?? '').trim();
  return s ? s : undefined;
};

const bool = (v: string | undefined): boolean =>
  v === 'true' || v === 'TRUE' || v === '1';

export function serializeMaterialRow(m: MaterialItem): string[] {
  return [
    m.id,
    String(m.ledgerSeqNo),
    m.code,
    m.name,
    m.categoryCode,
    m.categoryType,
    m.specification,
    m.unit,
    m.storageLocation,
    m.maxStockQty === null ? '' : String(m.maxStockQty),
    String(m.minStockQty),
    m.photoDriveFileId ?? '',
    m.photoUrl ?? '',
    m.isArchived ? 'true' : 'false',
    m.updatedAt ?? '',
  ];
}

export function parseMaterialRow(r: string[]): MaterialItem | null {
  if (!r[0]) return null;
  const rawCat = (r[4] || '01').trim();
  const normalizedCat = /^\d$/.test(rawCat) ? `0${rawCat}` : rawCat;
  return {
    id: r[0],
    ledgerSeqNo: Math.max(1, Math.trunc(num(r[1], 1))),
    code: r[2] ?? '',
    name: r[3] ?? '',
    categoryCode: normalizedCat as MaterialItem['categoryCode'],
    categoryType: r[5] || 'วัสดุสำนักงาน',
    specification: r[6] ?? '',
    unit: r[7] || 'ชิ้น',
    storageLocation: r[8] || 'กองสวัสดิการสังคม',
    maxStockQty: r[9] === undefined || r[9] === '' ? null : num(r[9], 0),
    minStockQty: num(r[10], 5),
    photoDriveFileId: optStr(r[11]),
    photoUrl: optStr(r[12]),
    isArchived: bool(r[13]),
    updatedAt: optStr(r[14]),
  };
}

export function serializeStockLotRow(lot: StockLot): string[] {
  return [
    lot.id,
    lot.materialId,
    String(lot.fiscalYearBE),
    lot.receivedDate,
    String(lot.createdOrder),
    lot.sourceType,
    lot.sourceLabel,
    lot.referenceDocNo,
    lot.sourceProcurementCaseId ?? '',
    String(lot.unitPrice),
    String(lot.initialQty),
    String(lot.remainingQty),
    String(lot.reservedQty),
    String(lot.rowVersion ?? 0),
    lot.vendorName ?? '',
    lot.createdAt ?? '',
    lot.updatedAt ?? '',
  ];
}

export function parseStockLotRow(r: string[]): StockLot | null {
  if (!r[0]) return null;
  return {
    id: r[0],
    materialId: r[1] ?? '',
    fiscalYearBE: Math.trunc(num(r[2], 2569)),
    receivedDate: r[3] || '2026-01-01',
    createdOrder: Math.trunc(num(r[4], 0)),
    sourceType: (r[5] || 'PURCHASE') as StockLot['sourceType'],
    sourceLabel: r[6] || 'ซื้อ',
    referenceDocNo: r[7] ?? '',
    sourceProcurementCaseId: optStr(r[8]),
    unitPrice: num(r[9], 0),
    initialQty: num(r[10], 1),
    remainingQty: num(r[11], 0),
    reservedQty: num(r[12], 0),
    rowVersion: Math.max(0, Math.trunc(num(r[13], 0))),
    vendorName: optStr(r[14]),
    createdAt: optStr(r[15]),
    updatedAt: optStr(r[16]),
  };
}

export function serializeRequisitionRow(req: Requisition): string[] {
  return [
    req.id,
    req.requisitionRunningNo,
    String(req.fiscalYearBE),
    req.requestDate,
    req.requesterName,
    req.requesterPosition,
    req.receiverName ?? '',
    req.purpose,
    req.status,
    JSON.stringify(req.lines),
    req.committedDate ?? '',
    req.signedScanAttachmentPath ?? '',
    req.signedPhotoUrl ?? '',
    req.createdAt ?? '',
    req.updatedAt ?? '',
    req.receiverPosition ?? '',
    req.issuerName ?? '',
    req.issuerPosition ?? '',
  ];
}

export function parseRequisitionRow(r: string[]): Requisition | null {
  if (!r[0]) return null;
  let lines: Requisition['lines'] = [];
  try {
    lines = JSON.parse(r[9] || '[]');
  } catch {
    lines = [];
  }
  const rawReqNo = (r[1] || '01').trim();
  return {
    id: r[0],
    requisitionRunningNo: /^\d$/.test(rawReqNo) ? `0${rawReqNo}` : rawReqNo,
    fiscalYearBE: Math.trunc(num(r[2], 2569)),
    requestDate: r[3] || '2026-01-01',
    requesterName: r[4] || '-',
    requesterPosition: r[5] || '-',
    receiverName: optStr(r[6]),
    receiverPosition: optStr(r[15]),
    issuerName: optStr(r[16]),
    issuerPosition: optStr(r[17]),
    purpose: r[7] || 'เพื่อใช้ในการปฏิบัติราชการ',
    status: (r[8] || 'DRAFT') as Requisition['status'],
    lines,
    committedDate: optStr(r[10]),
    signedScanAttachmentPath: optStr(r[11]),
    signedPhotoUrl: optStr(r[12]),
    createdAt: optStr(r[13]),
    updatedAt: optStr(r[14]),
  };
}

export function serializeLedgerRow(e: StockLedgerEntry): string[] {
  return [
    e.id,
    e.materialId,
    String(e.fiscalYearBE),
    e.entryDate,
    e.partyDescription,
    e.docNo,
    e.lotId,
    String(e.unitPrice),
    String(e.inQty),
    String(e.inAmount),
    String(e.outQty),
    String(e.outAmount),
    String(e.balanceQty),
    String(e.balanceAmount),
    e.accountingNote,
    e.sourceType ?? '',
    e.vendorName ?? '',
    e.createdAt ?? '',
  ];
}

export function parseLedgerRow(r: string[]): StockLedgerEntry | null {
  if (!r[0]) return null;
  return {
    id: r[0],
    materialId: r[1] ?? '',
    fiscalYearBE: Math.trunc(num(r[2], 2569)),
    entryDate: r[3] || '2026-01-01',
    partyDescription: r[4] || '-',
    docNo: r[5] ?? '',
    lotId: r[6] ?? '',
    unitPrice: num(r[7], 0),
    inQty: num(r[8], 0),
    inAmount: num(r[9], 0),
    outQty: num(r[10], 0),
    outAmount: num(r[11], 0),
    balanceQty: num(r[12], 0),
    balanceAmount: num(r[13], 0),
    accountingNote: r[14] || 'บันทึกบัญชีพัสดุ',
    sourceType: optStr(r[15]) as StockLedgerEntry['sourceType'],
    vendorName: optStr(r[16]),
    createdAt: optStr(r[17]),
  };
}

export function serializeAssetRow(a: AssetItem): string[] {
  return [
    a.id,
    a.assetCode,
    a.name,
    a.brandModel,
    a.acquiredDate,
    String(a.acquisitionCost),
    a.assignedLocation,
    a.custodianName,
    a.condition,
    a.note,
    a.photoDriveFileId ?? '',
    a.photoUrl ?? '',
    a.storageLocation ?? a.assignedLocation ?? '',
    a.categoryCode ?? '',
    a.conditionStatus ?? '',
    a.locationHistory && a.locationHistory.length > 0 ? JSON.stringify(a.locationHistory) : '',
    a.isArchived ? 'true' : '',
    a.updatedAt ?? '',
  ];
}

export function parseAssetRow(r: string[]): AssetItem | null {
  if (!r[0]) return null;
  let locationHistory: AssetItem['locationHistory'] = [];
  if (r[15]) {
    try {
      const parsed = JSON.parse(r[15]);
      if (Array.isArray(parsed)) locationHistory = parsed;
    } catch {
      locationHistory = [];
    }
  }
  const assignedLocation = r[6] || 'กองสวัสดิการสังคม';
  const storageLocation = optStr(r[12]) ?? assignedLocation;
  const conditionStatus = (optStr(r[14]) as AssetItem['conditionStatus']) ?? 'AVAILABLE';
  return {
    id: r[0],
    assetCode: r[1] || '-',
    name: r[2] || '-',
    brandModel: r[3] ?? '',
    acquiredDate: r[4] || '2026-01-01',
    acquisitionDate: r[4] || '2026-01-01',
    acquisitionCost: num(r[5], 0),
    acquisitionPrice: num(r[5], 0),
    assignedLocation,
    storageLocation,
    custodianName: r[7] || '-',
    condition: (r[8] || 'GOOD') as AssetItem['condition'],
    conditionStatus,
    categoryCode: r[13] ?? '',
    note: r[9] ?? '',
    photoDriveFileId: optStr(r[10]),
    photoUrl: optStr(r[11]),
    locationHistory,
    isArchived: r[16] === 'true',
    updatedAt: r[17] ?? '',
  };
}

export function serializeAssetLoanRow(l: AssetLoan): string[] {
  return [
    l.id,
    l.loanRunningNo,
    String(l.fiscalYearBE),
    l.assetId,
    l.borrowerName,
    l.borrowerPosition,
    l.borrowerDepartment,
    l.purpose,
    l.loanDate,
    l.dueReturnDate,
    l.actualReturnDate ?? '',
    l.conditionBefore,
    l.conditionAfter ?? '',
    l.status,
  ];
}

export function parseAssetLoanRow(r: string[]): AssetLoan | null {
  if (!r[0]) return null;
  return {
    id: r[0],
    loanRunningNo: r[1] || '1',
    fiscalYearBE: Math.trunc(num(r[2], 2569)),
    assetId: r[3] ?? '',
    borrowerName: r[4] || '-',
    borrowerPosition: r[5] || '-',
    borrowerDepartment: r[6] || '-',
    purpose: r[7] || '-',
    loanDate: r[8] || '2026-01-01',
    dueReturnDate: r[9] || '2026-01-01',
    actualReturnDate: optStr(r[10]),
    conditionBefore: r[11] || 'ปกติ ใช้งานได้',
    conditionAfter: optStr(r[12]),
    status: (r[13] || 'PENDING_SIGNATURE') as AssetLoan['status'],
  };
}

export function serializeStaffRow(s: StaffMember): string[] {
  return [
    s.id,
    s.prefix,
    s.fullName,
    s.nickname,
    s.position,
    s.subUnit,
    String(s.usageCount ?? 0),
    s.isActive ? 'true' : 'false',
    s.updatedAt ?? '',
  ];
}

export function parseStaffRow(r: string[]): StaffMember | null {
  if (!r[0]) return null;
  return {
    id: r[0],
    prefix: r[1] ?? '',
    fullName: r[2] || '-',
    nickname: r[3] ?? '',
    position: r[4] || 'เจ้าหน้าที่กองสวัสดิการสังคม',
    subUnit: r[5] || 'กองสวัสดิการสังคม',
    usageCount: Math.max(0, Math.trunc(num(r[6], 0))),
    isActive: r[7] === undefined || r[7] === '' ? true : bool(r[7]),
    updatedAt: optStr(r[8]),
  };
}

export function serializeLineBindingRow(b: LineBinding): string[] {
  return [
    b.lineUserId,
    b.email ?? '',
    b.staffId ?? '',
    b.displayName ?? '',
    b.pictureUrl ?? '',
    b.notifyRequisition ? 'TRUE' : 'FALSE',
    b.notifyLowStock ? 'TRUE' : 'FALSE',
    b.linkedAt || new Date().toISOString(),
    b.isActive ? 'TRUE' : 'FALSE',
  ];
}

export function parseLineBindingRow(r: string[]): LineBinding | null {
  const lineUserId = (r[0] ?? '').trim();
  if (!lineUserId) return null;
  return {
    lineUserId,
    email: (r[1] ?? '').trim().toLowerCase(),
    staffId: (r[2] ?? '').trim(),
    displayName: (r[3] ?? '').trim(),
    pictureUrl: (r[4] ?? '').trim(),
    notifyRequisition: r[5] === undefined || r[5] === '' ? true : bool(r[5]),
    notifyLowStock: r[6] === undefined || r[6] === '' ? true : bool(r[6]),
    linkedAt: (r[7] ?? '').trim() || new Date().toISOString(),
    isActive: r[8] === undefined || r[8] === '' ? true : bool(r[8]),
  };
}

export interface GoogleSheetsInventoryRepositoryOptions {
  client: GoogleSheetsClient;
  cacheTtlMs?: number;
}

export class GoogleSheetsInventoryRepository implements AsyncInventoryRepository {
  readonly mode = 'google-sheets' as const;
  private readonly client: GoogleSheetsClient;
  private readonly cacheTtlMs: number;
  private cache: {record: InventoryStateRecord; expiresAt: number} | null = null;
  private versionCounter = 0;

  constructor(options: GoogleSheetsInventoryRepositoryOptions) {
    this.client = options.client;
    this.cacheTtlMs = options.cacheTtlMs ?? 15_000;
  }

  invalidateCache(): void {
    this.cache = null;
  }

  async load(options: {bypassCache?: boolean} = {}): Promise<InventoryStateRecord> {
    if (!options.bypassCache && this.cache && this.cache.expiresAt > Date.now()) {
      return {
        data: structuredClone(this.cache.record.data),
        version: this.cache.record.version,
        updatedAt: this.cache.record.updatedAt,
      };
    }

    const tabs = await this.client.batchGet();
    let reportSettings: InventoryDomainState['reportSettings'] = undefined;
    const settingsRow = (tabs.Settings ?? []).find(r => r[0] === 'reportSettings');
    if (settingsRow?.[1]) {
      try {
        reportSettings = JSON.parse(settingsRow[1]);
      } catch {
        reportSettings = undefined;
      }
    }
    const state = InventoryDomainStateSchema.parse({
      materials: tabs.Materials.map(parseMaterialRow).filter((x): x is MaterialItem => x !== null),
      lots: tabs.StockLots.map(parseStockLotRow).filter((x): x is StockLot => x !== null),
      requisitions: tabs.Requisitions.map(parseRequisitionRow).filter((x): x is Requisition => x !== null),
      ledger: tabs.LedgerEntries.map(parseLedgerRow).filter((x): x is StockLedgerEntry => x !== null),
      assets: tabs.Assets.map(parseAssetRow).filter((x): x is AssetItem => x !== null),
      assetLoans: tabs.AssetLoans.map(parseAssetLoanRow).filter((x): x is AssetLoan => x !== null),
      staffDirectory: (tabs.StaffDirectory ?? []).map(parseStaffRow).filter((x): x is StaffMember => x !== null),
      lineBindings: (tabs.LineBindings ?? []).map(parseLineBindingRow).filter((x): x is LineBinding => x !== null),
      reportSettings,
    });

    const version = Math.max(
      this.versionCounter,
      state.lots.reduce((sum, lot) => sum + (lot.rowVersion ?? 0), 0) + state.ledger.length,
    );
    const record: InventoryStateRecord = {
      data: state,
      version,
      updatedAt: new Date().toISOString(),
    };
    this.cache = {record, expiresAt: Date.now() + this.cacheTtlMs};
    return {
      data: structuredClone(record.data),
      version: record.version,
      updatedAt: record.updatedAt,
    };
  }

  async save(record: InventoryStateRecord): Promise<InventoryStateRecord> {
    const validated = InventoryDomainStateSchema.parse(record.data);

    // Optimistic concurrency lock check against live StockLots rowVersion in Google Sheets
    const liveTabs = await this.client.batchGet(['StockLots', 'LedgerEntries']);
    const liveLots = liveTabs.StockLots.map(parseStockLotRow).filter((x): x is StockLot => x !== null);
    const liveLotMap = new Map(liveLots.map(l => [l.id, l]));

    const nextLots: StockLot[] = validated.lots.map(lot => {
      const live = liveLotMap.get(lot.id);
      if (!live) {
        return {...lot, rowVersion: Math.max(1, lot.rowVersion ?? 1)};
      }
      if ((live.rowVersion ?? 0) !== (lot.rowVersion ?? 0)) {
        throw new InventoryConflictError();
      }
      const changed =
        live.remainingQty !== lot.remainingQty ||
        live.reservedQty !== lot.reservedQty ||
        live.unitPrice !== lot.unitPrice;
      return changed ? {...lot, rowVersion: (live.rowVersion ?? 0) + 1} : lot;
    });

    const liveLedgerIds = new Set(
      liveTabs.LedgerEntries.map(r => r[0]).filter((id): id is string => Boolean(id)),
    );
    const newLedgerEntries = validated.ledger.filter(e => !liveLedgerIds.has(e.id));

    const tabUpdates: Array<{tab: InventorySheetTab; rows: string[][]}> = [
      {tab: 'Materials', rows: validated.materials.map(serializeMaterialRow)},
      {tab: 'StockLots', rows: nextLots.map(serializeStockLotRow)},
      {tab: 'Requisitions', rows: validated.requisitions.map(serializeRequisitionRow)},
      {tab: 'Assets', rows: validated.assets.map(serializeAssetRow)},
      {tab: 'AssetLoans', rows: validated.assetLoans.map(serializeAssetLoanRow)},
      {tab: 'StaffDirectory', rows: validated.staffDirectory.map(serializeStaffRow)},
      {tab: 'LineBindings', rows: (validated.lineBindings ?? []).map(serializeLineBindingRow)},
      {
        tab: 'Settings',
        rows: validated.reportSettings
          ? [['reportSettings', JSON.stringify(validated.reportSettings), new Date().toISOString()]]
          : [],
      },
    ];

    await this.client.replaceTabs(tabUpdates);
    if (newLedgerEntries.length > 0) {
      await this.client.appendRows(
        'LedgerEntries',
        newLedgerEntries.map(serializeLedgerRow),
      );
    }

    const nextState: InventoryDomainState = {
      ...validated,
      lots: nextLots,
    };
    this.versionCounter = Math.max(this.versionCounter + 1, record.version + 1);
    const saved: InventoryStateRecord = {
      data: structuredClone(nextState),
      version: this.versionCounter,
      updatedAt: new Date().toISOString(),
    };
    this.invalidateCache();
    return saved;
  }

  async update(
    mutator: (current: InventoryDomainState) => InventoryDomainState,
    options: {maxRetries?: number} = {},
  ): Promise<InventoryStateRecord> {
    const maxRetries = Math.max(1, options.maxRetries ?? 3);
    let lastError: unknown;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const current = await this.load({bypassCache: attempt > 1});
        const nextData = mutator(current.data);
        return await this.save({...current, data: nextData});
      } catch (e) {
        if (e instanceof InventoryConflictError && attempt < maxRetries) {
          lastError = e;
          this.invalidateCache();
          continue;
        }
        throw e;
      }
    }
    throw lastError instanceof Error ? lastError : new InventoryConflictError();
  }
}
