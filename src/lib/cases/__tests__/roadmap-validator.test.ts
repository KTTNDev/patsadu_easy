import {describe, expect, it} from 'vitest';
import {documentSchema, newDraft, type SavedDraft} from '../../document';
import {templates, type DocumentType} from '../../templates';
import {buildCaseRoadmap, buildRoadmapChecklistText, renderRoadmapChecklistDocx} from '../roadmap';
import {validateCaseFolder} from '../validator';
import type {CaseFolder, LinkedModuleSummary} from '../types';

function makeDraft(id: string, type: DocumentType, overrides: Partial<SavedDraft> = {}): SavedDraft {
  const base = documentSchema.parse({...newDraft(type), ...overrides});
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

describe('Core-Native Roadmap Builder & Chronology Validator', () => {
  it('builds roadmap rows across ALL 13 Core document templates and linked modules', async () => {
    const draftsById = new Map<string, SavedDraft>();
    const items: CaseFolder['items'] = templates.map((tpl, idx) => {
      const docId = `core-${tpl.id}`;
      draftsById.set(
        docId,
        makeDraft(docId, tpl.id, {
          subject: `ทดสอบ${tpl.name}`,
          number: tpl.id === 'announcement' ? '' : `ภก ๕๒๘๐๖/${idx + 1}`,
          date: '2026-06-15',
          status: idx % 2 === 0 ? 'reviewed' : 'draft',
        }),
      );
      return {
        id: `item-${idx}`,
        stageId: 'st-1',
        order: idx,
        kind: 'CORE_DOCUMENT' as const,
        documentId: docId,
        copies: idx === 0 ? 2 : 1,
      };
    });

    items.push({
      id: 'link-proc-1',
      stageId: 'st-1',
      order: 99,
      kind: 'LINKED_MODULE_REF',
      targetModule: 'PROCUREMENT',
      targetId: 'proc-1',
      title: 'จัดซื้อวัสดุสำนักงาน',
      includePdfInBinder: true,
    });

    const folder: CaseFolder = {
      id: 'case-all-13',
      title: 'แฟ้มทดสอบครบ 13 แบบฟอร์ม Core',
      fiscalYearBE: 2569,
      category: 'ทดสอบระบบ',
      status: 'ACTIVE',
      description: '',
      variables: [],
      stages: [{id: 'st-1', title: 'รอบที่ 1', order: 0}],
      items,
      createdAt: '2026-06-01T00:00:00.000Z',
      updatedAt: '2026-06-01T00:00:00.000Z',
    };

    const linkedSummaries = new Map<string, LinkedModuleSummary>([
      [
        'link-proc-1',
        {
          itemId: 'link-proc-1',
          targetModule: 'PROCUREMENT',
          targetId: 'proc-1',
          found: true,
          title: 'จัดซื้อวัสดุสำนักงาน',
          referenceNo: 'ใบสั่งซื้อ 12/2569',
          date: '2026-06-16',
          totalAmount: 4500,
          status: '≤ 5,000 บาท',
          isIncomplete: false,
          incompleteReasons: [],
          pdfAvailable: true,
        },
      ],
    ]);

    const rows = buildCaseRoadmap(folder, draftsById, linkedSummaries);
    expect(rows).toHaveLength(templates.length + 1); // All Core templates + 1 Procurement link
    expect(rows[0].docTypeLabel).toBe(templates[0].name);
    expect(rows[templates.length].kind).toBe('LINKED_MODULE_REF');
    expect(rows[templates.length].totalAmount).toBe(4500);

    const txt = buildRoadmapChecklistText(folder, draftsById, linkedSummaries);
    expect(txt).toContain('แฟ้มทดสอบครบ ๑๓ แบบฟอร์ม Core');
    expect(txt).toContain('จัดซื้อวัสดุสำนักงาน');

    const docxBytes = await renderRoadmapChecklistDocx(folder, draftsById, linkedSummaries);
    expect(docxBytes.length).toBeGreaterThan(2000);
    expect(docxBytes[0]).toBe(0x50); // ZIP/DOCX PK header
    expect(docxBytes[1]).toBe(0x4b);
  });

  it('detects backward @ref chronology, weekend/holiday dates, duplicate numbers, and soft-deleted Core docs', () => {
    const doc1 = makeDraft('doc-1', 'internal', {
      subject: 'บันทึกขออนุมัติ',
      number: 'ภก ๕๒๘๐๖/๑๐๐',
      date: '2026-06-18', // later than doc2!
    });
    const doc2 = makeDraft('doc-2', 'external', {
      subject: 'หนังสือเชิญ',
      number: 'ภก ๕๒๘๐๖/๒๐๐',
      date: '2026-06-13', // Saturday (weekend!) AND earlier than doc1!
      reference: '{{ref:doc-1:full}}',
    });
    const doc3 = makeDraft('doc-3', 'internal', {
      subject: 'บันทึกซ้ำเลข',
      number: 'ภก ๕๒๘๐๖/๑๐๐', // duplicate number with doc1!
      date: '2026-06-19',
    });

    const folder: CaseFolder = {
      id: 'case-validate',
      title: 'แฟ้มตรวจสอบ',
      fiscalYearBE: 2569,
      category: 'ทั่วไป',
      status: 'ACTIVE',
      description: '',
      variables: [],
      stages: [{id: 'st-1', title: 'รอบที่ 1', order: 0}],
      items: [
        {id: 'i-1', stageId: 'st-1', order: 0, kind: 'CORE_DOCUMENT', documentId: 'doc-1', copies: 1},
        {id: 'i-2', stageId: 'st-1', order: 1, kind: 'CORE_DOCUMENT', documentId: 'doc-2', copies: 1},
        {id: 'i-3', stageId: 'st-1', order: 2, kind: 'CORE_DOCUMENT', documentId: 'doc-3', copies: 1},
        {id: 'i-4', stageId: 'st-1', order: 3, kind: 'CORE_DOCUMENT', documentId: 'doc-deleted', copies: 1},
      ],
      createdAt: '2026-06-01T00:00:00.000Z',
      updatedAt: '2026-06-01T00:00:00.000Z',
    };

    const draftsById = new Map<string, SavedDraft>([
      [doc1.id, doc1],
      [doc2.id, doc2],
      [doc3.id, doc3],
    ]);

    const issues = validateCaseFolder(folder, {draftsById});
    const codes = issues.map(i => i.code);
    expect(codes).toContain('REF_CHRONOLOGY_ERROR');
    expect(codes).toContain('DATE_ON_HOLIDAY');
    expect(codes).toContain('SAME_TRACK_NUMBER_ORDER');
    expect(codes).toContain('MISSING_CORE_DOCUMENT');
  });
});
