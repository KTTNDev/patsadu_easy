import {z} from 'zod';
import {createProcurementExternalAttachment} from '@/lib/attachments';
import {getSetting, setSetting} from '@/lib/db';
import {
  exportFailure,
  guardExportRequest,
  limitedBody,
  PRIVATE_HEADERS,
  readExportJson,
} from '@/lib/procurement/exporters/api';
import {
  AiExtractedProcurementSchema,
  PROCUREMENT_EXTRACTION_PROMPT,
} from '@/lib/procurement/ai-extract';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SETTING_KEY = 'gemini_api_key';
const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const ALLOWED_MIME = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);

function resolveApiKey(overrideKey?: string | null): {key: string; source: 'request' | 'db' | 'env' | 'none'} {
  const reqKey = overrideKey?.trim();
  if (reqKey) return {key: reqKey, source: 'request'};
  const dbKey = getSetting(SETTING_KEY)?.trim();
  if (dbKey) return {key: dbKey, source: 'db'};
  const envKey = process.env.GEMINI_API_KEY?.trim();
  if (envKey) return {key: envKey, source: 'env'};
  return {key: '', source: 'none'};
}

function guessMimeType(file: File): string {
  if (file.type && ALLOWED_MIME.has(file.type)) return file.type;
  const lower = (file.name || '').toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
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

export async function GET(request: Request) {
  try {
    await guardExportRequest(request);
    const resolved = resolveApiKey();
    return Response.json(
      {
        hasSavedKey: Boolean(resolved.key),
        source: resolved.source,
        defaultModel: DEFAULT_MODEL,
      },
      {headers: PRIVATE_HEADERS},
    );
  } catch (e) {
    return exportFailure(e);
  }
}

const SaveKeySchema = z.object({
  action: z.literal('saveKey'),
  apiKey: z.string().max(500),
});

export async function POST(request: Request) {
  try {
    await guardExportRequest(request);
    const contentType = request.headers.get('content-type') || '';

    // JSON action: save or clear Gemini API key in local SQLite settings
    if (contentType.includes('application/json')) {
      const cmd = SaveKeySchema.parse(await readExportJson(request));
      setSetting(SETTING_KEY, cmd.apiKey.trim());
      const resolved = resolveApiKey();
      return Response.json(
        {
          ok: true,
          hasSavedKey: Boolean(resolved.key),
          source: resolved.source,
        },
        {headers: PRIVATE_HEADERS},
      );
    }

    if (!contentType.includes('multipart/form-data')) {
      return Response.json(
        {error: 'กรุณาส่งไฟล์ในรูปแบบ multipart/form-data'},
        {status: 400, headers: PRIVATE_HEADERS},
      );
    }

    const rawBody = await limitedBody(request, 26 * 1024 * 1024);
    const form = await new Request(request.url, {
      method: 'POST',
      headers: {'Content-Type': contentType},
      body: new Uint8Array(rawBody),
    }).formData();

    const overrideKey = typeof form.get('apiKey') === 'string' ? String(form.get('apiKey')) : '';
    const saveKeyFlag = form.get('saveKey') === '1';
    const resolved = resolveApiKey(overrideKey);
    if (!resolved.key) {
      return Response.json(
        {error: 'ยังไม่ได้ตั้งค่า Gemini API Key กรุณาระบุคีย์ก่อนใช้งาน'},
        {status: 400, headers: PRIVATE_HEADERS},
      );
    }
    if (overrideKey.trim() && saveKeyFlag) {
      setSetting(SETTING_KEY, overrideKey.trim());
    }

    const rawModel = typeof form.get('model') === 'string' ? String(form.get('model')).trim() : '';
    const model = /^[a-z0-9._-]+$/i.test(rawModel) ? rawModel : DEFAULT_MODEL;
    const extraPrompt =
      typeof form.get('prompt') === 'string' ? String(form.get('prompt')).trim().slice(0, 2000) : '';

    const files = form.getAll('files[]').filter((f): f is File => f instanceof File);
    if (files.length === 0 || files.length > 8) {
      return Response.json(
        {error: 'กรุณาแนบไฟล์ PDF หรือรูปภาพ 1–8 ไฟล์'},
        {status: 400, headers: PRIVATE_HEADERS},
      );
    }

    // 1. Save attachments to Core store + prepare inline_data parts for Gemini
    const uploadedFiles = [];
    const parts: Array<{text?: string; inline_data?: {mime_type: string; data: string}}> = [
      {
        text: [
          PROCUREMENT_EXTRACTION_PROMPT,
          `รายชื่อไฟล์ที่แนบตามลำดับ fileIndex:\n${files.map((f, i) => `- fileIndex ${i}: ${f.name}`).join('\n')}`,
          extraPrompt ? `คำแนะนำเพิ่มเติมจากผู้ใช้: ${extraPrompt}` : '',
        ]
          .filter(Boolean)
          .join('\n\n'),
      },
    ];

    for (const file of files) {
      const mimeType = guessMimeType(file);
      const buf = Buffer.from(await file.arrayBuffer());
      const savedAtt = await createProcurementExternalAttachment(file);
      uploadedFiles.push(savedAtt);
      parts.push({
        inline_data: {
          mime_type: mimeType,
          data: buf.toString('base64'),
        },
      });
    }

    // 2. Call Gemini Multimodal API with JSON output
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const geminiRes = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': resolved.key,
      },
      body: JSON.stringify({
        contents: [{role: 'user', parts}],
        generationConfig: {
          temperature: 0.1,
          maxOutputTokens: 8192,
          responseMimeType: 'application/json',
        },
      }),
      signal: AbortSignal.timeout(90000),
    });

    if (!geminiRes.ok) {
      const status = geminiRes.status;
      if ([400, 401, 403].includes(status)) {
        return Response.json(
          {error: 'Gemini API Key ไม่ถูกต้องหรือไม่มีสิทธิ์เข้าถึงโมเดล กรุณาตรวจสอบคีย์ใน Google AI Studio'},
          {status: 400, headers: PRIVATE_HEADERS},
        );
      }
      if (status === 429) {
        return Response.json(
          {error: 'โควตา Gemini API เต็มชั่วคราว กรุณารอสักครู่แล้วลองใหม่'},
          {status: 429, headers: PRIVATE_HEADERS},
        );
      }
      return Response.json(
        {error: `เรียก Gemini API ไม่สำเร็จ (HTTP ${status})`},
        {status: 502, headers: PRIVATE_HEADERS},
      );
    }

    const geminiJson = (await geminiRes.json()) as {
      candidates?: Array<{
        content?: {parts?: Array<{text?: string; thought?: boolean}>};
      }>;
    };
    const rawText = (geminiJson.candidates?.[0]?.content?.parts ?? [])
      .filter(p => !p.thought && typeof p.text === 'string')
      .map(p => p.text)
      .join('')
      .trim();

    if (!rawText) {
      return Response.json(
        {error: 'AI ไม่สามารถอ่านข้อมูลจากไฟล์ที่แนบได้ กรุณาลองไฟล์ที่ชัดเจนขึ้น'},
        {status: 422, headers: PRIVATE_HEADERS},
      );
    }

    const extracted = AiExtractedProcurementSchema.parse(extractJsonObject(rawText));

    return Response.json(
      {
        extracted,
        uploadedFiles,
        model,
      },
      {headers: PRIVATE_HEADERS},
    );
  } catch (e) {
    return exportFailure(e);
  }
}
