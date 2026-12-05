'use client';
import {useEffect, useRef, useState} from 'react';

interface Props {
  visible: boolean;
  label?: string;
  inline?: boolean;
  progress?: number;
}

export function ChalongLoadingOverlay({
  visible,
  label = 'กำลังโหลดข้อมูล…',
  inline = false,
  progress,
}: Props) {
  const [rendered, setRendered] = useState(visible);
  const [fadingOut, setFadingOut] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [displayPct, setDisplayPct] = useState(visible ? 8 : 0);
  const startRef = useRef<number>(0);

  useEffect(() => {
    if (visible) {
      startRef.current = performance.now();
      setRendered(true);
      setFadingOut(false);
      setElapsedMs(0);
      setDisplayPct(progress !== undefined ? Math.max(5, Math.min(100, progress)) : 8);

      const timer = window.setInterval(() => {
        const ms = Math.max(0, performance.now() - startRef.current);
        setElapsedMs(ms);
        if (progress !== undefined) {
          setDisplayPct(Math.max(5, Math.min(100, progress)));
        } else {
          // Real-time asymptotic progress bar: climbs smoothly with actual wait duration, caps at 94% until real completion
          const seconds = ms / 1000;
          const pct = Math.min(94, Math.round(10 + 84 * (1 - Math.exp(-seconds / 2.2))));
          setDisplayPct(pct);
        }
      }, 100);

      return () => window.clearInterval(timer);
    }

    if (rendered) {
      setDisplayPct(100);
      setFadingOut(true);
      const doneTimer = window.setTimeout(() => {
        setRendered(false);
        setFadingOut(false);
      }, 220);
      return () => window.clearTimeout(doneTimer);
    }
    return undefined;
  }, [visible, progress, rendered]);

  if (!rendered) return null;

  const elapsedSec = (elapsedMs / 1000).toFixed(1);

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="chalong-loading-overlay"
      style={{
        position: inline ? 'absolute' : 'fixed',
        inset: 0,
        zIndex: inline ? 20 : 1400,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
        background: inline ? 'rgba(250, 250, 250, 0.94)' : 'rgba(250, 250, 250, 0.88)',
        backdropFilter: 'blur(8px)',
        WebkitBackdropFilter: 'blur(8px)',
        opacity: fadingOut ? 0 : 1,
        transition: 'opacity 200ms ease',
        pointerEvents: fadingOut ? 'none' : 'auto',
      }}
    >
      <style>{`
        @keyframes chalong-spin {
          to { transform: rotate(360deg); }
        }
      `}</style>
      <div
        style={{
          width: '100%',
          maxWidth: 300,
          background: '#ffffff',
          border: '1px solid rgba(228, 228, 231, 0.9)',
          borderRadius: 18,
          padding: '22px 20px 18px',
          boxShadow: '0 14px 36px rgba(24, 24, 27, 0.1)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 12,
          textAlign: 'center',
        }}
      >
        <div
          style={{
            position: 'relative',
            width: inline ? 64 : 76,
            height: inline ? 64 : 76,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              borderRadius: '9999px',
              border: '2.5px solid #e4e4e7',
              borderTopColor: '#047857',
              animation: 'chalong-spin 0.95s linear infinite',
            }}
          />
          <img
            src="/icons/work-inventory-logo.jpg"
            alt="ทำงาน ทำงาน ทำงาน — คลังพัสดุฉลอง"
            width={inline ? 52 : 62}
            height={inline ? 52 : 62}
            style={{
              width: inline ? 52 : 62,
              height: inline ? 52 : 62,
              borderRadius: '9999px',
              objectFit: 'cover',
              display: 'block',
            }}
          />
        </div>

        <div style={{display: 'flex', flexDirection: 'column', gap: 2}}>
          <div style={{fontSize: '0.88rem', fontWeight: 700, color: '#18181b'}}>
            {label}
          </div>
          <div style={{fontSize: '0.72rem', fontWeight: 500, color: '#71717a'}}>
            กองสวัสดิการสังคม เทศบาลตำบลฉลอง
          </div>
        </div>

        {/* Real-time progress bar & elapsed wait timer */}
        <div style={{width: '100%', display: 'flex', flexDirection: 'column', gap: 5}}>
          <div
            style={{
              width: '100%',
              height: 6,
              borderRadius: 9999,
              background: '#f4f4f5',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: `${displayPct}%`,
                height: '100%',
                borderRadius: 9999,
                background: '#047857',
                transition: 'width 160ms ease-out',
              }}
            />
          </div>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: '0.72rem',
              fontWeight: 600,
              color: '#52525b',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            <span>ระยะเวลารอ {elapsedSec} วินาที</span>
            <span>{displayPct}%</span>
          </div>
        </div>
      </div>
    </div>
  );
}
