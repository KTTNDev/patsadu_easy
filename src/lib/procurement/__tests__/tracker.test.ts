import {describe,expect,it} from 'vitest';
import {cloneCaseSafely,StoredCaseSchema} from '../workspace/model';
import {sampleCase,sampleHireCase} from '../workspace/samples';
import {
  collectDueWorkflowReminders,
  deriveCaseFiscalYear,
  deriveCaseMonthKey,
  fiscalYearFromMonthKey,
  formatThaiMonthYear,
  formatThaiShortDate,
  getExportDateState,
  groupCasesByFiscalMonth,
  sortCases,
  summarizeCaseNumbers,
  summarizeStageNumbers,
} from '../workspace/tracker';

describe('procurement case tracker, fiscal year & month grouping',()=>{
  it('parses legacy StoredCase payloads without tracker using safe defaults',()=>{
    const legacy=sampleCase(1520) as unknown as Record<string,unknown>;
    delete legacy.tracker;
    const parsed=StoredCaseSchema.parse(legacy);
    expect(parsed.tracker).toEqual({status:'PREPARING_APPROVAL',workMonth:'',exportSignDate:'',sortOrder:null,note:'',workflowReminders:[]});
  });

  it('migrates legacy CaseWorkStatus values transparently into the 5-step workflow',()=>{
    const makeWithLegacy=(legacyStatus:string)=>{
      const raw=structuredClone(sampleCase(1520)) as unknown as Record<string,unknown>;
      raw.tracker={status:legacyStatus,workMonth:'2026-11',note:'legacy'};
      return StoredCaseSchema.parse(raw).tracker.status;
    };
    expect(makeWithLegacy('RESERVING_NUMBERS')).toBe('PREPARING_APPROVAL');
    expect(makeWithLegacy('READY_TO_GENERATE')).toBe('PREPARING_APPROVAL');
    expect(makeWithLegacy('DRAFTED')).toBe('ROUTING_SIGNATURES');
    expect(makeWithLegacy('COMPLETED')).toBe('COMPLETED');
  });

  it('clears tracker status, exportSignDate, sortOrder, workMonth and note when cloning safely',()=>{
    const src=sampleCase(1520);
    src.tracker={status:'COMPLETED',workMonth:'2026-11',exportSignDate:'2026-11-18',sortOrder:3,note:'เบิกจ่ายเรียบร้อยแล้ว',workflowReminders:[{stage:1,enabled:true,remindDate:'2026-11-01',note:'จองเลข'}]};
    const cloned=cloneCaseSafely(src);
    expect(cloned.tracker).toEqual({status:'PREPARING_APPROVAL',workMonth:'',exportSignDate:'',sortOrder:null,note:'',workflowReminders:[]});
  });

  it('formats Thai short date and computes export deadline states accurately',()=>{
    expect(formatThaiShortDate('2026-12-05')).toBe('5 ธ.ค. 69');
    expect(formatThaiShortDate('')).toBe('');
    expect(getExportDateState('', 'PREPARING_APPROVAL', '2026-12-05')).toBe('NONE');
    expect(getExportDateState('2026-12-04', 'PREPARING_APPROVAL', '2026-12-05')).toBe('OVERDUE');
    expect(getExportDateState('2026-12-06', 'ROUTING_SIGNATURES', '2026-12-05')).toBe('DUE_SOON');
    expect(getExportDateState('2026-12-20', 'PREPARING_APPROVAL', '2026-12-05')).toBe('SCHEDULED');
    expect(getExportDateState('2026-12-01', 'ACCRUAL_DEBT', '2026-12-05')).toBe('DONE');
  });

  it('sorts cases by explicit sortOrder, exportSignDate, and 5-step workflow stage',()=>{
    const a=sampleCase(1520);
    a.caseInput.id='case-a';
    a.tracker={status:'PAYMENT_VOUCHER',workMonth:'2026-12',exportSignDate:'2026-12-20',sortOrder:2,note:'',workflowReminders:[]};

    const b=sampleCase(22890);
    b.caseInput.id='case-b';
    b.tracker={status:'PREPARING_APPROVAL',workMonth:'2026-12',exportSignDate:'2026-12-08',sortOrder:1,note:'',workflowReminders:[]};

    const c=sampleHireCase();
    c.caseInput.id='case-c';
    c.tracker={status:'ROUTING_SIGNATURES',workMonth:'2026-12',exportSignDate:'',sortOrder:null,note:'',workflowReminders:[]};

    expect(sortCases([a,c,b],'ORDER').map(x=>x.caseInput.id)).toEqual(['case-b','case-a','case-c']);
    expect(sortCases([c,a,b],'EXPORT_DATE_ASC').map(x=>x.caseInput.id)).toEqual(['case-b','case-a','case-c']);
    expect(sortCases([a,c,b],'STAGE_ASC').map(x=>x.caseInput.id)).toEqual(['case-b','case-c','case-a']);
  });

  it('summarizes stage numbering progress and collects overdue/due-today workflow reminders',()=>{
    const partial=cloneCaseSafely(sampleCase(1520));
    partial.caseInput.projectTitleShort='จัดซื้อวัสดุสำนักงาน';
    partial.caseInput.docs.doc1_approvePrinciple={runningNo:'101',date:'2026-12-01'};
    partial.caseInput.docs.doc2_assignSpec={runningNo:'102',date:'2026-12-01'};
    partial.caseInput.docs.doc3_reportSpec={runningNo:'103',date:'2026-12-01'};
    partial.tracker.workflowReminders=[
      {stage:1,enabled:true,remindDate:'2026-12-01',note:'เสร็จแล้วไม่ควรเตือน'},
      {stage:2,enabled:true,remindDate:'2026-12-06',note:'ไปจองเลขคำสั่ง 6.2'},
      {stage:3,enabled:true,remindDate:'2026-12-05',note:'เลยกำหนด'},
    ];

    expect(summarizeStageNumbers(partial,1).complete).toBe(true);
    expect(summarizeStageNumbers(partial,2).missingDocs.map(d=>d.docId)).toEqual(['6.1','6.2','7','8','9','10']);

    const due=collectDueWorkflowReminders([partial],'2026-12-06');
    expect(due.map(d=>`${d.stage}:${d.urgency}`)).toEqual(['3:OVERDUE','2:DUE_TODAY']);
  });

  it('computes Thai fiscal years across October–September boundaries',()=>{
    expect(fiscalYearFromMonthKey('2026-09')).toBe(2569);
    expect(fiscalYearFromMonthKey('2026-10')).toBe(2570);
    expect(fiscalYearFromMonthKey('2026-11')).toBe(2570);
    expect(fiscalYearFromMonthKey('2027-01')).toBe(2570);
    expect(formatThaiMonthYear('2026-11')).toBe('พฤศจิกายน 2569');
    expect(formatThaiMonthYear('2026-11',true)).toBe('พ.ย. 69');
  });

  it('derives month from explicit tracker.workMonth first, then doc dates, then updatedAt',()=>{
    const c=sampleCase(1520);
    expect(deriveCaseMonthKey(c)).toBe('2026-11');
    c.tracker.workMonth='2026-12';
    expect(deriveCaseMonthKey(c)).toBe('2026-12');
    c.tracker.workMonth='';
    c.caseInput.docs.doc1_approvePrinciple={runningNo:'',date:''};
    c.caseInput.docs.doc6_1_purchaseRequest={runningNo:'',date:''};
    c.caseInput.docs.doc10_purchaseOrder={};
    c.caseInput.docs.doc11_1_inspectionReport={runningNo:'',date:''};
    c.caseInput.docs.doc13_disbursement={runningNo:'',date:''};
    c.updatedAt='2027-02-15T09:00:00Z';
    expect(deriveCaseMonthKey(c)).toBe('2027-02');
  });

  it('counts reserved manual ledger numbers and lists exact missing doc IDs',()=>{
    const complete=sampleCase(1520);
    expect(summarizeCaseNumbers(complete)).toEqual({filled:12,total:12,missingDocIds:[],complete:true});

    const partial=cloneCaseSafely(complete);
    partial.caseInput.docs.doc1_approvePrinciple={runningNo:'101',date:'2026-11-02'};
    partial.caseInput.docs.doc2_assignSpec={runningNo:'102',date:'2026-11-03'};
    partial.caseInput.docs.doc3_reportSpec={runningNo:'103',date:'2026-11-03'};
    const summary=summarizeCaseNumbers(partial);
    expect(summary.filled).toBe(3);
    expect(summary.total).toBe(12);
    expect(summary.complete).toBe(false);
    expect(summary.missingDocIds).toEqual(['6.1','6.2','7','8','9','10','11.1','12','13']);
  });

  it('groups cases by fiscal year and month sorted newest first',()=>{
    const oct70=sampleCase(1520);
    oct70.caseInput.budgetLine.fiscalYearBE=2570;
    oct70.tracker.workMonth='2026-10';

    const nov70=sampleHireCase();
    nov70.caseInput.budgetLine.fiscalYearBE=2570;
    nov70.tracker.workMonth='2026-11';

    const sep69=sampleCase(22890);
    sep69.caseInput.budgetLine.fiscalYearBE=2569;
    sep69.tracker.workMonth='2026-09';

    expect(deriveCaseFiscalYear(sep69)).toBe(2569);
    const groups=groupCasesByFiscalMonth([sep69,oct70,nov70]);
    expect(groups.map(g=>`${g.fiscalYearBE}:${g.monthKey}`)).toEqual(['2570:2026-11','2570:2026-10','2569:2026-09']);
    expect(groups[0].label).toBe('พฤศจิกายน 2569 · ปีงบประมาณ 2570');
  });
});
