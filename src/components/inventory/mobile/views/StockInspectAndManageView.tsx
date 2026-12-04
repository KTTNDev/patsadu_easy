'use client';
import {useMemo, useState} from 'react';
import {
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Minus,
  Plus,
  Save,
} from 'lucide-react';
import {toArabicDigits} from '@/lib/inventory/arabic-format';
import type {MobileMaterialSummary} from '@/lib/inventory/mobile-service';
import type {InventoryMovementEvent, InventoryViewTab} from '@/lib/inventory/movement-timeline';
import type {Requisition} from '@/lib/inventory/types';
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
  busy: boolean;
  initialSubTab?: InspectSubTab;
  onOpenIntake: (materialId?: string) => void;
  onOpenCreateItem: () => void;
  onOpenDetail: (item: MobileMaterialSummary) => void;
  onUploadSignedPhoto: (file: File) => Promise<{fileId: string; previewUrl: string}>;
  onEditRequisition: (req: Requisition) => void;
  onPrintRequisition: (req: Requisition) => void;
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
  busy,
  initialSubTab = 'cycle',
  onOpenIntake,
  onOpenCreateItem,
  onOpenDetail,
  onUploadSignedPhoto,
  onEditRequisition,
  onPrintRequisition,
  onCommitRequisition,
  onCancelRequisition,
  onSubmitCycleCount,
}: Props) {
  const [subTab, setSubTab] = useState<InspectSubTab>(initialSubTab);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [savingCycle, setSavingCycle] = useState(false);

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
          onClick={() => setSubTab('cycle')}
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
          onClick={() => setSubTab('manage')}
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
          onClick={() => setSubTab('pending')}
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
        <div style={{display: 'flex', flexDirection: 'column', gap: 8}} data-testid="cycle-count-view">
          {cycleRows.length === 0 ? (
            <div style={{padding: 24, textAlign: 'center', color: '#64748B', fontSize: '0.84rem'}}>
              ไม่พบรายการพัสดุสำหรับตรวจนับ
            </div>
          ) : (
            <>
              {cycleRows.map(({material, systemQty, actualQty, diff}) => {
                const badgeBg =
                  diff === 0 ? '#ECFDF5' : diff < 0 ? '#FFF1F2' : '#FFFBEB';
                const badgeColor =
                  diff === 0 ? '#047857' : diff < 0 ? '#BE123C' : '#B45309';
                const badgeText =
                  diff === 0
                    ? 'ตรงกัน'
                    : diff < 0
                      ? `ขาด ${toArabicDigits(String(diff))}`
                      : `เกิน +${toArabicDigits(String(diff))}`;
                return (
                  <div
                    key={material.id}
                    style={{
                      background: '#FFFFFF',
                      border: '1px solid rgba(228,228,231,0.8)',
                      borderRadius: 12,
                      padding: '10px 12px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8}}>
                      <div style={{minWidth: 0}}>
                        <div style={{fontSize: '0.86rem', fontWeight: 700, color: '#18181B'}}>
                          {material.name}
                        </div>
                        <div className="mi-num" style={{fontSize: '0.75rem', color: '#71717A'}}>
                          ยอดในระบบ: {toArabicDigits(String(systemQty))} {material.unit}
                        </div>
                      </div>
                      <span
                        className="mi-num"
                        style={{
                          flexShrink: 0,
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: 999,
                          background: badgeBg,
                          color: badgeColor,
                        }}
                      >
                        {badgeText}
                      </span>
                    </div>

                    <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8}}>
                      <span style={{fontSize: '0.76rem', color: '#52525B', fontWeight: 600}}>
                        ยอดนับได้จริง
                      </span>
                      <div style={{display: 'inline-flex', alignItems: 'center', gap: 6}}>
                        <button
                          type="button"
                          aria-label={`ลดยอดนับ ${material.name}`}
                          onClick={() => setActual(material.id, actualQty - 1)}
                          style={{
                            width: 30,
                            height: 30,
                            borderRadius: 8,
                            border: '1px solid #CBD5E1',
                            background: '#F8FAFC',
                            display: 'grid',
                            placeItems: 'center',
                            cursor: 'pointer',
                          }}
                        >
                          <Minus size={14} />
                        </button>
                        <input
                          type="number"
                          min={0}
                          step="1"
                          aria-label={`ยอดนับจริง ${material.name}`}
                          className="mi-num"
                          value={actualQty}
                          onChange={e => setActual(material.id, Number(e.target.value) || 0)}
                          style={{
                            width: 64,
                            height: 30,
                            textAlign: 'center',
                            borderRadius: 8,
                            border: '1px solid #CBD5E1',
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
                            background: '#F8FAFC',
                            display: 'grid',
                            placeItems: 'center',
                            cursor: 'pointer',
                          }}
                        >
                          <Plus size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}

              <button
                type="button"
                className="mi-btn mi-btn-primary"
                disabled={busy || savingCycle}
                onClick={() => void handleSaveCycle()}
                style={{width: '100%', padding: '11px 14px'}}
              >
                {savingCycle ? <CheckCircle2 size={16} /> : <Save size={16} />}
                {savingCycle ? 'กำลังบันทึกผลตรวจนับ…' : `บันทึกผลตรวจนับ (${toArabicDigits(String(cycleRows.length))} รายการ)`}
              </button>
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
          materials={allMaterials}
          busy={busy}
          onUploadSignedPhoto={onUploadSignedPhoto}
          onEdit={onEditRequisition}
          onPrintRequisition={onPrintRequisition}
          onCommit={onCommitRequisition}
          onCancel={onCancelRequisition}
        />
      )}
    </div>
  );
}
