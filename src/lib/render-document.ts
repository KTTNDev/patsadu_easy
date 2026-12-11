import {inlineBody} from './body-typography';
import {defaultThaiPairs} from './thai-dictionary';
import {thaiLayoutScript} from './thai-layout';
import {parseCustomTableToken} from './custom-table';
import {previewOverlayScript} from "./preview-overlays";
import { type Draft, type SavedDraft, type MinutesPartFilter, thaiDate, thaiDateWithWeekday, formatMeetingTime, documentYear, numerals, bodySections } from "./document";
import { template } from "./templates";
import { formatBudgetCell, parseBudgetCell, planActionLabel, planChangeBannerPrefix } from "./plan-defaults";
import {procurementLayoutStyles} from './procurement/core/layout-styles';
import { resolveCaseTokensForDraft } from "./cases/resolver";
import type { CaseFolder, LinkedModuleSummary } from "./cases/types";
export type DocumentCaseRenderContext = {
  folder: CaseFolder;
  draftsById: ReadonlyMap<string, SavedDraft | Draft>;
  highlightBlanks?: boolean;
  linkedSummaries?: ReadonlyMap<string, LinkedModuleSummary>;
};
export type DocumentAssets = { thaiTerms?:string[]; regular: string; bold: string; italic?:string; boldItalic?:string; garuda: string; routingStamp: string; copyMark: string };
export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));
const isTableRule=(line:string)=>/^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?$/.test(line.trim());
const cells=(line:string)=>line.trim().replace(/^\|/,'').replace(/\|$/,'').split(/(?<!\\)\|/).map(x=>x.trim().replace(/\\([\\|])/g,'$1'));
export function documentHtml(rawDraft: Draft, assets: DocumentAssets, appendixImages:Record<string,string>={}, options:{wordParagraphs?:boolean;bodyBlocks?:string[];caseContext?:DocumentCaseRenderContext;minutesPart?:MinutesPartFilter}={}): string {
  const d = options.caseContext
    ? resolveCaseTokensForDraft(rawDraft, options.caseContext.folder, options.caseContext.draftsById, {
        highlightBlanks: options.caseContext.highlightBlanks,
        linkedSummaries: options.caseContext.linkedSummaries,
      })
    : rawDraft;
  const e=(s:string)=>escapeHtml(numerals(s,d.numeralStyle)), t=template(d.type), date=thaiDate(d.date), blocks:string[]=[];
  const procurement=d.type==='other'&&d.layout.startsWith('procurement-');
  const assetRegister=d.type==='other'&&d.layout==='asset-register-landscape';
  const spendingPlan=d.type==='other'&&d.layout==='spending-plan-quarterly';
  const proposerOnly=!!d.procurementSource;
  const automaticSigner=!proposerOnly||['internal','memorandum','external','order','announcement'].includes(d.type);
  const photos=(procurement&&d.layout==='procurement-photos')||(d.type==='minutes'&&d.minutesPack.enabled&&d.minutesPack.includePhotos);const indexedAppendix=d.appendixImages.map((item,index)=>({item,index,free:item.xMm!==undefined&&item.yMm!==undefined}));const gridAppendix=indexedAppendix.filter(entry=>!entry.free);const freeAppendix=indexedAppendix.filter(entry=>entry.free);
  const centeredHeaderTypes=['order','regulation','rule','announcement','statement','news'];
  const explicitSubtitles=centeredHeaderTypes.includes(d.type)?(d.headerSubtitle?d.headerSubtitle.split(/\r?\n/):d.procurementForm?.headingLines??[]).map(line=>line.trim()).filter(Boolean):[];
  const legacyPreludeCount=!explicitSubtitles.length&&d.bodyMode==='free'&&!d.contentBlocks.length&&((d.type==='announcement'&&d.procurementSource?.docId==='8')||(d.type==='order'&&d.procurementSource?.docId==='6.2'))?(()=>{const lines=d.body.split(/\n/);let n=0;if(d.type==='order'){if(lines.length>n+1&&/^สำหรับการ\S/.test(lines[n].trim()))n++;if(lines.length>n+1&&/^ของ\S/.test(lines[n].trim()))n++;}else if(lines.length>1&&/^ของ\S/.test(lines[0].trim()))n=1;return n;})():0;
  const headerSubtitleLines=explicitSubtitles.length?explicitSubtitles:legacyPreludeCount?d.body.split(/\n/).slice(0,legacyPreludeCount).map(line=>line.trim()).filter(Boolean):[];
  const inline=(s:string)=>inlineBody(s,e);
  const p=(content:string,cls="") => blocks.push(`<p class="${cls}">${content || "&nbsp;"}</p>`);
  const field=(label:string,value:string,cls="") => p(`<span class="label">${e(label)}</span> ${cls==="memo-field"?`<span class="memo-value">${e(value)||'&nbsp;'}</span>`:e(value)}`,cls);
  const inlineItemMatch=(line:string)=>{const m=line.trim().match(/^([๐-๙0-9]+\.)\s+(.+)\s+(จำนวน)\s+([๐-๙0-9,]+(?:\.[๐-๙0-9]+)?)\s+(\S+(?:\s+\S+){0,2})$/);return m&&m[5].length<=24?m:null;};const budgetLedgerLabel=/^(?:ตั้งไว้|โอนเพิ่ม|โอนลด|รวมเป็นเงิน|เบิกจ่ายแล้ว|คงเหลือ|ยอดคงเหลือ|งบประมาณ)/;const splitBudgetAmt=(raw:string)=>{const t=raw.trim();if(!t||t==='-')return [t||'-',''];const m=t.match(/^([๐-๙0-9,]+(?:\.[๐-๙0-9]+)?)\s*(บาท)?$/);return m?[m[1],'บาท']:[t,''];};const budgetLedgerHtml=(rows:string[][])=>`<table class="document-table budget-ledger-summary"><colgroup><col style="width:19%"><col style="width:21%"><col style="width:11%"><col style="width:19%"><col style="width:22%"><col style="width:8%"></colgroup><tbody>${rows.map(r=>{const [a1,u1]=splitBudgetAmt(r[1]||''),[a2,u2]=splitBudgetAmt(r[3]||'');return `<tr><td>${inline(r[0]||'')}</td><td class="money">${inline(a1)}</td><td>${inline(u1)}</td><td>${inline(r[2]||'')}</td><td class="money">${inline(a2)}</td><td>${inline(u2)}</td></tr>`;}).join('')}</tbody></table>`;const budgetPipeRow=(line:string)=>{if(!line.includes('|'))return null;const c=cells(line);return c.length===4&&budgetLedgerLabel.test(c[0].trim())?c:null;};
  const formattedLines=(text:string,cls="body-text")=>{
    const lines=text.split(/\n/);
    for(let i=0;i<lines.length;i++){
      const customTable=parseCustomTableToken(lines[i]);
      if(customTable){
        const marginStyle=customTable.align==='center'?'margin-left:auto;margin-right:auto;':customTable.align==='right'?'margin-left:auto;margin-right:0;':'margin-left:0;margin-right:auto;';
        const colgroup=`<colgroup>${customTable.colWidths.map(w=>`<col style="width:${w}%">`).join('')}</colgroup>`;
        const renderCustomRow=(row:typeof customTable.rows[number],isHead:boolean)=>{
          const tag=isHead?'th':'td';
          return `<tr>${row.map(cell=>{
            if(cell.hidden)return '';
            const attrs=[
              cell.colSpan&&cell.colSpan>1?` colspan="${cell.colSpan}"`:'',
              cell.rowSpan&&cell.rowSpan>1?` rowspan="${cell.rowSpan}"`:'',
              cell.align?` style="text-align:${cell.align}"`:'',
            ].join('');
            const textHtml=inline(cell.text);
            return `<${tag}${attrs}>${cell.bold&&!isHead?`<strong>${textHtml}</strong>`:textHtml}</${tag}>`;
          }).join('')}</tr>`;
        };
        const hasHead=customTable.headerRow&&customTable.rows.length>0;
        const headCount=hasHead?Math.min(customTable.rows.length,Math.max(1,...customTable.rows[0].map(c=>c.rowSpan||1))):0;
        const theadHtml=headCount?`<thead>${customTable.rows.slice(0,headCount).map(r=>renderCustomRow(r,true)).join('')}</thead>`:'';
        const bodyRows=customTable.rows.slice(headCount);
        const tbodyHtml=`<tbody>${bodyRows.map(row=>renderCustomRow(row,false)).join('')}</tbody>`;
        blocks.push(`<table class="document-table custom-table${spendingPlan?' spending-plan-table':''}${customTable.compact?' custom-table-compact':''}${!customTable.bordered?' custom-table-borderless':''}" style="width:${customTable.widthPct}%;font-size:${customTable.fontPt}pt;${marginStyle}">${colgroup}${theadHtml}${tbodyHtml}</table>`);
        continue;
      }
      if(i+1<lines.length&&lines[i].includes('|')&&isTableRule(lines[i+1])){
        const head=cells(lines[i]);i+=2;const rows:string[][]=[];
        while(i<lines.length&&lines[i].includes('|'))rows.push(cells(lines[i++]));i--;
        if(spendingPlan){
        const titleLines=(d.headerSubtitle?d.headerSubtitle.split(/\r?\n/):[d.organization,d.subject]).map(line=>line.trim()).filter(Boolean);
        if(titleLines.length){
          blocks.push(`<div class="spending-plan-heading">${titleLines.map(line=>`<p class="spending-plan-title">${e(line)}</p>`).join('')}</div>`);
        }
        body();
        if(d.otherShowSignatures){
          const left={name:d.signer,position:d.position};
          const right=d.proposers[0]||{name:'',position:''};
          const renderSpSign=(person:{name:string;position:string},defaultRole:string)=>{
            const posLines=person.position.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
            const roleLine=posLines.length>1&&/^(ผู้รายงาน|หัวหน้าหน่วยงาน|ผู้จัดทำ|ผู้ตรวจสอบ|ผู้อนุมัติ)/.test(posLines[0])?posLines.shift()!:defaultRole;
            const posText=posLines.join(' ');
            const dots=roleLine.length>10?'.............................................':'..................................................';
            return `ลงชื่อ${dots}${e(roleLine)}<br>(${e(person.name.trim()||'............................................')})${posText?`<br>ตำแหน่ง&nbsp;&nbsp;&nbsp;${e(posText)}`:''}`;
          };
          blocks.push(`<div class="spending-plan-signatures"><table class="document-table spending-plan-sign-table"><colgroup><col style="width:50%"><col style="width:50%"></colgroup><tbody><tr><td>${renderSpSign(left,'ผู้รายงาน')}</td><td>${renderSpSign(right,'หัวหน้าหน่วยงาน')}</td></tr></tbody></table></div>`);
        }
        break;
      }
      if(assetRegister){
          const is12=head.length===12;
          const is8=head.length===8;
          const arColWidths=is12?[3.5,11,18.5,4,8.5,8.5,6.5,8.5,6,10.5,6,8.5]:is8?[5,14,26,6,12,11,14,12]:head.map(()=>Number((100/Math.max(1,head.length)).toFixed(2)));
          const arColgroup=`<colgroup>${arColWidths.map(w=>`<col style="width:${w}%">`).join('')}</colgroup>`;
          const isMoneyVal=(value:string)=>/^[*_]*[๐-๙0-9,]+(?:\.[๐-๙0-9]{2})[*_]*$/.test(value.trim());
          const arCellCls=(colIdx:number,val:string)=>{
            if(colIdx===2)return ' class="ar-left"';
            if(colIdx===5)return isMoneyVal(val)?' class="ar-money"':' class="ar-center"';
            if(colIdx===1)return ' class="ar-center ar-code"';
            if(colIdx===4)return ' class="ar-center ar-nowrap"';
            return ' class="ar-center"';
          };
          const isArSummary=(row:string[])=>row.some(cell=>/^[*_]*\s*รวม(?:ทั้งสิ้น|รายการ|ครุภัณฑ์)/.test((cell||'').trim()));
          const arBody=rows.map(row=>{
            const sum=isArSummary(row);
            return `<tr${sum?' class="ar-summary-row" data-procurement-footer="true"':''}>${head.map((_,n)=>`<td${arCellCls(n,row[n]||'')}>${inline(row[n]||'')}</td>`).join('')}</tr>`;
          }).join('');
          const arHead=head.map(cell=>`<th>${cell.split(/<br\s*\/?>/i).map(part=>inline(part.trim())).join('<br>')}</th>`).join('');
          blocks.push(`<table class="document-table asset-register-table${is12?' asset-register-12':is8?' asset-register-8':''}">${arColgroup}<thead><tr>${arHead}</tr></thead><tbody>${arBody}</tbody></table>`);
          continue;
        }
        const po=procurement&&d.layout==='procurement-po'&&head.length===6;
        const lastCol=head.length-1;
        const isMoney=(value:string)=>/^[*_]*[๐-๙0-9,]+(?:\.[๐-๙0-9]{2})[*_]*$/.test(value.trim());
        const isSummaryRow=(row:string[])=>head.length>=3&&!!row[0]&&!!row[lastCol]&&row.slice(1,lastCol).every(value=>!value)&&/^[*_]*\s*(?:รวม|ภาษี|ยอดรวม|ทั้งสิ้น|ส่วนลด|ค่าขนส่ง|สุทธิ)/.test(row[0].trim());
        let summaryStart=rows.length;
        while(summaryStart>1&&isSummaryRow(rows[summaryStart-1]))summaryStart--;
        const rowMarkup=(row:string[],index:number)=>{
          // Generated totals keep their label/amount and amount-in-words in merged cells.
          const populated=row.map((value,index)=>({value,index})).filter(cell=>cell.value);
          if(po&&populated[0]?.index===0&&populated.length<=2&&populated.every(cell=>cell.index===0||cell.index===5))return `<tr class="procurement-total"><td class="table-total-label" colspan="${populated.length===1?6:5}">${inline(row[0])}</td>${populated.length===2?`<td class="money">${inline(row[5])}</td>`:''}</tr>`;
          if(index>=summaryStart)return `<tr class="table-total" data-procurement-footer="true"><td class="table-total-label" colspan="${lastCol}">${inline(row[0])}</td><td class="money">${inline(row[lastCol])}</td></tr>`;
          return `<tr>${head.map((_,n)=>`<td${isMoney(row[n]||'')?' class="money"':''}>${inline(row[n]||'')}</td>`).join('')}</tr>`;
        };
        const wordsIndex=po?rows.findIndex(row=>/^\(.+\)$/.test(row[0])&&row.slice(1).every(value=>!value)):-1;
        const totals=wordsIndex>=0?rows.slice(wordsIndex+1):[];
        const mergedTotals=totals.length>0&&totals.every(row=>row[0]&&row[5]&&row.slice(1,5).every(value=>!value));
        const tableBody=mergedTotals?rows.slice(0,wordsIndex).map((row,idx)=>rowMarkup(row,idx)).join('')+totals.map((row,index)=>`<tr class="procurement-total" data-procurement-footer="true">${index===0?`<td class="procurement-words" colspan="3" rowspan="${totals.length}">${inline(rows[wordsIndex][0])}</td>`:''}<td class="table-total-label" colspan="2">${inline(row[0])}</td><td class="money">${inline(row[5])}</td></tr>`).join(''):rows.map((row,idx)=>rowMarkup(row,idx)).join('');
        if(!procurement&&head.length===4&&rows.length>0&&rows.every(r=>budgetLedgerLabel.test((r[0]||'').trim()))&&((head[0]==='รายการ'&&head[1].includes('จำนวนเงิน'))||head.every(h=>!h.trim()))){blocks.push(budgetLedgerHtml(rows));continue;}
        blocks.push(`<table class="document-table${po?' procurement-items':''}${procurement&&d.layout==='procurement-tor'?' procurement-tor-items':''}">${po?'<colgroup><col style="width:9%"><col style="width:37%"><col style="width:10%"><col style="width:10%"><col style="width:17%"><col style="width:17%"></colgroup>':''}<thead><tr>${head.map(cell=>`<th>${inline(cell)}</th>`).join('')}</tr></thead><tbody>${tableBody}</tbody></table>`);
      }else if(lines[i].startsWith("## "))p(inline(lines[i].slice(3)),procurement&&d.layout==='procurement-tor'&&/^[๐-๙0-9]+\.[๐-๙0-9]+/.test(lines[i].slice(3).trim())?"title body-subheading tor-sub-heading":"title body-subheading");else if(!procurement&&budgetPipeRow(lines[i])){const ledgerRows:string[][]=[];while(i<lines.length){const r=budgetPipeRow(lines[i]);if(!r)break;ledgerRows.push(r);i++;}i--;blocks.push(budgetLedgerHtml(ledgerRows));}else if(!procurement&&inlineItemMatch(lines[i])){const itemRows:string[]=[];while(i<lines.length){const m=inlineItemMatch(lines[i]);if(!m)break;itemRows.push(`<tr><td>${inline(m[1])}</td><td>${inline(m[2])}</td><td>${inline(m[3])}</td><td>${inline(m[4])}</td><td>${inline(m[5])}</td></tr>`);i++;}i--;blocks.push(`<table class="document-table inline-item-list"><colgroup><col style="width:5%"><col style="width:62%"><col style="width:9%"><col style="width:9%"><col style="width:15%"></colgroup><tbody>${itemRows.join('')}</tbody></table>`);}else{const trimmedLine=lines[i].trim();const subCheck=procurement&&d.layout==='procurement-inspection'&&/^[☑☐]\s*(?:ไม่)?ครบถ้วนตามสัญญา/.test(trimmedLine);const torSubItem=procurement&&d.layout==='procurement-tor'&&/^[๐-๙0-9]+\.[๐-๙0-9]+\.[๐-๙0-9]+(?:\s|$)/.test(trimmedLine);const torLevel1=procurement&&d.layout==='procurement-tor'&&!torSubItem&&/^[๐-๙0-9]+\.[๐-๙0-9]+(?:\s|$)/.test(trimmedLine);const lineCls=procurement&&d.layout==='procurement-inspection'&&['ผลการตรวจรับ','ค่าปรับ'].includes(lines[i])?'procurement-check-label':subCheck?`${cls} procurement-subcheck`:torSubItem?`${cls} tor-sub-item`:torLevel1?`${cls} tor-level1-item`:cls;p(procurement&&/^[☑☐]/.test(lines[i])?`<span class="procurement-checkbox">${inline(lines[i])}</span>`:inline(lines[i]),lineCls);}
    }
  };
  const body=() => options.bodyBlocks ? blocks.push(...options.bodyBlocks) : d.contentBlocks.length&&!(d.type==='minutes'&&d.minutesMode==='agenda')?d.contentBlocks.forEach(b=>{
    if(b.kind==='line')p(`<span class="budget-label">${inline(b.label)}</span><span>${inline(b.text)}</span>`,"budget-line");
    else if(b.kind==='budget-money')p(`<span>${inline(b.label)}</span><span>เป็นเงิน</span><span>${inline(b.text)}</span><span>บาท</span>`,"budget-money");
    else p(inline(b.text),b.kind==='heading'?"title budget-heading":b.kind==='budget-detail'?"budget-detail":b.kind==='budget-spec'?"budget-spec":"body-text");
  }):(()=>{const sections=bodySections(d);return legacyPreludeCount&&sections.length?[{...sections[0],text:sections[0].text.split(/\n/).slice(legacyPreludeCount).join('\n')},...sections.slice(1)]:sections;})().filter(s=>s.text.trim()||(d.type==='minutes'&&d.minutesMode==='agenda'&&s.title)).forEach(s=>{if(s.speaker){const speaker=s.speaker;s.text.split(/\n+/).forEach((text,index)=>p((index===0?'<span class="minutes-speaker-person">'+e(speaker.name)+(speaker.role?'<br>'+e(speaker.role):'')+'</span>':'')+inline(text),'body-text minutes-speech'));return;}if(d.type==='minutes'&&d.minutesPack.enabled&&s.title==='ที่ประชุม'&&s.text.trim()){s.text.split(/\n+/).forEach((text,index)=>p((index===0?'<span class="minutes-speaker-person">ที่ประชุม</span>':'')+inline(text),'body-text minutes-speech'));return;}if(s.title&&(d.sectionHeadings||d.type==='minutes'&&d.minutesMode==='agenda'))p(inline(s.title),d.bodyMode==='structured'&&!(d.type==='minutes'&&d.minutesMode==='agenda')?"title structured-section-title":d.type==='minutes'?"title minutes-section-title":"title");if(s.text.trim())formattedLines(s.text);});
  const signatureMarkup=()=>{if(!automaticSigner)return '';const posLines=d.position.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);const roleIdx=posLines.findIndex(line=>line==='เจ้าหน้าที่กำหนดคุณลักษณะเฉพาะฯ');if(d.procurementSource?.docId==='3'||roleIdx>=0){const role=roleIdx>=0?posLines.splice(roleIdx,1)[0]:'เจ้าหน้าที่กำหนดคุณลักษณะเฉพาะฯ';return `<div class="signature spec-signature"><div class="sign-space"></div><p class="signature-role-line">(ลงชื่อ) ............................. ${e(role)}</p><p>(${e(d.signer)})</p>${posLines.length?`<p>${e(posLines.join('\n'))}</p>`:''}</div>`;}return `<div class="signature"><div class="sign-space"></div><p>(${e(d.signer)})</p><p>${e(d.position)}</p></div>`;};
  const signature=() => blocks.push(signatureMarkup());
  const procurementSignatures=()=>{if(d.layout==='procurement-tor'){const posLines=d.position.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);const roleIdx=posLines.findIndex(line=>line==='เจ้าหน้าที่กำหนดคุณลักษณะเฉพาะฯ');const role=roleIdx>=0?posLines.splice(roleIdx,1)[0]:'เจ้าหน้าที่กำหนดคุณลักษณะเฉพาะฯ';return `<div class="procurement-signatures tor-signatures"><div class="signature spec-signature"><div class="sign-space"></div><p class="signature-role-line">(ลงชื่อ) ............................. ${e(role)}</p><p>(${e(d.signer)})</p>${posLines.length?`<p>${e(posLines.join('\n'))}</p>`:''}</div></div>`;}if(d.layout==='procurement-po'){const raw=[{name:d.signer,position:d.position},...d.proposers].filter(person=>person.name.trim()||person.position.trim());if(!raw.length)return '';return `<div class="procurement-signatures po-signatures">${raw.map((person,index)=>{const roleLines=person.position.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);const last=roleLines.at(-1)||'';const role=/^(ผู้สั่งซื้อ|ผู้สั่งจ้าง|ผู้ซื้อ|ผู้ว่าจ้าง|ผู้รับใบสั่งซื้อ|ผู้รับใบสั่งจ้าง)$/.test(last)?roleLines.pop()!:(index===0?'ผู้สั่งซื้อ':'ผู้รับใบสั่งซื้อ');const sigDate=d.procurementForm?.signatureDates[index]||'';return `<div class="signature"><div class="sign-space"></div><p class="signature-role-line">(ลงชื่อ) ............................. ${e(role)}</p><p>(${e(person.name)})</p>${roleLines.length?`<p>${e(roleLines.join('\n'))}</p>`:''}${sigDate?`<p>${e(sigDate)}</p>`:''}</div>`;}).join('')}</div>`;}if(d.layout==='procurement-inspection'||d.layout==='procurement-photos'){const raw=[{name:d.signer,position:d.position},...d.proposers].filter(person=>person.name.trim()||person.position.trim());const people=raw.length?raw:[{name:'',position:'ผู้ตรวจรับพัสดุ'}];const dots=d.layout==='procurement-photos'&&people.length>1?'........................':'........................................';return `<div class="procurement-signatures inspection-signatures${d.layout==='procurement-photos'?' photo-signatures':''}${people.length>1?' inspection-committee':''}">${people.map(person=>{const roleLines=person.position.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);const last=roleLines.at(-1)||'';const role=/^(ผู้ตรวจรับพัสดุ|ประธานกรรมการ|กรรมการ|กรรมการตรวจรับพัสดุ)$/.test(last)?roleLines.pop()!:'ผู้ตรวจรับพัสดุ';return `<div class="signature"><div class="sign-space"></div><p class="signature-role-line">(ลงชื่อ) ${dots} ${e(role)}</p><p>(${e(person.name)})</p>${roleLines.length?`<p>${e(roleLines.join('\n'))}</p>`:''}</div>`;}).join('')}</div>`;}return proposerOnly?'':`<div class="procurement-signatures">${[{name:d.signer,position:d.position},...d.proposers].map((person,index)=>`<div class="signature"><div class="sign-space"></div><p>ลงชื่อ ................................................</p><p>(${e(person.name)})</p><p>${e(person.position)}</p>${d.procurementForm?.signatureDates[index]?`<p>${e(d.procurementForm.signatureDates[index])}</p>`:''}</div>`).join('')}</div>`;};
  const contact=() => { if(d.department) p(e(d.department),"contact"); if(d.phone) field("โทร.",d.phone); if(d.email) p(`<span class="label">ไปรษณีย์อิเล็กทรอนิกส์</span> ${escapeHtml(d.email)}`); };
  // The bundled 2320×1811 scan includes white margins and speckles. The CSS
  // viewport (498,324,1194,1340) measures the emblem, not the scan's outer box.
  const emblem = `<span class="garuda" role="img" aria-label="ตราครุฑ"><img class="garuda-source" src="${assets.garuda}" alt="" /></span>`;
  const attachmentLabel=(file:Draft['attachmentFiles'][number])=>`${file.showNameInDocument===false?'เอกสารแนบ':file.description} จำนวน ${file.quantity} ${file.unit}`;
  const enclosures=[
    ...d.appendixPages.map((page,index)=>`${page.title.trim()||`เอกสารแนบท้ายฉบับที่ ${index+1}`} จำนวน 1 ฉบับ`),
    ...(d.appendixImages.length?[`${d.appendixTitle.trim()||"ภาพประกอบเอกสารแนบท้าย"} จำนวน ${Math.ceil(d.appendixImages.length/2)} แผ่น`]:[]),
    ...d.attachmentFiles.map(attachmentLabel),
    ...d.additionalEnclosures.split(/\r?\n/).map(item=>item.trim()).filter(Boolean),
  ];
  const enclosureField=()=>enclosures.forEach((item,index)=>p(`<span class="label">${index===0?e("สิ่งที่ส่งมาด้วย"):""}</span><span class="enclosure-value">${enclosures.length>1?`${e(String(index+1))}. `:""}${e(item)}</span>`,index===0?"enclosure-row enclosure-first":"enclosure-row"));
  switch(d.type) {
    case "external":
      blocks.push(`<div class="letter-head">${emblem}<div class="letter-number">ที่ ${e(d.number)}</div><div class="letter-agency">${e(d.organization)}<br>${e(d.address)}</div></div>`);
      p(e(date),"date"); field("เรื่อง",d.subject); field(d.salutation,d.recipient);
      if(d.reference) field("อ้างถึง",d.reference); enclosureField();
      body(); blocks.push(`<div class="signoff-group"><p class="closing">${e(d.closing)||"&nbsp;"}</p>${signatureMarkup()}</div>`); contact(); if(d.copies) field("สำเนาส่ง",d.copies); break;
    case "internal": case "memorandum":
      blocks.push(`<div class="memo-head">${d.type==="internal"||d.memoEmblem?emblem:""}<strong><span class="memo-title-text">บันทึก<span class="memo-kho">ข้อความ</span></span></strong></div>`);
      field("ส่วนราชการ",[d.department.trim()&&d.organization.trim()&&d.department.includes(d.organization.trim())?d.department.trim():[d.department.trim(),d.organization.trim()].filter(Boolean).join(" "),d.phone?"โทร. "+d.phone:""].filter(Boolean).join("  "),"memo-field");
      blocks.push(`<div class="memo-row"><p class="memo-field"><b>ที่</b><span class="memo-value">${e(d.number)||'&nbsp;'}</span></p><p class="memo-field"><b>วันที่</b><span class="memo-value">${e(date)||'&nbsp;'}</span></p></div>`);
      field("เรื่อง",d.subject,"memo-field"); field(d.salutation,d.recipient,"salutation"); body(); if(d.attachmentFiles.length)p(e(d.attachmentPhrase+" ได้แก่ "+d.attachmentFiles.map((a,i)=>`${i+1}. ${attachmentLabel(a)}`).join("; ")),"body-text"); if(!options.bodyBlocks)signature(); break;
    case "stamped":
      blocks.push(`<div class="letter-head">${emblem}<div class="letter-number">ที่ ${e(d.number)}</div></div>`);
      field("ถึง",d.recipient); body(); p(e(d.organization),"closing"); p(e(date),"closing");
      p("[พื้นที่ประทับตราส่วนราชการ และลงชื่อย่อกำกับตรา]","stamp-placeholder"); contact(); break;
    case "order": case "regulation": case "rule": case "announcement": case "statement": case "news":
      if(t.mark) blocks.push(`<div class="center-emblem">${emblem}</div>`);
      p(`${e(t.name)}${e(d.organization)}`,"center title");
      if(d.type==="order") p(`ที่ ${e(d.number)}`,"center");
      p(`${d.type==="regulation"||d.type==="rule"?'ว่าด้วย':'เรื่อง'} ${e(d.subject)}`,headerSubtitleLines.length?"center title header-subject-has-sub":"center title");
      headerSubtitleLines.forEach((line,index)=>p(e(line),index===headerSubtitleLines.length-1?"center title header-subtitle header-subtitle-last":"center title header-subtitle"));
      if((d.type==="regulation"||d.type==="rule")&&d.number)p(`(ฉบับที่ ${e(d.number)})`,"center");
      if((d.type==="regulation" || d.type==="rule")&&d.date) p(`พ.ศ. ${e(String(documentYear(d.date,"calendar")))}`,"center");
      if(d.type==="statement" && d.number) p(`ฉบับที่ ${e(d.number)}`,"center");
      p("____________________","center divider"); body();
      if(d.effectiveDate) p(e(d.effectiveDate),"body-text");
      if(d.type==="news" || d.type==="statement") { p(e(d.organization),"closing"); p(e(date),"closing"); }
      else { p(`${d.type==="order"?"สั่ง": "ประกาศ"} ณ วันที่ ${e(date)}`,"issued"); if(d.type==="order"&&d.orderReceivedBy)p(`รับคำสั่ง${e(d.orderReceivedBy)}`,"received-order");signature(); } break;
    case "certificate":
      blocks.push(`<div class="letter-head">${emblem}<div class="letter-number">ที่ ${e(d.number)}</div><div class="letter-agency">${e(d.organization)}<br>${e(d.address)}</div></div>`);
      body(); p(`ให้ไว้ ณ วันที่ ${e(date)}`,"issued"); signature();
      if(d.certificatePhotoArea) blocks.push(`<div class="certificate-photo-area"><div class="certificate-photo">รูปถ่าย<br>(ถ้ามี)<br>${e("ขนาด 4 × 6 ซม.")}</div><p>ลงชื่อ ................................................</p><p>(${e(d.certificateRecipient)})</p><p>ผู้ได้รับการรับรอง</p><p class="certificate-seal">(ประทับตราชื่อส่วนราชการ)</p></div>`);
      break;
    case "minutes": {
      if(d.minutesPack.enabled){
        const pack=d.minutesPack;
        const part:MinutesPartFilter=options.minutesPart??'all';
        const showAttendance=pack.includeAttendance&&(part==='all'||part==='attendance');
        const showAgenda=pack.includeAgenda&&(part==='all'||part==='agenda');
        const showMinutes=pack.includeMinutes&&(part==='all'||part==='minutes');
        const showPhotos=pack.includePhotos&&gridAppendix.length>0&&(part==='all'||part==='minutes');
        const committeeName=pack.committeeName.trim()||d.minutesTitle.trim()||d.subject.trim();
        const projectName=pack.projectName.trim()||(pack.committeeName.trim()?d.subject.trim():'');
        const procurementMethod=pack.procurementMethod.trim();
        const fiscalYear=pack.fiscalYear.trim()||(d.date?String(documentYear(d.date,'fiscal')):'');
        const weekdayDate=thaiDateWithWeekday(d.date)||date;
        const startTimeText=formatMeetingTime(d.startTime);
        const endTimeText=formatMeetingTime(d.endTime);
        const dateLine=[weekdayDate,startTimeText?`เวลา ${startTimeText}`:'',d.meetingNo.trim()?`ครั้งที่ ${d.meetingNo.trim()}`:''].filter(Boolean).join(' ');
        const locationLine=d.location.trim()?`ณ ${d.location.trim()}`:'';
        const splitName=(full:string)=>{
          const trimmed=full.trim().replace(/\s+/g,' ');
          const lastSpace=trimmed.lastIndexOf(' ');
          return lastSpace>0?[trimmed.slice(0,lastSpace),trimmed.slice(lastSpace+1)]:[trimmed,''];
        };
        const renderPackHeader=(titleLine:string,includeFiscalYear:boolean)=>{
          p(e(titleLine),'center title minutes-pack-head minutes-doc-start');
          if(committeeName)p(e(committeeName),'center title minutes-pack-head');
          if(projectName)p(e(projectName),'center title minutes-pack-head');
          if(procurementMethod)p(e(procurementMethod),'center title minutes-pack-head');
          if(includeFiscalYear&&fiscalYear)p(e(`ประจำปีงบประมาณ พ.ศ. ${fiscalYear}`),'center title minutes-pack-head');
          if(dateLine)p(e(dateLine),'center minutes-pack-meta');
          if(locationLine)p(e(locationLine),'center minutes-pack-meta minutes-pack-meta-last');
        };
        if(showAttendance){
          renderPackHeader(pack.attendanceTitle.trim()||'ใบเซ็นชื่อการประชุม',true);
          const signInMembers=d.meetingMembers.filter(m=>m.status!=='absent'&&(m.name.trim()||m.role.trim()||m.position.trim()));
          const rows=signInMembers.length?signInMembers:[{name:'',position:'',role:'ประธานกรรมการ',status:'present' as const,note:''},{name:'',position:'',role:'กรรมการ',status:'present' as const,note:''},{name:'',position:'',role:'กรรมการและเลขานุการ',status:'present' as const,note:''}];
          blocks.push(`<table class="document-table minutes-signin-table"><colgroup><col style="width:10%"><col style="width:22%"><col style="width:18%"><col style="width:26%"><col style="width:24%"></colgroup><thead><tr><th>ลำดับ</th><th colspan="2">ชื่อ - นามสกุล</th><th>ตำแหน่ง</th><th>ลายมือชื่อ</th></tr></thead><tbody>${rows.map((m,i)=>{const [first,last]=splitName(m.name);return `<tr><td class="minutes-signin-no">${e(String(i+1))}</td><td class="minutes-signin-first">${e(first)||'&nbsp;'}</td><td class="minutes-signin-last">${e(last)||'&nbsp;'}</td><td>${e(m.role||m.position)||'&nbsp;'}</td><td>&nbsp;</td></tr>`;}).join('')}</tbody></table>`);
        }
        if(showAgenda){
          renderPackHeader('ระเบียบวาระการประชุม',true);
          const agendas=d.meetingAgenda.length?d.meetingAgenda:[{title:'เรื่องที่ประธานแจ้งให้ที่ประชุมทราบ',agendaSummary:'',discussion:'',resolution:'',resolutionLabel:'ที่ประชุม' as const},{title:'เรื่องรับรองรายงานการประชุม',agendaSummary:'',discussion:'',resolution:'',resolutionLabel:'ที่ประชุม' as const},{title:'เรื่องเพื่อพิจารณา',agendaSummary:'',discussion:'',resolution:'',resolutionLabel:'ที่ประชุม' as const},{title:'เรื่องอื่นๆ (ถ้ามี)',agendaSummary:'',discussion:'',resolution:'',resolutionLabel:'ที่ประชุม' as const}];
          agendas.forEach((a,i)=>{
            blocks.push(`<p class="minutes-agenda-row"><span class="minutes-agenda-label">${e(`ระเบียบวาระที่ ${i+1}`)}</span><span class="minutes-agenda-title">${e(a.title)}</span></p>`);
            const summary=(a.agendaSummary||'').trim();
            if(summary){
              summary.split(/\r?\n/).filter(l=>l.trim()).forEach(line=>p(inline(line),'minutes-agenda-summary'));
            }else if(pack.agendaEmptyStyle==='none'){
              p(e('-ไม่มี-'),'minutes-agenda-summary');
            }else{
              const dots='.'.repeat(145);
              blocks.push(`<p class="minutes-agenda-dots">${dots}</p><p class="minutes-agenda-dots">${dots}</p><p class="minutes-agenda-dots">${dots}</p>`);
            }
          });
        }
        if(showMinutes){
          renderPackHeader('รายงานการประชุม',false);
          const present=d.meetingMembers.filter(m=>m.status==='present'&&(m.name.trim()||m.role.trim()||m.position.trim()));
          if(present.length){
            p(e('ผู้มาประชุม'),'title minutes-roster-label');
            blocks.push(`<table class="document-table minutes-attendee-list"><colgroup><col style="width:10%"><col style="width:48%"><col style="width:42%"></colgroup><tbody>${present.map((m,i)=>`<tr><td class="minutes-att-no">${e(String(i+1))}.</td><td>${e(m.name)}</td><td>${e(m.role||m.position)}</td></tr>`).join('')}</tbody></table>`);
          }else if(d.attendees.trim()){
            field('ผู้มาประชุม',d.attendees);
          }
          const absent=d.meetingMembers.filter(m=>m.status==='absent'&&m.name.trim()).map(m=>[m.name,m.role||m.position,m.note?'เหตุผล: '+m.note:''].filter(Boolean).join('  '));
          const absentText=[...absent,d.absentees.trim()].filter(Boolean).join('\n');
          if(absentText)field('ผู้ไม่มาประชุม',absentText);
          const participants=d.meetingMembers.filter(m=>m.status==='participant'&&m.name.trim()).map(m=>[m.name,m.role||m.position].filter(Boolean).join('  '));
          const participantsText=[...participants,d.participants.trim()].filter(Boolean).join('\n');
          if(participantsText)field('ผู้เข้าร่วมประชุม',participantsText);
          if(startTimeText)field('เริ่มประชุมเวลา',startTimeText);
          body();
          if(enclosures.length&&!showPhotos){p('เอกสารประกอบการประชุม','title');enclosures.forEach((item,index)=>p(e(`${index+1}. ${item}`)));}
          if(endTimeText)field('เลิกประชุมเวลา',endTimeText);
          const packSigners:{name:string;lineRole:string;subLabel:string}[]=[];
          if(d.recorder.trim()||d.recorderRole.trim()){
            packSigners.push({name:d.recorder,lineRole:d.recorderPosition.trim()||'กรรมการและเลขานุการ',subLabel:d.recorderRole.trim()||'ผู้จดรายงานการประชุม'});
          }
          if(pack.reviewerName.trim()){
            packSigners.push({name:pack.reviewerName,lineRole:pack.reviewerRole.trim()||'ประธานกรรมการ',subLabel:pack.reviewerLabel.trim()||'ผู้ตรวจรายงานการประชุม'});
          }
          for(const extra of d.meetingSigners){
            if(extra.name.trim()||extra.role.trim()){
              packSigners.push({name:extra.name,lineRole:extra.role.trim(),subLabel:extra.position.trim()});
            }
          }
          for(const person of packSigners){
            blocks.push(`<div class="signature minutes-signature minutes-pack-signature"><div class="sign-space"></div><p class="signature-role-line">ลงชื่อ .......................................... ${e(person.lineRole)}</p><p>(${e(person.name)})</p>${person.subLabel?`<p>${e(person.subLabel)}</p>`:''}</div>`);
          }
        }
        if(showPhotos){
          const perPage=gridAppendix.length<=2?2:4;
          const sheetCount=Math.max(1,Math.ceil(gridAppendix.length/perPage));
          const reporterName=pack.photoReporterName.trim()||d.recorder.trim();
          const reporterRole=pack.photoReporterRole.trim()||d.recorderPosition.trim()||'กรรมการและเลขานุการ';
          const photoHeadHtml=`<div class="minutes-photo-heading"><p class="center title minutes-pack-head">${e(pack.photoTitle.trim()||'สำเนาภาพถ่ายแนบท้ายรายงานการประชุม')}</p>${committeeName?`<p class="center title minutes-pack-head">${e(committeeName)}</p>`:''}${projectName?`<p class="center title minutes-pack-head">${e(projectName)}</p>`:''}${procurementMethod?`<p class="center title minutes-pack-head">${e(procurementMethod)}</p>`:''}</div>`;
          for(let sheet=0;sheet<sheetCount;sheet++){
            const batch=gridAppendix.slice(sheet*perPage,(sheet+1)*perPage);
            const isLast=sheet===sheetCount-1;
            const gridHtml=batch.map(({item,index})=>`<figure class="appendix-draggable minutes-photo-item" data-appendix-id="${item.id}" data-appendix-width="${item.widthMm}"><div class="minutes-photo-frame">${appendixImages[item.id]?`<span class="appendix-img-wrap" style="width:${item.widthMm}mm"><img src="${escapeHtml(appendixImages[item.id])}" alt="${e(`ภาพที่ ${index+1}`)}"></span>`:'<p class="appendix-image-missing">กำลังโหลดภาพแนบท้าย</p>'}</div>${item.caption?`<figcaption>${e(item.caption)}</figcaption>`:''}</figure>`).join('');
            const sigHtml=isLast?`<div class="signature minutes-photo-signature"><div class="sign-space"></div><p class="signature-role-line">ลงชื่อ...................................................................ผู้รายงาน</p><p>(${e(reporterName)})</p>${reporterRole?`<p>${e(reporterRole)}</p>`:''}</div>`:'';
            blocks.push(`<section class="appendix-sheet minutes-photo-sheet${perPage===4?' photo-columns':''}">${photoHeadHtml}<div class="minutes-photo-grid">${gridHtml}</div>${sigHtml}</section>`);
          }
        }
        break;
      }
      if(d.minutesTitle.trim()){p(e(d.minutesTitle),"center title");p(e(d.subject),"center title");}
      else p(`รายงานการประชุม${e(d.subject)}`,"center title");
      p(`ครั้งที่ ${e(d.meetingNo)}`,"center");p(`เมื่อ ${e(date)}`,"center");p(`ณ ${e(d.location)}`,"center");p("____________________","center divider");
      if(d.minutesAttendanceMode==='table'){
        const attendanceTable=(status:'present'|'participant',label:string)=>{
          const members=d.meetingMembers.filter(m=>m.status===status);if(!members.length)return;
          p(e(label),'title minutes-roster-heading');
          blocks.push(`<table class="document-table minutes-attendance"><thead><tr><th style="width:10%">ลำดับ</th><th style="width:25%">ชื่อ - สกุล</th><th style="width:30%">ตำแหน่ง / หน้าที่</th><th style="width:20%">ลายมือชื่อ</th><th style="width:15%">หมายเหตุ</th></tr></thead><tbody>${members.map((m,i)=>`<tr><td>${e(String(i+1))}</td><td>${e(m.name)}</td><td>${e(m.position)}${m.role?'<br>'+e(m.role):''}</td><td>&nbsp;</td><td>${e(m.note)}</td></tr>`).join('')}</tbody></table>`);
        };
        attendanceTable('present','ผู้มาประชุม');if(d.attendees.trim())field('ผู้มาประชุมเพิ่มเติม',d.attendees);
        const absent=d.meetingMembers.filter(m=>m.status==='absent').map(m=>[m.name,m.position,m.role,m.note?'เหตุผล: '+m.note:''].filter(Boolean).join('  '));
        field('ผู้ไม่มาประชุม',[...absent,d.absentees].filter(Boolean).join('\n')||'ไม่มี');
        attendanceTable('participant','ผู้เข้าร่วมประชุม');if(d.participants.trim()||!d.meetingMembers.some(m=>m.status==='participant'))field('ผู้เข้าร่วมประชุม',d.participants||'ไม่มี');
      }else{field('ผู้มาประชุม',d.attendees);field('ผู้ไม่มาประชุม',d.absentees||'ไม่มี');field('ผู้เข้าร่วมประชุม',d.participants||'ไม่มี');}
      field('เริ่มประชุมเวลา',d.startTime);body();
      if(enclosures.length){p('เอกสารประกอบการประชุม','title');enclosures.forEach((item,index)=>p(e(`${index+1}. ${item}`)));}
      field('เลิกประชุมเวลา',d.endTime);
      if(d.minutesAttendanceMode==='table'||d.recorderPosition||d.meetingSigners.length){
        const people=[{name:d.recorder,position:d.recorderPosition,role:d.recorderRole},...d.meetingSigners];
        for(const person of people)blocks.push(`<div class="signature minutes-signature"><div class="sign-space"></div><p>ลงชื่อ ................................................</p><p>(${e(person.name)})</p>${person.position?`<p>${e(person.position)}</p>`:''}<p>${e(person.role)}</p></div>`);
      }else p(`${e(d.recorder)}\n${e(d.recorderRole)}`,"closing");
      break;
    }
    case "blank": {
      if(d.headerSubtitle.trim())p(e(d.headerSubtitle),"center title");
      body();
      if(d.otherShowSignatures)signature();
      break;
    }
    case "tor": {
      const tdoc=d.torDoc;
      if(tdoc.headingPrefix.trim())p(e(tdoc.headingPrefix.trim()),"center title tor-doc-head");
      if(d.subject.trim())p(e(d.subject.trim()),"center title tor-doc-head");
      p("*******************","center tor-doc-divider");
      for(const sec of bodySections(d)){
        const isSub=/^4\.[12]\s/.test(sec.title);
        p(inline(sec.title),isSub?"title tor-doc-subheading":"title tor-doc-heading");
        if(sec.text.trim())formattedLines(sec.text,"body-text tor-doc-body");
      }
      break;
    }
    case "plan": {
      const pd=d.planDoc;
      const isP03=pd.formKind==='p03';
      const isCompare=pd.actionMode==='change'||pd.actionMode==='edit';
      const actionLabel=planActionLabel(pd.actionMode);
      const badgeLabel=isP03?'แบบ ผ.03':'แบบ ผ.02';
      const orgName=d.organization.trim()||'เทศบาลตำบลฉลอง';
      const periodText=pd.planPeriod.trim()||'2566 - 2570';
      const roundText=pd.roundNo.trim();
      const yrs=pd.years;
      const dot=(val:string,fallback='................................................................')=>val.trim()?e(val.trim()):fallback;

      // Top-right form badge + centered official title block
      blocks.push(`<div class="plan-top-bar"><span class="plan-badge">${e(badgeLabel)}</span></div>`);
      if(isP03){
        p(e('บัญชีครุภัณฑ์'),'center title plan-title-line');
        p(e('สำหรับที่ไม่ได้ดำเนินการจัดทำเป็นโครงการพัฒนาท้องถิ่น'),'center title plan-title-line');
      }else{
        p(e('รายละเอียดโครงการพัฒนา'),'center title plan-title-line');
      }
      p(e(`แผนพัฒนาท้องถิ่น (พ.ศ. ${periodText}) ${actionLabel}${roundText?` ครั้งที่ ${roundText}`:''}`),'center title plan-title-line');
      p(e(orgName),isP03?'center title plan-title-line':'center title plan-title-line plan-title-last');

      // Strategic / Category header block
      if(isP03){
        p(e('ประเภทครุภัณฑ์'),'center title plan-title-line plan-title-last');
        p(`${e('1. ประเภทครุภัณฑ์')} ${dot(pd.assetCategory,'....................................')}`,'title plan-meta-line plan-meta-indent1');
        p(`${e('1.1 กลยุทธ์')} ${dot(pd.assetStrategy,'การพัฒนาและปรับปรุงเครื่องมือ เครื่องใช้ สิ่งอำนวยความสะดวกและอาคารสถานที่')}`,'title plan-meta-line plan-meta-indent2');
        p(`${e('(1) แผนงาน')} ${dot(pd.assetWorkPlan,'.....................................................')}`,'title plan-meta-line plan-meta-indent3 plan-meta-last');
      }else{
        p(`${e('ก. ยุทธศาสตร์ชาติ 20 ปี ยุทธศาสตร์ที่')} ${dot(pd.nationalStrategy)}`,'title plan-meta-line');
        p(`${e('ข. แผนพัฒนาเศรษฐกิจและสังคมแห่งชาติ ฉบับที่ 13 หมุดหมายที่')} ${dot(pd.nesdpMilestone)}`,'title plan-meta-line');
        p(`${e('ค. Sustainable Development Goals : SDGs เป้าหมายที่')} ${dot(pd.sdgGoal)}`,'title plan-meta-line');
        p(`${e('ง. ยุทธศาสตร์จังหวัดภูเก็ต ยุทธศาสตร์ที่')} ${dot(pd.provinceStrategy)}`,'title plan-meta-line');
        p(`${e('จ. ยุทธศาสตร์การพัฒนาของ อปท.ในเขตจังหวัดภูเก็ต ยุทธศาสตร์ที่')} ${dot(pd.localProvinceStrategy)}`,'title plan-meta-line');
        if(pd.actionMode==='edit'){
          p(`${e('(ของเดิม) ยุทธศาสตร์')}${e(orgName)} ${e('ที่')} ${dot(pd.municipalityStrategy)}`,'title plan-meta-line plan-meta-indent1');
          p(`${e('(ขอแก้ไขเป็น) ยุทธศาสตร์')}${e(orgName)} ${e('ที่')} ${dot(pd.municipalityStrategyNew)}`,'title plan-meta-line plan-meta-indent1');
        }else{
          p(`${e('ยุทธศาสตร์')}${e(orgName)} ${e('ที่')} ${dot(pd.municipalityStrategy)}`,'title plan-meta-line plan-meta-indent1');
        }
        p(`${e('1.1 กลยุทธ์')} ${dot(pd.strategySub)}`,'title plan-meta-line plan-meta-indent2');
        p(`${e('(1) แผนงาน')} ${dot(pd.workPlan)}`,'title plan-meta-line plan-meta-indent3 plan-meta-last');
      }

      // Table colgroup & 2-row thead
      const colgroup=isP03
        ?'<colgroup><col style="width:4%"><col style="width:15%"><col style="width:24%"><col style="width:6%"><col style="width:6%"><col style="width:6%"><col style="width:6%"><col style="width:7%"><col style="width:17%"><col style="width:9%"></colgroup>'
        :'<colgroup><col style="width:4%"><col style="width:13%"><col style="width:12%"><col style="width:14%"><col style="width:6%"><col style="width:6%"><col style="width:6%"><col style="width:6%"><col style="width:7%"><col style="width:9%"><col style="width:10%"><col style="width:7%"></colgroup>';
      const yearHeaders=yrs.map(yr=>`<th>${e(yr)}<br>${e('(บาท)')}</th>`).join('');
      const thead=isP03
        ?`<thead><tr><th rowspan="2">${e('ที่')}</th><th rowspan="2">${e('ครุภัณฑ์')}</th><th rowspan="2">${e('เป้าหมาย')}<br>${e('(ผลผลิตของครุภัณฑ์)')}</th><th colspan="5">${e('งบประมาณ')}</th><th rowspan="2">${e('ผลที่คาดว่าจะได้รับ')}</th><th rowspan="2">${e('หน่วยงานรับผิดชอบหลัก')}</th></tr><tr>${yearHeaders}</tr></thead>`
        :`<thead><tr><th rowspan="2">${e('ลำดับที่')}</th><th rowspan="2">${e('โครงการ')}</th><th rowspan="2">${e('วัตถุประสงค์')}</th><th rowspan="2">${e('เป้าหมาย')}<br>${e('(ผลผลิตของโครงการ)')}</th><th colspan="5">${e('งบประมาณ')}</th><th rowspan="2">${e('ตัวชี้วัด')}<br>${e('(KPI)')}</th><th rowspan="2">${e('ผลที่คาดว่าจะได้รับ')}</th><th rowspan="2">${e('หน่วยงานรับผิดชอบหลัก')}</th></tr><tr>${yearHeaders}</tr></thead>`;

      const fmtCell=(v:string)=>v.trim()?inline(v.trim()):'&nbsp;';
      const fmtMoney=(v:string)=>{
        const trimmed=v.trim();
        if(!trimmed||trimmed==='-')return '-';
        const n=parseBudgetCell(trimmed);
        return n>0?e(formatBudgetCell(n)):e(trimmed);
      };
      const renderDataCells=(row:typeof pd.items[number]['current'])=>{
        const budgets=[row.y1,row.y2,row.y3,row.y4,row.y5].map(v=>`<td class="plan-money">${fmtMoney(v)}</td>`).join('');
        if(isP03){
          return `<td>${fmtCell(row.name)}</td><td>${fmtCell(row.target)}</td>${budgets}<td>${fmtCell(row.outcome)}</td><td class="plan-agency">${fmtCell(row.agency)}</td>`;
        }
        return `<td>${fmtCell(row.name)}</td><td>${fmtCell(row.objective)}</td><td>${fmtCell(row.target)}</td>${budgets}<td>${fmtCell(row.kpi)}</td><td>${fmtCell(row.outcome)}</td><td class="plan-agency">${fmtCell(row.agency)}</td>`;
      };

      const bodyRows:string[]=[];
      const items=pd.items;
      if(!isCompare){
        const yearCounts=[0,0,0,0,0];
        const yearTotals=[0,0,0,0,0];
        items.forEach((it,idx)=>{
          const vals=[it.current.y1,it.current.y2,it.current.y3,it.current.y4,it.current.y5];
          vals.forEach((v,yi)=>{
            const n=parseBudgetCell(v);
            if(n>0){yearCounts[yi]++;yearTotals[yi]+=n;}
          });
          bodyRows.push(`<tr><td class="plan-no">${e(String(idx+1))}</td>${renderDataCells(it.current)}</tr>`);
        });
        const leadSpan=isP03?3:4;
        const tailSpan=isP03?2:3;
        const countLabel=isP03?'รวมรายการ':'รวมโครงการ';
        bodyRows.push(`<tr class="plan-summary-row" data-procurement-footer="true"><td colspan="${leadSpan}" class="plan-summary-label">${e(countLabel)}</td>${yearCounts.map(c=>`<td class="plan-money">${c?e(String(c)):'-'}</td>`).join('')}<td colspan="${tailSpan}">&nbsp;</td></tr>`);
        bodyRows.push(`<tr class="plan-summary-row" data-procurement-footer="true"><td colspan="${leadSpan}" class="plan-summary-label">${e('รวมงบประมาณ')}</td>${yearTotals.map(t=>`<td class="plan-money">${t?e(formatBudgetCell(t)):'-'}</td>`).join('')}<td colspan="${tailSpan}">&nbsp;</td></tr>`);
      }else{
        const spanCols=isP03?9:11;
        const changePrefix=planChangeBannerPrefix(pd.actionMode);
        items.forEach((it,idx)=>{
          const oldPage=it.oldRefPage.trim()?e(it.oldRefPage.trim()):'........';
          const oldOrd=it.oldRefOrder.trim()?e(it.oldRefOrder.trim()):'.........';
          const oldEd=it.oldRefEdition.trim()?e(it.oldRefEdition.trim()):'........................';
          const newPage=it.newRefPage.trim()?e(it.newRefPage.trim()):'........';
          const newOrd=it.newRefOrder.trim()?e(it.newRefOrder.trim()):'.........';
          const newEd=it.newRefEdition.trim()?e(it.newRefEdition.trim()):(roundText?e(roundText):'....../25...');
          bodyRows.push(`<tr data-row-group="4"><td rowspan="4" class="plan-no">${e(String(idx+1))}</td><td colspan="${spanCols}" class="plan-banner"><span class="plan-banner-tag">${e('ของเดิม')}</span> ${e('หน้าที่')} ${oldPage} ${e('ลำดับที่')} ${oldOrd} ${e(`แผนพัฒนาท้องถิ่น (พ.ศ. ${periodText})`)} ${oldEd}</td></tr>`);
          bodyRows.push(`<tr>${renderDataCells(it.oldData)}</tr>`);
          bodyRows.push(`<tr><td colspan="${spanCols}" class="plan-banner"><span class="plan-banner-tag">${e(changePrefix)}</span> ${e('หน้าที่')} ${newPage} ${e('ลำดับที่')} ${newOrd} ${e(`แผนพัฒนาท้องถิ่น (พ.ศ. ${periodText}) ครั้งที่`)} ${newEd}</td></tr>`);
          bodyRows.push(`<tr>${renderDataCells(it.current)}</tr>`);
        });
      }

      blocks.push(`<table class="document-table plan-table">${colgroup}${thead}<tbody>${bodyRows.join('')}</tbody></table>`);
      if(pd.note.trim()||isCompare){
        const noteText=pd.note.trim()||(pd.actionMode==='edit'
          ?'........................................................................................................................'
          :'........................................................................................................................');
        p(`<strong>${e('หมายเหตุ :')}</strong> ${inline(noteText)}`,'plan-note');
      }
      break;
    }
    case "other": {
      if(spendingPlan){
        const titleLines=(d.headerSubtitle?d.headerSubtitle.split(/\r?\n/):[d.organization,d.subject]).map(line=>line.trim()).filter(Boolean);
        if(titleLines.length){
          blocks.push(`<div class="spending-plan-heading">${titleLines.map(line=>`<p class="spending-plan-title">${e(line)}</p>`).join('')}</div>`);
        }
        body();
        if(d.otherShowSignatures){
          const left={name:d.signer,position:d.position};
          const right=d.proposers[0]||{name:'',position:''};
          const renderSpSign=(person:{name:string;position:string},defaultRole:string)=>{
            const posLines=person.position.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
            const roleLine=posLines.length>1&&/^(ผู้รายงาน|หัวหน้าหน่วยงาน|ผู้จัดทำ|ผู้ตรวจสอบ|ผู้อนุมัติ)/.test(posLines[0])?posLines.shift()!:defaultRole;
            const posText=posLines.join(' ');
            const dots=roleLine.length>10?'.............................................':'..................................................';
            return `ลงชื่อ${dots}${e(roleLine)}<br>(${e(person.name.trim()||'............................................')})${posText?`<br>ตำแหน่ง&nbsp;&nbsp;&nbsp;${e(posText)}`:''}`;
          };
          blocks.push(`<div class="spending-plan-signatures"><table class="document-table spending-plan-sign-table"><colgroup><col style="width:50%"><col style="width:50%"></colgroup><tbody><tr><td>${renderSpSign(left,'ผู้รายงาน')}</td><td>${renderSpSign(right,'หัวหน้าหน่วยงาน')}</td></tr></tbody></table></div>`);
        }
        break;
      }
      if(assetRegister){
        const titleLines=[d.subject.trim(),...(d.headerSubtitle?d.headerSubtitle.split(/\r?\n/).map(line=>line.trim()).filter(Boolean):[])].filter(Boolean);
        if(titleLines.length){
          blocks.push(`<div class="asset-register-heading" data-repeat-header="true">${titleLines.map((line,idx)=>`<p class="${idx===0?'asset-register-title':'asset-register-subtitle'}">${e(line)}</p>`).join('')}</div>`);
        }
        body();
        if(d.otherShowSignatures){
          const renderSignCell=(person:{name:string;position:string},defaultRole:string)=>{
            const posLines=person.position.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
            const roleLine=posLines.length>1&&/^(ประธานกรรมการ|กรรมการ|กรรมการและเลขานุการ|เจ้าหน้าที่พัสดุ)/.test(posLines[0])?posLines.shift()!:defaultRole;
            const posHtml=posLines.map(line=>e(line)).join('<br>');
            const dots=roleLine==='ประธานกรรมการ'?'...............................................................':'..............................................................';
            return `ลงชื่อ${dots}${e(roleLine)}<br>(${e(person.name.trim()||'............................................')})${posHtml?`<br>${posHtml}`:''}`;
          };
          const signRows:string[]=[];
          if(d.signer.trim()||d.position.trim()){
            signRows.push(`<tr><td colspan="2" class="ar-sign-cell ar-sign-chair">${renderSignCell({name:d.signer,position:d.position},'ประธานกรรมการ')}</td></tr>`);
          }
          const members=d.proposers.filter(person=>person.name.trim()||person.position.trim());
          for(let m=0;m<members.length;m+=2){
            const left=members[m],right=members[m+1];
            if(left&&right){
              signRows.push(`<tr><td class="ar-sign-cell">${renderSignCell(left,'กรรมการ')}</td><td class="ar-sign-cell">${renderSignCell(right,'กรรมการ')}</td></tr>`);
            }else if(left){
              signRows.push(`<tr><td colspan="2" class="ar-sign-cell">${renderSignCell(left,'กรรมการ')}</td></tr>`);
            }
          }
          if(signRows.length){
            blocks.push(`<div class="asset-register-signatures"><table class="document-table asset-register-sign-table"><colgroup><col style="width:50%"><col style="width:50%"></colgroup><tbody>${signRows.join('')}</tbody></table></div>`);
          }
        }
        break;
      }
      if(!procurement){if(d.subject.trim())p(e(d.subject),"center title");if(d.organization.trim())p(e(d.organization),"center");if(date.trim())p(e(date),"center");body();if(d.otherShowSignatures)signature();break;}
      const heading=()=>`<header class="procurement-heading">${d.layout==='procurement-po'?`<div class="center-emblem">${emblem}</div>`:''}<h1>${e(d.subject)}</h1>${(d.procurementForm?.headingLines??[]).filter(line=>!photos).map(line=>`<p>${e(line)}</p>`).join('')}</header>`;
      if(photos){
        const start=blocks.length;body();const certification=blocks.splice(start).join('');
        const perPage=d.appendixImages.length<=2?2:4;const sheetCount=Math.max(1,Math.ceil(gridAppendix.length/perPage),...freeAppendix.map(entry=>entry.item.page??1));const caption=(d.appendixTitle||d.procurementForm?.headingLines.join('\n')||'').split('\n').filter(line=>line!==d.subject).join('\n');
        for(let sheet=0;sheet<sheetCount;sheet++){
          const batch=gridAppendix.slice(sheet*perPage,(sheet+1)*perPage);
          const bodyGrid=batch.length?batch.map(({item,index})=>`<figure class="appendix-draggable" data-appendix-id="${item.id}" data-appendix-width="${item.widthMm}"><div class="procurement-photo-frame">${appendixImages[item.id]?`<span class="appendix-img-wrap" style="width:${item.widthMm}mm"><img src="${escapeHtml(appendixImages[item.id])}" alt="${e(`ภาพที่ ${index+1}`)}"></span>`:'<p class="procurement-photo-placeholder">ยังไม่ได้โหลดภาพประกอบ</p>'}</div><figcaption>${e(`ภาพที่ ${index+1}`)}${item.caption?` ${e(item.caption)}`:''}</figcaption></figure>`).join(''):d.appendixImages.length?'':'<p class="procurement-photo-placeholder">ยังไม่มีรูปภาพประกอบ — เพิ่มภาพในส่วนเอกสารแนบท้าย</p>';
          blocks.push(`<section class="appendix-sheet procurement-photo-sheet${perPage===4?' photo-columns':''}">${heading()}${caption?`<p class="procurement-photo-caption">${e(caption)}</p>`:''}<div class="procurement-photo-grid">${bodyGrid}</div><div class="procurement-photo-certification">${certification}${procurementSignatures()}</div></section>`);
        }
      }else{
        blocks.push(heading());
        if(d.procurementForm?.metadataColumns.length)blocks.push(`<div class="procurement-metadata">${d.procurementForm.metadataColumns.map(column=>`<div>${column.map(line=>`<p>${e(line)}</p>`).join('')}</div>`).join('')}</div>`);
        body();blocks.push(procurementSignatures());
      }
      break;
    }
  }
  const allowReviewArea=["internal","memorandum"].includes(d.type)||((d.type==='other'||d.type==='blank')&&d.otherShowSignatures&&!procurement&&!assetRegister&&!spendingPlan);
  if(!proposerOnly&&allowReviewArea) {
    for(const person of d.proposers) blocks.push(`<div class="signature"><div class="sign-space"></div><p>(${e(person.name)})</p><p>${e(person.position)}</p></div>`);
  }
  if((!proposerOnly||d.procurementSource?.docId==='12')&&allowReviewArea) {
    const opinionCls=d.procurementSource?.docId==='12'?'opinion procurement-opinion':'opinion';
    for(const opinion of d.opinions) blocks.push(`<div class="${opinionCls}"><p class="title">${e(opinion.title)}</p>${opinion.comment.trim()?`<p>${e(opinion.comment)}</p>`:Array.from({length:opinion.lines},()=>'<div class="opinion-line"></div>').join('')}<div class="opinion-sign"><p>ลงชื่อ ................................................</p><p>(${e(opinion.name)||'................................................'})</p><p>${e(opinion.position)}</p>${opinion.showDate!==false?'<p>วันที่ ................................................</p>':''}</div></div>`);
  }
  if(d.productionMark && d.type !== "external") blocks.push(`<div class="production"><p>........................ ${e(d.drafter)} / ร่าง</p><p>........................ ${e(d.typist)} / พิมพ์</p><p>........................ ${e(d.checker)} / ตรวจ</p></div>`);
  for(const [index,page] of d.appendixPages.entries()){
    blocks.push(`<h1 class="appendix-page-start">${e(page.title)||`เอกสารแนบท้าย ${e(String(index+1))}`}</h1>`);
    formattedLines(page.body,'appendix-text');
  }
  for(let start=0;!photos&&start<gridAppendix.length;start+=2){
    const pair=gridAppendix.slice(start,start+2).map(({item,index})=>({item,index,orientation:item.width/item.height>=1?"landscape":"portrait"}));
    const layout=d.appendixLayout==="stack"?"landscape-pair":d.appendixLayout==="columns"?"portrait-pair":pair.length===1?"single-image":pair.every(image=>image.orientation==="landscape")?"landscape-pair":pair.every(image=>image.orientation==="portrait")?"portrait-pair":"mixed-pair";
    if(layout==="mixed-pair")pair.sort((a,b)=>a.orientation===b.orientation?0:a.orientation==="landscape"?-1:1);
    blocks.push(`<section class="appendix-sheet ${layout}"><h1 class="appendix-heading">${e(d.appendixTitle)||"เอกสารแนบท้าย"}</h1><div class="appendix-figures">${pair.map(({item,index,orientation})=>`<figure class="appendix-figure ${orientation} appendix-draggable" data-appendix-id="${item.id}" data-appendix-width="${item.widthMm}">${appendixImages[item.id]?`<span class="appendix-img-wrap" style="width:${item.widthMm}mm"><img class="appendix-image" src="${escapeHtml(appendixImages[item.id])}" alt="ภาพแนบท้ายที่ ${index+1}"></span>`:`<div class="appendix-image-missing">กำลังโหลดภาพแนบท้าย</div>`}<figcaption>ภาพที่ ${e(String(index+1))}${item.caption?` ${e(item.caption)}`:""}</figcaption></figure>`).join("")}</div></section>`);
  }
  const overlayData=JSON.stringify(d.floatingItems.map(item=>item.kind==="image"?{...item,source:appendixImages[item.image.id]||""}:item)).replaceAll("<","\\u003c");const freeAppendixData=JSON.stringify(freeAppendix.map(({item,index})=>({id:item.id,page:item.page??1,xMm:item.xMm!,yMm:item.yMm!,widthMm:item.widthMm,alt:`ภาพที่ ${numerals(String(index+1),d.numeralStyle)}`,caption:`ภาพที่ ${numerals(String(index+1),d.numeralStyle)}${item.caption?` ${numerals(item.caption,d.numeralStyle)}`:''}`,source:appendixImages[item.id]||""}))).replaceAll("<","\\u003c");
  const compact=d.type==="internal"||d.type==="memorandum";
  const isLandscape=d.type==="plan"||assetRegister;
  const torSigners=d.type==="tor"?d.torDoc.signers.filter(s=>s.name.trim()||s.role.trim()||s.position.trim()):[];
  const torFooterRows=torSigners.length?Math.ceil(torSigners.length/3):0;
  const torFooterReserveMm=torFooterRows?torFooterRows*27+8:0;
  const torFooterHtml=torSigners.length?`<div class="tor-page-footer tor-cols-${Math.min(3,torSigners.length)}">${torSigners.map(s=>`<div class="tor-page-signer"><p class="tor-sign-line">ลงชื่อ ................................ ${e(s.role.trim())}</p><p>(${e(s.name.trim()||'................................')})</p>${s.position.trim()?`<p>${e(s.position.trim())}</p>`:''}</div>`).join('')}</div>`:'';
  return `<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(d.subject)}</title>
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
  <style>
  @font-face{font-family:DocumentThai;src:url('${assets.regular}') format('truetype');font-weight:400;font-display:block}
  @font-face{font-family:DocumentThai;src:url('${assets.bold}') format('truetype');font-weight:700;font-display:block}
  ${assets.italic?`@font-face{font-family:DocumentThai;src:url('${assets.italic}') format('truetype');font-style:italic;font-weight:400;font-display:block}`:''}
  ${assets.boldItalic?`@font-face{font-family:DocumentThai;src:url('${assets.boldItalic}') format('truetype');font-style:italic;font-weight:700;font-display:block}`:''}
  *{box-sizing:border-box}html,body{margin:0;padding:0}body{background:#e8edec;color:#111;font-family:DocumentThai,serif;font-size:16pt;line-height:normal}
  .page{--center-inset:${isLandscape?'4mm':'10mm'};position:relative;width:${isLandscape?'297mm':'210mm'};height:${isLandscape?'210mm':'297mm'};background:white;margin:0 auto 7mm;padding:${isLandscape?'14mm 14mm 14mm 18mm':'25mm 20mm 20mm 30mm'};break-after:page;overflow:hidden}
  .page:first-child,.counterpart-first-page{padding-top:${isLandscape?14:d.firstPageTop==='25'?25:15}mm}.page:last-child{margin-bottom:0;break-after:auto}
  .content{height:${isLandscape?'182mm':'240mm'};display:flow-root}.page:first-child .content,.counterpart-first-page .content{height:${isLandscape?182:d.firstPageTop==='25'?240:250}mm}
  p{margin:0 0 6pt;white-space:pre-wrap;overflow-wrap:anywhere;orphans:2;widows:2}.body-text{text-indent:25mm;margin-top:0;margin-bottom:0}
  .body-text,.appendix-text{text-align:justify;text-justify:inter-character;text-align-last:start;white-space:normal;word-break:normal;line-break:auto;overflow-wrap:break-word;hyphens:none}
  .body-subheading{text-indent:0;margin-top:6pt;margin-bottom:0;break-after:avoid}.memo-document .body-subheading{text-indent:25mm}.body-text.paragraph-continues,.appendix-text.paragraph-continues{text-align-last:justify}
  .garuda{position:relative;display:inline-block;overflow:hidden;flex-shrink:0;height:30mm;width:calc(30mm * 1194 / 1340)}.garuda-source{position:absolute;max-width:none;width:calc(100% * 2320 / 1194);height:calc(100% * 1811 / 1340);left:calc(-100% * 498 / 1194);top:calc(-100% * 324 / 1340)}.letter-head{position:relative;min-height:38mm;padding-top:23mm;margin-bottom:6pt;display:flex;justify-content:space-between;gap:8mm}
  .letter-head .garuda{position:absolute;top:0;left:calc(50% - 5mm);transform:translateX(-50%)}.letter-number{max-width:50%}.letter-agency{width:65mm;padding-left:10mm;white-space:pre-wrap;overflow-wrap:anywhere}
  .date{margin-left:75mm}.memo-head{padding-right:var(--center-inset);position:relative;height:${d.urgency!=="ปกติ"?27:18}mm;display:flex;align-items:flex-end;justify-content:center;margin-bottom:3pt}
  .memo-head strong{flex:1;min-width:0;text-align:center;font-size:29pt;line-height:35pt}.memo-head .garuda{position:absolute;height:15mm;width:calc(15mm * 1194 / 1340);left:0;top:0}
  .memo-field{display:flex;align-items:baseline;gap:2mm}.memo-value{flex:1;min-width:0;position:relative;white-space:pre-wrap;overflow-wrap:anywhere}.document-dot-guide{position:absolute;left:0;right:0;bottom:-6pt;overflow:hidden;white-space:nowrap;text-align:left;text-indent:0;font:400 16pt/normal DocumentThai,serif;color:#111;letter-spacing:0;pointer-events:none;user-select:none}.memo-dot-guide{bottom:auto}.memo-field .label,.memo-field b{font-size:20pt;font-weight:700;white-space:nowrap}.memo-row{display:flex;gap:1.5mm}.memo-row p:first-child{width:49%}.memo-row p:last-child{flex:1}.memo-row p:last-child .memo-value{padding-left:4mm}
  .enclosure-row{display:grid;grid-template-columns:31mm minmax(0,1fr);gap:2mm;break-inside:avoid;text-indent:0;white-space:pre-wrap}.enclosure-row .label{white-space:nowrap}.enclosure-value{min-width:0;overflow-wrap:anywhere}.closing,.signature{white-space:pre-wrap}.closing{margin-top:12pt}.signature{break-inside:avoid;margin-left:70mm;text-align:center}.sign-space{height:4lh}.signature p{margin:0;white-space:pre-wrap}.signature .signature-role-line{white-space:nowrap}.spec-signature p:not(.signature-role-line){margin-right:40mm}.contact{margin-top:3lh}
  .budget-line{display:flex;gap:4mm;text-indent:0}.budget-label{flex:0 0 53mm;font-weight:bold}.budget-line>span:last-child{flex:1;min-width:0}.center{text-align:center;margin-right:var(--center-inset)}.title{font-weight:700}.header-subject-has-sub,.header-subtitle{margin-bottom:0}.header-subtitle-last{margin-bottom:6pt}.structured-section-title{margin-left:25mm;margin-top:6pt;margin-bottom:0;text-decoration:underline;text-underline-offset:2pt;break-after:avoid}.center-emblem{text-align:center;margin-right:var(--center-inset);margin-bottom:8pt}.issued{margin-left:70mm;text-align:center;text-indent:0;margin-top:12pt}.divider{margin-bottom:12pt}
  .urgency{font-weight:bold;font-size:32pt;color:#f00;position:absolute;left:${compact?52:30}mm;top:${d.copyMark!=="none"?29:16}mm;line-height:1}.copy-mark{position:absolute;left:50%;top:1mm;transform:translateX(-50%);width:38mm;height:auto;z-index:21;pointer-events:none}.copy-mark-text{left:0;right:0;width:auto;transform:none;text-align:center;white-space:nowrap;font-size:32pt;font-weight:bold;color:#174890}.routing-stamp{position:absolute;right:5mm;bottom:5mm;width:82mm;height:auto;z-index:21;pointer-events:none}.counterpart-start{display:none}.opinion{margin-top:8mm;break-inside:avoid}.opinion-line{position:relative;height:8mm}.opinion-sign{margin-top:8mm;text-align:center;margin-left:70mm}.opinion-sign p{margin-bottom:0}.production{margin:12mm 0 0 auto;width:85mm;break-inside:avoid}.production p{margin-bottom:2mm}.stamp-placeholder{margin:8mm 0 0 70mm;text-align:center;color:#777;font-size:14pt}
  .continuation-cue{position:absolute;right:20mm;bottom:20mm;max-width:90mm;text-align:right;white-space:nowrap;font-size:16pt;line-height:normal}.page-number{position:absolute;top:${isLandscape?'5mm':'14mm'};left:0;right:0;text-align:center}.security{position:absolute;top:1mm;left:0;right:0;text-align:center;color:#f00;font-weight:700;font-size:32pt;line-height:1}.security.bottom{top:auto;bottom:2mm}
  .minutes-attendance td{min-height:12mm;padding:7pt 4pt}.minutes-attendance td:first-child{text-align:center}.minutes-attendance th:first-child{white-space:nowrap}.minutes-roster-heading{text-decoration:underline}.minutes-section-title{margin-top:6pt;margin-bottom:0}.minutes-signature{width:100mm;margin-left:auto;margin-top:6pt}.minutes-signature .sign-space{height:12mm}
  .minutes-pack-head{margin-bottom:0;line-height:1.25}.minutes-pack-meta{margin-bottom:0;line-height:1.25}.minutes-pack-meta-last{margin-bottom:10pt}
  .minutes-signin-table{font-size:16pt;margin-top:6pt}.minutes-signin-table th{background:transparent;padding:5pt 4pt}.minutes-signin-table td{padding:8pt 5pt;vertical-align:middle}.minutes-signin-no{text-align:center}.minutes-signin-first{border-right:0!important;padding-right:2pt}.minutes-signin-last{border-left:0!important;padding-left:2pt}
  .minutes-agenda-row{display:flex;gap:4mm;margin:10pt 0 4pt;font-weight:700;break-after:avoid}.minutes-agenda-label{flex:0 0 34mm;white-space:nowrap}.minutes-agenda-title{flex:1;min-width:0}
  .minutes-agenda-summary{margin:0 0 4pt;padding-left:20mm;text-indent:0}.minutes-agenda-dots{margin:0 0 4pt;padding-left:14mm;text-indent:0;letter-spacing:0;white-space:nowrap;overflow:hidden}
  .minutes-roster-label{margin:4pt 0 2pt}.minutes-attendee-list{width:calc(100% - 12mm);margin:0 0 6pt 12mm;font-size:16pt}.minutes-attendee-list td{border:0;padding:1pt 4pt;vertical-align:top}.minutes-att-no{text-align:right;padding-right:4pt}
  .minutes-pack-signature{width:110mm;margin-left:auto;margin-top:8pt}.minutes-pack-signature .sign-space{height:10mm}
  .minutes-photo-sheet{gap:4mm}.minutes-photo-heading p{margin-bottom:0;line-height:1.2}.minutes-photo-grid{flex:1;min-height:0;display:grid;grid-template-columns:1fr;align-content:center;gap:5mm}.minutes-photo-sheet.photo-columns .minutes-photo-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:4mm 5mm}.minutes-photo-item{margin:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1.5mm;text-align:center;min-height:0}.minutes-photo-frame{width:100%;display:flex;align-items:center;justify-content:center}.minutes-photo-frame img{max-height:92mm;width:100%;object-fit:contain}.minutes-photo-sheet.photo-columns .minutes-photo-frame img{max-height:74mm}.minutes-photo-signature{flex:none;width:115mm;margin:2mm 0 0 auto;text-align:center}.minutes-photo-signature .sign-space{height:8mm}.minutes-photo-signature p{margin:0;line-height:1.15}
  .budget-document{line-height:normal}.budget-document p{margin-bottom:0}.budget-document .body-text{text-indent:25mm}
  .budget-document .memo-field{margin-bottom:6pt}.budget-document .memo-row .memo-field{margin-bottom:6pt}.budget-document .memo-head{margin-bottom:6pt}
  .budget-document .budget-heading{margin-top:6pt;text-indent:25.4mm}.budget-document .budget-line{margin-left:25.4mm;gap:0;line-height:18.1pt}.budget-document .budget-label{flex-basis:25.4mm;font-weight:400}
  .budget-money{display:grid;grid-template-columns:50.8mm 15mm minmax(0,1fr) 8mm;column-gap:2mm;margin-left:50.8mm;text-indent:0}.budget-money>span:nth-child(3){text-align:right}.document-table{width:100%;border-collapse:collapse;table-layout:fixed;margin:6pt 0;break-inside:avoid;font-size:15pt}.document-table th,.document-table td{border:1px solid #555;padding:4pt 6pt;vertical-align:top;white-space:pre-wrap;overflow-wrap:anywhere}.document-table th{font-weight:700;text-align:center;background:#f2f2f2}.document-table .table-total-label{text-align:right}.document-table .money{text-align:right;white-space:nowrap}.document-table.inline-item-list{width:calc(100% - 25mm);margin:0 0 0 25mm;font-size:16pt;line-height:1;break-inside:auto}.document-table.inline-item-list td{border:0;padding:0 3pt 0 0;vertical-align:top;white-space:normal;overflow-wrap:break-word}.document-table.inline-item-list td:first-child{padding-right:2pt;white-space:nowrap}.document-table.inline-item-list td:nth-child(3){padding-left:6pt;padding-right:2pt;white-space:nowrap}.document-table.inline-item-list td:nth-child(4){text-align:right;padding-right:6pt;white-space:nowrap}.document-table.inline-item-list td:nth-child(5){white-space:nowrap}.document-table.budget-ledger-summary{width:calc(100% - 46mm);margin:4pt 18mm 4pt 28mm;font-size:16pt;line-height:1;break-inside:avoid}.document-table.budget-ledger-summary td{border:0;padding:0 3pt 0 0;vertical-align:top;white-space:nowrap}.document-table.budget-ledger-summary td:nth-child(2),.document-table.budget-ledger-summary td:nth-child(5){text-align:right;padding-right:5pt}.document-table.budget-ledger-summary td:nth-child(3){padding-right:8pt}.budget-document .document-table{margin-left:25.4mm;width:calc(100% - 25.4mm)}
  .document-table.custom-table{margin-top:4pt;margin-bottom:4pt;line-height:1.18}.document-table.custom-table-compact th,.document-table.custom-table-compact td{padding:2pt 4pt;line-height:1.1}.document-table.custom-table-borderless th,.document-table.custom-table-borderless td{border:0;background:transparent}
  .budget-detail{margin-left:50.8mm;text-indent:0}.budget-spec{margin-left:55mm;text-indent:0}
  .budget-document .opinion{margin-top:5mm}.budget-document .opinion-line{height:6mm}.budget-document .opinion-sign{margin-top:10mm}.budget-document .opinion-sign p:first-child,.budget-document .opinion-sign p:last-child{display:none}
  .correspondence .content>p{margin-bottom:0}.correspondence .content>p:not(:where(.memo-field,.body-text)){margin-top:6pt}.correspondence .content>.body-text{margin-top:0;margin-bottom:0}.correspondence .content>:not(.body-text,.body-subheading,.structured-section-title,.budget-heading,.document-table)+.body-text{margin-top:6pt}.content>.body-subheading:first-child,.content>.structured-section-title:first-child,.content>.minutes-section-title:first-child{margin-top:0}.correspondence .content>.enclosure-row{margin-top:0!important}.correspondence .content>.enclosure-row.enclosure-first{margin-top:6pt!important}.correspondence .content>.date{margin-top:0}.correspondence .content>.contact{margin-top:3lh}.correspondence .contact~p{margin-top:0}.correspondence .memo-field{margin-bottom:0}.correspondence .memo-head strong{line-height:35pt}.correspondence .body-text,.correspondence .body-subheading,.correspondence .structured-section-title{line-height:1}.correspondence .body-text{text-indent:25mm}.correspondence .sign-space{height:4lh}.signoff-group{display:flow-root;break-inside:avoid;page-break-inside:avoid}.signoff-group>.closing{margin-left:75mm;text-align:left;margin-top:12pt;width:max-content;max-width:calc(100% - 75mm)}.signoff-group .signature{margin-left:0;min-width:60mm;width:max-content;max-width:85mm;text-align:center}.correspondence .content>.signoff-group+.contact{margin-top:6pt}.correspondence .content>.contact~p{margin-top:6pt}.external-document .urgency{top:27mm!important}.external-document .security:not(.bottom){top:1mm;left:115mm;right:20mm;text-align:left}body.compact-signoff.correspondence .page:first-child .content>.body-text,body.compact-signoff.correspondence .counterpart-first-page .content>.body-text{margin-top:0;line-height:1}
  .received-order{margin:6pt 0 0 70mm;text-align:center;break-after:avoid}.issued{margin-left:70mm;text-align:center;text-indent:0;margin-top:12pt}
  .certificate-photo-area{position:relative;margin-top:18mm;width:100mm;break-inside:avoid}.certificate-photo{width:40mm;height:60mm;border:1px solid #555;display:flex;flex-direction:column;justify-content:center;text-align:center;margin:0 0 6pt 10mm}.certificate-photo-area p{width:60mm;text-align:center;margin-bottom:0}.certificate-photo-area .certificate-seal{position:absolute;left:53mm;top:59mm;width:47mm;font-size:14pt}
  .appendix-page-start{text-align:center;font-size:20pt;font-weight:700;line-height:1.15;margin:0 0 8mm;break-after:avoid}.appendix-text{font-size:16pt;line-height:1.2;margin-bottom:6pt}
  .appendix-sheet{height:100%;min-height:100%;display:flex;flex-direction:column;gap:6mm;break-inside:avoid;overflow:hidden}.appendix-heading{flex:none;margin:0 0 1mm;text-align:center;font-size:20pt;font-weight:700;text-decoration:underline}.appendix-figures{flex:1;min-height:0;display:grid;grid-template-columns:1fr;align-content:center;gap:9mm}.appendix-figure{min-width:0;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1.5mm;margin:0;text-align:center}.appendix-image{display:block;max-width:100%;height:auto;object-fit:contain}.appendix-figure figcaption{font-size:16pt;line-height:1.1}.appendix-image-missing{width:100%;height:50mm;display:grid;place-items:center;background:#f1f4f2;color:#66766d}.appendix-sheet.landscape-pair .appendix-figure img{max-height:98mm}.appendix-sheet.portrait-pair .appendix-figures{grid-template-columns:repeat(2,minmax(0,1fr));gap:8mm}.appendix-sheet.portrait-pair .appendix-figure img{max-height:145mm}.appendix-sheet.mixed-pair .appendix-figures{grid-template-columns:repeat(2,minmax(0,1fr));gap:5mm 8mm}.appendix-sheet.mixed-pair .appendix-figure.landscape{grid-column:1/-1}.appendix-sheet.mixed-pair .appendix-figure.landscape img{max-height:78mm}.appendix-sheet.mixed-pair .appendix-figure.portrait{grid-column:1/-1;width:80mm;justify-self:center}.appendix-sheet.mixed-pair .appendix-figure.portrait img{max-height:112mm}.appendix-sheet.single-image .appendix-figure img{max-height:190mm}
  .floating-item{position:absolute;z-index:24;background:transparent;border:0;padding:0;margin:0;overflow-wrap:anywhere;white-space:pre-wrap;line-height:1.15;cursor:move;touch-action:none}.floating-item img{display:block;width:100%;height:auto;pointer-events:none}.floating-item:focus-visible{outline:1px dashed #17685b}@media print{.floating-item{cursor:auto;outline:0!important}}
  .floating-item.overlay-selected{outline:1px dashed #176fa8}.overlay-resize{display:none;position:absolute;right:-6px;bottom:-6px;width:14px;height:14px;padding:0;border:2px solid white;background:#176fa8;box-shadow:0 0 0 1px #176fa8;cursor:nwse-resize;touch-action:none;z-index:26}.overlay-selected .overlay-resize{display:block}.placing-overlay .page,.placing-overlay .page *{cursor:crosshair!important}.appendix-img-wrap{position:relative;display:inline-flex;align-items:center;justify-content:center;max-width:100%;max-height:100%}.appendix-img-wrap img{display:block;width:100%;height:auto;max-height:100%;object-fit:contain;pointer-events:none}.floating-appendix{margin:0;display:flex;flex-direction:column;align-items:center;gap:1.5mm;text-align:center}.floating-appendix figcaption{font-size:16pt;line-height:1.1;white-space:normal;overflow-wrap:anywhere}.appendix-draggable{cursor:move;touch-action:none}.appendix-draggable:focus{outline:none}.appendix-draggable:hover .appendix-img-wrap,.floating-item:hover{outline:1px dashed rgba(23,111,168,.55)}.appendix-draggable.overlay-selected .appendix-img-wrap{outline:1.5px dashed #176fa8}@media print{.overlay-resize{display:none!important}.floating-item.overlay-selected,.floating-item:hover,.appendix-draggable .appendix-img-wrap{outline:0!important}.appendix-draggable{cursor:auto}}
  #source{display:none}.thai-keep{white-space:nowrap;word-break:keep-all;overflow-wrap:normal}@media print{@page{size:${isLandscape?'A4 landscape':'A4'};margin:0}body{background:white}.page{margin:0;box-shadow:none}}
  .security-control{position:absolute;bottom:13mm;left:30mm;right:20mm;font-size:12pt;line-height:1;display:flex;justify-content:space-between;gap:5mm}.security-control span:first-child{max-width:100mm;overflow-wrap:anywhere}
  .procurement-opinion{margin-top:6mm}.procurement-opinion .opinion-line{height:6mm}.procurement-opinion .opinion-sign{margin-top:16mm}.procurement-opinion .opinion-sign p{line-height:1.05}.external-footer-motto{position:absolute;left:30mm;right:20mm;bottom:14mm;text-align:center;font-size:20pt;font-weight:700;font-style:italic;line-height:1.15;margin:0}
  .continuation-note{position:absolute;left:30mm;right:20mm;bottom:5mm;font-size:14pt;line-height:1.08}.continuation-note p{margin:0;text-indent:0;white-space:normal;overflow-wrap:anywhere;text-align:left}
  .minutes-speech{display:flow-root;padding-left:40mm;text-indent:0;text-align:justify;white-space:normal}.minutes-speaker-person{float:left;width:36mm;margin-left:-40mm;font-weight:700;text-align:left;overflow-wrap:anywhere}
  .tor-doc-head{margin-bottom:0;line-height:1.22}.tor-doc-divider{margin-top:2pt;margin-bottom:8pt;line-height:1}.tor-doc-heading{margin:8pt 0 2pt;text-indent:0;break-after:avoid}.tor-doc-subheading{margin:4pt 0 2pt;padding-left:14mm;text-indent:0;break-after:avoid}.tor-doc-body{text-indent:25mm;margin-bottom:2pt}
  .tor-page-footer{position:absolute;left:24mm;right:18mm;bottom:10mm;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6mm 4mm;font-size:13.5pt;line-height:1.15;z-index:12}.tor-page-footer.tor-cols-1{grid-template-columns:minmax(0,1fr);justify-items:end}.tor-page-footer.tor-cols-2{grid-template-columns:repeat(2,minmax(0,1fr))}
  .tor-page-signer{text-align:center;min-width:0}.tor-page-signer p{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}.tor-page-signer .tor-sign-line{white-space:nowrap}
  .plan-top-bar{display:flex;justify-content:flex-end;margin:0 0 2pt}.plan-badge{display:inline-block;border:1px solid #111;padding:1pt 10pt;font-size:15pt;font-weight:700;line-height:1.15}
  .plan-title-line{margin:0;line-height:1.15;font-size:16pt}.plan-title-last{margin-bottom:5pt}
  .plan-meta-line{margin:0;line-height:1.18;font-size:15pt;text-indent:0}.plan-meta-indent1{padding-left:6mm}.plan-meta-indent2{padding-left:12mm}.plan-meta-indent3{padding-left:18mm}.plan-meta-last{margin-bottom:4pt}
  .document-table.plan-table{margin:4pt 0 6pt;font-size:13.5pt;line-height:1.12;border-color:#111}.document-table.plan-table th,.document-table.plan-table td{border:1px solid #111;padding:3pt 4pt;vertical-align:top}.document-table.plan-table th{background:#ffffff;font-weight:700;text-align:center;vertical-align:middle}
  .plan-table .plan-no{text-align:center;vertical-align:top}.plan-table .plan-money{text-align:right;white-space:nowrap}.plan-table .plan-agency{text-align:center}.plan-table .plan-banner{font-weight:400;padding:2.5pt 5pt}.plan-table .plan-banner-tag{font-weight:700;text-decoration:underline;text-underline-offset:2pt}
  .plan-table .plan-summary-row td{font-weight:700}.plan-table .plan-summary-label{text-align:center}
  .plan-note{margin:8pt 0 0;font-size:14pt;line-height:1.25;text-indent:0;display:block;clear:both;padding-bottom:2pt}
  .asset-register-document .page{padding:10mm 8mm 10mm 10mm;--center-inset:0mm}
  .asset-register-document .page:first-child,.asset-register-document .counterpart-first-page{padding-top:10mm}
  .asset-register-document .content,.asset-register-document .page:first-child .content,.asset-register-document .counterpart-first-page .content{height:190mm}
  .asset-register-document .page-number{top:2.5mm;font-size:13pt}
  .asset-register-heading{margin:0 0 4pt;text-align:center}
  .asset-register-title{margin:0;font-size:16pt;font-weight:700;line-height:1.18;text-align:center}
  .asset-register-subtitle{margin:0;font-size:15pt;font-weight:700;line-height:1.18;text-align:center}
  .document-table.asset-register-table{margin:3pt 0 4pt;font-size:13pt;line-height:1.14;border-color:#000}
  .document-table.asset-register-table.asset-register-8{font-size:14pt;line-height:1.18}
  .document-table.asset-register-table th,.document-table.asset-register-table td{border:1px solid #000;padding:2pt 3.5pt;vertical-align:middle}
  .document-table.asset-register-table th{background:#ffffff;font-weight:700;text-align:center;line-height:1.12;padding:3pt 3pt}
  .document-table.asset-register-table td.ar-center{text-align:center}
  .document-table.asset-register-table td.ar-left{text-align:left}
  .document-table.asset-register-table td.ar-money{text-align:right;white-space:nowrap}
  .document-table.asset-register-table td.ar-nowrap{white-space:nowrap}
  .document-table.asset-register-table td.ar-code{white-space:nowrap;font-size:12.5pt}
  .document-table.asset-register-table.asset-register-8 td.ar-code{font-size:13.5pt}
  .document-table.asset-register-table tr.ar-summary-row td{font-weight:700}
  .asset-register-signatures{margin-top:8pt;break-inside:avoid;page-break-inside:avoid}
  .document-table.asset-register-sign-table{width:100%;border-collapse:collapse;table-layout:fixed;margin:0;font-size:14pt;line-height:1.35}
  .document-table.asset-register-sign-table td{border:0;padding:4pt 8pt;text-align:center;vertical-align:top;white-space:pre-wrap}
  .document-table.asset-register-sign-table td.ar-sign-chair{padding-bottom:14pt}
  .spending-plan-document .page{padding:14mm 14mm 14mm 16mm;--center-inset:0mm}
  .spending-plan-document .page:first-child,.spending-plan-document .counterpart-first-page{padding-top:14mm}
  .spending-plan-document .content,.spending-plan-document .page:first-child .content,.spending-plan-document .counterpart-first-page .content{height:269mm}
  .spending-plan-heading{margin:0 0 8pt;text-align:center}
  .spending-plan-title{margin:0;font-size:16pt;font-weight:700;line-height:1.26;text-align:center}
  .document-table.spending-plan-table{margin:6pt 0 12pt;font-size:15pt;line-height:1.18;border-color:#000}
  .document-table.spending-plan-table th,.document-table.spending-plan-table td{border:1px solid #000;padding:3pt 5pt;vertical-align:middle}
  .document-table.spending-plan-table th{background:#ffffff;font-weight:700;text-align:center}
  .spending-plan-document .body-text{text-indent:0;margin-bottom:6pt;font-size:15pt}
  .spending-plan-signatures{margin-top:22pt;break-inside:avoid;page-break-inside:avoid}
  .document-table.spending-plan-sign-table{width:100%;border-collapse:collapse;table-layout:fixed;margin:0;font-size:15pt;line-height:1.45}
  .document-table.spending-plan-sign-table td{border:0;padding:4pt 6pt;text-align:center;vertical-align:top;white-space:pre-wrap}
  ${torFooterReserveMm?`.tor-document .content{height:${240-torFooterReserveMm}mm}.tor-document .page:first-child .content,.tor-document .counterpart-first-page .content{height:${(d.firstPageTop==='25'?240:250)-torFooterReserveMm}mm}`:''}
  ${procurement?procurementLayoutStyles:''}
  ${procurement&&d.layout==='procurement-po'?`.procurement-po:not(.procurement-multipage) .page:first-child .content,.procurement-po:not(.procurement-multipage) .counterpart-first-page .content{height:${d.firstPageTop==='25'?252:262}mm}`:''}
</style></head><body class="${d.type==="external"?"external-document correspondence ":["internal","memorandum"].includes(d.type)?"memo-document correspondence ":d.type==="tor"?"tor-document ":""}${assetRegister?"asset-register-document ":""}${spendingPlan?"spending-plan-document ":""}${d.layout==='budget-reference'?'budget-document':procurement?`procurement-document ${d.layout}`:''}"><div id="security-owner" hidden>${e(d.organization)}</div><div id="source">${blocks.join("")}</div><main id="pages"></main>
  <script>
  window.addEventListener('message',event=>{if(event.source===parent&&event.data==='sarabun-print')window.print()});
  (async()=>{ await Promise.all([document.fonts.load('16pt DocumentThai'),document.fonts.load('bold 16pt DocumentThai')]); await document.fonts.ready; await Promise.all(Array.from(document.images).map(i=>i.decode().catch(()=>{})));
  const overlays=${overlayData};const freeAppendix=${freeAppendixData};const root=document.getElementById('pages');let content;let count=0;let copyPages=0;let docPages=0;let overflow=false;let isCopy=false;
  const next=(copy=isCopy,resetDoc=false)=>{count++;copyPages=copy?(isCopy?copyPages+1:1):1;docPages=resetDoc||(!isCopy&&copy)?1:docPages+1;isCopy=copy;const page=document.createElement('section');page.className='page'+(copy?' counterpart-page':'');if(copy){page.dataset.copyCounterpart='true';if(copyPages===1)page.classList.add('counterpart-first-page')}if(resetDoc)page.classList.add('counterpart-first-page');const localPage=copy?copyPages:count;page.dataset.overlayPage=String(localPage);if(docPages>1){const n=document.createElement('div');n.className='page-number';n.textContent='- '+docPages+' -';page.append(n)}
  ${d.confidentiality!=="ปกติ"?`for(const cls of ['security','security bottom']){const s=document.createElement('div');s.className=cls;s.textContent=${JSON.stringify(d.confidentiality)};page.append(s)}`:""}
  ${d.urgency!=="ปกติ"?`if((!copy&&count===1)||(copy&&copyPages===1)){const s=document.createElement('div');s.className='urgency';s.textContent=${JSON.stringify(d.urgency)};page.append(s)}`:""}
  ${d.copyMark!=="none"?`if(${d.copyMark==="สำเนาคู่ฉบับ"?"copy&&copyPages===1":"!copy&&count===1"}){const s=document.createElement('${d.copyMark==="สำเนาคู่ฉบับ"?"img":"div"}');s.className='copy-mark${d.copyMark==="สำเนาคู่ฉบับ"?"":" copy-mark-text"}';${d.copyMark==="สำเนาคู่ฉบับ"?`s.src=${JSON.stringify(assets.copyMark)};s.alt='สำเนาคู่ฉบับ';`:`s.textContent=${JSON.stringify(d.copyMark)};`}page.append(s)}`:""}
  ${d.type==="external"?`if((copy&&copyPages===1)||(!copy&&count===1&&${JSON.stringify(d.productionMark&&d.copyMark!=="สำเนาคู่ฉบับ")})){const s=document.createElement('img');s.className='routing-stamp';s.alt='ตราร่างและตรวจทาน';s.src=${JSON.stringify(assets.routingStamp)};page.append(s)}`:""}
  if(${JSON.stringify(d.numeralStyle)}==='thai'){const n=page.querySelector('.page-number');if(n)n.textContent=n.textContent.replace(/[0-9]/g,c=>'๐๑๒๓๔๕๖๗๘๙'[Number(c)])}
  for(const item of overlays.filter(item=>item.page===localPage)){const node=document.createElement('div');node.className='floating-item';node.dataset.overlayId=item.id;node.style.left=item.xMm+'mm';node.style.top=item.yMm+'mm';node.style.width=item.widthMm+'mm';if(item.kind==='text'){node.textContent=item.text;node.style.fontSize=item.fontPt+'pt';node.style.fontWeight=item.bold?'700':'400';if(item.color)node.style.color=item.color;node.setAttribute('aria-label','กล่องข้อความอิสระ')}else if(item.source){const img=document.createElement('img');img.src=item.source;img.alt=item.image.name;node.append(img);node.setAttribute('aria-label',item.purpose==='signature'?'ภาพลายเซ็น':'ภาพอิสระ')}else continue;page.append(node)}
  for(const item of freeAppendix.filter(item=>item.page===localPage)){if(!item.source)continue;const fig=document.createElement('figure');fig.className='floating-item floating-appendix';fig.dataset.appendixId=item.id;fig.style.left=item.xMm+'mm';fig.style.top=item.yMm+'mm';fig.style.width=item.widthMm+'mm';fig.setAttribute('aria-label',item.alt);const img=document.createElement('img');img.src=item.source;img.alt=item.alt;fig.append(img);if(item.caption){const cap=document.createElement('figcaption');cap.textContent=item.caption;fig.append(cap)}page.append(fig)}
  content=document.createElement('div');content.className='content';page.append(content);root.append(page)};
  const fits=()=>content.scrollHeight<=content.clientHeight+1;
  ${thaiLayoutScript(assets.thaiTerms||defaultThaiPairs)}
  const sourceNodes=Array.from(document.getElementById('source').children).map(node=>node.cloneNode(true));
  const repeatHeaderEl=document.querySelector('#source [data-repeat-header="true"]')?.cloneNode(true)||null;
  // An iframe may run before its parent has completed layout. Zero-sized pages
  // falsely make every paragraph fit; wait for measurable paper before splitting.
  const waitForPaper=async()=>{for(let attempt=0;attempt<120&&(content.clientHeight<1||content.clientWidth<1);attempt++)await new Promise(resolve=>setTimeout(resolve,16));if(content.clientHeight<1||content.clientWidth<1)throw new Error('Paper is not measurable')};
  const paginate=async(nodes,copy=false)=>{next(copy,true);await waitForPaper();for(let node of nodes){if((node.classList.contains('appendix-sheet')||node.classList.contains('appendix-page-start'))&&content.children.length)next(copy);if(node.classList.contains('minutes-doc-start')&&content.children.length)next(copy,true);content.append(node);
    // Meeting headings need room for the next lines, rather than sitting alone at a page foot.
    if((node.classList.contains('minutes-section-title')||node.classList.contains('tor-doc-heading')||node.classList.contains('tor-doc-subheading'))&&content.children.length>1){const probe=document.createElement('div');probe.style.height=((parseFloat(getComputedStyle(node).lineHeight)||parseFloat(getComputedStyle(node).fontSize)*1.2)*3)+'px';content.append(probe);const room=fits();probe.remove();if(!room){node.remove();next(copy);content.append(node)}}
    if(fits())continue;node.remove();
    if(node.classList.contains('procurement-signatures')&&content.children.length){
      // A signatory page must carry the final authored paragraph as context.
      const tail=content.lastElementChild;
      if(tail?.matches('p.body-text')){
        const prevHeading=tail.previousElementSibling?.matches('.body-subheading')?tail.previousElementSibling:null;
        const carry=prevHeading?[prevHeading,tail]:[tail];
        const probe=document.createElement('div');probe.style.position='absolute';probe.style.visibility='hidden';probe.style.width=content.clientWidth+'px';probe.append(...carry.map(el=>el.cloneNode(true)),node.cloneNode(true));content.append(probe);
        const together=probe.getBoundingClientRect().height<=content.clientHeight;probe.remove();
        if(together){carry.forEach(el=>el.remove());next(copy);content.append(...carry,node);continue;}
      }
    }
    if(!node.classList.contains('body-text')&&!node.classList.contains('appendix-text')&&node.tagName!=='TABLE'){if(content.children.length)next(copy);content.append(node);if(fits())continue;node.remove();}
    if(node.tagName==='TABLE'){
      const tableRows=Array.from(node.querySelectorAll('tbody tr')).map(row=>row.cloneNode(true));
      if(!tableRows.length){content.append(node);overflow=true;continue}
      let tablePartNumber=0;
      const createTablePart=()=>{const isContinued=tablePartNumber++>0;if(isContinued&&repeatHeaderEl&&${JSON.stringify(assetRegister)})content.append(repeatHeaderEl.cloneNode(true));const part=node.cloneNode(false),head=node.querySelector('thead'),cols=node.querySelector('colgroup');if(cols)part.append(cols.cloneNode(true));if(head){const repeated=head.cloneNode(true);if(isContinued&&${JSON.stringify(procurement)}){const row=document.createElement('tr'),cell=document.createElement('th');cell.colSpan=head.rows[0]?.cells.length||1;cell.textContent='ตารางรายการ (ต่อ)';row.append(cell);repeated.prepend(row)}part.append(repeated)}const body=document.createElement('tbody');part.append(body);content.append(part);return {part,body}};
      let part=createTablePart();
      for(let index=0;index<tableRows.length;){const row=tableRows[index],grpSize=Number(row.getAttribute('data-row-group'))||1,group=row.hasAttribute('data-procurement-footer')?tableRows.slice(index):tableRows.slice(index,index+grpSize);index+=group.length;part.body.append(...group);if(fits())continue;group.forEach(row=>row.remove());if(!part.body.children.length)part.part.remove();next(copy);part=createTablePart();part.body.append(...group);if(!fits())overflow=true}
      continue;
    }
    if(node.tagName!=='P'){content.append(node);overflow=true;continue}
    ${options.wordParagraphs ? `// Word must keep one logical paragraph, even when it flows across pages.
    content.append(node);continue;` : ''}
    const segmenter=new Intl.Segmenter('th',{granularity:'word'});const words=Array.from(node.textContent.matchAll(/\\S+\\s*|\\s+/g),match=>match[0]).flatMap(token=>token.length>120?Array.from(segmenter.segment(token),part=>part.segment):[token]);node.remove();let offset=0;
    let boundaries=[0];for(const word of words)boundaries.push(boundaries[boundaries.length-1]+word.length);
    const protectedRanges=keepRanges(node.textContent);boundaries=boundaries.filter(n=>!protectedRanges.some(r=>n>r.start&&n<r.end));const unitCount=boundaries.length-1;
    const textNodes=[],walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT);while(walker.nextNode())textNodes.push(walker.currentNode);
    const point=index=>{let remaining=index;for(const textNode of textNodes){if(remaining<=textNode.textContent.length)return [textNode,remaining];remaining-=textNode.textContent.length}const last=textNodes[textNodes.length-1];return [last,last.textContent.length]};
    const fragment=(from,to)=>{const range=document.createRange(),start=point(boundaries[from]),end=point(boundaries[to]);range.setStart(start[0],start[1]);range.setEnd(end[0],end[1]);return range.cloneContents()};
    while(offset<unitCount){const part=node.cloneNode(false);content.append(part);let low=1,high=unitCount-offset,best=0;
      while(low<=high){const mid=Math.floor((low+high)/2);part.replaceChildren(fragment(offset,offset+mid));if(fits()){best=mid;low=mid+1}else high=mid-1}
      if(best===0){part.remove();if(!content.children.length){overflow=true;part.replaceChildren(fragment(offset,offset+1));content.append(part);offset++}next(copy);continue}
      part.replaceChildren(fragment(offset,offset+best));if(offset>0)part.style.textIndent='0';offset+=best;part.classList.toggle('paragraph-continues',offset<unitCount);if(offset<unitCount)next(copy);
    }
  }};
  await paginate(sourceNodes,false);${!photos?`const maxFreeApp=Math.max(0,...freeAppendix.map(i=>i.page));while(count<maxFreeApp){next(false);const sec=document.createElement('section');sec.className='appendix-sheet';const h=document.createElement('h1');h.className='appendix-heading';h.textContent=${JSON.stringify(numerals(d.appendixTitle||'เอกสารแนบท้าย',d.numeralStyle))};sec.append(h);content.append(sec);}`:''}
  ${procurement&&d.layout==='procurement-po'?`// A short PO may use the full printable area. Multi-page forms reserve room for the continuation cue.
  if(root.children.length>1){document.body.classList.add('procurement-multipage');root.replaceChildren();count=0;copyPages=0;isCopy=false;overflow=false;await paginate(sourceNodes.map(node=>node.cloneNode(true)),false)}`:''}
  ${d.type==="external"?`if(root.querySelector('.signoff-group')?.closest('.page')!==root.firstElementChild){document.body.classList.add('compact-signoff');const retryNodes=sourceNodes.map(node=>node.cloneNode(true));root.replaceChildren();count=0;copyPages=0;isCopy=false;overflow=false;await paginate(retryNodes,false)}`:""}
  ${d.copyMark==="สำเนาคู่ฉบับ"?`await paginate(sourceNodes.map(node=>node.cloneNode(true)),true);`:""}
  await Promise.all(Array.from(root.querySelectorAll('img')).map(i=>i.decode().catch(()=>{})));
  root.querySelectorAll('.page').forEach(page=>{const stamp=page.querySelector('.copy-mark:not(.copy-mark-text)'),garuda=page.querySelector('.garuda');if(!stamp||!garuda)return;const p=page.getBoundingClientRect(),g=garuda.getBoundingClientRect(),gap=96/25.4;stamp.style.top=Math.round(g.top-p.top-stamp.getBoundingClientRect().height-gap)+'px'});
  // Align วันที่ and the proposer column to ข in ข้อความ, measured with the actual embedded font.
  let memoAnchorMm;
  root.querySelectorAll('.memo-head').forEach(head=>{
    const content=head.closest('.content'),anchor=head.querySelector('.memo-kho');if(!content||!anchor)return;
    const x=anchor.getBoundingClientRect().left,c=content.getBoundingClientRect(),gap=1.5*96/25.4;
    const row=content.querySelector('.memo-row');if(row){row.firstElementChild.style.width=Math.max(0,x-c.left-gap)+'px';row.firstElementChild.style.flex='0 0 '+Math.max(0,x-c.left-gap)+'px';}
    const signature=Array.from(content.children).find(el=>el.classList.contains('signature'));
    if(signature){if(signature.classList.contains('spec-signature')){const w=Math.min(104*96/25.4,c.width);signature.style.marginLeft=Math.max(0,c.width-w)+'px';signature.style.width=w+'px';}else{signature.style.marginLeft=Math.max(0,x-c.left)+'px';signature.style.width=Math.min(75*96/25.4,c.right-x)+'px';}}
    const page=content.closest('.page');memoAnchorMm=(x-page.getBoundingClientRect().left)*25.4/96;
  });
  if(memoAnchorMm!==undefined)root.querySelectorAll('.content>.signature').forEach(signature=>{
    const content=signature.parentElement,c=content.getBoundingClientRect(),page=content.closest('.page'),x=page.getBoundingClientRect().left+memoAnchorMm*96/25.4;
    if(signature.classList.contains('spec-signature')){const w=Math.min(104*96/25.4,c.width);signature.style.marginLeft=Math.max(0,c.width-w)+'px';signature.style.width=w+'px';}else{signature.style.marginLeft=Math.max(0,x-c.left)+'px';signature.style.width=Math.max(10,Math.min(75*96/25.4,c.right-x))+'px';}
  });
  root.querySelectorAll('.signoff-group').forEach(group=>{const closing=group.querySelector('.closing'),signature=group.querySelector('.signature'),content=group.closest('.content');if(!closing||!signature||!content)return;const closeBox=closing.getBoundingClientRect(),contentBox=content.getBoundingClientRect(),signatureWidth=signature.getBoundingClientRect().width;signature.style.marginLeft=Math.round(closeBox.left+closeBox.width/2-contentBox.left-signatureWidth/2)+'px'});
  ${d.type==="external"&&d.footerMotto.trim()?`(()=>{const normals=Array.from(root.children).filter(p=>!p.classList.contains('counterpart-page'));const copies=Array.from(root.children).filter(p=>p.classList.contains('counterpart-page'));for(const target of [normals.at(-1),copies.at(-1)].filter(Boolean)){const m=document.createElement('div');m.className='external-footer-motto';m.textContent=${JSON.stringify(numerals(d.footerMotto.trim(),d.numeralStyle))};target.append(m);}})();` : ''}
  ${d.confidentiality!=="ปกติ"?`Array.from(root.children).forEach((page,index)=>{const c=document.createElement('div');c.className='security-control';const owner=document.createElement('span');owner.textContent=document.getElementById('security-owner').textContent;const info=document.createElement('span');info.textContent='ชุดที่ ${d.secretSetNumber}/${d.secretSetTotal} · หน้า '+(index+1)+'/'+count;if(${JSON.stringify(d.numeralStyle)}==='thai')info.textContent=info.textContent.replace(/[0-9]/g,c=>'๐๑๒๓๔๕๖๗๘๙'[Number(c)]);c.append(owner,info);page.append(c);if(c.getBoundingClientRect().top<page.querySelector('.content').getBoundingClientRect().bottom)overflow=true})`:""}
  document.getElementById('security-owner').remove();
  const pageList=Array.from(root.children);
  ${compact||procurement?`for(const page of pageList){if(Number(page.dataset.overlayPage)<=1)continue;const content=page.querySelector('.content');if(!${JSON.stringify(procurement)}&&content.firstElementChild?.matches('.appendix-sheet,.appendix-page-start'))continue;const note=document.createElement('div');note.className='continuation-note';for(const text of ${JSON.stringify([numerals([`${compact?'ใบต่อบันทึกข้อความ':'ใบต่อเอกสาร'} เรื่อง `+(d.subject||'[เรื่อง]'),d.number?'ที่ '+d.number:'',date?'ลงวันที่ '+date:''].filter(Boolean).join(' '),d.numeralStyle)])}){const line=document.createElement('p');line.textContent=text;note.append(line)}page.append(note);}`:''}
  ${torFooterHtml?`for(const page of pageList){const c=page.querySelector('.content');if(c?.firstElementChild?.matches('.appendix-sheet,.appendix-page-start'))continue;page.insertAdjacentHTML('beforeend',${JSON.stringify(torFooterHtml)});}`:''}
  if(!${JSON.stringify(assetRegister)}) for(let i=0;i<pageList.length-1;i++){
    if(!pageList[i].dataset.copyCounterpart&&pageList[i+1].dataset.copyCounterpart)continue;
    const following=pageList[i+1].querySelector('.content');
    if(following.firstElementChild?.classList.contains('appendix-page-start')||following.firstElementChild?.classList.contains('appendix-sheet')||following.firstElementChild?.classList.contains('minutes-doc-start'))continue;
    const first=Array.from(following.querySelectorAll('p,b,strong')).find(n=>n.textContent.trim());
    const text=(first?first.textContent:following.textContent).trim();
    const segments=Array.from(new Intl.Segmenter('th',{granularity:'word'}).segment(text)).filter(s=>s.isWordLike);
    if(text){const end=segments[Math.min(2,segments.length-1)];const cue=document.createElement('div');cue.className='continuation-cue';cue.textContent=text.slice(0,end?end.index+end.segment.length:24).trim()+'...';pageList[i].append(cue);const note=pageList[i].querySelector('.continuation-note');const torFoot=pageList[i].querySelector('.tor-page-footer');const curContent=pageList[i].querySelector('.content');const lastEl=curContent?.lastElementChild;if(torFoot&&lastEl){const pxMm=96/25.4;const pageBox=pageList[i].getBoundingClientRect();const lastBox=lastEl.getBoundingClientRect();const footBox=torFoot.getBoundingClientRect();const cueH=cue.getBoundingClientRect().height;const desiredTop=lastBox.bottom-pageBox.top+1*pxMm;const maxTop=footBox.top-pageBox.top-cueH-4*pxMm;cue.style.bottom='auto';cue.style.top=(Math.min(desiredTop,maxTop)/pxMm)+'mm';}else if(torFoot)cue.style.bottom=(10+torFoot.getBoundingClientRect().height/(96/25.4)+4)+'mm';else if(note)cue.style.bottom=Math.max(20,6+note.getBoundingClientRect().height/(96/25.4)+2)+'mm';
    while(cue.scrollWidth>cue.clientWidth+1&&cue.textContent.length>4){const chars=Array.from(cue.textContent.slice(0,-3));chars.pop();cue.textContent=chars.join('')+'...';}}
  }
  const production=root.querySelector('.production');if(production){const parentBox=production.parentElement.getBoundingClientRect(),box=production.getBoundingClientRect();const gap=parentBox.bottom-box.bottom;if(gap>0)production.style.marginTop=(parseFloat(getComputedStyle(production).marginTop)+gap)+'px'}
  ${previewOverlayScript}
  const originalPages=root.querySelectorAll('.page:not(.counterpart-page)').length;
  const missingOverlayPages=[...new Set([...overlays,...freeAppendix].filter(item=>item.page>originalPages).map(item=>item.page))].sort((a,b)=>a-b);
  window.__missingOverlayPages=missingOverlayPages;
  for(const span of root.querySelectorAll('.thai-keep')){const block=span.closest('p,td,figcaption');if(block&&span.getBoundingClientRect().width>block.getBoundingClientRect().width+1)overflow=true;}
  // Use the same period glyph as signature blanks, without adding dots to saved text.
  const dotCanvas=document.createElement('canvas'),dotContext=dotCanvas.getContext('2d');dotContext.font='16pt DocumentThai';
  const dotAdvance=dotContext.measureText('.').width,underlineShift=2*(96/72);
  for(const field of root.querySelectorAll('.memo-value,.opinion-line')){
    const fieldRect=field.getBoundingClientRect(),dots='.'.repeat(Math.max(0,Math.floor((field.clientWidth||fieldRect.width)/dotAdvance)));
    if(field.classList.contains('opinion-line')){const guide=document.createElement('span');guide.className='document-dot-guide';guide.setAttribute('aria-hidden','true');guide.textContent=dots;field.append(guide);continue;}
    const lineTops=[];const walker=document.createTreeWalker(field,NodeFilter.SHOW_TEXT);
    while(walker.nextNode()){const range=document.createRange();range.selectNodeContents(walker.currentNode);for(const rect of range.getClientRects()){if(rect.height<1)continue;if(!lineTops.some(top=>Math.abs(top-rect.top)<4))lineTops.push(rect.top);}}
    lineTops.sort((a,b)=>a-b);if(!lineTops.length)lineTops.push(fieldRect.top);
    for(const top of lineTops){const guide=document.createElement('span');guide.className='document-dot-guide memo-dot-guide';guide.setAttribute('aria-hidden','true');guide.textContent=dots;guide.style.top=(top-fieldRect.top+underlineShift)+'px';field.append(guide);}

  }
  for(const line of root.querySelectorAll('.minutes-agenda-dots')){const cs=getComputedStyle(line);const avail=Math.max(0,line.clientWidth-(parseFloat(cs.paddingLeft)||0)-(parseFloat(cs.paddingRight)||0));line.textContent='.'.repeat(Math.max(10,Math.floor(avail/dotAdvance)));}
  if(document.body.classList.contains('spending-plan-document')){for(const para of root.querySelectorAll('.content p')){const cs=getComputedStyle(para);const avail=Math.max(0,para.clientWidth-(parseFloat(cs.paddingLeft)||0)-(parseFloat(cs.paddingRight)||0));dotContext.font=(cs.fontSize||'15pt')+' DocumentThai';const adv=dotContext.measureText('.').width||dotAdvance;const fullDots='.'.repeat(Math.max(20,Math.floor(avail/adv)));const tw=document.createTreeWalker(para,NodeFilter.SHOW_TEXT);let tn;while((tn=tw.nextNode())){if(/^\.{20,}$/.test((tn.textContent||'').trim())){tn.textContent=fullDots;}}}}
  document.getElementById('source').remove();window.__paginationDone=true;window.__pageCount=count;window.__overflow=overflow;
  parent.postMessage({source:'sarabun-preview',memoAnchorMm,pages:count,height:document.body.scrollHeight,overflow,missingOverlayPages,compactSignoff:document.body.classList.contains('compact-signoff')},'*');
  })().catch(()=>{window.__paginationError=true;parent.postMessage({source:'sarabun-preview',error:true},'*')});
  </script></body></html>`;
}
