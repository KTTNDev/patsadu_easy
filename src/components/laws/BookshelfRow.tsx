'use client';
import {useRef} from 'react';
import {ChevronLeft, ChevronRight} from 'lucide-react';
import type {LegalRecord} from '@/lib/legal';
import {LawBookCoverCard} from './LawBookCoverCard';
import s from '../law-library.module.css';

interface Props {
  category: string;
  records: LegalRecord[];
  childCountMap: Map<string, number>;
  selectedId: string | null;
  highlightQuery?: string;
  onSelect: (record: LegalRecord) => void;
}

export function BookshelfRow({
  category,
  records,
  childCountMap,
  selectedId,
  highlightQuery,
  onSelect,
}: Props) {
  const trackRef = useRef<HTMLDivElement>(null);

  function scrollShelf(direction: 'left' | 'right') {
    const el = trackRef.current;
    if (!el) return;
    const step = Math.max(320, Math.round(el.clientWidth * 0.72));
    el.scrollBy({
      left: direction === 'left' ? -step : step,
      behavior: 'smooth',
    });
  }

  return (
    <section className={s.shelfSection} data-testid="law-bookshelf-row" aria-label={`ชั้นวาง ${category}`}>
      <div className={s.shelfHeader}>
        <div className={s.shelfTitleGroup}>
          <h2 className={s.shelfTitle}>{category}</h2>
          <span className={s.shelfCount}>{records.length} เล่ม</span>
        </div>
        <div className={s.shelfNav}>
          <button
            type="button"
            className={s.shelfScrollBtn}
            aria-label={`เลื่อนชั้น ${category} ไปทางซ้าย`}
            onClick={() => scrollShelf('left')}
          >
            <ChevronLeft size={15} strokeWidth={1.75} />
          </button>
          <button
            type="button"
            className={s.shelfScrollBtn}
            aria-label={`เลื่อนชั้น ${category} ไปทางขวา`}
            onClick={() => scrollShelf('right')}
          >
            <ChevronRight size={15} strokeWidth={1.75} />
          </button>
        </div>
      </div>

      <div ref={trackRef} className={s.shelfTrack}>
        {records.map(record => (
          <LawBookCoverCard
            key={record.id}
            record={record}
            childCount={childCountMap.get(record.id) ?? 0}
            selected={selectedId === record.id}
            highlightQuery={highlightQuery}
            onSelect={onSelect}
          />
        ))}
      </div>
      <div className={s.shelfLedge} aria-hidden="true" />
    </section>
  );
}
