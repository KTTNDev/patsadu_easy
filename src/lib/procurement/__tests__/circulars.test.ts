import {describe, expect, it} from 'vitest';
import {defaultAgency} from '../presets/default-agency';
import {
  addWorkingDays,
  countWorkingDaysAfter,
  planCircularDates,
  type CircularCaseInput,
} from '../circulars/schema';
import {validateCircularCase} from '../circulars/validator';
import {mapCircularCaseToCoreDrafts} from '../circulars/core-mapper';
import {documentSchema} from '../../document';

function baseCircularInput(overrides: Partial<CircularCaseInput> = {}): CircularCaseInput {
  return {
    id: 'circ-test-1',
    circularType: 'W804',
    actionKind: 'BUY',
    paymentMode: 'DIRECT_DISBURSE',
    expenseItemCode: 'W804_01',
    title: 'กระดาษถ่ายเอกสาร A4',
    purposeText: 'เพื่อใช้ในการปฏิบัติราชการกองสวัสดิการสังคม',
    assignedOfficerName: 'นางสาววีนัส ลิมปนะวิทย์',
    assignedOfficerPosition: 'ผู้ช่วยเจ้าพนักงานธุรการ',
    budgetLine: {
      id: 'b1',
      fiscalYearBE: 2569,
      planName: 'แผนงานสังคมสงเคราะห์',
      workName: 'งานสวัสดิการสังคมและสังคมสงเคราะห์',
      categoryGroup: 'งบดำเนินงาน',
      categoryType: 'ค่าวัสดุสำนักงาน',
      allocatedAmount: 200000,
      transferInAmount: 0,
      transferOutAmount: 0,
    },
    budgetSpentBefore: 0,
    items: [
      {id: 'i1', description: 'กระดาษถ่ายเอกสาร A4 80 แกรม', quantity: 20, unit: 'รีม', unitPrice: 120},
    ],
    vendor: {
      id: 'v1',
      shopName: 'ร้านภูเก็ตเครื่องเขียน จำกัด',
      contactPersonName: 'นายสมชาย',
      contactPersonTitle: 'ผู้จัดการ',
      businessTypeTag: 'ขายปลีก',
      address: 'ต.ฉลอง อ.เมือง จ.ภูเก็ต',
      phone: '076-111111',
      taxId: '0835560000123',
      isVatRegistered: true,
      isSmeRegistered: false,
    },
    dates: {
      beforeApprovalNo: '101',
      beforeApprovalDate: '2026-07-06', // Monday
      loanRequestNo: '',
      loanRequestDate: '',
      loanContractNo: '',
      loanClearanceDays: 15,
      executionDate: '2026-07-06',
      receiptNo: 'INV-001',
      receiptDate: '2026-07-06',
      afterReportNo: '102',
      afterReportDate: '2026-07-08', // 2 working days after
      disbursementNo: '103',
      disbursementDate: '2026-07-09',
    },
    signatories: {
      procurementOfficer: {id: 'p1', fullName: 'นางสาววีนัส ลิมปนะวิทย์', position: 'ผู้ช่วยเจ้าพนักงานธุรการ'},
      divisionDirector: {id: 'p2', fullName: 'นางสาวหยก ผู้อำนวยการ', position: 'ผู้อำนวยการกองสวัสดิการสังคม'},
      municipalClerk: {id: 'p3', fullName: 'นายปลัด เทศบาล', position: 'ปลัดเทศบาลตำบลฉลอง'},
      mayor: {id: 'p4', fullName: 'นายก เทศมนตรี', position: 'นายกเทศมนตรีตำบลฉลอง'},
    },
    checkedEvidenceIds: [],
    note: '',
    ...overrides,
  };
}

describe('Procurement Circulars (ว 804 & ว 119 Table 1 / Table 2)', () => {
  it('calculates Thai working days accurately skipping weekends and public holidays', () => {
    // 2026-07-24 (Fri) -> Jul 25-26 weekend, Jul 27 (Mon = +1), Jul 28 King's Birthday, Jul 29 Asalha Bucha, Jul 30 Buddhist Lent, Jul 31 (Fri = +2)
    const after5 = addWorkingDays('2026-07-24', 5);
    expect(countWorkingDaysAfter('2026-07-24', after5)).toBe(5);
    expect(after5).toBe('2026-08-05');
  });

  it('validates eligible W804 purchase and maps 3 Core drafts (or 4 with ADVANCE_LOAN)', () => {
    const input = baseCircularInput();
    const result = validateCircularCase(input);
    expect(result.eligible).toBe(true);
    expect(result.issues.filter(i => i.severity === 'ERROR')).toHaveLength(0);
    expect(result.deadlines.workingDaysUsedForReport).toBe(2);

    const directDrafts = mapCircularCaseToCoreDrafts(input, defaultAgency);
    expect(directDrafts.map(d => d.docId)).toEqual(['C804-1', 'C804-2', 'C804-3']);
    for (const d of directDrafts) {
      expect(() => documentSchema.parse(d.draft)).not.toThrow();
      expect(d.draft.circularSource).toEqual({caseId: input.id, docId: d.docId});
    }

    const loanInput = baseCircularInput({
      paymentMode: 'ADVANCE_LOAN',
      dates: {...baseCircularInput().dates, loanRequestDate: '2026-07-06', executionDate: '2026-07-07', afterReportDate: '2026-07-09', disbursementDate: '2026-07-10'},
    });
    const loanDrafts = mapCircularCaseToCoreDrafts(loanInput, defaultAgency);
    expect(loanDrafts.map(d => d.docId)).toEqual(['C804-1', 'C804-LOAN', 'C804-2', 'C804-3']);

    // Blank running numbers must emit empty string `number` so Core writeDraftBatch never rejects duplicates
    const unnumberedInput = baseCircularInput({
      dates: {...baseCircularInput().dates, beforeApprovalNo: '', afterReportNo: '', disbursementNo: ''},
    });
    const unnumberedDrafts = mapCircularCaseToCoreDrafts(unnumberedInput, defaultAgency);
    for (const d of unnumberedDrafts) {
      expect(d.draft.number).toBe('');
    }
  });

  it('blocks W804 when amount > 50,000, action is HIRE, purchase is before approval, or report > 5 working days', () => {
    const overLimit = validateCircularCase(
      baseCircularInput({items: [{id: 'i1', description: 'คอมพิวเตอร์', quantity: 2, unit: 'เครื่อง', unitPrice: 28000}]}),
    );
    expect(overLimit.eligible).toBe(false);
    expect(overLimit.issues.some(i => i.code === 'W804_EXCEEDS_50000')).toBe(true);

    const hireUnder10k = validateCircularCase(baseCircularInput({actionKind: 'HIRE'}));
    expect(hireUnder10k.eligible).toBe(false);
    expect(hireUnder10k.issues.some(i => i.code === 'ACTION_NOT_ALLOWED' && i.suggestedCircular === 'W119_TABLE1')).toBe(true);

    const buyBeforeApprove = validateCircularCase(
      baseCircularInput({
        dates: {...baseCircularInput().dates, beforeApprovalDate: '2026-07-08', executionDate: '2026-07-06'},
      }),
    );
    expect(buyBeforeApprove.issues.some(i => i.code === 'W804_PURCHASE_BEFORE_APPROVAL')).toBe(true);

    const lateReport = validateCircularCase(
      baseCircularInput({
        dates: {...baseCircularInput().dates, executionDate: '2026-07-06', afterReportDate: '2026-07-16'},
      }),
    );
    expect(lateReport.issues.some(i => i.code === 'W804_OVER_5_WORKING_DAYS')).toBe(true);
    expect(lateReport.deadlines.reportMaxDate).toBe('2026-07-13');
  });

  it('validates W119 Table 1 (<= 10,000, execute-before-approval, recommends W804 if BUY 10k-50k)', () => {
    const t1Ok = baseCircularInput({
      circularType: 'W119_TABLE1',
      actionKind: 'HIRE',
      expenseItemCode: 'T1_02',
      title: 'ค่าจัดทำพานพุ่มดอกไม้สด',
      items: [{id: 'i1', description: 'พานพุ่มดอกไม้สด', quantity: 2, unit: 'พาน', unitPrice: 1500}],
      dates: {
        ...baseCircularInput().dates,
        beforeApprovalDate: '',
        executionDate: '2026-07-06',
        afterReportDate: '2026-07-09',
        disbursementDate: '2026-07-10',
      },
    });
    const resOk = validateCircularCase(t1Ok);
    expect(resOk.eligible).toBe(true);
    const t1Drafts = mapCircularCaseToCoreDrafts(t1Ok, defaultAgency);
    expect(t1Drafts.map(d => d.docId)).toEqual(['C119T1-1', 'C119T1-2']);

    // Exceeds 10,000 as BUY -> suggests W804
    const t1Over = validateCircularCase({
      ...t1Ok,
      actionKind: 'BUY',
      items: [{id: 'i1', description: 'น้ำดื่ม', quantity: 200, unit: 'แพ็ค', unitPrice: 70}],
    });
    expect(t1Over.eligible).toBe(false);
    expect(t1Over.issues.some(i => i.code === 'W119T1_EXCEEDS_10000' && i.suggestedCircular === 'W804')).toBe(true);
  });

  it('validates W119 Table 2 (unlimited amount, non-procurement) and auto-alerts cross-circular keywords', () => {
    const t2 = baseCircularInput({
      circularType: 'W119_TABLE2',
      actionKind: 'DISBURSE_ONLY',
      paymentMode: 'ADVANCE_LOAN',
      expenseItemCode: 'T2_01',
      title: 'ค่าอาหารกลางวันและอาหารว่างโครงการฝึกอบรมผู้สูงอายุ',
      items: [{id: 'i1', description: 'ค่าอาหารกลางวันและอาหารว่างฝึกอบรม', quantity: 500, unit: 'คน', unitPrice: 240}],
      dates: {
        ...baseCircularInput().dates,
        ...planCircularDates('W119_TABLE2', 'ADVANCE_LOAN', '2026-07-06'),
      },
    });
    const res = validateCircularCase(t2);
    expect(res.eligible).toBe(true);
    expect(mapCircularCaseToCoreDrafts(t2, defaultAgency).map(d => d.docId)).toEqual([
      'C119T2-1',
      'C119T2-LOAN',
      'C119T2-2',
    ]);

    // Typing Table 2 keyword ("ค่าวิทยากร") inside W804 triggers cross-circular alert!
    const mismatch = validateCircularCase(
      baseCircularInput({title: 'ค่าสมนาคุณวิทยากรอบรมผู้สูงอายุ'}),
    );
    expect(mismatch.issues.some(i => i.code === 'MATCHES_W119_TABLE2' && i.suggestedCircular === 'W119_TABLE2')).toBe(true);
  });
});
