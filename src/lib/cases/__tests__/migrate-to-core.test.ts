import {DatabaseSync} from 'node:sqlite';
import {describe, expect, it} from 'vitest';
import {documentSchema} from '../../document';
import {migrateLegacyCasesToCore, type MigrationSqliteLike} from '../migrate-to-core';
import {CaseDomainStateSchema} from '../schema';

function createLegacyDb(): DatabaseSync {
  const conn = new DatabaseSync(':memory:');
  conn.exec(`
    CREATE TABLE documents (
      id TEXT PRIMARY KEY,
      data TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      drive_file_id TEXT,
      synced_version INTEGER,
      deleted_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE document_attachments (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      pages INTEGER NOT NULL,
      file BLOB NOT NULL,
      created_at TEXT NOT NULL,
      original BLOB,
      original_name TEXT
    );
    CREATE TABLE case_folder_domain_state (
      id TEXT PRIMARY KEY,
      data TEXT NOT NULL,
      version INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE case_external_files (
      id TEXT PRIMARY KEY,
      original_name TEXT NOT NULL,
      file_type TEXT NOT NULL,
      mime TEXT NOT NULL,
      pages INTEGER NOT NULL DEFAULT 1,
      bytes BLOB NOT NULL,
      uploaded_at TEXT NOT NULL
    );
    CREATE TABLE case_core_drafts (
      id TEXT PRIMARY KEY,
      folder_id TEXT NOT NULL,
      item_id TEXT NOT NULL,
      draft_id TEXT NOT NULL,
      copies INTEGER NOT NULL DEFAULT 1,
      source_version INTEGER NOT NULL DEFAULT 1,
      synced_at TEXT NOT NULL
    );
  `);
  return conn;
}

describe('Phase 7 Core-Native SQLite Migration (migrateLegacyCasesToCore)', () => {
  it('migrates legacy GENERATED_DOC, EXTERNAL_FILE_SLOT, and case_external_files into Core tables idempotently', async () => {
    const conn = createLegacyDb();
    const now = '2026-06-01T10:00:00.000Z';

    // Seed a legacy external PDF file
    conn
      .prepare(
        'INSERT INTO case_external_files(id, original_name, file_type, mime, pages, bytes, uploaded_at) VALUES(?,?,?,?,?,?,?)',
      )
      .run(
        'ext-file-1',
        'agenda.pdf',
        'PDF',
        'application/pdf',
        2,
        Buffer.from('%PDF-1.4\n%%EOF'),
        now,
      );

    // Seed an existing bound Core draft for doc-1 so migration reuses it rather than duplicating
    const preBoundDraft = documentSchema.parse({
      type: 'internal',
      subject: 'ขออนุมัติโครงการ (แก้ไขใน Core แล้ว)',
      number: 'ภก ๕๒๘๐๖/๑๑๑',
      date: '2026-06-10',
      organization: 'เทศบาลตำบลฉลอง',
      department: 'สำนักปลัดเทศบาล',
    });
    conn
      .prepare(
        'INSERT INTO documents(id, data, version, created_at, updated_at) VALUES(?,?,?,?,?)',
      )
      .run('existing-core-doc-1', JSON.stringify(preBoundDraft), 3, now, now);
    conn
      .prepare(
        'INSERT INTO case_core_drafts(id, folder_id, item_id, draft_id, copies, source_version, synced_at) VALUES(?,?,?,?,?,?,?)',
      )
      .run('bind-1', 'folder-legacy-1', 'legacy-item-1', 'existing-core-doc-1', 2, 1, now);

    // Seed legacy case_folder_domain_state with 2 GENERATED_DOC items (doc-2 refs doc-1 via legacy item id) + 1 EXTERNAL_FILE_SLOT
    const legacyState = {
      folders: [
        {
          id: 'folder-legacy-1',
          name: 'โครงการอบรมผู้สูงอายุ 2569',
          fiscalYearBE: 2569,
          category: 'โครงการฝึกอบรม',
          status: 'IN_PROGRESS',
          description: 'แฟ้มทดสอบไมเกรชัน',
          agency: {
            municipalityName: 'เทศบาลตำบลฉลอง',
            divisionName: 'กองสวัสดิการสังคม',
            officeTitle: 'สำนักงานเทศบาลตำบลฉลอง',
            externalAddressLine: 'ต.ฉลอง อ.เมือง จ.ภูเก็ต',
            phoneDisplay: '076-383555',
            codes: {
              internalMemoPrefix: 'ภก ๕๒๘๐๖',
              externalLetterPrefix: 'ภก ๕๒๘๐๖',
              orderPrefix: 'คำสั่งเทศบาลตำบลฉลอง',
            },
          },
          signatories: {
            mayor: {fullName: 'นายสมชาย ใจดี', position: 'นายกเทศมนตรีตำบลฉลอง'},
          },
          variables: [{key: 'projectName', label: 'ชื่อโครงการ', value: 'อบรมผู้สูงอายุ', kind: 'text'}],
          stages: [{id: 'st-1', name: 'รอบที่ 1 ขออนุมัติ', order: 0}],
          items: [
            {
              id: 'legacy-item-1',
              stageId: 'st-1',
              order: 0,
              copies: 2,
              kind: 'GENERATED_DOC',
              docType: 'INTERNAL_MEMO',
              runningNo: '111',
              date: '2026-06-10',
              title: 'ขออนุมัติ{{var.projectName}}',
              payload: {
                docType: 'INTERNAL_MEMO',
                recipient: 'นายกเทศมนตรีตำบลฉลอง',
                useStructuredSections: true,
                sections: {background: 'เรื่องเดิม', facts: '', legalBasis: '', proposal: 'โปรดอนุมัติ'},
                bodyParagraphs: [],
                closing: 'จึงเรียนมาเพื่อโปรดพิจารณา',
              },
            },
            {
              id: 'legacy-item-2',
              stageId: 'st-1',
              order: 1,
              copies: 1,
              kind: 'GENERATED_DOC',
              docType: 'EXTERNAL_LETTER',
              runningNo: '222',
              date: '2026-06-12',
              title: 'ขอเชิญร่วม{{var.projectName}}',
              payload: {
                docType: 'EXTERNAL_LETTER',
                recipient: 'ผู้อำนวยการโรงเรียน',
                references: ['{{ref:legacy-item-1:full}}'],
                bodyParagraphs: ['ตามที่ {{ref:legacy-item-1:short}} ได้อนุมัติแล้ว'],
                closing: 'ขอแสดงความนับถือ',
              },
            },
            {
              id: 'legacy-slot-1',
              stageId: 'st-1',
              order: 2,
              copies: 1,
              kind: 'EXTERNAL_FILE_SLOT',
              title: 'กำหนดการอบรม',
              uploadedFilePath: '/api/cases/files/ext-file-1',
              uploadedFileName: 'agenda.pdf',
              uploadedFileType: 'PDF',
              exportBehavior: 'EMBED_UPLOADED_FILE',
            },
          ],
          createdAt: now,
          updatedAt: now,
        },
      ],
      blueprints: [],
    };

    conn
      .prepare(
        'INSERT INTO case_folder_domain_state(id, data, version, updated_at) VALUES(?,?,?,?)',
      )
      .run('default', JSON.stringify(legacyState), 5, now);

    // Run migration FIRST time
    const res1 = await migrateLegacyCasesToCore(conn as unknown as MigrationSqliteLike, 'default');
    expect(res1.migratedFolders).toBe(1);
    expect(res1.migratedCoreDocuments).toBe(1); // doc-1 reused existing Core draft; doc-2 newly migrated!
    expect(res1.migratedExternalFiles).toBe(1);
    expect(res1.retiredLegacyTables).toContain('case_core_drafts');
    expect(res1.retiredLegacyTables).toContain('case_external_files');

    // Verify migrated state conforms strictly to new Core-Native CaseDomainStateSchema
    const row = conn
      .prepare('SELECT data FROM case_folder_domain_state WHERE id = ?')
      .get('default') as {data: string};
    const parsedState = CaseDomainStateSchema.parse(JSON.parse(row.data));
    expect(parsedState.folders).toHaveLength(1);
    const folder = parsedState.folders[0];
    expect(folder.title).toBe('โครงการอบรมผู้สูงอายุ 2569');
    expect(folder.status).toBe('ACTIVE');
    expect(folder.stages[0].title).toBe('รอบที่ 1 ขออนุมัติ');

    // Item 1 should reuse existing Core draft ID
    const item1 = folder.items[0];
    expect(item1.kind).toBe('CORE_DOCUMENT');
    if (item1.kind === 'CORE_DOCUMENT') {
      expect(item1.documentId).toBe('existing-core-doc-1');
    }

    // Item 2 should have a newly created Core document with remapped {{ref:existing-core-doc-1:...}}
    const item2 = folder.items[1];
    expect(item2.kind).toBe('CORE_DOCUMENT');
    if (item2.kind === 'CORE_DOCUMENT') {
      const docRow = conn
        .prepare('SELECT data FROM documents WHERE id = ?')
        .get(item2.documentId) as {data: string};
      const migratedDraft = documentSchema.parse(JSON.parse(docRow.data));
      expect(migratedDraft.type).toBe('external');
      expect(migratedDraft.reference).toContain('{{ref:existing-core-doc-1:full}}');
      expect(migratedDraft.body).toContain('{{ref:existing-core-doc-1:short}}');
      expect(migratedDraft.caseFolderSource?.caseId).toBe('folder-legacy-1');
    }

    // Item 3 external slot should point directly to Core `document_attachments`
    const item3 = folder.items[2];
    expect(item3.kind).toBe('EXTERNAL_FILE_SLOT');
    if (item3.kind === 'EXTERNAL_FILE_SLOT') {
      expect(item3.attachmentId).toBe('ext-file-1');
      const attRow = conn
        .prepare('SELECT id, original_name FROM document_attachments WHERE id = ?')
        .get('ext-file-1') as {id: string; original_name: string};
      expect(attRow.original_name).toBe('agenda.pdf');
    }

    // Run migration SECOND time — must be 100% idempotent (0 changes, no errors!)
    const res2 = await migrateLegacyCasesToCore(conn as unknown as MigrationSqliteLike, 'default');
    expect(res2.migratedFolders).toBe(0);
    expect(res2.migratedCoreDocuments).toBe(0);
    expect(res2.migratedExternalFiles).toBe(0);
    expect(res2.retiredLegacyTables).toHaveLength(0);
  });
});
