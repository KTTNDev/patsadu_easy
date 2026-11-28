import {describe, expect, it} from 'vitest';
import {documentSchema, newDraft, type SavedDraft} from '../../document';
import {
  extractCrossRefTokens,
  resolveCaseText,
  resolveCaseTokensForDraft,
} from '../resolver';
import type {CaseFolder} from '../types';

function makeSavedDraft(id: string, overrides: Partial<SavedDraft>): SavedDraft {
  const base = documentSchema.parse({...newDraft(overrides.type ?? 'internal'), ...overrides});
  return {
    ...base,
    id,
    version: 1,
    createdAt: '2026-06-01T00:00:00.000Z',
    updatedAt: '2026-06-01T00:00:00.000Z',
    driveFileId: null,
    syncedVersion: null,
    signedScanCount: 0,
    ...overrides,
  };
}

function makeFolder(): CaseFolder {
  return {
    id: 'case-1',
    title: 'โครงการอบรมผู้สูงอายุ',
    fiscalYearBE: 2569,
    category: 'โครงการฝึกอบรม',
    status: 'ACTIVE',
    description: '',
    variables: [
      {key: 'projectName', label: 'ชื่อโครงการ', value: 'โครงการอบรมพัฒนาศักยภาพผู้สูงอายุ', kind: 'text'},
      {key: 'eventDate', label: 'วันจัดงาน', value: '2026-07-15', kind: 'date'},
      {key: 'budgetAmount', label: 'งบประมาณ', value: '50000', kind: 'money'},
      {key: 'location', label: 'สถานที่', value: '', kind: 'text'},
    ],
    stages: [{id: 'st-1', title: 'รอบที่ 1', order: 0}],
    items: [
      {id: 'item-1', stageId: 'st-1', order: 0, kind: 'CORE_DOCUMENT', documentId: 'doc-1', copies: 1},
      {id: 'item-2', stageId: 'st-1', order: 1, kind: 'CORE_DOCUMENT', documentId: 'doc-2', copies: 1},
    ],
    createdAt: '2026-06-01T00:00:00.000Z',
    updatedAt: '2026-06-01T00:00:00.000Z',
  };
}

describe('Core-Native Case Token & Live Cross-Reference Resolver', () => {
  it('resolves {{var.*}} and live {{ref:<docId>:full|short}} directly from Core SavedDrafts', () => {
    const folder = makeFolder();
    const doc1 = makeSavedDraft('doc-1', {
      type: 'internal',
      subject: 'ขออนุมัติโครงการ',
      number: 'ภก ๕๒๘๐๖/๑๐๑',
      date: '2026-06-15',
    });
    const doc2 = makeSavedDraft('doc-2', {
      type: 'external',
      subject: 'ขอเชิญวิทยากร {{var.projectName}}',
      reference: '{{ref:doc-1:full}}',
      body: 'ตาม {{ref:doc-1:short}} กำหนดจัดวันที่ {{var.eventDate}} วงเงิน {{var.budgetAmount}} บาท ณ {{var.location}}',
    });

    const draftsById = new Map<string, SavedDraft>([
      [doc1.id, doc1],
      [doc2.id, doc2],
    ]);

    const tokens = extractCrossRefTokens(`${doc2.reference} ${doc2.body}`);
    expect(tokens).toHaveLength(2);
    expect(tokens[0]).toMatchObject({targetId: 'doc-1', mode: 'full'});
    expect(tokens[1]).toMatchObject({targetId: 'doc-1', mode: 'short'});

    const resolved = resolveCaseTokensForDraft(doc2, folder, draftsById, {highlightBlanks: true});
    expect(resolved.subject).toContain('โครงการอบรมพัฒนาศักยภาพผู้สูงอายุ');
    expect(resolved.reference).toContain('บันทึกข้อความ');
    expect(resolved.reference).toContain('ภก ๕๒๘๐๖/๑๐๑');
    expect(resolved.reference).toContain('๑๕ มิถุนายน ๒๕๖๙');
    expect(resolved.body).toContain('ตาม ภก ๕๒๘๐๖/๑๐๑');
    expect(resolved.body).toContain('๑๕ กรกฎาคม ๒๕๖๙');
    expect(resolved.body).toContain('๕๐๐๐๐');
    expect(resolved.body).toContain('[รอเติม สถานที่]');

    // Mutate doc1's official number & date in Core -> doc2 immediately reflects new citation!
    const updatedDoc1 = {...doc1, number: 'ภก ๕๒๘๐๖/๙๙๙', date: '2026-06-20'};
    const updatedMap = new Map<string, SavedDraft>([
      [updatedDoc1.id, updatedDoc1],
      [doc2.id, doc2],
    ]);
    const resolvedAfterEdit = resolveCaseTokensForDraft(doc2, folder, updatedMap, {
      highlightBlanks: false,
    });
    expect(resolvedAfterEdit.reference).toContain('ภก ๕๒๘๐๖/๙๙๙');
    expect(resolvedAfterEdit.reference).toContain('๒๐ มิถุนายน ๒๕๖๙');
    expect(resolvedAfterEdit.body).not.toContain('[รอเติม สถานที่]');
  });

  it('reports unresolved references when target Core document is missing', () => {
    const folder = makeFolder();
    const res = resolveCaseText(folder, 'อ้างถึง {{ref:deleted-doc-id:short}}', new Map(), {
      highlightBlanks: true,
    });
    expect(res.unresolvedRefs).toEqual(['deleted-doc-id']);
    expect(res.text).toContain('[ไม่พบเอกสารอ้างอิง');
  });
});
