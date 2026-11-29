import {toThaiDigits} from '../procurement/formatting';
import {getMaterialStockTotals} from './fifo-engine';
import type {AssetItem, AssetLoan, InventoryDomainState, MaterialItem, RequisitionStatus} from './types';

export const DELETE_CONFIRM_KEYWORD = 'ยืนยันการลบ';

export type MaterialDeletionMode =
  | 'BLOCKED_BY_PENDING'
  | 'ARCHIVE_ONLY'
  | 'HARD_DELETE_ALLOWED';

export interface BlockingRequisitionRef {
  id: string;
  requisitionRunningNo: string;
  fiscalYearBE: number;
  label: string;
  status: RequisitionStatus;
}

export interface MaterialDeletionEvaluation {
  material: MaterialItem;
  mode: MaterialDeletionMode;
  blockingRequisitions: BlockingRequisitionRef[];
  committedIssueCount: number;
  lotCount: number;
  remainingQty: number;
  ledgerCount: number;
  reasonSummary: string;
}

export class MaterialDeletionGuardError extends Error {
  readonly code: 'NOT_FOUND' | 'INVALID_CONFIRMATION' | 'BLOCKED_BY_PENDING';
  readonly blockingRequisitions?: BlockingRequisitionRef[];

  constructor(
    code: 'NOT_FOUND' | 'INVALID_CONFIRMATION' | 'BLOCKED_BY_PENDING',
    message: string,
    blockingRequisitions?: BlockingRequisitionRef[],
  ) {
    super(message);
    this.name = 'MaterialDeletionGuardError';
    this.code = code;
    this.blockingRequisitions = blockingRequisitions;
  }
}

export function isValidDeleteConfirmation(
  materialName: string,
  confirmationText: string,
): boolean {
  const trimmed = confirmationText.trim();
  if (!trimmed) return false;
  return trimmed === DELETE_CONFIRM_KEYWORD || trimmed === materialName.trim();
}

export function evaluateMaterialDeletion(
  state: InventoryDomainState,
  materialId: string,
): MaterialDeletionEvaluation {
  const material = state.materials.find(m => m.id === materialId);
  if (!material) {
    throw new MaterialDeletionGuardError(
      'NOT_FOUND',
      'ไม่พบรายการวัสดุที่ต้องการลบในระบบ',
    );
  }

  const blockingRequisitions: BlockingRequisitionRef[] = state.requisitions
    .filter(
      r =>
        (r.status === 'DRAFT' || r.status === 'PENDING_SIGNATURE') &&
        r.lines.some(line => line.materialId === materialId),
    )
    .map(r => ({
      id: r.id,
      requisitionRunningNo: r.requisitionRunningNo,
      fiscalYearBE: r.fiscalYearBE,
      label: `บว. ${toThaiDigits(r.requisitionRunningNo)}/${toThaiDigits(String(r.fiscalYearBE))}`,
      status: r.status,
    }));

  const ledgerEntriesForItem = state.ledger.filter(e => e.materialId === materialId);
  const lotsForItem = state.lots.filter(l => l.materialId === materialId);
  const totals = getMaterialStockTotals(state.lots, materialId);

  const committedLedgerIssues = ledgerEntriesForItem.filter(e => e.outQty > 0).length;
  const committedReqLines = state.requisitions.filter(
    r => r.status === 'COMMITTED' && r.lines.some(line => line.materialId === materialId),
  ).length;
  const committedIssueCount = Math.max(committedLedgerIssues, committedReqLines);

  if (blockingRequisitions.length > 0) {
    const refs = blockingRequisitions.map(b => b.label).join(', ');
    return {
      material,
      mode: 'BLOCKED_BY_PENDING',
      blockingRequisitions,
      committedIssueCount,
      lotCount: lotsForItem.length,
      remainingQty: totals.remainingQty,
      ledgerCount: ledgerEntriesForItem.length,
      reasonSummary: `ไม่สามารถลบหรือปิดใช้งานได้ เนื่องจากมีใบเบิกค้างดำเนินการ (${refs}) กรุณายกเลิกหรือยืนยันใบเบิกก่อน`,
    };
  }

  if (committedIssueCount > 0) {
    return {
      material,
      mode: 'ARCHIVE_ONLY',
      blockingRequisitions: [],
      committedIssueCount,
      lotCount: lotsForItem.length,
      remainingQty: totals.remainingQty,
      ledgerCount: ledgerEntriesForItem.length,
      reasonSummary: `วัสดุนี้มีประวัติการเบิกจ่ายแล้ว ${toThaiDigits(String(committedIssueCount))} รายการ ระบบจะ "ปิดใช้งานถาวร (Archive)" เพื่อรักษาความถูกต้องของบัญชีวัสดุ (INV-02) และรายงานประจำปี (INV-04)`,
    };
  }

  return {
    material,
    mode: 'HARD_DELETE_ALLOWED',
    blockingRequisitions: [],
    committedIssueCount: 0,
    lotCount: lotsForItem.length,
    remainingQty: totals.remainingQty,
    ledgerCount: ledgerEntriesForItem.length,
    reasonSummary:
      lotsForItem.length > 0
        ? `วัสดุนี้ยังไม่เคยมีการเบิกจ่ายจริง ระบบจะลบรายการวัสดุ ล็อตตั้งต้น (${toThaiDigits(String(lotsForItem.length))} ล็อต) และรูปภาพออกอย่างถาวร`
        : 'วัสดุนี้ยังไม่มีประวัติการเบิกจ่าย ระบบจะลบรายการและรูปภาพออกอย่างถาวร',
  };
}

export interface ExecuteMaterialDeletionResult {
  action: 'DELETED' | 'ARCHIVED';
  mode: 'HARD_DELETE_ALLOWED' | 'ARCHIVE_ONLY';
  state: InventoryDomainState;
  material: MaterialItem;
  cleanupPhotoDriveFileId?: string;
  cleanupPhotoUrl?: string;
  reason?: string;
}

export function executeMaterialDeletion(
  state: InventoryDomainState,
  materialId: string,
  confirmationText: string,
  reason?: string,
): ExecuteMaterialDeletionResult {
  const evaluation = evaluateMaterialDeletion(state, materialId);

  if (!isValidDeleteConfirmation(evaluation.material.name, confirmationText)) {
    throw new MaterialDeletionGuardError(
      'INVALID_CONFIRMATION',
      `ข้อความยืนยันไม่ถูกต้อง กรุณาพิมพ์ "${DELETE_CONFIRM_KEYWORD}" หรือชื่อวัสดุ "${evaluation.material.name}" ให้ตรงกัน`,
    );
  }

  if (evaluation.mode === 'BLOCKED_BY_PENDING') {
    throw new MaterialDeletionGuardError(
      'BLOCKED_BY_PENDING',
      evaluation.reasonSummary,
      evaluation.blockingRequisitions,
    );
  }

  const cleanReason = reason?.trim() || undefined;

  if (evaluation.mode === 'ARCHIVE_ONLY') {
    const archived: MaterialItem = {
      ...evaluation.material,
      isArchived: true,
      updatedAt: new Date().toISOString(),
    };
    return {
      action: 'ARCHIVED',
      mode: 'ARCHIVE_ONLY',
      material: archived,
      reason: cleanReason,
      state: {
        ...state,
        materials: state.materials.map(m => (m.id === materialId ? archived : m)),
      },
    };
  }

  // Rule C: HARD_DELETE_ALLOWED — remove material, its unissued lots, and its unissued ledger rows
  return {
    action: 'DELETED',
    mode: 'HARD_DELETE_ALLOWED',
    material: evaluation.material,
    cleanupPhotoDriveFileId: evaluation.material.photoDriveFileId,
    cleanupPhotoUrl: evaluation.material.photoUrl,
    reason: cleanReason,
    state: {
      ...state,
      materials: state.materials.filter(m => m.id !== materialId),
      lots: state.lots.filter(l => l.materialId !== materialId),
      ledger: state.ledger.filter(e => e.materialId !== materialId),
    },
  };
}

// ─── Phase 20: Two-Step Safe Asset Deletion Guard ─────────────────────────────────

export type AssetDeletionMode =
  | 'BLOCKED_BY_ACTIVE_LOAN'
  | 'ARCHIVE_ONLY'
  | 'HARD_DELETE_ALLOWED';

export interface AssetDeletionEvaluation {
  asset: AssetItem;
  mode: AssetDeletionMode;
  activeLoan?: AssetLoan;
  loanHistoryCount: number;
  reasonSummary: string;
}

export class AssetDeletionGuardError extends Error {
  readonly code: 'NOT_FOUND' | 'INVALID_CONFIRMATION' | 'BLOCKED_BY_ACTIVE_LOAN';
  readonly activeLoan?: AssetLoan;

  constructor(
    code: 'NOT_FOUND' | 'INVALID_CONFIRMATION' | 'BLOCKED_BY_ACTIVE_LOAN',
    message: string,
    activeLoan?: AssetLoan,
  ) {
    super(message);
    this.name = 'AssetDeletionGuardError';
    this.code = code;
    this.activeLoan = activeLoan;
  }
}

export function evaluateAssetDeletion(
  state: InventoryDomainState,
  assetId: string,
): AssetDeletionEvaluation {
  const asset = state.assets.find(a => a.id === assetId);
  if (!asset) {
    throw new AssetDeletionGuardError('NOT_FOUND', 'ไม่พบรายการครุภัณฑ์ที่ต้องการลบในระบบ');
  }

  const loansForAsset = state.assetLoans.filter(l => l.assetId === assetId);
  const activeLoan = loansForAsset.find(
    l => l.status === 'ACTIVE_LOAN' || l.status === 'PENDING_SIGNATURE',
  );

  if (activeLoan || asset.conditionStatus === 'LOANED') {
    const borrower = activeLoan?.borrowerName || 'ผู้ยืมปัจจุบัน';
    return {
      asset,
      mode: 'BLOCKED_BY_ACTIVE_LOAN',
      activeLoan,
      loanHistoryCount: loansForAsset.length,
      reasonSummary: `ไม่สามารถลบได้ เนื่องจากครุภัณฑ์กำลังถูกยืมโดย ${borrower} กรุณารับคืนก่อนดำเนินการ`,
    };
  }

  if (loansForAsset.length > 0) {
    return {
      asset,
      mode: 'ARCHIVE_ONLY',
      loanHistoryCount: loansForAsset.length,
      reasonSummary: `ครุภัณฑ์นี้มีประวัติการยืม-คืน ${loansForAsset.length} รายการ ระบบจะปิดใช้งาน (Archive) เพื่อคงประวัติ INV-03`,
    };
  }

  return {
    asset,
    mode: 'HARD_DELETE_ALLOWED',
    loanHistoryCount: 0,
    reasonSummary: 'ครุภัณฑ์นี้ยังไม่มีประวัติการยืม-คืน ระบบจะลบรายการและรูปภาพออกอย่างถาวร',
  };
}

export interface ExecuteAssetDeletionResult {
  action: 'DELETED' | 'ARCHIVED';
  mode: 'HARD_DELETE_ALLOWED' | 'ARCHIVE_ONLY';
  state: InventoryDomainState;
  asset: AssetItem;
  cleanupPhotoDriveFileId?: string;
  cleanupPhotoUrl?: string;
  reason?: string;
}

export function executeAssetDeletion(
  state: InventoryDomainState,
  assetId: string,
  confirmationText: string,
  reason?: string,
): ExecuteAssetDeletionResult {
  const evaluation = evaluateAssetDeletion(state, assetId);

  if (!isValidDeleteConfirmation(evaluation.asset.name, confirmationText)) {
    throw new AssetDeletionGuardError(
      'INVALID_CONFIRMATION',
      `ข้อความยืนยันไม่ถูกต้อง กรุณาพิมพ์ "${DELETE_CONFIRM_KEYWORD}" หรือชื่อครุภัณฑ์ "${evaluation.asset.name}"`,
    );
  }

  if (evaluation.mode === 'BLOCKED_BY_ACTIVE_LOAN') {
    throw new AssetDeletionGuardError(
      'BLOCKED_BY_ACTIVE_LOAN',
      evaluation.reasonSummary,
      evaluation.activeLoan,
    );
  }

  const cleanReason = reason?.trim() || undefined;

  if (evaluation.mode === 'ARCHIVE_ONLY') {
    const archived: AssetItem = {
      ...evaluation.asset,
      isArchived: true,
      updatedAt: new Date().toISOString(),
    };
    return {
      action: 'ARCHIVED',
      mode: 'ARCHIVE_ONLY',
      asset: archived,
      reason: cleanReason,
      state: {
        ...state,
        assets: state.assets.map(a => (a.id === assetId ? archived : a)),
      },
    };
  }

  return {
    action: 'DELETED',
    mode: 'HARD_DELETE_ALLOWED',
    asset: evaluation.asset,
    cleanupPhotoDriveFileId: evaluation.asset.photoDriveFileId,
    cleanupPhotoUrl: evaluation.asset.photoUrl,
    reason: cleanReason,
    state: {
      ...state,
      assets: state.assets.filter(a => a.id !== assetId),
    },
  };
}
