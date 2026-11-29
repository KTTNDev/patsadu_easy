'use client';
import {useEffect, useMemo, useState} from 'react';
import {
  BookOpen,
  CalendarRange,
  ChevronDown,
  ChevronRight,
  FileDown,
  FileText,
  Printer,
  RotateCw,
  Settings2,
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
      {/* Fiscal Year & Period Selector */}
      <section className="mi-list-card" style={{gap: 10}}>
        <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8}}>
          <div style={{display: 'flex', alignItems: 'center', gap: 6, fontWeight: 800, fontSize: '0.88rem'}}>
            <CalendarRange size={16} color="#1d4ed8" />
            <span>เลือกปีงบประมาณและงวดตัดพัสดุ</span>
          </div>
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
              borderRadius: 8,
              padding: '5px 8px',
              fontSize: '0.82rem',
              fontWeight: 700,
              background: '#ffffff',
            }}
          >
            {fiscalYears.map(y => (
              <option key={y} value={y}>
                ปีงบ {(y)}
              </option>
            ))}
          </select>
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 6,
          }}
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
                style={{
                  border: `1px solid ${active ? '#1d4ed8' : '#cbd5e1'}`,
                  background: active ? '#eff6ff' : '#ffffff',
                  color: active ? '#1d4ed8' : '#475569',
                  borderRadius: 999,
                  padding: '5px 10px',
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {chip.label}
              </button>
            );
          })}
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

        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontSize: '0.78rem',
            fontWeight: 600,
            color: '#334155',
          }}
        >
          <input
            type="checkbox"
            checked={includeCoverPage}
            onChange={e => setIncludeCoverPage(e.target.checked)}
          />
          แนบใบปะหน้ารายงาน (ระบุปีงบประมาณและช่วงเดือน)
        </label>
      </section>

      {/* Live Cover Page Summary Card */}
      <section
        className="mi-list-card"
        data-testid="mobile-live-cover-preview"
        style={{
          border: '2px double #0b4f3d',
          background: '#fbfefd',
          gap: 10,
        }}
      >
        <div style={{textAlign: 'center'}}>
          <div style={{fontSize: '0.7rem', fontWeight: 700, color: '#0b664b'}}>
            ตัวอย่างใบปะหน้ารายงาน (หน้า 1)
          </div>
          <div style={{fontSize: '0.9rem', fontWeight: 800, color: '#0f172a', marginTop: 2}}>
            {resolvedPeriod.uiFiscalYearLabel}
          </div>
          <div style={{fontSize: '0.82rem', fontWeight: 700, color: '#0b4f3d'}}>
            {resolvedPeriod.uiPeriodLabel}
          </div>
          <div style={{fontSize: '0.72rem', color: '#475569'}}>
            {resolvedPeriod.uiDateRangeLabel}
          </div>
        </div>

        <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6}}>
          <div style={{padding: 8, borderRadius: 8, background: '#ffffff', border: '1px solid #e2e8f0'}}>
            <div style={{fontSize: '0.68rem', color: '#64748b'}}>ยอดยกมาต้นงวด</div>
            <div style={{fontWeight: 800, fontSize: '0.84rem'}}>
              {(formatMoney(summary.totals.openingAmount))} บ.
            </div>
          </div>
          <div style={{padding: 8, borderRadius: 8, background: '#ffffff', border: '1px solid #e2e8f0'}}>
            <div style={{fontSize: '0.68rem', color: '#64748b'}}>รับซื้อระหว่างงวด</div>
            <div style={{fontWeight: 800, fontSize: '0.84rem', color: '#047857'}}>
              {(formatMoney(summary.totals.totalInAmount))} บ.
            </div>
          </div>
          <div style={{padding: 8, borderRadius: 8, background: '#ffffff', border: '1px solid #e2e8f0'}}>
            <div style={{fontSize: '0.68rem', color: '#64748b'}}>เบิกจ่ายระหว่างงวด</div>
            <div style={{fontWeight: 800, fontSize: '0.84rem', color: '#b45309'}}>
              {(formatMoney(summary.totals.totalOutAmount))} บ.
            </div>
          </div>
          <div style={{padding: 8, borderRadius: 8, background: '#ecfdf5', border: '1px solid #6ee7b7'}}>
            <div style={{fontSize: '0.68rem', color: '#065f46'}}>คงเหลือสุทธิ</div>
            <div style={{fontWeight: 800, fontSize: '0.84rem', color: '#065f46'}}>
              {(formatMoney(summary.totals.closingAmount))} บ.
            </div>
          </div>
        </div>

        {/* 1-Tap Export & Rollover Actions */}
        <div style={{display: 'grid', gridTemplateColumns: '1fr', gap: 7}}>
          {/* Phase 19 Official OPT-WS & Landscape Stock Card Section */}
          <div
            style={{
              background: '#ffffff',
              border: '1px solid rgba(228, 228, 231, 0.9)',
              borderRadius: 12,
              padding: 10,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8}}>
              <span style={{fontSize: '0.78rem', fontWeight: 700, color: '#18181b'}}>
                แบบฟอร์มมาตรฐาน อปท. (A4)
              </span>
              <input
                type="date"
                aria-label="วันที่รายงานแบบ อปท. - วส."
                value={optWsAsOfDate}
                onChange={e => setOptWsAsOfDate(e.target.value)}
                style={{
                  border: '1px solid rgba(228, 228, 231, 0.95)',
                  borderRadius: 8,
                  padding: '4px 8px',
                  fontSize: '0.74rem',
                  fontVariantNumeric: 'tabular-nums',
                  color: '#18181b',
                  background: '#fafafa',
                }}
              />
            </div>

            <div style={{display: 'grid', gridTemplateColumns: '1fr auto', gap: 6}}>
              <button
                type="button"
                className="mi-btn mi-btn-primary"
                data-testid="mobile-print-optws-btn"
                disabled={busy}
                onClick={() =>
                  onOpenPrint({
                    title: `แบบ อปท. - วส. (รายงานวัสดุคงเหลือ พ.ศ. ${fiscalYearBE})`,
                    payload: {
                      kind: 'OPT_WS_REMAINING',
                      fiscalYearBE,
                      asOfDate: optWsAsOfDate,
                    },
                    docxFilename: `รายงานวัสดุคงเหลือ-อปท-วส-${fiscalYearBE}.docx`,
                  })
                }
              >
                <FileText size={16} />
                รายงานวัสดุคงเหลือ (แบบ อปท. - วส.)
              </button>
              <button
                type="button"
                className="mi-btn"
                aria-label="โหลด Word แบบ อปท. - วส."
                style={{width: 'auto', padding: '0 10px'}}
                disabled={busy}
                onClick={() =>
                  void onDownloadDocx(
                    {
                      kind: 'OPT_WS_REMAINING',
                      fiscalYearBE,
                      asOfDate: optWsAsOfDate,
                    },
                    `รายงานวัสดุคงเหลือ-อปท-วส-${fiscalYearBE}.docx`,
                  )
                }
              >
                <FileDown size={16} />
              </button>
            </div>

            <div style={{display: 'grid', gridTemplateColumns: '1fr auto', gap: 6}}>
              <button
                type="button"
                className="mi-btn"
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
                <BookOpen size={16} />
                พิมพ์เล่มบัญชีวัสดุทั้งกอง (INV-02 แนวนอน)
              </button>
              <button
                type="button"
                className="mi-btn"
                aria-label="โหลด Word บัญชีวัสดุทั้งกอง (INV-02)"
                style={{width: 'auto', padding: '0 10px'}}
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
                <FileDown size={16} />
              </button>
            </div>

            {onOpenSettings && (
              <button
                type="button"
                className="mi-btn mi-btn-subtle"
                data-testid="mobile-open-optws-settings-btn"
                disabled={busy}
                onClick={onOpenSettings}
              >
                <Settings2 size={15} />
                ตั้งค่าหัวแบบฟอร์ม / ผู้ลงนาม 4 ตำแหน่ง
              </button>
            )}
          </div>

          <button
            type="button"
            className="mi-btn mi-btn-primary"
            data-testid="mobile-print-inv04-btn"
            disabled={busy}
            onClick={() =>
              onOpenPrint({
                title: `รายงานสรุปตัดพัสดุ (INV-04) พ.ศ. ${(fiscalYearBE)}`,
                payload: inv04Payload,
                docxFilename: `รายงานสรุปตัดพัสดุ-${fiscalYearBE}.docx`,
              })
            }
          >
            <Printer size={17} />
            ดู / พิมพ์รายงานตัดพัสดุ (INV-04)
          </button>

          <button
            type="button"
            className="mi-btn"
            disabled={busy}
            onClick={() =>
              void onDownloadDocx(inv04Payload, `รายงานสรุปตัดพัสดุ-${fiscalYearBE}.docx`)
            }
          >
            <FileDown size={17} />
            โหลด Word รายงานตัดพัสดุ (.docx)
          </button>

          {/* Advanced Collapsible Year-End Rollover Guard */}
          <details
            style={{
              marginTop: 4,
              borderRadius: 10,
              border: '1px solid rgba(228,228,231,0.9)',
              background: '#FAFAFA',
              padding: '8px 10px',
            }}
          >
            <summary
              style={{
                cursor: 'pointer',
                fontSize: '0.76rem',
                fontWeight: 700,
                color: '#52525B',
                userSelect: 'none',
              }}
            >
              ตั้งค่าขั้นสูง: ปิดยอดสิ้นปีงบประมาณ (ใช้เฉพาะปลาย ก.ย. – ต.ค.)
            </summary>

            <div style={{marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8}}>
              {alreadyRolledOver ? (
                <div
                  style={{
                    textAlign: 'center',
                    fontSize: '0.76rem',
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
                        fontSize: '0.73rem',
                        color: '#991B1B',
                        background: '#FEF2F2',
                        border: '1px solid #FECACA',
                        borderRadius: 8,
                        padding: '7px 9px',
                        lineHeight: 1.45,
                      }}
                    >
                      <strong>คำเตือน:</strong> ขณะนี้ยังไม่ถึงช่วงสิ้นปีงบประมาณ (ก.ย.–ต.ค.) การปิดยอดจะยกคงเหลือทุกล็อตไปปีงบ {fiscalYearBE + 1} และไม่สามารถกดย้อนกลับได้
                    </div>
                  )}

                  <div style={{fontSize: '0.73rem', color: '#52525B', lineHeight: 1.45}}>
                    ยกยอดคงเหลือ ({summary.totals.closingQty} หน่วย · {formatMoney(summary.totals.closingAmount)} บาท) ไปเป็น &quot;ยอดยกมา&quot; วันที่ 1 ต.ค. ของปีงบ {fiscalYearBE + 1}
                  </div>

                  <div style={{fontSize: '0.73rem', color: '#92400E', fontWeight: 600}}>
                    พิมพ์คำว่า &quot;{rolloverPhrase}&quot; เพื่อปลดล็อกปุ่มปิดงบ:
                  </div>
                  <input
                    type="text"
                    value={rolloverConfirmText}
                    onChange={e => setRolloverConfirmText(e.target.value)}
                    placeholder={rolloverPhrase}
                    aria-label="พิมพ์คำยืนยันปิดยอดสิ้นปีงบประมาณ"
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      borderRadius: 8,
                      border: '1px solid #FCD34D',
                      background: '#FFFFFF',
                      fontSize: '0.82rem',
                    }}
                  />

                  <button
                    type="button"
                    className="mi-btn"
                    disabled={busy || summary.totals.closingQty <= 0 || !isRolloverConfirmValid}
                    style={{
                      borderColor: isRolloverConfirmValid ? '#D97706' : '#E4E4E7',
                      color: isRolloverConfirmValid ? '#FFFFFF' : '#A1A1AA',
                      background: isRolloverConfirmValid ? '#D97706' : '#F4F4F5',
                    }}
                    onClick={async () => {
                      if (!isRolloverConfirmValid) return;
                      await onRollover(fiscalYearBE, fiscalYearBE + 1);
                      setRolloverConfirmText('');
                    }}
                  >
                    <RotateCw size={16} />
                    ยืนยันปิดยอดสิ้นปีงบประมาณ พ.ศ. {fiscalYearBE}
                  </button>
                </>
              )}
            </div>
          </details>
        </div>
      </section>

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
