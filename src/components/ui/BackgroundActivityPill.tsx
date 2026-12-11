'use client';

import {LoaderCircle} from 'lucide-react';

interface Props {
  visible: boolean;
  label?: string;
}

/**
 * Non-blocking corner status pill for background saves and exports.
 * Uses `pointer-events: none` so users can keep typing, scrolling, and switching views freely.
 */
export function BackgroundActivityPill({visible, label = 'กำลังบันทึก…'}: Props) {
  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="background-activity-pill"
      className="no-print"
      style={{
        position: 'fixed',
        left: 16,
        bottom: 16,
        zIndex: 950,
        pointerEvents: 'none',
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        padding: '8px 14px',
        borderRadius: 999,
        background: '#05386B',
        color: '#FFFFFF',
        fontSize: 13,
        fontWeight: 600,
        boxShadow: '0 8px 22px rgba(5, 56, 107, 0.24)',
        border: '1px solid rgba(255, 255, 255, 0.14)',
      }}
    >
      <LoaderCircle size={15} strokeWidth={2} className="spin" />
      <span>{label}</span>
    </div>
  );
}
