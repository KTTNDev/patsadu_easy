'use client';
import {useEffect, useRef, useState} from 'react';
import {FileDown, Printer, X, ZoomIn, ZoomOut} from 'lucide-react';
import {ChalongLoadingOverlay} from '../../ChalongLoadingOverlay';

interface Props {
  title: string;
  exportPayload: Record<string, unknown>;
  docxFilename?: string;
  onClose: () => void;
}

export function MobileA4PrintSheet({
  title,
  exportPayload,
  docxFilename,
  onClose,
}: Props) {
  const [html, setHtml] = useState<string>('');
  const [resolvedTitle, setResolvedTitle] = useState<string>(title);
  const [resolvedFilename, setResolvedFilename] = useState<string>(
    docxFilename || 'inventory-report.docx',
  );
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');
  const [zoomed, setZoomed] = useState(false);
  const [containerWidth, setContainerWidth] = useState(360);
  const [docHeightPx, setDocHeightPx] = useState<number>(1123);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const previewFrameRef = useRef<HTMLIFrameElement | null>(null);
  const printFrameRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      if (w > 0) setContainerWidth(w);
    };
    update();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    void (async () => {
      try {
        const res = await fetch('/api/inventory/export/html', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify(exportPayload),
        });
        const data = (await res.json().catch(() => ({}))) as {
          html?: string;
          title?: string;
          pageOrientation?: 'portrait' | 'landscape';
          filename?: string;
          error?: string;
        };
        if (!res.ok || !data.html) {
          throw new Error(data.error || 'สร้างตัวอย่างเอกสาร A4 ไม่สำเร็จ');
        }
        if (!active) return;
        const nextOrient = data.pageOrientation ?? 'portrait';
        setOrientation(nextOrient);
        setDocHeightPx(nextOrient === 'landscape' ? 794 : 1123);
        setHtml(data.html);
        if (data.title) setResolvedTitle(data.title);
        if (data.filename && !docxFilename) setResolvedFilename(data.filename);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'โหลดตัวอย่างเอกสารไม่สำเร็จ');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [exportPayload, docxFilename]);

  function handlePrintA4() {
    if (!html) return;
    const iframe = printFrameRef.current;
    if (!iframe) return;
    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc) return;
    doc.open();
    doc.write(html);
    doc.close();
    const triggerPrint = () => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    };
    const fontsReady = doc.fonts?.ready;
    if (fontsReady) {
      void fontsReady.then(() => setTimeout(triggerPrint, 180));
    } else {
      setTimeout(triggerPrint, 300);
    }
  }

  async function handleDownloadDocx() {
    setDownloading(true);
    setError('');
    try {
      const res = await fetch('/api/inventory/export/docx', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(exportPayload),
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as {error?: string};
        throw new Error(errData.error || 'ดาวน์โหลดไฟล์ Word ไม่สำเร็จ');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = resolvedFilename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ดาวน์โหลด Word ไม่สำเร็จ');
    } finally {
      setDownloading(false);
    }
  }

  const baseWidthPx = orientation === 'landscape' ? 1123 : 794;
  const baseHeightPx = orientation === 'landscape' ? 794 : 1123;
  const fitScale = Math.min(1, Math.max(0.28, (containerWidth - 16) / baseWidthPx));
  const scale = zoomed ? 1 : fitScale;
  const effectiveDocHeight = Math.max(baseHeightPx, docHeightPx);

  function measurePreviewHeight() {
    const iframe = previewFrameRef.current;
    if (!iframe) return;
    try {
      const doc = iframe.contentDocument;
      if (!doc) return;
      const measured = Math.max(
        baseHeightPx,
        doc.body?.scrollHeight ?? 0,
        doc.documentElement?.scrollHeight ?? 0,
      );
      if (measured > 0) {
        setDocHeightPx(measured + 24);
      }
    } catch {
      // ignore cross-origin restrictions
    }
  }

  return (
    <div
      className="mi-sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`ตัวอย่างและพิมพ์เอกสาร A4: ${resolvedTitle}`}
      data-testid="mobile-a4-print-sheet"
      style={{zIndex: 1250}}
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="mi-sheet"
        style={{
          maxHeight: '94vh',
          height: '94vh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        <div className="mi-sheet-handle" aria-hidden="true" />
        {/* Header */}
        <div className="mi-sheet-head" style={{flexShrink: 0}}>
          <div style={{minWidth: 0}}>
            <h2 style={{margin: 0, fontSize: '0.95rem', lineHeight: 1.25}}>{resolvedTitle}</h2>
            <div style={{fontSize: '0.72rem', color: '#64748b'}}>
              รูปแบบมาตรฐานราชการ A4 ({orientation === 'landscape' ? 'แนวนอน' : 'แนวตั้ง'}) · ตรงกับ PC 100%
            </div>
          </div>
          <div style={{display: 'flex', alignItems: 'center', gap: 6}}>
            <button
              type="button"
              className="mi-icon-btn"
              aria-label={zoomed ? 'ย่อให้พอดีหน้าจอ' : 'ขยายดูขนาด 100%'}
              onClick={() => setZoomed(z => !z)}
            >
              {zoomed ? <ZoomOut size={16} /> : <ZoomIn size={16} />}
            </button>
            <button
              type="button"
              className="mi-icon-btn"
              onClick={onClose}
              aria-label="ปิดหน้าต่างพิมพ์เอกสาร"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Scaled Live A4 Viewport */}
        <div
          ref={viewportRef}
          style={{
            flex: 1,
            position: 'relative',
            overflow: 'auto',
            background: '#e4e4e7',
            padding: 8,
            WebkitOverflowScrolling: 'touch',
          }}
        >
          <ChalongLoadingOverlay
            visible={loading || downloading}
            inline
            label={
              downloading
                ? 'กำลังสร้างไฟล์ Word (.docx)…'
                : 'กำลังสร้างเอกสาร A4 มาตรฐานราชการ…'
            }
          />
          {error && (
            <div className="mi-toast mi-toast-err" role="alert" style={{marginBottom: 8}}>
              {error}
            </div>
          )}

          {!loading && html ? (
            <div
              style={{
                width: Math.ceil(baseWidthPx * scale),
                height: Math.ceil(effectiveDocHeight * scale),
                margin: '0 auto',
                position: 'relative',
                overflow: 'hidden',
                background: '#ffffff',
                borderRadius: 6,
                boxShadow: '0 6px 20px rgba(15,23,42,0.18)',
              }}
            >
              <iframe
                ref={previewFrameRef}
                title={`ตัวอย่าง A4: ${resolvedTitle}`}
                data-testid="mobile-a4-preview-iframe"
                srcDoc={html}
                onLoad={() => {
                  measurePreviewHeight();
                  setTimeout(measurePreviewHeight, 250);
                }}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: baseWidthPx,
                  height: effectiveDocHeight,
                  border: 0,
                  transform: `scale(${scale})`,
                  transformOrigin: 'top left',
                  display: 'block',
                  background: '#ffffff',
                }}
              />
            </div>
          ) : null}
        </div>

        {/* One-Tap Print & Download Footer */}
        <div
          className="mi-sheet-foot"
          style={{
            flexShrink: 0,
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 8,
          }}
        >
          <button
            type="button"
            className="mi-btn mi-btn-primary"
            data-testid="mobile-a4-print-btn"
            disabled={loading || !html}
            onClick={handlePrintA4}
            style={{fontSize: '0.8rem', padding: '10px 8px'}}
          >
            <Printer size={16} />
            สั่งพิมพ์ / PDF (A4)
          </button>
          <button
            type="button"
            className="mi-btn"
            data-testid="mobile-a4-docx-btn"
            disabled={loading || downloading}
            onClick={() => void handleDownloadDocx()}
            style={{fontSize: '0.8rem', padding: '10px 8px'}}
          >
            <FileDown size={16} />
            {downloading ? 'กำลังโหลด…' : 'โหลด Word (.docx)'}
          </button>
        </div>

        {/* Hidden unscaled A4 print iframe */}
        <iframe
          ref={printFrameRef}
          title="hidden-a4-print-frame"
          aria-hidden="true"
          style={{
            position: 'fixed',
            width: 0,
            height: 0,
            border: 0,
            opacity: 0,
            pointerEvents: 'none',
          }}
        />
      </div>
    </div>
  );
}
