"use client";

import "./document-form.css";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { Building2, ChevronDown, ChevronLeft, ChevronRight, FileText, ListChecks, Paperclip, PenLine, Settings2, Users } from "lucide-react";
import {documentChecks, type Draft, type SavedDraft } from "@/lib/document";
import {isSignature} from "@/lib/floating-item";
import type {DirectoryOrganization,OrganizationInput} from "@/lib/organization-directory";
import type {CaseFolder} from "@/lib/cases/types";
import { BodyEditor } from "./body-editor";
import { ConclusionPicker } from "./writing-assistants";
import { CoreDocumentCasePanel } from "./cases/CoreDocumentCasePanel";
import { CoreTemplatePuller } from "./core-template-puller";
import { PlanHeaderEditor, PlanItemsEditor } from "./plan-editor";

const DEFAULT_RECIPIENT_PRESETS = [
  "นายกเทศมนตรีตำบลฉลอง",
  "ปลัดเทศบาลตำบลฉลอง",
  "รองนายกเทศมนตรีตำบลฉลอง",
  "รองปลัดเทศบาลตำบลฉลอง",
  "หัวหน้าสำนักปลัดเทศบาล",
  "ผู้อำนวยการกองสวัสดิการสังคม",
  "ผู้อำนวยการกองคลัง",
  "ผู้อำนวยการกองช่าง",
  "ผู้อำนวยการกองการศึกษา",
  "ผู้อำนวยการกองสาธารณสุขและสิ่งแวดล้อม",
  "ผู้อำนวยการกองยุทธศาสตร์และงบประมาณ",
  "ผู้ว่าราชการจังหวัดภูเก็ต",
  "นายอำเภอเมืองภูเก็ต",
  "ท้องถิ่นจังหวัดภูเก็ต",
  "แนบท้ายรายชื่อ",
];

const MinutesEditor=dynamic(()=>import("./minutes-editor").then(m=>m.MinutesEditor));
const MinutesPackConfig=dynamic(()=>import("./minutes-details").then(m=>m.MinutesPackConfig));
const MinutesPresetPicker=dynamic(()=>import("./minutes-details").then(m=>m.MinutesPresetPicker));
const MinutesMembersEditor=dynamic(()=>import("./minutes-details").then(m=>m.MinutesMembersEditor));
const MinutesSigningEditor=dynamic(()=>import("./minutes-details").then(m=>m.MinutesSigningEditor));
const TorSectionsEditor=dynamic(()=>import("./tor-editor").then(m=>m.TorSectionsEditor));
const TorSignersEditor=dynamic(()=>import("./tor-editor").then(m=>m.TorSignersEditor));
const DocumentTools=dynamic(()=>import("./document-tools").then(m=>m.DocumentTools));
const StructuredBody=dynamic(()=>import("./document-tools").then(m=>m.StructuredBody));
const ReviewChain=dynamic(()=>import("./document-tools").then(m=>m.ReviewChain));
const LegalLibrary=dynamic(()=>import("./document-tools").then(m=>m.LegalLibrary));
const AttachmentEditor=dynamic(()=>import("./attachment-editor").then(m=>m.AttachmentEditor));
const AppendixPagesEditor=dynamic(()=>import("./appendix-pages-editor").then(m=>m.AppendixPagesEditor));
const AppendixEditor=dynamic(()=>import("./appendix-editor").then(m=>m.AppendixEditor));
const SignatureEditor=dynamic(()=>import("./signature-editor").then(m=>m.SignatureEditor));
const FloatingItemsEditor=dynamic(()=>import("./floating-items-editor").then(m=>m.FloatingItemsEditor));

export function FormHelp({children}:{children:ReactNode}){
  return <details className="form-help"><summary>คำแนะนำ</summary><div>{children}</div></details>;
}

function Section({id,title,icon,children,tone="green"}:{id:string;title:string;icon:ReactNode;children:ReactNode;tone?:string}){
  return <details id={`form-${id}`} className={`form-section document-section tone-${tone}`} open>
    <summary><span className="section-icon">{icon}</span><strong>{title}</strong><ChevronDown size={17}/></summary>
    <div className="field-grid">{children}</div>
  </details>;
}

type FormMode='scroll'|'steps';
const FormFlowContext=createContext<{mode:FormMode;setMode:(mode:FormMode)=>void;selected:string;setSelected:(id:string)=>void}|null>(null);

// All sections stay mounted when changing steps, including unsaved editor input.
export function DocumentFormFlow({children}:{children:ReactNode}){
  const [mode,setMode]=useState<FormMode>('scroll');
  const [selected,setSelected]=useState('header');
  useEffect(()=>{try{if(localStorage.getItem('sarabun.form-mode')==='steps')setMode('steps');}catch{}},[]);
  function chooseMode(value:FormMode){setMode(value);try{localStorage.setItem('sarabun.form-mode',value);}catch{}}
  return <FormFlowContext.Provider value={{mode,setMode:chooseMode,selected,setSelected}}><div className="form-pane" data-form-mode={mode} data-form-step={selected}>{children}</div></FormFlowContext.Provider>;
}

export function DocumentFormNav({external,progressKey,issueCount}:{external:boolean;progressKey:Draft;issueCount:number}){
  const {mode,setMode,selected,setSelected}=useContext(FormFlowContext)!;
  const navRef=useRef<HTMLDivElement>(null);
  const checks=documentChecks(progressKey);
  const total=checks.length+1,done=checks.filter(c=>c.complete).length+(progressKey.status==='reviewed'&&issueCount===0?1:0),percent=Math.floor(done/total*100);
  const counts=Object.fromEntries(['header','attendees','body','signing'].map(id=>{const list=checks.filter(c=>c.section===id);return [id,list.length?list.filter(c=>c.complete).length+'/'+list.length:''];}));
  useEffect(()=>{
    const nav=navRef.current,pane=nav?.closest<HTMLElement>(".form-pane");
    if(!nav||!pane)return;
    const measure=()=>{
      const style=getComputedStyle(pane);
      const scrollsInPane=/(auto|scroll)/.test(style.overflowY);
      pane.style.setProperty("--section-nav-height",nav.offsetHeight+"px");
      pane.style.setProperty("--form-nav-sticky-top",scrollsInPane?"-"+style.paddingTop:"0px");
      pane.style.setProperty("--form-nav-left",style.paddingLeft);
      pane.style.setProperty("--form-nav-right",style.paddingRight);
    };
    const observer=new ResizeObserver(measure);
    observer.observe(nav);observer.observe(pane);
    window.addEventListener("resize",measure);
    measure();
    return()=>{observer.disconnect();window.removeEventListener("resize",measure);};
  },[]);
  const cancelMotion=useRef<()=>void>(()=>{});
  useEffect(()=>{setSelected('header');},[progressKey.type,setSelected]);
  useEffect(()=>{const pane=navRef.current?.closest<HTMLElement>('.form-pane');if(!pane||mode==='steps')return;let frame=0;
   const sync=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{const sections=Array.from(pane.querySelectorAll<HTMLElement>('[id^="form-"]')).filter(e=>e.getClientRects().length);const top=Math.max(0,pane.getBoundingClientRect().top)+(navRef.current?.offsetHeight||0)+40;const current=sections.filter(e=>e.getBoundingClientRect().top<=top).at(-1)||sections[0];if(current)setSelected(current.id.replace('form-',''));});};
   const focus=(e:Event)=>{const section=(e.target as HTMLElement).closest<HTMLElement>('[id^="form-"]');if(section)setSelected(section.id.replace('form-',''));};
   pane.addEventListener('scroll',sync,{passive:true});window.addEventListener('scroll',sync,{passive:true});pane.addEventListener('focusin',focus);sync();return()=>{cancelAnimationFrame(frame);pane.removeEventListener('scroll',sync);window.removeEventListener('scroll',sync);pane.removeEventListener('focusin',focus);};
  },[progressKey.type,mode,setSelected]);
  useEffect(()=>()=>cancelMotion.current(),[]);
  function jump(id:string){
    setSelected(id);
    if(mode==='steps'){
      cancelMotion.current();
      requestAnimationFrame(()=>scrollToSection(id));
    }else scrollToSection(id);
  }
  function scrollToSection(id:string){
    cancelMotion.current();
    const section=document.getElementById(`form-${id}`);
    if(!section)return;
    if(section instanceof HTMLDetailsElement)section.open=true;
    setSelected(id);
    const reduced=window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let parent=section.parentElement;
    while(parent&&(!/(auto|scroll)/.test(getComputedStyle(parent).overflowY)||parent.scrollHeight<=parent.clientHeight))parent=parent.parentElement;
    const scroller=parent??document.scrollingElement??document.documentElement;
    const nav=section.closest(".form-pane")?.querySelector(".form-navigation-sticky");
    const start=scroller.scrollTop;
    const top=parent?parent.getBoundingClientRect().top+parent.clientTop:0;
    const destination=Math.max(0,Math.min(scroller.scrollHeight-scroller.clientHeight,start+section.getBoundingClientRect().top-top-(nav?.getBoundingClientRect().height??76)-16));
    const duration=reduced?0:Math.min(850,480+Math.abs(destination-start)*.12);
    let frame=0;
    let glow:Animation|undefined;
    const cancel=()=>{
      cancelAnimationFrame(frame);
      glow?.cancel();
      for(const event of ["wheel","touchstart","pointerdown","keydown"])window.removeEventListener(event,cancel,true);
    };
    cancelMotion.current=cancel;
    for(const event of ["wheel","touchstart","pointerdown","keydown"])window.addEventListener(event,cancel,{capture:true,passive:true});
    const finish=()=>{
      const heading=section.querySelector<HTMLElement>(":scope > summary, :scope > h3")??section;
      if(!heading.hasAttribute("tabindex"))heading.tabIndex=-1;
      heading.focus({preventScroll:true});
      if(!reduced)glow=heading.animate([{backgroundColor:"#d8efe6",boxShadow:"inset 3px 0 #23866b"},{backgroundColor:getComputedStyle(heading).backgroundColor,boxShadow:"inset 0 0 transparent"}],{duration:1100,easing:"ease-out"});
      if(glow)glow.onfinish=cancel;else cancel();
    };
    const began=performance.now();
    const step=(now:number)=>{
      const progress=duration?Math.min(1,(now-began)/duration):1;
      const eased=progress<.5?4*progress**3:1-(-2*progress+2)**3/2;
      scroller.scrollTo({top:start+(destination-start)*eased,behavior:"instant"});
      if(progress<1)frame=requestAnimationFrame(step);else finish();
    };
    frame=requestAnimationFrame(step);
  }
  const links=[{id:"header",label:"ส่วนหัว",icon:Building2},...(external?[{id:"attachments",label:"สิ่งที่ส่งมาด้วย",icon:Paperclip}]:[]),...(progressKey.type==='minutes'?[{id:'attendees',label:'ผู้ประชุม',icon:Users}]:[]),{id:"body",label:"เนื้อหา",icon:FileText},{id:"signing",label:"ส่วนท้าย",icon:PenLine},...(!external?[{id:"attachments",label:"แนบท้าย",icon:Paperclip}]:[]),{id:"options",label:"เครื่องมือ",icon:Settings2},{id:"review",label:"ตรวจทาน",icon:ListChecks}];
  const currentIndex=Math.max(0,links.findIndex(link=>link.id===selected));
  return <><div className="form-mode-control" role="group" aria-label="วิธีกรอกแบบฟอร์ม"><span>วิธีกรอก</span>{([{value:'scroll',label:'แสดงทุกส่วน'},{value:'steps',label:'กรอกทีละส่วน'}] as const).map(option=><button type="button" key={option.value} aria-pressed={mode===option.value} onClick={()=>{cancelMotion.current();setMode(option.value);requestAnimationFrame(()=>scrollToSection(selected));}}>{option.label}</button>)}</div><section className="document-completion" aria-label="ความคืบหน้าเอกสาร"><div><strong>ความพร้อม {percent}%</strong><span>{done}/{total} รายการสำคัญ</span></div><progress aria-label="ข้อมูลสำคัญและการตรวจทาน" max={100} value={percent}/><small>อยู่ที่: {links.find(l=>l.id===selected)?.label||'ส่วนหัว'} · 100% หมายถึงกรอกและยืนยันตรวจทานแล้ว ไม่ใช่การอนุมัติ</small>{issueCount>0&&<details><summary>ยังขาด {issueCount} รายการ</summary>{checks.filter(c=>!c.complete).map(c=><button type="button" key={c.id} onClick={()=>jump(c.section)}>{c.label}</button>)}</details>}</section><div ref={navRef} className="form-navigation-sticky"><nav className="form-jump-nav" aria-label="ไปยังส่วนของแบบฟอร์ม">{links.map(({id,label,icon:Icon})=><button key={id} type="button" aria-label={label} aria-current={selected===id?'step':undefined} className={selected===id?"is-selected":undefined} onClick={()=>jump(id)}><Icon size={16}/><span>{label}</span>{counts[id]&&<small title="รายการสำคัญที่ครบแล้ว / ทั้งหมด">{counts[id]}</small>}{id==="review"&&<small>{issueCount||"✓"}</small>}</button>)}</nav>{mode==='steps'&&<div className="form-step-controls"><button type="button" disabled={currentIndex===0} onClick={()=>jump(links[currentIndex-1].id)}><ChevronLeft size={16}/>ย้อนกลับ</button><span role="status">ส่วนที่ {currentIndex+1}/{links.length} · {links[currentIndex].label}</span><button type="button" disabled={currentIndex===links.length-1} onClick={()=>jump(links[currentIndex+1].id)}>ถัดไป<ChevronRight size={16}/></button></div>}</div></>;
}

type Props={
  draft:Draft;
  savedId?:string;
  allDocuments?:SavedDraft[];
  organization:OrganizationInput;
  directory:DirectoryOrganization[];
  onManageOrganizations:()=>void;
  onChange:(patch:Partial<Draft>)=>void;
  onBusy:(busy:boolean)=>void;
  sources:Record<string,string>;
  onSources:(sources:Record<string,string>)=>void;
  pages:number;
  memoAnchorMm?:number;
  onPlaceSignature:(id:string)=>void;
  onOpenCaseFolder?:(source:{caseId:string;itemId?:string})=>void;
  onOpenSiblingDraft?:(draft:SavedDraft)=>void;
  onCaseFolderLoaded?:(folder:CaseFolder|null)=>void;
};

export function DocumentForm({draft:d,savedId,allDocuments,organization,directory,onManageOrganizations,onChange:change,onBusy,sources,onSources,pages,onPlaceSignature,memoAnchorMm,onOpenCaseFolder,onOpenSiblingDraft,onCaseFolderLoaded}:Props){
  const external=d.type==="external",memo=["internal","memorandum"].includes(d.type),minutes=d.type==="minutes",blank=d.type==="blank",tor=d.type==="tor",plan=d.type==="plan";
  const correspondence=external||memo,directed=correspondence||d.type==="stamped";
  const issued=["order","regulation","rule","announcement","statement","news","certificate","stamped"].includes(d.type);
  const signed=(!d.procurementSource||["internal","memorandum","external","order","announcement"].includes(d.type)||d.layout==='procurement-tor'||d.layout==='procurement-po'||d.layout==='procurement-inspection'||d.layout==='procurement-photos')&&(!["minutes","stamped","other","blank","tor","plan","news","statement"].includes(d.type)||((d.type==='other'||d.type==='blank')&&d.otherShowSignatures));
  const field=(key:keyof Draft,label:string,options:{wide?:boolean;required?:boolean;textarea?:boolean;type?:string;placeholder?:string}={})=><label className={options.wide?"wide":undefined} key={key}>{label}{options.required&&<span className="required"> *</span>}{options.textarea?<textarea rows={3} required={options.required} value={String(d[key])} maxLength={key==="attendees"||key==="absentees"||key==="participants"?10000:2000} placeholder={options.placeholder} onChange={e=>change({[key]:e.target.value})}/>:<input type={options.type||"text"} value={String(d[key])} required={options.required} maxLength={key==="subject"?300:2000} placeholder={options.placeholder} onChange={e=>change({[key]:options.type==="number"?Number(e.target.value):e.target.value})}/>}</label>;
  const date=field("date",minutes?"วันที่ประชุม":"วันที่หนังสือ",{type:"date"});
  const subject=field("subject",minutes?"ชื่อการประชุม":"เรื่อง / ชื่อร่าง",{required:true,wide:true,placeholder:"ระบุเรื่องของหนังสือ"});
  const agency=field("organization","ส่วนราชการเจ้าของหนังสือ",{required:d.type!=="other",wide:!external&&d.type!=="certificate"});
  const procurementFields=d.procurementForm&&<>
    {d.layout!=='procurement-photos'&&<label className="wide">ข้อความใต้หัวแบบฟอร์ม<textarea rows={2} value={d.procurementForm.headingLines.join('\n')} onChange={e=>change({procurementForm:{...d.procurementForm!,headingLines:e.target.value.split('\n')}})}/></label>}
    {d.procurementForm.metadataColumns.map((column,index)=><label key={index}>{index===0?'ข้อมูลผู้ขาย / ผู้รับจ้าง':'ข้อมูลใบสั่งซื้อ / ส่วนราชการ'}<textarea rows={5} value={column.join('\n')} onChange={e=>change({procurementForm:{...d.procurementForm!,metadataColumns:d.procurementForm!.metadataColumns.map((old,i)=>i===index?e.target.value.split('\n'):old)}})}/></label>)}
    {!d.procurementSource&&d.procurementForm.signatureDates.map((value,index)=>value||d.layout==='procurement-po'?<label key={`sign-date-${index}`}>วันที่ใต้ผู้ลงนาม {index+1}<input value={value} maxLength={200} onChange={e=>change({procurementForm:{...d.procurementForm!,signatureDates:d.procurementForm!.signatureDates.map((old,i)=>i===index?e.target.value:old)}})}/></label>:null)}
  </>;
  const contact=<>{field("department","หน่วยงานเจ้าของเรื่อง")}{field("phone","โทรศัพท์")}{external&&field("email","อีเมลติดต่อ",{wide:true})}</>;
  const attachmentCount=d.attachmentFiles.length+d.appendixPages.length+d.appendixImages.length;
  const attachments=<section id="form-attachments" className="form-section document-section tone-amber attachment-group" aria-label={external?"สิ่งที่ส่งมาด้วย":"เอกสารแนบท้าย"}>
    <h3 className="section-heading"><span className="section-icon"><Paperclip size={19}/></span>{external?"สิ่งที่ส่งมาด้วย":"เอกสารแนบท้าย"}<span className="section-count">{attachmentCount?`${attachmentCount} รายการ`:"ถ้ามี"}</span></h3>
    {external&&<div className="field-grid"><label className="wide">สิ่งที่ส่งมาด้วยเพิ่มเติม (ถ้ามี)<textarea rows={2} maxLength={2000} value={d.additionalEnclosures} onChange={e=>change({additionalEnclosures:e.target.value})} placeholder="รายการที่ส่งแยก เช่น แบบแปลน จำนวน 1 ชุด"/></label><p className="compact-hint wide">เอกสารและรูปที่เพิ่มด้านล่างจะปรากฏในสิ่งที่ส่งมาด้วยให้อัตโนมัติ</p></div>}
    <div className="attachment-options">
      {(correspondence||minutes||blank||tor||d.procurementSource)&&<AppendixPagesEditor pages={d.appendixPages} onChange={appendixPages=>change({appendixPages})}/>}
      <AppendixEditor title={d.appendixTitle} layout={d.appendixLayout} images={d.appendixImages} pages={pages} sources={sources} onTitle={appendixTitle=>change({appendixTitle})} onLayout={appendixLayout=>change({appendixLayout})} onImages={appendixImages=>change({appendixImages})} onSources={onSources} onBusy={onBusy} onPlaceImage={onPlaceSignature}/>
      {(correspondence||minutes||blank||tor||d.procurementSource)&&<AttachmentEditor draft={d} onChange={attachmentFiles=>change({attachmentFiles})} onBusy={onBusy} onPhrase={attachmentPhrase=>change({attachmentPhrase})}/>}
    </div>
  </section>;

  const safeDocs = allDocuments ?? [];
  const recipientPresets = Array.from(
    new Set([
      ...DEFAULT_RECIPIENT_PRESETS,
      ...safeDocs
        .map(doc => doc.recipient?.trim())
        .filter((v): v is string => Boolean(v && v.length <= 120)),
    ]),
  );

  return <>
    <CoreDocumentCasePanel draft={d} savedId={savedId} allDocuments={safeDocs} onChange={change} onOpenCaseFolder={onOpenCaseFolder} onOpenSiblingDraft={onOpenSiblingDraft} onCaseFolderLoaded={onCaseFolderLoaded}/>
    <CoreTemplatePuller currentDraft={d} currentSavedId={savedId} allDocuments={safeDocs} onApplyPatch={change}/>
    <Section id="header" title={minutes?"ข้อมูลการประชุม":tor?"หัวเรื่องร่าง TOR":plan?"ข้อมูลแบบฟอร์มแผนพัฒนาท้องถิ่น (ผ.02 / ผ.03)":blank?"ชื่อร่างและหัวข้อหน้ากระดาษ":"ส่วนหัวหนังสือ"} icon={<Building2 size={19}/>}>
      {["stamped","certificate","blank"].includes(d.type)&&field("subject","ชื่อร่างในรายการเอกสาร",{wide:true,required:true,placeholder:blank?"ใช้สำหรับจัดเก็บและค้นหา (ไม่พิมพ์ลงกระดาษ)":undefined})}
      {blank&&<label className="wide">หัวข้อกลางหน้ากระดาษ (เว้นว่างได้)<textarea rows={2} maxLength={1000} value={d.headerSubtitle} placeholder="พิมพ์หัวข้อที่ต้องการให้อยู่ด้านบนกระดาษ หรือเว้นว่างเพื่อใช้กระดาษเปล่า 100%" onChange={e=>change({headerSubtitle:e.target.value})}/></label>}
      {tor&&<>
        <label className="wide">หัวเรื่องบรรทัดแรก<input maxLength={400} value={d.torDoc.headingPrefix} onChange={e=>change({torDoc:{...d.torDoc,headingPrefix:e.target.value}})}/></label>
        <label className="wide">ชื่องาน / พัสดุและวิธีจัดซื้อจัดจ้าง<span className="required"> *</span><textarea rows={2} required maxLength={300} value={d.subject} placeholder="เช่น พัสดุสำหรับงานจัดจ้างเหมากั้นห้องเก็บของกองสวัสดิการ โดยวิธีเฉพาะเจาะจง" onChange={e=>change({subject:e.target.value})}/></label>
      </>}
      {plan&&<PlanHeaderEditor draft={d} onChange={change}/>}
      {!minutes&&!blank&&!tor&&!plan&&<div className="agency-fill wide"><label>กรอกข้อมูลหน่วยงานอัตโนมัติ<select value="" onChange={e=>{const org=directory.find(o=>o.id===e.target.value);if(org)change({organization:org.name,department:org.department,address:org.address,phone:org.phone})}}><option value="">เลือกหน่วยงาน หรือพิมพ์เอง</option>{directory.map(org=><option key={org.id} value={org.id}>{org.name}{org.department?' · '+org.department:''}</option>)}</select></label><button type="button" className="agency-manage-button" onClick={onManageOrganizations}><Settings2 size={15}/>จัดการรายชื่อหน่วยงาน</button></div>}
      {<details className="header-marks wide" open={d.urgency!=="ปกติ"||d.confidentiality!=="ปกติ"}><summary>ชั้นความเร็ว / ชั้นความลับ <span>{[d.urgency,d.confidentiality].filter(v=>v!=="ปกติ").join(" · ")||"ปกติ"}</span></summary><div className="field-grid"><label>ชั้นความเร็ว<select aria-label="ชั้นความเร็ว" value={d.urgency} onChange={e=>change({urgency:e.target.value as Draft["urgency"]})}>{["ปกติ","ด่วน","ด่วนมาก","ด่วนที่สุด"].map(v=><option key={v}>{v}</option>)}</select></label><label>ชั้นความลับ<select aria-label="ชั้นความลับ" value={d.confidentiality} onChange={e=>change({confidentiality:e.target.value as Draft["confidentiality"]})}>{["ปกติ","ลับ","ลับมาก","ลับที่สุด"].map(v=><option key={v}>{v}</option>)}</select></label>{d.confidentiality!=="ปกติ"&&<>{field("secretSetNumber","เลขที่ชุด",{type:"number"})}{field("secretSetTotal","จำนวนชุดทั้งหมด",{type:"number"})}</>}</div></details>}
      {blank||tor||plan?null:minutes?<><MinutesPackConfig draft={d} onChange={change}/><MinutesPresetPicker draft={d} onChange={change}/>{subject}{field("meetingNo","ครั้งที่",{required:true})}{date}{field("location","สถานที่",{required:true,wide:true})}<details className="header-marks wide" open={!d.organization}><summary>หน่วยงานเจ้าของรายงาน</summary>{agency}</details></>:memo?<>{agency}{contact}{field("number","เลขที่หนังสือ")}{date}{subject}</>:external||d.type==="certificate"?<>{field("number","เลขที่หนังสือ")}{agency}{field("address","ที่อยู่ส่วนราชการ",{textarea:true,wide:true})}{external&&<>{date}{subject}</>}</>:<>
        {d.type!=="stamped"&&agency}
        {!["news","other","announcement"].includes(d.type)&&field("number",["regulation","rule","statement"].includes(d.type)?"ฉบับที่ (ถ้ามี)":"เลขที่หนังสือ")}
        {d.type!=="stamped"&&subject}
        {["order","regulation","rule","announcement","statement","news"].includes(d.type)&&<label className="wide">ข้อความต่อจากเรื่อง (เหนือเส้นคั่น)<textarea rows={2} maxLength={1000} value={d.headerSubtitle} placeholder="เช่น สำหรับการจัดซื้อ... / ของส่วนราชการ... (ขึ้นบรรทัดใหม่ได้)" onChange={e=>change({headerSubtitle:e.target.value})}/></label>}
        {(["regulation","rule","other"].includes(d.type))&&date}
      </>}
      {directed&&<>
        {correspondence&&<label>คำขึ้นต้น<select value={d.salutation} onChange={e=>change({salutation:e.target.value})}><option>เรียน</option><option>กราบเรียน</option><option>นมัสการ</option></select></label>}
        <label className={!correspondence?"wide":undefined}>
          {d.type==="stamped"?"ถึง":"ผู้รับหนังสือ"}<span className="required"> *</span>
          <div style={{display:"flex",gap:6,alignItems:"center"}}>
            <input
              type="text"
              list="sarabun-recipient-presets"
              required
              maxLength={300}
              value={d.recipient}
              placeholder="พิมพ์ชื่อผู้รับ หรือเลือกจากรายการ..."
              onChange={e=>change({recipient:e.target.value})}
              style={{flex:1,minWidth:0}}
            />
            <select
              aria-label="เลือกผู้รับหนังสือจากรายการมาตรฐาน"
              value={recipientPresets.includes(d.recipient)?d.recipient:""}
              onChange={e=>{if(e.target.value)change({recipient:e.target.value});}}
              style={{width:155,flexShrink:0}}
              title="เลือกผู้รับหนังสือมาตรฐาน (แล้วพิมพ์แก้ไขเพิ่มเติมได้)"
            >
              <option value="">เลือกผู้รับ...</option>
              {recipientPresets.map(r=><option key={r} value={r}>{r}</option>)}
            </select>
          </div>
          <datalist id="sarabun-recipient-presets">
            {recipientPresets.map(r=><option key={r} value={r}/>)}
          </datalist>
        </label>
        {external&&field("reference","อ้างถึง (ถ้ามี)",{textarea:true,wide:true,placeholder:"ชื่อหนังสือ เลขที่ และวันที่"})}
      </>}
    </Section>
    {external&&attachments}
    {minutes&&<Section id="attendees" title="ผู้เข้าประชุม" icon={<Users size={19}/>}>{<MinutesMembersEditor draft={d} onChange={change}/>}{field("attendees",d.minutesAttendanceMode==="table"?"รายชื่อผู้มาประชุมเพิ่มเติม (ข้อความ)":"ผู้มาประชุม",{textarea:true,wide:true,required:d.minutesAttendanceMode==="text"})}{field("absentees","ผู้ไม่มาประชุม พร้อมเหตุผล",{textarea:true,wide:true})}{field("participants","ผู้เข้าร่วมประชุม",{textarea:true,wide:true})}{field("startTime","เริ่มประชุมเวลา",{type:"time",required:true})}</Section>}
    <Section id="body" title={minutes?"เนื้อหาการประชุม":tor?"เนื้อหาร่าง TOR (10 หัวข้อ)":plan?"รายการในตาราง ผ.02 / ผ.03":blank?"เนื้อหาบนหน้ากระดาษ (ไม่บังคับ)":"เนื้อหาหนังสือ"} icon={<FileText size={19}/>} tone="blue">
      {procurementFields}
      {minutes&&<MinutesEditor draft={d} onChange={change}/>}
      {tor&&<TorSectionsEditor draft={d} onChange={change}/>}
      {plan&&<PlanItemsEditor draft={d} onChange={change}/>}
      {!(minutes&&d.minutesMode==="agenda")&&!tor&&!plan&&<>{!blank&&<StructuredBody draft={d} onChange={change}/>}{d.bodyMode==="free"&&<div className="wide"><label htmlFor="document-body">{minutes?"ระเบียบวาระ ความคิดเห็น และมติที่ประชุม":blank?"ข้อความหรือตาราง (เว้นว่างได้หากจัดวางด้วยกล่องข้อความ Text Box ด้านล่าง)":"ข้อความ"}{!blank&&<span className="required"> *</span>}</label><BodyEditor id="document-body" value={d.body} required={!blank} onChange={body=>change({body})}/>{!blank&&<ConclusionPicker draft={d} onChange={change}/>}</div>}</>}
      {["order","regulation","rule"].includes(d.type)&&field("effectiveDate","ข้อกำหนดวันมีผลใช้บังคับ",{wide:true,textarea:true,placeholder:"เช่น ทั้งนี้ ตั้งแต่วันที่ … เป็นต้นไป"})}
      <div className="wide"><FormHelp>ขึ้นบรรทัดใหม่เพื่อเริ่มย่อหน้า ระบบย่อหน้า 2.5 ซม. ให้อัตโนมัติ เลือกข้อความแล้วกดตัวหนา หรือแทรกตารางจากแถบเครื่องมือได้</FormHelp></div>
    </Section>
    <Section id="signing" title={minutes?"ปิดการประชุม":tor?"ลายเซ็นรับรองร่าง TOR ทุกหน้า":signed?"ส่วนท้ายและผู้ลงนาม":"ส่วนท้ายหนังสือ"} icon={<PenLine size={19}/>} tone="violet">
      {minutes?<>{field("endTime","เลิกประชุมเวลา",{type:"time",required:true})}{field("recorder","ผู้จดรายงานการประชุม",{required:true,wide:true})}<MinutesSigningEditor draft={d} onChange={change}/></>:tor?<TorSignersEditor draft={d} onChange={change}/>:<>
        {blank&&<label className="check-label wide"><input type="checkbox" checked={d.otherShowSignatures} onChange={e=>change({otherShowSignatures:e.target.checked})}/>เพิ่มช่องลงนามท้ายเอกสาร</label>}
        {external&&field("closing","คำลงท้าย",{wide:true,required:true})}
        {d.type==="stamped"&&agency}
        {issued&&!["regulation","rule"].includes(d.type)&&date}
        {d.type==="order"&&field("orderReceivedBy","รับคำสั่ง (เฉพาะกรณีมีอำนาจรับคำสั่ง)",{wide:true})}
        {signed&&<>{field("signer","ชื่อ–นามสกุลผู้ลงนาม",{required:true,wide:true})}{field("position","ตำแหน่ง",{textarea:true,required:true,wide:true})}</>}
        {(external||d.type==="stamped")&&<><div className="field-divider wide">ส่วนราชการเจ้าของเรื่อง</div>{contact}{external&&field("copies","สำเนาส่ง (ถ้ามี)",{wide:true,textarea:true})}{external&&field("footerMotto","คำขวัญท้ายหนังสือ (ถ้ามี)",{wide:true,placeholder:"เช่น ภูเก็ตสามัคคี ร่วมใจภักดิ์ รักษ์สถาบันพระมหากษัตริย์"})}</>}
        {d.type==="certificate"&&<><label className="check-label wide"><input type="checkbox" checked={d.certificatePhotoArea} onChange={e=>change({certificatePhotoArea:e.target.checked})}/>เพิ่มพื้นที่รูปถ่ายและผู้ได้รับการรับรอง</label>{d.certificatePhotoArea&&field("certificateRecipient","ชื่อผู้ได้รับการรับรอง",{wide:true})}</>}
        {d.type==="other"&&!d.otherShowSignatures&&<p className="compact-hint wide">แบบนี้ไม่มีส่วนลงนามตายตัว เพิ่มข้อความที่ต้องการไว้ในเนื้อหาได้</p>}
        {(signed||d.type==="stamped")&&<div className="wide"><FormHelp>{d.type==="stamped"?"ตรวจว่ารายการนี้เข้าเงื่อนไขหนังสือประทับตรา และต้องประทับตราชื่อส่วนราชการด้วยหมึกแดง พร้อมผู้รับผิดชอบลงชื่อย่อกำกับ":"การกรอกชื่อยังไม่ใช่การลงลายมือชื่อ ต้องตรวจอำนาจผู้ลงนามก่อนออกหนังสือ"}</FormHelp></div>}
      </>}
      <SignatureEditor items={d.floatingItems} pages={d.copyMark==="สำเนาคู่ฉบับ"?Math.max(1,Math.floor(pages/2)):pages} sources={sources} onChange={floatingItems=>change({floatingItems})} onSources={onSources} onBusy={onBusy} onPlace={onPlaceSignature}/>
    </Section>
    {!d.procurementSource?<ReviewChain draft={d} onChange={change}/>:<p className="field-note">เอกสารจัดซื้อจัดจ้างเติมผู้เสนอของบันทึกข้อความ ผู้มีอำนาจลงนามของคำสั่ง/ประกาศ และผู้ตรวจรับของใบตรวจรับอัตโนมัติ ผู้ลงนามอื่นจัดวางด้วย Text Box ในเครื่องมือเพิ่มเติม</p>}
    {!external&&attachments}
    <section id="form-options" className="form-options" aria-label="เครื่องมือเพิ่มเติม">
      <h3 className="section-heading"><Settings2 size={19}/>เครื่องมือเพิ่มเติม</h3>
      <DocumentTools draft={d} onChange={change}/>
      <FloatingItemsEditor memoAnchorMm={memoAnchorMm} maxItems={30-d.floatingItems.filter(isSignature).length} items={d.floatingItems.filter(item=>!isSignature(item))} pages={d.copyMark==="สำเนาคู่ฉบับ"?Math.max(1,Math.floor(pages/2)):pages} sources={sources} onChange={floatingItems=>change({floatingItems:[...d.floatingItems.filter(isSignature),...floatingItems]})} onSources={onSources} onBusy={onBusy} onPlace={onPlaceSignature}/>
      <LegalLibrary draft={d} onChange={change}/>
    </section>
  </>;
}
