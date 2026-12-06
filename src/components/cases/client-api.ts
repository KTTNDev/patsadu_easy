'use client';
import {statusLabels, type SavedDraft} from '@/lib/document';
import {template, type DocumentType} from '@/lib/templates';
import {formatThaiDate, toThaiOfficialText} from '@/lib/procurement/formatting';
import {resolveCaseText} from '@/lib/cases/resolver';
import type {
  CaseBlueprint,
  CaseDomainState,
  CaseFolder,
  CaseItem,
  CaseValidationIssue,
  ExternalFileSlotItem,
  LinkedModuleRefItem,
  LinkedModuleSummary,
  LinkedModuleTarget,
  RoadmapRow,
} from '@/lib/cases/types';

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

export interface AvailableCoreDraftLink {
  id: string;
  type: DocumentType;
  typeName: string;
  subject: string;
  number: string;
  date: string;
  status: string;
  updatedAt: string;
  caseId?: string;
  folderName?: string;
}

export interface CaseDomainPayload {
  record: {
    data: CaseDomainState;
    version: number;
    updatedAt: string;
  };
  orgDefaults: {
    name: string;
    department: string;
    address: string;
    phone: string;
    prefix: string;
    signerName: string;
    signerPosition: string;
  };
  draftsById: Record<string, SavedDraft>;
  availableCoreDrafts: AvailableCoreDraftLink[];
  linkedSummariesByFolder: Record<string, Record<string, LinkedModuleSummary>>;
  availableProcurement: AvailableProcurementLink[];
  availableRequisitions: AvailableInventoryReqLink[];
  availableAssetLoans: AvailableAssetLoanLink[];
  availableLegalDocs?: AvailableLegalLink[];
  drive: {
    configured: boolean;
    connected: boolean;
    email: string;
  };
  createdId?: string;
  createdDocument?: SavedDraft;
}

export interface UploadedCaseFile {
  id: string;
  path: string;
  originalName: string;
  fileType: 'PDF' | 'DOCX' | 'IMAGE';
  pages: number;
  uploadedAt: string;
}

export interface PreviewHtmlResponse {
  html: string;
  coreType: DocumentType;
  title: string;
  documentId: string;
  validationIssues: CaseValidationIssue[];
  linkedSummaries: Record<string, LinkedModuleSummary>;
}

async function parseError(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as {
      error?: string;
      issues?: {messageTh?: string}[];
    };
    if (body.error) return body.error;
    if (Array.isArray(body.issues) && body.issues.length > 0) {
      return body.issues.map(i => i.messageTh).filter(Boolean).join('; ') || fallback;
    }
  } catch {
    // ignore JSON parse failure
  }
  return fallback;
}

export async function fetchCaseDomain(): Promise<CaseDomainPayload> {
  const res = await fetch('/api/cases/domain', {cache: 'no-store'});
  if (!res.ok) throw new Error(await parseError(res, 'โหลดข้อมูลแฟ้มงานสารบรรณไม่สำเร็จ'));
  return (await res.json()) as CaseDomainPayload;
}

export async function postCaseAction(body: Record<string, unknown>): Promise<CaseDomainPayload> {
  const res = await fetch('/api/cases/domain', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await parseError(res, 'บันทึกข้อมูลแฟ้มงานไม่สำเร็จ'));
  return (await res.json()) as CaseDomainPayload;
}

export async function uploadCaseAttachmentFile(file: File): Promise<UploadedCaseFile> {
  const form = new FormData();
  form.set('file', file);
  const res = await fetch('/api/cases/domain', {
    method: 'POST',
    body: form,
  });
  if (!res.ok) throw new Error(await parseError(res, 'อัปโหลดไฟล์แนบไม่สำเร็จ'));
  return (await res.json()) as UploadedCaseFile;
}

export async function fetchCasePreviewHtml(input: {
  folder: CaseFolder;
  itemId: string;
  highlightBlanks?: boolean;
}): Promise<PreviewHtmlResponse> {
  const res = await fetch('/api/cases/preview-html', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(input),
  });
  if (!res.ok) throw new Error(await parseError(res, 'สร้างตัวอย่างเอกสาร A4 ไม่สำเร็จ'));
  return (await res.json()) as PreviewHtmlResponse;
}

function filenameFromDisposition(header: string | null, fallback: string): string {
  if (!header) return fallback;
  const utf8Match = header.match(/filename\*=UTF-8''([^;\n]+)/i);
  if (utf8Match) {
    try {
      return decodeURIComponent(utf8Match[1]);
    } catch {
      return fallback;
    }
  }
  const simpleMatch = header.match(/filename="([^"]+)"/i);
  return simpleMatch ? simpleMatch[1] : fallback;
}

export async function downloadCaseExport(
  url: string,
  body: Record<string, unknown>,
  fallbackName: string,
): Promise<{fileName: string}> {
  const res = await fetch(url, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await parseError(res, 'ส่งออกเอกสารไม่สำเร็จ'));
  const blob = await res.blob();
  const fileName = filenameFromDisposition(res.headers.get('content-disposition'), fallbackName);
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 15000);
  return {fileName};
}

export async function importPortableArchive(archive: string | Record<string, unknown>): Promise<{
  ok: boolean;
  importedFolderId: string;
  folderName: string;
}> {
  const res = await fetch('/api/cases/export/portable', {
    method: 'PUT',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({archive, regenerateId: true, suffixImportedName: true}),
  });
  if (!res.ok) throw new Error(await parseError(res, 'นำเข้าไฟล์สำรองแฟ้มงานไม่สำเร็จ'));
  return (await res.json()) as {ok: boolean; importedFolderId: string; folderName: string};
}

export async function backupCaseToDrive(folder: CaseFolder): Promise<{
  ok: boolean;
  configured: boolean;
  connected: boolean;
  url?: string;
  message?: string;
}> {
  const res = await fetch('/api/cases/backup-drive', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({folder}),
  });
  if (!res.ok) throw new Error(await parseError(res, 'สำรองข้อมูลไปยัง Google Drive ไม่สำเร็จ'));
  return (await res.json()) as {
    ok: boolean;
    configured: boolean;
    connected: boolean;
    url?: string;
    message?: string;
  };
}

// ---------------------------------------------------------------------------
// Pure client-side factories & roadmap builder (no `docx` dependency!)
// ---------------------------------------------------------------------------

export function currentFiscalYearBE(): number {
  const now = new Date();
  return now.getFullYear() + 543 + (now.getMonth() >= 9 ? 1 : 0);
}

export function createBlankCaseFolder(input: {
  title: string;
  fiscalYearBE: number;
  category: string;
  description?: string;
  parentFolderId?: string;
}): CaseFolder {
  const now = new Date().toISOString();
  const stage1Id = `stage-${crypto.randomUUID().slice(0, 8)}`;
  const stage2Id = `stage-${crypto.randomUUID().slice(0, 8)}`;
  return {
    id: crypto.randomUUID(),
    ...(input.parentFolderId ? {parentFolderId: input.parentFolderId} : {}),
    title: input.title.trim(),
    fiscalYearBE: input.fiscalYearBE,
    category: input.category.trim() || 'โครงการทั่วไป',
    status: 'ACTIVE',
    description: input.description?.trim() ?? '',
    variables: [
      {key: 'projectName', label: 'ชื่อโครงการ', value: input.title.trim(), kind: 'text'},
      {key: 'eventDate', label: 'วันจัดงาน', value: '', kind: 'date'},
      {key: 'eventLocation', label: 'สถานที่', value: '', kind: 'text'},
      {key: 'budgetAmount', label: 'งบประมาณ (บาท)', value: '', kind: 'money'},
    ],
    stages: [
      {id: stage1Id, title: 'รอบที่ 1 ขออนุมัติโครงการและคำสั่ง', order: 0},
      {id: stage2Id, title: 'รอบที่ 2 ดำเนินงาน จัดซื้อ และเบิกจ่าย', order: 1},
    ],
    items: [],
    createdAt: now,
    updatedAt: now,
  };
}

export function createExternalSlotItem(
  stageId: string,
  order: number,
  title = 'เอกสารแนบ / แผ่นคั่น',
): ExternalFileSlotItem {
  return {
    id: `slot-${crypto.randomUUID().slice(0, 8)}`,
    order,
    stageId,
    copies: 1,
    kind: 'EXTERNAL_FILE_SLOT',
    title,
    externalDocNo: '',
    externalDate: '',
    binderBehavior: 'PRINT_DIVIDER_CHECKLIST',
    stampReminderNote: 'รับรองสำเนาถูกต้อง',
  };
}

export function createLinkedModuleItem(input: {
  stageId: string;
  order: number;
  targetModule: LinkedModuleTarget;
  targetId: string;
  title: string;
  includePdfInBinder?: boolean;
}): LinkedModuleRefItem {
  return {
    id: `link-${crypto.randomUUID().slice(0, 8)}`,
    order: input.order,
    stageId: input.stageId,
    kind: 'LINKED_MODULE_REF',
    targetModule: input.targetModule,
    targetId: input.targetId,
    title: input.title,
    includePdfInBinder: input.includePdfInBinder ?? true,
  };
}

export function buildClientRoadmap(
  folder: CaseFolder,
  draftsById: ReadonlyMap<string, SavedDraft>,
  linkedSummaries?: ReadonlyMap<string, LinkedModuleSummary>,
): RoadmapRow[] {
  const stageMap = new Map(folder.stages.map(s => [s.id, s]));
  const ordered = [...folder.items].sort((a, b) => {
    const sa = stageMap.get(a.stageId)?.order ?? 9999;
    const sb = stageMap.get(b.stageId)?.order ?? 9999;
    if (sa !== sb) return sa - sb;
    return a.order - b.order;
  });

  return ordered.map((item: CaseItem, index: number): RoadmapRow => {
    const stageTitle = stageMap.get(item.stageId)?.title ?? 'เอกสารทั่วไป';

    if (item.kind === 'CORE_DOCUMENT') {
      const draft = draftsById.get(item.documentId);
      if (!draft) {
        return {
          sequence: index + 1,
          stageId: item.stageId,
          stageTitle,
          itemId: item.id,
          kind: item.kind,
          documentId: item.documentId,
          docTypeLabel: 'เอกสาร Core',
          title: '[เอกสารอยู่ในถังขยะหรือถูกลบ]',
          referenceNo: '-',
          dateIso: '',
          dateThai: '-',
          copies: item.copies,
          statusBadge: 'ไม่พบในระบบ Core',
          isExternalOverride: false,
          isMissingCoreDraft: true,
        };
      }

      const tpl = template(draft.type);
      const resolvedTitle = resolveCaseText(folder, draft.subject || tpl.name, draftsById, {
        highlightBlanks: false,
        linkedSummaries,
      }).text;
      const refNo = draft.number?.trim()
        ? toThaiOfficialText(draft.number.trim())
        : draft.type === 'announcement'
          ? 'ไม่พิมพ์เลข'
          : 'รอจองเลข';
      const dateIso = draft.date || '';
      const dateThai =
        dateIso && /^\d{4}-\d{2}-\d{2}$/.test(dateIso) ? formatThaiDate(dateIso) : 'รอลงวันที่';
      const isOverride = Boolean(item.externalOverrideAttachmentId);
      const signedScanCount = draft.signedScanCount ?? 0;

      return {
        sequence: index + 1,
        stageId: item.stageId,
        stageTitle,
        itemId: item.id,
        kind: item.kind,
        documentId: draft.id,
        docTypeLabel: tpl.name,
        title: resolvedTitle,
        referenceNo: refNo,
        dateIso,
        dateThai,
        copies: item.copies,
        statusBadge: isOverride
          ? 'ใช้ฉบับแก้ไขภายนอก'
          : signedScanCount > 0
            ? `สแกนลงนามแล้ว (${signedScanCount})`
            : statusLabels[draft.status] ?? 'ร่าง',
        isExternalOverride: isOverride,
        overrideNote: item.externalOverrideNote,
      };
    }

    if (item.kind === 'EXTERNAL_FILE_SLOT') {
      const dateIso = item.externalDate || '';
      const dateThai =
        dateIso && /^\d{4}-\d{2}-\d{2}$/.test(dateIso)
          ? formatThaiDate(dateIso)
          : 'ยังไม่ระบุวันที่';
      const hasFile = Boolean(item.attachmentId);
      return {
        sequence: index + 1,
        stageId: item.stageId,
        stageTitle,
        itemId: item.id,
        kind: item.kind,
        docTypeLabel: 'เอกสารภายนอก',
        title: toThaiOfficialText(item.title),
        referenceNo: item.externalDocNo ? toThaiOfficialText(item.externalDocNo) : '-',
        dateIso,
        dateThai,
        copies: item.copies,
        statusBadge: hasFile
          ? item.binderBehavior === 'EMBED_UPLOADED_FILE'
            ? 'แนบไฟล์แล้ว (รวมเล่ม)'
            : 'แนบไฟล์แล้ว (พิมพ์แผ่นคั่น)'
          : 'แทรกเอกสารต้นฉบับ',
        isExternalOverride: false,
        stampReminderNote: item.stampReminderNote,
      };
    }

    const summary = linkedSummaries?.get(item.id);
    const modLabel =
      item.targetModule === 'PROCUREMENT'
        ? 'ผูกจัดซื้อจัดจ้าง'
        : item.targetModule === 'INVENTORY_REQUISITION'
          ? 'ผูกใบเบิกพัสดุ'
          : item.targetModule === 'LEGAL_DOCUMENT'
            ? 'ระเบียบ/กฎหมายประกอบ'
            : 'ผูกใบยืมครุภัณฑ์';
    const dateIso = summary?.date || '';
    const dateThai =
      dateIso && /^\d{4}-\d{2}-\d{2}$/.test(dateIso)
        ? formatThaiDate(dateIso)
        : dateIso
          ? toThaiOfficialText(dateIso)
          : item.targetModule === 'LEGAL_DOCUMENT'
            ? '-'
            : 'ยังไม่ระบุวันที่';

    return {
      sequence: index + 1,
      stageId: item.stageId,
      stageTitle,
      itemId: item.id,
      kind: item.kind,
      docTypeLabel: modLabel,
      title: summary?.title || item.title || modLabel,
      referenceNo: summary?.referenceNo ? toThaiOfficialText(summary.referenceNo) : 'ยังไม่ผูก',
      dateIso,
      dateThai,
      copies: 1,
      statusBadge: summary?.found
        ? summary.isIncomplete
          ? 'ข้อมูลยังไม่ครบ'
          : 'เชื่อมโยงสด'
        : 'ยังไม่ผูกข้อมูล',
      isExternalOverride: false,
      totalAmount: summary?.totalAmount,
    };
  });
}

export type {CaseBlueprint};
