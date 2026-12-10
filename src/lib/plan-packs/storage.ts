import 'server-only';
import {randomUUID} from 'node:crypto';
import {db, readDraft, writeDraftBatch} from '../db';
import {documentSchema, type Draft, type SavedDraft} from '../document';
import {SYNC_CONTENT_FIELDS} from '../procurement/core/mapper';
import {ConflictError} from '../procurement/storage/sqlite';
import {mapPlanPackToCoreDrafts, type PlanPackDocRole} from './core-mapper';
import {StoredPlanPackSchema, type StoredPlanPack} from './schema';

export interface PlanPackCoreBinding {
  id: string;
  pack_id: string;
  doc_role: PlanPackDocRole;
  draft_id: string;
  source_version: number;
  synced_at: string;
  draft: SavedDraft | null;
}

function ensureTables() {
  const conn = db();
  conn.exec(`
    CREATE TABLE IF NOT EXISTS plan_packs (
      id TEXT PRIMARY KEY,
      version INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      data TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS plan_pack_core_drafts (
      id TEXT PRIMARY KEY,
      pack_id TEXT NOT NULL,
      doc_role TEXT NOT NULL,
      draft_id TEXT NOT NULL,
      source_version INTEGER NOT NULL,
      synced_at TEXT NOT NULL,
      UNIQUE(pack_id, doc_role)
    );
  `);
  return conn;
}

export function listPlanPacks(): StoredPlanPack[] {
  const conn = ensureTables();
  const rows = conn
    .prepare('SELECT data FROM plan_packs ORDER BY updated_at DESC')
    .all() as Array<{data: string}>;
  return rows.map(r => StoredPlanPackSchema.parse(JSON.parse(r.data)));
}

export function getPlanPack(packId: string): StoredPlanPack | null {
  const conn = ensureTables();
  const row = conn
    .prepare('SELECT data FROM plan_packs WHERE id=?')
    .get(packId) as {data: string} | undefined;
  return row ? StoredPlanPackSchema.parse(JSON.parse(row.data)) : null;
}

export function savePlanPack(
  input: StoredPlanPack,
  expectedVersion?: number,
): StoredPlanPack {
  const conn = ensureTables();
  const parsed = StoredPlanPackSchema.parse(input);
  const now = new Date().toISOString();
  const existing = conn
    .prepare('SELECT version, created_at FROM plan_packs WHERE id=?')
    .get(parsed.packInput.id) as {version: number; created_at: string} | undefined;

  if (existing && expectedVersion !== undefined && existing.version !== expectedVersion) {
    throw new ConflictError();
  }

  const nextVersion = existing ? existing.version + 1 : 1;
  const createdAt = existing ? existing.created_at : parsed.createdAt || now;
  const nextRecord: StoredPlanPack = {
    ...parsed,
    version: nextVersion,
    createdAt,
    updatedAt: now,
  };
  const serialized = JSON.stringify(nextRecord);
  if (existing) {
    conn
      .prepare('UPDATE plan_packs SET version=?, updated_at=?, data=? WHERE id=?')
      .run(nextVersion, now, serialized, parsed.packInput.id);
  } else {
    conn
      .prepare('INSERT INTO plan_packs (id, version, created_at, updated_at, data) VALUES (?, ?, ?, ?, ?)')
      .run(parsed.packInput.id, nextVersion, createdAt, now, serialized);
  }
  return nextRecord;
}

export function deletePlanPack(packId: string): boolean {
  const conn = ensureTables();
  conn.prepare('DELETE FROM plan_pack_core_drafts WHERE pack_id=?').run(packId);
  const res = conn.prepare('DELETE FROM plan_packs WHERE id=?').run(packId);
  return Number(res.changes) > 0;
}

export function listPlanPackCoreBindings(packId: string): PlanPackCoreBinding[] {
  const conn = ensureTables();
  const rows = conn
    .prepare('SELECT id, pack_id, doc_role, draft_id, source_version, synced_at FROM plan_pack_core_drafts WHERE pack_id=? ORDER BY doc_role DESC')
    .all(packId) as Array<{
      id: string;
      pack_id: string;
      doc_role: PlanPackDocRole;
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

function syncPlanPackDraftContent<T extends Draft>(current: T, generated: Draft): T {
  const result = structuredClone(current);
  let changed = false;
  for (const key of SYNC_CONTENT_FIELDS) {
    if (JSON.stringify(current[key]) !== JSON.stringify(generated[key])) {
      changed = true;
    }
    Object.assign(result, {[key]: structuredClone(generated[key])});
  }
  if (JSON.stringify(current.planDoc) !== JSON.stringify(generated.planDoc)) {
    result.planDoc = structuredClone(generated.planDoc);
    changed = true;
  }
  if (current.attachments !== generated.attachments) {
    result.attachments = generated.attachments;
    changed = true;
  }
  if (current.phone !== generated.phone) {
    result.phone = generated.phone;
    changed = true;
  }
  if (generated.number && current.number !== generated.number) {
    result.number = generated.number;
    changed = true;
  }
  result.planPackSource = generated.planPackSource;
  if (changed) result.status = 'draft';
  return result;
}

export function bindPlanPackCoreDrafts(
  packId: string,
  expectedVersion: number,
  mode: 'create' | 'sync',
): PlanPackCoreBinding[] {
  const conn = ensureTables();
  const stored = getPlanPack(packId);
  if (!stored) throw new Error('ไม่พบชุดงานแผนพัฒนาท้องถิ่น');
  if (stored.version !== expectedVersion) throw new ConflictError();

  const generated = mapPlanPackToCoreDrafts(stored);
  const roles: PlanPackDocRole[] = ['memo', 'form'];
  const existingBindings = new Map(
    listPlanPackCoreBindings(packId).map(b => [b.doc_role, b]),
  );

  const batchItems: Array<{input: Draft; id?: string; version?: number}> = [];
  const roleOrder: Array<{role: PlanPackDocRole; existingId?: string}> = [];

  for (const role of roles) {
    const genDraft = generated[role];
    const binding = existingBindings.get(role);
    if (binding?.draft) {
      if (mode === 'sync') {
        const synced = syncPlanPackDraftContent(binding.draft, genDraft);
        batchItems.push({
          input: documentSchema.parse(synced),
          id: binding.draft.id,
          version: binding.draft.version,
        });
        roleOrder.push({role, existingId: binding.draft.id});
      }
      // mode === 'create' preserves existing user-edited draft
    } else {
      batchItems.push({input: documentSchema.parse(genDraft)});
      roleOrder.push({role});
    }
  }

  const savedBatch = batchItems.length ? writeDraftBatch(batchItems) : [];
  const now = new Date().toISOString();

  savedBatch.forEach((savedDraft, idx) => {
    const {role} = roleOrder[idx]!;
    const existing = existingBindings.get(role);
    if (existing) {
      conn
        .prepare('UPDATE plan_pack_core_drafts SET draft_id=?, source_version=?, synced_at=? WHERE id=?')
        .run(savedDraft.id, stored.version, now, existing.id);
    } else {
      conn
        .prepare('INSERT INTO plan_pack_core_drafts (id, pack_id, doc_role, draft_id, source_version, synced_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(randomUUID(), packId, role, savedDraft.id, stored.version, now);
    }
  });

  return listPlanPackCoreBindings(packId);
}
