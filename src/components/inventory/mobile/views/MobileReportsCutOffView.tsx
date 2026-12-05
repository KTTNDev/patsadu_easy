'use client';
import {useEffect, useMemo, useState} from 'react';
import {
  Archive,
  BookOpen,
  CalendarRange,
  ChevronDown,
  ChevronRight,
  FileDown,
  FileText,
  Printer,
  RotateCw,
  Settings2,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  resolveThaiFiscalPeriod,
  type ReportPeriodMode,
} from '@/lib/inventory/fiscal-period';
import {
  buildFiscalYearSummary,
  buildMaterialStockCard,
} from '@/lib/inventory/reports';
import type {InventoryDomainState} from '@/lib/inventory/types';

interface Props {
  state: InventoryDomainState;
  busy: boolean;
  onOpenPrint: (target: {
    title: string;
    payload: Record<string, unknown>;
    docxFilename: string;
  }) => void;
  onDownloadDocx: (payload: Record<string, unknown>, filename: string) => Promise<void>;
  onRollover: (fromFiscalYearBE: number, toFiscalYearBE: number) => Promise<void>;
  onOpenSettings?: () => void;
}

const PERIOD_CHIPS: Array<{key: ReportPeriodMode; label: string}> = [
  {key: 'Q1', label: 'ไตรมาส 1 (ต.ค.–ธ.ค.)'},
  {key: 'Q2', label: 'ไตรมาส 2 (ม.ค.–มี.ค.)'},
  {key: 'Q3', label: 'ไตรมาส 3 (เม.ย.–มิ.ย.)'},
  {key: 'Q4', label: 'ไตรมาส 4 (ก.ค.–ก.ย.)'},
  {key: 'H1', label: 'ครึ่งปีแรก'},
  {key: 'H2', label: 'ครึ่งปีหลัง'},
  {key: 'FULL_YEAR', label: 'ทั้งปีงบประมาณ'},
  {key: 'CUSTOM', label: 'กำหนดวันที่เอง'},
];

function formatMoney(v: number): string {
  return v.toLocaleString('th-TH', {minimumFractionDigits: 2, maximumFractionDigits: 2});
}

function currentThaiFy(): number {
  const now = new Date();
  return now.getFullYear() + 543 + (now.getMonth() >= 9 ? 1 : 0);
}

export function MobileReportsCutOffView({
  state,
  busy,
  onOpenPrint,
  onDownloadDocx,
  onRollover,
  onOpenSettings,
}: Props) {
  const defaultFy = useMemo(() => {
    const years = [
      currentThaiFy(),
      ...state.lots.map(l => l.fiscalYearBE),
      ...state.ledger.map(e => e.fiscalYearBE),
    ];
    return Math.max(...years);
  }, [state.lots, state.ledger]);

  const [fiscalYearBE, setFiscalYearBE] = useState<number>(defaultFy);
  const [periodMode, setPeriodMode] = useState<ReportPeriodMode>('FULL_YEAR');
  const [customStart, setCustomStart] = useState<string>(`${defaultFy - 544}-10-01`);
  const [customEnd, setCustomEnd] = useState<string>(`${defaultFy - 543}-09-30`);
  const [includeCoverPage, setIncludeCoverPage] = useState<boolean>(true);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [optWsAsOfDate, setOptWsAsOfDate] = useState<string>(`${defaultFy - 543}-09-30`);
  const [rolloverConfirmText, setRolloverConfirmText] = useState('');

  useEffect(() => {
    setOptWsAsOfDate(`${fiscalYearBE - 543}-09-30`);
    setRolloverConfirmText('');
  }, [fiscalYearBE]);

  const currentMonth = new Date().getMonth() + 1;
  const isFiscalYearEndSeason = currentMonth === 9 || currentMonth === 10;
  const rolloverPhrase = `ยืนยันปิดงบ ${fiscalYearBE}`;
  const isRolloverConfirmValid = rolloverConfirmText.trim() === rolloverPhrase;

  const fiscalYears = useMemo(() => {
    const set = new Set<number>([currentThaiFy(), fiscalYearBE, 2568, 2569, 2570]);
    for (const l of state.lots) set.add(l.fiscalYearBE);
    for (const e of state.ledger) set.add(e.fiscalYearBE);
    return [...set].sort((a, b) => b - a);
  }, [state.lots, state.ledger, fiscalYearBE]);

  const resolvedPeriod = useMemo(
    () =>
      resolveThaiFiscalPeriod({
        mode: periodMode,
        fiscalYearBE,
        startDate: periodMode === 'CUSTOM' ? customStart : undefined,
        endDate: periodMode === 'CUSTOM' ? customEnd : undefined,
      }),
    [fiscalYearBE, periodMode, customStart, customEnd],
  );

  const summary = useMemo(
    () =>
      buildFiscalYearSummary(state, fiscalYearBE, {
        periodLabel: resolvedPeriod.uiPeriodLabel,
        periodStart: periodMode === 'FULL_YEAR' ? undefined : resolvedPeriod.startDateISO,
        periodEnd: periodMode === 'FULL_YEAR' ? undefined : resolvedPeriod.endDateISO,
      }),
    [state, fiscalYearBE, resolvedPeriod, periodMode],
  );

  const alreadyRolledOver = useMemo(
    () =>
      state.lots.some(
        l =>
          l.fiscalYearBE === fiscalYearBE + 1 &&
          l.sourceType === 'OPENING_BALANCE' &&
          l.referenceDocNo === `ปี ${fiscalYearBE}`,
      ),
    [state.lots, fiscalYearBE],
  );

  const inv04Payload = useMemo(
    () => ({
      kind: 'INV-04',
      fiscalYearBE,
      asOfDate: resolvedPeriod.endDateISO,
      periodLabel: resolvedPeriod.uiPeriodLabel,
      periodStart: periodMode === 'FULL_YEAR' ? undefined : resolvedPeriod.startDateISO,
      periodEnd: periodMode === 'FULL_YEAR' ? undefined : resolvedPeriod.endDateISO,
      periodMode,
      includeCoverPage,
    }),
    [fiscalYearBE, resolvedPeriod, periodMode, includeCoverPage],
  );

  return (
    <div
      style={{display: 'flex', flexDirection: 'column', gap: 10, paddingBottom: 16}}
      aria-label="รายงานและตัดพัสดุ"
      data-testid="mobile-reports-cutoff-view"
    >
      {/* Compact Period Bar — Row 1: Title + Non-Wrapping Cover Checkbox, Row 2: Fiscal Year + Period Pills */}
      <section className="mi-list-card" style={{gap: 8, padding: '10px 12px'}}>
        <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10}}>
          <div style={{display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: '0.86rem', color: '#0f172a', minWidth: 0}}>
            <CalendarRange size={16} strokeWidth={1.75} color="#05386B" />
            <span style={{whiteSpace: 'nowrap'}}>งวดรายงาน</span>
          </div>
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: '0.76rem',
              fontWeight: 600,
              color: '#475569',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
              flexShrink: 0,
            }}
          >
            <input
              type="checkbox"
              checked={includeCoverPage}
              onChange={e => setIncludeCoverPage(e.target.checked)}
              style={{margin: 0, width: 16, height: 16, minHeight: 16, flexShrink: 0}}
            />
            <span>ใบปะหน้า</span>
          </label>
        </div>

        <div style={{display: 'flex', flexDirection: 'column', gap: 8}}>
          <select
            aria-label="เลือกปีงบประมาณ"
            value={fiscalYearBE}
            onChange={e => {
              const next = Number(e.target.value);
              setFiscalYearBE(next);
              setCustomStart(`${next - 544}-10-01`);
              setCustomEnd(`${next - 543}-09-30`);
            }}
            style={{
              border: '1px solid #cbd5e1',
              borderRadius: 10,
              height: 36,
              padding: '0 12px',
              fontSize: '0.8rem',
              fontWeight: 700,
              background: '#ffffff',
              fontVariantNumeric: 'tabular-nums',
              width: '100%',
            }}
          >
            {fiscalYears.map(y => (
              <option key={y} value={y}>
                ปีงบประมาณ พ.ศ. {y}
              </option>
            ))}
          </select>

          <div
            className="mi-cat-strip"
            style={{padding: '2px 0', width: '100%'}}
            role="tablist"
            aria-label="เลือกงวดรายงาน"
          >
            {PERIOD_CHIPS.map(chip => {
              const active = periodMode === chip.key;
              return (
                <button
                  key={chip.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setPeriodMode(chip.key)}
                  className={`mi-cat-pill ${active ? 'is-active' : ''}`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
        </div>

        {periodMode === 'CUSTOM' && (
          <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8}}>
            <div className="mi-field">
              <label htmlFor="mi-rep-start">ตั้งแต่วันที่</label>
              <input
                id="mi-rep-start"
                type="date"
                value={customStart}
                onChange={e => setCustomStart(e.target.value)}
              />
            </div>
            <div className="mi-field">
              <label htmlFor="mi-rep-end">ถึงวันที่</label>
              <input
                id="mi-rep-end"
                type="date"
                value={customEnd}
                onChange={e => setCustomEnd(e.target.value)}
              />
            </div>
          </div>
        )}
      </section>

      {/* Compact Visual KPI Dashboard Strip */}
      <section
        className="mi-list-card"
        data-testid="mobile-live-cover-preview"
        style={{gap: 8, padding: '10px 12px'}}
      >
        <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 6}}>
          <div style={{fontSize: '0.82rem', fontWeight: 700, color: '#05386B'}}>
            {resolvedPeriod.uiFiscalYearLabel} · {resolvedPeriod.uiPeriodLabel}
          </div>
          <div style={{fontSize: '0.68rem', color: '#64748b', flexShrink: 0}}>
            {resolvedPeriod.uiDateRangeLabel}
          </div>
        </div>

        <div className="mi-kpi-grid">
          <div className="mi-kpi-tile">
            <div className="mi-kpi-head">
              <Archive size={13} color="#64748b" />
              <span>ยกมา</span>
            </div>
            <div className="mi-kpi-val">{formatMoney(summary.totals.openingAmount)}</div>
          </div>
          <div className="mi-kpi-tile">
            <div className="mi-kpi-head">
              <TrendingUp size={13} color="#0F766E" />
              <span>ซื้อเพิ่ม</span>
            </div>
            <div className="mi-kpi-val" style={{color: '#0F766E'}}>
              {formatMoney(summary.totals.totalInAmount)}
            </div>
          </div>
          <div className="mi-kpi-tile">
            <div className="mi-kpi-head">
              <TrendingDown size={13} color="#B45309" />
              <span>เบิกออก</span>
            </div>
            <div className="mi-kpi-val" style={{color: '#B45309'}}>
              {formatMoney(summary.totals.totalOutAmount)}
            </div>
          </div>
          <div className="mi-kpi-tile is-highlight">
            <div className="mi-kpi-head">
              <Wallet size={13} color="#05386B" />
              <span>คงเหลือ (บาท)</span>
            </div>
            <div className="mi-kpi-val" style={{color: '#05386B'}}>
              {formatMoney(summary.totals.closingAmount)}
            </div>
          </div>
        </div>
      </section>

      {/* Visual-First 2-Column A4 Document Storefront Grid */}
      <section className="mi-doc-grid" aria-label="แบบฟอร์มเอกสาร A4">
        {/* Card 1: แบบ อปท. - วส. (Portrait A4 visual preview) */}
        <article className="mi-doc-card">
          <div
            className="mi-doc-thumb-stage"
            onClick={() =>
              !busy &&
              onOpenPrint({
                title: `แบบ อปท. - วส. (รายงานวัสดุคงเหลือ พ.ศ. ${fiscalYearBE})`,
                payload: {kind: 'OPT_WS_REMAINING', fiscalYearBE, asOfDate: optWsAsOfDate},
                docxFilename: `รายงานวัสดุคงเหลือ-อปท-วส-${fiscalYearBE}.docx`,
              })
            }
          >
            <div className="mi-mini-a4 is-portrait" aria-hidden="true">
              <div className="mi-mini-a4-bar is-navy" />
              <div className="mi-mini-a4-line w-70" />
              <div className="mi-mini-a4-line w-45" />
              <div className="mi-mini-a4-table">
                <span /><span /><span />
                <span /><span /><span />
                <span /><span /><span />
              </div>
            </div>
            <span className="mi-doc-orient-pill">A4 แนวตั้ง</span>
          </div>
          <div className="mi-doc-card-body">
            <div className="mi-doc-card-title">แบบ อปท. - วส.</div>
            <div className="mi-doc-card-sub">วัสดุคงเหลือประจำปี</div>
            <input
              type="date"
              aria-label="วันที่รายงานแบบ อปท. - วส."
              value={optWsAsOfDate}
              onChange={e => setOptWsAsOfDate(e.target.value)}
              className="mi-doc-date-input"
            />
            <div className="mi-doc-actions">
              <button
                type="button"
                className="mi-btn mi-btn-primary mi-doc-btn-main"
                data-testid="mobile-print-optws-btn"
                disabled={busy}
                onClick={() =>
                  onOpenPrint({
                    title: `แบบ อปท. - วส. (รายงานวัสดุคงเหลือ พ.ศ. ${fiscalYearBE})`,
                    payload: {kind: 'OPT_WS_REMAINING', fiscalYearBE, asOfDate: optWsAsOfDate},
                    docxFilename: `รายงานวัสดุคงเหลือ-อปท-วส-${fiscalYearBE}.docx`,
                  })
                }
              >
                <FileText size={13} />
                ดู A4
              </button>
              <button
                type="button"
                className="mi-btn mi-doc-btn-icon"
                aria-label="โหลด Word แบบ อปท. - วส."
                title="โหลด Word (.docx)"
                disabled={busy}
                onClick={() =>
                  void onDownloadDocx(
                    {kind: 'OPT_WS_REMAINING', fiscalYearBE, asOfDate: optWsAsOfDate},
                    `รายงานวัสดุคงเหลือ-อปท-วส-${fiscalYearBE}.docx`,
                  )
                }
              >
                <FileDown size={14} />
              </button>
            </div>
          </div>
        </article>

        {/* Card 2: บัญชีวัสดุ INV-02 (Landscape A4 visual preview) */}
        <article className="mi-doc-card">
          <div
            className="mi-doc-thumb-stage"
            onClick={() =>
              !busy &&
              state.materials.length > 0 &&
              onOpenPrint({
                title: `บัญชีวัสดุทั้งกอง (INV-02 แนวนอน พ.ศ. ${fiscalYearBE})`,
                payload: {
                  kind: 'INV-02',
                  fiscalYearBE,
                  landscape: true,
                  periodMode,
                  periodStart: periodMode === 'FULL_YEAR' ? undefined : resolvedPeriod.startDateISO,
                  periodEnd: periodMode === 'FULL_YEAR' ? undefined : resolvedPeriod.endDateISO,
                  includeCoverPage,
                },
                docxFilename: `บัญชีวัสดุทั้งกอง-${fiscalYearBE}.docx`,
              })
            }
          >
            <div className="mi-mini-a4 is-landscape" aria-hidden="true">
              <div className="mi-mini-a4-bar is-teal" />
              <div className="mi-mini-a4-table is-wide">
                <span /><span /><span /><span /><span />
                <span /><span /><span /><span /><span />
                <span /><span /><span /><span /><span />
              </div>
            </div>
            <span className="mi-doc-orient-pill is-teal">A4 แนวนอน</span>
          </div>
          <div className="mi-doc-card-body">
            <div className="mi-doc-card-title">บัญชีวัสดุ (INV-02)</div>
            <div className="mi-doc-card-sub">แยกล็อต FIFO ทั้งกอง</div>
            <div className="mi-doc-actions" style={{marginTop: 'auto'}}>
              <button
                type="button"
                className="mi-btn mi-btn-primary mi-doc-btn-main"
                data-testid="mobile-print-stockcard-binder-btn"
                disabled={busy || state.materials.length === 0}
                onClick={() =>
                  onOpenPrint({
                    title: `บัญชีวัสดุทั้งกอง (INV-02 แนวนอน พ.ศ. ${fiscalYearBE})`,
                    payload: {
                      kind: 'INV-02',
                      fiscalYearBE,
                      landscape: true,
                      periodMode,
                      periodStart: periodMode === 'FULL_YEAR' ? undefined : resolvedPeriod.startDateISO,
                      periodEnd: periodMode === 'FULL_YEAR' ? undefined : resolvedPeriod.endDateISO,
                      includeCoverPage,
                    },
                    docxFilename: `บัญชีวัสดุทั้งกอง-${fiscalYearBE}.docx`,
                  })
                }
              >
                <BookOpen size={13} />
                ดู A4
              </button>
              <button
                type="button"
                className="mi-btn mi-doc-btn-icon"
                aria-label="โหลด Word บัญชีวัสดุทั้งกอง (INV-02)"
                title="โหลด Word (.docx)"
                disabled={busy || state.materials.length === 0}
                onClick={() =>
                  void onDownloadDocx(
                    {
                      kind: 'INV-02',
                      fiscalYearBE,
                      landscape: true,
                      periodMode,
                      periodStart: periodMode === 'FULL_YEAR' ? undefined : resolvedPeriod.startDateISO,
                      periodEnd: periodMode === 'FULL_YEAR' ? undefined : resolvedPeriod.endDateISO,
                      includeCoverPage,
                    },
                    `บัญชีวัสดุทั้งกอง-${fiscalYearBE}.docx`,
                  )
                }
              >
                <FileDown size={14} />
              </button>
            </div>
          </div>
        </article>

        {/* Card 3: รายงานตัดพัสดุ INV-04 (Summary visual preview) */}
        <article className="mi-doc-card">
          <div
            className="mi-doc-thumb-stage"
            onClick={() =>
              !busy &&
              onOpenPrint({
                title: `รายงานสรุปตัดพัสดุ (INV-04) พ.ศ. ${fiscalYearBE}`,
                payload: inv04Payload,
                docxFilename: `รายงานสรุปตัดพัสดุ-${fiscalYearBE}.docx`,
              })
            }
          >
            <div className="mi-mini-a4 is-portrait" aria-hidden="true">
              <div className="mi-mini-a4-bar is-slate" />
              <div className="mi-mini-a4-kpi">
                <span /><span />
              </div>
              <div className="mi-mini-a4-line w-85" />
              <div className="mi-mini-a4-line w-70" />
              <div className="mi-mini-a4-line w-60" />
            </div>
            <span className="mi-doc-orient-pill">สรุปงวด</span>
          </div>
          <div className="mi-doc-card-body">
            <div className="mi-doc-card-title">ตัดพัสดุ (INV-04)</div>
            <div className="mi-doc-card-sub">สรุปยอดตามงวด</div>
            <div className="mi-doc-actions" style={{marginTop: 'auto'}}>
              <button
                type="button"
                className="mi-btn mi-btn-primary mi-doc-btn-main"
                data-testid="mobile-print-inv04-btn"
                disabled={busy}
                onClick={() =>
                  onOpenPrint({
                    title: `รายงานสรุปตัดพัสดุ (INV-04) พ.ศ. ${fiscalYearBE}`,
                    payload: inv04Payload,
                    docxFilename: `รายงานสรุปตัดพัสดุ-${fiscalYearBE}.docx`,
                  })
                }
              >
                <Printer size={13} />
                ดู A4
              </button>
              <button
                type="button"
                className="mi-btn mi-doc-btn-icon"
                aria-label="โหลด Word รายงานตัดพัสดุ (.docx)"
                title="โหลด Word (.docx)"
                disabled={busy}
                onClick={() =>
                  void onDownloadDocx(inv04Payload, `รายงานสรุปตัดพัสดุ-${fiscalYearBE}.docx`)
                }
              >
                <FileDown size={14} />
              </button>
            </div>
          </div>
        </article>

        {/* Card 4: ตั้งค่าผู้ลงนาม & ปิดงบปี */}
        <article className="mi-doc-card">
          <div
            className="mi-doc-thumb-stage"
            onClick={() => !busy && onOpenSettings?.()}
          >
            <div className="mi-doc-utility-icon" aria-hidden="true">
              <Settings2 size={26} strokeWidth={1.6} color="#05386B" />
            </div>
            <span className="mi-doc-orient-pill">ตั้งค่า</span>
          </div>
          <div className="mi-doc-card-body">
            <div className="mi-doc-card-title">ผู้ลงนาม & หัวฟอร์ม</div>
            <div className="mi-doc-card-sub">ตั้งค่า 4 ตำแหน่ง อปท.</div>
            <div className="mi-doc-actions" style={{marginTop: 'auto'}}>
              {onOpenSettings && (
                <button
                  type="button"
                  className="mi-btn mi-btn-subtle mi-doc-btn-main"
                  data-testid="mobile-open-optws-settings-btn"
                  disabled={busy}
                  onClick={onOpenSettings}
                >
                  <Settings2 size={13} />
                  ตั้งค่า
                </button>
              )}
            </div>
          </div>
        </article>
      </section>

      {/* Collapsible Year-End Rollover Guard (Tucked cleanly away) */}
      <details
        style={{
          borderRadius: 12,
          border: '1px solid rgba(203, 213, 225, 0.85)',
          background: '#F2F4F7',
          padding: '8px 12px',
        }}
      >
        <summary
          style={{
            cursor: 'pointer',
            fontSize: '0.74rem',
            fontWeight: 700,
            color: '#475569',
            userSelect: 'none',
          }}
        >
          ปิดยอดสิ้นปีงบประมาณ (เฉพาะปลาย ก.ย. – ต.ค.)
        </summary>

        <div style={{marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8}}>
          {alreadyRolledOver ? (
            <div
              style={{
                textAlign: 'center',
                fontSize: '0.74rem',
                fontWeight: 700,
                color: '#065f46',
                background: '#dcfce7',
                padding: '7px 10px',
                borderRadius: 8,
              }}
            >
              ปิดยอดและยกยอดไปปีงบ พ.ศ. {fiscalYearBE + 1} แล้ว
            </div>
          ) : (
            <>
              {!isFiscalYearEndSeason && (
                <div
                  style={{
                    fontSize: '0.72rem',
                    color: '#991B1B',
                    background: '#FEF2F2',
                    border: '1px solid #FECACA',
                    borderRadius: 8,
                    padding: '6px 9px',
                  }}
                >
                  ยังไม่ถึงช่วงสิ้นปีงบประมาณ (ก.ย.–ต.ค.) การปิดยอดไม่สามารถย้อนกลับได้
                </div>
              )}

              <div style={{fontSize: '0.72rem', color: '#475569'}}>
                ยกยอด {summary.totals.closingQty} หน่วย ({formatMoney(summary.totals.closingAmount)} บ.) → ปีงบ {fiscalYearBE + 1}
              </div>

              <input
                type="text"
                value={rolloverConfirmText}
                onChange={e => setRolloverConfirmText(e.target.value)}
                placeholder={`พิมพ์ "${rolloverPhrase}" เพื่อปลดล็อก`}
                aria-label="พิมพ์คำยืนยันปิดยอดสิ้นปีงบประมาณ"
                style={{
                  width: '100%',
                  padding: '8px 10px',
                  borderRadius: 8,
                  border: '1px solid #FCD34D',
                  background: '#FFFFFF',
                  fontSize: '0.8rem',
                }}
              />

              <button
                type="button"
                className="mi-btn"
                disabled={busy || summary.totals.closingQty <= 0 || !isRolloverConfirmValid}
                style={{
                  borderColor: isRolloverConfirmValid ? '#D97706' : '#CBD5E1',
                  color: isRolloverConfirmValid ? '#FFFFFF' : '#94A3B8',
                  background: isRolloverConfirmValid ? '#D97706' : '#E2E8F0',
                }}
                onClick={async () => {
                  if (!isRolloverConfirmValid) return;
                  await onRollover(fiscalYearBE, fiscalYearBE + 1);
                  setRolloverConfirmText('');
                }}
              >
                <RotateCw size={15} />
                ยืนยันปิดยอดปีงบ {fiscalYearBE}
              </button>
            </>
          )}
        </div>
      </details>

      {/* Expandable Cut-Off Valuation List */}
      <div style={{display: 'flex', flexDirection: 'column', gap: 8}}>
        {summary.items.map(item => {
          const isOpen = expandedId === item.materialId;
          const card = isOpen
            ? buildMaterialStockCard(state, item.materialId, {fiscalYearBE})
            : null;
          return (
            <article key={item.materialId} className="mi-list-card" style={{gap: 6}}>
              <button
                type="button"
                onClick={() => setExpandedId(prev => (prev === item.materialId ? null : item.materialId))}
                style={{
                  border: 'none',
                  background: 'transparent',
                  padding: 0,
                  textAlign: 'left',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  width: '100%',
                  cursor: 'pointer',
                }}
              >
                <div style={{minWidth: 0}}>
                  <div style={{fontWeight: 800, fontSize: '0.84rem', color: '#0f172a'}}>
                    {item.name}
                  </div>
                  <div style={{fontSize: '0.72rem', color: '#475569', marginTop: 2}}>
                    ยกมา {(String(item.openingQty))} · ซื้อ {(String(item.totalInQty))} · เบิก{' '}
                    {(String(item.totalOutQty))} ·{' '}
                    <b style={{color: '#065f46'}}>
                      เหลือ {(String(item.closingQty))} {item.unit} ({(formatMoney(item.closingAmount))} บ.)
                    </b>
                  </div>
                </div>
                {isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
              </button>

              {isOpen && card && (
                <div
                  style={{
                    borderTop: '1px solid #e2e8f0',
                    paddingTop: 8,
                    display: 'grid',
                    gap: 6,
                    fontSize: '0.73rem',
                  }}
                >
                  {card.rows.length === 0 ? (
                    <div style={{color: '#64748b'}}>ไม่มีรายการเคลื่อนไหวในปีงบนี้</div>
                  ) : (
                    card.rows.map(r => (
                      <div
                        key={r.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          gap: 8,
                          padding: '5px 8px',
                          background: '#f8fafc',
                          borderRadius: 6,
                        }}
                      >
                        <div style={{minWidth: 0}}>
                          <div style={{fontWeight: 700}}>
                            {r.entryDateTh} · {r.partyDescription}{' '}
                            {r.lotSplitLabel && (
                              <span style={{color: '#92400e', fontSize: '0.68rem'}}>{r.lotSplitLabel}</span>
                            )}
                          </div>
                          <div style={{color: '#64748b', fontSize: '0.68rem'}}>
                            @{(formatMoney(r.unitPrice))} บ. · เหลือ {(String(r.balanceQty))} (
                            {(formatMoney(r.balanceAmount))} บ.)
                          </div>
                        </div>
                        <div style={{textAlign: 'right', fontWeight: 700, flexShrink: 0}}>
                          {r.inQty > 0 ? (
                            <span style={{color: '#047857'}}>
                              +{(String(r.inQty))} ({(formatMoney(r.inAmount))})
                            </span>
                          ) : (
                            <span style={{color: '#b45309'}}>
                              -{(String(r.outQty))} ({(formatMoney(r.outAmount))})
                            </span>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>

      {/* Sticky Bottom Summary Footer */}
      <div
        data-testid="mobile-reports-sticky-footer"
        style={{
          position: 'sticky',
          bottom: 4,
          padding: '10px 12px',
          borderRadius: 12,
          background: '#0f172a',
          color: '#ffffff',
          fontSize: '0.75rem',
          display: 'grid',
          gap: 3,
          boxShadow: '0 4px 14px rgba(15,23,42,0.22)',
        }}
      >
        <div style={{fontWeight: 800}}>สรุปยอดรวมทั้งงวด</div>
        <div style={{display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap'}}>
          <span>
            รับรวม: <b>{(formatMoney(summary.totals.openingAmount + summary.totals.totalInAmount))} บ.</b>
          </span>
          <span>
            เบิก: <b style={{color: '#fcd34d'}}>{(formatMoney(summary.totals.totalOutAmount))} บ.</b>
          </span>
          <span>
            เหลือ: <b style={{color: '#6ee7b7'}}>{(formatMoney(summary.totals.closingAmount))} บ.</b>
          </span>
        </div>
      </div>
    </div>
  );
}
