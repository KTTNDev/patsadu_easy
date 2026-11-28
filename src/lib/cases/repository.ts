import {CaseBlueprintSchema, CaseDomainStateSchema, CaseFolderSchema} from './schema';
import type {CaseBlueprint, CaseDomainState, CaseFolder, CoreDocumentItem} from './types';

export interface CaseDomainRecord {
  data: CaseDomainState;
  version: number;
  updatedAt: string;
}

export class CaseConflictError extends Error {
  constructor() {
    super('ข้อมูลแฟ้มงานสารบรรณถูกแก้ไขจากหน้าต่างอื่น กรุณาโหลดข้อมูลล่าสุดก่อนบันทึก');
    this.name = 'CaseConflictError';
  }
}

export interface CaseRepository {
  load(): CaseDomainRecord;
  save(record: CaseDomainRecord): CaseDomainRecord;
  update(mutator: (current: CaseDomainState) => CaseDomainState): CaseDomainRecord;
  upsertFolder(folder: CaseFolder): CaseDomainRecord;
  deleteFolder(folderId: string): CaseDomainRecord;
  upsertBlueprint(blueprint: CaseBlueprint): CaseDomainRecord;
  deleteBlueprint(blueprintId: string): CaseDomainRecord;
  attachCoreDocument(
    folderId: string,
    stageId: string,
    documentId: string,
    options?: {itemId?: string; copies?: number},
  ): {item: CoreDocumentItem; record: CaseDomainRecord};
  detachCoreDocument(documentId: string): CaseDomainRecord;
}

export const CASE_DOMAIN_SQL =
  'id TEXT PRIMARY KEY, data TEXT NOT NULL, version INTEGER NOT NULL, updated_at TEXT NOT NULL';

export function createEmptyCaseDomainState(): CaseDomainState {
  return {
    folders: [],
    blueprints: [],
  };
}

function buildHelpers(base: Pick<CaseRepository, 'load' | 'save' | 'update'>): CaseRepository {
  return {
    ...base,
    upsertFolder(folder) {
      const parsed = CaseFolderSchema.parse(folder);
      return base.update(state => {
        const idx = state.folders.findIndex(f => f.id === parsed.id);
        const folders = [...state.folders];
        if (idx >= 0) folders[idx] = parsed;
        else folders.push(parsed);
        return {...state, folders};
      });
    },
    deleteFolder(folderId) {
      return base.update(state => ({
        ...state,
        folders: state.folders.filter(f => f.id !== folderId),
      }));
    },
    upsertBlueprint(blueprint) {
      const parsed = CaseBlueprintSchema.parse(blueprint);
      return base.update(state => {
        const idx = state.blueprints.findIndex(b => b.id === parsed.id);
        const blueprints = [...state.blueprints];
        if (idx >= 0) blueprints[idx] = parsed;
        else blueprints.push(parsed);
        return {...state, blueprints};
      });
    },
    deleteBlueprint(blueprintId) {
      return base.update(state => ({
        ...state,
        blueprints: state.blueprints.filter(b => b.id !== blueprintId),
      }));
    },
    attachCoreDocument(folderId, stageId, documentId, options = {}) {
      let createdItem: CoreDocumentItem | null = null;
      const record = base.update(state => {
        const folders = state.folders.map(f => {
          // Ensure documentId belongs to at most one folder at a time
          const cleaned = f.items.filter(
            i => !(i.kind === 'CORE_DOCUMENT' && i.documentId === documentId),
          );
          if (f.id !== folderId) {
            return cleaned.length === f.items.length ? f : {...f, items: cleaned};
          }
          const existing = f.items.find(
            (i): i is CoreDocumentItem => i.kind === 'CORE_DOCUMENT' && i.documentId === documentId,
          );
          const targetStage = f.stages.some(s => s.id === stageId)
            ? stageId
            : existing?.stageId ?? f.stages[0]?.id ?? 'stage-1';
          if (existing && existing.stageId === targetStage) {
            createdItem = {
              ...existing,
              copies: options.copies !== undefined ? Math.max(1, options.copies) : existing.copies,
            };
            return {
              ...f,
              items: f.items.map(i => (i.id === existing.id ? createdItem! : i)),
              updatedAt: new Date().toISOString(),
            };
          }
          const stageItems = cleaned.filter(i => i.stageId === targetStage);
          const nextOrder = stageItems.reduce((m, i) => Math.max(m, i.order), -1) + 1;
          createdItem = {
            kind: 'CORE_DOCUMENT',
            id: existing?.id || options.itemId || `item-${globalThis.crypto.randomUUID().slice(0, 8)}`,
            stageId: targetStage,
            order: nextOrder,
            documentId,
            copies: Math.max(1, options.copies ?? existing?.copies ?? 1),
            ...(existing?.externalOverrideAttachmentId
              ? {externalOverrideAttachmentId: existing.externalOverrideAttachmentId}
              : {}),
            ...(existing?.externalOverrideNote
              ? {externalOverrideNote: existing.externalOverrideNote}
              : {}),
          };
          return {
            ...f,
            items: [...cleaned, createdItem],
            updatedAt: new Date().toISOString(),
          };
        });
        return {...state, folders};
      });
      if (!createdItem) throw new Error(`ไม่พบแฟ้มงานรหัส ${folderId}`);
      return {item: createdItem, record};
    },
    detachCoreDocument(documentId) {
      return base.update(state => ({
        ...state,
        folders: state.folders.map(f => ({
          ...f,
          items: f.items.filter(i => !(i.kind === 'CORE_DOCUMENT' && i.documentId === documentId)),
        })),
      }));
    },
  };
}

export function createMemoryCaseRepository(initial?: CaseDomainState): CaseRepository {
  let state: CaseDomainRecord = {
    data: CaseDomainStateSchema.parse(initial ?? createEmptyCaseDomainState()),
    version: 0,
    updatedAt: new Date().toISOString(),
  };

  const base: Pick<CaseRepository, 'load' | 'save' | 'update'> = {
    load() {
      return structuredClone(state);
    },
    save(record) {
      if (record.version !== state.version) throw new CaseConflictError();
      state = {
        data: CaseDomainStateSchema.parse(record.data),
        version: state.version + 1,
        updatedAt: new Date().toISOString(),
      };
      return structuredClone(state);
    },
    update(mutator) {
      const current = this.load();
      return this.save({...current, data: mutator(current.data)});
    },
  };

  return buildHelpers(base);
}

export interface CaseSqliteLike {
  exec(sql: string): unknown;
  prepare(sql: string): {
    get(...params: unknown[]): unknown;
    all(...params: unknown[]): unknown[];
    run(...params: unknown[]): {changes?: number} | unknown;
  };
}

export function createSqliteCaseRepository(
  getDb: () => CaseSqliteLike,
  scopeId = 'default',
): CaseRepository {
  const ensureTable = () => {
    getDb().exec(`CREATE TABLE IF NOT EXISTS case_folder_domain_state (${CASE_DOMAIN_SQL})`);
  };

  const base: Pick<CaseRepository, 'load' | 'save' | 'update'> = {
    load() {
      ensureTable();
      const row = getDb()
        .prepare('SELECT data, version, updated_at FROM case_folder_domain_state WHERE id = ?')
        .get(scopeId) as {data: string; version: number; updated_at: string} | undefined;
      if (!row) {
        return {
          data: createEmptyCaseDomainState(),
          version: 0,
          updatedAt: new Date().toISOString(),
        };
      }
      return {
        data: CaseDomainStateSchema.parse(JSON.parse(row.data)),
        version: Number(row.version),
        updatedAt: String(row.updated_at),
      };
    },
    save(record) {
      ensureTable();
      const parsed = CaseDomainStateSchema.parse(record.data);
      const now = new Date().toISOString();
      const json = JSON.stringify(parsed);

      if (record.version === 0) {
        const existing = getDb()
          .prepare('SELECT version FROM case_folder_domain_state WHERE id = ?')
          .get(scopeId) as {version: number} | undefined;
        if (existing) throw new CaseConflictError();
        getDb()
          .prepare(
            'INSERT INTO case_folder_domain_state(id, data, version, updated_at) VALUES(?, ?, 1, ?)',
          )
          .run(scopeId, json, now);
        return {data: parsed, version: 1, updatedAt: now};
      }

      const res = getDb()
        .prepare(
          'UPDATE case_folder_domain_state SET data = ?, version = version + 1, updated_at = ? WHERE id = ? AND version = ?',
        )
        .run(json, now, scopeId, record.version) as {changes?: number};
      if (!res || Number(res.changes ?? 0) === 0) {
        throw new CaseConflictError();
      }
      return {data: parsed, version: record.version + 1, updatedAt: now};
    },
    update(mutator) {
      const current = this.load();
      return this.save({...current, data: mutator(current.data)});
    },
  };

  return buildHelpers(base);
}
