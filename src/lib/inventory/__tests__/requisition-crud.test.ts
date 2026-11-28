import {describe, expect, it} from 'vitest';
import {
  cloneRequisitionAsNewDraft,
  createEmptyInventoryState,
  deleteOrCancelRequisition,
  getMaterialStockTotals,
  RequisitionLockedError,
  transitionRequisitionStatus,
  updateRequisitionDraftOrPending,
} from '../fifo-engine';
import {
  createMaterialItem,
  createMobileRequisition,
  recordMobileStockIntake,
} from '../mobile-service';

describe('Phase 10 Atomic Requisition Edit / Delete & FIFO Reservation Diffing', () => {
  it('atomically updates PENDING_SIGNATURE quantities/lines, releases on cancel, and blocks editing COMMITTED requisitions', () => {
    let state = createEmptyInventoryState();

    const m1 = createMaterialItem(state, {
      name: 'กระดาษ A4',
      categoryCode: '01',
      categoryType: 'วัสดุสำนักงาน',
      unit: 'รีม',
    });
    state = m1.state;
    state = recordMobileStockIntake(state, {
      materialId: m1.material.id,
      initialQty: 10,
      unitPrice: 120,
      referenceDocNo: 'PO-01',
    }).state;

    const m2 = createMaterialItem(state, {
      name: 'ปากกาลูกลื่น',
      categoryCode: '01',
      categoryType: 'วัสดุสำนักงาน',
      unit: 'แท่ง',
    });
    state = m2.state;
    state = recordMobileStockIntake(state, {
      materialId: m2.material.id,
      initialQty: 10,
      unitPrice: 15,
      referenceDocNo: 'PO-02',
    }).state;

    // 1. Create PENDING_SIGNATURE requisition for 5 units of m1 -> availableQty becomes 5
    const req1 = createMobileRequisition(state, {
      requesterName: 'นางสาวณกัญญา ดีเบา',
      mode: 'RESERVE',
      lines: [{materialId: m1.material.id, requestedQty: 5}],
    });
    state = req1.state;
    expect(getMaterialStockTotals(state.lots, m1.material.id).reservedQty).toBe(5);
    expect(getMaterialStockTotals(state.lots, m1.material.id).availableQty).toBe(5);

    // 2. Edit pending requisition: change m1 from 5 -> 3 AND add m2 (2 units)
    const edited = updateRequisitionDraftOrPending(state, req1.requisition.id, {
      requesterName: 'นางสาวณกัญญา ดีเบา',
      lines: [
        {materialId: m1.material.id, requestedQty: 3},
        {materialId: m2.material.id, requestedQty: 2},
      ],
    });
    state = edited.state;
    expect(edited.requisition.lines).toHaveLength(2);
    expect(getMaterialStockTotals(state.lots, m1.material.id).reservedQty).toBe(3);
    expect(getMaterialStockTotals(state.lots, m1.material.id).availableQty).toBe(7);
    expect(getMaterialStockTotals(state.lots, m2.material.id).reservedQty).toBe(2);
    expect(getMaterialStockTotals(state.lots, m2.material.id).availableQty).toBe(8);

    // 3. Delete/Cancel pending requisition -> reservedQty returns to 0 (availableQty === 10 for both!)
    const cancelled = deleteOrCancelRequisition(state, req1.requisition.id);
    expect(cancelled.action).toBe('CANCELLED');
    state = cancelled.state;
    expect(getMaterialStockTotals(state.lots, m1.material.id).reservedQty).toBe(0);
    expect(getMaterialStockTotals(state.lots, m1.material.id).availableQty).toBe(10);
    expect(getMaterialStockTotals(state.lots, m2.material.id).reservedQty).toBe(0);
    expect(getMaterialStockTotals(state.lots, m2.material.id).availableQty).toBe(10);

    // 4. Create & COMMIT a requisition -> editing or deleting MUST throw RequisitionLockedError
    const req2 = createMobileRequisition(state, {
      requesterName: 'นางสาวณกัญญา ดีเบา',
      mode: 'RESERVE',
      lines: [{materialId: m1.material.id, requestedQty: 2}],
    });
    state = transitionRequisitionStatus(
      req2.state,
      req2.requisition.id,
      'COMMIT_AFTER_SIGNATURE',
      {committedDate: '2026-06-15'},
    ).state;

    expect(() =>
      updateRequisitionDraftOrPending(state, req2.requisition.id, {
        lines: [{materialId: m1.material.id, requestedQty: 1}],
      }),
    ).toThrow(RequisitionLockedError);
    expect(() => deleteOrCancelRequisition(state, req2.requisition.id)).toThrow(
      RequisitionLockedError,
    );

    // Clone committed requisition as fresh draft payload
    const committedReq = state.requisitions.find(r => r.id === req2.requisition.id)!;
    const cloned = cloneRequisitionAsNewDraft(committedReq);
    expect(cloned.lines).toEqual([{materialId: m1.material.id, requestedQty: 2}]);
  });
});
