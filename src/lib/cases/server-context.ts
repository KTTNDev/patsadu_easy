import 'server-only';
import {randomUUID} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {PDFDocument} from 'pdf-lib';
import {
  attachmentTable,
  createProcurementExternalAttachment,
  readAttachment,
} from '../attachments';
import {db, getSetting, listDrafts, readDraft} from '../db';
import {documentSchema, newDraft, type Draft, type SavedDraft} from '../document';
import {storageConfig} from '../storage';
import {template, type DocumentType} from '../templates';
import {sqliteInventoryRepository} from '../inventory/server-context';
import type {InventoryDomainState} from '../inventory/types';
import {computeProcurementCase} from '../procurement/calculations';
import {formatDocumentNumbers} from '../procurement/numbering';
import {defaultAgency} from '../procurement/presets/default-agency';
import {ProcurementCaseInputSchema} from '../procurement/schema';
import {sqliteRepository as procurementRepo} from '../procurement/storage/sqlite';
import type {AgencyConfig, ProcurementCaseInput} from '../procurement/types';
import {cleanForExport, type StoredCase} from '../procurement/workspace/model';
import {
  resolveAllLinkedModules,
  type CrossModuleLegalRecord,
  type CrossModuleSources,
} from './cross-module-linker';
import {migrateLegacyCasesToCore, type MigrationSqliteLike} from './migrate-to-core';
import {createSqliteCaseRepository, type CaseSqliteLike} from './repository';
import {resolveCaseTokensForDraft} from './resolver';
import type {CaseFolder, LinkedModuleSummary} from './types';

const migratedDbs = new WeakSet<object>();

function getMigratedDb(): CaseSqliteLike {
  const conn = db();
  if (!migratedDbs.has(conn)) {
    migratedDbs.add(conn);
    // Run idempotent migration synchronously for non-DOCX rows (or fire-and-forget safe fallback)
    void migrateLegacyCasesToCore(conn as unknown as MigrationSqliteLike).catch(() => {
      // Non-fatal if DB is read-only or empty
    });
  }
  return conn as unknown as CaseSqliteLike;
}

export async function ensureCasesMigrated(): Promise<void> {
  const conn = db();
  await migrateLegacyCasesToCore(conn as unknown as MigrationSqliteLike);
  migratedDbs.add(conn);
}

export const sqliteCaseRepository = createSqliteCaseRepository(getMigratedDb);

export interface CoreOrganizationDefaults {
  name: string;
  department: string;
  address: string;
  phone: string;
  prefix: string;
  signerName: string;
  signerPosition: string;
}

/**
 * Reads live agency & signatory defaults directly from Core `settings` (no duplicate snapshots!).
 */
export function readCoreOrganizationDefaults(): CoreOrganizationDefaults {
  let savedOrg: Partial<CoreOrganizationDefaults> = {};
  try {
    const raw = getSetting('organization');
    if (raw) savedOrg = JSON.parse(raw) as Partial<CoreOrganizationDefaults>;
  } catch {
    // ignore invalid JSON
  }

  let signerName = '';
  let signerPosition = '';
  try {
    const master = procurementRepo.getMasterData().data;
    const mayor = master.people.find(p => p.id === master.signatories.mayor);
    if (mayor) {
      signerName = mayor.fullName;
      signerPosition = mayor.position;
    }
  } catch {
    // optional
  }

  return {
    name: savedOrg.name?.trim() || defaultAgency.municipalityName,
    department: savedOrg.department?.trim() || defaultAgency.divisionName,
    address: savedOrg.address?.trim() || defaultAgency.externalAddressLine,
    phone: savedOrg.phone?.trim() || defaultAgency.phoneDisplay,
    prefix: savedOrg.prefix?.trim() || defaultAgency.codes.externalLetterPrefix,
    signerName,
    signerPosition,
  };
}

export function loadAllCoreDraftsMap(): Map<string, SavedDraft> {
  const map = new Map<string, SavedDraft>();
  for (const d of listDrafts()) {
    map.set(d.id, d);
  }
  return map;
}

export function loadCoreDraftsForFolder(folder: CaseFolder): Map<string, SavedDraft> {
  const map = new Map<string, SavedDraft>();
  for (const item of folder.items) {
    if (item.kind !== 'CORE_DOCUMENT') continue;
    try {
      map.set(item.documentId, readDraft(item.documentId));
    } catch {
      // Soft-deleted or missing Core draft: handled gracefully in roadmap & validator
    }
  }
  return map;
}

/**
 * Builds a Quick Blank Core Draft for ANY of Core's 13 official templates (`templates.ts`),
 * pre-populated with Core's live agency settings ready for Core `renderWord()`.
 */
export function buildQuickBlankCoreDraft(
  templateId: DocumentType,
  options: {
    title?: string;
    highlightBlanks?: boolean;
  } = {},
): Draft {
  const hl = options.highlightBlanks ?? true;
  const org = readCoreOrganizationDefaults();
  const base = newDraft(templateId);
  const tpl = template(templateId);
  const placeholder = (label: string) =>
    hl ? `[${label}]` : '....................................................';

  const prefix =
    templateId === 'internal'
      ? defaultAgency.codes.internalMemoPrefix
      : org.prefix || defaultAgency.codes.externalLetterPrefix;

  const number =
    templateId === 'announcement'
      ? ''
      : templateId === 'internal' || templateId === 'external'
        ? `${prefix}/${hl ? '[เลขที่]' : ''}`
        : '';

  return documentSchema.parse({
    ...base,
    type: templateId,
    subject: options.title?.trim() || placeholder(`พิมพ์ชื่อเรื่อง${tpl.name}ที่นี่`),
    number,
    date: '',
    organization: templateId === 'external' ? defaultAgency.officeTitle : org.name,
    department: org.department,
    address: org.address,
    phone: org.phone,
    recipient:
      templateId === 'internal'
        ? `นายก${org.name}`
        : templateId === 'external'
          ? placeholder('พิมพ์ตำแหน่งผู้รับหนังสือ')
          : '',
    bodyMode: templateId === 'internal' ? 'structured' : 'free',
    background: templateId === 'internal' ? placeholder('พิมพ์เนื้อหาเรื่องเดิมที่นี่') : '',
    facts: templateId === 'internal' ? placeholder('พิมพ์ข้อเท็จจริงที่นี่') : '',
    legalBasis: templateId === 'internal' ? placeholder('พิมพ์ข้อระเบียบ/กฎหมายที่เกี่ยวข้องที่นี่') : '',
    proposal: templateId === 'internal' ? placeholder('พิมพ์ข้อพิจารณาและข้อเสนอที่นี่') : '',
    body:
      templateId === 'internal'
        ? ''
        : `${placeholder(`พิมพ์เนื้อหา${tpl.name}ย่อหน้าที่ ๑ ที่นี่`)}\n${placeholder('พิมพ์เนื้อหาย่อหน้าที่ ๒ ที่นี่')}`,
    closing:
      templateId === 'internal'
        ? 'จึงเรียนมาเพื่อโปรดพิจารณา'
        : templateId === 'external'
          ? 'ขอแสดงความนับถือ'
          : '',
    signer: org.signerName,
    position: org.signerPosition,
    numeralStyle: 'thai',
  });
}

/**
 * Stores an external file (PDF, image, or Word `.docx` override) directly into Core's
 * `document_attachments` table (zero duplicate `case_external_files` table!).
 */
export async function saveCaseAttachmentToCore(file: File): Promise<{
  id: string;
  path: string;
  originalName: string;
  fileType: 'PDF' | 'DOCX' | 'IMAGE';
  pages: number;
  uploadedAt: string;
}> {
  const lower = (file.name || '').toLowerCase();
  const isDocx =
    lower.endsWith('.docx') ||
    file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

  if (!isDocx) {
    const saved = await createProcurementExternalAttachment(file);
    const fileType = lower.endsWith('.pdf') ? 'PDF' : 'IMAGE';
    return {
      id: saved.id,
      path: `/api/attachments/${saved.id}`,
      originalName: saved.originalName,
      fileType,
      pages: saved.pages,
      uploadedAt: saved.uploadedAt,
    };
  }

  if (!file.size || file.size > 25 * 1024 * 1024) {
    throw new Error('รองรับไฟล์ Word (.docx) ขนาดไม่เกิน 25 MB');
  }
  const raw = Buffer.from(await file.arrayBuffer());
  if (raw.length < 4 || raw[0] !== 0x50 || raw[1] !== 0x4b) {
    throw new Error('ไฟล์ Word (.docx) ไม่ถูกต้อง');
  }

  const placeholder = await PDFDocument.create();
  placeholder.addPage([595.28, 841.89]);
  const placeholderPdf = Buffer.from(await placeholder.save());

  const id = randomUUID();
  const originalName = (file.name || 'override.docx').replace(/[\\/\x00-\x1f]/g, '_').slice(0, 230);
  const name = originalName.replace(/\.[^.]+$/, '') + '.pdf';
  const uploadedAt = new Date().toISOString();

  attachmentTable();
  db()
    .prepare(
      'INSERT INTO document_attachments(id, name, pages, file, created_at, original, original_name) VALUES(?,?,?,?,?,?,?)',
    )
    .run(id, name, 1, placeholderPdf, uploadedAt, raw, originalName);

  try {
    const folder = path.join(storageConfig().localFolder, 'เอกสารแนบ');
    fs.mkdirSync(folder, {recursive: true});
    fs.writeFileSync(path.join(folder, `${id}-original`), raw);
  } catch {
    // non-fatal
  }

  return {
    id,
    path: `/api/attachments/${id}`,
    originalName,
    fileType: 'DOCX',
    pages: 1,
    uploadedAt,
  };
}

export function readCoreAttachmentSafe(attachmentId: string | undefined): {
  id: string;
  originalName: string;
  pdfBytes: Buffer;
  originalBytes: Buffer;
  isDocx: boolean;
} | null {
  if (!attachmentId) return null;
  try {
    const att = readAttachment(attachmentId);
    const originalName = att.originalName || att.name;
    const isDocx = originalName.toLowerCase().endsWith('.docx');
    return {
      id: att.id,
      originalName,
      pdfBytes: att.file,
      originalBytes: att.original ?? att.file,
      isDocx,
    };
  } catch {
    return null;
  }
}

export function resolveDraftTokensWithLiveCase(
  draft: Draft,
  options: {highlightBlanks?: boolean} = {},
): Draft {
  if (!draft.caseFolderSource?.caseId) return draft;
  try {
    const state = sqliteCaseRepository.load().data;
    const folder = state.folders.find(f => f.id === draft.caseFolderSource!.caseId);
    if (!folder) return draft;
    const draftsById = loadCoreDraftsForFolder(folder);
    const linkedSummaries = resolveLinkedSummariesForFolder(folder);
    return resolveCaseTokensForDraft(draft, folder, draftsById, {
      highlightBlanks: options.highlightBlanks,
      linkedSummaries,
    });
  } catch {
    return draft;
  }
}

// ---------------------------------------------------------------------------
// Cross-Module Picker Loaders (Procurement + Inventory)
// ---------------------------------------------------------------------------

export interface AvailableProcurementLink {
  id: string;
  title: string;
  poNumber: string;
  date: string;
  fiscalYearBE: number;
  grandTotal: number;
  vendorName: string;
  methodLabel: string;
}

export interface AvailableInventoryReqLink {
  id: string;
  runningNo: string;
  fiscalYearBE: number;
  requestDate: string;
  requesterName: string;
  purpose: string;
  status: string;
  totalValue: number;
}

export interface AvailableAssetLoanLink {
  id: string;
  runningNo: string;
  fiscalYearBE: number;
  loanDate: string;
  borrowerName: string;
  assetName: string;
  status: string;
}

export interface AvailableLegalLink {
  id: string;
  title: string;
  category: string;
  year: string;
  section: string;
  status: string;
  fileName: string | null;
  hasFile: boolean;
}

export function readLegalLibraryPdfSafe(legalId: string | undefined): {
  id: string;
  title: string;
  fileName: string;
  pdfBytes: Buffer;
} | null {
  if (!legalId) return null;
  try {
    const row = db()
      .prepare('SELECT id, data, file, file_name FROM legal_library WHERE id = ?')
      .get(legalId) as
      | {id: string; data: string; file: Uint8Array | Buffer | null; file_name: string | null}
      | undefined;
    if (!row?.file || row.file.byteLength === 0) return null;
    const parsed = JSON.parse(row.data) as {title?: string};
    return {
      id: row.id,
      title: parsed.title || 'ระเบียบกฎหมาย',
      fileName: row.file_name || 'legal-reference.pdf',
      pdfBytes: Buffer.from(row.file),
    };
  } catch {
    return null;
  }
}

export interface LoadedCrossModuleContext {
  sources: CrossModuleSources;
  procurementInputs: ProcurementCaseInput[];
  procurementAgencies: ReadonlyMap<string, AgencyConfig>;
  availableProcurement: AvailableProcurementLink[];
  availableRequisitions: AvailableInventoryReqLink[];
  availableAssetLoans: AvailableAssetLoanLink[];
  availableLegalDocs: AvailableLegalLink[];
}

export function loadCrossModuleContext(): LoadedCrossModuleContext {
  const storedProcurementCases: StoredCase[] = [];
  const procurementInputs: ProcurementCaseInput[] = [];
  const procurementAgencies = new Map<string, AgencyConfig>();
  const availableProcurement: AvailableProcurementLink[] = [];

  try {
    for (const record of procurementRepo.listCases()) {
      storedProcurementCases.push(record);
      const agency = record.agency ?? defaultAgency;
      procurementAgencies.set(record.caseInput.id, agency);
      const parsed = ProcurementCaseInputSchema.safeParse(cleanForExport(record.caseInput));
      if (!parsed.success) {
        const rawPo = record.caseInput.docs.doc10_purchaseOrder.runningNo;
        const fy =
          record.caseInput.docs.doc10_purchaseOrder.fiscalYearBE ??
          record.caseInput.budgetLine.fiscalYearBE;
        availableProcurement.push({
          id: record.caseInput.id,
          title:
            record.caseInput.projectTitleShort ||
            record.caseInput.budgetLine.categoryType ||
            'งานจัดซื้อจัดจ้าง',
          poNumber: rawPo ? `${agency.codes.poPrefix} ${rawPo}/${fy}` : '',
          date:
            record.caseInput.docs.doc10_purchaseOrder.date ||
            record.caseInput.docs.doc1_approvePrinciple.date ||
            '',
          fiscalYearBE: record.caseInput.budgetLine.fiscalYearBE,
          grandTotal: record.caseInput.items.reduce((s, item) => s + item.quantity * item.unitPrice, 0),
          vendorName: record.caseInput.vendor.shopName || record.caseInput.vendor.contactPersonName || '',
          methodLabel: record.caseInput.workflowModeOverride === 'EGP_OVER_5000' ? 'e-GP' : '≤ 5,000 บาท',
        });
        continue;
      }
      const c = parsed.data;
      procurementInputs.push(c);
      let grandTotal = 0;
      let isEgp = c.workflowModeOverride === 'EGP_OVER_5000';
      let poNumber = c.docs.doc10_purchaseOrder.runningNo
        ? `${agency.codes.poPrefix} ${c.docs.doc10_purchaseOrder.runningNo}/${c.docs.doc10_purchaseOrder.fiscalYearBE ?? c.budgetLine.fiscalYearBE}`
        : '';
      try {
        const computed = computeProcurementCase(c);
        grandTotal = computed.grandTotal;
        isEgp = computed.workflowMode === 'EGP_OVER_5000';
        const formatted = formatDocumentNumbers(c.docs, agency);
        if (formatted.doc10_purchaseOrder) poNumber = formatted.doc10_purchaseOrder;
      } catch {
        grandTotal = c.items.reduce((s, item) => s + item.quantity * item.unitPrice, 0);
      }
      availableProcurement.push({
        id: c.id,
        title: c.projectTitleShort || c.budgetLine.categoryType || 'งานจัดซื้อจัดจ้าง',
        poNumber,
        date: c.docs.doc10_purchaseOrder.date || c.docs.doc1_approvePrinciple.date || '',
        fiscalYearBE: c.budgetLine.fiscalYearBE,
        grandTotal,
        vendorName: c.vendor.shopName || c.vendor.contactPersonName || '',
        methodLabel: isEgp ? 'e-GP' : '≤ 5,000 บาท',
      });
    }
  } catch {
    // graceful
  }

  let inventoryState: InventoryDomainState | undefined;
  const availableRequisitions: AvailableInventoryReqLink[] = [];
  const availableAssetLoans: AvailableAssetLoanLink[] = [];
  try {
    inventoryState = sqliteInventoryRepository.load().data;
    const assetById = new Map(inventoryState.assets.map(a => [a.id, a]));
    for (const req of inventoryState.requisitions) {
      const totalValue = req.lines.reduce(
        (sum, line) => sum + line.allocations.reduce((s, a) => s + a.lineAmount, 0),
        0,
      );
      availableRequisitions.push({
        id: req.id,
        runningNo: req.requisitionRunningNo,
        fiscalYearBE: req.fiscalYearBE,
        requestDate: req.requestDate,
        requesterName: req.requesterName,
        purpose: req.purpose || 'เบิกวัสดุสำนักงาน',
        status: req.status,
        totalValue,
      });
    }
    for (const loan of inventoryState.assetLoans) {
      const asset = assetById.get(loan.assetId);
      availableAssetLoans.push({
        id: loan.id,
        runningNo: loan.loanRunningNo,
        fiscalYearBE: loan.fiscalYearBE,
        loanDate: loan.loanDate,
        borrowerName: loan.borrowerName,
        assetName: asset ? `${asset.assetCode} ${asset.name}` : loan.purpose,
        status: loan.status,
      });
    }
  } catch {
    // graceful
  }

  const legalRecords: CrossModuleLegalRecord[] = [];
  const availableLegalDocs: AvailableLegalLink[] = [];
  try {
    const rows = db()
      .prepare(
        'SELECT id, data, file_name, updated_at, (file IS NOT NULL AND length(file) > 0) AS has_file FROM legal_library ORDER BY updated_at DESC',
      )
      .all() as Array<{
      id: string;
      data: string;
      file_name: string | null;
      updated_at: string;
      has_file: number;
    }>;
    for (const r of rows) {
      try {
        const d = JSON.parse(r.data) as {
          title?: string;
          category?: string;
          year?: string;
          section?: string;
          status?: string;
        };
        const rec: CrossModuleLegalRecord = {
          id: r.id,
          title: d.title || 'ระเบียบ/กฎหมาย',
          category: d.category || 'อื่น ๆ',
          year: d.year || '',
          section: d.section || '',
          status: d.status || 'unchecked',
          fileName: r.file_name || null,
          hasFile: Boolean(r.has_file),
          updatedAt: r.updated_at || '',
        };
        legalRecords.push(rec);
        availableLegalDocs.push({
          id: rec.id,
          title: rec.title,
          category: rec.category,
          year: rec.year,
          section: rec.section,
          status: rec.status,
          fileName: rec.fileName,
          hasFile: rec.hasFile,
        });
      } catch {
        // skip malformed row
      }
    }
  } catch {
    // legal_library table may not exist in minimal unit-test DBs
  }

  return {
    sources: {procurementCases: storedProcurementCases, inventoryState, legalRecords},
    procurementInputs,
    procurementAgencies,
    availableProcurement,
    availableRequisitions,
    availableAssetLoans,
    availableLegalDocs,
  };
}

export function resolveLinkedSummariesForFolder(
  folder: CaseFolder,
  sources?: CrossModuleSources,
): Map<string, LinkedModuleSummary> {
  const ctxSources = sources ?? loadCrossModuleContext().sources;
  return resolveAllLinkedModules(folder, ctxSources);
}
