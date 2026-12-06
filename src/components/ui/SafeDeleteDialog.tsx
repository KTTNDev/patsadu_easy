'use client';
import {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {AlertTriangle, ShieldAlert, Trash2, X} from 'lucide-react';

export const GLOBAL_DELETE_CONFIRM_PHRASE = 'ยืนยันการลบ';

interface Props {
  open: boolean;
  title: string;
  itemName?: string;
  description?: string;
  warnings?: string[];
  confirmLabel?: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void | Promise<void>;
}

export function SafeDeleteDialog({
  open,
  title,
  itemName,
  description,
  warnings,
  confirmLabel = 'ยืนยันการลบ',
  busy = false,
  onCancel,
  onConfirm,
}: Props) {
  const [typed, setTyped] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setTyped('');
    requestAnimationFrame(() => inputRef.current?.focus());
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        e.preventDefault();
        onCancel();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onCancel]);

  if (!open || typeof document === 'undefined') return null;

  const trimmed = typed.trim();
  const isValid =
    trimmed === GLOBAL_DELETE_CONFIRM_PHRASE ||
    (Boolean(itemName?.trim()) && trimmed === itemName!.trim());

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isValid || busy) return;
    await onConfirm();
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-testid="safe-delete-dialog"
      onClick={e => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1500,
        background: 'rgba(15, 23, 42, 0.44)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <form
        onSubmit={e => void handleSubmit(e)}
        style={{
          width: 'min(440px, 100%)',
          background: '#F2F4F7',
          border: '1px solid #D5DCE4',
          borderRadius: 12,
          boxShadow: '0 20px 50px rgba(15, 23, 42, 0.22)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            padding: '14px 16px',
            background: '#FEF2F2',
            borderBottom: '1px solid #FECACA',
          }}
        >
          <div style={{display: 'flex', alignItems: 'center', gap: 9, color: '#991B1B', fontWeight: 700, fontSize: 15}}>
            <ShieldAlert size={19} strokeWidth={1.85} />
            <span>{title}</span>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="ปิดหน้าต่างยืนยันการลบ"
            style={{color: '#991B1B', padding: 4, borderRadius: 6}}
          >
            <X size={16} />
          </button>
        </div>

        <div style={{padding: 16, display: 'flex', flexDirection: 'column', gap: 10}}>
          {itemName && (
            <div
              style={{
                padding: '8px 10px',
                borderRadius: 8,
                background: '#FFFFFF',
                border: '1px solid #D5DCE4',
                fontSize: 13.5,
                fontWeight: 700,
                color: '#0F172A',
              }}
            >
              {itemName}
            </div>
          )}

          {description && (
            <div style={{fontSize: 13.5, color: '#1E293B', lineHeight: 1.55}}>{description}</div>
          )}

          <div
            style={{
              background: '#FEE2E2',
              border: '1px solid #FCA5A5',
              borderRadius: 9,
              padding: '9px 12px',
              color: '#7F1D1D',
              fontSize: 12.5,
              lineHeight: 1.5,
            }}
          >
            <div style={{display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, marginBottom: 4}}>
              <AlertTriangle size={14} strokeWidth={2} />
              <span>คำเตือนก่อนดำเนินการลบ</span>
            </div>
            <ul style={{margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 2}}>
              {(warnings && warnings.length > 0
                ? warnings
                : [
                    'การลบรายการนี้จะมีผลทันทีและอาจไม่สามารถกู้คืนได้จากหน้าจอนี้',
                    'กรุณาตรวจสอบชื่อรายการและผลกระทบต่อเอกสารที่เชื่อมโยงก่อนยืนยัน',
                  ]
              ).map((w, idx) => (
                <li key={idx}>{w}</li>
              ))}
            </ul>
          </div>

          <label style={{display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5, fontWeight: 600, color: '#991B1B'}}>
            <span>
              พิมพ์คำว่า &quot;{GLOBAL_DELETE_CONFIRM_PHRASE}&quot;
              {itemName ? ` หรือชื่อรายการ` : ''} เพื่อยืนยัน
            </span>
            <input
              ref={inputRef}
              type="text"
              value={typed}
              onChange={e => setTyped(e.target.value)}
              placeholder={GLOBAL_DELETE_CONFIRM_PHRASE}
              aria-label="พิมพ์คำยืนยันการลบ"
              disabled={busy}
              style={{
                width: '100%',
                padding: '9px 11px',
                borderRadius: 8,
                border: '1px solid #FCA5A5',
                background: '#FFFFFF',
                fontSize: 14,
                color: '#0F172A',
              }}
            />
          </label>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            gap: 8,
            padding: '12px 16px',
            borderTop: '1px solid #D5DCE4',
            background: '#E6EBF0',
          }}
        >
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            style={{
              height: 34,
              padding: '0 14px',
              borderRadius: 7,
              border: '1px solid #CBD5E1',
              background: '#FFFFFF',
              color: '#334155',
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            ยกเลิก
          </button>
          <button
            type="submit"
            disabled={!isValid || busy}
            data-testid="safe-delete-confirm-btn"
            style={{
              height: 34,
              padding: '0 14px',
              borderRadius: 7,
              border: 'none',
              background: isValid && !busy ? '#DC2626' : '#FCA5A5',
              color: '#FFFFFF',
              fontSize: 13,
              fontWeight: 700,
              cursor: isValid && !busy ? 'pointer' : 'not-allowed',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Trash2 size={14} />
            {busy ? 'กำลังลบ…' : confirmLabel}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
