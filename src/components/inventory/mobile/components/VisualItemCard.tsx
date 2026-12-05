'use client';
import {useState} from 'react';
import {Plus} from 'lucide-react';
import type {MobileMaterialSummary} from '@/lib/inventory/mobile-service';
import {ItemPhotoThumb} from './ItemPhotoThumb';

interface Props {
  item: MobileMaterialSummary;
  qtyInCart: number;
  onSetCartQty: (materialId: string, nextQty: number) => void;
  onQuickEditPhoto?: (item: MobileMaterialSummary) => void;
}

export function VisualItemCard({item, qtyInCart, onSetCartQty, onQuickEditPhoto}: Props) {
  const [editingNumber, setEditingNumber] = useState(false);
  const [draftNum, setDraftNum] = useState(String(qtyInCart));

  const outOfStock = item.availableQty <= 0;
  const pillClass = outOfStock
    ? 'mi-stock-empty'
    : item.isLowStock
      ? 'mi-stock-low'
      : 'mi-stock-ok';
  const dotClass = outOfStock ? 'is-out' : item.isLowStock ? 'is-low' : 'is-ok';
  const pillText = outOfStock
    ? 'หมดสต๊อก'
    : `${item.isLowStock ? 'ใกล้หมด' : 'พร้อมเบิก'} ${item.availableQty} ${item.unit}`;

  function commitDirectNumber() {
    setEditingNumber(false);
    const parsed = Number(draftNum);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      onSetCartQty(item.id, 0);
      return;
    }
    onSetCartQty(item.id, Math.min(item.availableQty, Math.floor(parsed)));
  }

  function handleCardTap(e: React.MouseEvent<HTMLElement>) {
    if (outOfStock || qtyInCart > 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, input, a, label')) return;
    onSetCartQty(item.id, 1);
  }

  return (
    <article
      className={`mi-card ${qtyInCart > 0 ? 'is-selected' : ''} ${outOfStock ? 'is-out' : 'is-clickable'}`}
      data-mobile-material-id={item.id}
      onClick={handleCardTap}
    >
      <div className="mi-card-photo-wrap">
        <span className={`mi-photo-badge ${pillClass}`}>
          <span className={`mi-status-dot ${dotClass}`} />
          {pillText}
        </span>
        <ItemPhotoThumb
          src={item.photoUrl}
          alt={item.name}
          categoryCode={item.categoryCode}
          size="full"
          zoomable
          onQuickAddPhoto={onQuickEditPhoto ? () => onQuickEditPhoto(item) : undefined}
        />
      </div>

      <div className="mi-card-body">
        <h2 className="mi-card-title" title={item.name}>
          {item.name}
        </h2>
        <div className="mi-card-spec">
          {item.storageLocation?.trim()
            ? `${item.storageLocation} · ${item.unit}`
            : item.specification || item.unit}
        </div>

        <div style={{marginTop: 'auto', paddingTop: 6}}>
          {qtyInCart > 0 ? (
            <div className="mi-stepper" aria-label={`จำนวนเบิก ${item.name}`}>
              <button
                type="button"
                aria-label={`ลดจำนวน ${item.name}`}
                onClick={() => onSetCartQty(item.id, Math.max(0, qtyInCart - 1))}
              >
                −
              </button>
              {editingNumber ? (
                <input
                  type="number"
                  inputMode="numeric"
                  aria-label={`กรอกจำนวนเบิก ${item.name}`}
                  autoFocus
                  min={0}
                  max={item.availableQty}
                  value={draftNum}
                  onChange={e => setDraftNum(e.target.value)}
                  onBlur={commitDirectNumber}
                  onKeyDown={e => {
                    if (e.key === 'Enter') commitDirectNumber();
                  }}
                  style={{
                    width: 44,
                    textAlign: 'center',
                    border: 'none',
                    background: '#ffffff',
                    color: '#18181b',
                    borderRadius: 6,
                    fontWeight: 700,
                    fontSize: '0.9rem',
                    fontVariantNumeric: 'tabular-nums',
                    padding: '3px 2px',
                  }}
                />
              ) : (
                <button
                  type="button"
                  style={{minWidth: 34, fontSize: '0.9rem'}}
                  aria-label={`แก้ไขจำนวน ${item.name}`}
                  onClick={() => {
                    setDraftNum(String(qtyInCart));
                    setEditingNumber(true);
                  }}
                >
                  <span>{qtyInCart}</span>
                </button>
              )}
              <button
                type="button"
                aria-label={`เพิ่มจำนวน ${item.name}`}
                disabled={qtyInCart >= item.availableQty}
                onClick={() => onSetCartQty(item.id, Math.min(item.availableQty, qtyInCart + 1))}
              >
                +
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="mi-btn mi-btn-subtle"
              disabled={outOfStock}
              onClick={() => onSetCartQty(item.id, 1)}
            >
              {outOfStock ? (
                'หมดสต๊อก'
              ) : (
                <>
                  <Plus size={15} strokeWidth={2} />
                  เบิก
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
