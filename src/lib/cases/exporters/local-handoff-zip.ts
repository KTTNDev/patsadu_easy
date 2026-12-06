import 'server-only';
import JSZip from 'jszip';
import type {Draft, SavedDraft} from '../../document';
import {withWordRenderer} from '../../word';
import {computeProcurementCase} from '../../procurement/calculations';
import {packageDocxZip} from '../../procurement/exporters/docx/zip-packager';
import {defaultAgency} from '../../procurement/presets/default-agency';
import type {AgencyConfig, ProcurementCaseInput} from '../../procurement/types';
import {buildInv01RequisitionForm, buildInv03AssetLoanForm} from '../../inventory/templates/build-forms';
import {renderInventoryDocx} from '../../inventory/templates/docx/render-inv-docx';
import type {InventoryDomainState} from '../../inventory/types';
import {resolveCaseTokensForDraft} from '../resolver';
import {buildCaseRoadmap, buildRoadmapChecklistText, renderRoadmapChecklistDocx} from '../roadmap';
import type {CaseFolder, LinkedModuleSummary} from '../types';
import {sanitizeCaseFileName} from './portable-archive';

export interface LocalHandoffZipOptions {
  draftsById: ReadonlyMap<string, SavedDraft | Draft>;
  highlightBlanks?: boolean;
  includeRoadmapFiles?: boolean;
  includeAttachmentsAndLinked?: boolean;
  stageId?: string;
  linkedSummaries?: ReadonlyMap<string, LinkedModuleSummary>;
  procurementCases?: readonly ProcurementCaseInput[];
  procurementAgencies?: ReadonlyMap<string, AgencyConfig>;
  inventoryState?: InventoryDomainState;
  resolveAttachment?: (attachmentId: string | undefined) => {
    originalName: string;
    pdfBytes: Buffer;
    originalBytes: Buffer;
    isDocx: boolean;
  } | null;
  resolveLegalPdf?: (legalId: string | undefined) => {
    id: string;
    title: string;
    fileName: string;
    pdfBytes: Buffer;
  } | null;
}

export interface LocalHandoffZipResult {
  zipBytes: Buffer;
  fileName: string;
  fileList: string[];
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export async function buildLocalHandoffZip(
  folder: CaseFolder,
  options: LocalHandoffZipOptions,
): Promise<LocalHandoffZipResult> {
  const {draftsById} = options;
  const highlightBlanks = options.highlightBlanks ?? true;
  const includeRoadmapFiles = options.includeRoadmapFiles ?? true;
  const includeAttachmentsAndLinked = options.includeAttachmentsAndLinked ?? true;
  const linkedSummaries = options.linkedSummaries;

  const zip = new JSZip();
  const fileList: string[] = [];

  const filteredFolder: CaseFolder = options.stageId
    ? {
        ...folder,
        stages: folder.stages.filter(s => s.id === options.stageId),
        items: folder.items.filter(i => i.stageId === options.stageId),
      }
    : folder;

  const roadmapRows = buildCaseRoadmap(filteredFolder, draftsById, linkedSummaries);

  if (includeRoadmapFiles) {
    const roadmapDocx = await renderRoadmapChecklistDocx(filteredFolder, draftsById, linkedSummaries);
    const roadmapTxt = buildRoadmapChecklistText(filteredFolder, draftsById, linkedSummaries);
    zip.file('00_ลายแทงและเช็กลิสต์แฟ้มงาน.docx', roadmapDocx);
    zip.file('00_ลายแทงและเช็กลิสต์แฟ้มงาน.txt', Buffer.from(roadmapTxt, 'utf8'));
    fileList.push('00_ลายแทงและเช็กลิสต์แฟ้มงาน.docx', '00_ลายแทงและเช็กลิสต์แฟ้มงาน.txt');
  }

  const stageOrderIndex = new Map<string, number>();
  [...filteredFolder.stages]
    .sort((a, b) => a.order - b.order)
    .forEach((stage, idx) => stageOrderIndex.set(stage.id, idx + 1));

  const itemById = new Map(filteredFolder.items.map(i => [i.id, i]));
  const procById = new Map((options.procurementCases ?? []).map(p => [p.id, p]));

  await withWordRenderer(async renderCoreWord => {
    for (const row of roadmapRows) {
      const item = itemById.get(row.itemId);
      if (!item) continue;

      const stageIdx = stageOrderIndex.get(row.stageId) ?? 1;
      const stageFolder = `${pad2(stageIdx)}_${sanitizeCaseFileName(row.stageTitle, `stage-${stageIdx}`).slice(0, 48)}`;
      const seqPrefix = pad2(row.sequence);

      if (item.kind === 'CORE_DOCUMENT') {
        const draft = draftsById.get(item.documentId);
        if (draft) {
          const resolved = resolveCaseTokensForDraft(draft, folder, draftsById, {
            highlightBlanks,
            linkedSummaries,
          });
          const baseName = `${seqPrefix}_${sanitizeCaseFileName(resolved.subject || row.title, draft.type).slice(0, 64)}`;
          const docxBuffer = await renderCoreWord(resolved, {highlightBlanks});
          const entryPath = `${stageFolder}/${baseName}.docx`;
          zip.file(entryPath, docxBuffer);
          fileList.push(entryPath);
        }

        if (includeAttachmentsAndLinked && item.externalOverrideAttachmentId) {
          const att = options.resolveAttachment?.(item.externalOverrideAttachmentId);
          if (att) {
            const overridePath = `90_ฉบับแก้ไขภายนอก/${seqPrefix}_${sanitizeCaseFileName(att.originalName, 'override')}`;
            zip.file(overridePath, att.originalBytes);
            fileList.push(overridePath);
          }
        }
        continue;
      }

      if (item.kind === 'EXTERNAL_FILE_SLOT') {
        if (includeAttachmentsAndLinked && item.attachmentId) {
          const att = options.resolveAttachment?.(item.attachmentId);
          if (att) {
            const attachPath = `91_ไฟล์แนบภายนอก/${seqPrefix}_${sanitizeCaseFileName(att.originalName, 'attachment')}`;
            zip.file(attachPath, att.originalBytes);
            fileList.push(attachPath);
          }
        }
        continue;
      }

      if (item.kind === 'LINKED_MODULE_REF' && includeAttachmentsAndLinked) {
        if (item.targetModule === 'PROCUREMENT') {
          const proc = procById.get(item.targetId);
          if (proc) {
            try {
              const computed = computeProcurementCase(proc);
              const agency = options.procurementAgencies?.get(proc.id) ?? defaultAgency;
              const procZip = await packageDocxZip(computed, agency);
              const linkedPath = `92_เอกสารจากระบบที่ผูกไว้/${seqPrefix}_จัดซื้อจัดจ้าง_${sanitizeCaseFileName(
                proc.projectTitleShort || proc.id,
                'procurement',
              ).slice(0, 50)}.zip`;
              zip.file(linkedPath, procZip);
              fileList.push(linkedPath);
            } catch {
              // skip gracefully
            }
          }
        } else if (item.targetModule === 'INVENTORY_REQUISITION' && options.inventoryState) {
          const req = options.inventoryState.requisitions.find(r => r.id === item.targetId);
          if (req) {
            try {
              const form = buildInv01RequisitionForm(options.inventoryState, req, {
                agency: defaultAgency,
              });
              const buf = await renderInventoryDocx(form);
              const linkedPath = `92_เอกสารจากระบบที่ผูกไว้/${seqPrefix}_ใบเบิกพัสดุ_${sanitizeCaseFileName(
                req.requisitionRunningNo || req.id,
                'req',
              )}.docx`;
              zip.file(linkedPath, buf);
              fileList.push(linkedPath);
            } catch {
              // skip gracefully
            }
          }
        } else if (item.targetModule === 'LEGAL_DOCUMENT') {
          const legal = options.resolveLegalPdf?.(item.targetId);
          if (legal) {
            const linkedPath = `92_เอกสารจากระบบที่ผูกไว้/${seqPrefix}_ระเบียบกฎหมาย_${sanitizeCaseFileName(
              legal.title || legal.fileName,
              'legal',
            ).slice(0, 56)}.pdf`;
            zip.file(linkedPath, legal.pdfBytes);
            fileList.push(linkedPath);
          }
        } else if (item.targetModule === 'INVENTORY_ASSET_LOAN' && options.inventoryState) {
          const loan = options.inventoryState.assetLoans.find(l => l.id === item.targetId);
          if (loan) {
            try {
              const form = buildInv03AssetLoanForm(options.inventoryState, loan, {
                agency: defaultAgency,
              });
              const buf = await renderInventoryDocx(form);
              const linkedPath = `92_เอกสารจากระบบที่ผูกไว้/${seqPrefix}_ใบยืมครุภัณฑ์_${sanitizeCaseFileName(
                loan.loanRunningNo || loan.id,
                'loan',
              )}.docx`;
              zip.file(linkedPath, buf);
              fileList.push(linkedPath);
            } catch {
              // skip gracefully
            }
          }
        }
      }
    }
  });

  const zipBytes = await zip.generateAsync({type: 'nodebuffer', compression: 'DEFLATE'});
  const fileName = `${sanitizeCaseFileName(folder.title, 'case-handoff')}_ชุดส่งต่อWord.zip`;
  return {zipBytes, fileName, fileList};
}
