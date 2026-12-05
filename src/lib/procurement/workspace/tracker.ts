import {TIMELINE,type CaseWorkStatus,type StoredCase} from './model';

export const THAI_MONTHS_FULL=['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'] as const;
export const THAI_MONTHS_SHORT=['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'] as const;
/** Thai government fiscal year order: October (10) -> September (09). */
export const FISCAL_MONTH_ORDER=['10','11','12','01','02','03','04','05','06','07','08','09'] as const;

export const WORK_STATUS_LIST:readonly {
  value:CaseWorkStatus;
  step:1|2|3|4|5;
  label:string;
  shortLabel:string;
  hint:string;
}[]=[
  {value:'PREPARING_APPROVAL',step:1,label:'1. เตรียมเอกสารขออนุมัติ',shortLabel:'1. เตรียมเอกสารขออนุมัติ',hint:'จัดเตรียมข้อมูล จองเลข และจัดทำชุดเอกสารขออนุมัติ'},
  {value:'ROUTING_SIGNATURES',step:2,label:'2. เสนอตามลายเซ็น',shortLabel:'2. เสนอตามลายเซ็น',hint:'ส่งออกและเสนอเอกสารเพื่อลงนามตามลำดับผู้มีอำนาจ'},
  {value:'ACCRUAL_DEBT',step:3,label:'3. ตั้งหนี้',shortLabel:'3. ตั้งหนี้',hint:'ส่งตรวจรับและตั้งหนี้ในระบบ e-LAAS / กองคลัง'},
  {value:'PAYMENT_VOUCHER',step:4,label:'4. วางฎีกา',shortLabel:'4. วางฎีกา',hint:'จัดทำฎีกาขอเบิกจ่ายเงินส่งกองคลัง'},
  {value:'COMPLETED',step:5,label:'5. เสร็จสิ้น',shortLabel:'5. เสร็จสิ้น',hint:'เบิกจ่ายและปิดงานเรียบร้อยแล้ว'},
];

export const WORK_STATUS_MAP:Record<CaseWorkStatus,(typeof WORK_STATUS_LIST)[number]>=Object.fromEntries(
  WORK_STATUS_LIST.map(item=>[item.value,item]),
) as Record<CaseWorkStatus,(typeof WORK_STATUS_LIST)[number]>;

export const NOTE_QUICK_CHIPS=[
  'จองเลขสมุดคุมครบแล้ว',
  'รอเสนอ ผอ.กอง / ปลัด / นายก เซ็น',
  'ส่งตั้งหนี้กองคลังแล้ว',
  'วางฎีกาเบิกจ่ายแล้ว',
  'รอใบเสนอราคาคู่เทียบ / รูปตรวจรับ',
] as const;

export type CaseSortMode='ORDER'|'EXPORT_DATE_ASC'|'STAGE_ASC'|'UPDATED_DESC'|'AMOUNT_DESC';

export const CASE_SORT_OPTIONS:readonly {value:CaseSortMode;label:string}[]=[
  {value:'ORDER',label:'ลำดับงาน (1 → N)'},
  {value:'EXPORT_DATE_ASC',label:'วันกำหนด Export เสนอเซ็น'},
  {value:'STAGE_ASC',label:'ขั้นตอนงาน (1 → 5)'},
  {value:'UPDATED_DESC',label:'แก้ไขล่าสุด'},
  {value:'AMOUNT_DESC',label:'วงเงิน (มาก → น้อย)'},
];

export function formatThaiShortDate(isoDate?:string):string{
  const match=/^(\d{4})-(\d{2})-(\d{2})$/.exec((isoDate??'').trim());
  if(!match)return '';
  const yearBE=Number(match[1])+543;
  const monthIdx=Number(match[2])-1;
  const day=Number(match[3]);
  if(monthIdx<0||monthIdx>11||day<1||day>31)return '';
  return `${day} ${THAI_MONTHS_SHORT[monthIdx]} ${String(yearBE).slice(-2)}`;
}

export type ExportDateState='NONE'|'DONE'|'OVERDUE'|'DUE_SOON'|'SCHEDULED';

export function getExportDateState(isoDate:string|undefined,status:CaseWorkStatus,todayIso?:string):ExportDateState{
  const trimmed=(isoDate??'').trim();
  if(!trimmed||!/^\d{4}-\d{2}-\d{2}$/.test(trimmed))return 'NONE';
  if(status==='COMPLETED'||status==='ACCRUAL_DEBT'||status==='PAYMENT_VOUCHER')return 'DONE';
  const ref=todayIso??new Date().toISOString().slice(0,10);
  if(trimmed<ref)return 'OVERDUE';
  const diffMs=Date.parse(`${trimmed}T00:00:00Z`)-Date.parse(`${ref}T00:00:00Z`);
  if(diffMs<=2*86_400_000)return 'DUE_SOON';
  return 'SCHEDULED';
}

export function sortCases(
  cases:StoredCase[],
  mode:CaseSortMode='ORDER',
  amountFn?:(record:StoredCase)=>number,
):StoredCase[]{
  const copy=[...cases];
  const byOrderThenUpdated=(a:StoredCase,b:StoredCase)=>{
    const oa=a.tracker?.sortOrder??null;
    const ob=b.tracker?.sortOrder??null;
    if(oa!==null&&ob!==null&&oa!==ob)return oa-ob;
    if(oa!==null&&ob===null)return -1;
    if(oa===null&&ob!==null)return 1;
    return (b.updatedAt??'').localeCompare(a.updatedAt??'');
  };
  if(mode==='ORDER')return copy.sort(byOrderThenUpdated);
  if(mode==='UPDATED_DESC')return copy.sort((a,b)=>(b.updatedAt??'').localeCompare(a.updatedAt??''));
  if(mode==='EXPORT_DATE_ASC'){
    return copy.sort((a,b)=>{
      const da=a.tracker?.exportSignDate?.trim()||'';
      const db=b.tracker?.exportSignDate?.trim()||'';
      if(da&&db&&da!==db)return da.localeCompare(db);
      if(da&&!db)return -1;
      if(!da&&db)return 1;
      return byOrderThenUpdated(a,b);
    });
  }
  if(mode==='STAGE_ASC'){
    return copy.sort((a,b)=>{
      const sa=WORK_STATUS_MAP[a.tracker?.status??'PREPARING_APPROVAL'].step;
      const sb=WORK_STATUS_MAP[b.tracker?.status??'PREPARING_APPROVAL'].step;
      if(sa!==sb)return sa-sb;
      const da=a.tracker?.exportSignDate?.trim()||'';
      const db=b.tracker?.exportSignDate?.trim()||'';
      if(da&&db&&da!==db)return da.localeCompare(db);
      if(da&&!db)return -1;
      if(!da&&db)return 1;
      return byOrderThenUpdated(a,b);
    });
  }
  if(mode==='AMOUNT_DESC'){
    const getAmount=amountFn??(()=>0);
    return copy.sort((a,b)=>{
      const diff=getAmount(b)-getAmount(a);
      return diff!==0?diff:byOrderThenUpdated(a,b);
    });
  }
  return copy;
}

export function fiscalYearFromMonthKey(monthKey:string):number|null{
  const match=/^(\d{4})-(\d{2})$/.exec(monthKey);
  if(!match)return null;
  const yearAD=Number(match[1]),month=Number(match[2]);
  if(month<1||month>12)return null;
  return yearAD+543+(month>=10?1:0);
}

export function deriveCaseMonthKey(record:StoredCase):string{
  const explicit=record.tracker?.workMonth?.trim();
  if(explicit&&/^\d{4}-\d{2}$/.test(explicit))return explicit;
  const docs=record.caseInput.docs;
  const candidates=[
    docs.doc1_approvePrinciple?.date,
    docs.doc6_1_purchaseRequest?.date,
    docs.doc10_purchaseOrder?.date,
    docs.doc11_1_inspectionReport?.date,
    docs.doc13_disbursement?.date,
    record.updatedAt?.slice(0,10),
  ];
  for(const raw of candidates){
    if(raw&&/^\d{4}-\d{2}/.test(raw))return raw.slice(0,7);
  }
  return '';
}

export function deriveCaseFiscalYear(record:StoredCase):number{
  const fromBudget=record.caseInput.budgetLine.fiscalYearBE;
  if(Number.isFinite(fromBudget)&&fromBudget>=2500)return fromBudget;
  const monthKey=deriveCaseMonthKey(record);
  const fromMonth=fiscalYearFromMonthKey(monthKey);
  if(fromMonth)return fromMonth;
  const now=new Date();
  return now.getFullYear()+543+(now.getMonth()>=9?1:0);
}

export function formatThaiMonthYear(monthKey:string,short=false):string{
  const match=/^(\d{4})-(\d{2})$/.exec(monthKey);
  if(!match)return 'ยังไม่ระบุเดือน';
  const yearBE=Number(match[1])+543,monthIdx=Number(match[2])-1;
  if(monthIdx<0||monthIdx>11)return 'ยังไม่ระบุเดือน';
  return short?`${THAI_MONTHS_SHORT[monthIdx]} ${String(yearBE).slice(-2)}`:`${THAI_MONTHS_FULL[monthIdx]} ${yearBE}`;
}

export interface CaseNumberProgress{
  filled:number;
  total:number;
  missingDocIds:string[];
  complete:boolean;
}

export function summarizeCaseNumbers(record:StoredCase):CaseNumberProgress{
  const docs=record.caseInput.docs;
  const missingDocIds:string[]=[];
  let filled=0;
  for(const [docId,key] of TIMELINE){
    const entry=docs[key];
    const num='registryLogNo' in entry?entry.registryLogNo:('runningNo' in entry?entry.runningNo:undefined);
    if(num&&entry.date)filled++;
    else missingDocIds.push(docId);
  }
  return {filled,total:TIMELINE.length,missingDocIds,complete:missingDocIds.length===0};
}

export interface CaseMonthGroup{
  key:string;
  fiscalYearBE:number;
  monthKey:string;
  label:string;
  cases:StoredCase[];
}

export function groupCasesByFiscalMonth(
  cases:StoredCase[],
  sortMode:CaseSortMode='ORDER',
  amountFn?:(record:StoredCase)=>number,
):CaseMonthGroup[]{
  const buckets=new Map<string,CaseMonthGroup>();
  for(const item of cases){
    const fiscalYearBE=deriveCaseFiscalYear(item);
    const monthKey=deriveCaseMonthKey(item);
    const key=`${fiscalYearBE}::${monthKey||'NONE'}`;
    let group=buckets.get(key);
    if(!group){
      group={
        key,
        fiscalYearBE,
        monthKey,
        label:monthKey?`${formatThaiMonthYear(monthKey)} · ปีงบประมาณ ${fiscalYearBE}`:`ยังไม่ระบุเดือน · ปีงบประมาณ ${fiscalYearBE}`,
        cases:[],
      };
      buckets.set(key,group);
    }
    group.cases.push(item);
  }
  for(const group of buckets.values()){
    group.cases=sortCases(group.cases,sortMode,amountFn);
  }
  return Array.from(buckets.values()).sort((a,b)=>{
    if(a.fiscalYearBE!==b.fiscalYearBE)return b.fiscalYearBE-a.fiscalYearBE;
    if(!a.monthKey&&!b.monthKey)return 0;
    if(!a.monthKey)return 1;
    if(!b.monthKey)return -1;
    return b.monthKey.localeCompare(a.monthKey);
  });
}
