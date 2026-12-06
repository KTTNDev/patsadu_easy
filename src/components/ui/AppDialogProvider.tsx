'use client';
import {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {AlertTriangle, CheckCircle2, Info, ShieldAlert, X} from 'lucide-react';

export type AppDialogVariant = 'warning' | 'danger' | 'info' | 'success';

export interface AppConfirmOptions {
  title: string;
  itemName?: string;
  description: string;
  warnings?: string[];
  variant?: AppDialogVariant;
  confirmLabel?: string;
  cancelLabel?: string;
}

export interface AppAlertOptions {
  title: string;
  itemName?: string;
  description: string;
  warnings?: string[];
  variant?: AppDialogVariant;
  confirmLabel?: string;
}

interface ActiveRequest {
  kind: 'confirm' | 'alert';
  title: string;
  itemName?: string;
  description: string;
  warnings: string[];
  variant: AppDialogVariant;
  confirmLabel: string;
  cancelLabel: string;
  resolve: (result: boolean) => void;
}

type Listener = (req: ActiveRequest) => void;
let activeListener: Listener | null = null;

export function appConfirm(options: AppConfirmOptions): Promise<boolean> {
  if (!activeListener) {
    if (typeof window !== 'undefined') {
      const msg = [options.title, options.description, ...(options.warnings ?? [])].filter(Boolean).join('\n\n');
      return Promise.resolve(window.confirm(msg));
    }
    return Promise.resolve(false);
  }
  return new Promise<boolean>(resolve => {
    activeListener!({
      kind: 'confirm',
      title: options.title,
      itemName: options.itemName,
      description: options.description,
      warnings: options.warnings ?? [],
      variant: options.variant ?? 'warning',
      confirmLabel: options.confirmLabel ?? 'ยืนยันดำเนินการ',
      cancelLabel: options.cancelLabel ?? 'ยกเลิก',
      resolve,
    });
  });
}

export function appAlert(options: AppAlertOptions): Promise<void> {
  if (!activeListener) {
    if (typeof window !== 'undefined') {
      const msg = [options.title, options.description, ...(options.warnings ?? [])].filter(Boolean).join('\n\n');
      window.alert(msg);
    }
    return Promise.resolve();
  }
  return new Promise<void>(resolve => {
    activeListener!({
      kind: 'alert',
      title: options.title,
      itemName: options.itemName,
      description: options.description,
      warnings: options.warnings ?? [],
      variant: options.variant ?? 'info',
      confirmLabel: options.confirmLabel ?? 'รับทราบ',
      cancelLabel: '',
      resolve: () => resolve(),
    });
  });
}

const VARIANT_STYLE: Record<
  AppDialogVariant,
  {
    headBg: string;
    headBorder: string;
    headColor: string;
    warnBg: string;
    warnBorder: string;
    warnColor: string;
    btnBg: string;
    btnHoverBg: string;
  }
> = {
  warning: {
    headBg: '#FFFBEB',
    headBorder: '#FDE68A',
    headColor: '#92400E',
    warnBg: '#FEF3C7',
    warnBorder: '#FCD34D',
    warnColor: '#78350F',
    btnBg: '#D97706',
    btnHoverBg: '#B45309',
  },
  danger: {
    headBg: '#FEF2F2',
    headBorder: '#FECACA',
    headColor: '#991B1B',
    warnBg: '#FEE2E2',
    warnBorder: '#FCA5A5',
    warnColor: '#7F1D1D',
    btnBg: '#DC2626',
    btnHoverBg: '#B91C1C',
  },
  info: {
    headBg: '#EFF6FF',
    headBorder: '#BFDBFE',
    headColor: '#1E3A8A',
    warnBg: '#DBEAFE',
    warnBorder: '#93C5FD',
    warnColor: '#1E40AF',
    btnBg: '#05386B',
    btnHoverBg: '#03294F',
  },
  success: {
    headBg: '#ECFDF5',
    headBorder: '#A7F3D0',
    headColor: '#065F46',
    warnBg: '#D1FAE5',
    warnBorder: '#6EE7B7',
    warnColor: '#064E3B',
    btnBg: '#059669',
    btnHoverBg: '#047857',
  },
};

export function AppDialogProvider() {
  const [queue, setQueue] = useState<ActiveRequest[]>([]);
  const confirmBtnRef = useRef<HTMLButtonElement>(null);
  const current = queue[0] ?? null;

  useEffect(() => {
    const handler: Listener = req => setQueue(prev => [...prev, req]);
    activeListener = handler;
    return () => {
      if (activeListener === handler) activeListener = null;
    };
  }, []);

  useEffect(() => {
    if (!current) return;
    requestAnimationFrame(() => confirmBtnRef.current?.focus());
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeCurrent(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current]);

  function closeCurrent(result: boolean) {
    setQueue(prev => {
      const [head, ...rest] = prev;
      if (head) head.resolve(result);
      return rest;
    });
  }

  if (!current || typeof document === 'undefined') return null;

  const theme = VARIANT_STYLE[current.variant];
  const Icon =
    current.variant === 'danger'
      ? ShieldAlert
      : current.variant === 'warning'
        ? AlertTriangle
        : current.variant === 'success'
          ? CheckCircle2
          : Info;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={current.title}
      data-testid="app-confirm-dialog"
      onClick={e => {
        if (e.target === e.currentTarget) closeCurrent(false);
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1600,
        background: 'rgba(15, 23, 42, 0.48)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        style={{
          width: 'min(480px, 100%)',
          background: '#F2F4F7',
          border: '1px solid #CBD5E1',
          borderRadius: 14,
          boxShadow: '0 24px 56px rgba(15, 23, 42, 0.26)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            padding: '14px 18px',
            background: theme.headBg,
            borderBottom: `1px solid ${theme.headBorder}`,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 9,
              color: theme.headColor,
              fontWeight: 700,
              fontSize: 15,
            }}
          >
            <Icon size={19} strokeWidth={1.85} style={{flexShrink: 0}} />
            <span>{current.title}</span>
          </div>
          <button
            type="button"
            onClick={() => closeCurrent(false)}
            aria-label="ปิดหน้าต่างแจ้งเตือน"
            style={{
              background: 'transparent',
              border: 'none',
              color: theme.headColor,
              padding: 4,
              borderRadius: 6,
              cursor: 'pointer',
              display: 'flex',
            }}
          >
            <X size={16} strokeWidth={1.75} />
          </button>
        </div>

        {/* Body */}
        <div style={{padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 12}}>
          {current.itemName && (
            <div
              style={{
                padding: '9px 12px',
                borderRadius: 8,
                background: '#FFFFFF',
                border: '1px solid #CBD5E1',
                fontSize: 13.5,
                fontWeight: 700,
                color: '#0F172A',
              }}
            >
              {current.itemName}
            </div>
          )}

          <p
            style={{
              margin: 0,
              fontSize: 13.5,
              color: '#1E293B',
              lineHeight: 1.6,
            }}
          >
            {current.description}
          </p>

          {current.warnings.length > 0 && (
            <div
              style={{
                background: theme.warnBg,
                border: `1px solid ${theme.warnBorder}`,
                borderRadius: 9,
                padding: '10px 12px',
                color: theme.warnColor,
                fontSize: 12.5,
                lineHeight: 1.55,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontWeight: 700,
                  marginBottom: 4,
                }}
              >
                <AlertTriangle size={14} strokeWidth={2} />
                <span>คำเตือนและผลกระทบที่เจ้าหน้าที่ควรทราบ</span>
              </div>
              <ul style={{margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 3}}>
                {current.warnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            gap: 8,
            padding: '12px 18px',
            borderTop: '1px solid #CBD5E1',
            background: '#E6EBF0',
          }}
        >
          {current.kind === 'confirm' && (
            <button
              type="button"
              onClick={() => closeCurrent(false)}
              style={{
                height: 36,
                padding: '0 16px',
                borderRadius: 8,
                border: '1px solid #CBD5E1',
                background: '#FFFFFF',
                color: '#334155',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {current.cancelLabel}
            </button>
          )}
          <button
            ref={confirmBtnRef}
            type="button"
            data-testid="app-dialog-confirm-btn"
            onClick={() => closeCurrent(true)}
            style={{
              height: 36,
              padding: '0 16px',
              borderRadius: 8,
              border: 'none',
              background: theme.btnBg,
              color: '#FFFFFF',
              fontSize: 13,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {current.confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
