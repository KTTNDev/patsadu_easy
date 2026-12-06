import {computeProcurementCase} from '../procurement/calculations';
import {formatDocumentNumbers} from '../procurement/numbering';
import {validateProcurementCase} from '../procurement/validator';
import {cleanForExport, type StoredCase} from '../procurement/workspace/model';
import {ProcurementCaseInputSchema} from '../procurement/schema';
import type {InventoryDomainState} from '../inventory/types';
import type {CaseFolder, LinkedModuleRefItem, LinkedModuleSummary} from './types';

export interface CrossModuleLegalRecord {
  id: string;
  title: string;
  category: string;
  year: string;
  section: string;
  status: string;
  fileName: string | null;
  hasFile: boolean;
  updatedAt: string;
}

export interface CrossModuleSources {
  procurementCases?: ReadonlyArray<StoredCase>;
  inventoryState?: InventoryDomainState | null;
  legalRecords?: ReadonlyArray<CrossModuleLegalRecord>;
}

/**
 * Live read-only bridge pulling title, reference number, date, amount, and status
 * directly from Procurement (`procurement_domain_cases`) and Inventory (`inventory_domain_state`)
 * without duplicating data inside CaseFolder.
 */
export function resolveLinkedModuleItem(
  item: LinkedModuleRefItem,
  sources: CrossModuleSources,
): LinkedModuleSummary {
  if (item.targetModule === 'PROCUREMENT') {
    const record = sources.procurementCases?.find(c => c.caseInput.id === item.targetId);
    if (!record) {
      return {
        itemId: item.id,
        targetModule: item.targetModule,
        targetId: item.targetId,
        found: false,
        title: item.title || 'งานจัดซื้อจัดจ้าง',
        referenceNo: '',
        date: '',
        status: 'NOT_FOUND',
        isIncomplete: true,
        incompleteReasons: [`ไม่พบงานจัดซื้อจัดจ้างรหัส ${item.targetId}`],
        pdfAvailable: false,
      };
    }

    const cleaned = cleanForExport(record.caseInput);
    const parsed = ProcurementCaseInputSchema.safeParse(cleaned);
    if (!parsed.success) {
      const rawPo = record.caseInput.docs.doc10_purchaseOrder.runningNo;
      const fy =
        record.caseInput.docs.doc10_purchaseOrder.fiscalYearBE ??
        record.caseInput.budgetLine.fiscalYearBE;
      return {
        itemId: item.id,
        targetModule: item.targetModule,
        targetId: item.targetId,
        found: true,
        title:
          record.caseInput.projectTitleShort ||
          record.caseInput.budgetLine.categoryType ||
          item.title ||
          'งานจัดซื้อจัดจ้าง',
        referenceNo: rawPo ? `${record.agency.codes.poPrefix} ${rawPo}/${fy}` : '',
        date:
          record.caseInput.docs.doc10_purchaseOrder.date ||
          record.caseInput.docs.doc1_approvePrinciple.date ||
          '',
        status: record.tracker?.status || 'DRAFTED',
        isIncomplete: true,
        incompleteReasons: ['ข้อมูลงานจัดซื้อจัดจ้างยังไม่ครบตามเกณฑ์ส่งออก'],
        pdfAvailable: false,
      };
    }

    const computed = computeProcurementCase(parsed.data);
    const numbers = formatDocumentNumbers(parsed.data.docs, record.agency);
    const issues = validateProcurementCase(computed).filter(i => i.severity === 'ERROR');

    return {
      itemId: item.id,
      targetModule: item.targetModule,
      targetId: item.targetId,
      found: true,
      title: parsed.data.projectTitleShort || parsed.data.budgetLine.categoryType,
      referenceNo: numbers.doc10_purchaseOrder || numbers.doc1_approvePrinciple || '',
      date:
        parsed.data.docs.doc10_purchaseOrder.date ||
        parsed.data.docs.doc1_approvePrinciple.date ||
        '',
      totalAmount: computed.grandTotal,
      status: record.tracker?.status || (computed.workflowMode === 'EGP_OVER_5000' ? 'e-GP' : '≤ 5,000'),
      isIncomplete: issues.length > 0,
      incompleteReasons: issues.map(i => i.messageTh),
      pdfAvailable: true,
    };
  }

  if (item.targetModule === 'INVENTORY_REQUISITION') {
    const req = sources.inventoryState?.requisitions.find(r => r.id === item.targetId);
    if (!req) {
      return {
        itemId: item.id,
        targetModule: item.targetModule,
        targetId: item.targetId,
        found: false,
        title: item.title || 'ใบเบิกพัสดุ',
        referenceNo: '',
        date: '',
        status: 'NOT_FOUND',
        isIncomplete: true,
        incompleteReasons: [`ไม่พบใบเบิกพัสดุรหัส ${item.targetId}`],
        pdfAvailable: false,
      };
    }

    const totalAmount = req.lines.reduce(
      (sum, line) => sum + line.allocations.reduce((s, a) => s + a.lineAmount, 0),
      0,
    );
    const incompleteReasons: string[] = [];
    if (req.status === 'DRAFT') incompleteReasons.push('ใบเบิกพัสดุยังอยู่ในสถานะฉบับร่าง');
    if (req.status === 'CANCELLED') incompleteReasons.push('ใบเบิกพัสดุถูกยกเลิกแล้ว');

    return {
      itemId: item.id,
      targetModule: item.targetModule,
      targetId: item.targetId,
      found: true,
      title: req.purpose || `ใบเบิกพัสดุ (${req.requesterName})`,
      referenceNo: `บว. ${req.requisitionRunningNo}/${req.fiscalYearBE}`,
      date: req.requestDate,
      totalAmount,
      status: req.status,
      isIncomplete: incompleteReasons.length > 0,
      incompleteReasons,
      pdfAvailable: req.status !== 'CANCELLED',
    };
  }

  if (item.targetModule === 'LEGAL_DOCUMENT') {
    const law = sources.legalRecords?.find(l => l.id === item.targetId);
    if (!law) {
      return {
        itemId: item.id,
        targetModule: item.targetModule,
        targetId: item.targetId,
        found: false,
        title: item.title || 'ระเบียบ/กฎหมายประกอบ',
        referenceNo: '',
        date: '',
        status: 'NOT_FOUND',
        isIncomplete: true,
        incompleteReasons: [`ไม่พบระเบียบ/กฎหมายรหัส ${item.targetId} ในคลังกฎหมาย`],
        pdfAvailable: false,
      };
    }

    return {
      itemId: item.id,
      targetModule: item.targetModule,
      targetId: item.targetId,
      found: true,
      title: law.title,
      referenceNo: law.section || law.category || 'คลังกฎหมาย',
      date: law.year ? `พ.ศ. ${law.year}` : '',
      status: law.hasFile ? 'มีไฟล์ PDF พร้อมแนบ' : 'บันทึกข้อความ (ไม่มีไฟล์ PDF)',
      isIncomplete: false,
      incompleteReasons: [],
      pdfAvailable: law.hasFile,
    };
  }

  const loan = sources.inventoryState?.assetLoans.find(l => l.id === item.targetId);
  if (!loan) {
    return {
      itemId: item.id,
      targetModule: item.targetModule,
      targetId: item.targetId,
      found: false,
      title: item.title || 'ใบยืมครุภัณฑ์',
      referenceNo: '',
      date: '',
      status: 'NOT_FOUND',
      isIncomplete: true,
      incompleteReasons: [`ไม่พบใบยืมครุภัณฑ์รหัส ${item.targetId}`],
      pdfAvailable: false,
    };
  }

  const asset = sources.inventoryState?.assets.find(a => a.id === loan.assetId);
  return {
    itemId: item.id,
    targetModule: item.targetModule,
    targetId: item.targetId,
    found: true,
    title: asset ? `${asset.assetCode} ${asset.name}` : loan.purpose,
    referenceNo: `ยค. ${loan.loanRunningNo}/${loan.fiscalYearBE}`,
    date: loan.loanDate,
    status: loan.status,
    isIncomplete: loan.status === 'PENDING_SIGNATURE',
    incompleteReasons:
      loan.status === 'PENDING_SIGNATURE' ? ['ใบยืมครุภัณฑ์รอการลงนามอนุมัติ'] : [],
    pdfAvailable: true,
  };
}

export function resolveAllLinkedModules(
  folder: CaseFolder,
  sources: CrossModuleSources,
): Map<string, LinkedModuleSummary> {
  const map = new Map<string, LinkedModuleSummary>();
  for (const item of folder.items) {
    if (item.kind === 'LINKED_MODULE_REF') {
      map.set(item.id, resolveLinkedModuleItem(item, sources));
    }
  }
  return map;
}
