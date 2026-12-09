import {z} from 'zod';
import {readDraft} from '@/lib/db';
import {template, type DocumentType} from '@/lib/templates';
import {renderWord} from '@/lib/word';
import {
  contentDisposition,
  exportFailure,
  guardExportRequest,
  PRIVATE_HEADERS,
  readExportJson,
} from '@/lib/procurement/exporters/api';
import {CaseFolderSchema} from '@/lib/cases/schema';
import {resolveCaseTokensForDraft} from '@/lib/cases/resolver';
import {renderRoadmapChecklistDocx} from '@/lib/cases/roadmap';
import {sanitizeCaseFileName} from '@/lib/cases/exporters/portable-archive';
import {
  buildQuickBlankCoreDraft,
  ensureCasesMigrated,
  loadCoreDraftsForFolder,
  resolveLinkedSummariesForFolder,
} from '@/lib/cases/server-context';

export const runtime = 'nodejs';

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const CoreTemplateSchema = z.enum([
  'external',
  'internal',
  'memorandum',
  'stamp',
  'stamped',
  'order',
  'regulation',
  'rule',
  'announcement',
  'statement',
  'news',
  'certificate',
  'minutes',
  'other',
  'blank',
  'tor',
  'plan',
]);

const BlankWordRequestSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('blank').default('blank'),
    templateId: CoreTemplateSchema,
    title: z.string().optional(),
    highlightBlanks: z.boolean().default(true),
  }),
  z.object({
    mode: z.literal('single_doc'),
    folder: CaseFolderSchema,
    itemId: z.string().min(1),
    highlightBlanks: z.boolean().default(true),
  }),
  z.object({
    mode: z.literal('roadmap'),
    folder: CaseFolderSchema,
  }),
]);

export async function POST(request: Request) {
  try {
    await guardExportRequest(request);
    await ensureCasesMigrated();
    const raw = (await readExportJson(request)) as Record<string, unknown>;
    const normalized =
      raw && typeof raw === 'object' && !('mode' in raw) ? {...raw, mode: 'blank'} : raw;
    const input = BlankWordRequestSchema.parse(normalized);

    if (input.mode === 'roadmap') {
      const draftsById = loadCoreDraftsForFolder(input.folder);
      const linkedSummaries = resolveLinkedSummariesForFolder(input.folder);
      const docxBuf = await renderRoadmapChecklistDocx(input.folder, draftsById, linkedSummaries);
      const fileName = `00_ลายแทง_${sanitizeCaseFileName(input.folder.title, 'roadmap')}.docx`;
      return new Response(new Uint8Array(docxBuf), {
        status: 200,
        headers: {
          ...PRIVATE_HEADERS,
          'Content-Type': DOCX_MIME,
          'Content-Disposition': contentDisposition(fileName),
        },
      });
    }

    if (input.mode === 'single_doc') {
      const item = input.folder.items.find(i => i.id === input.itemId);
      if (!item || item.kind !== 'CORE_DOCUMENT') {
        return Response.json(
          {error: 'ไม่พบเอกสารในระบบ Core ที่ต้องการส่งออกเป็น Word'},
          {status: 404, headers: PRIVATE_HEADERS},
        );
      }
      const rawDraft = readDraft(item.documentId);
      const draftsById = loadCoreDraftsForFolder(input.folder);
      const linkedSummaries = resolveLinkedSummariesForFolder(input.folder);
      const resolvedDraft = resolveCaseTokensForDraft(rawDraft, input.folder, draftsById, {
        highlightBlanks: input.highlightBlanks,
        linkedSummaries,
      });
      const docxBuf = await renderWord(resolvedDraft, {highlightBlanks: input.highlightBlanks});
      const fileName = `${sanitizeCaseFileName(resolvedDraft.subject || template(rawDraft.type).name, rawDraft.type)}.docx`;
      return new Response(new Uint8Array(docxBuf), {
        status: 200,
        headers: {
          ...PRIVATE_HEADERS,
          'Content-Type': DOCX_MIME,
          'Content-Disposition': contentDisposition(fileName),
        },
      });
    }

    const blankDraft = buildQuickBlankCoreDraft(input.templateId as DocumentType, {
      title: input.title,
      highlightBlanks: input.highlightBlanks,
    });
    const docxBuf = await renderWord(blankDraft, {highlightBlanks: input.highlightBlanks});
    const tpl = template(input.templateId as DocumentType);
    const label = input.title?.trim() || `ฟอร์มเปล่า_${tpl.name}`;
    const fileName = `${sanitizeCaseFileName(label, 'blank-form')}.docx`;

    return new Response(new Uint8Array(docxBuf), {
      status: 200,
      headers: {
        ...PRIVATE_HEADERS,
        'Content-Type': DOCX_MIME,
        'Content-Disposition': contentDisposition(fileName),
      },
    });
  } catch (e) {
    return exportFailure(e);
  }
}
