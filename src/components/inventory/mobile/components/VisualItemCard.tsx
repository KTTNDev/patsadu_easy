'use client';
import {useState} from 'react';
import {Plus} from 'lucide-react';
import {toThaiDigits} from '@/lib/procurement/formatting';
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
  const pillText = outOfStock
    ? 'หมดสต๊อก'
    : `${item.isLowStock ? 'ใกล้หมด' : 'พร้อมเบิก'} ${toThaiDigits(String(item.availableQty))} ${item.unit}`;

  function commitDirectNumber() {
    setEditingNumber(false);
    const parsed = Number(draftNum);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      onSetCartQty(item.id, 0);
      return;
    }
    onSetCartQty(item.id, Math.min(item.availableQty, Math.floor(parsed)));
  }

  return (
    <article
      className="mi-card"
      data-mobile-material-id={item.id}
      style={
        qtyInCart > 0
          ? {borderColor: '#2563eb', boxShadow: '0 0 0 2px rgba(37, 99, 235, 0.16)'}
          : undefined
      }
    >
      <ItemPhotoThumb
        src={item.photoUrl}
        alt={item.name}
        categoryCode={item.categoryCode}
        size="full"
        zoomable
        onQuickAddPhoto={onQuickEditPhoto ? () => onQuickEditPhoto(item) : undefined}
      />

      <div className="mi-card-body">
        <h2 className="mi-card-title">{item.name}</h2>
        {item.specification && <div className="mi-card-spec">{item.specification}</div>}
        <span className={`mi-stock-pill ${pillClass}`}>{pillText}</span>

        <div style={{marginTop: 'auto', paddingTop: 4}}>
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
                    width: 48,
                    textAlign: 'center',
                    border: 'none',
                    background: '#fff',
                    borderRadius: 6,
                    fontWeight: 800,
                    fontSize: '0.95rem',
                    padding: '4px 2px',
                  }}
                />
              ) : (
                <button
                  type="button"
                  style={{minWidth: 36, fontSize: '0.95rem'}}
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
              className="mi-btn mi-btn-primary"
              disabled={outOfStock}
              onClick={() => onSetCartQty(item.id, 1)}
            >
              <Plus size={16} />
              เบิก
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
