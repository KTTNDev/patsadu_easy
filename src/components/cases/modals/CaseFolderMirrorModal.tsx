'use client';

import {useEffect, useState} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FolderInput,
  FolderOpen,
  FolderSync,
  HardDrive,
  Loader2,
  X,
} from 'lucide-react';
import {openFolderInExplorer} from '@/lib/open-folder-client';

interface MirrorStatusPayload {
  config: {
    targetFolder: string;
    includeWord: boolean;
    includePdf: boolean;
    includeExternal: boolean;
    lastSyncedAt?: string;
    lastSummary?: string;
  };
  localDefault: string;
  gdrivePreset: string;
  folderCount: number;
  subFolderCount: number;
  result?: {
    baseDir: string;
    foldersProcessed: number;
    filesWritten: number;
    filesSkipped: number;
    errors: Array<{folder: string; item: string; message: string}>;
    durationMs: number;
  };
  message?: string;
  error?: string;
}

export function CaseFolderMirrorModal({onClose}: {onClose: () => void}) {
  const [data, setData] = useState<MirrorStatusPayload | null>(null);
  const [targetFolder, setTargetFolder] = useState('');
  const [includeWord, setIncludeWord] = useState(true);
  const [includePdf, setIncludePdf] = useState(true);
  const [includeExternal, setIncludeExternal] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/cases/mirror-backup', {cache: 'no-store'})
      .then(r => r.json())
      .then((d: MirrorStatusPayload) => {
        if (!active || !d.config) return;
        setData(d);
        setTargetFolder(d.config.targetFolder || d.gdrivePreset || d.localDefault);
        setIncludeWord(d.config.includeWord);
        setIncludePdf(d.config.includePdf);
        setIncludeExternal(d.config.includeExternal);
      })
      .catch(() => {
        if (active) setError('โหลดตั้งค่าสำรองโฟลเดอร์ไม่สำเร็จ');
      });
    return () => {
      active = false;
    };
  }, []);

  async function runSync() {
    setBusy(true);
    setNotice('');
    setError('');
    try {
      const res = await fetch('/api/cases/mirror-backup', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          action: 'syncNow',
          targetFolder,
          includeWord,
          includePdf,
          includeExternal,
        }),
      });
      const json = (await res.json()) as MirrorStatusPayload;
      if (!res.ok) throw new Error(json.error || 'สำรองโฟลเดอร์แฟ้มงานไม่สำเร็จ');
      setData(json);
      setNotice(json.message || 'ซิงก์โครงสร้างโฟลเดอร์แฟ้มงานเรียบร้อยแล้ว');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'สำรองโฟลเดอร์แฟ้มงานไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  }

  async function handleOpenExplorer() {
    const dir = data?.result?.baseDir || (targetFolder ? `${targetFolder.replace(/[\\/]$/, '')}\\แฟ้มงานสารบรรณ` : '');
    if (!dir) return;
    const res = await openFolderInExplorer(dir);
    if (!res.ok) setError(res.error || 'เปิดโฟลเดอร์ไม่สำเร็จ');
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="สำรองแฟ้มงานเป็นโฟลเดอร์ซ้อนชั้น"
      onMouseDown={e => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1100,
        background: 'rgba(15, 23, 42, 0.5)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 580,
          borderRadius: 14,
          background: '#F2F4F7',
          border: '1px solid #CBD5E1',
          boxShadow: '0 22px 44px rgba(15, 23, 42, 0.22)',
          overflow: 'hidden',
          color: '#0F172A',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '14px 18px',
            borderBottom: '1px solid #E2E8F0',
            background: '#FFFFFF',
          }}
        >
          <div style={{display: 'flex', alignItems: 'center', gap: 8}}>
            <FolderSync size={18} strokeWidth={1.75} style={{color: '#1D4ED8'}} />
            <h3 style={{margin: 0, fontSize: 15.5, fontWeight: 700}}>
              สำรองแฟ้มงานสารบรรณเป็นโฟลเดอร์ (Word / PDF / แนบ)
            </h3>
          </div>
          <button
            type="button"
            disabled={busy}
            aria-label="ปิดหน้าต่าง"
            onClick={onClose}
            style={{background: 'transparent', border: 'none', cursor: 'pointer', color: '#64748B', padding: 4}}
          >
            <X size={16} strokeWidth={1.75} />
          </button>
        </div>

        <div style={{padding: 18, display: 'flex', flexDirection: 'column', gap: 14}}>
          {data && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                background: '#FFFFFF',
                border: '1px solid #E2E8F0',
                fontSize: 12.5,
                color: '#334155',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <div>
                พร้อมซิงก์ทั้งหมด <strong>{data.folderCount} แฟ้ม</strong> (รวมแฟ้มย่อย{' '}
                <strong>{data.subFolderCount} แฟ้ม</strong>)
              </div>
              <div style={{marginTop: 4, fontSize: 12, color: '#64748B'}}>
                โครงสร้าง: <code>แฟ้มงานสารบรรณ / ปีงบประมาณ / แฟ้มหลัก / แฟ้มย่อย / 01_ชื่อเอกสาร.docx</code>
              </div>
            </div>
          )}

          <div style={{display: 'flex', flexDirection: 'column', gap: 6}}>
            <label htmlFor="case-mirror-target" style={{fontSize: 13, fontWeight: 600, color: '#334155'}}>
              โฟลเดอร์ปลายทางภายนอก (เลือก Google Drive PC หรือไดรฟ์ในเครื่องได้)
            </label>
            <input
              id="case-mirror-target"
              type="text"
              value={targetFolder}
              disabled={busy}
              onChange={e => setTargetFolder(e.target.value)}
              placeholder="G:\My Drive\เทศบาลตำบลฉลอง\เอกสารสารบรรณ"
              style={{
                padding: '8px 11px',
                borderRadius: 8,
                border: '1px solid #CBD5E1',
                background: '#FFFFFF',
                fontSize: 13,
                color: '#0F172A',
              }}
            />
            <div style={{display: 'flex', gap: 8, flexWrap: 'wrap'}}>
              <button
                type="button"
                disabled={busy}
                onClick={() => setTargetFolder(data?.gdrivePreset || 'G:\\My Drive\\เทศบาลตำบลฉลอง\\เอกสารสารบรรณ')}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '5px 10px',
                  borderRadius: 7,
                  border: '1px solid #CBD5E1',
                  background: '#FFFFFF',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <FolderInput size={13} strokeWidth={1.75} />
                ใช้ Google Drive PC (G:)
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setTargetFolder(data?.localDefault || 'F:\\ข้อมูลสารบรรณ')}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  padding: '5px 10px',
                  borderRadius: 7,
                  border: '1px solid #CBD5E1',
                  background: '#FFFFFF',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <HardDrive size={13} strokeWidth={1.75} />
                ใช้โฟลเดอร์ในเครื่อง
              </button>
            </div>
          </div>

          <div style={{display: 'flex', flexDirection: 'column', gap: 7, fontSize: 13, color: '#334155'}}>
            <label style={{display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer'}}>
              <input
                type="checkbox"
                checked={includeWord}
                disabled={busy}
                onChange={e => setIncludeWord(e.target.checked)}
                style={{width: 16, height: 16, margin: 0, flexShrink: 0}}
              />
              สร้างไฟล์ Word (.docx) สำหรับเอกสารทุกฉบับในแฟ้ม
            </label>
            <label style={{display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer'}}>
              <input
                type="checkbox"
                checked={includePdf}
                disabled={busy}
                onChange={e => setIncludePdf(e.target.checked)}
                style={{width: 16, height: 16, margin: 0, flexShrink: 0}}
              />
              สร้างไฟล์ PDF (.pdf) คู่กันทุกฉบับ
            </label>
            <label style={{display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer'}}>
              <input
                type="checkbox"
                checked={includeExternal}
                disabled={busy}
                onChange={e => setIncludeExternal(e.target.checked)}
                style={{width: 16, height: 16, margin: 0, flexShrink: 0}}
              />
              คัดลอกไฟล์แนบสแกนและระเบียบจากคลังกฎหมายลงในแฟ้มด้วย
            </label>
          </div>

          {notice && (
            <div
              role="status"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '9px 12px',
                borderRadius: 8,
                background: '#DCFCE7',
                color: '#166534',
                fontSize: 13,
              }}
            >
              <CheckCircle2 size={15} strokeWidth={1.75} style={{flexShrink: 0}} />
              <span>{notice}</span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '9px 12px',
                borderRadius: 8,
                background: '#FEE2E2',
                color: '#991B1B',
                fontSize: 13,
              }}
            >
              <AlertTriangle size={15} strokeWidth={1.75} style={{flexShrink: 0}} />
              <span>{error}</span>
            </div>
          )}

          {data?.config.lastSummary && !notice && (
            <div style={{fontSize: 12, color: '#64748B'}}>
              ซิงก์ล่าสุด: {data.config.lastSummary}
            </div>
          )}
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            flexWrap: 'wrap',
            padding: '12px 18px',
            borderTop: '1px solid #E2E8F0',
            background: '#E6EBF0',
          }}
        >
          <button
            type="button"
            disabled={busy || !targetFolder.trim()}
            onClick={() => void handleOpenExplorer()}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '7px 12px',
              borderRadius: 8,
              border: '1px solid #CBD5E1',
              background: '#FFFFFF',
              color: '#1E293B',
              fontSize: 13,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <FolderOpen size={14} strokeWidth={1.75} />
            เปิดโฟลเดอร์ใน Explorer
          </button>

          <div style={{display: 'flex', gap: 8}}>
            <button type="button" disabled={busy} onClick={onClose} className="cf-btn">
              ปิด
            </button>
            <button
              type="button"
              disabled={busy || !targetFolder.trim() || (!includeWord && !includePdf && !includeExternal)}
              onClick={() => void runSync()}
              className="cf-btn cf-btn-primary"
              style={{display: 'inline-flex', alignItems: 'center', gap: 6}}
            >
              {busy ? <Loader2 size={14} className="spin" /> : <FolderSync size={14} strokeWidth={1.75} />}
              {busy ? 'กำลังสร้างโฟลเดอร์และไฟล์…' : 'ซิงก์แฟ้มงานเป็นโฟลเดอร์ตอนนี้'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
