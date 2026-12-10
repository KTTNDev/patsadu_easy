'use client';

import {useEffect, useState} from 'react';
import {usePathname} from 'next/navigation';
import {
  AlertTriangle,
  CheckCircle2,
  DatabaseBackup,
  FileSpreadsheet,
  FolderKanban,
  FolderOpen,
  FolderSync,
  Loader2,
  Lock,
  Minimize2,
  RefreshCw,
  X,
} from 'lucide-react';
import {openFolderInExplorer} from '@/lib/open-folder-client';
import {
  runBackgroundSync,
  useGlobalSyncStatus,
  type BackgroundSyncMode,
} from '@/lib/sync-status-store';

const DEFAULT_DOCS_FOLDER = 'G:\\My Drive\\เทศบาลตำบลฉลอง\\เอกสารสารบรรณ';

export function FloatingSyncWidget() {
  const pathname = usePathname();
  const sync = useGlobalSyncStatus();
  const [open, setOpen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [targetFolder, setTargetFolder] = useState(DEFAULT_DOCS_FOLDER);
  const [localError, setLocalError] = useState('');
  const [isMobileViewport, setIsMobileViewport] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 768px)');
    const syncVp = () => setIsMobileViewport(mq.matches);
    syncVp();
    mq.addEventListener('change', syncVp);
    return () => mq.removeEventListener('change', syncVp);
  }, []);

  useEffect(() => {
    if (!open) return;
    let active = true;
    fetch('/api/cases/mirror-backup', {cache: 'no-store'})
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (!active || !d?.config?.targetFolder) return;
        setTargetFolder(d.config.targetFolder);
      })
      .catch(() => {
        // non-fatal
      });
    return () => {
      active = false;
    };
  }, [open]);

  if (pathname?.startsWith('/login') || pathname?.startsWith('/print') || pathname?.startsWith('/m')) {
    return null;
  }

  function handleStartSync(mode: BackgroundSyncMode) {
    setLocalError('');
    void runBackgroundSync(mode);
  }

  async function handleOpenFolder() {
    setLocalError('');
    const res = await openFolderInExplorer(targetFolder);
    if (!res.ok) setLocalError(res.error || 'เปิดโฟลเดอร์ไม่สำเร็จ');
  }

  const displayError = localError || sync.errorMsg;

  return (
    <div
      className="no-print"
      style={{
        position: 'fixed',
        right: isMobileViewport ? 12 : 16,
        bottom: isMobileViewport ? 88 : 16,
        zIndex: 900,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-end',
        gap: 8,
      }}
    >
      {open && (
        <div
          role="dialog"
          aria-label="ซิงก์ข้อมูลออกโฟลเดอร์กลาง"
          style={{
            width: 332,
            maxWidth: 'calc(100vw - 32px)',
            borderRadius: 14,
            background: '#F2F4F7',
            border: '1px solid #CBD5E1',
            boxShadow: '0 14px 36px rgba(15, 23, 42, 0.18)',
            padding: 14,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8}}>
            <div style={{display: 'flex', alignItems: 'center', gap: 7}}>
              <FolderSync size={16} strokeWidth={1.75} color="#05386B" />
              <span style={{fontSize: 13.5, fontWeight: 700, color: '#0F172A'}}>
                ซิงก์ออกโฟลเดอร์กลาง (ทำงานเบื้องหลัง)
              </span>
            </div>
            <div style={{display: 'inline-flex', alignItems: 'center', gap: 2}}>
              <button
                type="button"
                aria-label="ย่อปุ่มซิงก์"
                title="ย่อเป็นไอคอนเล็ก"
                onClick={() => {
                  setOpen(false);
                  setMinimized(true);
                }}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: '#64748B',
                  cursor: 'pointer',
                  padding: 4,
                  borderRadius: 6,
                  display: 'inline-flex',
                }}
              >
                <Minimize2 size={14} strokeWidth={1.75} />
              </button>
              <button
                type="button"
                aria-label="ปิดหน้าต่างซิงก์"
                onClick={() => setOpen(false)}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: '#64748B',
                  cursor: 'pointer',
                  padding: 4,
                  borderRadius: 6,
                  display: 'inline-flex',
                }}
              >
                <X size={15} strokeWidth={1.75} />
              </button>
            </div>
          </div>

          <div
            style={{
              fontSize: 11.5,
              color: '#475569',
              background: '#FFFFFF',
              border: '1px solid #D5DCE4',
              borderRadius: 8,
              padding: '6px 9px',
              wordBreak: 'break-all',
            }}
          >
            ปลายทาง: <code style={{color: '#05386B'}}>{targetFolder}</code>
          </div>

          {sync.syncing && (
            <div
              role="status"
              style={{
                padding: '8px 10px',
                borderRadius: 8,
                background: '#EFF6FF',
                border: '1px solid #BFDBFE',
                color: '#1E3A8A',
                fontSize: 12,
                display: 'flex',
                alignItems: 'flex-start',
                gap: 7,
              }}
            >
              <Lock size={13} strokeWidth={1.75} style={{flexShrink: 0, marginTop: 2}} />
              <span>
                กำลังซิงก์ขั้นตอน {sync.stepIndex}/{sync.totalSteps} ({sync.stepLabel}) · พับหน้าต่างไปทำงานอื่นต่อได้ (ล็อกปุ่มบันทึกชั่วคราวจนกว่าจะเสร็จ)
              </span>
            </div>
          )}

          <button
            type="button"
            disabled={sync.syncing}
            onClick={() => handleStartSync('all')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 7,
              padding: '9px 12px',
              borderRadius: 9,
              border: 'none',
              background: '#05386B',
              color: '#FFFFFF',
              fontSize: 13,
              fontWeight: 700,
              cursor: sync.syncing ? 'wait' : 'pointer',
              opacity: sync.syncing ? 0.78 : 1,
            }}
          >
            {sync.syncing && sync.mode === 'all' ? (
              <Loader2 size={15} strokeWidth={1.75} className="spin" />
            ) : (
              <RefreshCw size={15} strokeWidth={1.75} />
            )}
            {sync.syncing && sync.mode === 'all'
              ? `กำลังซิงก์ ${sync.stepIndex}/${sync.totalSteps} · ${sync.stepLabel}...`
              : 'ซิงก์ทั้งหมดตอนนี้ (แฟ้มงาน + จัดซื้อ + DB)'}
          </button>

          <div style={{display: 'flex', flexDirection: 'column', gap: 6}}>
            <button
              type="button"
              disabled={sync.syncing}
              onClick={() => handleStartSync('cases')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '7px 10px',
                borderRadius: 8,
                border: '1px solid #CBD5E1',
                background: '#FFFFFF',
                color: '#1E293B',
                fontSize: 12.5,
                fontWeight: 600,
                cursor: sync.syncing ? 'wait' : 'pointer',
                textAlign: 'left',
              }}
            >
              {sync.syncing && sync.mode === 'cases' ? (
                <Loader2 size={14} strokeWidth={1.75} className="spin" />
              ) : (
                <FolderKanban size={14} strokeWidth={1.75} color="#1D4ED8" />
              )}
              <span>ซิงก์แฟ้มงานสารบรรณ</span>
            </button>

            <button
              type="button"
              disabled={sync.syncing}
              onClick={() => handleStartSync('procurement')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '7px 10px',
                borderRadius: 8,
                border: '1px solid #CBD5E1',
                background: '#FFFFFF',
                color: '#1E293B',
                fontSize: 12.5,
                fontWeight: 600,
                cursor: sync.syncing ? 'wait' : 'pointer',
                textAlign: 'left',
              }}
            >
              {sync.syncing && sync.mode === 'procurement' ? (
                <Loader2 size={14} strokeWidth={1.75} className="spin" />
              ) : (
                <FileSpreadsheet size={14} strokeWidth={1.75} color="#0F766E" />
              )}
              <span>ซิงก์แฟ้มจัดซื้อจัดจ้าง</span>
            </button>

            <button
              type="button"
              disabled={sync.syncing}
              onClick={() => handleStartSync('db')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '7px 10px',
                borderRadius: 8,
                border: '1px solid #CBD5E1',
                background: '#FFFFFF',
                color: '#1E293B',
                fontSize: 12.5,
                fontWeight: 600,
                cursor: sync.syncing ? 'wait' : 'pointer',
                textAlign: 'left',
              }}
            >
              {sync.syncing && sync.mode === 'db' ? (
                <Loader2 size={14} strokeWidth={1.75} className="spin" />
              ) : (
                <DatabaseBackup size={14} strokeWidth={1.75} color="#05386B" />
              )}
              <span>สำรองฐานข้อมูลลง Google Drive</span>
            </button>
          </div>

          {sync.statusLines.length > 0 && (
            <div
              role="status"
              style={{
                padding: '8px 10px',
                borderRadius: 8,
                background: '#ECFDF5',
                border: '1px solid #A7F3D0',
                color: '#065F46',
                fontSize: 12,
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              {sync.statusLines.map((line, i) => (
                <div key={i} style={{display: 'flex', alignItems: 'flex-start', gap: 6}}>
                  <CheckCircle2 size={13} strokeWidth={1.75} style={{flexShrink: 0, marginTop: 2}} />
                  <span>{line}</span>
                </div>
              ))}
            </div>
          )}

          {displayError && (
            <div
              role="alert"
              style={{
                padding: '8px 10px',
                borderRadius: 8,
                background: '#FEF2F2',
                border: '1px solid #FECACA',
                color: '#991B1B',
                fontSize: 12,
                display: 'flex',
                alignItems: 'flex-start',
                gap: 6,
              }}
            >
              <AlertTriangle size={13} strokeWidth={1.75} style={{flexShrink: 0, marginTop: 2}} />
              <span>{displayError}</span>
            </div>
          )}

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              paddingTop: 4,
              borderTop: '1px solid #D5DCE4',
            }}
          >
            <button
              type="button"
              onClick={handleOpenFolder}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                border: 'none',
                background: 'transparent',
                color: '#05386B',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                padding: '4px 2px',
              }}
            >
              <FolderOpen size={14} strokeWidth={1.75} />
              เปิดโฟลเดอร์ใน Explorer
            </button>
            {sync.lastSyncedAt && (
              <span style={{fontSize: 11, color: '#64748B', fontVariantNumeric: 'tabular-nums'}}>
                ล่าสุด {sync.lastSyncedAt} น.
              </span>
            )}
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => {
          setMinimized(false);
          setOpen(prev => !prev);
        }}
        aria-expanded={open}
        title="ซิงก์แฟ้มงานและจัดซื้อจัดจ้างลงโฟลเดอร์กลาง"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 7,
          padding: minimized && !sync.syncing ? '9px' : '8px 13px',
          borderRadius: 999,
          border: `1px solid ${sync.syncing ? '#1D4ED8' : '#05386B'}`,
          background: sync.syncing ? '#1D4ED8' : '#05386B',
          color: '#FFFFFF',
          fontSize: 12.5,
          fontWeight: 700,
          boxShadow: '0 8px 22px rgba(5, 56, 107, 0.25)',
          cursor: 'pointer',
        }}
      >
        {sync.syncing ? (
          <Loader2 size={15} strokeWidth={1.75} className="spin" />
        ) : (
          <FolderSync size={15} strokeWidth={1.75} />
        )}
        {(!minimized || sync.syncing) && (
          <span style={{fontVariantNumeric: 'tabular-nums'}}>
            {sync.syncing
              ? `กำลังซิงก์ ${sync.stepIndex}/${sync.totalSteps} · ${sync.stepLabel}`
              : 'ซิงก์โฟลเดอร์'}
          </span>
        )}
      </button>
    </div>
  );
}
