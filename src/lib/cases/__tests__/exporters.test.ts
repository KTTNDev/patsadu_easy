import {describe, expect, it} from 'vitest';
import {documentSchema, newDraft, type SavedDraft} from '../../document';
import {
  exportPortableCaseArchive,
  parsePortableCaseArchive,
  sanitizeCaseFileName,
} from '../exporters/portable-archive';
import type {CaseFolder} from '../types';

function makeSavedDraft(id: string, subject: string): SavedDraft {
  const base = documentSchema.parse({
    ...newDraft('internal'),
    subject,
    number: 'ภก ๕๒๘๐๖/๐๐๑',
    date: '2026-06-15',
  });
  return {
    ...base,
    id,
    version: 1,
    createdAt: '2026-06-01T00:00:00.000Z',
    updatedAt: '2026-06-01T00:00:00.000Z',
    driveFileId: null,
    syncedVersion: null,
    signedScanCount: 0,
  };
}

describe('Core-Native Case Exporters (Portable Archive v2)', () => {
  it('exports and re-imports schemaVersion 2 archive with bundled Core drafts', () => {
    const doc1 = makeSavedDraft('core-doc-1', 'ขออนุมัติโครงการ');
    const folder: CaseFolder = {
      id: 'folder-export-1',
      title: 'โครงการอบรม/สัมมนา 2569',
      fiscalYearBE: 2569,
      category: 'ฝึกอบรม',
      status: 'ACTIVE',
      description: '',
      variables: [],
      stages: [{id: 'st-1', title: 'รอบที่ 1', order: 0}],
      items: [
        {
          id: 'item-1',
          stageId: 'st-1',
          order: 0,
          kind: 'CORE_DOCUMENT',
          documentId: doc1.id,
          copies: 1,
        },
      ],
      createdAt: '2026-06-01T00:00:00.000Z',
      updatedAt: '2026-06-01T00:00:00.000Z',
    };

    const draftsById = new Map([[doc1.id, doc1]]);
    const exported = exportPortableCaseArchive(folder, {draftsById});

    expect(exported.fileName).toContain('.sarabun-case.json');
    expect(sanitizeCaseFileName('โครงการ/2569:ทดสอบ')).not.toContain('/');

    const json = JSON.parse(exported.bytes.toString('utf8'));
    expect(json.schemaVersion).toBe(2);
    expect(json.coreDrafts['core-doc-1'].subject).toBe('ขออนุมัติโครงการ');

    const imported = parsePortableCaseArchive(exported.bytes.toString('utf8'), {
      regenerateId: true,
      suffixImportedName: true,
    });
    expect(imported.folder.id).not.toBe(folder.id);
    expect(imported.folder.title).toContain('(นำเข้า)');
    expect(imported.coreDrafts['core-doc-1']?.subject).toBe('ขออนุมัติโครงการ');
  });
});
