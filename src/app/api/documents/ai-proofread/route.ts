import {z} from 'zod';
import {requireUser} from '@/lib/auth';
import {getSetting} from '@/lib/db';
import {PRIVATE_HEADERS} from '@/lib/procurement/exporters/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SETTING_KEY = 'gemini_api_key';
const DEFAULT_MODEL = 'gemini-3.5-flash-lite';

const DraftPayloadSchema = z.object({
  type: z.string().default('internal'),
  subject: z.string().default(''),
  to: z.string().default(''),
  date: z.string().default(''),
  number: z.string().default(''),
  department: z.string().default(''),
  body: z.string().default(''),
  background: z.string().default(''),
  legalBasis: z.string().default(''),
  facts: z.string().default(''),
  consideration: z.string().default(''),
  proposal: z.string().default(''),
  signerName: z.string().default(''),
  signerTitle: z.string().default(''),
  extraContent: z.string().default(''),
});

const FindingSchema = z.object({
  severity: z.enum(['error', 'warning', 'suggestion']).default('suggestion'),
  category: z.string().default('ทั่วไป'),
  excerpt: z.string().optional(),
  issue: z.string(),
  suggestion: z.string(),
  findText: z.string().optional(),
  replaceText: z.string().optional(),
});

const AiResultSchema = z.object({
  overallScore: z.coerce.number().int().min(0).max(100).default(85),
  readiness: z.enum(['ready', 'minor_fixes', 'needs_review']).default('minor_fixes'),
  summary: z.string().default('ตรวจทานเบื้องต้นเรียบร้อยแล้ว'),
  findings: z.array(FindingSchema).default([]),
});

export type ProofreadFinding = z.infer<typeof FindingSchema>;

function runOfflinePreChecks(d: z.infer<typeof DraftPayloadSchema>): ProofreadFinding[] {
  const findings: ProofreadFinding[] = [];
  const fullText = [
    d.subject,
    d.body,
    d.background,
    d.legalBasis,
    d.facts,
    d.consideration,
    d.proposal,
    d.extraContent,
  ]
    .filter(Boolean)
    .join('\n');

  const noRecipientTypes = ['order', 'announcement', 'tor', 'plan', 'blank', 'minutes', 'regulation', 'rule'];
  const noSingleSignerTypes = ['tor', 'plan', 'blank', 'minutes', 'other', 'news', 'statement'];

  if (!d.subject.trim()) {
    findings.push({
      severity: 'error',
      category: 'ความครบถ้วน',
      issue: 'ยังไม่ได้ระบุ "เรื่อง" ของหนังสือ',
      suggestion: 'กรอกชื่อเรื่องให้กระชับและชัดเจนตามระเบียบงานสารบรรณ',
    });
  }
  if (!d.to.trim() && !noRecipientTypes.includes(d.type)) {
    findings.push({
      severity: 'warning',
      category: 'ความครบถ้วน',
      issue: 'ยังไม่ได้ระบุผู้รับหนังสือ ("เรียน")',
      suggestion: 'ระบุตำแหน่งผู้รับ เช่น นายกเทศมนตรีตำบลฉลอง หรือ ปลัดเทศบาลตำบลฉลอง',
    });
  }
  if ((!d.signerName.trim() || !d.signerTitle.trim()) && !noSingleSignerTypes.includes(d.type)) {
    findings.push({
      severity: 'warning',
      category: 'ผู้ลงนาม',
      issue: 'ข้อมูลชื่อหรือตำแหน่งผู้ลงนามยังไม่ครบถ้วน',
      suggestion: 'ตรวจสอบชื่อ–นามสกุลและตำแหน่งผู้ลงนามให้ถูกต้องก่อนเสนอเซ็น',
    });
  }
  if (/\[[^\[\]\n]{1,60}\]|\.{5,}|xxx,xxx/i.test(fullText)) {
    findings.push({
      severity: 'warning',
      category: 'ความครบถ้วน',
      issue: 'พบช่องว่างหรือข้อความตัวอย่าง (เช่น [...], ....., xxx,xxx) ที่ยังไม่ได้กรอกข้อมูลจริง',
      suggestion: 'เติมข้อมูลจริงให้ครบทุกช่องก่อนส่งออกเอกสาร',
    });
  }
  const tripleSpaceMatch = fullText.match(/[^\s]\s{3,}[^\s]/);
  if (tripleSpaceMatch) {
    findings.push({
      severity: 'suggestion',
      category: 'รูปแบบการพิมพ์',
      excerpt: tripleSpaceMatch[0],
      issue: 'พบการเคาะเว้นวรรคติดกันหลายครั้งในเนื้อหา',
      suggestion: 'ลดช่องว่างเกินจำเป็นให้เหลือ 1 เคาะเพื่อให้การจัดหน้า A4 สวยงาม',
      findText: tripleSpaceMatch[0],
      replaceText: tripleSpaceMatch[0].replace(/\s{3,}/g, ' '),
    });
  }
  if (/(ครับ|ค่ะ|นะคะ|นะครับ|จ้า|ฮะ)/.test(fullText)) {
    findings.push({
      severity: 'warning',
      category: 'ภาษาหนังสือราชการ',
      issue: 'พบคำลงท้ายภาษาพูดในเนื้อหาหนังสือราชการ',
      suggestion: 'ปรับเป็นภาษาราชการทางการ เช่น "จึงเรียนมาเพื่อโปรดพิจารณา"',
    });
  }
  if (/[0-9,]+(?:\.[0-9]{2})?\s*บาท/.test(fullText) && !fullText.includes('บาทถ้วน') && !fullText.includes('สตางค์')) {
    findings.push({
      severity: 'suggestion',
      category: 'ยอดเงินและตัวอักษร',
      issue: 'พบการระบุจำนวนเงินเป็นตัวเลข แต่ไม่พบคำอ่านตัวอักษร (...บาทถ้วน)',
      suggestion: 'ควรวงเล็บจำนวนเงินเป็นตัวอักษรกำกับหลังตัวเลขทุกครั้งเพื่อความชัดเจนทางบัญชี',
    });
  }
  return findings;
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
    const draft = DraftPayloadSchema.parse(await request.json());
    const offlineFindings = runOfflinePreChecks(draft);
    const apiKey = resolveGeminiKey();

    if (!apiKey) {
      const score = Math.max(50, 100 - offlineFindings.length * 10);
      return Response.json(
        {
          mode: 'offline' as const,
          overallScore: score,
          readiness:
            offlineFindings.some(f => f.severity === 'error')
              ? 'needs_review'
              : offlineFindings.length > 0
                ? 'minor_fixes'
                : 'ready',
          summary:
            offlineFindings.length === 0
              ? 'ผ่านการตรวจทานเบื้องต้นในเครื่องแล้ว (ตั้งค่า Gemini API Key ในหน้าจัดซื้อจัดจ้าง → นำเข้าด้วย AI เพื่อเปิดโหมด AI เต็มรูปแบบ)'
              : `ตรวจทานเบื้องต้นในเครื่องพบ ${offlineFindings.length} จุดที่ควรตรวจสอบ (ตั้งค่า Gemini API Key เพื่อตรวจภาษาและตัวเลขเชิงลึกด้วย AI)`,
          findings: offlineFindings,
          checkedAt: new Date().toISOString(),
        },
        {headers: PRIVATE_HEADERS},
      );
    }

    const prompt = `คุณคือผู้เชี่ยวชาญงานสารบรรณและนิติกรของเทศบาลในประเทศไทย หน้าที่ของคุณคือตรวจทานร่างหนังสือราชการก่อนเสนอผู้บริหารลงนาม
ให้ตรวจสอบ 5 ประเด็นอย่างละเอียด:
1. คำสะกดผิด พิมพ์ตกหล่น หรือใช้คำซ้ำ
2. ภาษาหนังสือราชการตามระเบียบสำนักนายกรัฐมนตรีว่าด้วยงานสารบรรณ (ความสุภาพ กระชับ ชัดเจน ไม่ใช้ภาษาพูด)
3. ความสอดคล้องของวันที่ พ.ศ. และเลขที่หนังสือ
4. ความถูกต้องของยอดเงินตัวเลขกับตัวอักษรในวงเล็บ (...บาทถ้วน / สตางค์) ถ้ามีการระบุจำนวนเงิน
5. ความครบถ้วนของสาระสำคัญ ข้อเสนอเพื่อพิจารณา และผู้ลงนาม

ตอบกลับเป็น JSON Object เท่านั้น (ห้ามมีข้อความอื่นนอก JSON) ตามโครงสร้างนี้:
{
  "overallScore": 0-100,
  "readiness": "ready" | "minor_fixes" | "needs_review",
  "summary": "สรุปภาพรวมสั้นกระชับ 1-2 ประโยคเป็นภาษาไทย",
  "findings": [
    {
      "severity": "error" | "warning" | "suggestion",
      "category": "คำสะกด" | "ภาษาราชการ" | "วันที่/เลขที่" | "ตัวเลข/ยอดเงิน" | "ความครบถ้วน",
      "excerpt": "ข้อความสั้นๆ ที่พบปัญหา (ถ้ามี)",
      "issue": "อธิบายปัญหาที่พบ",
      "suggestion": "คำแนะนำหรือข้อความที่ควรแก้เป็น",
      "findText": "คำหรือวลีที่ผิดแบบคัดลอกตรงตัวอักษรจากร่างเอกสาร (ใส่เฉพาะกรณีแก้แทนที่ได้ทันที)",
      "replaceText": "คำหรือวลีที่ถูกต้องสำหรับแทนที่ findText แบบตรงจุด (ต้องไม่เป็นค่าว่างหากใส่ findText)"
    }
  ]
}
ข้อสำคัญสำหรับ findText และ replaceText:
- หากพบคำสะกดผิด พิมพ์ตกหล่น คำซ้ำ เว้นวรรคเกิน หรือภาษาราชการที่แก้แทนที่ได้ทันที ให้ระบุ findText แบบตรงตัวอักษรทุกตัวจากข้อมูลร่างเอกสาร เพื่อให้ผู้ใช้กดปุ่มแก้ไขอัตโนมัติใน 1 คลิกได้
- หากเป็นข้อเสนอแนะเชิงข้อมูลที่ขาดหาย (เช่น ยังไม่ระบุวันที่/ผู้ลงนาม) ไม่ต้องใส่ findText และ replaceText
หากเอกสารดีครบถ้วนแล้วให้ findings เป็น [] และ overallScore 95-100

ข้อมูลร่างหนังสือที่ต้องตรวจทาน:
${JSON.stringify(draft, null, 2)}`;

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

    const parsed = AiResultSchema.parse(extractJsonObject(rawText));
    return Response.json(
      {
        mode: 'ai' as const,
        model: DEFAULT_MODEL,
        ...parsed,
        checkedAt: new Date().toISOString(),
      },
      {headers: PRIVATE_HEADERS},
    );
  } catch (e) {
    return Response.json(
      {error: e instanceof Error ? e.message : 'ตรวจทานเอกสารด้วย AI ไม่สำเร็จ'},
      {status: 400, headers: PRIVATE_HEADERS},
    );
  }
}
