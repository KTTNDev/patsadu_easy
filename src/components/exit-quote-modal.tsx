'use client';

import {useEffect, useState} from 'react';
import {
  Coffee,
  LogOut,
  Power,
  Quote,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  EXIT_QUOTES,
  EXIT_QUOTE_CATEGORY_META,
  pickRandomExitQuote,
  type ExitQuote,
} from '@/lib/exit-quotes';

export function ExitQuoteModal({
  open,
  mode,
  busy = false,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  mode: 'logout' | 'quit';
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const [quote, setQuote] = useState<ExitQuote>(() => EXIT_QUOTES[0]);

  useEffect(() => {
    if (!open) return;
    setQuote(pickRandomExitQuote());
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onCancel]);

  if (!open) return null;

  const meta = EXIT_QUOTE_CATEGORY_META[quote.category];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="exit-quote-heading"
      onMouseDown={e => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1200,
        background: 'rgba(15, 23, 42, 0.52)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 520,
          borderRadius: 16,
          background: '#F2F4F7',
          border: '1px solid #CBD5E1',
          boxShadow: '0 24px 48px rgba(15, 23, 42, 0.22)',
          overflow: 'hidden',
          color: '#0F172A',
        }}
      >
        {/* Top bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '14px 18px 10px',
            gap: 10,
          }}
        >
          <div style={{display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap'}}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '3px 10px',
                borderRadius: 999,
                fontSize: 12,
                fontWeight: 600,
                background: meta.bg,
                color: meta.fg,
              }}
            >
              <span
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: '50%',
                  background: meta.dot,
                }}
              />
              {meta.label}
            </span>
            <span
              style={{
                fontSize: 12,
                color: '#64748B',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              #{quote.id} / {EXIT_QUOTES.length}
            </span>
          </div>

          <button
            type="button"
            disabled={busy}
            aria-label="ปิดหน้าต่าง"
            onClick={onCancel}
            style={{
              width: 30,
              height: 30,
              borderRadius: 8,
              border: '1px solid transparent',
              background: 'transparent',
              color: '#64748B',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <X size={16} strokeWidth={1.75} />
          </button>
        </div>

        {/* Heading + Quote Card */}
        <div style={{padding: '4px 18px 16px', display: 'flex', flexDirection: 'column', gap: 12}}>
          <div style={{display: 'flex', alignItems: 'center', gap: 10}}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                background: '#FFFFFF',
                border: '1px solid #E2E8F0',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: meta.dot,
                flexShrink: 0,
              }}
            >
              <Coffee size={18} strokeWidth={1.75} />
            </div>
            <div>
              <h2
                id="exit-quote-heading"
                style={{margin: 0, fontSize: 17, fontWeight: 700, color: '#0F172A'}}
              >
                {meta.heading}
              </h2>
              <p style={{margin: '2px 0 0', fontSize: 12.5, color: '#64748B'}}>
                {mode === 'quit'
                  ? 'ก่อนปิดโปรแกรม รับข้อความดีๆ ติดไม้ติดมือกลับบ้านสักหน่อยนะ'
                  : 'ก่อนออกจากระบบ รับข้อความดีๆ ติดไม้ติดมือกลับบ้านสักหน่อยนะ'}
              </p>
            </div>
          </div>

          <div
            style={{
              position: 'relative',
              background: '#FFFFFF',
              borderRadius: 12,
              border: '1px solid #E2E8F0',
              padding: '18px 20px',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <Quote
              size={20}
              strokeWidth={1.75}
              style={{color: '#CBD5E1', position: 'absolute', top: 14, right: 16}}
            />

            {quote.en && (
              <p
                style={{
                  margin: 0,
                  paddingRight: 26,
                  fontSize: 15,
                  lineHeight: 1.55,
                  fontWeight: 600,
                  color: '#1E293B',
                  fontStyle: 'italic',
                }}
              >
                “{quote.en}”
              </p>
            )}

            <p
              style={{
                margin: 0,
                paddingRight: quote.en ? 0 : 26,
                fontSize: quote.en ? 14.5 : 16.5,
                lineHeight: 1.65,
                fontWeight: quote.en ? 500 : 600,
                color: quote.en ? '#334155' : '#0F172A',
              }}
            >
              {quote.en ? `แปล: ${quote.th}` : `“${quote.th}”`}
            </p>

            {quote.author && (
              <div
                style={{
                  marginTop: 2,
                  fontSize: 12.5,
                  fontWeight: 600,
                  color: '#64748B',
                  textAlign: 'right',
                }}
              >
                — {quote.author}
              </div>
            )}
          </div>
        </div>

        {/* Footer actions */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
            padding: '12px 18px 16px',
            borderTop: '1px solid #E2E8F0',
            background: '#E6EBF0',
          }}
        >
          <button
            type="button"
            disabled={busy}
            onClick={() => setQuote(prev => pickRandomExitQuote(prev.id))}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '8px 12px',
              borderRadius: 9,
              border: '1px solid #CBD5E1',
              background: '#FFFFFF',
              color: '#334155',
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <RefreshCw size={14} strokeWidth={1.75} />
            สุ่มคำคมใหม่
          </button>

          <div style={{display: 'flex', alignItems: 'center', gap: 8}}>
            <button
              type="button"
              disabled={busy}
              onClick={onCancel}
              style={{
                padding: '8px 14px',
                borderRadius: 9,
                border: '1px solid #CBD5E1',
                background: '#FFFFFF',
                color: '#1E293B',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              อยู่ทำงานต่อ
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onConfirm}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '8px 16px',
                borderRadius: 9,
                border: 'none',
                background: '#0F172A',
                color: '#FFFFFF',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {mode === 'quit' ? (
                <Power size={14} strokeWidth={1.75} />
              ) : (
                <LogOut size={14} strokeWidth={1.75} />
              )}
              {mode === 'quit' ? 'ปิดโปรแกรมเลย' : 'ยืนยันออกจากระบบ'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
