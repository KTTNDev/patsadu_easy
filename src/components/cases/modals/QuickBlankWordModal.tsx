'use client';
import {useState} from 'react';
import {Download, FileText, X} from 'lucide-react';
import {template, templates, type DocumentType} from '@/lib/templates';
import {downloadCaseExport} from '../client-api';

interface Props {
  onClose: () => void;
  onSuccess?: (message: string) => void;
}

export function QuickBlankWordModal({onClose, onSuccess}: Props) {
  const [templateId, setTemplateId] = useState<DocumentType>('external');
  const [title, setTitle] = useState('');
  const [highlightBlanks, setHighlightBlanks] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleDownload() {
    setBusy(true);
    setError('');
    try {
      const tpl = template(templateId);
      const res = await downloadCaseExport(
        '/api/cases/export/blank-word',
        {
          mode: 'blank',
          templateId,
          title: title.trim() || undefined,
          highlightBlanks,
        },
        `ฟอร์มเปล่า_${tpl.name}.docx`,
      );
      onSuccess?.(`ดาวน์โหลด ${res.fileName} เรียบร้อยแล้ว`);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'สร้างไฟล์ Word ไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="cf-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="สร้างฟอร์ม Word เปล่าสำหรับคนนอกระบบ"
    >
      <div className="cf-modal">
        <div className="cf-modal-head">
          <h2>
            <FileText size={18} style={{display: 'inline', marginRight: 6}} />
            สร้างฟอร์ม Word เปล่า (13 แบบฟอร์ม Core)
          </h2>
          <button type="button" className="cf-btn cf-btn-sm" onClick={onClose} aria-label="ปิดหน้าต่าง">
            <X size={16} />
          </button>
        </div>

        <div className="cf-modal-body">
          <p style={{margin: 0, fontSize: '0.86rem', color: '#475569'}}>
            สร้างไฟล์ <code>.docx</code> จากเครื่องยนต์เอกสารหลัก (Core) มาตรฐานงานสารบรรณ (TH Sarabun IT๙, ครุฑ, ขอบกระดาษ และข้อมูลหน่วยงานล่าสุด) พร้อมส่งต่อทาง LINE / อีเมลได้ทันที
          </p>

          {error && <div className="cf-error">{error}</div>}

          <div className="cf-field">
            <label htmlFor="cf-quick-doctype">เลือกประเภทหนังสือราชการ (ครบทั้ง 13 แบบฟอร์ม)</label>
            <select
              id="cf-quick-doctype"
              value={templateId}
              onChange={e => setTemplateId(e.target.value as DocumentType)}
            >
              {templates.map(tpl => (
                <option key={tpl.id} value={tpl.id}>
                  {tpl.name} ({tpl.group}) — {tpl.description}
                </option>
              ))}
            </select>
          </div>

          <div className="cf-field">
            <label htmlFor="cf-quick-title">ชื่อเรื่องเบื้องต้น (ไม่บังคับ)</label>
            <input
              id="cf-quick-title"
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="เว้นว่างไว้เพื่อใส่ช่องไฮไลต์ให้เพื่อนพิมพ์เอง"
            />
          </div>

          <label className="cf-check-row">
            <input
              type="checkbox"
              checked={highlightBlanks}
              onChange={e => setHighlightBlanks(e.target.checked)}
            />
            <span>ไฮไลต์สีเหลืองตรงจุดที่ต้องกรอกเพิ่ม (ช่วยให้เพื่อนเห็นช่องที่ต้องเติมชัดเจน)</span>
          </label>
        </div>

        <div className="cf-modal-foot">
          <button type="button" className="cf-btn" onClick={onClose}>
            ยกเลิก
          </button>
          <button
            type="button"
            className="cf-btn cf-btn-primary"
            disabled={busy}
            onClick={handleDownload}
          >
            <Download size={15} />
            {busy ? 'กำลังสร้าง .docx…' : 'ดาวน์โหลด .docx ทันที'}
          </button>
        </div>
      </div>
    </div>
  );
}
