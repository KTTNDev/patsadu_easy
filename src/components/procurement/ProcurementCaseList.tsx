'use client';
import {useEffect,useMemo,useState,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {BellRing,BookOpen,CalendarClock,ChevronDown,ChevronUp,FolderSync,PencilLine,PieChart,Route,Send,Sparkles,X} from 'lucide-react';
import {BudgetSummaryCard} from './BudgetSummaryCard';
import {ProcurementMirrorModal} from './modals/ProcurementMirrorModal';
import {defaultCaseTracker,type CaseWorkStatus,type StoredCase} from '@/lib/procurement/workspace/model';
import {
  CASE_SORT_OPTIONS,
  collectDueWorkflowReminders,
  deriveCaseFiscalYear,
  deriveCaseMonthKey,
  FISCAL_MONTH_ORDER,
  formatThaiMonthYear,
  formatThaiShortDate,
  getExportDateState,
  groupCasesByFiscalMonth,
  NOTE_QUICK_CHIPS,
  summarizeCaseNumbers,
  WORK_STATUS_LIST,
  WORK_STATUS_MAP,
  type CaseSortMode,
} from '@/lib/procurement/workspace/tracker';
import {procurementJson} from '@/lib/procurement/storage/client-request';
import {formAmounts,money} from './fields';

export function ProcurementCaseList({
  cases,
  error,
  busy,
  onStartNew,
  onOpenCirculars,
  onOpenAiImport,
  onOpen,
  onOpenWorkflow,
  onQuickSave,
  onOpenMaster,
  onOpenArchive,
  onOpenSample,
  children,
}:{
  cases:StoredCase[];
  error:string;
  busy:boolean;
  onStartNew:(type:'BUY'|'HIRE'|'RENT')=>void;
  onOpenCirculars?:()=>void;
  onOpenAiImport?:()=>void;
  onOpen:(record:StoredCase)=>void;
  onOpenWorkflow?:(record:StoredCase)=>void;
  onQuickSave:(record:StoredCase)=>Promise<void>;
  onOpenMaster:()=>void;
  onOpenArchive:()=>void;
  onOpenSample:(kind:'1520'|'22890'|'hire')=>void;
  children?:ReactNode;
}){
  const [typeFilter,setTypeFilter]=useState<'ALL'|'BUY'|'HIRE'|'RENT'>('ALL');
  const [yearFilter,setYearFilter]=useState<string>('ALL');
  const [monthFilter,setMonthFilter]=useState<string>('ALL');
  const [statusFilter,setStatusFilter]=useState<'ALL'|CaseWorkStatus>('ALL');
  const [sortMode,setSortMode]=useState<CaseSortMode>('ORDER');
  const [search,setSearch]=useState('');
  const [showBudgetSummary,setShowBudgetSummary]=useState(false);
  const [showMirrorModal,setShowMirrorModal]=useState(false);
  const [editingId,setEditingId]=useState<string|null>(null);
  const [draftStatus,setDraftStatus]=useState<CaseWorkStatus>('PREPARING_APPROVAL');
  const [draftMonth,setDraftMonth]=useState('');
  const [draftExportDate,setDraftExportDate]=useState('');
  const [draftSortOrder,setDraftSortOrder]=useState('');
  const [draftNote,setDraftNote]=useState('');
  const [savingNote,setSavingNote]=useState(false);
  const [updatingId,setUpdatingId]=useState<string|null>(null);
  const [sendingDigest,setSendingDigest]=useState(false);
  const [noteMessage,setNoteMessage]=useState('');

  const dueReminders=useMemo(()=>collectDueWorkflowReminders(cases),[cases]);

  async function sendDailyDigestToLine(){
    if(sendingDigest||busy)return;
    setSendingDigest(true);
    setNoteMessage('');
    try{
      const res=await procurementJson<{ok:boolean;message:string}>(
        '/api/procurement/reminders',
        {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mode:'DAILY_DIGEST'})},
        'ส่งแจ้งเตือน LINE ไม่สำเร็จ',
      );
      setNoteMessage(res.message);
    }catch(e){
      setNoteMessage(e instanceof Error?e.message:'ส่งแจ้งเตือน LINE ไม่สำเร็จ');
    }finally{
      setSendingDigest(false);
    }
  }

  const caseAmount=(r:StoredCase)=>formAmounts(r.caseInput.items,r.caseInput.vendor.isVatRegistered).grandTotal||0;
  const sum=(rows:StoredCase[])=>rows.reduce((n,r)=>n+caseAmount(r),0);

  const fiscalYears=useMemo(()=>{
    const set=new Set<number>();
    for(const item of cases)set.add(deriveCaseFiscalYear(item));
    return Array.from(set).sort((a,b)=>b-a);
  },[cases]);

  const yearScoped=useMemo(
    ()=>yearFilter==='ALL'?cases:cases.filter(r=>String(deriveCaseFiscalYear(r))===yearFilter),
    [cases,yearFilter],
  );

  const monthOptions=useMemo(()=>{
    const counts=new Map<string,number>();
    for(const item of yearScoped){
      const key=deriveCaseMonthKey(item);
      if(key)counts.set(key,(counts.get(key)??0)+1);
    }
    return Array.from(counts.entries()).sort(([a],[b])=>{
      if(yearFilter!=='ALL'){
        const idxA=FISCAL_MONTH_ORDER.indexOf(a.slice(5,7) as typeof FISCAL_MONTH_ORDER[number]);
        const idxB=FISCAL_MONTH_ORDER.indexOf(b.slice(5,7) as typeof FISCAL_MONTH_ORDER[number]);
        if(idxA!==idxB)return idxB-idxA;
      }
      return b.localeCompare(a);
    });
  },[yearScoped,yearFilter]);

  const periodScoped=useMemo(()=>{
    const q=search.trim().toLowerCase();
    return yearScoped.filter(r=>{
      if(monthFilter!=='ALL'&&deriveCaseMonthKey(r)!==monthFilter)return false;
      if(statusFilter!=='ALL'&&(r.tracker?.status??'PREPARING_APPROVAL')!==statusFilter)return false;
      if(q){
        const hay=[
          r.caseInput.projectTitleShort,
          r.caseInput.vendor.shopName,
          r.caseInput.budgetLine.categoryGroup,
          r.caseInput.budgetLine.categoryType,
          r.caseInput.purposeText,
          r.caseInput.docs.laasContractNo,
          r.caseInput.docs.egpProjectNo,
          r.tracker?.note,
        ].filter(Boolean).join(' ').toLowerCase();
        if(!hay.includes(q))return false;
      }
      return true;
    });
  },[yearScoped,monthFilter,statusFilter,search]);

  const buyCases=periodScoped.filter(r=>r.caseInput.procurementType==='BUY');
  const hireCases=periodScoped.filter(r=>r.caseInput.procurementType==='HIRE');
  const rentCases=periodScoped.filter(r=>r.caseInput.procurementType==='RENT');
  const shown=typeFilter==='ALL'?periodScoped:typeFilter==='BUY'?buyCases:typeFilter==='HIRE'?hireCases:rentCases;
  const groups=useMemo(()=>groupCasesByFiscalMonth(shown,sortMode,caseAmount),[shown,sortMode]);

  const hasActiveFilter=yearFilter!=='ALL'||monthFilter!=='ALL'||statusFilter!=='ALL'||typeFilter!=='ALL'||!!search.trim();

  function openNoteEditor(r:StoredCase){
    if(editingId===r.caseInput.id){setEditingId(null);return;}
    const tr=r.tracker??defaultCaseTracker();
    setEditingId(r.caseInput.id);
    setDraftStatus(tr.status);
    setDraftMonth(tr.workMonth??'');
    setDraftExportDate(tr.exportSignDate??'');
    setDraftSortOrder(tr.sortOrder!=null?String(tr.sortOrder):'');
    setDraftNote(tr.note??'');
    setNoteMessage('');
  }

  function appendChip(text:string){
    setDraftNote(prev=>{
      const trimmed=prev.trim();
      if(!trimmed)return text;
      if(trimmed.includes(text))return trimmed;
      return `${trimmed} · ${text}`;
    });
  }

  async function saveQuickNote(r:StoredCase){
    setSavingNote(true);
    setNoteMessage('');
    try{
      const parsedOrder=draftSortOrder.trim()?Math.max(1,Math.min(99999,Math.floor(Number(draftSortOrder)))):null;
      const updated:StoredCase={
        ...structuredClone(r),
        tracker:{
          status:draftStatus,
          workMonth:draftMonth.trim(),
          exportSignDate:draftExportDate.trim(),
          hardDeadline:r.tracker?.hardDeadline??'',
          sortOrder:Number.isFinite(parsedOrder)?parsedOrder:null,
          note:draftNote.trim(),
          workflowReminders:r.tracker?.workflowReminders??[],
        },
      };
      await onQuickSave(updated);
      setEditingId(null);
      setNoteMessage('บันทึกขั้นตอน กำหนด Export และโน้ตเรียบร้อยแล้ว');
    }finally{
      setSavingNote(false);
    }
  }

  async function handleInlineStatusChange(r:StoredCase,nextStatus:CaseWorkStatus){
    if(updatingId||busy)return;
    setUpdatingId(r.caseInput.id);
    setNoteMessage('');
    try{
      const cur=r.tracker??defaultCaseTracker();
      const updated:StoredCase={
        ...structuredClone(r),
        tracker:{...cur,status:nextStatus},
      };
      await onQuickSave(updated);
      setNoteMessage(`อัปเดตขั้นตอนงานเป็น “${WORK_STATUS_MAP[nextStatus].label}” แล้ว`);
    }finally{
      setUpdatingId(null);
    }
  }

  async function handleMoveOrder(groupCases:StoredCase[],index:number,direction:-1|1){
    const swapIdx=index+direction;
    if(swapIdx<0||swapIdx>=groupCases.length||updatingId||busy)return;
    const target=groupCases[index];
    const neighbor=groupCases[swapIdx];
    setUpdatingId(target.caseInput.id);
    setNoteMessage('');
    try{
      // Normalize sequential order numbers across the group so swapping is always deterministic
      const orderMap=new Map<string,number>();
      groupCases.forEach((item,i)=>{
        orderMap.set(item.caseInput.id,i+1);
      });
      const targetOrder=orderMap.get(target.caseInput.id)!;
      const neighborOrder=orderMap.get(neighbor.caseInput.id)!;
      orderMap.set(target.caseInput.id,neighborOrder);
      orderMap.set(neighbor.caseInput.id,targetOrder);

      for(const item of groupCases){
        const desired=orderMap.get(item.caseInput.id)!;
        if((item.tracker?.sortOrder??null)!==desired){
          const updated:StoredCase={
            ...structuredClone(item),
            tracker:{...(item.tracker??defaultCaseTracker()),sortOrder:desired},
          };
          await onQuickSave(updated);
        }
      }
      setNoteMessage('บันทึกลำดับงานเรียบร้อยแล้ว');
    }finally{
      setUpdatingId(null);
    }
  }

  const heading=typeFilter==='ALL'
    ? `ทะเบียนคุมงานจัดซื้อจัดจ้าง (${shown.length} งาน)`
    : typeFilter==='BUY'
      ? `ทะเบียนคุมงานจัดซื้อ (${shown.length} งาน)`
      : typeFilter==='HIRE'
        ? `ทะเบียนคุมงานจัดจ้าง (${shown.length} งาน)`
        : `ทะเบียนคุมงานเช่า (${shown.length} งาน)`;

  const editingCase = useMemo(
    () => (editingId ? cases.find(c => c.caseInput.id === editingId) ?? null : null),
    [cases, editingId],
  );

  useEffect(() => {
    if (!editingCase) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !savingNote) {
        e.preventDefault();
        setEditingId(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editingCase, savingNote]);

  return (
    <div className="pw-workspace">
      <div className="pw-row" style={{justifyContent: 'flex-end', marginBottom: 10}}>
        <button className="pw-primary" onClick={()=>onStartNew('BUY')}>+ เริ่มงานจัดซื้อ</button>
        <button className="pw-hire-btn" onClick={()=>onStartNew('HIRE')}>+ เริ่มงานจัดจ้าง</button>
        <button className="pw-rent-btn" onClick={()=>onStartNew('RENT')}>+ เริ่มงานเช่า</button>
        {onOpenCirculars&&(
          <button type="button" onClick={onOpenCirculars} style={{display:'inline-flex',alignItems:'center',gap:5}}>
            <BookOpen size={14} strokeWidth={1.75}/>
            <span>ชุดเอกสารหนังสือเวียน (ว 804 / ว 119)</span>
          </button>
        )}
        {onOpenAiImport&&(
          <button type="button" onClick={onOpenAiImport} style={{display:'inline-flex',alignItems:'center',gap:5}}>
            <Sparkles size={14} strokeWidth={1.75}/>
            <span>สร้างจากไฟล์ (AI)</span>
          </button>
        )}
        <button type="button" onClick={()=>setShowMirrorModal(true)} style={{display:'inline-flex',alignItems:'center',gap:5}}>
          <FolderSync size={14} strokeWidth={1.75}/>
          <span>สำรองเป็นโฟลเดอร์ (Word/PDF)</span>
        </button>
        <button type="button" onClick={()=>setShowBudgetSummary(v=>!v)} style={{display:'inline-flex',alignItems:'center',gap:5}}>
          <PieChart size={14} strokeWidth={1.75}/>
          <span>{showBudgetSummary?'ซ่อนสรุปงบประมาณ':'สรุปงบประมาณ'}</span>
        </button>
        <button onClick={onOpenMaster}>ข้อมูลหลัก</button>
        <button onClick={onOpenArchive}>เอกสารที่จัดเก็บก่อนย้ายระบบ</button>
      </div>

      {error&&<p role="alert" className="pw-banner pw-error">{error}</p>}
      {noteMessage&&<p role="status" className="pw-banner pw-info">{noteMessage}</p>}
      {showBudgetSummary&&<BudgetSummaryCard onClose={()=>setShowBudgetSummary(false)}/>}
      {showMirrorModal&&<ProcurementMirrorModal onClose={()=>setShowMirrorModal(false)}/>}

      {dueReminders.length>0&&(
        <section className="pw-card pw-rem-banner" aria-label="แจ้งเตือนกำหนดออกเลขสมุดคุม">
          <div className="pw-rem-banner-head">
            <div className="pw-rem-banner-title">
              <BellRing size={15} strokeWidth={2}/>
              <strong>แจ้งเตือนกำหนดออกเลข ({dueReminders.length} ช่วงงาน)</strong>
            </div>
            <button
              type="button"
              className="pw-table-btn pw-primary"
              disabled={busy||sendingDigest}
              onClick={()=>void sendDailyDigestToLine()}
            >
              <Send size={12} strokeWidth={1.75}/>
              <span>{sendingDigest?'กำลังส่ง LINE…':'ส่งสรุปเข้า LINE'}</span>
            </button>
          </div>
          <div className="pw-rem-banner-list">
            {dueReminders.slice(0,5).map(rem=>{
              const targetCase=cases.find(c=>c.caseInput.id===rem.caseId);
              return (
                <button
                  key={`${rem.caseId}-${rem.stage}`}
                  type="button"
                  className={`pw-rem-chip is-${rem.urgency.toLowerCase()}`}
                  onClick={()=>{if(targetCase)(onOpenWorkflow??onOpen)(targetCase);}}
                >
                  <span className="pw-rem-chip-tag">
                    {rem.urgency==='OVERDUE'?'เลยกำหนด':rem.urgency==='DUE_TODAY'?'วันนี้':formatThaiShortDate(rem.remindDate)}
                  </span>
                  <strong>{rem.projectTitle}</strong>
                  <span>· ช่วง {rem.stage} (ค้าง {rem.missingDocs.length} ฉบับ)</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <section className="pw-card pw-filter-card" aria-label="ตัวกรองปีงบประมาณและเดือน">
        <div className="pw-filter-row">
          <div className="pw-filter-group" role="group" aria-label="เลือกปีงบประมาณ">
            <span className="pw-filter-label">ปีงบประมาณ</span>
            <button
              type="button"
              className={`pw-binder-filter${yearFilter==='ALL'?' is-active':''}`}
              aria-pressed={yearFilter==='ALL'}
              onClick={()=>{setYearFilter('ALL');setMonthFilter('ALL');}}
            >
              ทุกปีงบ ({cases.length})
            </button>
            {fiscalYears.map(fy=>(
              <button
                key={fy}
                type="button"
                className={`pw-binder-filter${yearFilter===String(fy)?' is-active':''}`}
                aria-pressed={yearFilter===String(fy)}
                onClick={()=>{setYearFilter(String(fy));setMonthFilter('ALL');}}
              >
                ปีงบ {fy}
              </button>
            ))}
          </div>

          <div className="pw-filter-controls">
            <label className="pw-filter-select">
              <span>เดือน</span>
              <select aria-label="กรองตามเดือน" value={monthFilter} onChange={e=>setMonthFilter(e.target.value)}>
                <option value="ALL">ทุกเดือน ({yearScoped.length})</option>
                {monthOptions.map(([key,count])=>(
                  <option key={key} value={key}>{formatThaiMonthYear(key)} ({count} งาน)</option>
                ))}
              </select>
            </label>

            <label className="pw-filter-select">
              <span>ขั้นตอน</span>
              <select aria-label="กรองตามขั้นตอนงาน" value={statusFilter} onChange={e=>setStatusFilter(e.target.value as 'ALL'|CaseWorkStatus)}>
                <option value="ALL">ทุกขั้นตอน</option>
                {WORK_STATUS_LIST.map(s=>(
                  <option key={s.value} value={s.value}>{s.shortLabel}</option>
                ))}
              </select>
            </label>

            <label className="pw-filter-select">
              <span>เรียงลำดับ</span>
              <select aria-label="เรียงลำดับงาน" value={sortMode} onChange={e=>setSortMode(e.target.value as CaseSortMode)}>
                {CASE_SORT_OPTIONS.map(opt=>(
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </label>

            <label className="pw-filter-search">
              <span className="pw-sr-only">ค้นหางานจัดซื้อจัดจ้าง</span>
              <input
                type="search"
                aria-label="ค้นหางานจัดซื้อจัดจ้าง"
                placeholder="ค้นหาชื่องาน, ร้านค้า, หมวด หรือโน้ต..."
                value={search}
                onChange={e=>setSearch(e.target.value)}
              />
            </label>

            {hasActiveFilter&&(
              <button
                type="button"
                className="pw-filter-reset"
                onClick={()=>{setYearFilter('ALL');setMonthFilter('ALL');setStatusFilter('ALL');setTypeFilter('ALL');setSearch('');}}
              >
                ล้างตัวกรอง
              </button>
            )}
          </div>
        </div>
      </section>

      <div className="pw-summary-grid" role="group" aria-label="แยกประเภทงานจัดซื้อและจัดจ้าง">
        <button type="button" className={`pw-summary-card${typeFilter==='ALL'?' is-active':''}`} aria-pressed={typeFilter==='ALL'} onClick={()=>setTypeFilter('ALL')}>
          <span>งานทั้งหมด{yearFilter!=='ALL'?` · ปีงบ ${yearFilter}`:''}</span>
          <strong>{periodScoped.length} งาน</strong>
          <small>วงเงินรวม {money(sum(periodScoped))} บาท</small>
        </button>
        <button type="button" className={`pw-summary-card pw-summary-buy${typeFilter==='BUY'?' is-active':''}`} aria-pressed={typeFilter==='BUY'} onClick={()=>setTypeFilter('BUY')}>
          <span>งานจัดซื้อ</span>
          <strong>{buyCases.length} งาน</strong>
          <small>วงเงินรวม {money(sum(buyCases))} บาท</small>
        </button>
        <button type="button" className={`pw-summary-card pw-summary-hire${typeFilter==='HIRE'?' is-active':''}`} aria-pressed={typeFilter==='HIRE'} onClick={()=>setTypeFilter('HIRE')}>
          <span>งานจัดจ้าง</span>
          <strong>{hireCases.length} งาน</strong>
          <small>วงเงินรวม {money(sum(hireCases))} บาท</small>
        </button>
        <button type="button" className={`pw-summary-card pw-summary-rent${typeFilter==='RENT'?' is-active':''}`} aria-pressed={typeFilter==='RENT'} onClick={()=>setTypeFilter('RENT')}>
          <span>งานเช่า</span>
          <strong>{rentCases.length} งาน</strong>
          <small>วงเงินรวม {money(sum(rentCases))} บาท</small>
        </button>
      </div>

      <section className="pw-card pw-register-card">
        <div className="pw-register-head">
          <h2>{heading}</h2>
        </div>

        {groups.length?(
          <div className="pw-register-groups">
            {groups.map(group=>(
              <div key={group.key} className="pw-month-group">
                <div className="pw-month-banner">
                  <strong>{group.label}</strong>
                  <span>{group.cases.length} งาน · รวม {money(sum(group.cases))} บาท</span>
                </div>

                <div className="pw-table-scroll pw-register-scroll">
                  <table className="pw-register-table">
                    <colgroup>
                      <col className="pw-cg-order"/>
                      <col className="pw-cg-title"/>
                      <col className="pw-cg-money"/>
                      <col className="pw-cg-export"/>
                      <col className="pw-cg-status"/>
                      <col className="pw-cg-note"/>
                      <col className="pw-cg-actions"/>
                    </colgroup>
                    <thead>
                      <tr>
                        <th className="pw-col-order" title="ลำดับงาน">#</th>
                        <th className="pw-col-title">รายการงาน / คู่ค้า</th>
                        <th className="pw-col-money">วงเงิน (บาท)</th>
                        <th className="pw-col-export-date">กำหนด Export</th>
                        <th className="pw-col-status">ขั้นตอนงาน</th>
                        <th className="pw-col-note">บันทึกช่วยจำ</th>
                        <th className="pw-col-actions">จัดการ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {group.cases.map((r,idx)=>{
                        const hire=r.caseInput.procurementType==='HIRE';
                        const rent=r.caseInput.procurementType==='RENT';
                        const title=r.caseInput.projectTitleShort||r.caseInput.budgetLine.categoryType||(hire?'งานจัดจ้างใหม่ (ยังกรอกไม่ครบ)':rent?'งานเช่าใหม่ (ยังกรอกไม่ครบ)':'งานจัดซื้อใหม่ (ยังกรอกไม่ครบ)');
                        const budgetTag=[r.caseInput.budgetLine.categoryGroup,r.caseInput.budgetLine.categoryType].filter(Boolean).join(' · ');
                        const progress=summarizeCaseNumbers(r);
                        const statusKey=r.tracker?.status??'PREPARING_APPROVAL';
                        const statusStep=WORK_STATUS_MAP[statusKey].step;
                        const exportDate=r.tracker?.exportSignDate?.trim()??'';
                        const exportDateLabel=formatThaiShortDate(exportDate);
                        const exportDateState=getExportDateState(exportDate,statusKey);
                        const noteText=r.tracker?.note?.trim()??'';
                        const isEditing=editingId===r.caseInput.id;
                        const isUpdating=updatingId===r.caseInput.id;
                        const canReorder=sortMode==='ORDER'&&group.cases.length>1;

                        return (
                          <tr key={r.caseInput.id} className={isEditing?'is-editing':undefined}>
                              <td className="pw-col-order">
                                <div className="pw-order-cell">
                                  <span className="pw-order-num" title={r.tracker?.sortOrder!=null?`ลำดับกำหนดเอง: ${r.tracker.sortOrder}`:`ลำดับที่ ${idx+1}`}>
                                    {idx+1}
                                  </span>
                                  {canReorder&&(
                                    <div className="pw-order-arrows">
                                      <button
                                        type="button"
                                        className="pw-order-btn"
                                        disabled={idx===0||!!updatingId||busy}
                                        aria-label={`เลื่อนขึ้น ${title}`}
                                        title="เลื่อนขึ้น"
                                        onClick={()=>void handleMoveOrder(group.cases,idx,-1)}
                                      >
                                        <ChevronUp size={11} strokeWidth={2.2}/>
                                      </button>
                                      <button
                                        type="button"
                                        className="pw-order-btn"
                                        disabled={idx===group.cases.length-1||!!updatingId||busy}
                                        aria-label={`เลื่อนลง ${title}`}
                                        title="เลื่อนลง"
                                        onClick={()=>void handleMoveOrder(group.cases,idx,1)}
                                      >
                                        <ChevronDown size={11} strokeWidth={2.2}/>
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </td>
                              <td className="pw-col-title">
                                <button type="button" className="pw-case-title-btn" onClick={()=>onOpen(r)}>
                                  <span className={`pw-type-badge ${hire?'pw-type-hire':rent?'pw-type-rent':'pw-type-buy'}`}>{hire?'จัดจ้าง':rent?'เช่า':'จัดซื้อ'}</span>
                                  <strong>{title}</strong>
                                </button>
                                <div className="pw-case-sub">
                                  <span className="pw-case-vendor">{r.caseInput.vendor.shopName||(hire?'ยังไม่ระบุผู้รับจ้าง':rent?'ยังไม่ระบุผู้ให้เช่า':'ยังไม่ระบุร้าน')}</span>
                                  {budgetTag&&<span className="pw-case-cat">· {budgetTag}</span>}
                                  {r.caseInput.docs.laasContractNo?.trim()&&(
                                    <span
                                      className="pw-inline-contract"
                                      title={`เลขที่สัญญา / ข้อตกลง: ${r.caseInput.docs.laasContractNo.trim()}`}
                                    >
                                      {r.caseInput.docs.laasContractNo.trim()}
                                    </span>
                                  )}
                                  <span
                                    className={`pw-pill pw-inline-num ${progress.complete?'pw-num-ok':'pw-num-wait'}`}
                                    title={progress.complete?`เลขสมุดคุมครบ ${progress.filled}/${progress.total}`:`ยังขาดเลข/วันที่เอกสาร: ${progress.missingDocIds.join(', ')}`}
                                  >
                                    เลขคุม {progress.filled}/{progress.total}
                                  </span>
                                </div>
                              </td>
                              <td className="pw-col-money">
                                <strong>{money(caseAmount(r))}</strong>
                              </td>
                              <td className="pw-col-export-date">
                                <button
                                  type="button"
                                  className={`pw-export-date-btn is-${exportDateState.toLowerCase()}`}
                                  title={exportDateLabel?`กำหนด Export เสนอเซ็น: ${exportDateLabel} (คลิกเพื่อแก้ไข)`:'คลิกเพื่อกำหนดวัน Export เอกสารเสนอเซ็น'}
                                  onClick={()=>openNoteEditor(r)}
                                >
                                  <CalendarClock size={12} strokeWidth={1.75}/>
                                  <span>{exportDateLabel||'กำหนดวัน'}</span>
                                </button>
                                {exportDateState==='OVERDUE'&&<small className="pw-date-hint is-overdue">เลยกำหนด</small>}
                                {exportDateState==='DUE_SOON'&&<small className="pw-date-hint is-soon">ใกล้ถึงกำหนด</small>}
                              </td>
                              <td className="pw-col-status">
                                <div className="pw-status-cell">
                                  <select
                                    aria-label={`ขั้นตอนงาน ${title}`}
                                    className={`pw-status-select pw-status-${statusKey.toLowerCase()}`}
                                    value={statusKey}
                                    disabled={isUpdating||busy}
                                    onChange={e=>void handleInlineStatusChange(r,e.target.value as CaseWorkStatus)}
                                  >
                                    {WORK_STATUS_LIST.map(s=>(
                                      <option key={s.value} value={s.value}>{s.shortLabel}</option>
                                    ))}
                                  </select>
                                  <div className="pw-step-bar" aria-hidden="true">
                                    {[1,2,3,4,5].map(n=>(
                                      <span key={n} className={`pw-step-seg${n<=statusStep?' is-filled':''}${n===statusStep?` is-step-${statusStep}`:''}`}/>
                                    ))}
                                  </div>
                                </div>
                              </td>
                              <td className="pw-col-note">
                                <button
                                  type="button"
                                  className={`pw-note-preview${noteText?' has-note':''}`}
                                  title={noteText||'คลิกเพื่อเพิ่มบันทึกช่วยจำ'}
                                  onClick={()=>openNoteEditor(r)}
                                >
                                  {noteText||'เพิ่มโน้ต…'}
                                </button>
                              </td>
                              <td className="pw-col-actions">
                                <div className="pw-row pw-row-nowrap pw-actions-wrap">
                                  {onOpenWorkflow&&(
                                    <button
                                      type="button"
                                      className="pw-table-btn pw-table-icon-btn"
                                      aria-label={`ลายแทงออกเลข ${title}`}
                                      title="ลายแทงออกเลข & แผนแจ้งเตือน"
                                      onClick={()=>onOpenWorkflow(r)}
                                    >
                                      <Route size={13} strokeWidth={1.75}/>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    className={`pw-table-btn pw-table-icon-btn${isEditing?' is-active':''}`}
                                    aria-expanded={isEditing}
                                    aria-label={`แก้ไขติดตามงานและโน้ต ${title}`}
                                    title="ติดตามงาน / กำหนดวัน / โน้ต"
                                    onClick={()=>openNoteEditor(r)}
                                  >
                                    <PencilLine size={13} strokeWidth={1.75}/>
                                  </button>
                                  <button type="button" className="pw-table-btn pw-table-open" onClick={()=>onOpen(r)}>
                                    เปิดงาน
                                  </button>
                                </div>
                              </td>
                            </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        ):(
          <div className="pw-empty-list">
            <p>
              {hasActiveFilter
                ? 'ไม่พบงานที่ตรงกับตัวกรองปีงบประมาณ / เดือน / สถานะ หรือคำค้นหาที่เลือก'
                : 'ยังไม่มีงานในแบบฟอร์มชุดใหม่ · งานที่ทำไว้ก่อนหน้านี้เปิดได้จาก “เอกสารที่จัดเก็บก่อนย้ายระบบ”'}
            </p>
            <div className="pw-row">
              {hasActiveFilter&&<button type="button" onClick={()=>{setYearFilter('ALL');setMonthFilter('ALL');setStatusFilter('ALL');setTypeFilter('ALL');setSearch('');}}>แสดงงานทั้งหมด</button>}
              <button type="button" className="pw-primary" onClick={()=>onStartNew('BUY')}>+ เริ่มงานจัดซื้อใหม่</button>
              <button type="button" className="pw-hire-btn" onClick={()=>onStartNew('HIRE')}>+ เริ่มงานจัดจ้างใหม่</button>
              <button type="button" className="pw-rent-btn" onClick={()=>onStartNew('RENT')}>+ เริ่มงานเช่าใหม่</button>
            </div>
          </div>
        )}
      </section>

      <details className="pw-card">
        <summary>ทดลองข้อมูลตัวอย่าง (ไม่ใช่ข้อมูลจริง)</summary>
        <p>เมื่อเปิดจะสร้างงานตัวอย่างแยกให้ และบันทึกลงฐานข้อมูลเดียวกับงานของคุณ สามารถลบภายหลังได้</p>
        <div className="pw-row">
          <button onClick={()=>onOpenSample('1520')}>เปิดตัวอย่างจัดซื้อ 1,520 บาท · 2 รายการ</button>
          <button onClick={()=>onOpenSample('22890')}>เปิดตัวอย่างจัดซื้อ 22,890 บาท · 7 รายการ</button>
          <button onClick={()=>onOpenSample('hire')}>เปิดตัวอย่างจัดจ้าง 3,500 บาท · จ้างเหมาซ่อมแซม</button>
        </div>
      </details>

      {editingCase &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="บันทึกช่วยจำและสถานะงานจัดซื้อจัดจ้าง"
            data-testid="procurement-note-popup"
            className="pw-note-popup-backdrop"
            onClick={e => {
              if (e.target === e.currentTarget && !savingNote) setEditingId(null);
            }}
          >
            <div className="pw-note-popup-dialog">
              <div className="pw-note-popup-head">
                <div style={{minWidth: 0}}>
                  <div style={{fontSize: 11.5, color: '#00E664', fontWeight: 700}}>
                    บันทึกช่วยจำ &amp; สถานะงาน
                  </div>
                  <div
                    style={{
                      fontSize: 14.5,
                      fontWeight: 700,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {editingCase.caseInput.projectTitleShort ||
                      editingCase.caseInput.budgetLine.categoryType ||
                      'งานจัดซื้อจัดจ้าง'}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={savingNote}
                  onClick={() => setEditingId(null)}
                  aria-label="ปิดหน้าต่างโน้ต"
                  className="pw-note-popup-close"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="pw-note-drawer" style={{padding: 16, background: 'transparent', border: 0}}>
                <div className="pw-note-status-group" role="group" aria-label="เลือกขั้นตอนงาน">
                  <span className="pw-filter-label">ขั้นตอนงาน</span>
                  {WORK_STATUS_LIST.map(item => (
                    <button
                      key={item.value}
                      type="button"
                      className={`pw-status-pick pw-status-${item.value.toLowerCase()}${draftStatus === item.value ? ' is-selected' : ''}`}
                      aria-pressed={draftStatus === item.value}
                      onClick={() => setDraftStatus(item.value)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                <div className="pw-note-meta-grid">
                  <label className="pw-note-month">
                    <span>วันกำหนด Export เสนอเซ็น</span>
                    <input
                      type="date"
                      aria-label="วันกำหนด Export เอกสารเพื่อเสนอเซ็น"
                      value={draftExportDate}
                      onChange={e => setDraftExportDate(e.target.value)}
                    />
                    <small className="pw-muted">
                      {draftExportDate
                        ? `กำหนดส่ง: ${formatThaiShortDate(draftExportDate)}`
                        : 'เว้นว่างได้หากยังไม่กำหนดวัน'}
                    </small>
                  </label>

                  <label className="pw-note-month">
                    <span>ลำดับงาน</span>
                    <input
                      type="number"
                      min={1}
                      max={99999}
                      placeholder="อัตโนมัติ"
                      aria-label="ลำดับงานในทะเบียนคุม"
                      value={draftSortOrder}
                      onChange={e => setDraftSortOrder(e.target.value)}
                    />
                    <small className="pw-muted">ใช้เรียงลำดับในเดือน (1, 2, 3…)</small>
                  </label>

                  <label className="pw-note-month">
                    <span>เดือนดำเนินงาน</span>
                    <input
                      type="month"
                      aria-label="เดือนที่ดำเนินงาน"
                      value={draftMonth}
                      onChange={e => setDraftMonth(e.target.value)}
                    />
                    <small className="pw-muted">
                      {draftMonth
                        ? `แสดงใน ${formatThaiMonthYear(draftMonth)}`
                        : `อัตโนมัติ: ${formatThaiMonthYear(
                            deriveCaseMonthKey({
                              ...editingCase,
                              tracker: {
                                ...(editingCase.tracker ?? defaultCaseTracker()),
                                workMonth: '',
                              },
                            }),
                          )}`}
                    </small>
                  </label>
                </div>

                <label className="pw-field">
                  <span>บันทึกช่วยจำ (Note)</span>
                  <textarea
                    rows={4}
                    autoFocus
                    aria-label="บันทึกช่วยจำงาน"
                    placeholder="จดบันทึกความคืบหน้า เลขที่จองแล้ว หรือเอกสารที่ยังขาด…"
                    value={draftNote}
                    onChange={e => setDraftNote(e.target.value)}
                  />
                </label>

                <div className="pw-chips" aria-label="ข้อความบันทึกช่วยจำด่วน">
                  {NOTE_QUICK_CHIPS.map(chip => (
                    <button key={chip} type="button" onClick={() => appendChip(chip)}>
                      + {chip}
                    </button>
                  ))}
                </div>

                <div
                  className="pw-row pw-note-drawer-foot"
                  style={{justifyContent: 'flex-end', marginTop: 8}}
                >
                  <button type="button" disabled={savingNote} onClick={() => setEditingId(null)}>
                    ยกเลิก
                  </button>
                  <button
                    type="button"
                    className="pw-primary"
                    disabled={busy || savingNote}
                    onClick={() => void saveQuickNote(editingCase)}
                  >
                    {savingNote ? 'กำลังบันทึก…' : 'บันทึกโน้ตและสถานะ'}
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}

      {children}
    </div>
  );
}
