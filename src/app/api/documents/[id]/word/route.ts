import {archiveDocumentBytes} from '@/lib/handover-archive/archive-service';
import {saveLocalDocumentOutput} from '@/lib/local-dossiers';
import {MissingOverlayPageError} from "@/lib/export-validation";
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/lib/auth';
import { readDraft } from '@/lib/db';
import { renderWord } from '@/lib/word';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(request:Request,{params}:{params:Promise<{id:string}>}) {
  try {await requireUser();} catch {return NextResponse.json({error:'กรุณาเข้าสู่ระบบ'},{status:401});}
  const {id}=await params;
  if(!z.string().uuid().safeParse(id).success)return NextResponse.json({error:'รหัสไม่ถูกต้อง'},{status:400});
  let draft;try {draft=readDraft(id);} catch {return NextResponse.json({error:'ไม่พบร่างหนังสือ'},{status:404});}
  const rawPart=new URL(request.url).searchParams.get('minutesPart');
  const minutesPart=rawPart==='attendance'||rawPart==='agenda'||rawPart==='minutes'?rawPart:'all';
  const partSuffix=minutesPart==='attendance'?'-ใบเซ็นชื่อ':minutesPart==='agenda'?'-ระเบียบวาระ':minutesPart==='minutes'?'-รายงานการประชุม':'';
  try {
    const data=await renderWord(draft,{minutesPart});
    let storageWarning='';if(minutesPart==='all'){try{saveLocalDocumentOutput(draft,'docx',data);}catch{storageWarning='local-copy-incomplete';}try{archiveDocumentBytes(draft,'docx',data);}catch{storageWarning=storageWarning||'handover-copy-incomplete';}}
    return new NextResponse(new Uint8Array(data),{headers:{"X-Sarabun-Storage-Warning":storageWarning,'Content-Type':'application/vnd.openxmlformats-officedocument.wordprocessingml.document','Content-Disposition':`attachment; filename="draft-${id}.docx"; filename*=UTF-8''${encodeURIComponent(draft.subject+partSuffix+'.docx')}`,'Cache-Control':'private, no-store'}});
  } catch(error) {
    if(error instanceof MissingOverlayPageError)return NextResponse.json({error:error.message},{status:422});
    console.error('Word export failed',error);
    const message=error instanceof Error&&/^(มีเนื้อหา|Word รองรับ|ข้อมูล.*ไม่ตรง|ไม่พบ.*กรุณา)/.test(error.message)?error.message:'สร้าง Word ไม่สำเร็จ กรุณาตรวจตัวอย่างและลองอีกครั้ง';
    return NextResponse.json({error:message},{status:500});
  }
}
