'use client';
import {useMemo, useState} from 'react';
import {
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Minus,
  PackagePlus,
  Plus,
  PlusCircle,
  Save,
  X,
} from 'lucide-react';
import {toArabicDigits} from '@/lib/inventory/arabic-format';
import type {MobileMaterialSummary} from '@/lib/inventory/mobile-service';
import type {InventoryMovementEvent, InventoryViewTab} from '@/lib/inventory/movement-timeline';
import type {Requisition} from '@/lib/inventory/types';
import {ItemPhotoThumb} from '../components/ItemPhotoThumb';
import {PendingQueueView} from './PendingQueueView';
import {StockManageView} from './StockManageView';

export type InspectSubTab = 'cycle' | 'manage' | 'pending';

interface Props {
  materials: MobileMaterialSummary[];
  allMaterials: MobileMaterialSummary[];
  timeline: InventoryMovementEvent[];
  latestByMaterial: Map<string, InventoryMovementEvent>;
  viewTab: InventoryViewTab;
  onViewTabChange: (tab: InventoryViewTab) => void;
  pendingRequisitions: Requisition[];
  allRequisitions?: Requisition[];
  busy: boolean;
  initialSubTab?: InspectSubTab;
  onSubTabChange?: (next: InspectSubTab) => void;
  onOpenIntake: (materialId?: string) => void;
  onOpenCreateItem: () => void;
  onOpenDetail: (item: MobileMaterialSummary) => void;
  onUploadSignedPhoto: (file: File) => Promise<{fileId: string; previewUrl: string}>;
  onEditRequisition: (req: Requisition) => void;
  onPrintRequisition: (req: Requisition) => void;
  onPrintFiscalYearBinder?: (fiscalYearBE: number, includePending: boolean) => void;
  onDownloadFiscalYearBinderDocx?: (fiscalYearBE: number, includePending: boolean) => Promise<void>;
  onCommitRequisition: (reqId: string, signedPhotoUrl?: string) => Promise<void>;
  onCancelRequisition: (reqId: string) => Promise<void>;
  onSubmitCycleCount: (
    items: Array<{
      materialId: string;
      materialName: string;
      systemQty: number;
      actualQty: number;
      unit: string;
    }>,
  ) => Promise<void>;
}

export function StockInspectAndManageView({
  materials,
  allMaterials,
  timeline,
  latestByMaterial,
  viewTab,
  onViewTabChange,
  pendingRequisitions,
  allRequisitions = [],
  busy,
  initialSubTab = 'cycle',
  onSubTabChange,
  onOpenIntake,
  onOpenCreateItem,
  onOpenDetail,
  onUploadSignedPhoto,
  onEditRequisition,
  onPrintRequisition,
  onPrintFiscalYearBinder,
  onDownloadFiscalYearBinderDocx,
  onCommitRequisition,
  onCancelRequisition,
  onSubmitCycleCount,
}: Props) {
  const [subTab, setSubTab] = useState<InspectSubTab>(initialSubTab);
  const selectSubTab = (next: InspectSubTab) => {
    setSubTab(next);
    onSubTabChange?.(next);
  };
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [savingCycle, setSavingCycle] = useState(false);
  const [fabSheetOpen, setFabSheetOpen] = useState(false);
  const activeMaterialCount = useMemo(
    () => allMaterials.filter(m => !m.isArchived).length,
    [allMaterials],
  );

  const cycleRows = useMemo(
    () =>
      materials.map(m => {
        const systemQty = m.remainingQty;
        const actualQty = counts[m.id] ?? systemQty;
        const diff = actualQty - systemQty;
        return {material: m, systemQty, actualQty, diff};
      }),
    [materials, counts],
  );

  const setActual = (id: string, nextVal: number) => {
    setCounts(prev => ({...prev, [id]: Math.max(0, Math.round(nextVal * 100) / 100)}));
  };

  async function handleSaveCycle() {
    if (cycleRows.length === 0) return;
    setSavingCycle(true);
    try {
      await onSubmitCycleCount(
        cycleRows.map(r => ({
          materialId: r.material.id,
          materialName: r.material.name,
          systemQty: r.systemQty,
          actualQty: r.actualQty,
          unit: r.material.unit,
        })),
      );
    } finally {
      setSavingCycle(false);
    }
  }

  return (
    <div style={{display: 'flex', flexDirection: 'column', gap: 10}}>
      {/* 3 Clean Sub-Pills */}
      <div
        role="tablist"
        aria-label="หมวดตรวจพัสดุ"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
          gap: 6,
          padding: 4,
          borderRadius: 12,
          background: '#E2E8F0',
        }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'cycle'}
          onClick={() => selectSubTab('cycle')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 4,
            padding: '8px 4px',
            borderRadius: 9,
            border: 'none',
            fontSize: '0.76rem',
            fontWeight: 700,
            cursor: 'pointer',
            background: subTab === 'cycle' ? '#FFFFFF' : 'transparent',
            color: subTab === 'cycle' ? '#05386B' : '#475569',
          }}
        >
          <ClipboardList size={14} />
          ตรวจนับสต๊อก
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'manage'}
          onClick={() => selectSubTab('manage')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 4,
            padding: '8px 4px',
            borderRadius: 9,
            border: 'none',
            fontSize: '0.76rem',
            fontWeight: 700,
            cursor: 'pointer',
            background: subTab === 'manage' ? '#FFFFFF' : 'transparent',
            color: subTab === 'manage' ? '#05386B' : '#475569',
          }}
        >
          <Boxes size={14} />
          รับเข้า/เพิ่มพัสดุ
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'pending'}
          onClick={() => selectSubTab('pending')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 4,
            padding: '8px 4px',
            borderRadius: 9,
            border: 'none',
            fontSize: '0.76rem',
            fontWeight: 700,
            cursor: 'pointer',
            background: subTab === 'pending' ? '#FFFFFF' : 'transparent',
            color: subTab === 'pending' ? '#05386B' : '#475569',
          }}
        >
          <ClipboardCheck size={14} />
          ใบเบิกค้างเซ็น ({toArabicDigits(String(pendingRequisitions.length))})
        </button>
      </div>

      {subTab === 'cycle' && (
        <div style={{display: 'flex', flexDirection: 'column', gap: 10}} data-testid="cycle-count-view">
          {cycleRows.length === 0 ? (
            <div className="mi-empty">
              <div>ไม่พบรายการพัสดุ</div>
            </div>
          ) : (
            <>
              <div className="mi-grid">
                {cycleRows.map(({material, systemQty, actualQty, diff}) => {
                  const pillClass =
                    diff === 0 ? 'mi-stock-ok' : diff < 0 ? 'mi-stock-empty' : 'mi-stock-low';
                  const dotClass =
                    diff === 0 ? 'is-ok' : diff < 0 ? 'is-out' : 'is-low';
                  const badgeText =
                    diff === 0
                      ? 'ตรงกัน'
                      : diff < 0
                        ? `ขาด ${toArabicDigits(String(diff))}`
                        : `เกิน +${toArabicDigits(String(diff))}`;
                  return (
                    <article
                      key={material.id}
                      className={`mi-card ${diff !== 0 ? 'is-selected' : ''}`}
                    >
                      <div className="mi-card-photo-wrap">
                        <span className={`mi-photo-badge ${pillClass}`}>
                          <span className={`mi-status-dot ${dotClass}`} />
                          {badgeText}
                        </span>
                        <ItemPhotoThumb
                          src={material.photoUrl}
                          alt={material.name}
                          categoryCode={material.categoryCode}
                          size="full"
                          zoomable
                        />
                      </div>

                      <div className="mi-card-body">
                        <h3 className="mi-card-title" title={material.name}>
                          {material.name}
                        </h3>
                        <div className="mi-card-spec mi-num">
                          ระบบ {toArabicDigits(String(systemQty))} {material.unit}
                          {material.storageLocation ? ` · ${material.storageLocation}` : ''}
                        </div>

                        <div
                          style={{
                            marginTop: 'auto',
                            paddingTop: 6,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 4,
                          }}
                        >
                          <button
                            type="button"
                            aria-label={`ลดยอดนับ ${material.name}`}
                            onClick={() => setActual(material.id, actualQty - 1)}
                            style={{
                              width: 30,
                              height: 30,
                              borderRadius: 8,
                              border: '1px solid #CBD5E1',
                              background: '#F2F4F7',
                              color: '#0F172A',
                              display: 'grid',
                              placeItems: 'center',
                              cursor: 'pointer',
                              flexShrink: 0,
                            }}
                          >
                            <Minus size={14} />
                          </button>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            step="1"
                            aria-label={`ยอดนับจริง ${material.name}`}
                            className="mi-num"
                            value={actualQty}
                            onChange={e => setActual(material.id, Number(e.target.value) || 0)}
                            style={{
                              flex: 1,
                              minWidth: 0,
                              height: 30,
                              textAlign: 'center',
                              borderRadius: 8,
                              border: '1px solid #CBD5E1',
                              background: '#FFFFFF',
                              fontWeight: 700,
                              fontSize: '0.86rem',
                            }}
                          />
                          <button
                            type="button"
                            aria-label={`เพิ่มยอดนับ ${material.name}`}
                            onClick={() => setActual(material.id, actualQty + 1)}
                            style={{
                              width: 30,
                              height: 30,
                              borderRadius: 8,
                              border: '1px solid #CBD5E1',
                              background: '#F2F4F7',
                              color: '#0F172A',
                              display: 'grid',
                              placeItems: 'center',
                              cursor: 'pointer',
                              flexShrink: 0,
                            }}
                          >
                            <Plus size={14} />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              <div
                style={{
                  position: 'sticky',
                  bottom: 6,
                  zIndex: 10,
                }}
              >
                <button
                  type="button"
                  className="mi-btn mi-btn-primary"
                  disabled={busy || savingCycle}
                  onClick={() => void handleSaveCycle()}
                  style={{
                    width: '100%',
                    padding: '11px 14px',
                    boxShadow: '0 6px 18px rgba(5, 56, 107, 0.25)',
                  }}
                >
                  {savingCycle ? <CheckCircle2 size={16} /> : <Save size={16} />}
                  {savingCycle
                    ? 'กำลังบันทึก…'
                    : `บันทึกตรวจนับ (${toArabicDigits(String(cycleRows.length))})`}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {subTab === 'manage' && (
        <StockManageView
          materials={materials}
          timeline={timeline}
          latestByMaterial={latestByMaterial}
          viewTab={viewTab}
          onViewTabChange={onViewTabChange}
          busy={busy}
          onOpenIntake={onOpenIntake}
          onOpenCreateItem={onOpenCreateItem}
          onOpenDetail={onOpenDetail}
        />
      )}

      {subTab === 'pending' && (
        <PendingQueueView
          requisitions={pendingRequisitions}
          allRequisitions={allRequisitions}
          materials={allMaterials}
          busy={busy}
          onUploadSignedPhoto={onUploadSignedPhoto}
          onEdit={onEditRequisition}
          onPrintRequisition={onPrintRequisition}
          onPrintFiscalYearBinder={onPrintFiscalYearBinder}
          onDownloadFiscalYearBinderDocx={onDownloadFiscalYearBinderDocx}
          onCommit={onCommitRequisition}
          onCancel={onCancelRequisition}
        />
      )}

      {/* Floating Action Button (+) — Inspect Tab Only */}
      <button
        type="button"
        className="mi-fab"
        aria-label="เพิ่มหรือรับพัสดุเข้าคลัง"
        data-testid="mobile-inspect-fab"
        disabled={busy}
        onClick={() => setFabSheetOpen(true)}
      >
        <Plus size={24} strokeWidth={2} />
      </button>

      {/* Mini Action Sheet (ItemFormSheet Standard) */}
      {fabSheetOpen && (
        <div
          className="mi-sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="เพิ่มหรือรับพัสดุ"
          onClick={e => {
            if (e.target === e.currentTarget) setFabSheetOpen(false);
          }}
        >
          <div className="mi-sheet" style={{paddingBottom: 'env(safe-area-inset-bottom, 0px)'}}>
            <div className="mi-sheet-handle" aria-hidden="true" />
            <div className="mi-sheet-head">
              <h2>จัดการคลังพัสดุ</h2>
              <button
                type="button"
                className="mi-icon-btn"
                aria-label="ปิด"
                onClick={() => setFabSheetOpen(false)}
              >
                <X size={18} strokeWidth={1.75} />
              </button>
            </div>
            <div className="mi-sheet-body" style={{gap: 10}}>
              <button
                type="button"
                className="mi-action-sheet-item is-primary"
                disabled={busy || activeMaterialCount === 0}
                onClick={() => {
                  setFabSheetOpen(false);
                  onOpenIntake();
                }}
              >
                <span className="mi-action-sheet-icon">
                  <PackagePlus size={20} strokeWidth={1.75} />
                </span>
                <span>
                  <strong>รับพัสดุเข้าคลัง</strong>
                  <small>เพิ่มยอดซื้อใหม่ หรือยอดยกมา</small>
                </span>
              </button>
              <button
                type="button"
                className="mi-action-sheet-item"
                disabled={busy}
                onClick={() => {
                  setFabSheetOpen(false);
                  onOpenCreateItem();
                }}
              >
                <span className="mi-action-sheet-icon">
                  <PlusCircle size={20} strokeWidth={1.75} />
                </span>
                <span>
                  <strong>เพิ่มรายการวัสดุใหม่</strong>
                  <small>สร้างรหัส ชื่อ รูปภาพ และที่เก็บใหม่</small>
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
