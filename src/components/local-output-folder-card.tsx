'use client';

import {useEffect, useState, useTransition} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FolderInput,
  FolderOpen,
  FolderSync,
  Loader2,
  Save,
} from 'lucide-react';
import {setLocalOutputFolder} from '@/app/storage-actions';
import {openFolderInExplorer} from '@/lib/open-folder-client';

const GDRIVE_DOCS_PRESET = 'G:\\My Drive\\เทศบาลตำบลฉลอง\\เอกสารสารบรรณ';

export function LocalOutputFolderCard({
  currentFolder,
  onChanged,
}: {
  currentFolder: string;
  onChanged: () => Promise<void>;
}) {
  const [folder, setFolder] = useState(currentFolder);
  const [mirrorExisting, setMirrorExisting] = useState(true);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    setFolder(currentFolder);
  }, [currentFolder]);

  const isOnDrive = /^g:\\/i.test(currentFolder.trim());

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setNotice('');
    setError('');
    startTransition(async () => {
      try {
        const res = await setLocalOutputFolder(folder, mirrorExisting);
        await onChanged();
        const extra = mirrorExisting
          ? ` (จัดเรียงแฟ้มเดิม ${res.mirrored} รายการ${res.failed ? `, ไม่ครบ ${res.failed}` : ''})`
          : '';
        setNotice(`บันทึกโฟลเดอร์ไฟล์เอกสารแล้ว: ${res.localFolder}${extra}`);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'เปลี่ยนโฟลเดอร์ไม่สำเร็จ');
      }
    });
  }

  return (
    <section
      aria-label="โฟลเดอร์ไฟล์งาน Word / PDF แยกจากฐานข้อมูล"
      style={{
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
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          flexWrap: 'wrap',
        }}
      >
        <div style={{display: 'flex', alignItems: 'center', gap: 8}}>
          <FolderSync size={18} strokeWidth={1.75} style={{color: '#1D4ED8'}} />
          <h3 style={{margin: 0, fontSize: 15, fontWeight: 700, color: '#0F172A'}}>
            2. โฟลเดอร์เอกสารกลางทั้งระบบ (Word / PDF / แฟ้มงาน / จัดซื้อจัดจ้าง / กฎหมาย)
          </h3>
        </div>
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 12,
            fontWeight: 600,
            padding: '3px 10px',
            borderRadius: 999,
            background: isOnDrive ? '#DCFCE7' : '#E2E8F0',
            color: isOnDrive ? '#166534' : '#334155',
          }}
        >
          <span
            style={{
              width: 6,
              height: 6,
              borderRadius: '50%',
              background: isOnDrive ? '#16A34A' : '#64748B',
            }}
          />
          {isOnDrive ? 'ซิงก์บน Google Drive PC' : 'เก็บในเครื่องท้องถิ่น'}
        </span>
      </div>

      <form onSubmit={handleSave} style={{display: 'flex', flexDirection: 'column', gap: 10}}>
        <div style={{display: 'flex', flexDirection: 'column', gap: 6}}>
          <label
            htmlFor="local-output-folder-input"
            style={{fontSize: 13, fontWeight: 600, color: '#334155'}}
          >
            ตำแหน่งเก็บไฟล์ Word / PDF / แฟ้มงานที่แยกโฟลเดอร์
          </label>
          <div style={{display: 'flex', gap: 8, flexWrap: 'wrap'}}>
            <input
              id="local-output-folder-input"
              type="text"
              required
              value={folder}
              onChange={e => setFolder(e.target.value)}
              placeholder={GDRIVE_DOCS_PRESET}
              style={{
                flex: '1 1 320px',
                minWidth: 0,
                padding: '8px 11px',
                borderRadius: 8,
                border: '1px solid #CBD5E1',
                background: '#FFFFFF',
                fontSize: 13,
                color: '#0F172A',
              }}
            />
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                setFolder(GDRIVE_DOCS_PRESET);
                setNotice('');
                setError('');
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '8px 12px',
                borderRadius: 8,
                border: '1px solid #CBD5E1',
                background: '#FFFFFF',
                color: '#1E293B',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <FolderInput size={15} strokeWidth={1.75} />
              ใช้โฟลเดอร์ Google Drive PC
            </button>
          </div>
          <span style={{fontSize: 12, color: '#64748B'}}>
            ตั้งจุดเดียวควบคุมทั้งระบบ: หนังสือราชการ · แฟ้มงานสารบรรณ · จัดซื้อจัดจ้าง · คลังกฎหมาย (ฐานข้อมูลหลักยังคงอยู่แยกบนไดรฟ์ในเครื่อง)
          </span>
        </div>

        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 13,
            color: '#334155',
            cursor: 'pointer',
          }}
        >
          <input
            type="checkbox"
            checked={mirrorExisting}
            onChange={e => setMirrorExisting(e.target.checked)}
            style={{width: 16, height: 16, margin: 0, flexShrink: 0}}
          />
          คัดลอกและจัดเรียงแฟ้มเอกสารที่มีอยู่เดิมไปยังโฟลเดอร์นี้ทันที
        </label>

        <div style={{display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap'}}>
          <button
            type="submit"
            disabled={pending || !folder.trim()}
            className="primary"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            {pending ? (
              <Loader2 size={15} strokeWidth={1.75} className="spin" />
            ) : (
              <Save size={15} strokeWidth={1.75} />
            )}
            {pending ? 'กำลังบันทึกและจัดเรียงไฟล์...' : 'บันทึกโฟลเดอร์ไฟล์เอกสาร'}
          </button>

          <button
            type="button"
            disabled={pending || !folder.trim()}
            onClick={async () => {
              setError('');
              const res = await openFolderInExplorer(folder);
              if (!res.ok) setError(res.error || 'เปิดโฟลเดอร์ไม่สำเร็จ');
            }}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '8px 12px',
              borderRadius: 8,
              border: '1px solid #CBD5E1',
              background: '#FFFFFF',
              color: '#1E293B',
              fontSize: 13,
              fontWeight: 600,
              cursor: pending || !folder.trim() ? 'not-allowed' : 'pointer',
            }}
          >
            <FolderOpen size={15} strokeWidth={1.75} />
            เปิดโฟลเดอร์ใน Explorer
          </button>
        </div>
      </form>

      {notice && (
        <div
          role="status"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '8px 12px',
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
            padding: '8px 12px',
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
    </section>
  );
}
