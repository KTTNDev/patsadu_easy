'use client';
import {useEffect, useRef, useState} from 'react';
import {ExternalLink, FileDown, Printer, Send, X, ZoomIn, ZoomOut} from 'lucide-react';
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
  const [sendingLine, setSendingLine] = useState(false);
  const [lineNotice, setLineNotice] = useState('');
  const [error, setError] = useState('');
  const [zoomFactor, setZoomFactor] = useState(1);
  const [containerWidth, setContainerWidth] = useState(360);
  const [docHeightPx, setDocHeightPx] = useState<number>(1123);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const previewFrameRef = useRef<HTMLIFrameElement | null>(null);
  const printFrameRef = useRef<HTMLIFrameElement | null>(null);
  const zoomFactorRef = useRef(1);
  zoomFactorRef.current = zoomFactor;

  useEffect(() => {
    setZoomFactor(1);
  }, [exportPayload]);

  // Free 2-finger pinch-to-zoom, double-tap zoom & Ctrl+wheel zoom on A4 preview
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    let pinchStartDist = 0;
    let pinchStartZoom = 1;
    let pinchAnchorX = 0;
    let pinchAnchorY = 0;
    let lastTapTs = 0;

    const clampZoom = (z: number) => Math.min(3.5, Math.max(1, Math.round(z * 100) / 100));

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        const t1 = e.touches[0]!;
        const t2 = e.touches[1]!;
        pinchStartDist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
        pinchStartZoom = zoomFactorRef.current;
        const rect = el.getBoundingClientRect();
        const midX = (t1.clientX + t2.clientX) / 2 - rect.left;
        const midY = (t1.clientY + t2.clientY) / 2 - rect.top;
        pinchAnchorX = (el.scrollLeft + midX) / pinchStartZoom;
        pinchAnchorY = (el.scrollTop + midY) / pinchStartZoom;
      } else if (e.touches.length === 1) {
        const now = Date.now();
        if (now - lastTapTs < 280) {
          e.preventDefault();
          const next = zoomFactorRef.current > 1.15 ? 1 : 2;
          setZoomFactor(next);
          lastTapTs = 0;
        } else {
          lastTapTs = now;
        }
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && pinchStartDist > 0) {
        e.preventDefault();
        const t1 = e.touches[0]!;
        const t2 = e.touches[1]!;
        const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
        const nextZoom = clampZoom(pinchStartZoom * (dist / pinchStartDist));
        const rect = el.getBoundingClientRect();
        const midX = (t1.clientX + t2.clientX) / 2 - rect.left;
        const midY = (t1.clientY + t2.clientY) / 2 - rect.top;
        setZoomFactor(nextZoom);
        requestAnimationFrame(() => {
          el.scrollLeft = Math.max(0, pinchAnchorX * nextZoom - midX);
          el.scrollTop = Math.max(0, pinchAnchorY * nextZoom - midY);
        });
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) {
        pinchStartDist = 0;
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.2 : -0.2;
      setZoomFactor(prev => clampZoom(prev + delta));
    };

    el.addEventListener('touchstart', onTouchStart, {passive: false});
    el.addEventListener('touchmove', onTouchMove, {passive: false});
    el.addEventListener('touchend', onTouchEnd, {passive: true});
    el.addEventListener('wheel', onWheel, {passive: false});
    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('wheel', onWheel);
    };
  }, []);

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
    // Open a clean standalone A4 document window so mobile & desktop browsers print ONLY the A4 pages (never app chrome)
    const printWin = window.open('', '_blank');
    if (printWin) {
      printWin.document.open();
      printWin.document.write(html);
      printWin.document.close();
      const triggerWinPrint = () => {
        try {
          printWin.focus();
          printWin.print();
        } catch {
          // ignore
        }
      };
      const fontsReady = printWin.document.fonts?.ready;
      if (fontsReady) {
        void fontsReady.then(() => setTimeout(triggerWinPrint, 200));
      } else {
        setTimeout(triggerWinPrint, 350);
      }
      return;
    }
    // Fallback if popup is blocked: print via hidden iframe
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

  async function handleSendToLineChat() {
    setSendingLine(true);
    setError('');
    setLineNotice('');
    try {
      const res = await fetch('/api/line/send-document', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          title: resolvedTitle,
          subtitle: 'เอกสารราชการ A4 (ระบบคลังพัสดุ)',
          docKind: String(exportPayload.kind ?? 'REPORT'),
          fiscalYearBE:
            typeof exportPayload.fiscalYearBE === 'number' ? exportPayload.fiscalYearBE : undefined,
          period: typeof exportPayload.period === 'string' ? exportPayload.period : undefined,
          materialId:
            typeof exportPayload.materialId === 'string' ? exportPayload.materialId : undefined,
          requisitionId:
            typeof exportPayload.requisitionId === 'string'
              ? exportPayload.requisitionId
              : undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        skipped?: boolean;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'ส่งเข้าแชท LINE ไม่สำเร็จ');
      }
      setLineNotice(data.skipped ? data.message || 'พร้อมส่งเมื่อตั้งค่า LINE Token' : 'ส่งเอกสารเข้าแชท LINE แล้ว');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ส่งเข้าแชท LINE ไม่สำเร็จ');
    } finally {
      setSendingLine(false);
    }
  }

  async function handleOpenExternalPrint() {
    try {
      const liffMod = await import('@line/liff');
      const liff = liffMod.default;
      if (liff.isInClient()) {
        liff.openWindow({url: window.location.href, external: true});
        return;
      }
    } catch {
      // Not in LINE client — use native A4 print dialog
    }
    handlePrintA4();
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
        const errData = (await res.json().catch(() => ({}))) as {
          error?: string;
          issues?: Array<{messageTh?: string}>;
        };
        throw new Error(
          errData.error || errData.issues?.[0]?.messageTh || 'ดาวน์โหลดไฟล์ Word ไม่สำเร็จ',
        );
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
  const scale = fitScale * zoomFactor;
  const zoomed = zoomFactor > 1.05;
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
            <div style={{fontSize: '0.7rem', color: '#64748b'}}>
              A4 ({orientation === 'landscape' ? 'แนวนอน' : 'แนวตั้ง'}) · ถ่าง 2 นิ้วซูมได้
            </div>
          </div>
          <div style={{display: 'flex', alignItems: 'center', gap: 6}}>
            {zoomed && (
              <button
                type="button"
                className="mi-chip"
                style={{minHeight: 30, fontSize: '0.72rem', fontVariantNumeric: 'tabular-nums'}}
                aria-label="รีเซ็ตขนาดซูม"
                onClick={() => setZoomFactor(1)}
              >
                {Math.round(zoomFactor * 100)}%
              </button>
            )}
            <button
              type="button"
              className="mi-icon-btn"
              aria-label={zoomed ? 'ย่อให้พอดีหน้าจอ' : 'ขยายดูขนาด 100%'}
              onClick={() => setZoomFactor(z => (z > 1.05 ? 1 : 2))}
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
            touchAction: 'pan-x pan-y',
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
                  pointerEvents: 'none',
                }}
              />
            </div>
          ) : null}
        </div>

        {/* One-Tap LINE Chat, External Browser Print & Word Download Footer */}
        <div
          className="mi-sheet-foot"
          style={{
            flexShrink: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            paddingBottom: 'max(10px, env(safe-area-inset-bottom))',
          }}
        >
          {lineNotice && (
            <div
              role="status"
              style={{
                fontSize: '0.76rem',
                fontWeight: 600,
                color: '#047857',
                textAlign: 'center',
              }}
            >
              {lineNotice}
            </div>
          )}
          <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8}}>
            <button
              type="button"
              className="mi-btn mi-btn-primary"
              data-testid="mobile-a4-print-btn"
              disabled={loading || !html}
              onClick={() => void handleOpenExternalPrint()}
              style={{fontSize: '0.78rem', padding: '10px 8px'}}
            >
              <Printer size={15} />
              พิมพ์ A4
            </button>
            <button
              type="button"
              className="mi-btn"
              data-testid="mobile-a4-line-btn"
              disabled={loading || sendingLine}
              onClick={() => void handleSendToLineChat()}
              style={{fontSize: '0.78rem', padding: '10px 8px'}}
            >
              <Send size={15} />
              {sendingLine ? 'กำลังส่ง…' : 'ส่ง LINE'}
            </button>
          </div>
          <button
            type="button"
            className="mi-btn"
            data-testid="mobile-a4-docx-btn"
            disabled={loading || downloading}
            onClick={() => void handleDownloadDocx()}
            style={{width: '100%', fontSize: '0.78rem', padding: '9px 8px'}}
          >
            <FileDown size={15} />
            {downloading ? 'กำลังโหลด…' : 'โหลด Word (.docx)'}
            <ExternalLink size={12} style={{opacity: 0.65}} />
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
