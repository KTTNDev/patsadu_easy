'use client';

import {useEffect, useState} from 'react';
import {Quote, RefreshCw} from 'lucide-react';
import {EXIT_QUOTES, pickRandomExitQuote, type ExitQuote} from '@/lib/exit-quotes';

export function HomeHeroQuote() {
  const [quote, setQuote] = useState<ExitQuote | null>(null);

  useEffect(() => {
    setQuote(pickRandomExitQuote());
  }, []);

  if (!quote) {
    return (
      <div className="hch-quote-box" aria-hidden="true">
        <span className="hch-quote-text">“{EXIT_QUOTES[0].th}”</span>
      </div>
    );
  }

  return (
    <button
      type="button"
      className="hch-quote-box"
      onClick={() => setQuote(prev => pickRandomExitQuote(prev?.id))}
      title="คลิกเพื่อสุ่มคำคมใหม่"
      aria-label="คำคมประจำวัน — คลิกเพื่อสุ่มคำคมใหม่"
    >
      <span className="hch-quote-mark" aria-hidden="true">
        <Quote size={14} strokeWidth={1.75} />
      </span>
      <span className="hch-quote-body">
        {quote.en ? (
          <>
            <span className="hch-quote-text">“{quote.en}”</span>
            <span className="hch-quote-sub">{quote.th}</span>
          </>
        ) : (
          <span className="hch-quote-text">“{quote.th}”</span>
        )}
        {quote.author && <span className="hch-quote-author">— {quote.author}</span>}
      </span>
      <span className="hch-quote-refresh" aria-hidden="true">
        <RefreshCw size={12} strokeWidth={1.75} />
      </span>
    </button>
  );
}
