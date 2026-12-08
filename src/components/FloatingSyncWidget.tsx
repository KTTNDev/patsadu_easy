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
  RefreshCw,
  X,
} from 'lucide-react';
import {openFolderInExplorer} from '@/lib/open-folder-client';

type SyncMode = 'all' | 'cases' | 'procurement' | 'db' | null;

const DEFAULT_DOCS_FOLDER = 'G:\\My Drive\\เทศบาลตำบลฉลอง\\เอกสารสารบรรณ';

export function FloatingSyncWidget() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<SyncMode>(null);
  const [targetFolder, setTargetFolder] = useState(DEFAULT_DOCS_FOLDER);
  const [statusLines, setStatusLines] = useState<string[]>([]);
  const [errorMsg, setErrorMsg] = useState('');
  const [lastSyncedAt, setLastSyncedAt] = useState('');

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

  if (pathname?.startsWith('/login') || pathname?.startsWith('/print')) {
    return null;
  }

  async function syncCases(): Promise<string> {
    const res = await fetch('/api/cases/mirror-backup', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({action: 'syncNow'}),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || 'ซิงก์แฟ้มงานไม่สำเร็จ');
    return `แฟ้มงาน: ${json.message || json.config?.lastSummary || 'สำเร็จ'}`;
  }

  async function syncProcurement(): Promise<string> {
    const res = await fetch('/api/procurement/mirror-backup', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({action: 'syncNow'}),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || 'ซิงก์จัดซื้อจัดจ้างไม่สำเร็จ');
    return `จัดซื้อจัดจ้าง: ${json.message || json.config?.lastSummary || 'สำเร็จ'}`;
  }

  async function backupDb(): Promise<string> {
    const res = await fetch('/api/settings/sqlite-backup', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({action: 'backupNow'}),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || 'สำรองฐานข้อมูลไม่สำเร็จ');
    return `ฐานข้อมูล: ${json.message || 'สำรองสำเร็จ'}`;
  }

  async function runSync(mode: Exclude<SyncMode, null>) {
    setBusy(mode);
    setErrorMsg('');
    setStatusLines([]);
    const lines: string[] = [];
    try {
      if (mode === 'cases' || mode === 'all') {
        lines.push(await syncCases());
        setStatusLines([...lines]);
      }
      if (mode === 'procurement' || mode === 'all') {
        lines.push(await syncProcurement());
        setStatusLines([...lines]);
      }
      if (mode === 'db' || mode === 'all') {
        lines.push(await backupDb());
        setStatusLines([...lines]);
      }
      const now = new Intl.DateTimeFormat('th-TH-u-nu-latn', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Bangkok',
      }).format(new Date());
      setLastSyncedAt(now);
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'ซิงก์ไม่สำเร็จ');
    } finally {
      setBusy(null);
    }
  }

  async function handleOpenFolder() {
    setErrorMsg('');
    const res = await openFolderInExplorer(targetFolder);
    if (!res.ok) setErrorMsg(res.error || 'เปิดโฟลเดอร์ไม่สำเร็จ');
  }

  return (
    <div
      className="no-print"
      style={{
        position: 'fixed',
        right: 20,
        bottom: 20,
        zIndex: 900,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-end',
        gap: 10,
      }}
    >
      {open && (
        <div
          role="dialog"
          aria-label="ซิงก์ข้อมูลออกโฟลเดอร์กลาง"
          style={{
            width: 320,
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
                ซิงก์ออกโฟลเดอร์กลาง
              </span>
            </div>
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

          <button
            type="button"
            disabled={busy !== null}
            onClick={() => runSync('all')}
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
              cursor: busy !== null ? 'wait' : 'pointer',
            }}
          >
            {busy === 'all' ? (
              <Loader2 size={15} strokeWidth={1.75} className="spin" />
            ) : (
              <RefreshCw size={15} strokeWidth={1.75} />
            )}
            {busy === 'all' ? 'กำลังซิงก์ทั้งหมด...' : 'ซิงก์ทั้งหมดตอนนี้ (แฟ้มงาน + จัดซื้อ + DB)'}
          </button>

          <div style={{display: 'flex', flexDirection: 'column', gap: 6}}>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => runSync('cases')}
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
                cursor: busy !== null ? 'wait' : 'pointer',
                textAlign: 'left',
              }}
            >
              {busy === 'cases' ? (
                <Loader2 size={14} strokeWidth={1.75} className="spin" />
              ) : (
                <FolderKanban size={14} strokeWidth={1.75} color="#1D4ED8" />
              )}
              <span>ซิงก์แฟ้มงานสารบรรณ</span>
            </button>

            <button
              type="button"
              disabled={busy !== null}
              onClick={() => runSync('procurement')}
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
                cursor: busy !== null ? 'wait' : 'pointer',
                textAlign: 'left',
              }}
            >
              {busy === 'procurement' ? (
                <Loader2 size={14} strokeWidth={1.75} className="spin" />
              ) : (
                <FileSpreadsheet size={14} strokeWidth={1.75} color="#0F766E" />
              )}
              <span>ซิงก์แฟ้มจัดซื้อจัดจ้าง</span>
            </button>

            <button
              type="button"
              disabled={busy !== null}
              onClick={() => runSync('db')}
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
                cursor: busy !== null ? 'wait' : 'pointer',
                textAlign: 'left',
              }}
            >
              {busy === 'db' ? (
                <Loader2 size={14} strokeWidth={1.75} className="spin" />
              ) : (
                <DatabaseBackup size={14} strokeWidth={1.75} color="#05386B" />
              )}
              <span>สำรองฐานข้อมูลลง Google Drive</span>
            </button>
          </div>

          {statusLines.length > 0 && (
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
              {statusLines.map((line, i) => (
                <div key={i} style={{display: 'flex', alignItems: 'flex-start', gap: 6}}>
                  <CheckCircle2 size={13} strokeWidth={1.75} style={{flexShrink: 0, marginTop: 2}} />
                  <span>{line}</span>
                </div>
              ))}
            </div>
          )}

          {errorMsg && (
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
              <span>{errorMsg}</span>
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
            {lastSyncedAt && (
              <span style={{fontSize: 11, color: '#64748B', fontVariantNumeric: 'tabular-nums'}}>
                ล่าสุด {lastSyncedAt} น.
              </span>
            )}
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen(prev => !prev)}
        aria-expanded={open}
        title="ซิงก์แฟ้มงานและจัดซื้อจัดจ้างลงโฟลเดอร์กลาง"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 7,
          padding: '9px 14px',
          borderRadius: 999,
          border: '1px solid #05386B',
          background: '#05386B',
          color: '#FFFFFF',
          fontSize: 12.5,
          fontWeight: 700,
          boxShadow: '0 8px 22px rgba(5, 56, 107, 0.28)',
          cursor: 'pointer',
        }}
      >
        {busy !== null ? (
          <Loader2 size={15} strokeWidth={1.75} className="spin" />
        ) : (
          <FolderSync size={15} strokeWidth={1.75} />
        )}
        <span>{busy !== null ? 'กำลังซิงก์...' : 'ซิงก์โฟลเดอร์'}</span>
      </button>
    </div>
  );
}
