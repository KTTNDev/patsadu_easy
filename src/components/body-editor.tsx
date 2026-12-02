"use client";
import { useMemo,useRef,useState } from "react";
import {ThaiProofreadPanel} from './thai-proofread-panel';
import {writeThaiTerm} from '@/app/thai-dictionary-actions';
import {WordBodyEditor} from "./word-body-editor";
import {AIWritingAssistant} from './ai-writing-assistant';
import {TableBuilderModal} from './table-builder-modal';
import {findCustomTableTokens,serializeCustomTableToken,type CustomTable} from '@/lib/custom-table';
import { Bold,Pencil,Table2 } from "lucide-react";

export function BodyEditor({value,onChange,required=false,id,rows=12,placeholder="พิมพ์เนื้อหาหนังสือ… ใช้ **ข้อความ** เพื่อทำตัวหนา หรือกดสร้างตาราง"}:{value:string;onChange:(value:string)=>void;required?:boolean;id?:string;rows?:number;placeholder?:string}) {
 const [rich,setRich]=useState(false);
 const [termMessage,setTermMessage]=useState(''),[termBusy,setTermBusy]=useState(false);
 const [tableModalOpen,setTableModalOpen]=useState(false);
 const [editingTableIndex,setEditingTableIndex]=useState<number|null>(null);
 const [insertOffset,setInsertOffset]=useState<number|null>(null);
 const ref=useRef<HTMLTextAreaElement>(null);

 const customTables=useMemo(()=>findCustomTableTokens(value),[value]);

 async function keepSelection(){const input=ref.current;if(!input)return;const word=value.slice(input.selectionStart,input.selectionEnd).trim();if(!word){setTermMessage('เลือกคำหรือคำคู่ในเนื้อหาก่อน');return;}setTermBusy(true);try{const r=await writeThaiTerm({word,keepTogether:true,correction:''});if(!r.ok)throw Error(r.error);window.dispatchEvent(new Event('sarabun-dictionary-change'));setTermMessage('เก็บ “'+word+'” เป็นคำที่ไม่แยกบรรทัดแล้ว');}catch(e){setTermMessage(e instanceof Error?e.message:'บันทึกคำไม่สำเร็จ');}finally{setTermBusy(false);}}
 function wrapBold(){
  const input=ref.current;if(!input)return;
  const start=input.selectionStart,end=input.selectionEnd,selected=value.slice(start,end);
  const next=value.slice(0,start)+`**${selected||"ข้อความตัวหนา"}**`+value.slice(end);onChange(next);
  requestAnimationFrame(()=>{input.focus();const a=start+2,b=a+(selected||"ข้อความตัวหนา").length;input.setSelectionRange(a,b)});
 }
 function openNewTableModal(){
  const input=ref.current;
  setInsertOffset(input?input.selectionEnd:value.length);
  setEditingTableIndex(null);
  setTableModalOpen(true);
 }
 function openEditTableModal(matchIndex:number){
  setEditingTableIndex(matchIndex);
  setInsertOffset(null);
  setTableModalOpen(true);
 }
 function handleSaveCustomTable(table:CustomTable){
  const token=serializeCustomTableToken(table);
  if(editingTableIndex!==null&&customTables[editingTableIndex]){
   const target=customTables[editingTableIndex];
   const next=value.slice(0,target.start)+token+value.slice(target.end);
   onChange(next);
  }else{
   const pos=insertOffset??value.length;
   const prefix=value.slice(0,pos),suffix=value.slice(pos);
   const lead=prefix&&!prefix.endsWith("\n")?"\n":"";
   const trail=suffix&&!suffix.startsWith("\n")?"\n":"\n";
   onChange(prefix+lead+token+trail+suffix);
  }
  setTableModalOpen(false);
  setEditingTableIndex(null);
 }

 if(rich)return <div className="body-editor"><button type="button" onClick={()=>setRich(false)}>กลับโหมดข้อความ / ตาราง</button><WordBodyEditor value={value} onChange={onChange} id={id} required={required}/><AIWritingAssistant value={value} onChange={onChange}/></div>;
 return <div className="body-editor"><button type="button" onClick={()=>setRich(true)}>โหมดจัดข้อความแบบ Word</button>
  <div className="body-format-toolbar" role="toolbar" aria-label="จัดรูปแบบข้อความ">
   <button type="button" className="secondary" onClick={wrapBold} title="ทำข้อความที่เลือกเป็นตัวหนา"><Bold size={15}/>ตัวหนา</button>
   <button type="button" className="secondary" onClick={openNewTableModal} title="สร้างตาราง ผสานเซลล์ ย่อ-ขยายขนาดตารางและคอลัมน์ได้"><Table2 size={15}/>สร้างตาราง (Merge / ย่อ-ขยาย)</button>
   <button type="button" className="secondary" disabled={termBusy} onClick={keepSelection}>ไม่แยกคำที่เลือก</button>
  </div>
  {customTables.length>0&&(
   <div style={{display:'flex',flexWrap:'wrap',gap:5,padding:'5px 7px',background:'#F2F4F7',borderLeft:'1px solid #d4dfd9',borderRight:'1px solid #d4dfd9'}}>
    {customTables.map(item=>(
     <button
      key={item.index}
      type="button"
      onClick={()=>openEditTableModal(item.index)}
      style={{display:'inline-flex',alignItems:'center',gap:5,height:25,padding:'0 8px',borderRadius:999,border:'1px solid #05386B',background:'#EFF6FF',color:'#05386B',fontSize:11.5,fontWeight:600,cursor:'pointer'}}
     >
      <Pencil size={11}/>
      <span>แก้ไขตารางที่ {item.index+1} ({item.table.rows.length}×{item.table.rows[0]?.length||1} · {item.table.widthPct}%)</span>
     </button>
    ))}
   </div>
  )}
  {termMessage&&<small role="status">{termMessage}</small>}
  <textarea id={id} ref={ref} required={required} value={value} rows={rows} onChange={e=>onChange(e.target.value)} placeholder={placeholder} />
  <ThaiProofreadPanel value={value} onChange={onChange}/>
  <AIWritingAssistant value={value} onChange={onChange}/>
  <TableBuilderModal
   open={tableModalOpen}
   initialTable={editingTableIndex!==null?customTables[editingTableIndex]?.table??null:null}
   onSave={handleSaveCustomTable}
   onClose={()=>{setTableModalOpen(false);setEditingTableIndex(null);}}
  />
 </div>;
}
