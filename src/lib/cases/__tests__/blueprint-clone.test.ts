import {describe, expect, it} from 'vitest';
import {documentSchema, newDraft, type Draft, type SavedDraft} from '../../document';
import {
  cloneCaseFolderSafely,
  instantiateCaseFolderFromBlueprint,
  saveAsBlueprint,
} from '../blueprint';
import type {CaseFolder} from '../types';

function makeSavedDraft(id: string, overrides: Partial<SavedDraft>): SavedDraft {
  const base = documentSchema.parse({...newDraft(overrides.type ?? 'internal'), ...overrides});
  return {
    ...base,
    id,
    version: 2,
    createdAt: '2026-06-01T00:00:00.000Z',
    updatedAt: '2026-06-01T00:00:00.000Z',
    driveFileId: null,
    syncedVersion: null,
    signedScanCount: 0,
    ...overrides,
  };
}

describe('Core-Native Blueprint & Safe Clone', () => {
  it('scrubs official numbers, dates, attachments, external overrides, and remaps @ref IDs to fresh Core drafts', () => {
    const doc1 = makeSavedDraft('orig-doc-1', {
      type: 'internal',
      subject: 'ขออนุมัติโครงการ {{var.projectName}}',
      number: 'ภก ๕๒๘๐๖/๐๕๕',
      date: '2026-06-10',
      status: 'reviewed',
      attachmentFiles: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          name: 'signed.pdf',
          description: 'ฉบับลงนามแล้ว',
          quantity: 1,
          unit: 'ฉบับ',
          pages: 2,
          bytes: 1024,
          originalAvailable: true,
          showNameInDocument: true,
        },
      ],
    });
    const doc2 = makeSavedDraft('orig-doc-2', {
      type: 'external',
      subject: 'ขอเชิญวิทยากร',
      number: 'ภก ๕๒๘๐๖/๐๕๖',
      date: '2026-06-12',
      reference: '{{ref:orig-doc-1:full}}',
      body: 'อ้างถึง {{ref:orig-doc-1:short}}',
    });

    const sourceFolder: CaseFolder = {
      id: 'orig-folder',
      title: 'โครงการอบรมปี 2569',
      fiscalYearBE: 2569,
      category: 'ฝึกอบรม',
      status: 'COMPLETED',
      description: '',
      variables: [{key: 'projectName', label: 'ชื่อโครงการ', value: 'อบรมปี 69', kind: 'text'}],
      stages: [{id: 'st-1', title: 'รอบที่ 1', order: 0}],
      items: [
        {
          id: 'item-1',
          stageId: 'st-1',
          order: 0,
          kind: 'CORE_DOCUMENT',
          documentId: 'orig-doc-1',
          copies: 2,
          externalOverrideAttachmentId: 'override-docx-1',
          externalOverrideNote: 'edited.docx',
        },
        {
          id: 'item-2',
          stageId: 'st-1',
          order: 1,
          kind: 'CORE_DOCUMENT',
          documentId: 'orig-doc-2',
          copies: 1,
        },
        {
          id: 'item-slot',
          stageId: 'st-1',
          order: 2,
          kind: 'EXTERNAL_FILE_SLOT',
          title: 'รายชื่อผู้เข้าอบรม',
          copies: 1,
          attachmentId: 'old-roster-pdf',
          binderBehavior: 'EMBED_UPLOADED_FILE',
        },
      ],
      createdAt: '2026-06-01T00:00:00.000Z',
      updatedAt: '2026-06-01T00:00:00.000Z',
    };

    const draftsById = new Map<string, SavedDraft>([
      [doc1.id, doc1],
      [doc2.id, doc2],
    ]);

    let seq = 1;
    const persistDraft = (d: Draft): SavedDraft => ({
      ...d,
      id: `cloned-core-${seq++}`,
      version: 1,
      createdAt: '2026-07-01T00:00:00.000Z',
      updatedAt: '2026-07-01T00:00:00.000Z',
      driveFileId: null,
      syncedVersion: null,
      signedScanCount: 0,
    });

    // 1. Safe Clone
    const cloned = cloneCaseFolderSafely(sourceFolder, draftsById, persistDraft, {
      title: 'โครงการอบรมปี 2570',
      fiscalYearBE: 2570,
    });

    expect(cloned.folder.id).not.toBe(sourceFolder.id);
    expect(cloned.folder.title).toBe('โครงการอบรมปี 2570');
    expect(cloned.folder.status).toBe('ACTIVE');
    expect(cloned.createdDrafts).toHaveLength(2);

    const cItem1 = cloned.folder.items[0];
    const cItem2 = cloned.folder.items[1];
    const cSlot = cloned.folder.items[2];

    expect(cItem1.kind).toBe('CORE_DOCUMENT');
    expect(cItem2.kind).toBe('CORE_DOCUMENT');
    if (cItem1.kind === 'CORE_DOCUMENT' && cItem2.kind === 'CORE_DOCUMENT') {
      expect(cItem1.documentId).not.toBe('orig-doc-1');
      expect(cItem1.externalOverrideAttachmentId).toBeUndefined();
      const newDoc1 = cloned.createdDrafts.find(d => d.id === cItem1.documentId)!;
      expect(newDoc1.number).toBe('');
      expect(newDoc1.date).toBe('');
      expect(newDoc1.status).toBe('draft');
      expect(newDoc1.attachmentFiles).toEqual([]);
      expect(newDoc1.caseFolderSource?.caseId).toBe(cloned.folder.id);

      // @ref inside doc2 must now point to newDoc1.id (NOT orig-doc-1!)
      const newDoc2 = cloned.createdDrafts.find(d => d.id === cItem2.documentId)!;
      expect(newDoc2.reference).toContain(`{{ref:${cItem1.documentId}:full}}`);
      expect(newDoc2.body).toContain(`{{ref:${cItem1.documentId}:short}}`);
      expect(newDoc2.body).not.toContain('orig-doc-1');
    }

    if (cSlot.kind === 'EXTERNAL_FILE_SLOT') {
      expect(cSlot.attachmentId).toBeUndefined();
      expect(cSlot.binderBehavior).toBe('PRINT_DIVIDER_CHECKLIST');
    }

    // 2. Save Blueprint & Instantiate
    const bp = saveAsBlueprint(sourceFolder, draftsById, {
      title: 'แม่แบบโครงการอบรม',
      clearVariableValues: true,
    });
    expect(bp.variables[0].value).toBe('');
    expect(bp.items).toHaveLength(3);

    const instantiated = instantiateCaseFolderFromBlueprint(bp, persistDraft, {
      title: 'โครงการอบรมปี 2571',
      fiscalYearBE: 2571,
    });
    expect(instantiated.folder.title).toBe('โครงการอบรมปี 2571');
    expect(instantiated.createdDrafts).toHaveLength(2);
    expect(instantiated.createdDrafts[0].number).toBe('');
    expect(instantiated.createdDrafts[0].date).toBe('');
    expect(instantiated.createdDrafts[0].attachmentFiles).toEqual([]);
  });
});
