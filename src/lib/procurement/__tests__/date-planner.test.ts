import {describe, expect, it} from 'vitest';
import {
  applyFullDatePlan,
  cascadeDatesFrom,
  computeProcurementDatePlan,
} from '../workspace/date-planner';
import {emptyMaster, newCase} from '../workspace/model';

describe('Smart Date Cascade & Deadline Planner', () => {
  it('computes a holiday-aware chronological plan across all 4 stages', () => {
    const base = newCase(emptyMaster(), 'BUY');
    base.caseInput.deliveryDays = 3;

    // 2026-11-02 is Monday
    const {nextInput, filledCount, deadlineExceeded} = applyFullDatePlan(
      base.caseInput,
      '2026-11-02',
      {hardDeadline: '2026-11-16', overwriteExisting: true},
    );

    expect(filledCount).toBe(14);
    expect(deadlineExceeded).toBe(false);
    expect(nextInput.docs.doc1_approvePrinciple.date).toBe('2026-11-02');
    expect(nextInput.docs.doc3_reportSpec.date).toBe('2026-11-03');
    expect(nextInput.docs.doc10_purchaseOrder.date).toBe('2026-11-04');
    // 2026-11-04 + 3 days = 2026-11-07 (Saturday) -> shifts to Monday 2026-11-09!
    expect(nextInput.inspectionResult.deliveryDate).toBe('2026-11-09');
    expect(nextInput.docs.doc11_1_inspectionReport.date).toBe('2026-11-09');
    expect(nextInput.docs.doc13_disbursement.date).toBe('2026-11-10');
  });

  it('cascades downstream dates automatically when an earlier step is delayed and detects deadline overrun', () => {
    const base = newCase(emptyMaster(), 'BUY');
    base.caseInput.deliveryDays = 3;
    const {nextInput: planned} = applyFullDatePlan(base.caseInput, '2026-11-02', {
      hardDeadline: '2026-11-12',
      overwriteExisting: true,
    });

    // Officer delays doc6_1_purchaseRequest from 2026-11-04 to 2026-11-13 (Friday, past hardDeadline 2026-11-12)
    const cascaded = cascadeDatesFrom(planned, 'doc6_1_purchaseRequest', '2026-11-13', {
      hardDeadline: '2026-11-12',
    });

    expect(cascaded.shiftedKeys.length).toBeGreaterThanOrEqual(5);
    expect(cascaded.nextInput.docs.doc10_purchaseOrder.date).toBe('2026-11-13');
    expect(cascaded.deadlineExceeded).toBe(true);
  });

  it('flags out-of-order inspection date before purchase order date', () => {
    const base = newCase(emptyMaster(), 'BUY');
    base.caseInput.docs.doc1_approvePrinciple.date = '2026-11-10';
    base.caseInput.docs.doc10_purchaseOrder.date = '2026-11-12';
    base.caseInput.docs.doc11_1_inspectionReport.date = '2026-11-11'; // BEFORE PO!

    const plan = computeProcurementDatePlan(base.caseInput);
    expect(plan.outOfOrderCount).toBeGreaterThan(0);
    expect(plan.stepByKey.doc11_1_inspectionReport.status).toBe('BEFORE_MIN');
  });
});
