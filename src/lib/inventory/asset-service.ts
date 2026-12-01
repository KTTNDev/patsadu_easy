import {AssetItemSchema, AssetLocationLogSchema} from './schema';
import type {
  AssetCondition,
  AssetConditionStatus,
  AssetItem,
  AssetLocationLog,
  InventoryDomainState,
} from './types';

export const DEFAULT_ASSET_LOCATIONS = [
  'ห้องธุรการ',
  'ห้องประชุม',
  'ห้องผู้อำนวยการกอง',
  'ห้องเก็บพัสดุ',
  'กองสวัสดิการสังคม',
] as const;

export function effectiveAssetLocation(asset: Pick<AssetItem, 'storageLocation' | 'assignedLocation'>): string {
  return (asset.storageLocation || asset.assignedLocation || '').trim();
}

export const ASSET_CATEGORIES: readonly string[] = [
  'ครุภัณฑ์สำนักงาน',
  'ครุภัณฑ์คอมพิวเตอร์',
  'ครุภัณฑ์ไฟฟ้าและวิทยุ',
  'ครุภัณฑ์โฆษณาและเผยแพร่',
  'ครุภัณฑ์ยานพาหนะและขนส่ง',
  'ครุภัณฑ์งานบ้านงานครัว',
  'ครุภัณฑ์ก่อสร้าง',
  'ครุภัณฑ์การเกษตร',
  'ครุภัณฑ์วิทยาศาสตร์หรือการแพทย์',
  'ครุภัณฑ์กีฬา',
  'ครุภัณฑ์ดนตรีและนาฏศิลป์',
  'ครุภัณฑ์สำรวจ',
  'ครุภัณฑ์อื่น',
];

export function extractSavedAssetCategories(assets: readonly AssetItem[]): string[] {
  const seen = new Set<string>(ASSET_CATEGORIES);
  for (const a of assets) {
    const cat = (a.categoryCode ?? '').trim();
    if (cat) seen.add(cat);
  }
  return Array.from(seen);
}

export function extractSavedAssetLocations(assets: readonly AssetItem[]): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const a of assets) {
    const loc = effectiveAssetLocation(a);
    if (loc && !seen.has(loc)) {
      seen.add(loc);
      ordered.push(loc);
    }
    for (const log of a.locationHistory ?? []) {
      const to = log.toLocation.trim();
      if (to && !seen.has(to)) {
        seen.add(to);
        ordered.push(to);
      }
    }
  }
  for (const def of DEFAULT_ASSET_LOCATIONS) {
    if (!seen.has(def)) {
      seen.add(def);
      ordered.push(def);
    }
  }
  return ordered;
}

export function mapConditionStatusToLegacy(status: AssetConditionStatus): AssetCondition {
  switch (status) {
    case 'MAINTENANCE':
      return 'DAMAGED_REPAIRABLE';
    case 'DISPOSED':
      return 'UNSERVICEABLE_DISPOSE';
    case 'AVAILABLE':
    case 'LOANED':
    default:
      return 'GOOD';
  }
}

export function mapLegacyConditionToStatus(
  condition: AssetCondition,
  hasActiveLoan = false,
): AssetConditionStatus {
  if (hasActiveLoan) return 'LOANED';
  if (condition === 'DAMAGED_REPAIRABLE') return 'MAINTENANCE';
  if (condition === 'UNSERVICEABLE_DISPOSE' || condition === 'MISSING') return 'DISPOSED';
  return 'AVAILABLE';
}

export interface CreateAssetInput {
  id?: string;
  assetCode: string;
  name: string;
  brandModel?: string;
  categoryCode?: string;
  storageLocation?: string;
  assignedLocation?: string;
  custodianName?: string;
  acquiredDate?: string;
  acquisitionDate?: string;
  acquisitionCost?: number;
  acquisitionPrice?: number;
  condition?: AssetCondition;
  conditionStatus?: AssetConditionStatus;
  note?: string;
  photoDriveFileId?: string;
  photoUrl?: string;
  movedBy?: string;
}

export function createAssetItem(
  state: InventoryDomainState,
  input: CreateAssetInput,
): {state: InventoryDomainState; asset: AssetItem} {
  const now = new Date().toISOString();
  const today = now.slice(0, 10);
  const loc = (input.storageLocation ?? input.assignedLocation ?? '').trim();
  const dateStr = (input.acquisitionDate || input.acquiredDate || today).trim();
  const price = input.acquisitionPrice ?? input.acquisitionCost ?? 0;
  const conditionStatus: AssetConditionStatus =
    input.conditionStatus ?? (input.condition ? mapLegacyConditionToStatus(input.condition) : 'AVAILABLE');
  const condition: AssetCondition = input.condition ?? mapConditionStatusToLegacy(conditionStatus);

  const initialHistory: AssetLocationLog[] = loc
    ? [
        AssetLocationLogSchema.parse({
          id: globalThis.crypto.randomUUID(),
          fromLocation: '',
          toLocation: loc,
          movedBy: input.movedBy?.trim() || input.custodianName?.trim() || 'เจ้าหน้าที่พัสดุ',
          note: 'บันทึกที่เก็บเริ่มต้น',
          movedAt: now,
        }),
      ]
    : [];

  const asset = AssetItemSchema.parse({
    id: input.id || globalThis.crypto.randomUUID(),
    assetCode: input.assetCode.trim(),
    name: input.name.trim(),
    brandModel: input.brandModel?.trim() ?? '',
    categoryCode: input.categoryCode?.trim() ?? '',
    acquiredDate: /^\d{4}-\d{2}-\d{2}$/.test(dateStr) ? dateStr : today,
    acquisitionDate: dateStr,
    acquisitionCost: price,
    acquisitionPrice: price,
    assignedLocation: loc || 'กองสวัสดิการสังคม',
    storageLocation: loc,
    custodianName: input.custodianName?.trim() || 'เจ้าหน้าที่พัสดุ',
    condition,
    conditionStatus,
    note: input.note?.trim() ?? '',
    photoDriveFileId: input.photoDriveFileId,
    photoUrl: input.photoUrl,
    locationHistory: initialHistory,
    isArchived: false,
    updatedAt: now,
  });

  return {
    state: {...state, assets: [...state.assets, asset]},
    asset,
  };
}

export interface UpdateAssetInput {
  assetCode?: string;
  name?: string;
  brandModel?: string;
  categoryCode?: string;
  storageLocation?: string;
  assignedLocation?: string;
  custodianName?: string;
  acquiredDate?: string;
  acquisitionDate?: string;
  acquisitionCost?: number;
  acquisitionPrice?: number;
  condition?: AssetCondition;
  conditionStatus?: AssetConditionStatus;
  note?: string;
  photoDriveFileId?: string;
  photoUrl?: string;
  isArchived?: boolean;
  movedBy?: string;
  moveNote?: string;
}

export function updateAssetItem(
  state: InventoryDomainState,
  assetId: string,
  patch: UpdateAssetInput,
): {state: InventoryDomainState; asset: AssetItem} {
  const existing = state.assets.find(a => a.id === assetId);
  if (!existing) {
    throw new Error('ไม่พบรายการครุภัณฑ์ที่ต้องการแก้ไข');
  }

  const now = new Date().toISOString();
  const prevLoc = effectiveAssetLocation(existing);
  const nextLocRaw = patch.storageLocation ?? patch.assignedLocation;
  const nextLoc = nextLocRaw !== undefined ? nextLocRaw.trim() : prevLoc;

  let locationHistory = [...(existing.locationHistory ?? [])];
  if (nextLocRaw !== undefined && nextLoc && nextLoc !== prevLoc) {
    locationHistory = [
      AssetLocationLogSchema.parse({
        id: globalThis.crypto.randomUUID(),
        fromLocation: prevLoc,
        toLocation: nextLoc,
        movedBy: patch.movedBy?.trim() || patch.custodianName?.trim() || existing.custodianName || '',
        note: patch.moveNote?.trim() || 'แก้ไขที่เก็บครุภัณฑ์',
        movedAt: now,
      }),
      ...locationHistory,
    ];
  }

  const nextPrice =
    patch.acquisitionPrice ?? patch.acquisitionCost ?? existing.acquisitionPrice ?? existing.acquisitionCost;
  const nextDate =
    patch.acquisitionDate ?? patch.acquiredDate ?? existing.acquisitionDate ?? existing.acquiredDate;
  const nextStatus =
    patch.conditionStatus ??
    (patch.condition ? mapLegacyConditionToStatus(patch.condition) : existing.conditionStatus);
  const nextCondition =
    patch.condition ??
    (patch.conditionStatus ? mapConditionStatusToLegacy(patch.conditionStatus) : existing.condition);

  const updated = AssetItemSchema.parse({
    ...existing,
    ...patch,
    id: existing.id,
    assetCode: patch.assetCode !== undefined ? patch.assetCode.trim() : existing.assetCode,
    name: patch.name !== undefined ? patch.name.trim() : existing.name,
    brandModel: patch.brandModel !== undefined ? patch.brandModel.trim() : existing.brandModel,
    categoryCode: patch.categoryCode !== undefined ? patch.categoryCode.trim() : existing.categoryCode,
    storageLocation: nextLoc,
    assignedLocation: nextLoc || existing.assignedLocation || 'กองสวัสดิการสังคม',
    acquisitionPrice: nextPrice,
    acquisitionCost: nextPrice,
    acquisitionDate: nextDate,
    acquiredDate: /^\d{4}-\d{2}-\d{2}$/.test(nextDate) ? nextDate : existing.acquiredDate,
    conditionStatus: nextStatus,
    condition: nextCondition,
    locationHistory,
    updatedAt: now,
  });

  return {
    state: {
      ...state,
      assets: state.assets.map(a => (a.id === assetId ? updated : a)),
    },
    asset: updated,
  };
}

export function moveAssetLocation(
  state: InventoryDomainState,
  assetId: string,
  input: {toLocation: string; movedBy?: string; note?: string},
): {state: InventoryDomainState; asset: AssetItem; log: AssetLocationLog} {
  const existing = state.assets.find(a => a.id === assetId);
  if (!existing) {
    throw new Error('ไม่พบรายการครุภัณฑ์ที่ต้องการย้ายที่เก็บ');
  }
  const toLocation = input.toLocation.trim();
  if (!toLocation) {
    throw new Error('กรุณาระบุที่เก็บ / จุดติดตั้งปลายทาง');
  }

  const now = new Date().toISOString();
  const fromLocation = effectiveAssetLocation(existing);
  const log = AssetLocationLogSchema.parse({
    id: globalThis.crypto.randomUUID(),
    fromLocation,
    toLocation,
    movedBy: input.movedBy?.trim() || existing.custodianName || 'เจ้าหน้าที่พัสดุ',
    note: input.note?.trim() || '',
    movedAt: now,
  });

  const updated: AssetItem = AssetItemSchema.parse({
    ...existing,
    storageLocation: toLocation,
    assignedLocation: toLocation,
    locationHistory: [log, ...(existing.locationHistory ?? [])],
    updatedAt: now,
  });

  return {
    state: {
      ...state,
      assets: state.assets.map(a => (a.id === assetId ? updated : a)),
    },
    asset: updated,
    log,
  };
}
