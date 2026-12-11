import 'server-only';
import {randomUUID} from 'node:crypto';
import {db, readDraft, writeDraftBatch} from '../db';
import {documentSchema, type Draft, type SavedDraft} from '../document';
import {SYNC_CONTENT_FIELDS} from '../procurement/core/mapper';
import {ConflictError} from '../procurement/storage/sqlite';
import {mapSpendingPlanToCoreDrafts} from './core-mapper';
import {StoredSpendingPlanSchema, type StoredSpendingPlan} from './schema';

export interface SpendingPlanCoreBinding {
  id: string;
  plan_id: string;
  doc_key: string;
  draft_id: string;
  source_version: number;
  synced_at: string;
  draft: SavedDraft | null;
}

function ensureTables() {
  const conn = db();
  conn.exec(`
    CREATE TABLE IF NOT EXISTS spending_plans (
      id TEXT PRIMARY KEY,
      version INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      data TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS spending_plan_core_drafts (
      id TEXT PRIMARY KEY,
      plan_id TEXT NOT NULL,
      doc_key TEXT NOT NULL,
      draft_id TEXT NOT NULL,
      source_version INTEGER NOT NULL,
      synced_at TEXT NOT NULL,
      UNIQUE(plan_id, doc_key)
    );
  `);
  return conn;
}

export function listSpendingPlans(): StoredSpendingPlan[] {
  const conn = ensureTables();
  const rows = conn
    .prepare('SELECT data FROM spending_plans ORDER BY updated_at DESC')
    .all() as Array<{data: string}>;
  return rows.map(r => StoredSpendingPlanSchema.parse(JSON.parse(r.data)));
}

export function getSpendingPlan(planId: string): StoredSpendingPlan | null {
  const conn = ensureTables();
  const row = conn
    .prepare('SELECT data FROM spending_plans WHERE id=?')
    .get(planId) as {data: string} | undefined;
  return row ? StoredSpendingPlanSchema.parse(JSON.parse(row.data)) : null;
}

export function saveSpendingPlan(
  input: StoredSpendingPlan,
  expectedVersion?: number,
): StoredSpendingPlan {
  const conn = ensureTables();
  const parsed = StoredSpendingPlanSchema.parse(input);
  const now = new Date().toISOString();
  const existing = conn
    .prepare('SELECT version, created_at FROM spending_plans WHERE id=?')
    .get(parsed.planInput.id) as {version: number; created_at: string} | undefined;

  if (existing && expectedVersion !== undefined && existing.version !== expectedVersion) {
    throw new ConflictError();
  }

  const nextVersion = existing ? existing.version + 1 : 1;
  const createdAt = existing ? existing.created_at : parsed.createdAt || now;
  const nextRecord: StoredSpendingPlan = {
    ...parsed,
    version: nextVersion,
    createdAt,
    updatedAt: now,
  };
  const serialized = JSON.stringify(nextRecord);
  if (existing) {
    conn
      .prepare('UPDATE spending_plans SET version=?, updated_at=?, data=? WHERE id=?')
      .run(nextVersion, now, serialized, parsed.planInput.id);
  } else {
    conn
      .prepare('INSERT INTO spending_plans (id, version, created_at, updated_at, data) VALUES (?, ?, ?, ?, ?)')
      .run(parsed.planInput.id, nextVersion, createdAt, now, serialized);
  }
  return nextRecord;
}

export function deleteSpendingPlan(planId: string): boolean {
  const conn = ensureTables();
  conn.prepare('DELETE FROM spending_plan_core_drafts WHERE plan_id=?').run(planId);
  const res = conn.prepare('DELETE FROM spending_plans WHERE id=?').run(planId);
  return Number(res.changes) > 0;
}

export function listSpendingPlanCoreBindings(planId: string): SpendingPlanCoreBinding[] {
  const conn = ensureTables();
  const rows = conn
    .prepare('SELECT id, plan_id, doc_key, draft_id, source_version, synced_at FROM spending_plan_core_drafts WHERE plan_id=? ORDER BY synced_at ASC')
    .all(planId) as Array<{
      id: string;
      plan_id: string;
      doc_key: string;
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

function syncSpendingPlanDraftContent<T extends Draft>(current: T, generated: Draft): T {
  const result = structuredClone(current);
  let changed = false;
  for (const key of SYNC_CONTENT_FIELDS) {
    if (JSON.stringify(current[key]) !== JSON.stringify(generated[key])) {
      changed = true;
    }
    Object.assign(result, {[key]: structuredClone(generated[key])});
  }
  if (current.layout !== generated.layout) {
    result.layout = generated.layout;
    changed = true;
  }
  if (current.numeralStyle !== generated.numeralStyle) {
    result.numeralStyle = generated.numeralStyle;
    changed = true;
  }
  if (current.otherShowSignatures !== generated.otherShowSignatures) {
    result.otherShowSignatures = generated.otherShowSignatures;
    changed = true;
  }
  if (current.attachments !== generated.attachments) {
    result.attachments = generated.attachments;
    changed = true;
  }
  result.spendingPlanSource = generated.spendingPlanSource;
  if (changed) result.status = 'draft';
  return result;
}

export function bindSpendingPlanCoreDrafts(
  planId: string,
  expectedVersion: number,
  mode: 'create' | 'sync',
): SpendingPlanCoreBinding[] {
  const conn = ensureTables();
  const stored = getSpendingPlan(planId);
  if (!stored) throw new Error('ไม่พบชุดแผนการใช้จ่ายเงินรวม');
  if (stored.version !== expectedVersion) throw new ConflictError();

  const generatedList = mapSpendingPlanToCoreDrafts(stored);
  const existingBindings = new Map(
    listSpendingPlanCoreBindings(planId).map(b => [b.doc_key, b]),
  );

  const batchItems: Array<{input: Draft; id?: string; version?: number}> = [];
  const docKeyOrder: string[] = [];

  for (const item of generatedList) {
    const existing = existingBindings.get(item.docKey);
    if (existing?.draft) {
      if (mode === 'sync') {
        const synced = syncSpendingPlanDraftContent(existing.draft, item.draft);
        batchItems.push({
          input: documentSchema.parse(synced),
          id: existing.draft.id,
          version: existing.draft.version,
        });
        docKeyOrder.push(item.docKey);
      }
    } else {
      batchItems.push({input: documentSchema.parse(item.draft)});
      docKeyOrder.push(item.docKey);
    }
  }

  const savedBatch = batchItems.length ? writeDraftBatch(batchItems) : [];
  const now = new Date().toISOString();

  savedBatch.forEach((savedDraft, idx) => {
    const docKey = docKeyOrder[idx]!;
    const existing = existingBindings.get(docKey);
    if (existing) {
      conn
        .prepare('UPDATE spending_plan_core_drafts SET draft_id=?, source_version=?, synced_at=? WHERE id=?')
        .run(savedDraft.id, stored.version, now, existing.id);
    } else {
      conn
        .prepare('INSERT INTO spending_plan_core_drafts (id, plan_id, doc_key, draft_id, source_version, synced_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(randomUUID(), planId, docKey, savedDraft.id, stored.version, now);
    }
  });

  return listSpendingPlanCoreBindings(planId);
}
