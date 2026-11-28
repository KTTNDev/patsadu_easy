'use client';
import {useEffect, useMemo, useRef, useState} from 'react';
import {MATERIAL_CATEGORIES} from '@/lib/inventory/catalog/standard-units';
import {
  effectiveReceiverName,
  getMaterialStockTotals,
  round2,
} from '@/lib/inventory/fifo-engine';
import {
  buildMovementTimeline,
  formatThaiDateTime,
  getLatestMovementByMaterial,
  matchesTimeframe,
  type InventoryViewTab,
  type TimeframeFilter,
} from '@/lib/inventory/movement-timeline';
import {buildMaterialStockCard, buildStockCard} from '@/lib/inventory/reports';
import type {InventoryDomainState, Requisition} from '@/lib/inventory/types';
import {currentThaiFiscalYear, formatBaht} from '../client-api';
import {ItemPhotoThumb} from '../mobile/components/ItemPhotoThumb';
import {
  MaterialDetailDrawer,
  type MaterialUpdatePatch,
} from '../MaterialDetailDrawer';

interface Props {
  state: InventoryDomainState;
  busy: boolean;
  onOpenIntake: () => void;
  onOpenRequisition: () => void;
  onOpenCommit: (req: Requisition) => void;
  onCancelRequisition: (req: Requisition) => Promise<void>;
  onUpdateMaterial: (materialId: string, patch: MaterialUpdatePatch) => Promise<void>;
  onDeleteMaterial: (materialId: string, confirmationText: string, reason?: string) => Promise<void>;
  onExport: (format: 'pdf' | 'docx', payload: Record<string, unknown>, filename: string) => Promise<void>;
}

const VIEW_TABS: Array<{key: InventoryViewTab; label: string}> = [
  {key: 'available', label: 'คงเหลือพร้อมเบิก'},
  {key: 'low', label: 'ใกล้หมด / หมด'},
  {key: 'history', label: 'ประวัติเบิก-รับเข้า'},
  {key: 'all', label: 'รายการทั้งหมด'},
];

const TIMEFRAME_CHIPS: Array<{key: TimeframeFilter; label: string}> = [
  {key: 'ALL', label: 'ทั้งหมด'},
  {key: 'TODAY', label: 'วันนี้'},
  {key: '7D', label: '7 วันล่าสุด'},
  {key: 'MONTH', label: 'เดือนนี้'},
  {key: 'FY', label: 'ปีงบปัจจุบัน'},
];

export function MaterialFifoTab({
  state,
  busy,
  onOpenIntake,
  onOpenRequisition,
  onOpenCommit,
  onCancelRequisition,
  onUpdateMaterial,
  onDeleteMaterial,
  onExport,
}: Props) {
  const [viewTab, setViewTab] = useState<InventoryViewTab>('available');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [timeframe, setTimeframe] = useState<TimeframeFilter>('ALL');
  const [showArchived, setShowArchived] = useState(false);
  const [search, setSearch] = useState('');
  const [drawerMaterialId, setDrawerMaterialId] = useState<string | null>(null);
  const [selectedMaterialId, setSelectedMaterialId] = useState<string | null>(null);
  const [stockCardFy, setStockCardFy] = useState<number>(currentThaiFiscalYear());
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    function handleSlashShortcut(e: KeyboardEvent) {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      searchInputRef.current?.focus();
    }
    window.addEventListener('keydown', handleSlashShortcut);
    return () => window.removeEventListener('keydown', handleSlashShortcut);
  }, []);

  const materialById = useMemo(() => new Map(state.materials.map(m => [m.id, m])), [state.materials]);

  const timeline = useMemo(
    () =>
      buildMovementTimeline({
        materials: state.materials,
        lots: state.lots,
        requisitions: state.requisitions,
        ledger: state.ledger,
      }),
    [state.materials, state.lots, state.requisitions, state.ledger],
  );

  const latestByMaterial = useMemo(() => getLatestMovementByMaterial(timeline), [timeline]);

  const pendingRequisitions = useMemo(
    () =>
      state.requisitions
        .filter(r => r.status === 'PENDING_SIGNATURE')
        .sort((a, b) => b.requestDate.localeCompare(a.requestDate) || b.requisitionRunningNo.localeCompare(a.requisitionRunningNo)),
    [state.requisitions],
  );

  const usedCategories = useMemo(() => {
    const codes = new Set(state.materials.map(m => m.categoryCode));
    return MATERIAL_CATEGORIES.filter(c => codes.has(c.code));
  }, [state.materials]);

  const enrichedMaterials = useMemo(() => {
    const q = search.trim().toLocaleLowerCase();
    return state.materials
      .map(material => {
        const totals = getMaterialStockTotals(state.lots, material.id);
        const latest = latestByMaterial.get(material.id) ?? null;
        const status: 'OUT' | 'LOW' | 'OK' =
          totals.availableQty <= 0 ? 'OUT' : totals.availableQty <= material.minStockQty ? 'LOW' : 'OK';
        const lastTimestamp = latest?.timestamp ?? material.updatedAt ?? '';
        const lastDateIso = latest?.dateIso ?? material.updatedAt?.slice(0, 10) ?? '';
        return {material, totals, latest, status, lastTimestamp, lastDateIso};
      })
      .filter(row => {
        if (viewTab === 'available') {
          if (row.material.isArchived || row.totals.availableQty <= 0) return false;
        } else if (viewTab === 'low') {
          if (row.material.isArchived || row.totals.availableQty > row.material.minStockQty) return false;
        } else if (viewTab === 'all') {
          if (!showArchived && row.material.isArchived) return false;
        }
        if (categoryFilter !== 'ALL' && row.material.categoryCode !== categoryFilter) return false;
        if (timeframe !== 'ALL' && row.lastDateIso && !matchesTimeframe(row.lastDateIso, timeframe)) {
          return false;
        }
        if (!q) return true;
        return [
          row.material.code,
          row.material.name,
          row.material.specification,
          row.material.categoryCode,
          row.material.categoryType,
          row.material.unit,
        ]
          .join(' ')
          .toLocaleLowerCase()
          .includes(q);
      })
      .sort((a, b) => {
        if (viewTab === 'low') {
          return a.totals.availableQty - b.totals.availableQty || a.material.name.localeCompare(b.material.name, 'th');
        }
        if (b.lastTimestamp !== a.lastTimestamp) {
          return b.lastTimestamp.localeCompare(a.lastTimestamp);
        }
        return a.material.ledgerSeqNo - b.material.ledgerSeqNo;
      });
  }, [state.materials, state.lots, latestByMaterial, viewTab, showArchived, categoryFilter, timeframe, search]);

  const filteredTimeline = useMemo(() => {
    const q = search.trim().toLocaleLowerCase();
    return timeline.filter(ev => {
      if (categoryFilter !== 'ALL' && ev.categoryCode !== categoryFilter) return false;
      if (timeframe !== 'ALL' && !matchesTimeframe(ev.dateIso, timeframe)) return false;
      if (!q) return true;
      return [ev.materialName, ev.docNo, ev.actorOrSource, ev.statusLabel]
        .join(' ')
        .toLocaleLowerCase()
        .includes(q);
    });
  }, [timeline, categoryFilter, timeframe, search]);

  const kpis = useMemo(() => {
    let totalValue = 0;
    let lowCount = 0;
    let activeCount = 0;
    for (const m of state.materials) {
      if (m.isArchived) continue;
      activeCount += 1;
      const t = getMaterialStockTotals(state.lots, m.id);
      totalValue = round2(totalValue + t.totalValue);
      if (t.availableQty <= m.minStockQty) lowCount += 1;
    }
    return {
      totalMaterials: activeCount,
      totalValue,
      pendingCount: pendingRequisitions.length,
      lowCount,
    };
  }, [state.materials, state.lots, pendingRequisitions.length]);

  const drawerMaterial = drawerMaterialId ? materialById.get(drawerMaterialId) ?? null : null;

  const selectedCard = useMemo(() => {
    if (!selectedMaterialId || !materialById.has(selectedMaterialId)) return null;
    return buildStockCard(state, selectedMaterialId, stockCardFy);
  }, [state, selectedMaterialId, stockCardFy, materialById]);

  const selectedCardValuation = useMemo(() => {
    if (!selectedMaterialId || !materialById.has(selectedMaterialId)) return null;
    return buildMaterialStockCard(state, selectedMaterialId, {fiscalYearBE: stockCardFy});
  }, [state, selectedMaterialId, stockCardFy, materialById]);

  const availableFiscalYears = useMemo(() => {
    const set = new Set<number>([currentThaiFiscalYear()]);
    for (const l of state.lots) set.add(l.fiscalYearBE);
    for (const e of state.ledger) set.add(e.fiscalYearBE);
    return [...set].sort((a, b) => b - a);
  }, [state.lots, state.ledger]);

  return (
    <div style={{display: 'grid', gap: 14}}>
      {/* KPI strip */}
      <div className="inv-grid-4">
        <div className="inv-stat-card">
          <span>รายการวัสดุในคลัง</span>
          <strong>{(String(kpis.totalMaterials))} รายการ</strong>
        </div>
        <div className="inv-stat-card">
          <span>มูลค่าคงเหลือจริง (FIFO)</span>
          <strong>{formatBaht(kpis.totalValue)} บ.</strong>
        </div>
        <div className="inv-stat-card">
          <span>รอเซ็นรับของจริง (INV-01)</span>
          <strong style={{color: kpis.pendingCount > 0 ? '#925406' : '#11463a'}}>
            {(String(kpis.pendingCount))} ใบ
          </strong>
        </div>
        <div className="inv-stat-card">
          <span>ใกล้หมด / หมด</span>
          <strong style={{color: kpis.lowCount > 0 ? '#a02026' : '#11463a'}}>
            {(String(kpis.lowCount))} รายการ
          </strong>
        </div>
      </div>

      {/* Primary Action Bar + 4-Tab Segmented Switcher */}
      <div className="inv-card" style={{display: 'grid', gap: 12}}>
        <div className="inv-between" style={{flexWrap: 'wrap', gap: 10}}>
          <div className="inv-row" style={{flexWrap: 'wrap', gap: 8}}>
            <button type="button" className="inv-btn inv-btn-primary" disabled={busy} onClick={onOpenIntake}>
              + รับวัสดุเข้าคลัง
            </button>
            <button
              type="button"
              className="inv-btn inv-btn-primary"
              disabled={busy || state.materials.length === 0}
              title={state.materials.length === 0 ? 'กรุณารับวัสดุเข้าคลังก่อนสร้างใบเบิก' : ''}
              onClick={onOpenRequisition}
            >
              + สร้างใบเบิกวัสดุ (FIFO)
            </button>
          </div>

          <div
            role="tablist"
            aria-label="มุมมองคลังพัสดุ 4 แท็บ"
            data-testid="pc-inventory-view-tabs"
            style={{
              display: 'inline-flex',
              flexWrap: 'wrap',
              gap: 4,
              padding: 4,
              borderRadius: 10,
              background: '#eef3f1',
              border: '1px solid #d5e2de',
            }}
          >
            {VIEW_TABS.map(t => {
              const active = viewTab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setViewTab(t.key)}
                  style={{
                    border: 'none',
                    borderRadius: 7,
                    padding: '6px 12px',
                    fontSize: 12.5,
                    fontWeight: 700,
                    cursor: 'pointer',
                    background: active ? '#ffffff' : 'transparent',
                    color: active ? '#0b4f3d' : '#4a655e',
                    boxShadow: active ? '0 1px 3px rgba(15,23,42,0.12)' : 'none',
                  }}
                >
                  {t.label}
                  {t.key === 'low' && kpis.lowCount > 0 && (
                    <span
                      style={{
                        marginLeft: 6,
                        padding: '1px 6px',
                        borderRadius: 999,
                        fontSize: 11,
                        background: '#fee2e2',
                        color: '#991b1b',
                      }}
                    >
                      {(String(kpis.lowCount))}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Compact Filter Bar: Search + Timeframe Chips + Category Pills + Archived Toggle */}
        <div style={{display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between'}}>
          <div style={{position: 'relative', width: 'min(300px, 100%)'}}>
            <input
              ref={searchInputRef}
              type="search"
              aria-label="ค้นหาวัสดุในคลัง FIFO"
              placeholder="ค้นหาวัสดุ รหัส หรือเลขเอกสาร…"
              value={search}
              onChange={e => setSearch(e.target.value)}
              style={{
                border: '1px solid rgba(228,228,231,0.95)',
                borderRadius: 8,
                padding: '6px 32px 6px 11px',
                fontSize: 12.5,
                minHeight: 36,
                width: '100%',
                background: '#fafafa',
              }}
            />
            {!search && (
              <kbd
                className="inv-kbd"
                aria-hidden="true"
                style={{position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none'}}
              >
                /
              </kbd>
            )}
          </div>

          <div style={{display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center'}}>
            {TIMEFRAME_CHIPS.map(chip => (
              <button
                key={chip.key}
                type="button"
                aria-pressed={timeframe === chip.key}
                onClick={() => setTimeframe(chip.key)}
                style={{
                  border: `1px solid ${timeframe === chip.key ? '#0b664b' : '#d3dfdb'}`,
                  background: timeframe === chip.key ? '#e6f5ef' : '#ffffff',
                  color: timeframe === chip.key ? '#0b4f3d' : '#4a655e',
                  borderRadius: 999,
                  padding: '4px 10px',
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {chip.label}
              </button>
            ))}

            {viewTab === 'all' && (
              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 12,
                  fontWeight: 600,
                  color: '#334155',
                  marginLeft: 6,
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={showArchived}
                  onChange={e => setShowArchived(e.target.checked)}
                />
                แสดงรายการที่ปิดใช้งาน (Archived)
              </label>
            )}
          </div>
        </div>

        {/* 18-Category Pills */}
        {usedCategories.length > 0 && (
          <div style={{display: 'flex', flexWrap: 'wrap', gap: 6}} aria-label="หมวดวัสดุ">
            <button
              type="button"
              onClick={() => setCategoryFilter('ALL')}
              style={{
                border: `1px solid ${categoryFilter === 'ALL' ? '#1d4ed8' : '#dbe4e1'}`,
                background: categoryFilter === 'ALL' ? '#eff6ff' : '#f8faf9',
                color: categoryFilter === 'ALL' ? '#1d4ed8' : '#4b655e',
                borderRadius: 999,
                padding: '3px 10px',
                fontSize: 11.5,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              ทุกหมวด
            </button>
            {usedCategories.map(c => (
              <button
                key={c.code}
                type="button"
                onClick={() => setCategoryFilter(c.code)}
                style={{
                  border: `1px solid ${categoryFilter === c.code ? '#1d4ed8' : '#dbe4e1'}`,
                  background: categoryFilter === c.code ? '#eff6ff' : '#f8faf9',
                  color: categoryFilter === c.code ? '#1d4ed8' : '#4b655e',
                  borderRadius: 999,
                  padding: '3px 10px',
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {(c.code)} {c.categoryName.replace(/^วัสดุ/, '')}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Pending Physical Signatures Queue */}
      {pendingRequisitions.length > 0 && (
        <section className="inv-pending-box" aria-label="คิวใบเบิกรอเซ็นรับของจริง">
          <div className="inv-between">
            <div className="inv-row">
              <strong style={{color: '#7a4503', fontSize: 14.5}}>
                คิวใบเบิกวัสดุรอเซ็นรับของจริง (Pending Physical Signatures)
              </strong>
              <span className="inv-pill inv-pill-warn">รอเซ็นรับของจริง ({pendingRequisitions.length})</span>
            </div>
            <small style={{color: '#7e551f'}}>
              ยอดถูกจองกันเบิกซ้ำไว้แล้ว — สต๊อกจริงและบัญชีวัสดุ (INV-02) จะตัดเมื่อกด “ยืนยันตัดสต๊อก (เซ็นรับแล้ว)”
            </small>
          </div>

          {pendingRequisitions.map(req => {
            const receiver = effectiveReceiverName(req);
            const totalValue = round2(
              req.lines.reduce((sum, line) => sum + line.allocations.reduce((s, a) => s + a.lineAmount, 0), 0),
            );
            return (
              <div key={req.id} className="inv-pending-item" data-testid={`pending-req-${req.id}`}>
                <div className="inv-pending-meta">
                  <div className="inv-row">
                    <strong>
                      ใบเบิกเลขที่ {req.requisitionRunningNo}/{req.fiscalYearBE}
                    </strong>
                    <span className="inv-pill inv-pill-warn">รอเซ็นรับของจริง</span>
                    <span style={{color: '#556e67'}}>วันที่เบิก {formatThaiDateTime(req.createdAt || req.requestDate)}</span>
                    <span style={{color: '#134e41'}}>มูลค่า <b>{formatBaht(totalValue)}</b> บ.</span>
                  </div>
                  <div style={{color: '#34524b'}}>
                    ผู้เบิก: <b>{req.requesterName}</b> ({req.requesterPosition})
                    {receiver !== req.requesterName && (
                      <>
                        {' '}· ผู้รับของแทน: <b>{receiver}</b>
                      </>
                    )}
                  </div>
                  <div style={{fontSize: 12, color: '#4d6861'}}>
                    {req.lines.map(line => {
                      const mat = materialById.get(line.materialId);
                      return (
                        <div key={line.id}>
                          • {mat?.name ?? line.materialId}: <b>{line.approvedQty} {mat?.unit ?? ''}</b>
                        </div>
                      );
                    })}
                  </div>
                </div>
                <div className="inv-row">
                  <button
                    type="button"
                    className="inv-btn inv-btn-sm"
                    disabled={busy}
                    onClick={() =>
                      void onExport(
                        'pdf',
                        {kind: 'INV-01', requisitionId: req.id},
                        `ใบเบิกวัสดุ-${req.requisitionRunningNo}-${req.fiscalYearBE}.pdf`,
                      )
                    }
                  >
                    พิมพ์ใบเบิก (PDF)
                  </button>
                  <button
                    type="button"
                    className="inv-btn inv-btn-sm"
                    disabled={busy}
                    onClick={() =>
                      void onExport(
                        'docx',
                        {kind: 'INV-01', requisitionId: req.id},
                        `ใบเบิกวัสดุ-${req.requisitionRunningNo}-${req.fiscalYearBE}.docx`,
                      )
                    }
                  >
                    Word (.docx)
                  </button>
                  <button
                    type="button"
                    className="inv-btn inv-btn-primary inv-btn-sm"
                    disabled={busy}
                    onClick={() => onOpenCommit(req)}
                  >
                    ยืนยันตัดสต๊อก (เซ็นรับแล้ว)
                  </button>
                  <button
                    type="button"
                    className="inv-btn inv-btn-danger inv-btn-sm"
                    disabled={busy}
                    onClick={() => void onCancelRequisition(req)}
                  >
                    ยกเลิกและคืนยอดจอง
                  </button>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* Main Content: Either Movement Timeline Tab OR Clean 5-Column Material Table */}
      {viewTab === 'history' ? (
        <section className="inv-card" aria-label="ประวัติเบิก-รับเข้า" data-testid="pc-movement-timeline">
          <div className="inv-between" style={{marginBottom: 10}}>
            <h3 style={{margin: 0}}>ประวัติเบิก-รับเข้า (เรียงตามเวลาล่าสุด)</h3>
            <small style={{color: '#5a726c'}}>
              แสดง {(String(filteredTimeline.length))} รายการ
            </small>
          </div>

          {filteredTimeline.length === 0 ? (
            <div style={{padding: '24px 12px', textAlign: 'center', color: '#58716b'}}>
              ยังไม่มีรายการเบิก-รับเข้าในช่วงเวลาที่เลือก
            </div>
          ) : (
            <div style={{display: 'grid', gap: 8}}>
              {filteredTimeline.map(ev => (
                <div
                  key={ev.id}
                  data-testid={`timeline-event-${ev.id}`}
                  onClick={() => {
                    if (materialById.has(ev.materialId)) setDrawerMaterialId(ev.materialId);
                  }}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'auto 1fr auto auto',
                    gap: 12,
                    alignItems: 'center',
                    padding: '10px 12px',
                    borderRadius: 10,
                    border: '1px solid #e2eae7',
                    background: '#ffffff',
                    cursor: materialById.has(ev.materialId) ? 'pointer' : 'default',
                  }}
                >
                  <ItemPhotoThumb
                    src={ev.photoUrl}
                    alt={ev.materialName}
                    categoryCode={ev.categoryCode}
                    size={40}
                  />
                  <div style={{minWidth: 0}}>
                    <div style={{display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap'}}>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 800,
                          padding: '2px 8px',
                          borderRadius: 999,
                          background: ev.kind === 'IN' ? '#dcfce7' : '#fef3c7',
                          color: ev.kind === 'IN' ? '#166534' : '#92400e',
                        }}
                      >
                        {ev.kind === 'IN' ? 'รับเข้า' : 'เบิกออก'}
                      </span>
                      <strong style={{fontSize: 13.5, color: '#0f172a'}}>{ev.materialName}</strong>
                      <span style={{fontSize: 11.5, color: '#475569'}}>· {ev.docNo}</span>
                    </div>
                    <div style={{fontSize: 12, color: '#64748b', marginTop: 2}}>
                      {ev.formattedTime} · {ev.actorOrSource}
                    </div>
                  </div>
                  <div style={{textAlign: 'right'}}>
                    <div
                      style={{
                        fontWeight: 800,
                        fontSize: 13.5,
                        color: ev.kind === 'IN' ? '#047857' : '#b45309',
                      }}
                    >
                      {ev.kind === 'IN' ? '+' : '-'} {(String(ev.deltaQty))} {ev.materialUnit}
                      {ev.amountBaht > 0 && (
                        <span style={{marginLeft: 6, fontSize: 12, fontWeight: 700}}>
                          ({ev.kind === 'IN' ? '+' : '-'} {(formatBaht(ev.amountBaht))} บ.)
                        </span>
                      )}
                    </div>
                    {ev.balanceAfter !== undefined && (
                      <div style={{fontSize: 11.5, color: '#475569'}}>
                        คงเหลือ {(String(ev.balanceAfter))} {ev.materialUnit}
                        {ev.balanceAmountAfter !== undefined && (
                          <> · {(formatBaht(ev.balanceAmountAfter))} บ.</>
                        )}
                      </div>
                    )}
                  </div>
                  <div>
                    <span
                      style={{
                        display: 'inline-block',
                        padding: '3px 9px',
                        borderRadius: 999,
                        fontSize: 11.5,
                        fontWeight: 700,
                        background: ev.status === 'PENDING_SIGNATURE' ? '#fef3c7' : '#dcfce7',
                        color: ev.status === 'PENDING_SIGNATURE' ? '#92400e' : '#166534',
                      }}
                    >
                      {ev.statusLabel}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : (
        <section className="inv-card" aria-label="ตารางคงเหลือวัสดุ FIFO">
          <div className="inv-between" style={{marginBottom: 8}}>
            <h3 style={{margin: 0}}>
              {viewTab === 'available'
                ? 'พัสดุคงเหลือพร้อมเบิก'
                : viewTab === 'low'
                  ? 'พัสดุใกล้หมด / หมดสต๊อก'
                  : 'รายการพัสดุทั้งหมดของกอง'}
            </h3>
            <small style={{color: '#5a726c'}}>
              แสดง {(String(enrichedMaterials.length))} รายการ · คลิกรายการเพื่อดู Lot ราคา, ประวัติ หรือแก้ไข/ลบ
            </small>
          </div>

          {enrichedMaterials.length === 0 ? (
            <div style={{padding: '24px 12px', textAlign: 'center', color: '#58716b'}}>
              {state.materials.length === 0 ? (
                <>
                  <p style={{margin: '0 0 10px'}}>
                    ยังไม่มีรายการวัสดุในคลัง FIFO เริ่มต้นโดยดึงจากงานจัดซื้อที่ตรวจรับแล้ว หรือตั้งยอดยกมา
                  </p>
                  <button type="button" className="inv-btn inv-btn-primary" disabled={busy} onClick={onOpenIntake}>
                    + รับวัสดุเข้าคลังรายการแรก
                  </button>
                </>
              ) : (
                <p style={{margin: 0}}>ไม่พบรายการวัสดุในแท็บหรือเงื่อนไขที่เลือก</p>
              )}
            </div>
          ) : (
            <div className="inv-table-wrap">
              <table className="inv-table-ui" data-testid="pc-clean-5col-table">
                <thead>
                  <tr>
                    <th>พัสดุ &amp; รูปภาพ</th>
                    <th>หมวดหมู่</th>
                    <th className="inv-num">ยอดพร้อมเบิก</th>
                    <th>อัปเดตล่าสุด</th>
                    <th className="inv-center">ทำงานด่วน</th>
                  </tr>
                </thead>
                <tbody>
                  {enrichedMaterials.map(({material, totals, latest, status}) => {
                    const dotClass = status === 'OUT' ? 'is-out' : status === 'LOW' ? 'is-low' : 'is-ok';
                    const lastActionLabel = latest
                      ? `${latest.formattedTime} · ${latest.kind === 'IN' ? 'รับเข้า' : 'เบิกออก'}`
                      : material.updatedAt
                        ? formatThaiDateTime(material.updatedAt)
                        : '—';
                    return (
                      <tr
                        key={material.id}
                        data-testid={`material-row-${material.id}`}
                        onClick={() => setDrawerMaterialId(material.id)}
                        style={{cursor: 'pointer', opacity: material.isArchived ? 0.65 : 1}}
                      >
                        <td>
                          <div style={{display: 'flex', alignItems: 'center', gap: 10}}>
                            <ItemPhotoThumb
                              src={material.photoUrl}
                              alt={material.name}
                              categoryCode={material.categoryCode}
                              size={36}
                            />
                            <div style={{minWidth: 0}}>
                              <div style={{fontWeight: 600, color: '#18181b'}}>
                                {material.name}
                                {material.isArchived && (
                                  <span
                                    style={{
                                      marginLeft: 6,
                                      fontSize: 10.5,
                                      padding: '1px 6px',
                                      borderRadius: 999,
                                      background: '#f4f4f5',
                                      color: '#71717a',
                                    }}
                                  >
                                    ปิดใช้งาน
                                  </span>
                                )}
                              </div>
                              {material.specification && (
                                <div
                                  style={{
                                    fontSize: 11.5,
                                    color: '#71717a',
                                    whiteSpace: 'nowrap',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    maxWidth: 280,
                                  }}
                                >
                                  {material.specification}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className="inv-pill inv-pill-muted">
                            {(material.categoryCode)} {material.categoryType.replace(/^วัสดุ/, '')}
                          </span>
                        </td>
                        <td className="inv-num" data-testid={`mat-available-${material.id}`}>
                          <div
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                              fontWeight: 700,
                              color: status === 'OUT' ? '#71717a' : status === 'LOW' ? '#b45309' : '#047857',
                            }}
                          >
                            <span className={`inv-status-dot ${dotClass}`} />
                            {status === 'OUT'
                              ? 'หมด'
                              : `${(String(totals.availableQty))} ${material.unit}`}
                          </div>
                          {totals.reservedQty > 0 && (
                            <div style={{fontSize: 11, color: '#925406'}}>
                              จองรอเซ็น {(String(totals.reservedQty))}
                            </div>
                          )}
                        </td>
                        <td style={{fontSize: 12, color: '#4b655e'}} data-testid={`mat-updated-${material.id}`}>
                          {lastActionLabel}
                        </td>
                        <td className="inv-center" onClick={e => e.stopPropagation()}>
                          <div className="inv-row" style={{justifyContent: 'center', gap: 6}}>
                            <button
                              type="button"
                              className="inv-btn inv-btn-primary inv-btn-sm"
                              disabled={busy || material.isArchived || totals.availableQty <= 0}
                              onClick={onOpenRequisition}
                            >
                              + เบิก
                            </button>
                            <button
                              type="button"
                              className="inv-btn inv-btn-sm"
                              disabled={busy || material.isArchived}
                              onClick={onOpenIntake}
                            >
                              + รับเข้า
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Inline Stock Card Viewer (INV-02) opened from Detail Drawer */}
      {selectedCard && (
        <section className="inv-card" aria-label="บัญชีวัสดุ (INV-02)">
          <div className="inv-between" style={{marginBottom: 10}}>
            <div>
              <h3 style={{margin: 0}}>
                บัญชีวัสดุ (INV-02) — ลำดับที่ {selectedCard.material.ledgerSeqNo}: {selectedCard.material.name}
              </h3>
              <div style={{fontSize: 12, color: '#516a63', marginTop: 2}}>
                ประเภท: {selectedCard.material.categoryType} · รหัส: {selectedCard.material.code || '-'} · ขนาด/ลักษณะ:{' '}
                {selectedCard.material.specification || '-'} · หน่วย: {selectedCard.material.unit} · ที่เก็บ:{' '}
                {selectedCard.material.storageLocation} · อย่างต่ำ: {selectedCard.material.minStockQty} · อย่างสูง:{' '}
                {selectedCard.material.maxStockQty ?? '-'}
              </div>
            </div>
            <div className="inv-row">
              <select
                aria-label="ปีงบประมาณบัญชีวัสดุ"
                value={stockCardFy}
                onChange={e => setStockCardFy(Number(e.target.value))}
                style={{border: '1px solid #d3dfdb', borderRadius: 6, padding: '5px 8px', fontSize: 12.5}}
              >
                {availableFiscalYears.map(y => (
                  <option key={y} value={y}>
                    ปีงบ {y}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="inv-btn inv-btn-primary inv-btn-sm"
                disabled={busy}
                onClick={() =>
                  void onExport(
                    'pdf',
                    {kind: 'INV-02', fiscalYearBE: stockCardFy, materialId: selectedCard.material.id},
                    `บัญชีวัสดุ-${selectedCard.material.ledgerSeqNo}-${stockCardFy}.pdf`,
                  )
                }
              >
                ดาวน์โหลด INV-02 (PDF)
              </button>
              <button
                type="button"
                className="inv-btn inv-btn-sm"
                disabled={busy}
                onClick={() =>
                  void onExport(
                    'docx',
                    {kind: 'INV-02', fiscalYearBE: stockCardFy, materialId: selectedCard.material.id},
                    `บัญชีวัสดุ-${selectedCard.material.ledgerSeqNo}-${stockCardFy}.docx`,
                  )
                }
              >
                Word (.docx)
              </button>
              <button type="button" className="inv-btn inv-btn-sm" onClick={() => setSelectedMaterialId(null)}>
                ปิด
              </button>
            </div>
          </div>

          <div className="inv-table-wrap">
            <table className="inv-table-ui">
              <thead>
                <tr>
                  <th>วัน เดือน ปี</th>
                  <th>รับจาก/จ่ายให้</th>
                  <th>เลขที่เอกสาร</th>
                  <th className="inv-num">ราคาต่อหน่วย</th>
                  <th className="inv-num">รับ (จำนวน / บ.)</th>
                  <th className="inv-num">จ่าย (จำนวน / บ.)</th>
                  <th className="inv-num">คงเหลือ (จำนวน / บ.)</th>
                  <th>หมายเหตุ</th>
                </tr>
              </thead>
              <tbody>
                {!selectedCardValuation || selectedCardValuation.rows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="inv-center" style={{color: '#6b807a', padding: 16}}>
                      ยังไม่มีรายการเคลื่อนไหวในปีงบประมาณ {stockCardFy}
                    </td>
                  </tr>
                ) : (
                  <>
                    {selectedCardValuation.rows.map(entry => (
                      <tr key={entry.id}>
                        <td>{entry.entryDateTh}</td>
                        <td>
                          {entry.partyDescription}
                          {entry.lotSplitLabel && (
                            <span
                              style={{
                                marginLeft: 6,
                                padding: '1px 6px',
                                borderRadius: 999,
                                fontSize: 10.5,
                                fontWeight: 700,
                                background: entry.splitIndex === 0 ? '#fef3c7' : '#e0e7ff',
                                color: entry.splitIndex === 0 ? '#92400e' : '#3730a3',
                              }}
                            >
                              {entry.lotSplitLabel}
                            </span>
                          )}
                        </td>
                        <td>{entry.docNo || '-'}</td>
                        <td className="inv-num">{formatBaht(entry.unitPrice)}</td>
                        <td className="inv-num" style={{color: entry.inQty > 0 ? '#0b664b' : '#8aa09a'}}>
                          {entry.inQty > 0 ? `${entry.inQty} / ${formatBaht(entry.inAmount)}` : '—'}
                        </td>
                        <td className="inv-num" style={{color: entry.outQty > 0 ? '#9b2328' : '#8aa09a'}}>
                          {entry.outQty > 0 ? `${entry.outQty} / ${formatBaht(entry.outAmount)}` : '—'}
                        </td>
                        <td className="inv-num">
                          <b>
                            {entry.balanceQty} / {formatBaht(entry.balanceAmount)}
                          </b>
                        </td>
                        <td>
                          <span className={`inv-pill ${entry.inQty > 0 ? 'inv-pill-info' : 'inv-pill-muted'}`}>
                            {entry.accountingNote}
                          </span>
                        </td>
                      </tr>
                    ))}
                    <tr style={{background: '#edf6f2', fontWeight: 800}}>
                      <td colSpan={4}>รวมทั้งสิ้น</td>
                      <td className="inv-num">
                        {selectedCardValuation.totals.totalInQty} / {formatBaht(selectedCardValuation.totals.totalInAmount)}
                      </td>
                      <td className="inv-num">
                        {selectedCardValuation.totals.totalOutQty} / {formatBaht(selectedCardValuation.totals.totalOutAmount)}
                      </td>
                      <td className="inv-num">
                        {selectedCardValuation.totals.closingQty} / {formatBaht(selectedCardValuation.totals.closingAmount)}
                      </td>
                      <td>{selectedCardValuation.totals.reconciled ? 'ตรงกัน' : ''}</td>
                    </tr>
                  </>
                )}
              </tbody>
            </table>
          </div>
          <div style={{marginTop: 8, fontSize: 12.5, color: '#39564f'}} className="inv-between">
            <span>
              ยอดยกมา: <b>{selectedCard.openingQty}</b> ({formatBaht(selectedCard.openingAmount)} บ.) · รับระหว่างปี:{' '}
              <b>{selectedCard.totalInQty}</b> ({formatBaht(selectedCard.totalInAmount)} บ.) · จ่ายระหว่างปี:{' '}
              <b>{selectedCard.totalOutQty}</b> ({formatBaht(selectedCard.totalOutAmount)} บ.)
            </span>
            <span>
              คงเหลือสิ้นงวด: <b>{selectedCard.closingQty} {selectedCard.material.unit}</b> (
              <b>{formatBaht(selectedCard.closingAmount)}</b> บาท)
            </span>
          </div>
        </section>
      )}

      {/* Slide-Over Detail Drawer */}
      {drawerMaterial && (
        <MaterialDetailDrawer
          material={drawerMaterial}
          state={state}
          variant="drawer"
          busy={busy}
          onClose={() => setDrawerMaterialId(null)}
          onUpdate={onUpdateMaterial}
          onDelete={onDeleteMaterial}
          onOpenIntake={() => onOpenIntake()}
          onOpenStockCard={matId => {
            setSelectedMaterialId(matId);
            const latestFy = state.ledger
              .filter(e => e.materialId === matId)
              .reduce((max, e) => Math.max(max, e.fiscalYearBE), currentThaiFiscalYear());
            setStockCardFy(latestFy);
          }}
        />
      )}
    </div>
  );
}
