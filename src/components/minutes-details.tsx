'use client';
import {useState} from 'react';
import {ArrowDown,ArrowUp,Plus,Trash2} from 'lucide-react';
import {documentYear,type Draft} from '@/lib/document';
import {minutesPresets,minutesPresetPatch,type MinutesPresetId} from '@/lib/minutes-presets';
import {BodyEditor} from './body-editor';
type Props={draft:Draft;onChange:(patch:Partial<Draft>)=>void};
const moved=<T,>(items:T[],index:number,offset:number)=>{const next=[...items],to=index+offset;if(to<0||to>=items.length)return next;[next[index],next[to]]=[next[to],next[index]];return next;};
function RowActions({index,length,onMove,onRemove,label}:{index:number;length:number;onMove:(offset:number)=>void;onRemove:()=>void;label:string}){return <div className="agenda-actions"><button type="button" className="secondary" aria-label={`เลื่อน${label} ${index+1} ขึ้น`} disabled={index===0} onClick={()=>onMove(-1)}><ArrowUp size={16}/></button><button type="button" className="secondary" aria-label={`เลื่อน${label} ${index+1} ลง`} disabled={index===length-1} onClick={()=>onMove(1)}><ArrowDown size={16}/></button><button type="button" className="secondary" aria-label={`ลบ${label} ${index+1}`} onClick={onRemove}><Trash2 size={16}/></button></div>;}
export function MinutesPackConfig({draft,onChange}:Props){
 const pack=draft.minutesPack;
 const patchPack=(patch:Partial<Draft['minutesPack']>)=>onChange({minutesPack:{...pack,...patch}});
 const toggleEnabled=(enabled:boolean)=>{
  if(enabled){
   const patch=draft.meetingAgenda.length?{minutesMode:'agenda' as const,minutesAttendanceMode:'table' as const,minutesPack:{...pack,enabled:true,fiscalYear:pack.fiscalYear||(draft.date?String(documentYear(draft.date,'fiscal')):'')}}:minutesPresetPatch(draft,'committee-pack','replace');
   onChange(patch);
  }else{
   patchPack({enabled:false});
  }
 };
 return <div className="wide minutes-pack-config">
  <label className="check-label"><input type="checkbox" checked={pack.enabled} onChange={e=>toggleEnabled(e.target.checked)}/><strong>ชุดเอกสารการประชุม 3 ฉบับ (ใบเซ็นชื่อ / ระเบียบวาระ / รายงานการประชุม)</strong></label>
  {pack.enabled&&<div className="minutes-pack-panel">
   <div className="minutes-pack-checks" role="group" aria-label="เลือกฉบับที่ต้องการสร้าง">
    <label className="check-label"><input type="checkbox" checked={pack.includeAttendance} onChange={e=>patchPack({includeAttendance:e.target.checked})}/>1. ใบเซ็นชื่อการประชุม</label>
    <label className="check-label"><input type="checkbox" checked={pack.includeAgenda} onChange={e=>patchPack({includeAgenda:e.target.checked})}/>2. ระเบียบวาระการประชุม</label>
    <label className="check-label"><input type="checkbox" checked={pack.includeMinutes} onChange={e=>patchPack({includeMinutes:e.target.checked})}/>3. รายงานการประชุม</label>
    <label className="check-label"><input type="checkbox" checked={pack.includePhotos} onChange={e=>patchPack({includePhotos:e.target.checked})}/>ภาพถ่ายแนบท้าย</label>
   </div>
   <div className="minutes-fields">
    <label>ชื่อคณะกรรมการ<input maxLength={400} value={pack.committeeName} placeholder="เช่น คณะกรรมการจัดทำแบบรูปรายงานก่อสร้าง" onChange={e=>patchPack({committeeName:e.target.value})}/></label>
    <label>ประจำปีงบประมาณ พ.ศ.<input maxLength={20} value={pack.fiscalYear} placeholder="เช่น 2569" onChange={e=>patchPack({fiscalYear:e.target.value})}/></label>
   </div>
   <label>ชื่อโครงการ / เรื่องที่ประชุม<input maxLength={500} value={pack.projectName} placeholder="เช่น ก่อสร้างอาคารอเนกประสงค์ 5 ชั้น ซอยธนูเทพ หมู่ที่ 8" onChange={e=>patchPack({projectName:e.target.value})}/></label>
   <label>วิธีการจัดซื้อจัดจ้าง (ถ้ามี)<input maxLength={400} value={pack.procurementMethod} placeholder="เช่น ด้วยวิธีประกวดราคาอิเล็กทรอนิกส์ (e-bidding)" onChange={e=>patchPack({procurementMethod:e.target.value})}/></label>
   <div className="minutes-fields">
    <label>หัวบรรทัดแรกใบเซ็นชื่อ<input maxLength={300} value={pack.attendanceTitle} placeholder="ใบเซ็นชื่อการประชุม" onChange={e=>patchPack({attendanceTitle:e.target.value})}/></label>
    <label>วาระที่ไม่มีข้อความ (ใบระเบียบวาระ)<select value={pack.agendaEmptyStyle} onChange={e=>patchPack({agendaEmptyStyle:e.target.value as 'dots'|'none'})}><option value="dots">เส้นจุดไข่ปลา (...) 3 บรรทัด</option><option value="none">แสดงข้อความ -ไม่มี-</option></select></label>
   </div>
  </div>}
 </div>;
}
export function MinutesPresetPicker({draft,onChange}:Props){
 const [selected,setSelected]=useState<MinutesPresetId>(draft.minutesPreset),[message,setMessage]=useState('');
 const apply=(mode:'append'|'replace')=>{
  if(mode==='replace'&&draft.meetingAgenda.length&&!confirm('แทนที่วาระเดิมทั้งหมดด้วยแม่แบบที่เลือก? ข้ออภิปรายและมติในวาระเดิมจะถูกแทนที่ แต่รายชื่อและรายละเอียด TOR ที่กรอกไว้จะยังอยู่'))return;
  try{onChange(minutesPresetPatch(draft,selected,mode));setMessage('เพิ่มแม่แบบแล้ว แก้หัวข้อ รายชื่อ รายละเอียด และมติให้ตรงกับการประชุมจริงได้');}catch(e){setMessage(e instanceof Error?e.message:'เพิ่มแม่แบบไม่สำเร็จ');}
 };
 return <div className="wide minutes-preset"><label>แม่แบบรายงานการประชุม<select value={selected} onChange={e=>setSelected(e.target.value as MinutesPresetId)}>{minutesPresets.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><p className="field-note">{minutesPresets.find(p=>p.id===selected)?.description} · ข้อความอิสระเดิมยังเก็บไว้เมื่อเปลี่ยนเป็นโหมดวาระ</p><div className="minutes-controls"><button type="button" className="secondary" onClick={()=>apply('append')}><Plus size={16}/>{draft.meetingAgenda.length?'เพิ่มแม่แบบต่อท้ายวาระเดิม':'ใช้แม่แบบนี้'}</button>{draft.meetingAgenda.length>0&&<button type="button" className="secondary" onClick={()=>apply('replace')}>แทนที่วาระเดิม</button>}</div>{message&&<p role="status" className="field-note">{message}</p>}<label>หัวรายงาน (เว้นว่างเพื่อใช้แบบเดิม)<input maxLength={300} value={draft.minutesTitle} onChange={e=>onChange({minutesTitle:e.target.value})} placeholder="รายงานการประชุมคณะกรรมการจัดทำร่างขอบเขตของงาน (TOR)"/></label></div>;
}
export function MinutesMembersEditor({draft,onChange}:Props){
 const edit=(index:number,patch:Partial<Draft['meetingMembers'][number]>)=>onChange({meetingMembers:draft.meetingMembers.map((m,i)=>i===index?{...m,...patch}:m)});
 return <div className="wide minutes-members"><label>รูปแบบรายชื่อผู้ประชุม<select value={draft.minutesAttendanceMode} onChange={e=>onChange({minutesAttendanceMode:e.target.value as Draft['minutesAttendanceMode']})}><option value="text">ข้อความแบบเดิม</option><option value="table">ตารางรายชื่อ พร้อมช่องลงลายมือชื่อ</option></select></label>{draft.minutesAttendanceMode==='table'&&<><p className="field-note">ระบุชื่อ ตำแหน่ง และหน้าที่ตามคำสั่งแต่งตั้ง เลือกสถานะมาประชุม / ไม่มา / ผู้เข้าร่วมอื่นได้ ช่องลายมือชื่อเว้นไว้สำหรับลงนาม</p>{draft.meetingMembers.map((m,i)=><section className="agenda-card" key={i} aria-label={`ผู้ประชุมคนที่ ${i+1}`}><div className="section-title"><strong>รายชื่อที่ {i+1}</strong><RowActions index={i} length={draft.meetingMembers.length} label="ผู้ประชุม" onMove={offset=>onChange({meetingMembers:moved(draft.meetingMembers,i,offset)})} onRemove={()=>{if(confirm('ลบรายชื่อนี้ออกจากการประชุม?'))onChange({meetingMembers:draft.meetingMembers.filter((_,n)=>n!==i)});}}/></div><div className="minutes-fields"><label>ชื่อ–นามสกุล<input maxLength={300} value={m.name} onChange={e=>edit(i,{name:e.target.value})}/></label><label>ตำแหน่งราชการ<input maxLength={500} value={m.position} onChange={e=>edit(i,{position:e.target.value})}/></label><label>หน้าที่ในคณะกรรมการ<input list="minutes-roles" maxLength={200} value={m.role} onChange={e=>edit(i,{role:e.target.value})}/></label><label>สถานะการเข้าประชุม<select value={m.status} onChange={e=>edit(i,{status:e.target.value as typeof m.status})}><option value="present">มาประชุม</option><option value="absent">ไม่มาประชุม</option><option value="participant">ผู้เข้าร่วมประชุมอื่น</option></select></label></div><label>หมายเหตุ / เหตุผลที่ไม่มา<input maxLength={1000} value={m.note} onChange={e=>edit(i,{note:e.target.value})}/></label></section>)}<button type="button" className="secondary" disabled={draft.meetingMembers.length>=60} onClick={()=>onChange({meetingMembers:[...draft.meetingMembers,{name:'',position:'',role:'กรรมการ',status:'present',note:''}]})}><Plus size={16}/>เพิ่มผู้ประชุม</button><datalist id="minutes-roles">{['ประธานกรรมการ','กรรมการ','กรรมการและเลขานุการ','ผู้ช่วยเลขานุการ','ผู้เข้าร่วมประชุม'].map(role=><option key={role} value={role}/>)}</datalist></>}</div>;
}
export function MinutesSigningEditor({draft,onChange}:Props){
 const edit=(index:number,patch:Partial<Draft['meetingSigners'][number]>)=>onChange({meetingSigners:draft.meetingSigners.map((m,i)=>i===index?{...m,...patch}:m)});
 const pack=draft.minutesPack;
 const patchPack=(patch:Partial<Draft['minutesPack']>)=>onChange({minutesPack:{...pack,...patch}});
 const validMembers=draft.meetingMembers.filter(m=>m.name.trim()&&m.status!=='absent');
 return <div className="wide minutes-signing">
  {draft.meetingMembers.length>0&&<label>เลือกผู้จดรายงานจากใบเซ็นชื่อ<select value="" onChange={e=>{const m=draft.meetingMembers[Number(e.target.value)];if(m)onChange(pack.enabled?{recorder:m.name,recorderPosition:m.role||m.position||'กรรมการและเลขานุการ',recorderRole:draft.recorderRole||'ผู้จดรายงานการประชุม'}:{recorder:m.name,recorderPosition:m.position,recorderRole:m.role?m.role+' / ผู้จดรายงานการประชุม':'ผู้จดรายงานการประชุม'});}}><option value="">เลือกชื่อจากใบเซ็นชื่อ หรือพิมพ์เองด้านบน</option>{draft.meetingMembers.map((m,i)=><option key={i} value={i} disabled={!m.name.trim()||m.status==='absent'}>{m.name||`รายชื่อ ${i+1} (ยังไม่ระบุชื่อ)`}{m.role?` · ${m.role}`:''}</option>)}</select></label>}
  {pack.enabled&&<div className="agenda-card" style={{marginTop:8}}>
   <strong>ผู้ตรวจรายงานการประชุม (ลายเซ็นคนที่ 2)</strong>
   {validMembers.length>0&&<label>เลือกผู้ตรวจรายงานจากใบเซ็นชื่อ<select value="" onChange={e=>{const m=draft.meetingMembers[Number(e.target.value)];if(m)patchPack({reviewerName:m.name,reviewerRole:m.role||m.position||'ประธานกรรมการ'});}}><option value="">เลือกจากใบเซ็นชื่อ หรือพิมพ์เอง</option>{draft.meetingMembers.map((m,i)=><option key={i} value={i} disabled={!m.name.trim()||m.status==='absent'}>{m.name||`รายชื่อ ${i+1}`}{m.role?` · ${m.role}`:''}</option>)}</select></label>}
   <div className="minutes-fields">
    <label>ชื่อผู้ตรวจรายงาน<input maxLength={300} value={pack.reviewerName} placeholder="เช่น นายกิตติศักดิ์ ภิรมย์" onChange={e=>patchPack({reviewerName:e.target.value})}/></label>
    <label>ตำแหน่งท้ายบรรทัดลงชื่อ<input maxLength={200} value={pack.reviewerRole} placeholder="ประธานกรรมการ" onChange={e=>patchPack({reviewerRole:e.target.value})}/></label>
   </div>
   <label>คำอธิบายใต้ชื่อผู้ตรวจ<input maxLength={200} value={pack.reviewerLabel} placeholder="ผู้ตรวจรายงานการประชุม" onChange={e=>patchPack({reviewerLabel:e.target.value})}/></label>
  </div>}
  {pack.enabled&&pack.includePhotos&&<div className="agenda-card" style={{marginTop:8}}>
   <strong>ผู้รายงานท้ายภาพถ่ายแนบท้าย</strong>
   {validMembers.length>0&&<label>เลือกผู้รายงานจากใบเซ็นชื่อ<select value="" onChange={e=>{const m=draft.meetingMembers[Number(e.target.value)];if(m)patchPack({photoReporterName:m.name,photoReporterRole:m.role||m.position||'กรรมการและเลขานุการ'});}}><option value="">เว้นว่างเพื่อใช้ชื่อผู้จดรายงานอัตโนมัติ</option>{draft.meetingMembers.map((m,i)=><option key={i} value={i} disabled={!m.name.trim()||m.status==='absent'}>{m.name||`รายชื่อ ${i+1}`}{m.role?` · ${m.role}`:''}</option>)}</select></label>}
   <div className="minutes-fields">
    <label>ชื่อผู้รายงาน (เว้นว่าง = ใช้ผู้จด)<input maxLength={300} value={pack.photoReporterName} placeholder={draft.recorder||'ใช้ชื่อผู้จดรายงาน'} onChange={e=>patchPack({photoReporterName:e.target.value})}/></label>
    <label>ตำแหน่งผู้รายงาน<input maxLength={200} value={pack.photoReporterRole} placeholder="กรรมการและเลขานุการ" onChange={e=>patchPack({photoReporterRole:e.target.value})}/></label>
   </div>
  </div>}
  <details open={draft.minutesAttendanceMode==='table'||draft.meetingSigners.length>0}><summary>{pack.enabled?'บทบาทผู้จดและผู้ลงนามเพิ่มเติม':'ตำแหน่งผู้จดและผู้ลงนามท้ายรายงาน'}</summary><div className="minutes-fields"><label>{pack.enabled?'ตำแหน่งท้ายบรรทัดลงชื่อผู้จด':'ตำแหน่งผู้จดรายงาน'}<input maxLength={500} value={draft.recorderPosition} placeholder={pack.enabled?'กรรมการและเลขานุการ':undefined} onChange={e=>onChange({recorderPosition:e.target.value})}/></label><label>บทบาทที่แสดงใต้ชื่อผู้จด<input maxLength={200} value={draft.recorderRole} onChange={e=>onChange({recorderRole:e.target.value})}/></label></div>{draft.meetingSigners.map((m,i)=><section className="agenda-card" key={i} aria-label={`ผู้ลงนามเพิ่มเติม ${i+1}`}><div className="section-title"><strong>ผู้ลงนามเพิ่มเติม {i+1}</strong><RowActions index={i} length={draft.meetingSigners.length} label="ผู้ลงนามประชุม" onMove={offset=>onChange({meetingSigners:moved(draft.meetingSigners,i,offset)})} onRemove={()=>onChange({meetingSigners:draft.meetingSigners.filter((_,n)=>n!==i)})}/></div><label>ชื่อผู้ลงนาม<input maxLength={300} value={m.name} onChange={e=>edit(i,{name:e.target.value})}/></label><div className="minutes-fields"><label>ตำแหน่งผู้ลงนาม<input maxLength={500} value={m.position} onChange={e=>edit(i,{position:e.target.value})}/></label><label>บทบาทผู้ลงนาม<input maxLength={200} value={m.role} onChange={e=>edit(i,{role:e.target.value})}/></label></div></section>)}<div className="minutes-controls"><button type="button" className="secondary" disabled={draft.meetingSigners.length>=20} onClick={()=>onChange({meetingSigners:[...draft.meetingSigners,{name:'',position:'',role:'กรรมการ'}]})}><Plus size={16}/>เพิ่มผู้ลงนามท้ายรายงาน</button>{draft.meetingMembers.length>0&&<button type="button" className="secondary" onClick={()=>{const existing=new Set([draft.recorder.trim(),pack.reviewerName.trim(),...draft.meetingSigners.map(s=>s.name.trim())]);const added=draft.meetingMembers.filter(m=>m.status==='present'&&m.name.trim()&&!existing.has(m.name.trim())).map(({name,position,role})=>({name,position,role}));if(draft.meetingSigners.length+added.length>20){alert('ผู้ลงนามรวมต้องไม่เกิน 20 คน');return;}onChange({meetingSigners:[...draft.meetingSigners,...added]});}}>เพิ่มจากกรรมการที่มาประชุม</button>}</div></details>
 </div>;
}
export function TorDetailsEditor({draft,onChange}:Props){
 const tor=draft.minutesTor,patch=(value:Partial<typeof tor>)=>onChange({minutesTor:{...tor,...value}});
 const edit=(i:number,value:Partial<typeof tor.sections[number]>)=>patch({sections:tor.sections.map((s,n)=>n===i?{...s,...value}:s)});
 return <div className="wide tor-details"><h4>ข้อมูลประกอบการพิจารณา TOR</h4><div className="minutes-fields"><label>คำสั่งแต่งตั้งเลขที่<input maxLength={200} value={tor.appointmentNumber} onChange={e=>patch({appointmentNumber:e.target.value})}/></label><label>วันที่คำสั่งแต่งตั้ง<input type="date" value={tor.appointmentDate} onChange={e=>patch({appointmentDate:e.target.value})}/></label><label>ผู้แต่งตั้ง / หน่วยงาน<input maxLength={500} value={tor.authority} onChange={e=>patch({authority:e.target.value})}/></label><label>วงเงินงบประมาณและแหล่งงบ<input maxLength={500} value={tor.budget} onChange={e=>patch({budget:e.target.value})} placeholder="ระบุจำนวนเงิน หน่วย และปีงบประมาณตามหลักฐาน"/></label></div><label>แหล่งอ้างอิงราคา / มาตรฐาน<textarea rows={2} maxLength={2000} value={tor.priceReference} onChange={e=>patch({priceReference:e.target.value})}/></label><p className="field-note">แม่แบบให้เฉพาะหัวข้อ ไม่เติมผลอนุมัติ ราคา สเปก หรือเงื่อนไขสัญญาให้เอง ตรวจตามงานจริงและลบหัวข้อที่ไม่ใช้ได้</p>{tor.sections.map((s,i)=><details className="agenda-card" key={i} open={i===0}><summary>{i+1}. {s.title||'หัวข้อ TOR ใหม่'}{s.body.trim()?' · มีรายละเอียดแล้ว':''}</summary><div className="section-title"><strong>หัวข้อ TOR {i+1}</strong><RowActions index={i} length={tor.sections.length} label="หัวข้อ TOR" onMove={offset=>patch({sections:moved(tor.sections,i,offset)})} onRemove={()=>{if(confirm('ลบหัวข้อ TOR และรายละเอียดนี้?'))patch({sections:tor.sections.filter((_,n)=>n!==i)});}}/></div><label>ชื่อหัวข้อ TOR<input maxLength={300} value={s.title} onChange={e=>edit(i,{title:e.target.value})}/></label><label htmlFor={`tor-body-${i}`}>รายละเอียด TOR {i+1}</label><BodyEditor id={`tor-body-${i}`} rows={6} value={s.body} onChange={body=>edit(i,{body})}/></details>)}<button type="button" className="secondary" disabled={tor.sections.length>=30} onClick={()=>patch({sections:[...tor.sections,{title:'',body:''}]})}><Plus size={16}/>เพิ่มหัวข้อ TOR</button></div>;
}
