'use client';
import {ArrowLeftRight, MapPin, Monitor} from 'lucide-react';
import {effectiveAssetLocation} from '@/lib/inventory/asset-service';
import type {AssetItem, AssetLoan} from '@/lib/inventory/types';

interface Props {
  asset: AssetItem;
  activeLoan?: AssetLoan;
  busy: boolean;
  onOpenDetail: (asset: AssetItem) => void;
  onQuickMove: (asset: AssetItem) => void;
  onQuickLoanOrReturn: (asset: AssetItem, activeLoan?: AssetLoan) => void;
}

export function VisualAssetCard({
  asset,
  activeLoan,
  busy,
  onOpenDetail,
  onQuickMove,
  onQuickLoanOrReturn,
}: Props) {
  const loc = effectiveAssetLocation(asset);
  const isMaintenance =
    asset.conditionStatus === 'MAINTENANCE' || asset.condition === 'DAMAGED_REPAIRABLE';
  const isDisposed =
    asset.conditionStatus === 'DISPOSED' ||
    asset.condition === 'UNSERVICEABLE_DISPOSE' ||
    asset.condition === 'MISSING';

  const statusPill = activeLoan
    ? {cls: 'mi-stock-low', dot: 'is-low', label: 'ถูกยืม'}
    : isMaintenance || isDisposed
      ? {cls: 'mi-stock-empty', dot: 'is-out', label: isDisposed ? 'จำหน่าย' : 'ชำรุด'}
      : {cls: 'mi-stock-ok', dot: 'is-ok', label: 'พร้อมใช้'};

  return (
    <article
      className={`mi-card is-clickable ${asset.isArchived ? 'is-out' : ''}`}
      data-asset-card-id={asset.id}
      onClick={e => {
        const target = e.target as HTMLElement;
        if (target.closest('button')) return;
        onOpenDetail(asset);
      }}
    >
      <div className="mi-card-photo-wrap">
        <span className={`mi-photo-badge ${statusPill.cls}`}>
          <span className={`mi-status-dot ${statusPill.dot}`} />
          {statusPill.label}
        </span>
        <div className="mi-card-photo">
          {asset.photoUrl ? (
            <img src={asset.photoUrl} alt={asset.name} loading="lazy" />
          ) : (
            <Monitor size={30} strokeWidth={1.6} color="#a1a1aa" />
          )}
        </div>
      </div>

      <div className="mi-card-body">
        <h2 className="mi-card-title" title={asset.name}>
          {asset.name}
        </h2>
        <div className="mi-card-spec mi-num">{asset.assetCode}</div>
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            fontSize: '0.72rem',
            fontWeight: 600,
            color: loc ? '#3f3f46' : '#a1a1aa',
            marginTop: 2,
            minWidth: 0,
          }}
        >
          <MapPin size={12} strokeWidth={2} style={{flexShrink: 0, color: '#047857'}} />
          <span style={{overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'}}>
            {loc || 'ยังไม่ระบุที่เก็บ'}
          </span>
        </div>

        <div
          style={{
            marginTop: 'auto',
            paddingTop: 6,
            display: 'grid',
            gridTemplateColumns: '1fr auto',
            gap: 6,
          }}
        >
          <button
            type="button"
            className={`mi-btn ${activeLoan ? 'mi-btn-success' : 'mi-btn-subtle'}`}
            style={{minHeight: 36, fontSize: '0.76rem', padding: '4px 8px'}}
            disabled={busy || asset.isArchived}
            onClick={() => onQuickLoanOrReturn(asset, activeLoan)}
          >
            <ArrowLeftRight size={13} />
            {activeLoan ? 'รับคืน' : 'ยืม'}
          </button>
          <button
            type="button"
            className="mi-icon-btn"
            style={{minHeight: 36, minWidth: 36}}
            aria-label={`ย้ายที่เก็บ ${asset.name}`}
            title="ย้ายที่เก็บ"
            disabled={busy || asset.isArchived}
            onClick={() => onQuickMove(asset)}
          >
            <MapPin size={14} />
          </button>
        </div>
      </div>
    </article>
  );
}
