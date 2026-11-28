import {describe, expect, it} from 'vitest';
import {
  DELETE_CONFIRM_KEYWORD,
  evaluateMaterialDeletion,
  executeMaterialDeletion,
  MaterialDeletionGuardError,
} from '../delete-guard';
import {createEmptyInventoryState} from '../fifo-engine';
import {
  createMaterialItem,
  createMobileRequisition,
  recordMobileStockIntake,
} from '../mobile-service';

describe('Phase 12 Two-Step Safe Material Deletion Guard', () => {
  it('rejects deletion when confirmationText does not match material.name or ยืนยันการลบ', () => {
    let state = createEmptyInventoryState();
    const created = createMaterialItem(state, {
      name: 'ปากกาเคมีสีดำ',
      categoryCode: '01',
      categoryType: 'วัสดุสำนักงาน',
      unit: 'ด้าม',
    });
    state = created.state;

    expect(() =>
      executeMaterialDeletion(state, created.material.id, 'ลบเลย'),
    ).toThrowError(MaterialDeletionGuardError);

    try {
      executeMaterialDeletion(state, created.material.id, '');
    } catch (err) {
      expect(err).toBeInstanceOf(MaterialDeletionGuardError);
      expect((err as MaterialDeletionGuardError).code).toBe('INVALID_CONFIRMATION');
    }
  });

  it('blocks deletion when referenced by a PENDING_SIGNATURE requisition (BLOCKED_BY_PENDING)', () => {
    let state = createEmptyInventoryState();
    const created = createMaterialItem(state, {
      name: 'กระดาษ A4 Double A',
      categoryCode: '01',
      categoryType: 'วัสดุสำนักงาน',
      unit: 'รีม',
    });
    state = recordMobileStockIntake(created.state, {
      materialId: created.material.id,
      initialQty: 10,
      unitPrice: 120,
      referenceDocNo: 'สว 01/2569',
      fiscalYearBE: 2569,
    }).state;

    const reqRes = createMobileRequisition(state, {
      requesterName: 'นางสาวณกัญญา ดีเบา',
      fiscalYearBE: 2569,
      mode: 'RESERVE',
      lines: [{materialId: created.material.id, requestedQty: 2}],
    });
    state = reqRes.state;

    const evaluation = evaluateMaterialDeletion(state, created.material.id);
    expect(evaluation.mode).toBe('BLOCKED_BY_PENDING');
    expect(evaluation.blockingRequisitions).toHaveLength(1);
    expect(evaluation.blockingRequisitions[0].label).toContain('บว.');

    expect(() =>
      executeMaterialDeletion(state, created.material.id, DELETE_CONFIRM_KEYWORD),
    ).toThrowError(MaterialDeletionGuardError);
  });

  it('hard-deletes mistakenly added item with 0 committed issues (removing unissued lots, ledger rows, and returning photo id)', () => {
    let state = createEmptyInventoryState();
    const created = createMaterialItem(state, {
      name: 'แฟ้มเพิ่มผิดรายการ',
      categoryCode: '01',
      categoryType: 'วัสดุสำนักงาน',
      unit: 'แฟ้ม',
      photoDriveFileId: 'inv-mistake-1234',
      photoUrl: '/api/inventory/photos/inv-mistake-1234',
    });
    state = recordMobileStockIntake(created.state, {
      materialId: created.material.id,
      initialQty: 5,
      unitPrice: 45,
      referenceDocNo: 'สว 09/2569',
      fiscalYearBE: 2569,
    }).state;

    expect(state.lots).toHaveLength(1);
    expect(state.ledger).toHaveLength(1);

    const evaluation = evaluateMaterialDeletion(state, created.material.id);
    expect(evaluation.mode).toBe('HARD_DELETE_ALLOWED');

    const res = executeMaterialDeletion(
      state,
      created.material.id,
      created.material.name,
      'เพิ่มรายการซ้ำ',
    );
    expect(res.action).toBe('DELETED');
    expect(res.mode).toBe('HARD_DELETE_ALLOWED');
    expect(res.cleanupPhotoDriveFileId).toBe('inv-mistake-1234');
    expect(res.state.materials).toHaveLength(0);
    expect(res.state.lots).toHaveLength(0);
    expect(res.state.ledger).toHaveLength(0);
  });

  it('soft-archives (isArchived: true) item that has COMMITTED issue history (ARCHIVE_ONLY)', () => {
    let state = createEmptyInventoryState();
    const created = createMaterialItem(state, {
      name: 'กระดาษโพสอิท คั่นหน้า',
      categoryCode: '01',
      categoryType: 'วัสดุสำนักงาน',
      unit: 'แผง',
      photoDriveFileId: 'inv-keep-photo-99',
    });
    state = recordMobileStockIntake(created.state, {
      materialId: created.material.id,
      initialQty: 20,
      unitPrice: 65,
      referenceDocNo: 'สว 02/2569',
      fiscalYearBE: 2569,
    }).state;

    state = createMobileRequisition(state, {
      requesterName: 'นางสาวณกัญญา ดีเบา',
      fiscalYearBE: 2569,
      mode: 'COMMIT_NOW',
      lines: [{materialId: created.material.id, requestedQty: 3}],
    }).state;

    const evaluation = evaluateMaterialDeletion(state, created.material.id);
    expect(evaluation.mode).toBe('ARCHIVE_ONLY');
    expect(evaluation.committedIssueCount).toBeGreaterThanOrEqual(1);

    const res = executeMaterialDeletion(
      state,
      created.material.id,
      DELETE_CONFIRM_KEYWORD,
      'เลิกใช้รุ่นนี้แล้ว',
    );
    expect(res.action).toBe('ARCHIVED');
    expect(res.mode).toBe('ARCHIVE_ONLY');
    expect(res.cleanupPhotoDriveFileId).toBeUndefined();
    expect(res.state.materials).toHaveLength(1);
    expect(res.state.materials[0].isArchived).toBe(true);
    expect(res.state.lots).toHaveLength(1);
    expect(res.state.ledger.length).toBeGreaterThanOrEqual(2);
  });
});
