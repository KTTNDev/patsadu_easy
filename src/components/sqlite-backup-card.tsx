'use client';
import {useEffect, useState} from 'react';
import {
  CheckCircle2,
  DatabaseBackup,
  FolderCheck,
  FolderOpen,
  HardDrive,
  Loader2,
  RotateCcw,
  Save,
  ShieldCheck,
  AlertTriangle,
} from 'lucide-react';
import {appConfirm} from '@/components/ui/AppDialogProvider';
import {openFolderInExplorer} from '@/lib/open-folder-client';

interface BackupFile {
  name: string;
  bytes: number;
  modifiedAt: string;
}

interface BackupPayload {
  config: {
    targetFolder: string;
    autoDaily: boolean;
    keepCount: number;
    lastBackupAt?: string;
    lastBackupFile?: string;
    lastBackupBytes?: number;
    lastError?: string;
  };
  liveDbPath: string;
  folderReachable: boolean;
  backups: BackupFile[];
  backedUpToday: boolean;
  message?: string;
  error?: string;
}

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatThaiTimestamp(iso?: string): string {
  if (!iso) return '-';
  try {
    return new Intl.DateTimeFormat('th-TH-u-nu-latn', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Asia/Bangkok',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function SqliteBackupCard() {
  const [data, setData] = useState<BackupPayload | null>(null);
  const [targetFolder, setTargetFolder] = useState('');
  const [autoDaily, setAutoDaily] = useState(true);
  const [keepCount, setKeepCount] = useState(14);
  const [busy, setBusy] = useState<'save' | 'backup' | 'restore' | null>(null);
  const [restoringFile, setRestoringFile] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/settings/sqlite-backup', {cache: 'no-store'})
      .then(r => r.json())
      .then((d: BackupPayload) => {
        if (!active || !d.config) return;
        setData(d);
        setTargetFolder(d.config.targetFolder || '');
        setAutoDaily(Boolean(d.config.autoDaily));
        setKeepCount(d.config.keepCount || 14);
      })
      .catch(() => {
        // non-fatal
      });
    return () => {
      active = false;
    };
  }, []);

  async function callApi(action: 'saveConfig' | 'backupNow') {
    setBusy(action === 'saveConfig' ? 'save' : 'backup');
    setNotice('');
    setError('');
    try {
      const res = await fetch('/api/settings/sqlite-backup', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({action, targetFolder, autoDaily, keepCount}),
      });
      const json = (await res.json()) as BackupPayload;
      if (!res.ok) throw new Error(json.error || 'ดำเนินการไม่สำเร็จ');
      setData(json);
      setNotice(json.message || 'เรียบร้อยแล้ว');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'ดำเนินการไม่สำเร็จ');
    } finally {
      setBusy(null);
    }
  }

  async function handleRestore(fileName: string) {
    const confirmed = await appConfirm({
      title: 'ยืนยันการกู้คืนฐานข้อมูลจากไฟล์สำรอง',
      itemName: fileName,
      description: 'ระบบจะนำฐานข้อมูลจากไฟล์สำรองนี้กลับมาใช้งานแทนข้อมูลปัจจุบัน และโหลดหน้าจอใหม่โดยอัตโนมัติ',
      warnings: [
        'ระบบจะสำรองฐานข้อมูลปัจจุบันเก็บไว้เป็นไฟล์ sarabun-pre-restore-...sqlite ให้อัตโนมัติก่อนทับเสมอ (ย้อนกลับได้)',
        'ข้อมูลที่เพิ่งแก้ไขหลังจากเวลาของไฟล์สำรองนี้จะถูกแทนที่',
      ],
      variant: 'warning',
      confirmLabel: 'ยืนยันกู้คืนฐานข้อมูล',
      cancelLabel: 'ยกเลิก',
    });
    if (!confirmed) return;

    setBusy('restore');
    setRestoringFile(fileName);
    setNotice('');
    setError('');
    try {
      const res = await fetch('/api/settings/sqlite-backup', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({action: 'restoreBackup', fileName}),
      });
      const json = (await res.json()) as BackupPayload;
      if (!res.ok) throw new Error(json.error || 'กู้คืนฐานข้อมูลไม่สำเร็จ');
      setData(json);
      setNotice(json.message || 'กู้คืนฐานข้อมูลเรียบร้อยแล้ว กำลังรีโหลดหน้าจอ…');
      setTimeout(() => {
        window.location.reload();
      }, 1200);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'กู้คืนฐานข้อมูลไม่สำเร็จ');
    } finally {
      setBusy(null);
      setRestoringFile('');
    }
  }

  async function handleOpenFolder() {
    setError('');
    const res = await openFolderInExplorer(targetFolder);
    if (!res.ok) setError(res.error || 'เปิดโฟลเดอร์ไม่สำเร็จ');
  }

  return (
    <section
      aria-label="สำรองฐานข้อมูลอย่างปลอดภัยลง Google Drive PC"
      style={{
        marginTop: 18,
        marginBottom: 18,
        padding: 16,
        borderRadius: 12,
        background: '#F2F4F7',
        border: '1px solid #CBD5E1',
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
      }}
    >
      <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap'}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 8}}>
          <DatabaseBackup size={18} strokeWidth={1.75} color="#05386B" />
          <h3 style={{margin: 0, fontSize: '0.96rem', fontWeight: 700, color: '#0F172A'}}>
            1. ฐานข้อมูลหลัก (เก็บในเครื่อง) + สำรองลง Google Drive PC
          </h3>
        </div>
        {data && (
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '3px 9px',
              borderRadius: 999,
              fontSize: '0.75rem',
              fontWeight: 600,
              background: data.folderReachable ? '#DCFCE7' : '#FEF3C7',
              color: data.folderReachable ? '#166534' : '#92400E',
              border: `1px solid ${data.folderReachable ? '#86EFAC' : '#FCD34D'}`,
            }}
          >
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: data.folderReachable ? '#16A34A' : '#D97706',
              }}
            />
            {data.folderReachable ? 'เชื่อมต่อโฟลเดอร์ปลายทางได้' : 'ยังไม่ได้ตั้งค่าหรือหาไดรฟ์ไม่พบ'}
          </span>
        )}
      </div>

      {/* Live DB vs Snapshot Architecture Info */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '8px 10px',
          borderRadius: 8,
          background: '#FFFFFF',
          border: '1px solid #D5DCE4',
          fontSize: '0.8rem',
          color: '#334155',
          flexWrap: 'wrap',
        }}
      >
        <HardDrive size={14} strokeWidth={1.75} color="#05386B" />
        <span>ฐานข้อมูลหลัก (ห้ามวางบน Google Drive):</span>
        <code style={{fontSize: '0.78rem', color: '#05386B'}}>{data?.liveDbPath || '...'}</code>
        {data?.liveDbPath && /^(g:\\|.*my drive)/i.test(data.liveDbPath) ? (
          <span style={{marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 4, color: '#B45309', fontWeight: 600}}>
            <AlertTriangle size={13} strokeWidth={1.75} />
            ควรย้ายฐานข้อมูลหลักไปไว้ไดรฟ์ในเครื่อง (เช่น F:)
          </span>
        ) : (
          <span style={{marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 4, color: '#15803D', fontWeight: 600}}>
            <ShieldCheck size={13} strokeWidth={1.75} />
            อยู่บนเครื่อง (ปลอดภัย ไม่ติดล็อก)
          </span>
        )}
      </div>

      {notice && (
        <div
          role="status"
          style={{
            padding: '8px 10px',
            borderRadius: 8,
            background: '#ECFDF5',
            border: '1px solid #A7F3D0',
            color: '#065F46',
            fontSize: '0.82rem',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <CheckCircle2 size={14} strokeWidth={1.75} />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          style={{
            padding: '8px 10px',
            borderRadius: 8,
            background: '#FEF2F2',
            border: '1px solid #FECACA',
            color: '#991B1B',
            fontSize: '0.82rem',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <AlertTriangle size={14} strokeWidth={1.75} />
          <span>{error}</span>
        </div>
      )}

      {/* Config Form */}
      <div style={{display: 'grid', gridTemplateColumns: '1fr auto', gap: 10, alignItems: 'end'}}>
        <label style={{display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem', fontWeight: 600, color: '#334155', margin: 0}}>
          <span>โฟลเดอร์สำรองบน Google Drive PC</span>
          <input
            type="text"
            value={targetFolder}
            onChange={e => setTargetFolder(e.target.value)}
            placeholder="เช่น G:\My Drive\เทศบาลตำบลฉลอง\สำรองฐานข้อมูลสารบรรณ"
            disabled={busy !== null}
            style={{
              padding: '7px 10px',
              borderRadius: 7,
              border: '1px solid #CBD5E1',
              background: '#FFFFFF',
              fontSize: '0.84rem',
            }}
          />
        </label>

        <label style={{display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem', fontWeight: 600, color: '#334155', margin: 0}}>
          <span>เก็บย้อนหลัง (ชุด)</span>
          <select
            value={keepCount}
            onChange={e => setKeepCount(Number(e.target.value))}
            disabled={busy !== null}
            style={{
              padding: '7px 10px',
              borderRadius: 7,
              border: '1px solid #CBD5E1',
              background: '#FFFFFF',
              fontSize: '0.84rem',
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            <option value={7}>7 ไฟล์ล่าสุด</option>
            <option value={14}>14 ไฟล์ล่าสุด</option>
            <option value={30}>30 ไฟล์ล่าสุด</option>
          </select>
        </label>
      </div>

      <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap'}}>
        <label style={{display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: '0.82rem', color: '#1E293B', margin: 0, cursor: 'pointer'}}>
          <input
            type="checkbox"
            checked={autoDaily}
            disabled={busy !== null}
            onChange={e => setAutoDaily(e.target.checked)}
            style={{width: 16, height: 16, margin: 0, flexShrink: 0}}
          />
          <span>สำรองอัตโนมัติวันละ 1 ครั้งเมื่อเปิดโปรแกรม</span>
        </label>

        <div style={{display: 'flex', gap: 8, flexWrap: 'wrap'}}>
          <button
            type="button"
            disabled={busy !== null || !targetFolder.trim()}
            onClick={() => void handleOpenFolder()}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '7px 12px',
              borderRadius: 8,
              border: '1px solid #CBD5E1',
              background: '#FFFFFF',
              color: '#334155',
              fontSize: '0.82rem',
              fontWeight: 600,
              cursor: busy !== null || !targetFolder.trim() ? 'not-allowed' : 'pointer',
            }}
          >
            <FolderOpen size={14} strokeWidth={1.75} />
            เปิดโฟลเดอร์
          </button>

          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void callApi('saveConfig')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '7px 12px',
              borderRadius: 8,
              border: '1px solid #CBD5E1',
              background: '#FFFFFF',
              color: '#334155',
              fontSize: '0.82rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {busy === 'save' ? <Loader2 size={14} className="spin" /> : <Save size={14} strokeWidth={1.75} />}
            บันทึกการตั้งค่า
          </button>

          <button
            type="button"
            disabled={busy !== null || !targetFolder.trim()}
            onClick={() => void callApi('backupNow')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '7px 14px',
              borderRadius: 8,
              border: '1px solid #05386B',
              background: '#05386B',
              color: '#FFFFFF',
              fontSize: '0.82rem',
              fontWeight: 600,
              cursor: busy !== null || !targetFolder.trim() ? 'not-allowed' : 'pointer',
            }}
          >
            {busy === 'backup' ? <Loader2 size={14} className="spin" /> : <FolderCheck size={14} strokeWidth={1.75} />}
            {busy === 'backup' ? 'กำลังสร้างไฟล์สำรอง…' : 'สำรองฐานข้อมูลตอนนี้'}
          </button>
        </div>
      </div>

      {/* Recent Snapshots List */}
      {data && data.backups.length > 0 && (
        <div
          style={{
            background: '#FFFFFF',
            border: '1px solid #D5DCE4',
            borderRadius: 9,
            padding: '10px 12px',
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
          }}
        >
          <div style={{fontSize: '0.78rem', fontWeight: 700, color: '#475569'}}>
            ไฟล์สำรองล่าสุดใน Google Drive PC ({data.backups.length} ไฟล์)
          </div>
          <div style={{display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 160, overflowY: 'auto'}}>
            {data.backups.map(b => (
              <div
                key={b.name}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  fontSize: '0.78rem',
                  padding: '4px 6px',
                  borderRadius: 6,
                  background: '#F8FAFC',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                <span style={{fontWeight: 600, color: '#0F172A', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'}}>{b.name}</span>
                <div style={{display: 'inline-flex', alignItems: 'center', gap: 8, flexShrink: 0}}>
                  <span style={{color: '#64748B'}}>
                    {formatMb(b.bytes)} · {formatThaiTimestamp(b.modifiedAt)}
                  </span>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void handleRestore(b.name)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      padding: '3px 9px',
                      borderRadius: 6,
                      border: '1px solid #CBD5E1',
                      background: '#FFFFFF',
                      color: '#0F172A',
                      fontSize: '0.74rem',
                      fontWeight: 600,
                      cursor: busy !== null ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {busy === 'restore' && restoringFile === b.name ? (
                      <Loader2 size={12} className="spin" />
                    ) : (
                      <RotateCcw size={12} strokeWidth={1.75} />
                    )}
                    กู้คืน
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
