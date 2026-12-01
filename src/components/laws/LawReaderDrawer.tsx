'use client';
import {useEffect, useState} from 'react';
import {createPortal} from 'react-dom';
import {
  Check,
  Copy,
  ExternalLink,
  FilePlus2,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import type {LegalRecord} from '@/lib/legal';
import {formatLawCitation, toArabicDigits} from './law-cover-theme';
import s from '../law-library.module.css';

interface Props {
  record: LegalRecord | null;
  allItems: LegalRecord[];
  connected: boolean;
  pending: boolean;
  highlightQuery?: string;
  onClose: () => void;
  onSelectRecord: (record: LegalRecord) => void;
  onEdit: (record: LegalRecord) => void;
  onAddChild: (parent: LegalRecord) => void;
  onUploadDrive: (id: string) => void;
  onRequestDelete: (record: LegalRecord) => void;
  onInsertCitation?: (citation: string, record: LegalRecord) => void;
}

function renderHighlighted(text: string, query?: string) {
  const q = query?.trim();
  if (!q) return text;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
  return parts.map((part, i) =>
    part.toLowerCase() === q.toLowerCase() ? (
      <mark key={i} className={s.searchHit}>
        {part}
      </mark>
    ) : (
      <span key={i}>{part}</span>
    ),
  );
}

export function LawReaderDrawer({
  record,
  allItems,
  pending,
  highlightQuery,
  onClose,
  onSelectRecord,
  onEdit,
  onRequestDelete,
  onInsertCitation,
}: Props) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setCopied(false);
  }, [record?.id]);

  useEffect(() => {
    if (!record) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [record, onClose]);

  if (!record || typeof document === 'undefined') return null;

  const children = allItems.filter(x => x.parentId === record.id);
  const pdfUrl = record.fileName
    ? `/api/legal/${record.id}?inline=1#page=${record.page}`
    : '';
  const sourceUrl = pdfUrl || record.url;
  const citation = formatLawCitation(record);

  async function handleCopyCitation() {
    try {
      await navigator.clipboard.writeText(citation);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors in restricted environments
    }
  }

  return createPortal(
    <div
      className={s.drawerBackdrop}
      role="dialog"
      aria-modal="true"
      aria-label={`อ่านกฎหมาย: ${record.title}`}
      data-testid="law-reader-drawer"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className={s.readerModal}>
        {/* Single Minimal Reading Top Bar */}
        <header className={s.readerTopBar}>
          <div className={s.readerTitleWrap}>
            <h2 className={s.readerTitle} title={record.title}>
              {renderHighlighted(record.title, highlightQuery)}
            </h2>
            {record.year && (
              <span className={s.readerYear}>พ.ศ. {toArabicDigits(record.year)}</span>
            )}
          </div>

          <div className={s.readerControls}>
            <button
              type="button"
              className={s.readerBtn}
              onClick={() => void handleCopyCitation()}
            >
              {copied ? <Check size={14} strokeWidth={2} /> : <Copy size={14} strokeWidth={1.75} />}
              <span>{copied ? 'คัดลอกแล้ว' : 'คัดลอกคำอ้างอิง'}</span>
            </button>

            {onInsertCitation && (
              <button
                type="button"
                className={s.readerBtn}
                onClick={() => onInsertCitation(citation, record)}
              >
                <FilePlus2 size={14} strokeWidth={1.75} />
                <span>แทรกเข้าเอกสารร่าง</span>
              </button>
            )}

            {sourceUrl && (
              <a
                href={sourceUrl}
                target="_blank"
                rel="noreferrer"
                className={s.readerIconBtn}
                title="เปิดในแท็บใหม่"
                aria-label="เปิดในแท็บใหม่"
              >
                <ExternalLink size={15} strokeWidth={1.75} />
              </a>
            )}

            <button
              type="button"
              className={s.readerIconBtn}
              disabled={pending}
              title="แก้ไข"
              aria-label="แก้ไข"
              onClick={() => onEdit(record)}
            >
              <Pencil size={15} strokeWidth={1.75} />
            </button>

            <button
              type="button"
              className={`${s.readerIconBtn} ${s.readerIconDanger}`}
              disabled={pending}
              title="ลบ"
              aria-label="ลบ"
              onClick={() => onRequestDelete(record)}
            >
              <Trash2 size={15} strokeWidth={1.75} />
            </button>

            <button
              type="button"
              className={s.readerCloseBtn}
              aria-label="ปิดหน้าต่างอ่านกฎหมาย"
              onClick={onClose}
            >
              <X size={18} strokeWidth={1.75} />
            </button>
          </div>
        </header>

        {/* Distraction-Free Reading Surface */}
        <div className={s.readerCanvas}>
          {pdfUrl ? (
            <iframe
              className={s.readerPdfFull}
              title={`อ่าน PDF: ${record.title}`}
              src={pdfUrl}
            />
          ) : (
            <article className={s.readerPaper}>
              <h1 className={s.readerPaperTitle}>
                {renderHighlighted(record.title, highlightQuery)}
              </h1>
              {record.section && (
                <p className={s.readerPaperSection}>
                  {renderHighlighted(record.section, highlightQuery)}
                </p>
              )}

              {record.highlight && (
                <blockquote className={s.readerPaperHighlight}>
                  {renderHighlighted(record.highlight, highlightQuery)}
                </blockquote>
              )}

              {record.notes ? (
                <div className={s.readerPaperBody}>
                  {renderHighlighted(record.notes, highlightQuery)}
                </div>
              ) : (
                !record.highlight && (
                  <p className={s.readerPaperEmpty}>ยังไม่มีเนื้อหาหรือไฟล์ PDF แนบในรายการนี้</p>
                )
              )}

              {record.url && (
                <div className={s.readerPaperLinkRow}>
                  <a
                    href={record.url}
                    target="_blank"
                    rel="noreferrer"
                    className={s.readerExternalBtn}
                  >
                    <ExternalLink size={15} strokeWidth={1.75} />
                    <span>เปิดอ่านต้นฉบับ</span>
                  </a>
                </div>
              )}

              {children.length > 0 && (
                <div className={s.readerRelated}>
                  <h3>ฉบับต่อเนื่อง ({children.length})</h3>
                  <div className={s.readerRelatedList}>
                    {children.map(child => (
                      <button
                        key={child.id}
                        type="button"
                        onClick={() => onSelectRecord(child)}
                      >
                        {child.title}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </article>
          )}
        </div>
      </aside>
    </div>,
    document.body,
  );
}
