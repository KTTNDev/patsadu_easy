import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {requireUser} from '@/lib/auth';
import {readDraft, writeDraft} from '@/lib/db';
import {documentSchema, newDraft, today, type SavedDraft} from '@/lib/document';
import {driveStatus} from '@/lib/drive';
import {template, type DocumentType} from '@/lib/templates';
import {
  exportFailure,
  guardExportRequest,
  limitedBody,
  PRIVATE_HEADERS,
  readExportJson,
} from '@/lib/procurement/exporters/api';
import {
  cloneCaseFolderSafely,
  instantiateCaseFolderFromBlueprint,
  saveAsBlueprint,
} from '@/lib/cases/blueprint';
import {CaseConflictError} from '@/lib/cases/repository';
import {CaseFolderSchema} from '@/lib/cases/schema';
import {
  ensureCasesMigrated,
  loadAllCoreDraftsMap,
  loadCrossModuleContext,
  readCoreOrganizationDefaults,
  resolveLinkedSummariesForFolder,
  saveCaseAttachmentToCore,
  sqliteCaseRepository,
} from '@/lib/cases/server-context';
import type {CoreDocumentItem, LinkedModuleSummary} from '@/lib/cases/types';

export const runtime = 'nodejs';

const DocumentTypeSchema = z.enum([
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

function buildDomainPayload() {
  const record = sqliteCaseRepository.load();
  const orgDefaults = readCoreOrganizationDefaults();
  const allDraftsMap = loadAllCoreDraftsMap();
  const cross = loadCrossModuleContext();
  const linkedSummariesByFolder: Record<string, Record<string, LinkedModuleSummary>> = {};

  const draftsById: Record<string, SavedDraft> = {};
  for (const [id, draft] of allDraftsMap.entries()) {
    draftsById[id] = draft;
  }

  for (const folder of record.data.folders) {
    const map = resolveLinkedSummariesForFolder(folder, cross.sources);
    linkedSummariesByFolder[folder.id] = Object.fromEntries(map.entries());
  }

  const availableCoreDrafts = [...allDraftsMap.values()].map(d => ({
    id: d.id,
    type: d.type,
    typeName: template(d.type).name,
    subject: d.subject || '(ไม่มีชื่อเรื่อง)',
    number: d.number,
    date: d.date,
    status: d.status,
    updatedAt: d.updatedAt,
    caseId: d.caseFolderSource?.caseId,
    folderName: d.caseFolderSource?.folderName || '',
  }));

  return {
    record,
    orgDefaults,
    draftsById,
    availableCoreDrafts,
    linkedSummariesByFolder,
    availableProcurement: cross.availableProcurement,
    availableRequisitions: cross.availableRequisitions,
    availableAssetLoans: cross.availableAssetLoans,
    availableLegalDocs: cross.availableLegalDocs,
    drive: driveStatus(),
  };
}

export async function GET() {
  try {
    await requireUser();
  } catch {
    return Response.json({error: 'กรุณาเข้าสู่ระบบใหม่'}, {status: 401, headers: PRIVATE_HEADERS});
  }
  try {
    await ensureCasesMigrated();
    return Response.json(buildDomainPayload(), {headers: PRIVATE_HEADERS});
  } catch (e) {
    return Response.json(
      {error: e instanceof Error ? e.message : 'โหลดข้อมูลแฟ้มงานสารบรรณไม่สำเร็จ'},
      {status: 500, headers: PRIVATE_HEADERS},
    );
  }
}

const ActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('upsertFolder'),
    expectedVersion: z.number().int().nonnegative().optional(),
    folder: CaseFolderSchema,
  }),
  z.object({
    action: z.literal('renameFolder'),
    expectedVersion: z.number().int().nonnegative().optional(),
    folderId: z.string().min(1),
    title: z.string().trim().min(1, 'กรุณาระบุชื่อแฟ้ม').max(300),
  }),
  z.object({
    action: z.literal('cloneCoreDocToFolder'),
    expectedVersion: z.number().int().nonnegative().optional(),
    folderId: z.string().min(1),
    stageId: z.string().min(1),
    sourceDocumentId: z.string().min(1),
    subject: z.string().trim().max(300).optional(),
    clearRegistration: z.boolean().default(true),
    copies: z.number().int().min(1).max(10).default(1),
  }),
  z.object({
    action: z.literal('deleteFolder'),
    expectedVersion: z.number().int().nonnegative().optional(),
    folderId: z.string().min(1),
  }),
  z.object({
    action: z.literal('createCoreDocInFolder'),
    expectedVersion: z.number().int().nonnegative().optional(),
    folderId: z.string().min(1),
    stageId: z.string().min(1),
    templateId: DocumentTypeSchema,
    subject: z.string().optional(),
    copies: z.number().int().min(1).max(10).default(1),
  }),
  z.object({
    action: z.literal('attachCoreDoc'),
    expectedVersion: z.number().int().nonnegative().optional(),
    folderId: z.string().min(1),
    stageId: z.string().min(1),
    documentId: z.string().min(1),
    copies: z.number().int().min(1).max(10).default(1),
  }),
  z.object({
    action: z.literal('saveBlueprint'),
    expectedVersion: z.number().int().nonnegative().optional(),
    folderId: z.string().min(1),
    name: z.string().optional(),
    description: z.string().optional(),
    clearVariableValues: z.boolean().default(true),
  }),
  z.object({
    action: z.literal('deleteBlueprint'),
    expectedVersion: z.number().int().nonnegative().optional(),
    blueprintId: z.string().min(1),
  }),
  z.object({
    action: z.literal('instantiateBlueprint'),
    expectedVersion: z.number().int().nonnegative().optional(),
    blueprintId: z.string().min(1),
    title: z.string().trim().min(1),
    fiscalYearBE: z.number().int().min(2400).max(2742),
  }),
  z.object({
    action: z.literal('safeClone'),
    expectedVersion: z.number().int().nonnegative().optional(),
    folderId: z.string().min(1),
    title: z.string().optional(),
    fiscalYearBE: z.number().int().min(2400).max(2742).optional(),
  }),
]);

export async function POST(request: Request) {
  try {
    await guardExportRequest(request);
    await ensureCasesMigrated();

    const contentType = request.headers.get('content-type') || '';
    if (contentType.includes('multipart/form-data')) {
      const body = await limitedBody(request, 26 * 1024 * 1024);
      const form = await new Request(request.url, {
        method: 'POST',
        headers: {'Content-Type': contentType},
        body: new Uint8Array(body),
      }).formData();
      const file = form.get('file');
      if (!(file instanceof File)) {
        return Response.json(
          {error: 'กรุณาเลือกไฟล์ PDF, Word (.docx) หรือรูปภาพ'},
          {status: 400, headers: PRIVATE_HEADERS},
        );
      }
      const saved = await saveCaseAttachmentToCore(file);
      return Response.json(saved, {headers: PRIVATE_HEADERS});
    }

    const cmd = ActionSchema.parse(await readExportJson(request));

    if ('expectedVersion' in cmd && cmd.expectedVersion !== undefined) {
      const current = sqliteCaseRepository.load();
      if (current.version !== cmd.expectedVersion) {
        throw new CaseConflictError();
      }
    }

    let createdId: string | undefined;
    let createdDocument: SavedDraft | undefined;

    switch (cmd.action) {
      case 'upsertFolder': {
        const nextFolder = {...cmd.folder, updatedAt: new Date().toISOString()};
        sqliteCaseRepository.upsertFolder(nextFolder);
        createdId = nextFolder.id;
        break;
      }
      case 'renameFolder': {
        const current = sqliteCaseRepository.load();
        const folder = current.data.folders.find(f => f.id === cmd.folderId);
        if (!folder) throw new Error('ไม่พบแฟ้มงานที่ระบุ');
        const nextTitle = cmd.title.trim();
        const updatedFolder = {
          ...folder,
          title: nextTitle,
          updatedAt: new Date().toISOString(),
        };
        sqliteCaseRepository.upsertFolder(updatedFolder);
        // Sync folderName metadata on linked Core drafts so Core Editor back-links stay accurate.
        for (const item of folder.items) {
          if (item.kind !== 'CORE_DOCUMENT') continue;
          try {
            const existingDraft = readDraft(item.documentId);
            if (existingDraft.caseFolderSource?.caseId === folder.id) {
              writeDraft(
                {
                  ...existingDraft,
                  caseFolderSource: {
                    ...existingDraft.caseFolderSource,
                    folderName: nextTitle,
                  },
                },
                existingDraft.id,
                existingDraft.version,
              );
            }
          } catch {
            // Skip missing/unreadable drafts without blocking the folder rename.
          }
        }
        createdId = updatedFolder.id;
        break;
      }
      case 'cloneCoreDocToFolder': {
        const current = sqliteCaseRepository.load();
        const folder = current.data.folders.find(f => f.id === cmd.folderId);
        if (!folder) throw new Error('ไม่พบแฟ้มงานที่ระบุ');
        const sourceDraft = readDraft(cmd.sourceDocumentId);
        const itemId = `item-${randomUUID().slice(0, 8)}`;
        const clonedSubject =
          cmd.subject?.trim() || sourceDraft.subject?.trim() || template(sourceDraft.type).name;
        const {
          id: _oldId,
          version: _oldVer,
          createdAt: _oldCreated,
          updatedAt: _oldUpdated,
          driveFileId: _oldDrive,
          syncedVersion: _oldSynced,
          signedScanCount: _oldScans,
          ...rawDraftFields
        } = sourceDraft;
        const clonedPayload = documentSchema.parse({
          ...rawDraftFields,
          subject: clonedSubject,
          status: 'draft',
          ...(cmd.clearRegistration ? {number: '', date: today()} : {}),
          caseFolderSource: {
            caseId: folder.id,
            itemId,
            stageId: cmd.stageId,
            folderName: folder.title,
            docLabel: clonedSubject,
          },
        });
        const saved = writeDraft(clonedPayload);
        const stageItems = folder.items.filter(i => i.stageId === cmd.stageId);
        const newItem: CoreDocumentItem = {
          id: itemId,
          stageId: cmd.stageId,
          order: stageItems.length,
          kind: 'CORE_DOCUMENT',
          documentId: saved.id,
          copies: cmd.copies,
        };
        sqliteCaseRepository.upsertFolder({
          ...folder,
          items: [...folder.items, newItem],
          updatedAt: new Date().toISOString(),
        });
        createdId = itemId;
        createdDocument = saved;
        break;
      }
      case 'deleteFolder': {
        sqliteCaseRepository.deleteFolder(cmd.folderId);
        break;
      }
      case 'createCoreDocInFolder': {
        const current = sqliteCaseRepository.load();
        const folder = current.data.folders.find(f => f.id === cmd.folderId);
        if (!folder) throw new Error('ไม่พบแฟ้มงานที่ระบุ');
        const org = readCoreOrganizationDefaults();
        const tpl = template(cmd.templateId as DocumentType);
        const itemId = `item-${randomUUID().slice(0, 8)}`;
        const base = newDraft(cmd.templateId as DocumentType);
        const subject = cmd.subject?.trim() || `${tpl.name} (${folder.title})`;
        const draftPayload = documentSchema.parse({
          ...base,
          type: cmd.templateId,
          subject,
          organization: org.name,
          department: org.department,
          address: org.address,
          phone: org.phone,
          signer: org.signerName,
          position: org.signerPosition,
          caseFolderSource: {
            caseId: folder.id,
            itemId,
            stageId: cmd.stageId,
            folderName: folder.title,
            docLabel: subject,
          },
        });
        const saved = writeDraft(draftPayload);
        const stageItems = folder.items.filter(i => i.stageId === cmd.stageId);
        const newItem: CoreDocumentItem = {
          id: itemId,
          stageId: cmd.stageId,
          order: stageItems.length,
          kind: 'CORE_DOCUMENT',
          documentId: saved.id,
          copies: cmd.copies,
        };
        sqliteCaseRepository.upsertFolder({
          ...folder,
          items: [...folder.items, newItem],
          updatedAt: new Date().toISOString(),
        });
        createdId = itemId;
        createdDocument = saved;
        break;
      }
      case 'attachCoreDoc': {
        const current = sqliteCaseRepository.load();
        const folder = current.data.folders.find(f => f.id === cmd.folderId);
        if (!folder) throw new Error('ไม่พบแฟ้มงานที่ระบุ');
        const existingDraft = readDraft(cmd.documentId);
        const itemId = `item-${randomUUID().slice(0, 8)}`;
        const updatedDraft = writeDraft(
          {
            ...existingDraft,
            caseFolderSource: {
              caseId: folder.id,
              itemId,
              stageId: cmd.stageId,
              folderName: folder.title,
              docLabel: existingDraft.subject || template(existingDraft.type).name,
            },
          },
          existingDraft.id,
          existingDraft.version,
        );
        sqliteCaseRepository.attachCoreDocument(folder.id, cmd.stageId, updatedDraft.id, {
          itemId,
          copies: cmd.copies,
        });
        createdId = itemId;
        createdDocument = updatedDraft;
        break;
      }
      case 'saveBlueprint': {
        const current = sqliteCaseRepository.load();
        const folder = current.data.folders.find(f => f.id === cmd.folderId);
        if (!folder) throw new Error('ไม่พบแฟ้มงานต้นฉบับสำหรับบันทึกเป็นแม่แบบ');
        const draftsMap = loadAllCoreDraftsMap();
        const bp = saveAsBlueprint(folder, draftsMap, {
          title: cmd.name,
          description: cmd.description,
          clearVariableValues: cmd.clearVariableValues,
        });
        sqliteCaseRepository.upsertBlueprint(bp);
        createdId = bp.id;
        break;
      }
      case 'deleteBlueprint': {
        sqliteCaseRepository.deleteBlueprint(cmd.blueprintId);
        break;
      }
      case 'instantiateBlueprint': {
        const current = sqliteCaseRepository.load();
        const bp = current.data.blueprints.find(b => b.id === cmd.blueprintId);
        if (!bp) throw new Error('ไม่พบแม่แบบแฟ้มงานที่เลือก');
        const created = instantiateCaseFolderFromBlueprint(
          bp,
          draft => writeDraft(draft),
          {title: cmd.title, fiscalYearBE: cmd.fiscalYearBE},
        );
        sqliteCaseRepository.upsertFolder(created.folder);
        createdId = created.folder.id;
        break;
      }
      case 'safeClone': {
        const current = sqliteCaseRepository.load();
        const source = current.data.folders.find(f => f.id === cmd.folderId);
        if (!source) throw new Error('ไม่พบแฟ้มงานต้นฉบับสำหรับคัดลอก');
        const draftsMap = loadAllCoreDraftsMap();
        const cloned = cloneCaseFolderSafely(
          source,
          draftsMap,
          draft => writeDraft(draft),
          {
            title: cmd.title,
            fiscalYearBE: cmd.fiscalYearBE,
          },
        );
        sqliteCaseRepository.upsertFolder(cloned.folder);
        createdId = cloned.folder.id;
        break;
      }
    }

    return Response.json(
      {...buildDomainPayload(), createdId, createdDocument},
      {headers: PRIVATE_HEADERS},
    );
  } catch (e) {
    if (e instanceof CaseConflictError) {
      return Response.json({error: e.message}, {status: 409, headers: PRIVATE_HEADERS});
    }
    return exportFailure(e);
  }
}
