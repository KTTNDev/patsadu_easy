'use client';
import {FileText, GitBranch} from 'lucide-react';
import type {LegalRecord} from '@/lib/legal';
import {classifyLegalHierarchy, toArabicDigits} from './law-cover-theme';
import s from '../law-library.module.css';

interface Props {
  record: LegalRecord;
  childCount?: number;
  selected?: boolean;
  highlightQuery?: string;
  onSelect: (record: LegalRecord) => void;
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

export function LawBookCoverCard({
  record,
  childCount = 0,
  selected = false,
  highlightQuery,
  onSelect,
}: Props) {
  const theme = classifyLegalHierarchy(record);
  const yearArabic = record.year ? toArabicDigits(record.year) : '';
  const pillText = yearArabic ? `${theme.badgeLabel} · ${yearArabic}` : theme.badgeLabel;
  const hasAttachment = Boolean(record.fileName || record.url);

  return (
    <button
      type="button"
      className={`${s.bookCard} ${selected ? s.bookCardSelected : ''}`}
      data-testid="law-book-cover"
      data-law-id={record.id}
      data-law-kind={theme.kind}
      aria-pressed={selected}
      title={record.title}
      onClick={() => onSelect(record)}
      style={{
        background: theme.bg,
        color: theme.text,
        borderColor: theme.border,
      }}
    >
      {theme.topAccent && (
        <span
          className={s.bookTopAccent}
          style={{background: theme.topAccent}}
          aria-hidden="true"
        />
      )}
      <span className={s.bookSpine} aria-hidden="true" />

      <div className={s.bookTopRow}>
        <span
          className={s.bookTypePill}
          style={{background: theme.pillBg, color: theme.pillText}}
        >
          {pillText}
        </span>
        {hasAttachment && (
          <span
            className={s.bookAttachIcon}
            title={record.fileName ? `แนบ PDF: ${record.fileName}` : 'มีลิงก์ต้นฉบับ'}
            style={{color: theme.footerText}}
          >
            <FileText size={13} strokeWidth={1.75} />
          </span>
        )}
      </div>

      <div className={s.bookTitleArea}>
        <span className={s.bookTitle}>{renderHighlighted(record.title, highlightQuery)}</span>
        {record.section && (
          <span className={s.bookSection} style={{color: theme.footerText}}>
            {renderHighlighted(record.section, highlightQuery)}
          </span>
        )}
      </div>

      <div className={s.bookFooterRow} style={{color: theme.footerText}}>
        <span className={s.bookCategoryTag}>{record.category}</span>
        {childCount > 0 && (
          <span className={s.bookChildBadge} title={`มีฉบับต่อเนื่อง ${childCount} เล่ม`}>
            <GitBranch size={10} strokeWidth={2} />
            <span>{childCount}</span>
          </span>
        )}
      </div>
    </button>
  );
}
