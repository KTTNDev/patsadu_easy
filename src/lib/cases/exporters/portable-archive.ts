import {z} from 'zod';
import {documentSchema, type Draft, type SavedDraft} from '../../document';
import {CaseBlueprintSchema, CaseFolderSchema} from '../schema';
import type {CaseBlueprint, CaseFolder} from '../types';

export const PortableCaseArchiveSchema = z.object({
  format: z.literal('sarabun-case-portable'),
  schemaVersion: z.literal(2),
  exportedAt: z.string().min(1),
  folder: CaseFolderSchema,
  coreDrafts: z.record(z.string(), documentSchema).default({}),
  blueprints: z.array(CaseBlueprintSchema).default([]),
});

export type PortableCaseArchive = z.infer<typeof PortableCaseArchiveSchema>;

export function sanitizeCaseFileName(name: string, fallback = 'case-folder'): string {
  const cleaned = name
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return cleaned || fallback;
}

export function exportPortableCaseArchive(
  folder: CaseFolder,
  options: {
    draftsById?: ReadonlyMap<string, SavedDraft | Draft>;
    blueprints?: CaseBlueprint[];
  } = {},
): {archive: PortableCaseArchive; json: string; bytes: Buffer; fileName: string} {
  const coreDrafts: Record<string, Draft> = {};
  if (options.draftsById) {
    for (const item of folder.items) {
      if (item.kind === 'CORE_DOCUMENT') {
        const d = options.draftsById.get(item.documentId);
        if (d) {
          coreDrafts[item.documentId] = documentSchema.parse(d);
        }
      }
    }
  }

  const archive = PortableCaseArchiveSchema.parse({
    format: 'sarabun-case-portable',
    schemaVersion: 2,
    exportedAt: new Date().toISOString(),
    folder: CaseFolderSchema.parse(folder),
    coreDrafts,
    blueprints: options.blueprints ?? [],
  });
  const json = JSON.stringify(archive, null, 2);
  const fileName = `${sanitizeCaseFileName(folder.title)}.sarabun-case.json`;
  return {
    archive,
    json,
    bytes: Buffer.from(json, 'utf8'),
    fileName,
  };
}

export function parsePortableCaseArchive(
  raw: string | unknown,
  options: {regenerateId?: boolean; suffixImportedName?: boolean} = {},
): PortableCaseArchive {
  const parsedRaw = typeof raw === 'string' ? (JSON.parse(raw) as unknown) : raw;
  const archive = PortableCaseArchiveSchema.parse(parsedRaw);
  const now = new Date().toISOString();

  if (!options.regenerateId && !options.suffixImportedName) {
    return archive;
  }

  return {
    ...archive,
    folder: {
      ...archive.folder,
      id: options.regenerateId ? globalThis.crypto.randomUUID() : archive.folder.id,
      title: options.suffixImportedName
        ? `${archive.folder.title} (นำเข้า)`.slice(0, 300)
        : archive.folder.title,
      updatedAt: now,
    },
  };
}
