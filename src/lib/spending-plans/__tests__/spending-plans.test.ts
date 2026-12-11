import {describe, expect, it} from 'vitest';
import {
  createDefaultSpendingPlan,
  getQuarterMeta,
  sumSpendingPlan,
  sumWorkUnit,
} from '../schema';
import {mapSpendingPlanToCoreDrafts} from '../core-mapper';
import {documentSchema} from '@/lib/document';
import {documentHtml} from '@/lib/render-document';

describe('Quarterly Spending Plans (แผนการใช้จ่ายเงินรวม รายไตรมาส)', () => {
  it('computes Thai fiscal-year quarter months and calendar years accurately for Q1-Q4', () => {
    const q1 = getQuarterMeta(1, 2569);
    expect(q1.months).toEqual(['ตุลาคม', 'พฤศจิกายน', 'ธันวาคม']);
    expect(q1.calendarYearBE).toBe(2568);
    expect(q1.rangeLabel).toBe('ตั้งแต่เดือนตุลาคม 2568 ถึง เดือนธันวาคม 2568');

    const q2 = getQuarterMeta(2, 2569);
    expect(q2.months).toEqual(['มกราคม', 'กุมภาพันธ์', 'มีนาคม']);
    expect(q2.calendarYearBE).toBe(2569);
    expect(q2.rangeLabel).toBe('ตั้งแต่เดือนมกราคม 2569 ถึง เดือนมีนาคม 2569');

    const q3 = getQuarterMeta(3, 2569);
    expect(q3.months).toEqual(['เมษายน', 'พฤษภาคม', 'มิถุนายน']);
    expect(q3.calendarYearBE).toBe(2569);

    const q4 = getQuarterMeta(4, 2569);
    expect(q4.months).toEqual(['กรกฎาคม', 'สิงหาคม', 'กันยายน']);
    expect(q4.calendarYearBE).toBe(2569);
  });

  it('matches exact totals from the official Q2/2569 sample (790,220 = 437,740 + 188,740 + 163,740)', () => {
    const plan = createDefaultSpendingPlan('sp-test-q2', {fiscalYearBE: 2569, quarter: 2});
    const unit0 = plan.planInput.workUnits[0]!;
    // Set real figures from งานบริหารทั่วไปเกี่ยวกับสังคมสงเคราะห์
    unit0.rows[2]!.m1 = 156490;
    unit0.rows[2]!.m2 = 156490;
    unit0.rows[2]!.m3 = 156490;
    unit0.rows[3]!.m1 = 2250;
    unit0.rows[3]!.m2 = 2250;
    unit0.rows[3]!.m3 = 2250;
    unit0.rows[4]!.m1 = 20000;
    unit0.rows[4]!.m2 = 20000;
    unit0.rows[4]!.m3 = 5000;
    unit0.rows[5]!.m1 = 10000;
    unit0.rows[5]!.m2 = 10000;
    unit0.rows[5]!.m3 = 0;
    unit0.rows[7]!.m1 = 249000;
    unit0.rows[7]!.m2 = 0;
    unit0.rows[7]!.m3 = 0;

    const uSum = sumWorkUnit(unit0);
    expect(uSum).toEqual({m1: 437740, m2: 188740, m3: 163740, total: 790220});

    const pSum = sumSpendingPlan(plan.planInput);
    expect(pSum).toEqual({m1: 437740, m2: 188740, m3: 163740, total: 790220});
  });

  it('maps 1 Cover Memo + 3 Work-Unit Sheets into valid Core Drafts and renders merged 2-row thead + signatures', () => {
    const plan = createDefaultSpendingPlan('sp-test-core', {fiscalYearBE: 2569, quarter: 2});
    plan.planInput.memoNo = 'ภก 52906/123';
    plan.planInput.memoDate = '2026-01-15';
    plan.planInput.dueDate = '2026-01-16';
    plan.planInput.workUnits[0]!.rows[2]!.m1 = 156490;
    plan.planInput.workUnits[0]!.rows[2]!.m2 = 156490;
    plan.planInput.workUnits[0]!.rows[2]!.m3 = 156490;

    const mapped = mapSpendingPlanToCoreDrafts(plan);
    expect(mapped).toHaveLength(4); // 1 memo + 3 work units

    const memo = mapped[0]!;
    expect(memo.docKey).toBe('memo');
    expect(memo.draft.type).toBe('internal');
    expect(memo.draft.bodyMode).toBe('structured');
    expect(memo.draft.spendingPlanSource).toEqual({planId: 'sp-test-core', docKey: 'memo'});
    expect(() => documentSchema.parse(memo.draft)).not.toThrow();

    const sheet0 = mapped[1]!;
    expect(sheet0.draft.type).toBe('other');
    expect(sheet0.draft.layout).toBe('spending-plan-quarterly');
    expect(sheet0.draft.numeralStyle).toBe('arabic');
    expect(() => documentSchema.parse(sheet0.draft)).not.toThrow();

    const html = documentHtml(sheet0.draft, {regular: '', bold: '', garuda: '', routingStamp: '', copyMark: ''});
    expect(html).toContain('spending-plan-document');
    expect(html).toContain('spending-plan-table');
    expect(html).toContain('spending-plan-sign-table');
    expect(html).toContain('rowspan="2"');
    expect(html).toContain('colspan="4"');
    expect(html).toContain('ประมาณการค่าใช้จ่าย');
    expect(html).toContain('เดือน มกราคม');
    expect(html).toContain('469,470');
    expect(html).toContain('นางสาววีนัส ลิมปนะวิทย์');
    expect(html).toContain('นางกุลวดี ส่งแสง');
  });
});
