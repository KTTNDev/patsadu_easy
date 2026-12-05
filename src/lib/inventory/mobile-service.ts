import {extractSavedAssetLocations} from './asset-service';
import {
  availableQty,
  createRequisitionDraft,
  getMaterialStockTotals,
  recordStockIntake,
  sortLotsFifo,
  transitionRequisitionStatus,
} from './fifo-engine';
import {MaterialItemSchema, StaffMemberSchema} from './schema';
import type {
  AssetItem,
  AssetLoan,
  CategoryCode,
  InventoryDomainState,
  MaterialItem,
  OptWsAgencyMeta,
  Requisition,
  StaffMember,
  StockLedgerEntry,
  StockLot,
  StockLotSourceType,
} from './types';

export interface MobileMaterialSummary {
  id: string;
  ledgerSeqNo: number;
  code: string;
  name: string;
  categoryCode: CategoryCode;
  categoryType: string;
  specification: string;
  unit: string;
  storageLocation: string;
  maxStockQty?: number | null;
  minStockQty: number;
  photoDriveFileId?: string;
  photoUrl?: string;
  isArchived: boolean;
  availableQty: number;
  remainingQty: number;
  reservedQty: number;
  latestUnitPrice: number;
  isLowStock: boolean;
  hasHistory: boolean;
  updatedAt?: string;
}

export interface MobileInventorySyncPayload {
  storageMode: 'google-sheets' | 'local';
  version: number;
  updatedAt: string;
  materials: MobileMaterialSummary[];
  lots: StockLot[];
  activeLots: StockLot[];
  requisitions: Requisition[];
  pendingRequisitions: Requisition[];
  ledger: StockLedgerEntry[];
  assets: AssetItem[];
  assetLoans: AssetLoan[];
  activeLoans: AssetLoan[];
  savedLocations: string[];
  staffDirectory: StaffMember[];
  frequentStaff: Array<{name: string; position: string}>;
  reportSettings?: OptWsAgencyMeta;
}

export const DEFAULT_DIVISION_STAFF: readonly Omit<StaffMember, 'id'>[] = [
  {
    prefix: 'นางสาว',
    fullName: 'นางสาวณกัญญา ดีเบา',
    nickname: 'พี่ณกัญญา',
    position: 'ผู้ช่วยนักพัฒนาชุมชน',
    subUnit: 'กองสวัสดิการสังคม',
    usageCount: 3,
    isActive: true,
  },
  {
    prefix: 'นางสาว',
    fullName: 'นางสาวสุธาสินี ชูช่วย',
    nickname: 'คุณสุธาสินี',
    position: 'นักพัฒนาชุมชนชำนาญการ',
    subUnit: 'กองสวัสดิการสังคม',
    usageCount: 2,
    isActive: true,
  },
  {
    prefix: 'นาง',
    fullName: 'นางสุภาพร ใจดี',
    nickname: 'ผอ.กองฯ',
    position: 'ผู้อำนวยการกองสวัสดิการสังคม',
    subUnit: 'กองสวัสดิการสังคม',
    usageCount: 1,
    isActive: true,
  },
];

export function listActiveStaffSorted(staff: readonly StaffMember[]): StaffMember[] {
  return staff
    .filter(s => s.isActive !== false)
    .sort((a, b) => (b.usageCount ?? 0) - (a.usageCount ?? 0) || a.fullName.localeCompare(b.fullName, 'th'));
}

export function createStaffMember(
  state: InventoryDomainState,
  input: {
    id?: string;
    prefix?: string;
    fullName: string;
    nickname?: string;
    position: string;
    subUnit?: string;
    usageCount?: number;
  },
): {state: InventoryDomainState; staff: StaffMember} {
  const created = StaffMemberSchema.parse({
    id: input.id ?? `staff-${globalThis.crypto.randomUUID().slice(0, 8)}`,
    prefix: input.prefix ?? '',
    fullName: input.fullName,
    nickname: input.nickname ?? '',
    position: input.position,
    subUnit: input.subUnit ?? 'กองสวัสดิการสังคม',
    usageCount: input.usageCount ?? 0,
    isActive: true,
    updatedAt: new Date().toISOString(),
  });
  return {
    staff: created,
    state: {
      ...state,
      staffDirectory: [...(state.staffDirectory ?? []), created],
    },
  };
}

export function updateStaffMember(
  state: InventoryDomainState,
  staffId: string,
  patch: Partial<Omit<StaffMember, 'id'>>,
): {state: InventoryDomainState; staff: StaffMember} {
  const existing = (state.staffDirectory ?? []).find(s => s.id === staffId);
  if (!existing) throw new Error('ไม่พบรายชื่อเจ้าหน้าที่ที่ต้องการแก้ไข');
  const updated = StaffMemberSchema.parse({
    ...existing,
    ...patch,
    id: existing.id,
    updatedAt: new Date().toISOString(),
  });
  return {
    staff: updated,
    state: {
      ...state,
      staffDirectory: (state.staffDirectory ?? []).map(s => (s.id === staffId ? updated : s)),
    },
  };
}

export function deleteOrDeactivateStaffMember(
  state: InventoryDomainState,
  staffId: string,
  permanent = false,
): {state: InventoryDomainState; action: 'DELETED' | 'DEACTIVATED'} {
  const existing = (state.staffDirectory ?? []).find(s => s.id === staffId);
  if (!existing) throw new Error('ไม่พบรายชื่อเจ้าหน้าที่ที่ต้องการลบ');
  const usedInReqs =
    existing.usageCount > 0 ||
    state.requisitions.some(
      r =>
        r.requesterId === staffId ||
        r.receiverId === staffId ||
        r.requesterName === existing.fullName,
    );
  if (!permanent && usedInReqs) {
    return {
      action: 'DEACTIVATED',
      state: {
        ...state,
        staffDirectory: (state.staffDirectory ?? []).map(s =>
          s.id === staffId ? {...s, isActive: false, updatedAt: new Date().toISOString()} : s,
        ),
      },
    };
  }
  return {
    action: 'DELETED',
    state: {
      ...state,
      staffDirectory: (state.staffDirectory ?? []).filter(s => s.id !== staffId),
    },
  };
}

export function incrementStaffUsage(
  state: InventoryDomainState,
  targets: Array<{id?: string; fullName?: string}>,
): InventoryDomainState {
  const list = state.staffDirectory ?? [];
  if (list.length === 0) return state;
  const matchedIds = new Set<string>();
  for (const t of targets) {
    const found = list.find(
      s => (t.id && s.id === t.id) || (t.fullName && s.fullName.trim() === t.fullName.trim()),
    );
    if (found) matchedIds.add(found.id);
  }
  if (matchedIds.size === 0) return state;
  return {
    ...state,
    staffDirectory: list.map(s =>
      matchedIds.has(s.id)
        ? {...s, usageCount: (s.usageCount ?? 0) + 1, updatedAt: new Date().toISOString()}
        : s,
    ),
  };
}

export function currentThaiFiscalYearBE(now = new Date()): number {
  return now.getFullYear() + 543 + (now.getMonth() >= 9 ? 1 : 0);
}

export function todayBangkokIsoDate(now = new Date()): string {
  return now.toLocaleDateString('en-CA', {timeZone: 'Asia/Bangkok'});
}

export function buildMobileSyncPayload(
  state: InventoryDomainState,
  meta: {storageMode: 'google-sheets' | 'local'; version: number; updatedAt: string},
): MobileInventorySyncPayload {
  const ledgerMaterialIds = new Set(state.ledger.map(e => e.materialId));
  const lotMaterialIds = new Set(state.lots.map(l => l.materialId));
  const reqMaterialIds = new Set(
    state.requisitions.flatMap(r => r.lines.map(l => l.materialId)),
  );

  const materials: MobileMaterialSummary[] = state.materials
    .map(m => {
      const totals = getMaterialStockTotals(state.lots, m.id);
      const sortedLots = sortLotsFifo(state.lots, m.id);
      const latestUnitPrice = sortedLots.at(-1)?.unitPrice ?? 0;
      const hasHistory =
        ledgerMaterialIds.has(m.id) || lotMaterialIds.has(m.id) || reqMaterialIds.has(m.id);
      return {
        id: m.id,
        ledgerSeqNo: m.ledgerSeqNo,
        code: m.code,
        name: m.name,
        categoryCode: m.categoryCode,
        categoryType: m.categoryType,
        specification: m.specification,
        unit: m.unit,
        storageLocation: m.storageLocation,
        maxStockQty: m.maxStockQty ?? null,
        minStockQty: m.minStockQty,
        photoDriveFileId: m.photoDriveFileId,
        photoUrl: m.photoUrl,
        isArchived: m.isArchived ?? false,
        availableQty: totals.availableQty,
        remainingQty: totals.remainingQty,
        reservedQty: totals.reservedQty,
        latestUnitPrice,
        isLowStock: totals.availableQty > 0 && totals.availableQty <= m.minStockQty,
        hasHistory,
        updatedAt: m.updatedAt,
      };
    })
    .sort((a, b) => a.categoryCode.localeCompare(b.categoryCode) || a.name.localeCompare(b.name, 'th'));

  const activeLots = sortLotsFifo(state.lots).filter(lot => availableQty(lot) > 0);
  const pendingRequisitions = state.requisitions
    .filter(r => r.status === 'PENDING_SIGNATURE')
    .sort((a, b) => b.requestDate.localeCompare(a.requestDate) || b.requisitionRunningNo.localeCompare(a.requisitionRunningNo));

  const activeLoans = state.assetLoans.filter(
    l => l.status === 'ACTIVE_LOAN' || l.status === 'PENDING_SIGNATURE',
  );

  const effectiveStaff: StaffMember[] =
    (state.staffDirectory ?? []).length > 0
      ? state.staffDirectory
      : DEFAULT_DIVISION_STAFF.map((s, idx) => ({...s, id: `seed-staff-${idx + 1}`}));
  const staffDirectory = listActiveStaffSorted(effectiveStaff);

  const staffMap = new Map<string, string>();
  for (const s of staffDirectory) {
    staffMap.set(s.fullName, s.position);
  }
  for (const r of state.requisitions) {
    if (r.requesterName.trim() && !staffMap.has(r.requesterName.trim())) {
      staffMap.set(r.requesterName.trim(), r.requesterPosition.trim() || 'เจ้าหน้าที่กองสวัสดิการสังคม');
    }
  }
  const frequentStaff = [...staffMap.entries()]
    .slice(0, 12)
    .map(([name, position]) => ({name, position}));

  return {
    storageMode: meta.storageMode,
    version: meta.version,
    updatedAt: meta.updatedAt,
    materials,
    lots: state.lots,
    activeLots,
    requisitions: state.requisitions,
    pendingRequisitions,
    ledger: state.ledger,
    assets: state.assets,
    assetLoans: state.assetLoans,
    activeLoans,
    savedLocations: extractSavedAssetLocations(state.assets),
    staffDirectory,
    frequentStaff,
    reportSettings: state.reportSettings,
  };
}

export interface CreateMaterialInput {
  id?: string;
  code?: string;
  name: string;
  categoryCode: CategoryCode;
  categoryType: string;
  specification?: string;
  unit: string;
  storageLocation?: string;
  maxStockQty?: number | null;
  minStockQty?: number;
  photoDriveFileId?: string;
  photoUrl?: string;
}

export function createMaterialItem(
  state: InventoryDomainState,
  input: CreateMaterialInput,
): {state: InventoryDomainState; material: MaterialItem} {
  const nextSeq = state.materials.reduce((m, item) => Math.max(m, item.ledgerSeqNo), 0) + 1;
  const material = MaterialItemSchema.parse({
    id: input.id ?? globalThis.crypto.randomUUID(),
    ledgerSeqNo: nextSeq,
    code: input.code ?? '',
    name: input.name,
    categoryCode: input.categoryCode,
    categoryType: input.categoryType,
    specification: input.specification ?? '',
    unit: input.unit,
    storageLocation: input.storageLocation ?? 'กองสวัสดิการสังคม',
    maxStockQty: input.maxStockQty ?? null,
    minStockQty: input.minStockQty ?? 5,
    photoDriveFileId: input.photoDriveFileId,
    photoUrl: input.photoUrl,
    isArchived: false,
    updatedAt: new Date().toISOString(),
  });
  return {
    state: {...state, materials: [...state.materials, material]},
    material,
  };
}

export function updateMaterialItem(
  state: InventoryDomainState,
  materialId: string,
  patch: Partial<Omit<MaterialItem, 'id' | 'ledgerSeqNo'>>,
): {state: InventoryDomainState; material: MaterialItem} {
  const existing = state.materials.find(m => m.id === materialId);
  if (!existing) {
    throw new Error('ไม่พบรายการวัสดุที่ต้องการแก้ไข');
  }
  const updated = MaterialItemSchema.parse({
    ...existing,
    ...patch,
    id: existing.id,
    ledgerSeqNo: existing.ledgerSeqNo,
    updatedAt: new Date().toISOString(),
  });
  return {
    state: {
      ...state,
      materials: state.materials.map(m => (m.id === materialId ? updated : m)),
    },
    material: updated,
  };
}

/**
 * Safe Delete Rule (Spec 09 §3.2):
 * - If item has 0 historical ledger entries, lots, and requisition lines -> permanent DELETE.
 * - If item has any historical stock movements -> soft-archive (`isArchived: true`) so past
 *   fiscal year reports on PC never break.
 */
export function deleteOrArchiveMaterialItem(
  state: InventoryDomainState,
  materialId: string,
): {state: InventoryDomainState; action: 'DELETED' | 'ARCHIVED'} {
  const existing = state.materials.find(m => m.id === materialId);
  if (!existing) {
    throw new Error('ไม่พบรายการวัสดุที่ต้องการลบ');
  }

  const hasHistory =
    state.ledger.some(e => e.materialId === materialId) ||
    state.lots.some(l => l.materialId === materialId) ||
    state.requisitions.some(r => r.lines.some(line => line.materialId === materialId));

  if (!hasHistory) {
    return {
      action: 'DELETED',
      state: {
        ...state,
        materials: state.materials.filter(m => m.id !== materialId),
      },
    };
  }

  const archived: MaterialItem = {
    ...existing,
    isArchived: true,
    updatedAt: new Date().toISOString(),
  };
  return {
    action: 'ARCHIVED',
    state: {
      ...state,
      materials: state.materials.map(m => (m.id === materialId ? archived : m)),
    },
  };
}

export interface MobileQuickRequisitionInput {
  fiscalYearBE?: number;
  requestDate?: string;
  requesterName: string;
  requesterPosition?: string;
  requesterId?: string;
  receiverName?: string;
  receiverPosition?: string;
  receiverId?: string;
  issuerName?: string;
  issuerPosition?: string;
  purpose?: string;
  mode: 'RESERVE' | 'COMMIT_NOW';
  signedPhotoUrl?: string;
  lines: Array<{materialId: string; requestedQty: number}>;
}

export function createMobileRequisition(
  state: InventoryDomainState,
  input: MobileQuickRequisitionInput,
): {state: InventoryDomainState; requisition: Requisition} {
  const fiscalYearBE = input.fiscalYearBE ?? currentThaiFiscalYearBE();
  const requestDate = input.requestDate ?? todayBangkokIsoDate();
  const sameYearCount = state.requisitions.filter(r => r.fiscalYearBE === fiscalYearBE).length;
  const runningNo = String(sameYearCount + 1).padStart(2, '0');

  const draftRes = createRequisitionDraft(state, {
    requisitionRunningNo: runningNo,
    fiscalYearBE,
    requestDate,
    requesterName: input.requesterName.trim(),
    requesterPosition: input.requesterPosition?.trim() || 'เจ้าหน้าที่กองสวัสดิการสังคม',
    receiverName: input.receiverName?.trim() || undefined,
    receiverPosition: input.receiverPosition?.trim() || undefined,
    issuerName: input.issuerName?.trim() || state.reportSettings?.defaultIssuerName?.trim() || 'นางสาววีนัส ลิมปนะวิทย์',
    issuerPosition: input.issuerPosition?.trim() || state.reportSettings?.defaultIssuerPosition?.trim() || 'ผู้ช่วยเจ้าพนักงานธุรการ',
    purpose: input.purpose?.trim() || 'เบิกวัสดุเพื่อใช้ในการปฏิบัติราชการ (บันทึกจากมือถือ)',
    lines: input.lines,
  });

  let next = transitionRequisitionStatus(
    draftRes.state,
    draftRes.requisition.id,
    'SUBMIT_FOR_SIGNATURE',
  );

  if (input.mode === 'COMMIT_NOW') {
    next = transitionRequisitionStatus(
      next.state,
      draftRes.requisition.id,
      'COMMIT_AFTER_SIGNATURE',
      {
        committedDate: requestDate,
        signedScanAttachmentPath: input.signedPhotoUrl,
      },
    );
    if (input.signedPhotoUrl) {
      next = {
        ...next,
        requisition: {...next.requisition, signedPhotoUrl: input.signedPhotoUrl},
        state: {
          ...next.state,
          requisitions: next.state.requisitions.map(r =>
            r.id === next.requisition.id ? {...r, signedPhotoUrl: input.signedPhotoUrl} : r,
          ),
        },
      };
    }
  }

  const incrementedState = incrementStaffUsage(next.state, [
    {id: input.requesterId, fullName: input.requesterName},
    ...(input.receiverName && input.receiverName !== input.requesterName
      ? [{id: input.receiverId, fullName: input.receiverName}]
      : []),
  ]);

  return {
    ...next,
    state: incrementedState,
  };
}

export interface MobileQuickIntakeInput {
  materialId?: string;
  newMaterial?: CreateMaterialInput;
  fiscalYearBE?: number;
  receivedDate?: string;
  sourceType?: StockLotSourceType;
  sourceLabel?: string;
  vendorName?: string;
  referenceDocNo?: string;
  unitPrice: number;
  initialQty: number;
}

export function recordMobileStockIntake(
  state: InventoryDomainState,
  input: MobileQuickIntakeInput,
): {state: InventoryDomainState; materialId: string; lotId: string} {
  let working = state;
  let materialId = input.materialId;
  if (!materialId) {
    if (!input.newMaterial) {
      throw new Error('กรุณาเลือกวัสดุเดิมหรือระบุข้อมูลวัสดุใหม่');
    }
    const created = createMaterialItem(working, input.newMaterial);
    working = created.state;
    materialId = created.material.id;
  }

  const vendorName = input.vendorName?.trim() || undefined;
  const resolvedSourceType = input.sourceType ?? 'PURCHASE';
  const res = recordStockIntake(working, {
    materialId,
    fiscalYearBE: input.fiscalYearBE ?? currentThaiFiscalYearBE(),
    receivedDate: input.receivedDate ?? todayBangkokIsoDate(),
    sourceType: resolvedSourceType,
    vendorName,
    sourceLabel:
      input.sourceLabel?.trim() ||
      (vendorName ? `ซื้อจาก ${vendorName}` : resolvedSourceType === 'PURCHASE' ? 'ซื้อ' : undefined),
    referenceDocNo: input.referenceDocNo?.trim() ?? '',
    unitPrice: input.unitPrice,
    initialQty: input.initialQty,
  });

  return {state: res.state, materialId, lotId: res.lot.id};
}
