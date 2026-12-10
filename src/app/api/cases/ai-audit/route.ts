import {z} from 'zod';
import {requireUser} from '@/lib/auth';
import {getSetting} from '@/lib/db';
import {buildDraftAuditDigest} from '@/lib/document-audit-text';
import {template} from '@/lib/templates';
import {PRIVATE_HEADERS} from '@/lib/procurement/exporters/api';
import {resolveCaseTokensForDraft} from '@/lib/cases/resolver';
import {
  ensureCasesMigrated,
  loadAllCoreDraftsMap,
  loadCrossModuleContext,
  resolveLinkedSummariesForFolder,
  sqliteCaseRepository,
} from '@/lib/cases/server-context';
import {validateCaseFolder} from '@/lib/cases/validator';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SETTING_KEY = 'gemini_api_key';
const DEFAULT_MODEL = 'gemini-3.5-flash-lite';

const RequestSchema = z.object({
  folderId: z.string().trim().min(1).max(200),
});

const AiFindingSchema = z.object({
  severity: z.enum(['error', 'warning', 'suggestion']).default('warning'),
  category: z.string().default('ความสอดคล้องข้ามฉบับ'),
  docNumbers: z.array(z.coerce.number().int().positive()).default([]),
  issue: z.string().min(1),
  evidence: z.string().optional(),
  suggestion: z.string().default(''),
});

const AiAuditResultSchema = z.object({
  overallScore: z.coerce.number().int().min(0).max(100).default(85),
  readiness: z.enum(['ready', 'minor_fixes', 'needs_review']).default('minor_fixes'),
  summary: z.string().default('ตรวจสอบความสอดคล้องของแฟ้มงานเรียบร้อยแล้ว'),
  findings: z.array(AiFindingSchema).default([]),
});

export interface CaseAuditDocRef {
  docNumber: number;
  itemId: string;
  documentId?: string;
  title: string;
  typeName: string;
}

export interface CaseAuditFinding {
  severity: 'error' | 'warning' | 'suggestion';
  category: string;
  source: 'ai' | 'rule';
  issue: string;
  evidence?: string;
  suggestion: string;
  documentRefs: CaseAuditDocRef[];
}

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  const jsonText =
    firstBrace >= 0 && lastBrace > firstBrace
      ? candidate.slice(firstBrace, lastBrace + 1)
      : candidate;
  return JSON.parse(jsonText);
}

function resolveGeminiKey(): string {
  return getSetting(SETTING_KEY)?.trim() || process.env.GEMINI_API_KEY?.trim() || '';
}

export async function POST(request: Request) {
  try {
    await requireUser();
  } catch {
    return Response.json({error: 'กรุณาเข้าสู่ระบบใหม่'}, {status: 401, headers: PRIVATE_HEADERS});
  }

  try {
    await ensureCasesMigrated();
    const {folderId} = RequestSchema.parse(await request.json());

    const state = sqliteCaseRepository.load().data;
    const folder = state.folders.find(f => f.id === folderId);
    if (!folder) {
      return Response.json({error: 'ไม่พบแฟ้มงานสารบรรณที่ระบุ'}, {status: 404, headers: PRIVATE_HEADERS});
    }

    const allDraftsMap = loadAllCoreDraftsMap();
    const cross = loadCrossModuleContext();
    const linkedSummaries = resolveLinkedSummariesForFolder(folder, cross.sources);

    // Order items by stage order -> item order
    const stageRank = new Map<string, number>();
    const stageTitleById = new Map<string, string>();
    [...folder.stages]
      .sort((a, b) => a.order - b.order)
      .forEach((s, idx) => {
        stageRank.set(s.id, idx);
        stageTitleById.set(s.id, s.title);
      });

    const orderedItems = [...folder.items].sort((a, b) => {
      const sa = stageRank.get(a.stageId) ?? 999;
      const sb = stageRank.get(b.stageId) ?? 999;
      if (sa !== sb) return sa - sb;
      return a.order - b.order;
    });

    const docEntries: Array<{
      docNumber: number;
      itemId: string;
      documentId?: string;
      stageTitle: string;
      typeName: string;
      subject: string;
      number: string;
      date: string;
      recipient: string;
      signer: string;
      position: string;
      digest: string;
    }> = [];

    const refByDocNumber = new Map<number, CaseAuditDocRef>();
    const refByItemId = new Map<string, CaseAuditDocRef>();
    let docSeq = 0;

    for (const item of orderedItems) {
      const stageTitle = stageTitleById.get(item.stageId) || 'ทั่วไป';
      if (item.kind === 'CORE_DOCUMENT') {
        const rawDraft = allDraftsMap.get(item.documentId);
        if (!rawDraft) continue;
        docSeq += 1;
        const resolved = resolveCaseTokensForDraft(rawDraft, folder, allDraftsMap, {
          highlightBlanks: true,
          linkedSummaries,
        });
        const typeName = template(rawDraft.type).name;
        const digest = buildDraftAuditDigest(resolved, 2600);
        const ref: CaseAuditDocRef = {
          docNumber: docSeq,
          itemId: item.id,
          documentId: item.documentId,
          title: rawDraft.subject || typeName,
          typeName,
        };
        refByDocNumber.set(docSeq, ref);
        refByItemId.set(item.id, ref);
        docEntries.push({
          docNumber: docSeq,
          itemId: item.id,
          documentId: item.documentId,
          stageTitle,
          typeName,
          subject: resolved.subject,
          number: resolved.number,
          date: resolved.date,
          recipient: resolved.recipient,
          signer: resolved.signer,
          position: resolved.position,
          digest,
        });
      } else if (item.kind === 'LINKED_MODULE_REF') {
        const summary = linkedSummaries.get(item.id);
        if (!summary) continue;
        docSeq += 1;
        const typeName =
          item.targetModule === 'PROCUREMENT'
            ? 'งานจัดซื้อจัดจ้างที่ผูกไว้'
            : item.targetModule === 'INVENTORY_REQUISITION'
              ? 'ใบเบิกพัสดุที่ผูกไว้'
              : 'ทะเบียนยืมครุภัณฑ์ที่ผูกไว้';
        const ref: CaseAuditDocRef = {
          docNumber: docSeq,
          itemId: item.id,
          title: summary.title || typeName,
          typeName,
        };
        refByDocNumber.set(docSeq, ref);
        refByItemId.set(item.id, ref);
        docEntries.push({
          docNumber: docSeq,
          itemId: item.id,
          stageTitle,
          typeName,
          subject: summary.title,
          number: summary.referenceNo || '',
          date: summary.date || '',
          recipient: '',
          signer: '',
          position: '',
          digest: [
            summary.totalAmount !== undefined
              ? `วงเงินรวม: ${summary.totalAmount.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})} บาท`
              : '',
            summary.status ? `สถานะ: ${summary.status}` : '',
            summary.incompleteReasons.length > 0
              ? `รายการที่ยังไม่ครบ: ${summary.incompleteReasons.join(', ')}`
              : '',
          ]
            .filter(Boolean)
            .join('\n'),
        });
      }
    }

    if (docEntries.length === 0) {
      return Response.json(
        {
          mode: 'offline' as const,
          folderTitle: folder.title,
          auditedDocsCount: 0,
          linkedModulesCount: 0,
          overallScore: 100,
          readiness: 'ready' as const,
          summary: 'แฟ้มงานนี้ยังไม่มีเอกสาร Core หรือโมดูลที่ผูกไว้สำหรับตรวจสอบ',
          findings: [],
          checkedAt: new Date().toISOString(),
        },
        {headers: PRIVATE_HEADERS},
      );
    }

    // 1. Deterministic Cross-Document Rule Checks (instant, works offline too)
    const ruleFindings: CaseAuditFinding[] = [];
    const ruleIssues = validateCaseFolder(folder, {draftsById: allDraftsMap, linkedSummaries});
    for (const ri of ruleIssues) {
      const refs = ri.itemIds
        .map(id => refByItemId.get(id))
        .filter((r): r is CaseAuditDocRef => Boolean(r));
      ruleFindings.push({
        severity: ri.severity === 'ERROR' ? 'error' : ri.severity === 'WARNING' ? 'warning' : 'suggestion',
        category:
          ri.code === 'DATE_ON_HOLIDAY'
            ? 'วันที่/วันหยุด'
            : ri.code === 'REF_CHRONOLOGY_ERROR' || ri.code === 'UNRESOLVED_REFERENCE'
              ? 'การอ้างอิงข้ามฉบับ'
              : ri.code === 'SAME_TRACK_NUMBER_ORDER'
                ? 'ลำดับเลขที่หนังสือ'
                : 'ความครบถ้วนของแฟ้ม',
        source: 'rule',
        issue: ri.messageTh,
        suggestion: ri.suggestedFix || 'ตรวจสอบข้อมูลในเอกสารที่เกี่ยวข้อง',
        documentRefs: refs,
      });
    }

    // Check for unfilled placeholder blanks across docs
    for (const entry of docEntries) {
      if (!entry.documentId) continue;
      const combined = `${entry.subject}\n${entry.digest}`;
      const match = combined.match(/(\[รอ[^\]]{1,40}\]|xxx,xxx|\.{6,})/i);
      if (match) {
        const ref = refByDocNumber.get(entry.docNumber);
        ruleFindings.push({
          severity: 'warning',
          category: 'ช่องว่างตกค้าง',
          source: 'rule',
          issue: `ฉบับที่ #${entry.docNumber} (${entry.subject}) ยังมีช่องว่างหรือข้อความตัวอย่างที่ไม่ได้กรอกข้อมูลจริง`,
          evidence: match[0],
          suggestion: 'เปิดแก้ไขเอกสารฉบับนี้และกรอกข้อมูลจริงให้ครบถ้วนก่อนเสนอเซ็น',
          documentRefs: ref ? [ref] : [],
        });
      }
    }

    const linkedModulesCount = docEntries.filter(d => !d.documentId).length;
    const coreDocsCount = docEntries.length - linkedModulesCount;
    const apiKey = resolveGeminiKey();

    if (!apiKey) {
      const errCnt = ruleFindings.filter(f => f.severity === 'error').length;
      const warnCnt = ruleFindings.filter(f => f.severity === 'warning').length;
      const score = Math.max(40, 100 - errCnt * 18 - warnCnt * 8);
      return Response.json(
        {
          mode: 'offline' as const,
          folderTitle: folder.title,
          auditedDocsCount: coreDocsCount,
          linkedModulesCount,
          overallScore: score,
          readiness: errCnt > 0 ? 'needs_review' : warnCnt > 0 ? 'minor_fixes' : 'ready',
          summary:
            ruleFindings.length === 0
              ? `ตรวจโครงสร้างทั้งแฟ้ม (${docEntries.length} รายการ) ในเครื่องไม่พบข้อขัดแย้ง (ตั้งค่า Gemini API Key เพื่อเปิด AI ตรวจเนื้อหาและคำผิดข้ามฉบับ)`
              : `ตรวจโครงสร้างทั้งแฟ้มในเครื่องพบ ${ruleFindings.length} จุดที่ควรตรวจ (ตั้งค่า Gemini API Key เพื่อเปิด AI ตรวจเชิงลึก)`,
          findings: ruleFindings,
          checkedAt: new Date().toISOString(),
        },
        {headers: PRIVATE_HEADERS},
      );
    }

    // 2. Deep Gemini AI Cross-Document Consistency & Spelling Audit
    const promptPayload = {
      folderTitle: folder.title,
      fiscalYearBE: folder.fiscalYearBE,
      folderVariables: folder.variables || {},
      documents: docEntries.map(d => ({
        docNumber: d.docNumber,
        stage: d.stageTitle,
        type: d.typeName,
        subject: d.subject,
        number: d.number || '(ยังไม่ออกเลข)',
        date: d.date || '(ยังไม่ลงวันที่)',
        recipient: d.recipient || undefined,
        signer: d.signer ? `${d.signer} (${d.position})` : undefined,
        content: d.digest,
      })),
    };

    const prompt = `คุณคือหัวหน้าฝ่ายสารบรรณและผู้ตรวจสอบภายในของเทศบาลในประเทศไทย หน้าที่ของคุณคือตรวจสอบ "ความสอดคล้องข้ามฉบับ" และ "คำผิด/ความถูกต้อง" ของชุดเอกสารทั้งหมดภายในแฟ้มงานเดียวกันก่อนเสนอผู้บริหารลงนาม

กรุณาตรวจสอบทั้ง 5 มิติอย่างละเอียดและแม่นยำ (รายงานเฉพาะปัญหาที่พบจริง ห้ามคิดไปเอง):
1. "ความสอดคล้องข้ามฉบับ": ชื่อโครงการ, ชื่อครุภัณฑ์, รอบแผน/ครั้งที่, หรือรายละเอียดสำคัญที่พิมพ์ไม่ตรงกันระหว่างเอกสารฉบับต่าง ๆ ในแฟ้ม
2. "ตัวเลขและงบประมาณ": วงเงินงบประมาณ, ราคาต่อหน่วย, จำนวนรายการ/เครื่อง, หน่วยนับ, ปีงบประมาณ ที่ขัดแย้งกันระหว่างบันทึกข้อความ, TOR, แบบ ผ.02/ผ.03 หรือข้อมูลงานจัดซื้อจัดจ้าง
3. "ชื่อบุคคล/ตำแหน่ง/วันที่": ชื่อ-นามสกุล ตำแหน่งผู้ลงนาม กรรมการ หรือวันที่ลำดับเหตุการณ์ที่ไม่ตรงกันข้ามฉบับ
4. "คำสะกดและภาษาราชการ": คำสะกดผิด พิมพ์ตกหล่น ภาษาพูด หรือการใช้คำไม่เป็นทางการในแต่ละฉบับ
5. "ความครบถ้วน": ช่องว่างตกค้างหรือสาระสำคัญที่ขาดหาย

ตอบกลับเป็น JSON Object เท่านั้น (ห้ามมีข้อความอื่นนอก JSON) ตามโครงสร้างนี้:
{
  "overallScore": 0-100,
  "readiness": "ready" | "minor_fixes" | "needs_review",
  "summary": "สรุปภาพรวมความสอดคล้องของทั้งแฟ้มงานอย่างกระชับ 1-2 ประโยคเป็นภาษาไทย",
  "findings": [
    {
      "severity": "error" | "warning" | "suggestion",
      "category": "ความสอดคล้องข้ามฉบับ" | "ตัวเลขและงบประมาณ" | "ชื่อบุคคล/ตำแหน่ง/วันที่" | "คำสะกดและภาษาราชการ" | "ความครบถ้วน",
      "docNumbers": [1, 2],
      "issue": "อธิบายจุดที่ขัดแย้งหรือคำผิดอย่างชัดเจนตรงจุด",
      "evidence": "ยกข้อความเปรียบเทียบสั้น ๆ เช่น ฉบับ #1 ระบุ '25,000 บาท' แต่ฉบับ #2 ระบุ '28,000 บาท'",
      "suggestion": "วิธีแก้ไขให้ตรงกัน"
    }
  ]
}
หมายเหตุ: docNumbers ต้องอ้างอิงเลข docNumber ของเอกสารที่เกี่ยวข้องจริง (1 ถึง ${docEntries.length}) หากทั้งแฟ้มสอดคล้องสมบูรณ์ดีแล้วให้ findings เป็น [] และ overallScore 95-100

ชุดเอกสารทั้งหมดในแฟ้มงานที่ต้องตรวจสอบ:
${JSON.stringify(promptPayload, null, 2)}`;

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${DEFAULT_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        contents: [{role: 'user', parts: [{text: prompt}]}],
        generationConfig: {
          temperature: 0.15,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`เรียก Gemini AI ไม่สำเร็จ (${res.status}): ${errText.slice(0, 180)}`);
    }

    const json = (await res.json()) as {
      candidates?: Array<{content?: {parts?: Array<{text?: string}>}}>;
    };
    const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    if (!rawText.trim()) {
      throw new Error('AI ไม่ส่งคำตอบกลับมา กรุณาลองใหม่อีกครั้ง');
    }

    const parsed = AiAuditResultSchema.parse(extractJsonObject(rawText));
    const aiFindings: CaseAuditFinding[] = parsed.findings.map(f => ({
      severity: f.severity,
      category: f.category,
      source: 'ai',
      issue: f.issue,
      evidence: f.evidence,
      suggestion: f.suggestion,
      documentRefs: f.docNumbers
        .map(n => refByDocNumber.get(n))
        .filter((r): r is CaseAuditDocRef => Boolean(r)),
    }));

    const combinedFindings = [...ruleFindings, ...aiFindings];
    const hasError = combinedFindings.some(f => f.severity === 'error');
    const finalReadiness = hasError
      ? 'needs_review'
      : combinedFindings.length > 0 && parsed.readiness === 'ready'
        ? 'minor_fixes'
        : parsed.readiness;

    return Response.json(
      {
        mode: 'ai' as const,
        model: DEFAULT_MODEL,
        folderTitle: folder.title,
        auditedDocsCount: coreDocsCount,
        linkedModulesCount,
        overallScore: ruleFindings.some(r => r.severity === 'error')
          ? Math.min(parsed.overallScore, 75)
          : parsed.overallScore,
        readiness: finalReadiness,
        summary: parsed.summary,
        findings: combinedFindings,
        checkedAt: new Date().toISOString(),
      },
      {headers: PRIVATE_HEADERS},
    );
  } catch (e) {
    return Response.json(
      {error: e instanceof Error ? e.message : 'ตรวจความสอดคล้องทั้งแฟ้มด้วย AI ไม่สำเร็จ'},
      {status: 400, headers: PRIVATE_HEADERS},
    );
  }
}
