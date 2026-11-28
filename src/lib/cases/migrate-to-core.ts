import 'server-only';
import {randomUUID} from 'node:crypto';
import {PDFDocument} from 'pdf-lib';
import {documentSchema, type Draft} from '../document';
import {toThaiDigits, toThaiOfficialText} from '../procurement/formatting';
import {CaseDomainStateSchema, CaseFolderSchema} from './schema';
import type {CaseDomainState, CaseFolder, CaseItem} from './types';

export interface MigrationSqliteLike {
  exec(sql: string): unknown;
  prepare(sql: string): {
    get(...params: unknown[]): unknown;
    all(...params: unknown[]): unknown[];
    run(...params: unknown[]): unknown;
  };
}

export interface CaseMigrationResult {
  migratedFolders: number;
  migratedCoreDocuments: number;
  migratedExternalFiles: number;
  retiredLegacyTables: string[];
}

function clip(value: string, max: number): string {
  const trimmed = value.trim();
  return trimmed.length > max ? trimmed.slice(0, max).trimEnd() : trimmed;
}

function tableExists(conn: MigrationSqliteLike, name: string): boolean {
  return Boolean(
    conn
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?")
      .get(name),
  );
}

function extractFileIdFromPath(pathStr: string | undefined): string | undefined {
  if (!pathStr) return undefined;
  const m = pathStr.match(/\/api\/(?:cases\/files|attachments)\/([a-zA-Z0-9-]+)$/);
  return m ? m[1] : undefined;
}

function legacyPayloadToCoreDraft(
  legacyFolder: Record<string, unknown>,
  legacyItem: Record<string, unknown>,
): Draft {
  const folderId = String(legacyFolder.id || randomUUID());
  const folderTitle = String(legacyFolder.title || legacyFolder.name || 'แฟ้มงานสารบรรณ');
  const itemId = String(legacyItem.id || randomUUID());
  const stageId = String(legacyItem.stageId || 'stage-1');
  const docType = String(legacyItem.docType || 'INTERNAL_MEMO');
  const payload = (legacyItem.payload ?? {}) as Record<string, unknown>;
  const agency = (legacyFolder.agency ?? {}) as Record<string, unknown>;
  const codes = (agency.codes ?? {}) as Record<string, unknown>;
  const signatories = (legacyFolder.signatories ?? {}) as Record<string, Record<string, unknown>>;

  const municipalityName = String(agency.municipalityName || 'เทศบาลตำบลฉลอง');
  const officeTitle = String(agency.officeTitle || `สำนักงาน${municipalityName}`);
  const divisionName = String(agency.divisionName || 'กองสวัสดิการสังคม');
  const sectionName = String(agency.sectionName || '');
  const phoneDisplay = String(agency.phoneDisplay || '');
  const phoneShort = String(agency.phoneShort || '');
  const externalAddressLine = String(agency.externalAddressLine || '');

  const runningNo = String(legacyItem.runningNo || '').trim();
  const date =
    typeof legacyItem.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(legacyItem.date)
      ? legacyItem.date
      : '';
  const subject = clip(String(legacyItem.title || 'เอกสารในแฟ้มงาน'), 300);

  let type: Draft['type'] = 'internal';
  let number = runningNo;
  let body = '';
  let bodyMode: 'free' | 'structured' = 'free';
  let background = '';
  let facts = '';
  let legalBasis = '';
  let proposal = '';
  let recipient = '';
  let reference = '';
  let attachments = '';
  let closing = '';
  let headerSubtitle = '';
  let appendixTitle = '';
  let otherShowSignatures = false;

  const formatTableMd = (tbl: Record<string, unknown>): string => {
    const cols = Array.isArray(tbl.columns) ? tbl.columns.map(String) : [];
    if (!cols.length) return '';
    const cap = tbl.caption ? `## ${String(tbl.caption)}` : '';
    const hdr = `| ${cols.join(' | ')} |`;
    const sep = `| ${cols.map(() => '---').join(' | ')} |`;
    const rows = [
      ...(Array.isArray(tbl.rows) ? tbl.rows : []),
      ...(Array.isArray(tbl.footerRows) ? tbl.footerRows : []),
    ].map(r => {
      const cells = Array.isArray((r as {cells?: unknown[]}).cells)
        ? (r as {cells: unknown[]}).cells.map(c => String(c ?? ''))
        : [];
      return `| ${cols.map((_, idx) => cells[idx] ?? '').join(' | ')} |`;
    });
    return [cap, hdr, sep, ...rows].filter(Boolean).join('\n');
  };

  if (docType === 'INTERNAL_MEMO') {
    type = 'internal';
    const prefix = String(codes.internalMemoPrefix || 'ภก 52906');
    number = runningNo ? toThaiOfficialText(`${prefix}/${runningNo}`) : '';
    recipient = String(payload.recipient || `นายก${municipalityName}`);
    const sec = (payload.sections ?? {}) as Record<string, unknown>;
    const tables = Array.isArray(payload.tables)
      ? (payload.tables as Record<string, unknown>[]).map(formatTableMd).filter(Boolean)
      : [];
    const extraBody = Array.isArray(payload.bodyParagraphs)
      ? payload.bodyParagraphs.map(String).filter(Boolean)
      : [];
    background = String(sec.background || '');
    facts = String(sec.facts || '');
    legalBasis = String(sec.legalBasis || '');
    proposal = String(sec.proposal || '');
    if (payload.useStructuredSections && tables.length === 0 && extraBody.length === 0) {
      bodyMode = 'structured';
    } else {
      bodyMode = 'free';
      body = [
        background ? `## เรื่องเดิม\n${background}` : '',
        facts ? `## ข้อเท็จจริง\n${facts}` : '',
        legalBasis ? `## ข้อระเบียบและกฎหมาย\n${legalBasis}` : '',
        proposal ? `## ข้อพิจารณาและข้อเสนอ\n${proposal}` : '',
        ...extraBody,
        ...tables,
      ]
        .filter(Boolean)
        .join('\n');
      background = '';
      facts = '';
      legalBasis = '';
      proposal = '';
    }
    closing = clip(String(payload.closing || 'จึงเรียนมาเพื่อโปรดพิจารณา'), 200);
  } else if (docType === 'EXTERNAL_LETTER') {
    type = 'external';
    const prefix = String(codes.externalLetterPrefix || 'ภก 52806');
    number = runningNo ? toThaiOfficialText(`${prefix}/${runningNo}`) : '';
    recipient = String(payload.recipient || '');
    reference = Array.isArray(payload.references) ? payload.references.map(String).join('\n') : '';
    attachments = Array.isArray(payload.enclosures) ? payload.enclosures.map(String).join('\n') : '';
    const paras = Array.isArray(payload.bodyParagraphs) ? payload.bodyParagraphs.map(String) : [];
    const tables = Array.isArray(payload.tables)
      ? (payload.tables as Record<string, unknown>[]).map(formatTableMd).filter(Boolean)
      : [];
    body = [...paras, ...tables].filter(Boolean).join('\n');
    closing = clip(String(payload.closing || 'ขอแสดงความนับถือ'), 200);
  } else if (docType === 'MUNICIPAL_ORDER') {
    type = 'order';
    const fy = Number(legacyFolder.fiscalYearBE || 2570);
    number = runningNo ? toThaiDigits(`${runningNo}/${fy}`) : '';
    const pre = Array.isArray(payload.preambleParagraphs)
      ? payload.preambleParagraphs.map(String)
      : [];
    const aps = Array.isArray(payload.appointees)
      ? (payload.appointees as Array<Record<string, unknown>>).map(
          (a, i) =>
            `${toThaiDigits(i + 1)}. ${String(a.fullName || '')}${a.position ? ` ตำแหน่ง ${String(a.position)}` : ''}${a.role ? ` เป็น${String(a.role)}` : ''}`,
        )
      : [];
    const duties = Array.isArray(payload.dutiesParagraphs)
      ? payload.dutiesParagraphs.map(String)
      : [];
    body = [...pre, ...aps, ...duties, String(payload.effectiveNote || '')]
      .filter(Boolean)
      .join('\n');
  } else if (docType === 'ANNOUNCEMENT') {
    type = 'announcement';
    number = '';
    const paras = Array.isArray(payload.bodyParagraphs) ? payload.bodyParagraphs.map(String) : [];
    body = [...paras, String(payload.closingNote || '')].filter(Boolean).join('\n');
  } else if (docType === 'CERTIFICATE_OR_INVITATION') {
    if (payload.variant === 'CERTIFICATE') {
      type = 'certificate';
      number = String(payload.certificateNo || '');
      body = Array.isArray(payload.bodyParagraphs) ? payload.bodyParagraphs.map(String).join('\n') : '';
    } else {
      type = 'external';
      const prefix = String(codes.externalLetterPrefix || 'ภก 52806');
      number = runningNo ? toThaiOfficialText(`${prefix}/${runningNo}`) : '';
      recipient = String(payload.recipient || '');
      reference = Array.isArray(payload.references) ? payload.references.map(String).join('\n') : '';
      attachments = Array.isArray(payload.enclosures)
        ? payload.enclosures.map(String).join('\n')
        : '';
      const paras = Array.isArray(payload.bodyParagraphs) ? payload.bodyParagraphs.map(String) : [];
      const agenda =
        payload.agendaTable && typeof payload.agendaTable === 'object'
          ? formatTableMd(payload.agendaTable as Record<string, unknown>)
          : '';
      body = [...paras, agenda].filter(Boolean).join('\n');
      closing = clip(String(payload.closing || 'ขอแสดงความนับถือ'), 200);
    }
  } else if (docType === 'PROJECT_PROPOSAL_OR_ATTACHMENT') {
    type = 'other';
    otherShowSignatures = true;
    number = '';
    headerSubtitle = clip(String(payload.subtitle || ''), 1000);
    const tbl =
      payload.budgetTable && typeof payload.budgetTable === 'object'
        ? formatTableMd(payload.budgetTable as Record<string, unknown>)
        : '';
    body = [
      payload.projectName ? `## ชื่อโครงการ\n${String(payload.projectName)}` : '',
      payload.rationale ? `## หลักการและเหตุผล\n${String(payload.rationale)}` : '',
      Array.isArray(payload.objectives) && payload.objectives.length
        ? `## วัตถุประสงค์\n${payload.objectives.map((o, i) => `${toThaiDigits(i + 1)}. ${String(o)}`).join('\n')}`
        : '',
      Array.isArray(payload.targets) && payload.targets.length
        ? `## กลุ่มเป้าหมาย\n${payload.targets.map((t, i) => `${toThaiDigits(i + 1)}. ${String(t)}`).join('\n')}`
        : '',
      payload.scheduleAndLocation
        ? `## ระยะเวลาและสถานที่ดำเนินการ\n${String(payload.scheduleAndLocation)}`
        : '',
      payload.budgetSummary ? `## งบประมาณ\n${String(payload.budgetSummary)}` : '',
      tbl,
    ]
      .filter(Boolean)
      .join('\n');
  } else {
    // PHOTO_SHEET
    type = 'other';
    otherShowSignatures = true;
    number = '';
    headerSubtitle = clip(String(payload.subtitle || ''), 1000);
    appendixTitle = clip([subject, headerSubtitle].filter(Boolean).join('\n'), 500);
    body = String(payload.certificationText || 'ขอรับรองว่าเป็นเอกสารที่ถูกต้อง');
  }

  const officer = signatories.procurementOfficer ?? {};
  const mayor = signatories.mayor ?? {};
  const signerPerson = type === 'internal' || type === 'other' ? officer : mayor;

  return documentSchema.parse({
    type,
    subject,
    headerSubtitle,
    number,
    date,
    organization: type === 'external' ? officeTitle : municipalityName,
    department: [sectionName, divisionName].filter(Boolean).join(' ') || divisionName,
    address: externalAddressLine,
    phone: type === 'internal' ? phoneDisplay : phoneShort,
    recipient,
    reference,
    attachments,
    bodyMode,
    body,
    background,
    facts,
    legalBasis,
    proposal,
    closing,
    otherShowSignatures,
    appendixTitle,
    signer: String(signerPerson.fullName || ''),
    position: String(signerPerson.position || ''),
    numeralStyle: 'thai',
    caseFolderSource: {
      caseId: folderId.slice(0, 200),
      itemId: itemId.slice(0, 200),
      stageId: stageId.slice(0, 200),
      folderName: clip(folderTitle, 300),
    },
  });
}

async function ensurePlaceholderPdfBytes(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  doc.addPage([595.28, 841.89]);
  return Buffer.from(await doc.save());
}

/**
 * Idempotent SQLite Migration:
 * 1. Migrates any rows from legacy `case_external_files` into Core's `document_attachments`.
 * 2. Converts any legacy inline `GENERATED_DOC` items in `case_folder_domain_state` into
 *    real `SavedDraft` rows in Core's `documents` table (reusing existing `case_core_drafts`
 *    bindings when present so zero Core edits are lost!), rewriting `CaseItem` into lightweight
 *    `CORE_DOCUMENT` pointers.
 * 3. Drops retired duplicate tables `case_core_drafts` and `case_external_files`.
 */
export async function migrateLegacyCasesToCore(
  conn: MigrationSqliteLike,
  scopeId = 'default',
): Promise<CaseMigrationResult> {
  const result: CaseMigrationResult = {
    migratedFolders: 0,
    migratedCoreDocuments: 0,
    migratedExternalFiles: 0,
    retiredLegacyTables: [],
  };

  // Ensure Core tables exist
  conn.exec(
    `CREATE TABLE IF NOT EXISTS documents (
      id TEXT PRIMARY KEY, data TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL, drive_file_id TEXT, synced_version INTEGER, deleted_at TEXT
    )`,
  );
  conn.exec(
    `CREATE TABLE IF NOT EXISTS document_attachments (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, pages INTEGER NOT NULL, file BLOB NOT NULL,
      created_at TEXT NOT NULL, original BLOB, original_name TEXT
    )`,
  );

  // 1. Migrate legacy `case_external_files` -> Core `document_attachments`
  if (tableExists(conn, 'case_external_files')) {
    const colRows = conn
      .prepare('PRAGMA table_info(case_external_files)')
      .all() as Array<{name: string}>;
    const cols = new Set(colRows.map(c => c.name));
    const hasPdfBytes = cols.has('pdf_bytes');
    const createdCol = cols.has('created_at')
      ? 'created_at'
      : cols.has('uploaded_at')
        ? 'uploaded_at'
        : "''";
    const rows = conn
      .prepare(
        `SELECT id, original_name, pages, bytes, ${hasPdfBytes ? 'pdf_bytes' : 'NULL AS pdf_bytes'}, ${createdCol} AS created_at FROM case_external_files`,
      )
      .all() as Array<{
      id: string;
      original_name: string;
      pages: number;
      bytes: Uint8Array;
      pdf_bytes: Uint8Array | null;
      created_at: string;
    }>;

    let placeholderPdf: Buffer | null = null;
    for (const row of rows) {
      const exists = conn
        .prepare('SELECT 1 FROM document_attachments WHERE id = ?')
        .get(row.id);
      if (!exists) {
        let pdfBuf: Buffer;
        if (row.pdf_bytes) {
          pdfBuf = Buffer.from(row.pdf_bytes);
        } else if (
          row.bytes &&
          row.bytes.length >= 4 &&
          row.bytes[0] === 0x25 &&
          row.bytes[1] === 0x50 &&
          row.bytes[2] === 0x44 &&
          row.bytes[3] === 0x46
        ) {
          pdfBuf = Buffer.from(row.bytes);
        } else {
          if (!placeholderPdf) placeholderPdf = await ensurePlaceholderPdfBytes();
          pdfBuf = placeholderPdf;
        }
        const safeName =
          String(row.original_name || 'attachment')
            .replace(/\.[^.]+$/, '')
            .slice(0, 230) + '.pdf';
        conn
          .prepare(
            'INSERT INTO document_attachments(id, name, pages, file, created_at, original, original_name) VALUES(?,?,?,?,?,?,?)',
          )
          .run(
            row.id,
            safeName,
            Math.max(1, Number(row.pages) || 1),
            pdfBuf,
            row.created_at || new Date().toISOString(),
            Buffer.from(row.bytes),
            row.original_name,
          );
        result.migratedExternalFiles += 1;
      }
    }
  }

  // 2. Read existing `case_core_drafts` bindings if present so we reuse already-bound Core drafts
  const boundDraftByKey = new Map<string, string>();
  if (tableExists(conn, 'case_core_drafts')) {
    const bindings = conn
      .prepare('SELECT folder_id, item_id, draft_id FROM case_core_drafts')
      .all() as Array<{folder_id: string; item_id: string; draft_id: string}>;
    for (const b of bindings) {
      const exists = conn
        .prepare('SELECT 1 FROM documents WHERE id = ? AND deleted_at IS NULL')
        .get(b.draft_id);
      if (exists) {
        boundDraftByKey.set(`${b.folder_id}:${b.item_id}`, b.draft_id);
      }
    }
  }

  // 3. Migrate `case_folder_domain_state` folders into Core-Native lightweight pointers
  if (tableExists(conn, 'case_folder_domain_state')) {
    const row = conn
      .prepare('SELECT data, version, updated_at FROM case_folder_domain_state WHERE id = ?')
      .get(scopeId) as {data: string; version: number; updated_at: string} | undefined;

    if (row) {
      const rawState = JSON.parse(row.data) as Record<string, unknown>;
      const rawFolders = Array.isArray(rawState.folders)
        ? (rawState.folders as Record<string, unknown>[])
        : [];
      const alreadyCoreNative = CaseDomainStateSchema.safeParse(rawState).success;

      if (!alreadyCoreNative || rawFolders.some(f => 'name' in f || 'agency' in f)) {
        const now = new Date().toISOString();
        const migratedFolders: CaseFolder[] = [];

        for (const f of rawFolders) {
          const folderId = String(f.id || randomUUID());
          const folderTitle = String(f.title || f.name || 'แฟ้มงานสารบรรณ').trim();
          const rawStatus = String(f.status || 'ACTIVE');
          const status: CaseFolder['status'] =
            rawStatus === 'COMPLETED'
              ? 'COMPLETED'
              : rawStatus === 'ARCHIVED'
                ? 'ARCHIVED'
                : 'ACTIVE';

          const rawStages = Array.isArray(f.stages)
            ? (f.stages as Record<string, unknown>[])
            : [];
          const stages = rawStages.length
            ? rawStages.map((s, idx) => ({
                id: String(s.id || `stage-${idx + 1}`),
                title: String(s.title || s.name || `รอบที่ ${idx + 1}`),
                order: typeof s.order === 'number' ? s.order : idx,
              }))
            : [{id: 'stage-1', title: 'รอบที่ 1 เอกสารหลัก', order: 0}];

          const rawVars = Array.isArray(f.variables)
            ? (f.variables as Record<string, unknown>[])
            : [];
          const variables = rawVars
            .filter(v => typeof v.key === 'string' && /^[A-Za-z_][A-Za-z0-9_]*$/.test(v.key))
            .map(v => ({
              key: String(v.key),
              label: String(v.label || v.key),
              value: String(v.value ?? ''),
              kind: (['text', 'date', 'number', 'money'].includes(String(v.kind))
                ? String(v.kind)
                : 'text') as 'text' | 'date' | 'number' | 'money',
            }));

          const rawItems = Array.isArray(f.items)
            ? (f.items as Record<string, unknown>[])
            : [];

          // Pass 1: map legacy itemId -> Core documentId so we can rewrite @ref tokens cleanly
          const legacyItemToDocId = new Map<string, string>();
          const stagedGenerated: Array<{
            item: Record<string, unknown>;
            itemId: string;
            stageId: string;
            order: number;
            copies: number;
            docId: string;
            alreadyBound: boolean;
          }> = [];

          for (const [idx, item] of rawItems.entries()) {
            if (item.kind === 'GENERATED_DOC') {
              const itemId = String(item.id || `item-${idx + 1}`);
              const existingBoundId = boundDraftByKey.get(`${folderId}:${itemId}`);
              const docId = existingBoundId || randomUUID();
              legacyItemToDocId.set(itemId, docId);
              stagedGenerated.push({
                item,
                itemId,
                stageId: String(item.stageId || stages[0].id),
                order: typeof item.order === 'number' ? item.order : idx,
                copies: Math.max(1, Number(item.copies) || 1),
                docId,
                alreadyBound: Boolean(existingBoundId),
              });
            }
          }

          const remapLegacyRefs = (text: string): string => {
            if (!text || !text.includes('{{ref:')) return text;
            return text.replace(
              /\{\{\s*ref:([^:}\s]+)(:(full|short))?\s*\}\}/g,
              (full, refId: string, suffix?: string) => {
                const mappedDocId = legacyItemToDocId.get(refId);
                return mappedDocId ? `{{ref:${mappedDocId}${suffix ?? ''}}}` : full;
              },
            );
          };

          const migratedItems: CaseItem[] = [];

          for (const g of stagedGenerated) {
            if (!g.alreadyBound) {
              const draft = legacyPayloadToCoreDraft(f, g.item);
              const remappedDraft: Draft = {
                ...draft,
                subject: remapLegacyRefs(draft.subject),
                reference: remapLegacyRefs(draft.reference),
                body: remapLegacyRefs(draft.body),
                background: remapLegacyRefs(draft.background),
                facts: remapLegacyRefs(draft.facts),
                legalBasis: remapLegacyRefs(draft.legalBasis),
                proposal: remapLegacyRefs(draft.proposal),
              };
              conn
                .prepare(
                  'INSERT OR IGNORE INTO documents(id, data, version, created_at, updated_at) VALUES(?,?,1,?,?)',
                )
                .run(g.docId, JSON.stringify(remappedDraft), now, now);
              result.migratedCoreDocuments += 1;
            } else {
              // Ensure existing bound Core draft has updated `caseId` in `caseFolderSource`
              const existingRow = conn
                .prepare('SELECT data FROM documents WHERE id = ?')
                .get(g.docId) as {data: string} | undefined;
              if (existingRow) {
                const parsed = documentSchema.parse(JSON.parse(existingRow.data));
                parsed.caseFolderSource = {
                  caseId: folderId.slice(0, 200),
                  itemId: g.itemId.slice(0, 200),
                  stageId: g.stageId.slice(0, 200),
                  folderName: clip(folderTitle, 300),
                };
                conn
                  .prepare('UPDATE documents SET data = ?, updated_at = ? WHERE id = ?')
                  .run(JSON.stringify(parsed), now, g.docId);
              }
            }

            const extOverride = g.item.externalOverride as Record<string, unknown> | undefined;
            const overrideAttId = extractFileIdFromPath(
              typeof extOverride?.storedPath === 'string' ? extOverride.storedPath : undefined,
            );

            migratedItems.push({
              kind: 'CORE_DOCUMENT',
              id: g.itemId,
              stageId: g.stageId,
              order: g.order,
              documentId: g.docId,
              copies: g.copies,
              ...(overrideAttId ? {externalOverrideAttachmentId: overrideAttId} : {}),
              ...(typeof extOverride?.note === 'string'
                ? {externalOverrideNote: extOverride.note}
                : {}),
            });
          }

          for (const [idx, item] of rawItems.entries()) {
            if (item.kind === 'CORE_DOCUMENT') {
              migratedItems.push({
                kind: 'CORE_DOCUMENT',
                id: String(item.id || `item-${idx + 1}`),
                stageId: String(item.stageId || stages[0].id),
                order: typeof item.order === 'number' ? item.order : idx,
                documentId: String(item.documentId),
                copies: Math.max(1, Number(item.copies) || 1),
                ...(typeof item.externalOverrideAttachmentId === 'string'
                  ? {externalOverrideAttachmentId: item.externalOverrideAttachmentId}
                  : {}),
              });
            } else if (item.kind === 'EXTERNAL_FILE_SLOT') {
              const attId =
                typeof item.attachmentId === 'string'
                  ? item.attachmentId
                  : extractFileIdFromPath(
                      typeof item.uploadedFilePath === 'string' ? item.uploadedFilePath : undefined,
                    );
              const behavior =
                item.binderBehavior === 'EMBED_UPLOADED_FILE' ||
                item.exportBehavior === 'EMBED_UPLOADED_FILE'
                  ? 'EMBED_UPLOADED_FILE'
                  : 'PRINT_DIVIDER_CHECKLIST';
              migratedItems.push({
                kind: 'EXTERNAL_FILE_SLOT',
                id: String(item.id || `slot-${idx + 1}`),
                stageId: String(item.stageId || stages[0].id),
                order: typeof item.order === 'number' ? item.order : idx,
                title: String(item.title || 'เอกสารแนบภายนอก'),
                externalDocNo: typeof item.externalDocNo === 'string' ? item.externalDocNo : undefined,
                externalDate: typeof item.externalDate === 'string' ? item.externalDate : undefined,
                stampReminderNote:
                  typeof item.stampReminderNote === 'string' ? item.stampReminderNote : undefined,
                copies: Math.max(1, Number(item.copies) || 1),
                ...(attId ? {attachmentId: attId} : {}),
                binderBehavior: behavior,
              });
            } else if (item.kind === 'LINKED_MODULE_REF') {
              migratedItems.push({
                kind: 'LINKED_MODULE_REF',
                id: String(item.id || `link-${idx + 1}`),
                stageId: String(item.stageId || stages[0].id),
                order: typeof item.order === 'number' ? item.order : idx,
                targetModule: (['PROCUREMENT', 'INVENTORY_REQUISITION', 'INVENTORY_ASSET_LOAN'].includes(
                  String(item.targetModule),
                )
                  ? String(item.targetModule)
                  : 'PROCUREMENT') as 'PROCUREMENT' | 'INVENTORY_REQUISITION' | 'INVENTORY_ASSET_LOAN',
                targetId: String(item.targetId || 'PENDING_LINK'),
                ...(typeof item.title === 'string' ? {title: item.title} : {}),
                includePdfInBinder: item.includePdfInBinder !== false,
              });
            }
          }

          migratedFolders.push(
            CaseFolderSchema.parse({
              id: folderId,
              title: folderTitle,
              fiscalYearBE: Number(f.fiscalYearBE) || 2570,
              status,
              category: String(f.category || 'โครงการทั่วไป'),
              description: String(f.description || ''),
              stages,
              variables,
              items: migratedItems,
              ...(typeof f.blueprintSourceId === 'string'
                ? {blueprintSourceId: f.blueprintSourceId}
                : {}),
              createdAt: String(f.createdAt || now),
              updatedAt: now,
            }),
          );
          result.migratedFolders += 1;
        }

        const nextState: CaseDomainState = CaseDomainStateSchema.parse({
          folders: migratedFolders,
          blueprints: [],
        });

        conn
          .prepare('UPDATE case_folder_domain_state SET data = ?, version = ?, updated_at = ? WHERE id = ?')
          .run(JSON.stringify(nextState), Number(row.version) + 1, now, scopeId);
      }
    }
  }

  // 4. Retire duplicate legacy tables once migration completes safely
  for (const legacyTable of ['case_core_drafts', 'case_external_files']) {
    if (tableExists(conn, legacyTable)) {
      conn.exec(`DROP TABLE IF EXISTS ${legacyTable}`);
      result.retiredLegacyTables.push(legacyTable);
    }
  }

  return result;
}
