import {z} from 'zod';
import {appendixSources} from '@/lib/appendix';
import {documentAssets} from '@/lib/assets';
import {readDraft} from '@/lib/db';
import {documentHtml} from '@/lib/render-document';
import {
  exportFailure,
  guardExportRequest,
  PRIVATE_HEADERS,
  readExportJson,
} from '@/lib/procurement/exporters/api';
import {CaseFolderSchema} from '@/lib/cases/schema';
import {
  ensureCasesMigrated,
  loadCoreDraftsForFolder,
  resolveLinkedSummariesForFolder,
} from '@/lib/cases/server-context';
import {validateCaseFolder} from '@/lib/cases/validator';

export const runtime = 'nodejs';

const PreviewRequestSchema = z.object({
  folder: CaseFolderSchema,
  itemId: z.string().min(1),
  highlightBlanks: z.boolean().default(true),
});

export async function POST(request: Request) {
  try {
    await guardExportRequest(request);
    await ensureCasesMigrated();
    const input = PreviewRequestSchema.parse(await readExportJson(request));
    const item = input.folder.items.find(i => i.id === input.itemId);
    if (!item || item.kind !== 'CORE_DOCUMENT') {
      return Response.json(
        {error: 'ไม่พบเอกสารในระบบ Core ตามรหัสที่ระบุ'},
        {status: 404, headers: PRIVATE_HEADERS},
      );
    }

    let draft;
    try {
      draft = readDraft(item.documentId);
    } catch {
      return Response.json(
        {error: 'เอกสารต้นฉบับอยู่ในถังขยะหรือถูกลบออกจากระบบ Core แล้ว'},
        {status: 404, headers: PRIVATE_HEADERS},
      );
    }

    const draftsById = loadCoreDraftsForFolder(input.folder);
    const linkedSummaries = resolveLinkedSummariesForFolder(input.folder);
    const html = documentHtml(draft, documentAssets(), appendixSources(draft), {
      caseContext: {
        folder: input.folder,
        draftsById,
        highlightBlanks: input.highlightBlanks,
        linkedSummaries,
      },
    });
    const validationIssues = validateCaseFolder(input.folder, {draftsById, linkedSummaries});

    return Response.json(
      {
        html,
        coreType: draft.type,
        title: draft.subject,
        documentId: draft.id,
        validationIssues,
        linkedSummaries: Object.fromEntries(linkedSummaries.entries()),
      },
      {headers: PRIVATE_HEADERS},
    );
  } catch (e) {
    return exportFailure(e);
  }
}
