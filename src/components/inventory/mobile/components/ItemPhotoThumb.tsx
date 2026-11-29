'use client';
import {useState} from 'react';
import {createPortal} from 'react-dom';
import {Camera, Package, X} from 'lucide-react';

interface Props {
  src?: string;
  alt: string;
  categoryCode?: string;
  size?: number | 'full';
  zoomable?: boolean;
  onQuickAddPhoto?: () => void;
}

export function ItemPhotoThumb({
  src,
  alt,
  categoryCode,
  size = 48,
  zoomable = false,
  onQuickAddPhoto,
}: Props) {
  const [zoomed, setZoomed] = useState(false);
  const isFull = size === 'full';

  const boxStyle: React.CSSProperties = isFull
    ? {
        width: '100%',
        aspectRatio: '1 / 1',
        background: '#f1f5f9',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        position: 'relative',
      }
    : {
        width: size,
        height: size,
        borderRadius: 10,
        background: '#f1f5f9',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        flexShrink: 0,
        position: 'relative',
        border: '1px solid #e2e8f0',
      };

  return (
    <>
      <div
        style={boxStyle}
        onClick={
          src && zoomable
            ? e => {
                e.stopPropagation();
                setZoomed(true);
              }
            : !src && onQuickAddPhoto
              ? e => {
                  e.stopPropagation();
                  onQuickAddPhoto();
                }
              : undefined
        }
        role={src && zoomable ? 'button' : undefined}
        aria-label={src && zoomable ? `ขยายดูรูป ${alt}` : undefined}
      >
        {src ? (
          <img
            src={src}
            alt={alt}
            loading="lazy"
            style={{width: '100%', height: '100%', objectFit: 'cover', display: 'block'}}
          />
        ) : (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 3,
              color: '#94a3b8',
            }}
          >
            <Package size={isFull ? 32 : 20} />
            {isFull && categoryCode && (
              <span style={{fontSize: '0.72rem', fontWeight: 700}}>หมวด {categoryCode}</span>
            )}
            {isFull && onQuickAddPhoto && (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  background: '#e0f2fe',
                  color: '#0369a1',
                  padding: '2px 8px',
                  borderRadius: 999,
                  marginTop: 2,
                }}
              >
                <Camera size={11} />
                เพิ่มรูป
              </span>
            )}
          </div>
        )}
      </div>

      {zoomed &&
        src &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="mi-sheet-backdrop"
            style={{alignItems: 'center', justifyContent: 'center', padding: 16, zIndex: 999}}
            role="dialog"
            aria-modal="true"
            aria-label={`ภาพขยาย ${alt}`}
            onClick={() => setZoomed(false)}
          >
            <div
              style={{
                background: '#0f172a',
                borderRadius: 16,
                padding: 12,
                maxWidth: '100%',
                width: 360,
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
              onClick={e => e.stopPropagation()}
            >
              <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#fff'}}>
                <strong style={{fontSize: '0.9rem'}}>{alt}</strong>
                <button
                  type="button"
                  className="mi-icon-btn"
                  aria-label="ปิดภาพขยาย"
                  onClick={() => setZoomed(false)}
                >
                  <X size={16} />
                </button>
              </div>
              <img
                src={src}
                alt={alt}
                style={{width: '100%', maxHeight: '70dvh', objectFit: 'contain', borderRadius: 10}}
              />
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
