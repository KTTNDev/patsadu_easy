import 'server-only';
import {randomUUID} from 'node:crypto';
import {db, readDraft, writeDraftBatch} from '../../db';
import {documentSchema, type Draft, type SavedDraft} from '../../document';
import {SYNC_CONTENT_FIELDS} from '../core/mapper';
import {ConflictError} from '../storage/sqlite';
import {
  StoredCircularCaseSchema,
  type StoredCircularCase,
} from './schema';
import {mapCircularCaseToCoreDrafts} from './core-mapper';
import type {CircularCoreDocId} from './regulations';

export interface CircularCoreBinding {
  id: string;
  case_id: string;
  doc_id: CircularCoreDocId;
  draft_id: string;
  source_version: number;
  synced_at: string;
  draft: SavedDraft | null;
}

function ensureTables() {
  const conn = db();
  conn.exec(`
    CREATE TABLE IF NOT EXISTS procurement_circular_cases (
      id TEXT PRIMARY KEY,
      version INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      data TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS procurement_circular_core_drafts (
      id TEXT PRIMARY KEY,
      case_id TEXT NOT NULL,
      doc_id TEXT NOT NULL,
      draft_id TEXT NOT NULL,
      source_version INTEGER NOT NULL,
      synced_at TEXT NOT NULL,
      UNIQUE(case_id, doc_id)
    );
  `);
  return conn;
}

export function listCircularCases(): StoredCircularCase[] {
  const conn = ensureTables();
  const rows = conn
    .prepare('SELECT data FROM procurement_circular_cases ORDER BY updated_at DESC')
    .all() as Array<{data: string}>;
  return rows.map(r => StoredCircularCaseSchema.parse(JSON.parse(r.data)));
}

export function getCircularCase(caseId: string): StoredCircularCase | null {
  const conn = ensureTables();
  const row = conn
    .prepare('SELECT data FROM procurement_circular_cases WHERE id=?')
    .get(caseId) as {data: string} | undefined;
  return row ? StoredCircularCaseSchema.parse(JSON.parse(row.data)) : null;
}

export function saveCircularCase(
  input: StoredCircularCase,
  expectedVersion?: number,
): StoredCircularCase {
  const conn = ensureTables();
  const parsed = StoredCircularCaseSchema.parse(input);
  const now = new Date().toISOString();
  const existing = conn
    .prepare('SELECT version, created_at FROM procurement_circular_cases WHERE id=?')
    .get(parsed.caseInput.id) as {version: number; created_at: string} | undefined;

  if (existing && expectedVersion !== undefined && existing.version !== expectedVersion) {
    throw new ConflictError();
  }

  const nextVersion = existing ? existing.version + 1 : 1;
  const createdAt = existing ? existing.created_at : parsed.createdAt || now;
  const nextRecord: StoredCircularCase = {
    ...parsed,
    version: nextVersion,
    createdAt,
    updatedAt: now,
  };
  const serialized = JSON.stringify(nextRecord);
  if (existing) {
    conn
      .prepare('UPDATE procurement_circular_cases SET version=?, updated_at=?, data=? WHERE id=?')
      .run(nextVersion, now, serialized, parsed.caseInput.id);
  } else {
    conn
      .prepare('INSERT INTO procurement_circular_cases (id, version, created_at, updated_at, data) VALUES (?, ?, ?, ?, ?)')
      .run(parsed.caseInput.id, nextVersion, createdAt, now, serialized);
  }
  return nextRecord;
}

export function deleteCircularCase(caseId: string): boolean {
  const conn = ensureTables();
  conn.prepare('DELETE FROM procurement_circular_core_drafts WHERE case_id=?').run(caseId);
  const res = conn.prepare('DELETE FROM procurement_circular_cases WHERE id=?').run(caseId);
  return Number(res.changes) > 0;
}

export function listCircularCoreBindings(caseId: string): CircularCoreBinding[] {
  const conn = ensureTables();
  const rows = conn
    .prepare('SELECT id, case_id, doc_id, draft_id, source_version, synced_at FROM procurement_circular_core_drafts WHERE case_id=? ORDER BY synced_at ASC')
    .all(caseId) as Array<{
      id: string;
      case_id: string;
      doc_id: CircularCoreDocId;
      draft_id: string;
      source_version: number;
      synced_at: string;
    }>;

  return rows.map(row => {
    let draft: SavedDraft | null = null;
    if (conn.prepare('SELECT id FROM documents WHERE id=? AND deleted_at IS NULL').get(row.draft_id)) {
      draft = readDraft(row.draft_id);
    }
    return {...row, draft};
  });
}

function syncCircularDraftContent<T extends Draft>(current: T, generated: Draft): T {
  const result = structuredClone(current);
  let changed = false;
  for (const key of SYNC_CONTENT_FIELDS) {
    if (JSON.stringify(current[key]) !== JSON.stringify(generated[key])) {
      changed = true;
    }
    Object.assign(result, {[key]: structuredClone(generated[key])});
  }
  if (current.attachments !== generated.attachments) {
    result.attachments = generated.attachments;
    changed = true;
  }
  if (changed) result.status = 'draft';
  documentSchema.parse(result);
  return result;
}

/**
 * Core-First binding: creates or explicitly syncs Core drafts for a circular procurement case.
 * Preserves user edits in Core (floating text boxes, signatures, appendix images) unless synced.
 */
export function bindCircularCoreDrafts(
  caseId: string,
  caseVersion: number,
  mode: 'create' | 'sync',
): CircularCoreBinding[] {
  const conn = ensureTables();
  const record = getCircularCase(caseId);
  if (!record) throw new Error('ไม่พบชุดเอกสารหนังสือเวียนนี้');
  if (record.version !== caseVersion) throw new ConflictError();

  const mapped = mapCircularCaseToCoreDrafts(record.caseInput, record.agency);
  const existingLinks = listCircularCoreBindings(caseId);
  const byDoc = new Map(existingLinks.map(l => [l.doc_id, l]));

  if (existingLinks.some(l => !l.draft && mapped.some(m => m.docId === l.doc_id))) {
    throw new Error('มีร่างเอกสารที่ผูกไว้อยู่ในถังขยะ กรุณากู้คืนร่างเดิมก่อนสร้างหรืออัปเดต');
  }

  const work = mapped.filter(item => mode === 'sync' || !byDoc.has(item.docId));
  if (!work.length) return existingLinks;

  writeDraftBatch(
    work.map(item => {
      const linked = byDoc.get(item.docId);
      return linked
        ? {
            input: syncCircularDraftContent(linked.draft!, item.draft),
            id: linked.draft_id,
            version: linked.draft!.version,
          }
        : {input: item.draft};
    }),
    saved => {
      const now = new Date().toISOString();
      for (const [i, item] of work.entries()) {
        const old = byDoc.get(item.docId);
        if (old) {
          conn
            .prepare(
              'UPDATE procurement_circular_core_drafts SET source_version=?, synced_at=? WHERE id=? AND draft_id=?',
            )
            .run(caseVersion, now, old.id, old.draft_id);
        } else {
          conn
            .prepare(
              'INSERT INTO procurement_circular_core_drafts (id, case_id, doc_id, draft_id, source_version, synced_at) VALUES (?, ?, ?, ?, ?, ?)',
            )
            .run(randomUUID(), caseId, item.docId, saved[i].id, caseVersion, now);
        }
      }
    },
  );

  return listCircularCoreBindings(caseId);
}
