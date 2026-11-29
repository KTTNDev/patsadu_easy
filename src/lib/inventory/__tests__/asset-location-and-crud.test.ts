import {describe, expect, it} from 'vitest';
import {
  createAssetItem,
  effectiveAssetLocation,
  extractSavedAssetLocations,
  moveAssetLocation,
  updateAssetItem,
} from '../asset-service';
import {
  AssetDeletionGuardError,
  DELETE_CONFIRM_KEYWORD,
  evaluateAssetDeletion,
  executeAssetDeletion,
} from '../delete-guard';
import {AssetItemSchema, InventoryDomainStateSchema} from '../schema';
import {parseAssetRow, serializeAssetRow} from '../storage/sheets-repository';

function emptyState() {
  return InventoryDomainStateSchema.parse({});
}

describe('Phase 20: Asset Location Tracking & Full CRUD', () => {
  it('parses legacy AssetItem without Phase 20 fields cleanly (backward compatibility)', () => {
    const legacy = AssetItemSchema.parse({
      id: 'legacy-1',
      assetCode: '7440-001-0001/67',
      name: 'คอมพิวเตอร์ตั้งโต๊ะ',
      brandModel: 'Dell OptiPlex',
      acquiredDate: '2024-05-10',
      acquisitionCost: 18500,
      assignedLocation: 'ห้องธุรการ',
      custodianName: 'นางสาวสมหญิง ใจดี',
      condition: 'GOOD',
      note: '',
    });

    expect(legacy.locationHistory).toEqual([]);
    expect(legacy.isArchived).toBe(false);
    expect(effectiveAssetLocation(legacy)).toBe('ห้องธุรการ');
  });

  it('creates an asset with photo and storageLocation and updates with auto location log', () => {
    const state0 = emptyState();
    const created = createAssetItem(state0, {
      assetCode: '7440-001-0009/69',
      name: 'เครื่องโปรเจกเตอร์ Epson',
      brandModel: 'EB-X51',
      storageLocation: 'ห้องธุรการ',
      custodianName: 'นายสมชาย พัสดุ',
      acquisitionDate: '2026-01-15',
      acquisitionPrice: 14900,
      conditionStatus: 'AVAILABLE',
      photoUrl: '/api/inventory/photos/test-photo-1',
      photoDriveFileId: 'drive-file-1',
    });

    expect(created.asset.storageLocation).toBe('ห้องธุรการ');
    expect(created.asset.assignedLocation).toBe('ห้องธุรการ');
    expect(created.asset.photoUrl).toBe('/api/inventory/photos/test-photo-1');
    expect(created.state.assets).toHaveLength(1);

    // Updating storageLocation directly should prepend a locationHistory log automatically
    const updated = updateAssetItem(created.state, created.asset.id, {
      storageLocation: 'ห้องประชุม',
      conditionStatus: 'MAINTENANCE',
      movedBy: 'นางสาวมาลี',
    });

    expect(updated.asset.storageLocation).toBe('ห้องประชุม');
    expect(updated.asset.conditionStatus).toBe('MAINTENANCE');
    expect(updated.asset.condition).toBe('DAMAGED_REPAIRABLE');
    expect(updated.asset.locationHistory.length).toBeGreaterThanOrEqual(2);
    expect(updated.asset.locationHistory[0]?.fromLocation).toBe('ห้องธุรการ');
    expect(updated.asset.locationHistory[0]?.toLocation).toBe('ห้องประชุม');
    expect(updated.asset.locationHistory[0]?.movedBy).toBe('นางสาวมาลี');
  });

  it('records persistent chronological locationHistory on moveAssetLocation (newest first)', () => {
    const state0 = emptyState();
    const {state: s1, asset} = createAssetItem(state0, {
      assetCode: '7440-002-0001/69',
      name: 'กล้องถ่ายรูปดิจิทัล',
      storageLocation: 'ห้องธุรการ',
    });

    const m1 = moveAssetLocation(s1, asset.id, {
      toLocation: 'ห้องประชุม',
      movedBy: 'นายก้อง',
      note: 'ใช้ถ่ายภาพประชุมสภา',
    });
    expect(m1.asset.storageLocation).toBe('ห้องประชุม');
    expect(m1.asset.locationHistory[0]?.fromLocation).toBe('ห้องธุรการ');
    expect(m1.asset.locationHistory[0]?.toLocation).toBe('ห้องประชุม');

    const m2 = moveAssetLocation(m1.state, asset.id, {
      toLocation: 'ห้องผู้อำนวยการกอง',
      movedBy: 'นางสาวแพรว',
      note: 'เก็บเข้าตู้เซฟ',
    });
    expect(m2.asset.storageLocation).toBe('ห้องผู้อำนวยการกอง');
    expect(m2.asset.locationHistory[0]?.toLocation).toBe('ห้องผู้อำนวยการกอง');
    expect(m2.asset.locationHistory[1]?.toLocation).toBe('ห้องประชุม');

    const locations = extractSavedAssetLocations(m2.state.assets);
    expect(locations).toContain('ห้องผู้อำนวยการกอง');
    expect(locations).toContain('ห้องธุรการ');
  });

  it('enforces two-step typed confirmation and safe delete guards (BLOCKED, ARCHIVE_ONLY, HARD_DELETE)', () => {
    const state0 = emptyState();
    const {state: s1, asset} = createAssetItem(state0, {
      assetCode: '7440-003-0001/69',
      name: 'เครื่องเสียงพกพา',
      storageLocation: 'ห้องเก็บของ',
      photoDriveFileId: 'photo-del-1',
    });

    // 1. Wrong confirmation phrase throws
    expect(() => executeAssetDeletion(s1, asset.id, 'ลบเลย')).toThrow(AssetDeletionGuardError);

    // 2. Clean asset with no loans => HARD_DELETE_ALLOWED
    const evalClean = evaluateAssetDeletion(s1, asset.id);
    expect(evalClean.mode).toBe('HARD_DELETE_ALLOWED');
    const delRes = executeAssetDeletion(s1, asset.id, DELETE_CONFIRM_KEYWORD);
    expect(delRes.action).toBe('DELETED');
    expect(delRes.state.assets).toHaveLength(0);
    expect(delRes.cleanupPhotoDriveFileId).toBe('photo-del-1');

    // 3. Asset with returned loan history => ARCHIVE_ONLY
    const stateWithReturnedLoan = {
      ...s1,
      assetLoans: [
        {
          id: 'loan-ret-1',
          loanRunningNo: '01',
          fiscalYearBE: 2569,
          assetId: asset.id,
          borrowerName: 'นายทดสอบ เคยยืม',
          borrowerPosition: 'นักพัฒนาชุมชน',
          borrowerDepartment: 'กองสวัสดิการสังคม',
          purpose: 'ออกพื้นที่',
          loanDate: '2026-01-10',
          dueReturnDate: '2026-01-12',
          actualReturnDate: '2026-01-12',
          conditionBefore: 'ปกติ',
          conditionAfter: 'ปกติ',
          status: 'RETURNED' as const,
        },
      ],
    };
    const evalHist = evaluateAssetDeletion(stateWithReturnedLoan, asset.id);
    expect(evalHist.mode).toBe('ARCHIVE_ONLY');
    const archRes = executeAssetDeletion(stateWithReturnedLoan, asset.id, asset.name, 'ชำรุดรอจำหน่าย');
    expect(archRes.action).toBe('ARCHIVED');
    expect(archRes.state.assets[0]?.isArchived).toBe(true);

    // 4. Asset with active loan => BLOCKED_BY_ACTIVE_LOAN
    const stateWithActiveLoan = {
      ...s1,
      assetLoans: [
        {
          id: 'loan-1',
          loanRunningNo: '02',
          fiscalYearBE: 2569,
          assetId: asset.id,
          borrowerName: 'นายทดสอบ ยืมของ',
          borrowerPosition: 'นักพัฒนาชุมชน',
          borrowerDepartment: 'กองสวัสดิการสังคม',
          purpose: 'ออกพื้นที่',
          loanDate: '2026-02-01',
          dueReturnDate: '2026-02-10',
          conditionBefore: 'ปกติ',
          status: 'ACTIVE_LOAN' as const,
        },
      ],
    };
    const evalBlocked = evaluateAssetDeletion(stateWithActiveLoan, asset.id);
    expect(evalBlocked.mode).toBe('BLOCKED_BY_ACTIVE_LOAN');
    expect(() => executeAssetDeletion(stateWithActiveLoan, asset.id, DELETE_CONFIRM_KEYWORD)).toThrow(
      AssetDeletionGuardError,
    );
  });

  it('round-trips Phase 20 asset fields through Google Sheets row serializer/parser', () => {
    const state0 = emptyState();
    const {state: s1, asset} = createAssetItem(state0, {
      assetCode: '7440-009-0099/69',
      name: 'แท็บเล็ตตรวจงาน',
      storageLocation: 'ห้องธุรการ',
      conditionStatus: 'AVAILABLE',
      photoUrl: 'https://example.com/tablet.jpg',
    });
    const moved = moveAssetLocation(s1, asset.id, {
      toLocation: 'ห้องประชุม',
      movedBy: 'นายสมศักดิ์',
      note: 'ย้ายไปทดสอบ',
    });

    const row = serializeAssetRow(moved.asset);
    expect(row.length).toBe(18);
    const parsed = parseAssetRow(row);
    expect(parsed).not.toBeNull();
    expect(parsed?.storageLocation).toBe('ห้องประชุม');
    expect(parsed?.locationHistory?.length).toBeGreaterThanOrEqual(1);
    expect(parsed?.locationHistory?.[0]?.fromLocation).toBe('ห้องธุรการ');
    expect(parsed?.locationHistory?.[0]?.toLocation).toBe('ห้องประชุม');
    expect(parsed?.conditionStatus).toBe('AVAILABLE');
  });
});
