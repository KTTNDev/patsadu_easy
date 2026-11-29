'use client';
import {useCallback, useEffect, useMemo, useState} from 'react';
import type {AssetLoan, Requisition} from '@/lib/inventory/types';
import {
  downloadInventoryExport,
  fetchInventoryDomain,
  postInventoryAction,
  type InventoryDomainPayload,
} from './client-api';
import {AssetLoanModal} from './modals/AssetLoanModal';
import {CommitSignatureModal} from './modals/CommitSignatureModal';
import {RequisitionModal} from './modals/RequisitionModal';
import {StockIntakeModal} from './modals/StockIntakeModal';
import {AnnualAuditTab} from './tabs/AnnualAuditTab';
import {AssetRegistryTab} from './tabs/AssetRegistryTab';
import {MaterialFifoTab} from './tabs/MaterialFifoTab';
import {ChalongLoadingOverlay} from './ChalongLoadingOverlay';
import {SafeDeleteDialog} from '../ui/SafeDeleteDialog';
import {DeveloperCreditFooter} from './DeveloperCreditFooter';
import './inventory-fifo.css';

export type FifoWorkspaceTab = 'materials' | 'assets' | 'audit';

interface Props {
  organization?: string;
  department?: string;
  onBusy?: (busy: boolean) => void;
}

export function InventoryWorkspace({organization, department, onBusy}: Props) {
  const [payload, setPayload] = useState<InventoryDomainPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState('กำลังโหลดข้อมูลคลังพัสดุ…');
  const [activeTab, setActiveTab] = useState<FifoWorkspaceTab>('materials');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Modal state
  const [showIntake, setShowIntake] = useState(false);
  const [showRequisition, setShowRequisition] = useState(false);
  const [commitTarget, setCommitTarget] = useState<Requisition | null>(null);
  const [cancelReqTarget, setCancelReqTarget] = useState<Requisition | null>(null);
  const [loanModal, setLoanModal] = useState<{mode: 'create' | 'return'; loan?: AssetLoan} | null>(null);

  useEffect(() => {
    onBusy?.(busy);
    return () => onBusy?.(false);
  }, [busy, onBusy]);

  const reload = useCallback(async () => {
    setError('');
    try {
      const next = await fetchInventoryDomain();
      setPayload(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'โหลดข้อมูลคลังพัสดุไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const runAction = useCallback(
    async (actionBody: Record<string, unknown>, successMessage: string): Promise<InventoryDomainPayload> => {
      if (!payload) throw new Error('ยังโหลดข้อมูลไม่เสร็จ');
      setBusyLabel('กำลังบันทึกข้อมูลคลังพัสดุ…');
      setBusy(true);
      setError('');
      setNotice('');
      try {
        const next = await postInventoryAction({
          ...actionBody,
          expectedVersion: payload.record.version,
        });
        setPayload(next);
        setNotice(successMessage);
        return next;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'บันทึกข้อมูลไม่สำเร็จ';
        setError(msg);
        // Refresh version if another tab/user updated it
        if (msg.includes('มีการบันทึกข้อมูลใหม่กว่า')) {
          void reload();
        }
        throw err;
      } finally {
        setBusy(false);
      }
    },
    [payload, reload],
  );

  const handleExport = useCallback(
    async (format: 'pdf' | 'docx', body: Record<string, unknown>, filename: string) => {
      setBusyLabel(format === 'pdf' ? 'กำลังสร้างไฟล์เอกสาร PDF (A4)…' : 'กำลังสร้างไฟล์เอกสาร Word (.docx)…');
      setBusy(true);
      setError('');
      setNotice('');
      try {
        await downloadInventoryExport(format, body, filename);
        setNotice(`ส่งออกไฟล์ ${filename} เรียบร้อยแล้ว`);
      } catch (err) {
        setError(err instanceof Error ? err.message : `ส่งออก ${format.toUpperCase()} ไม่สำเร็จ`);
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  const activeLoanAssetIds = useMemo(
    () =>
      new Set(
        (payload?.record.data.assetLoans ?? [])
          .filter(l => l.status === 'ACTIVE_LOAN' || l.status === 'PENDING_SIGNATURE')
          .map(l => l.assetId),
      ),
    [payload],
  );

  const division = department || payload?.context.agency?.divisionName || 'กองสวัสดิการสังคม';
  const municipality = organization || payload?.context.agency?.municipalityName || 'เทศบาลตำบลฉลอง';

  if (loading && !payload) {
    return (
      <div className="inv-shell" style={{minHeight: 320, position: 'relative'}}>
        <ChalongLoadingOverlay visible inline label="กำลังโหลดระบบบริหารคลังวัสดุ FIFO…" />
      </div>
    );
  }

  const state = payload?.record.data ?? {materials: [], lots: [], requisitions: [], ledger: [], assets: [], assetLoans: [], staffDirectory: []};

  return (
    <div className="inv-shell" data-testid="inventory-fifo-workspace">
      <ChalongLoadingOverlay visible={busy} label={busyLabel} />
      <div className="inv-head-bar">
        <div style={{display: 'flex', alignItems: 'center', gap: 12}}>
          <img
            src="/chalong-logo.jpg"
            alt="ตราเทศบาลตำบลฉลอง"
            width={38}
            height={38}
            style={{
              width: 38,
              height: 38,
              borderRadius: '9999px',
              objectFit: 'cover',
              border: '1px solid rgba(228, 228, 231, 0.9)',
              flexShrink: 0,
            }}
          />
          <div>
            <h2>คลังพัสดุและครุภัณฑ์</h2>
            <p>
              {division} · {municipality}
            </p>
          </div>
        </div>
        <div className="inv-tab-bar" role="tablist" aria-label="แท็บงานคลังพัสดุและครุภัณฑ์">
          <button
            type="button"
            className="inv-tab-btn"
            aria-pressed={activeTab === 'materials'}
            onClick={() => setActiveTab('materials')}
          >
            คลังวัสดุ &amp; เบิกจ่าย
          </button>
          <button
            type="button"
            className="inv-tab-btn"
            aria-pressed={activeTab === 'assets'}
            onClick={() => setActiveTab('assets')}
          >
            ครุภัณฑ์ &amp; ยืม-คืน
          </button>
          <button
            type="button"
            className="inv-tab-btn"
            aria-pressed={activeTab === 'audit'}
            onClick={() => setActiveTab('audit')}
          >
            รายงาน &amp; ตรวจนับประจำปี
          </button>
        </div>
      </div>

      {notice && (
        <div className="inv-banner inv-banner-ok" role="status">
          {notice}
        </div>
      )}
      {error && (
        <div className="inv-banner inv-banner-err" role="alert">
          {error}
        </div>
      )}

      {activeTab === 'materials' && (
        <MaterialFifoTab
          state={state}
          busy={busy}
          onOpenIntake={() => setShowIntake(true)}
          onOpenRequisition={() => setShowRequisition(true)}
          onOpenCommit={req => setCommitTarget(req)}
          onCancelRequisition={async req => {
            setCancelReqTarget(req);
          }}
          onUpdateMaterial={async (materialId, patch) => {
            await runAction(
              {action: 'updateMaterial', materialId, patch},
              'บันทึกการแก้ไขข้อมูลวัสดุเรียบร้อยแล้ว',
            );
          }}
          onDeleteMaterial={async (materialId, confirmationText, reason) => {
            await runAction(
              {action: 'deleteMaterial', materialId, confirmationText, reason},
              'ดำเนินการลบ/ปิดใช้งานรายการพัสดุเรียบร้อยแล้ว',
            );
          }}
          onExport={handleExport}
        />
      )}

      {activeTab === 'assets' && (
        <AssetRegistryTab
          state={state}
          defaultLocation={division}
          busy={busy}
          onUploadPhoto={async file => {
            const form = new FormData();
            form.set('file', file);
            const res = await fetch('/api/inventory/photos', {method: 'POST', body: form});
            const data = (await res.json().catch(() => ({}))) as {
              fileId?: string;
              previewUrl?: string;
              error?: string;
            };
            if (!res.ok || !data.fileId || !data.previewUrl) {
              throw new Error(data.error || 'อัปโหลดรูปภาพไม่สำเร็จ');
            }
            return {fileId: data.fileId, previewUrl: data.previewUrl};
          }}
          onSaveAsset={async asset => {
            await runAction({action: 'saveAsset', asset}, 'บันทึกทะเบียนครุภัณฑ์เรียบร้อยแล้ว');
          }}
          onMoveAssetLocation={async input => {
            await runAction(
              {action: 'moveAssetLocation', ...input},
              `ย้ายที่เก็บครุภัณฑ์ไปที่ "${input.toLocation}" เรียบร้อยแล้ว`,
            );
          }}
          onDeleteAsset={async input => {
            await runAction(
              {action: 'deleteAsset', ...input},
              'ดำเนินการลบ/จัดเก็บครุภัณฑ์เรียบร้อยแล้ว',
            );
          }}
          onOpenCreateLoan={() => setLoanModal({mode: 'create'})}
          onOpenReturnLoan={loan => setLoanModal({mode: 'return', loan})}
          onExport={handleExport}
        />
      )}

      {activeTab === 'audit' && (
        <AnnualAuditTab
          state={state}
          busy={busy}
          onExport={handleExport}
          onCarryForward={async (fromFiscalYearBE, toFiscalYearBE) => {
            await runAction(
              {action: 'carryForward', fromFiscalYearBE, toFiscalYearBE},
              `ปิดงบปีงบประมาณ พ.ศ. ${fromFiscalYearBE} และยกยอดทุกล็อต FIFO ไปตั้งยอดยกมาต้นปี พ.ศ. ${toFiscalYearBE} (1 ต.ค.) เรียบร้อยแล้ว`,
            );
          }}
          onArchiveLocalYear={async (fy, landscapeStockCard) => {
            setBusy(true);
            setError('');
            setNotice('');
            try {
              const res = await fetch('/api/handover-archive', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({
                  action: 'archiveInventoryYear',
                  fiscalYearBE: fy,
                  includePdf: false,
                  landscapeStockCard,
                }),
              });
              const data = (await res.json()) as {
                folder?: string;
                created?: number;
                updated?: number;
                unchanged?: number;
                archivedPrevious?: number;
                error?: string;
                issues?: Array<{messageTh?: string}>;
              };
              if (!res.ok) {
                throw new Error(
                  data.error || data.issues?.map(i => i.messageTh).filter(Boolean).join('; ') || 'จัดเก็บแฟ้มลงเครื่องไม่สำเร็จ',
                );
              }
              setNotice(
                `จัดเก็บแฟ้มพัสดุปีงบ ${fy} ลงโฟลเดอร์แล้ว: ${data.folder} (สร้างใหม่ ${data.created ?? 0} · อัปเดต ${data.updated ?? 0} · เหมือนเดิม ${data.unchanged ?? 0})`,
              );
            } catch (err) {
              setError(err instanceof Error ? err.message : 'จัดเก็บแฟ้มพัสดุลงเครื่องไม่สำเร็จ');
            } finally {
              setBusy(false);
            }
          }}
        />
      )}

      {showIntake && (
        <StockIntakeModal
          materials={state.materials}
          procurementCases={payload?.procurementCases ?? []}
          defaultLocation={division}
          busy={busy}
          onClose={() => setShowIntake(false)}
          onImportProcurement={async caseId => {
            await runAction({action: 'importProcurement', caseId}, 'นำเข้าวัสดุจากงานจัดซื้อจัดจ้างเข้าคลังเรียบร้อยแล้ว');
            setShowIntake(false);
          }}
          onManualIntake={async body => {
            await runAction({action: 'intake', ...body}, 'บันทึกรับวัสดุเข้าคลังและลงบัญชีเดบิทเรียบร้อยแล้ว');
            setShowIntake(false);
          }}
        />
      )}

      {showRequisition && (
        <RequisitionModal
          materials={state.materials}
          lots={state.lots}
          defaultDivision={division}
          defaultMunicipality={municipality}
          busy={busy}
          onClose={() => setShowRequisition(false)}
          onSubmit={async (body, printAfter) => {
            const res = await runAction(
              {action: 'createRequisition', ...body},
              'สร้างใบเบิกและจองยอดรอเซ็นรับของจริงเรียบร้อยแล้ว',
            );
            setShowRequisition(false);
            if (printAfter !== 'none' && res.createdId) {
              const req = res.record.data.requisitions.find(r => r.id === res.createdId);
              const label = req ? `${req.requisitionRunningNo}-${req.fiscalYearBE}` : 'requisition';
              await handleExport(
                printAfter,
                {kind: 'INV-01', requisitionId: res.createdId},
                `ใบเบิกวัสดุ-${label}.${printAfter}`,
              );
            }
          }}
        />
      )}

      {commitTarget && (
        <CommitSignatureModal
          requisition={commitTarget}
          materials={state.materials}
          busy={busy}
          onClose={() => setCommitTarget(null)}
          onConfirmCommit={async (committedDate, signedScanAttachmentPath) => {
            await runAction(
              {
                action: 'transitionRequisition',
                requisitionId: commitTarget.id,
                transition: 'COMMIT_AFTER_SIGNATURE',
                committedDate,
                signedScanAttachmentPath,
              },
              `ยืนยันตัดสต๊อกใบเบิก ${commitTarget.requisitionRunningNo}/${commitTarget.fiscalYearBE} และบันทึกบัญชีวัสดุ (INV-02) เรียบร้อยแล้ว`,
            );
            setCommitTarget(null);
          }}
        />
      )}

      {loanModal && (
        <AssetLoanModal
          mode={loanModal.mode}
          assets={state.assets}
          activeLoanAssetIds={activeLoanAssetIds}
          loanToReturn={loanModal.loan}
          defaultDepartment={division}
          busy={busy}
          onClose={() => setLoanModal(null)}
          onCreateLoan={async (body, printAfter) => {
            const res = await runAction({action: 'createAssetLoan', ...body}, 'บันทึกใบยืมครุภัณฑ์เรียบร้อยแล้ว');
            setLoanModal(null);
            if (printAfter !== 'none' && res.createdId) {
              const loan = res.record.data.assetLoans.find(l => l.id === res.createdId);
              const label = loan ? `${loan.loanRunningNo}-${loan.fiscalYearBE}` : 'loan';
              await handleExport(printAfter, {kind: 'INV-03', loanId: res.createdId}, `ใบยืมครุภัณฑ์-${label}.${printAfter}`);
            }
          }}
          onReturnLoan={async (loanId, actualReturnDate, conditionAfter) => {
            await runAction(
              {
                action: 'transitionAssetLoan',
                loanId,
                transition: 'RETURN',
                actualReturnDate,
                conditionAfter,
              },
              'บันทึกรับคืนครุภัณฑ์เรียบร้อยแล้ว',
            );
            setLoanModal(null);
          }}
        />
      )}

      <DeveloperCreditFooter />
      <SafeDeleteDialog
        open={Boolean(cancelReqTarget)}
        title="ยืนยันยกเลิกใบเบิกพัสดุ"
        itemName={
          cancelReqTarget
            ? `ใบเบิก ${cancelReqTarget.requisitionRunningNo}/${cancelReqTarget.fiscalYearBE} (${cancelReqTarget.requesterName})`
            : undefined
        }
        description="ระบบจะยกเลิกใบเบิกและคืนยอดจองกลับเข้าคลัง"
        confirmLabel="ยืนยันยกเลิกใบเบิก"
        busy={busy}
        onCancel={() => setCancelReqTarget(null)}
        onConfirm={async () => {
          const req = cancelReqTarget;
          if (!req) return;
          setCancelReqTarget(null);
          await runAction(
            {action: 'transitionRequisition', requisitionId: req.id, transition: 'CANCEL'},
            `ยกเลิกใบเบิก ${req.requisitionRunningNo}/${req.fiscalYearBE} และคืนยอดจองแล้ว`,
          );
        }}
      />
    </div>
  );
}
