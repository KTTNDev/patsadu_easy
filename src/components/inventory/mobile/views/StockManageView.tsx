'use client';
import {useMemo, useState} from 'react';
import {Info, Package, PackagePlus, PlusCircle} from 'lucide-react';
import type {MobileMaterialSummary} from '@/lib/inventory/mobile-service';
import {
  formatThaiDateTime,
  matchesTimeframe,
  type InventoryMovementEvent,
  type InventoryViewTab,
  type TimeframeFilter,
} from '@/lib/inventory/movement-timeline';
import {ItemPhotoThumb} from '../components/ItemPhotoThumb';

interface Props {
  materials: MobileMaterialSummary[];
  timeline: InventoryMovementEvent[];
  latestByMaterial: Map<string, InventoryMovementEvent>;
  viewTab: InventoryViewTab;
  onViewTabChange: (tab: InventoryViewTab) => void;
  busy: boolean;
  onOpenIntake: (materialId?: string) => void;
  onOpenCreateItem: () => void;
  onOpenDetail: (item: MobileMaterialSummary) => void;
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

export function StockManageView({
  materials,
  timeline,
  latestByMaterial,
  viewTab,
  onViewTabChange,
  busy,
  onOpenIntake,
  onOpenCreateItem,
  onOpenDetail,
}: Props) {
  const [timeframe, setTimeframe] = useState<TimeframeFilter>('ALL');
  const [showArchived, setShowArchived] = useState(false);

  const activeCount = useMemo(() => materials.filter(m => !m.isArchived).length, [materials]);

  const visibleMaterials = useMemo(() => {
    return materials
      .filter(item => {
        if (viewTab === 'available') {
          if (item.isArchived || item.availableQty <= 0) return false;
        } else if (viewTab === 'low') {
          if (item.isArchived || item.availableQty > item.minStockQty) return false;
        } else if (viewTab === 'all') {
          if (!showArchived && item.isArchived) return false;
        }
        if (timeframe !== 'ALL') {
          const latest = latestByMaterial.get(item.id);
          const dateIso = latest?.dateIso ?? item.updatedAt?.slice(0, 10) ?? '';
          if (dateIso && !matchesTimeframe(dateIso, timeframe)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (viewTab === 'low') {
          return a.availableQty - b.availableQty || a.name.localeCompare(b.name, 'th');
        }
        const tsA = latestByMaterial.get(a.id)?.timestamp ?? a.updatedAt ?? '';
        const tsB = latestByMaterial.get(b.id)?.timestamp ?? b.updatedAt ?? '';
        if (tsB !== tsA) return tsB.localeCompare(tsA);
        return a.name.localeCompare(b.name, 'th');
      });
  }, [materials, viewTab, showArchived, timeframe, latestByMaterial]);

  const visibleTimeline = useMemo(() => {
    if (timeframe === 'ALL') return timeline;
    return timeline.filter(ev => matchesTimeframe(ev.dateIso, timeframe));
  }, [timeline, timeframe]);

  const materialById = useMemo(() => new Map(materials.map(m => [m.id, m])), [materials]);

  return (
    <div style={{display: 'flex', flexDirection: 'column', gap: 10}} aria-label="นำเข้าและจัดการวัสดุ">
      {/* Primary Actions */}
      <div style={{display: 'grid', gridTemplateColumns: '1fr', gap: 8}}>
        <button
          type="button"
          className="mi-btn mi-btn-primary"
          disabled={busy || activeCount === 0}
          onClick={() => onOpenIntake()}
        >
          <PackagePlus size={18} />
          + รับพัสดุเข้าคลัง (ซื้อเพิ่ม / ยกมา)
        </button>
        <button
          type="button"
          className="mi-btn"
          disabled={busy}
          onClick={onOpenCreateItem}
        >
          <PlusCircle size={18} />
          + เพิ่มรายการวัสดุใหม่
        </button>
      </div>

      {/* 4 Unified Progressive-Disclosure View Tabs */}
      <div
        role="tablist"
        aria-label="มุมมองคลังพัสดุมือถือ 4 แท็บ"
        data-testid="mobile-manage-view-tabs"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, 1fr)',
          gap: 6,
          padding: 4,
          borderRadius: 12,
          background: '#e2e8f0',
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
              onClick={() => onViewTabChange(t.key)}
              style={{
                border: 'none',
                borderRadius: 8,
                padding: '7px 6px',
                fontSize: '0.78rem',
                fontWeight: 700,
                background: active ? '#ffffff' : 'transparent',
                color: active ? '#0f172a' : '#475569',
                boxShadow: active ? '0 1px 3px rgba(15,23,42,0.12)' : 'none',
                cursor: 'pointer',
              }}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Timeframe Chips */}
      <div
        style={{
          display: 'flex',
          gap: 6,
          overflowX: 'auto',
          paddingBottom: 2,
          scrollbarWidth: 'none',
        }}
        aria-label="ตัวกรองช่วงเวลา"
      >
        {TIMEFRAME_CHIPS.map(chip => (
          <button
            key={chip.key}
            type="button"
            aria-pressed={timeframe === chip.key}
            onClick={() => setTimeframe(chip.key)}
            style={{
              flexShrink: 0,
              border: `1px solid ${timeframe === chip.key ? '#1d4ed8' : '#cbd5e1'}`,
              background: timeframe === chip.key ? '#eff6ff' : '#ffffff',
              color: timeframe === chip.key ? '#1d4ed8' : '#475569',
              borderRadius: 999,
              padding: '4px 10px',
              fontSize: '0.74rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {chip.label}
          </button>
        ))}
      </div>

      {viewTab === 'all' && (
        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontSize: '0.8rem',
            color: '#334155',
            fontWeight: 600,
            padding: '2px 4px',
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

      {/* Content: Movement Timeline OR Clean Material Cards (ZERO 1-click delete button!) */}
      {viewTab === 'history' ? (
        visibleTimeline.length === 0 ? (
          <div className="mi-empty">
            <Package size={28} style={{marginBottom: 6}} />
            <div>ยังไม่มีประวัติเบิก-รับเข้าในช่วงเวลาที่เลือก</div>
          </div>
        ) : (
          <div style={{display: 'flex', flexDirection: 'column', gap: 8}} data-testid="mobile-movement-timeline">
            {visibleTimeline.map(ev => {
              const targetMat = materialById.get(ev.materialId);
              return (
                <article
                  key={ev.id}
                  className="mi-list-card"
                  data-testid={`mobile-timeline-${ev.id}`}
                  onClick={() => {
                    if (targetMat) onOpenDetail(targetMat);
                  }}
                  style={{cursor: targetMat ? 'pointer' : 'default'}}
                >
                  <div style={{display: 'flex', gap: 10, alignItems: 'center'}}>
                    <ItemPhotoThumb
                      src={ev.photoUrl}
                      alt={ev.materialName}
                      categoryCode={ev.categoryCode}
                      size={44}
                    />
                    <div style={{flex: 1, minWidth: 0}}>
                      <div style={{display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap'}}>
                        <span
                          style={{
                            fontSize: '0.68rem',
                            fontWeight: 800,
                            padding: '2px 7px',
                            borderRadius: 999,
                            background: ev.kind === 'IN' ? '#dcfce7' : '#fef3c7',
                            color: ev.kind === 'IN' ? '#166534' : '#92400e',
                          }}
                        >
                          {ev.kind === 'IN' ? 'รับเข้า' : 'เบิกออก'}
                        </span>
                        <span style={{fontSize: '0.72rem', fontWeight: 700, color: '#334155'}}>{ev.docNo}</span>
                      </div>
                      <div style={{fontWeight: 800, fontSize: '0.86rem', color: '#0f172a', marginTop: 2}}>
                        {ev.materialName}
                      </div>
                      <div style={{fontSize: '0.73rem', color: '#64748b'}}>
                        {ev.formattedTime} · {ev.actorOrSource}
                      </div>
                    </div>
                    <div style={{textAlign: 'right', flexShrink: 0}}>
                      <div
                        style={{
                          fontWeight: 800,
                          fontSize: '0.86rem',
                          color: ev.kind === 'IN' ? '#047857' : '#b45309',
                        }}
                      >
                        {ev.kind === 'IN' ? '+' : '-'} {(String(ev.deltaQty))} {ev.materialUnit}
                      </div>
                      <div
                        style={{
                          fontSize: '0.68rem',
                          fontWeight: 700,
                          marginTop: 2,
                          color: ev.status === 'PENDING_SIGNATURE' ? '#b45309' : '#15803d',
                        }}
                      >
                        {ev.statusLabel}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : visibleMaterials.length === 0 ? (
        <div className="mi-empty">
          <Package size={24} strokeWidth={1.75} />
          <div>{materials.length === 0 ? 'ยังไม่มีรายการวัสดุ' : 'ไม่พบรายการวัสดุ'}</div>
        </div>
      ) : (
        visibleMaterials.map(item => {
          const latest = latestByMaterial.get(item.id);
          const status: 'OUT' | 'LOW' | 'OK' =
            item.availableQty <= 0 ? 'OUT' : item.availableQty <= item.minStockQty ? 'LOW' : 'OK';
          const dotClass = status === 'OUT' ? 'is-out' : status === 'LOW' ? 'is-low' : 'is-ok';
          const updatedLabel = latest
            ? `${latest.formattedTime} · ${latest.kind === 'IN' ? 'รับเข้า' : 'เบิกออก'}`
            : item.updatedAt
              ? formatThaiDateTime(item.updatedAt)
              : '—';

          return (
            <article
              key={item.id}
              className="mi-list-card"
              data-manage-material-id={item.id}
              onClick={() => onOpenDetail(item)}
              style={{cursor: 'pointer', opacity: item.isArchived ? 0.65 : 1}}
            >
              <div style={{display: 'flex', gap: 10, alignItems: 'center'}}>
                <ItemPhotoThumb
                  src={item.photoUrl}
                  alt={item.name}
                  categoryCode={item.categoryCode}
                  size={44}
                />
                <div style={{flex: 1, minWidth: 0}}>
                  <div style={{fontWeight: 800, fontSize: '0.88rem', color: '#0f172a'}}>
                    {item.name}
                    {item.isArchived && (
                      <span
                        style={{
                          marginLeft: 6,
                          fontSize: '0.68rem',
                          padding: '1px 6px',
                          borderRadius: 999,
                          background: '#e2e8f0',
                          color: '#475569',
                        }}
                      >
                        ปิดใช้งาน
                      </span>
                    )}
                  </div>
                  <div style={{fontSize: '0.75rem', color: '#475569', marginTop: 2}}>
                    <span>
                      {(item.categoryCode)} {item.categoryType.replace(/^วัสดุ/, '')}
                    </span>
                    {' · '}
                    <b
                      className="mi-num"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        color: status === 'OUT' ? '#71717a' : status === 'LOW' ? '#b45309' : '#047857',
                      }}
                    >
                      <span className={`mi-status-dot ${dotClass}`} />
                      {status === 'OUT'
                        ? 'หมด'
                        : `${(String(item.availableQty))} ${item.unit}`}
                    </b>
                    {item.reservedQty > 0 && ` (จองรอเซ็น ${(String(item.reservedQty))})`}
                  </div>
                  <div style={{fontSize: '0.71rem', color: '#64748b', marginTop: 2}}>
                    อัปเดต: {updatedLabel}
                  </div>
                </div>
              </div>

              <div
                style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6}}
                onClick={e => e.stopPropagation()}
              >
                <button
                  type="button"
                  className="mi-btn"
                  style={{minHeight: 38, fontSize: '0.8rem'}}
                  disabled={busy || item.isArchived}
                  onClick={() => onOpenIntake(item.id)}
                >
                  <PackagePlus size={14} />
                  + รับเข้า
                </button>
                <button
                  type="button"
                  className="mi-btn"
                  style={{minHeight: 38, fontSize: '0.8rem'}}
                  disabled={busy}
                  onClick={() => onOpenDetail(item)}
                >
                  <Info size={14} />
                  รายละเอียด / แก้ไข
                </button>
              </div>
            </article>
          );
        })
      )}
    </div>
  );
}
