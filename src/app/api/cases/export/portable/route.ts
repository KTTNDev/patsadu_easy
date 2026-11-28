import {z} from 'zod';
import {writeDraft} from '@/lib/db';
import {
  contentDisposition,
  exportFailure,
  guardExportRequest,
  PRIVATE_HEADERS,
  readExportJson,
} from '@/lib/procurement/exporters/api';
import {CaseFolderSchema} from '@/lib/cases/schema';
import {
  exportPortableCaseArchive,
  parsePortableCaseArchive,
} from '@/lib/cases/exporters/portable-archive';
import {
  ensureCasesMigrated,
  loadCoreDraftsForFolder,
  sqliteCaseRepository,
} from '@/lib/cases/server-context';

export const runtime = 'nodejs';

const ExportPortableSchema = z.object({
  folder: CaseFolderSchema,
  includeBlueprints: z.boolean().default(false),
});

export async function POST(request: Request) {
  try {
    await guardExportRequest(request);
    await ensureCasesMigrated();
    const input = ExportPortableSchema.parse(await readExportJson(request));
    const blueprints = input.includeBlueprints
      ? sqliteCaseRepository.load().data.blueprints
      : [];
    const draftsById = loadCoreDraftsForFolder(input.folder);
    const exported = exportPortableCaseArchive(input.folder, {draftsById, blueprints});
    return new Response(new Uint8Array(exported.bytes), {
      status: 200,
      headers: {
        ...PRIVATE_HEADERS,
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': contentDisposition(exported.fileName),
      },
    });
  } catch (e) {
    return exportFailure(e);
  }
}

const ImportPortableSchema = z.object({
  archive: z.union([z.string(), z.record(z.string(), z.unknown())]),
  regenerateId: z.boolean().default(true),
  suffixImportedName: z.boolean().default(true),
});

export async function PUT(request: Request) {
  try {
    await guardExportRequest(request);
    await ensureCasesMigrated();
    const input = ImportPortableSchema.parse(await readExportJson(request));
    const parsed = parsePortableCaseArchive(input.archive, {
      regenerateId: input.regenerateId,
      suffixImportedName: input.suffixImportedName,
    });

    // Materialize bundled Core drafts into Core's `documents` table and remap documentIds
    const docIdMap = new Map<string, string>();
    for (const [oldDocId, rawDraft] of Object.entries(parsed.coreDrafts)) {
      const saved = writeDraft({
        ...rawDraft,
        caseFolderSource: {
          caseId: parsed.folder.id,
          itemId: rawDraft.caseFolderSource?.itemId ?? oldDocId,
          stageId: rawDraft.caseFolderSource?.stageId,
          folderName: parsed.folder.title,
          docLabel: rawDraft.subject || rawDraft.caseFolderSource?.docLabel,
        },
      });
      docIdMap.set(oldDocId, saved.id);
    }

    const remappedFolder = {
      ...parsed.folder,
      items: parsed.folder.items.map(item => {
        if (item.kind !== 'CORE_DOCUMENT') return item;
        const mappedId = docIdMap.get(item.documentId);
        return mappedId ? {...item, documentId: mappedId} : item;
      }),
    };

    sqliteCaseRepository.upsertFolder(remappedFolder);
    for (const bp of parsed.blueprints) {
      sqliteCaseRepository.upsertBlueprint(bp);
    }
    const record = sqliteCaseRepository.load();
    return Response.json(
      {ok: true, importedFolderId: remappedFolder.id, folderName: remappedFolder.title, record},
      {headers: PRIVATE_HEADERS},
    );
  } catch (e) {
    return exportFailure(e);
  }
}
