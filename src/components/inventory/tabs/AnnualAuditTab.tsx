'use client';
import {useMemo, useState} from 'react';
import {
  buildAnnualAudit213Report,
  buildFiscalYearSummary,
  buildMaterialStockCard,
} from '@/lib/inventory/reports';
import {
  resolveThaiFiscalPeriod,
  type ReportPeriodMode,
} from '@/lib/inventory/fiscal-period';
import type {SavedDraft} from '@/lib/document';
import type {AssetCondition, InventoryDomainState} from '@/lib/inventory/types';
import {AssetAnnualAuditPanel} from './AssetAnnualAuditPanel';
import {currentThaiFiscalYear, formatBaht} from '../client-api';

interface Props {
  state: InventoryDomainState;
  organization?: string;
  department?: string;
  busy: boolean;
  onExport: (format: 'pdf' | 'docx', payload: Record<string, unknown>, filename: string) => Promise<void>;
  onCarryForward: (fromFiscalYearBE: number, toFiscalYearBE: number) => Promise<void>;
  onArchiveLocalYear: (fiscalYearBE: number, landscapeStockCard: boolean) => Promise<void>;
  onOpenSettings?: () => void;
  onBatchUpdateAssetCondition?: (assetIds: string[], condition: AssetCondition, noteText?: string) => Promise<void>;
  onOpenDocument?: (draft: SavedDraft) => boolean | void;
  onDraftsChanged?: (drafts: SavedDraft[]) => void;
  onSubmitCycleCount?: (
    items: Array<{
      materialId: string;
      materialName: string;
      systemQty: number;
      actualQty: number;
      unit: string;
    }>,
  ) => Promise<void>;
}

export function AnnualAuditTab({
  state,
  organization,
  department,
  busy,
  onExport,
  onCarryForward,
  onArchiveLocalYear,
  onOpenSettings,
  onBatchUpdateAssetCondition,
  onOpenDocument,
  onDraftsChanged,
  onSubmitCycleCount,
}: Props) {
  const [auditScope, setAuditScope] = useState<'assets' | 'materials'>('assets');
  const defaultFy = useMemo(() => {
    const years = [currentThaiFiscalYear(), ...state.lots.map(l => l.fiscalYearBE), ...state.ledger.map(e => e.fiscalYearBE)];
    return Math.max(...years);
  }, [state.lots, state.ledger]);

  const [fiscalYearBE, setFiscalYearBE] = useState<number>(defaultFy);
  const [preset, setPreset] = useState<ReportPeriodMode>('FULL_YEAR');
  const [customStart, setCustomStart] = useState<string>(`${defaultFy - 544}-10-01`);
  const [customAsOf, setCustomAsOf] = useState<string>(`${defaultFy - 543}-09-30`);
  const [landscapeStockCard, setLandscapeStockCard] = useState<boolean>(true);
  const [includeCoverPage, setIncludeCoverPage] = useState<boolean>(true);
  const [expandedMaterialId, setExpandedMaterialId] = useState<string | null>(null);
  const [rolloverConfirmText, setRolloverConfirmText] = useState('');
  const [includePendingInBinder, setIncludePendingInBinder] = useState(true);
  const [cycleCounts, setCycleCounts] = useState<Record<string, number>>({});

  const fyRequisitionsCount = useMemo(
    () =>
      state.requisitions.filter(
        r =>
          r.fiscalYearBE === fiscalYearBE &&
          r.status !== 'CANCELLED' &&
          (includePendingInBinder ? true : r.status === 'COMMITTED'),
      ).length,
    [state.requisitions, fiscalYearBE, includePendingInBinder],
  );

  const cycleRows = useMemo(() => {
    const qtyByMat = new Map<string, number>();
    for (const lot of state.lots) {
      qtyByMat.set(lot.materialId, (qtyByMat.get(lot.materialId) ?? 0) + lot.remainingQty);
    }
    return state.materials
      .filter(m => !m.isArchived)
      .map(m => {
        const systemQty = qtyByMat.get(m.id) ?? 0;
        const actualQty = cycleCounts[m.id] ?? systemQty;
        return {
          materialId: m.id,
          materialName: m.name,
          unit: m.unit,
          storageLocation: m.storageLocation,
          systemQty,
          actualQty,
          diff: actualQty - systemQty,
        };
      });
  }, [state.materials, state.lots, cycleCounts]);

  const currentMonth = new Date().getMonth() + 1;
  const isFiscalYearEndSeason = currentMonth === 9 || currentMonth === 10;
  const rolloverPhrase = `ยืนยันปิดงบ ${fiscalYearBE}`;
  const isRolloverConfirmValid = rolloverConfirmText.trim() === rolloverPhrase;

  const resolvedPeriod = useMemo(
    () =>
      resolveThaiFiscalPeriod({
        mode: preset,
        fiscalYearBE,
        startDate: preset === 'CUSTOM' ? customStart : undefined,
        endDate: preset === 'CUSTOM' ? customAsOf : undefined,
      }),
    [fiscalYearBE, preset, customStart, customAsOf],
  );

  const periodSpec = useMemo(() => {
    return {
      asOfDate: resolvedPeriod.endDateISO,
      periodLabel: resolvedPeriod.uiPeriodLabel,
      periodStart: preset === 'FULL_YEAR' ? undefined : resolvedPeriod.startDateISO,
      periodEnd: preset === 'FULL_YEAR' ? undefined : resolvedPeriod.endDateISO,
    };
  }, [resolvedPeriod, preset]);

  const summary = useMemo(
    () =>
      buildFiscalYearSummary(state, fiscalYearBE, {
        periodLabel: periodSpec.periodLabel,
        periodStart: periodSpec.periodStart,
        periodEnd: periodSpec.periodEnd,
      }),
    [state, fiscalYearBE, periodSpec],
  );

  const audit213 = useMemo(
    () => buildAnnualAudit213Report(state, fiscalYearBE, `${fiscalYearBE - 543}-09-30`),
    [state, fiscalYearBE],
  );

  const fiscalYears = useMemo(() => {
    const cur = currentThaiFiscalYear();
    const set = new Set<number>([cur, cur - 1, fiscalYearBE]);
    for (const l of state.lots) set.add(l.fiscalYearBE);
    for (const e of state.ledger) set.add(e.fiscalYearBE);
    return [...set].sort((a, b) => b - a);
  }, [state.lots, state.ledger, fiscalYearBE]);

  const alreadyCarriedForward = useMemo(
    () =>
      state.lots.some(
        l =>
          l.fiscalYearBE === fiscalYearBE + 1 &&
          l.sourceType === 'OPENING_BALANCE' &&
          l.referenceDocNo === `ปี ${fiscalYearBE}`,
      ),
    [state.lots, fiscalYearBE],
  );

  const pendingReqsBlockingClose = useMemo(
    () => state.requisitions.filter(r => r.fiscalYearBE <= fiscalYearBE && r.status === 'PENDING_SIGNATURE').length,
    [state.requisitions, fiscalYearBE],
  );

  const groupedItems = useMemo(() => {
    const map = new Map<string, {code: string; name: string; items: typeof summary.items}>();
    for (const item of summary.items) {
      const bucket = map.get(item.categoryCode) ?? {code: item.categoryCode, name: item.categoryType, items: []};
      bucket.items.push(item);
      map.set(item.categoryCode, bucket);
    }
    return [...map.values()].sort((a, b) => a.code.localeCompare(b.code));
  }, [summary.items]);

  return (
    <div style={{display: 'grid', gap: 14}}>
      {/* Scope Switcher: Annual Asset Audit & Damage Write-Off vs Material FIFO Audit */}
      <div className="inv-card inv-between" style={{flexWrap: 'wrap', gap: 8}}>
        <div className="inv-tab-bar" role="tablist" aria-label="หมวดรายงานตรวจสอบพัสดุประจำปี">
          <button
            type="button"
            className="inv-tab-btn"
            aria-pressed={auditScope === 'assets'}
            onClick={() => setAuditScope('assets')}
          >
            ตรวจสอบครุภัณฑ์ประจำปี &amp; แทงชำรุด ({state.assets.filter(a => !a.isArchived).length})
          </button>
          <button
            type="button"
            className="inv-tab-btn"
            aria-pressed={auditScope === 'materials'}
            onClick={() => setAuditScope('materials')}
          >
            ตรวจสอบวัสดุคงคลัง &amp; ปิดงบประจำปี ({state.materials.filter(m => !m.isArchived).length})
          </button>
        </div>
        <label className="inv-row" style={{gap: 6, fontSize: 13}}>
          <span>ปีงบประมาณ</span>
          <select
            value={fiscalYearBE}
            onChange={e => {
              const next = Number(e.target.value);
              setFiscalYearBE(next);
              setCustomStart(`${next - 544}-10-01`);
              setCustomAsOf(`${next - 543}-09-30`);
            }}
          >
            {fiscalYears.map(y => (
              <option key={y} value={y}>
                พ.ศ. {y}
              </option>
            ))}
          </select>
        </label>
      </div>

      {auditScope === 'assets' ? (
        <AssetAnnualAuditPanel
          assets={state.assets}
          fiscalYearBE={fiscalYearBE}
          organization={organization || 'เทศบาลตำบลฉลอง'}
          department={department || 'กองสวัสดิการสังคม'}
          busy={busy}
          onBatchUpdateCondition={async (assetIds, condition, noteText) => {
            if (onBatchUpdateAssetCondition) {
              await onBatchUpdateAssetCondition(assetIds, condition, noteText);
            }
          }}
          onOpenDocument={onOpenDocument}
          onDraftsChanged={onDraftsChanged}
        />
      ) : (
      <>
      {/* Controls */}
      <div className="inv-card inv-between">
        <div className="inv-row">
          <label className="inv-field" style={{minWidth: 130}}>
            <span>ปีงบประมาณ พ.ศ.</span>
            <select
              value={fiscalYearBE}
              onChange={e => {
                const next = Number(e.target.value);
                setFiscalYearBE(next);
                setCustomStart(`${next - 544}-10-01`);
                setCustomAsOf(`${next - 543}-09-30`);
              }}
            >
              {fiscalYears.map(y => (
                <option key={y} value={y}>
                  พ.ศ. {(y)}
                </option>
              ))}
            </select>
          </label>

          <div className="inv-field">
            <span>งวดตัดพัสดุ (Cut-off Presets)</span>
            <div className="inv-row" style={{flexWrap: 'wrap'}}>
              {(
                [
                  ['Q1', 'ไตรมาส 1 (ต.ค.–ธ.ค.)'],
                  ['Q2', 'ไตรมาส 2 (ม.ค.–มี.ค.)'],
                  ['Q3', 'ไตรมาส 3 (เม.ย.–มิ.ย.)'],
                  ['Q4', 'ไตรมาส 4 (ก.ค.–ก.ย.)'],
                  ['H1', 'ครึ่งปีแรก'],
                  ['H2', 'ครึ่งปีหลัง'],
                  ['FULL_YEAR', 'ทั้งปีงบประมาณ'],
                  ['CUSTOM', 'กำหนดวันที่เอง'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className="inv-tab-btn"
                  aria-pressed={preset === key}
                  onClick={() => setPreset(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {preset === 'CUSTOM' && (
            <div className="inv-row">
              <label className="inv-field">
                <span>ตั้งแต่วันที่</span>
                <input type="date" value={customStart} onChange={e => setCustomStart(e.target.value)} />
              </label>
              <label className="inv-field">
                <span>ถึงวันที่</span>
                <input type="date" value={customAsOf} onChange={e => setCustomAsOf(e.target.value)} />
              </label>
            </div>
          )}
        </div>

        <div style={{display: 'grid', gap: 6}}>
          <label className="inv-inline-check">
            <input
              type="checkbox"
              checked={includeCoverPage}
              onChange={e => setIncludeCoverPage(e.target.checked)}
            />
            แนบใบปะหน้ารายงาน (ระบุปีงบประมาณและช่วงเดือน)
          </label>
          <label className="inv-inline-check">
            <input
              type="checkbox"
              checked={landscapeStockCard}
              onChange={e => setLandscapeStockCard(e.target.checked)}
            />
            พิมพ์บัญชีวัสดุ (INV-02) แนวนอน A4
          </label>
        </div>
      </div>

      {/* Live Accounting Reconciliation Card */}
      <section
        className={summary.allBalanced ? 'inv-reconcile-ok' : 'inv-reconcile-err'}
        aria-label="ตรวจสอบการกระทบยอดบัญชีวัสดุ"
        data-testid="reconciliation-card"
      >
        <div className="inv-between">
          <div>
            <strong style={{fontSize: 15, color: summary.allBalanced ? '#065f46' : '#991b1b'}}>
              {summary.allBalanced ? 'กระทบยอดถูกต้องตรงกัน' : 'พบส่วนต่างในการกระทบยอด'}
            </strong>
            <div style={{fontSize: 12.5, color: '#39554e', marginTop: 2}}>
              งวดที่แสดง: <b>{summary.periodLabel}</b> (ณ วันที่ {periodSpec.asOfDate})
            </div>
          </div>
          <span className={`inv-pill ${summary.allBalanced ? 'inv-pill-ok' : 'inv-pill-danger'}`}>
            มูลค่าคงเหลือจริง (FIFO): {formatBaht(summary.totals.closingAmount)} บาท
          </span>
        </div>

        <div className="inv-grid-4">
          <div className="inv-stat-card">
            <span>ยอดยกมา</span>
            <strong>{formatBaht(summary.totals.openingAmount)} บ.</strong>
            <small>{summary.totals.openingQty} หน่วย</small>
          </div>
          <div className="inv-stat-card">
            <span>+ รับระหว่างงวด</span>
            <strong>{formatBaht(summary.totals.totalInAmount)} บ.</strong>
            <small>{summary.totals.totalInQty} หน่วย</small>
          </div>
          <div className="inv-stat-card">
            <span>− จ่ายระหว่างงวด</span>
            <strong>{formatBaht(summary.totals.totalOutAmount)} บ.</strong>
            <small>{summary.totals.totalOutQty} หน่วย</small>
          </div>
          <div className="inv-stat-card">
            <span>= คงเหลือจริง (FIFO)</span>
            <strong>{formatBaht(summary.totals.closingAmount)} บ.</strong>
            <small>{summary.totals.closingQty} หน่วย</small>
          </div>
        </div>

        <div className="inv-between" style={{fontSize: 12, color: '#36554d', borderTop: '1px solid #cce7db', paddingTop: 8}}>
          <div>
            ทะเบียนครุภัณฑ์ประกอบรายงาน ข้อ 213: <b>{audit213.assets.totalCount}</b> รายการ (มูลค่าทุนรวม{' '}
            <b>{formatBaht(audit213.assets.totalAcquisitionCost)}</b> บาท · ใช้งานได้ {audit213.assets.byCondition.GOOD} · ชำรุด{' '}
            {audit213.assets.byCondition.DAMAGED_REPAIRABLE} · ขอจำหน่าย {audit213.assets.byCondition.UNSERVICEABLE_DISPOSE} · สูญหาย{' '}
            {audit213.assets.byCondition.MISSING})
          </div>
          <div className="inv-row">
            {alreadyCarriedForward ? (
              <>
                <span className="inv-pill inv-pill-ok">ยกยอดไปปี พ.ศ. {fiscalYearBE + 1} แล้ว</span>
                <button
                  type="button"
                  className="inv-btn inv-btn-sm"
                  onClick={() => {
                    const next = fiscalYearBE + 1;
                    setFiscalYearBE(next);
                    setPreset('FULL_YEAR');
                    setCustomAsOf(`${next - 543}-09-30`);
                  }}
                >
                  ดูยอดยกมาปี พ.ศ. {fiscalYearBE + 1} →
                </button>
              </>
            ) : (
              <details
                style={{
                  border: '1px solid rgba(228,228,231,0.9)',
                  borderRadius: 8,
                  padding: '8px 12px',
                  background: '#FAFAFA',
                  minWidth: 300,
                }}
              >
                <summary style={{cursor: 'pointer', fontSize: 12.5, fontWeight: 700, color: '#52525B'}}>
                  ตั้งค่าขั้นสูง: ปิดยอดสิ้นปีงบประมาณ (ใช้เฉพาะปลาย ก.ย. – ต.ค.)
                </summary>
                <div style={{marginTop: 10, display: 'grid', gap: 8}}>
                  {!isFiscalYearEndSeason && (
                    <div
                      style={{
                        fontSize: 12,
                        color: '#991B1B',
                        background: '#FEF2F2',
                        border: '1px solid #FECACA',
                        borderRadius: 6,
                        padding: '6px 8px',
                      }}
                    >
                      คำเตือน: ยังไม่ถึงช่วงสิ้นปีงบประมาณ (ก.ย.–ต.ค.) การปิดงบจะยกยอดไปปี {fiscalYearBE + 1} และย้อนกลับไม่ได้
                    </div>
                  )}
                  <div style={{fontSize: 12, color: '#92400E', fontWeight: 600}}>
                    พิมพ์คำว่า &quot;{rolloverPhrase}&quot; เพื่อปลดล็อกปุ่มปิดงบ:
                  </div>
                  <input
                    type="text"
                    value={rolloverConfirmText}
                    onChange={e => setRolloverConfirmText(e.target.value)}
                    placeholder={rolloverPhrase}
                    aria-label="พิมพ์คำยืนยันปิดยอดสิ้นปีงบประมาณ"
                    style={{
                      padding: '6px 10px',
                      borderRadius: 6,
                      border: '1px solid #FCD34D',
                      background: '#FFFFFF',
                      fontSize: 12.5,
                    }}
                  />
                  <button
                    type="button"
                    className="inv-btn inv-btn-warn inv-btn-sm"
                    disabled={
                      busy ||
                      summary.totals.closingQty <= 0 ||
                      pendingReqsBlockingClose > 0 ||
                      !isRolloverConfirmValid
                    }
                    title={
                      pendingReqsBlockingClose > 0
                        ? `ยังมีใบเบิกปี ${fiscalYearBE} รอเซ็นรับของจริง ${pendingReqsBlockingClose} ใบ กรุณายืนยันตัดสต๊อกหรือยกเลิกก่อนปิดงบ`
                        : ''
                    }
                    onClick={async () => {
                      if (!isRolloverConfirmValid) return;
                      const nextFy = fiscalYearBE + 1;
                      await onCarryForward(fiscalYearBE, nextFy);
                      setRolloverConfirmText('');
                      setFiscalYearBE(nextFy);
                      setPreset('FULL_YEAR');
                      setCustomAsOf(`${nextFy - 543}-09-30`);
                    }}
                  >
                    ยืนยันปิดยอดสิ้นปีงบประมาณ พ.ศ. {fiscalYearBE} (ยกยอดไป พ.ศ. {fiscalYearBE + 1})
                  </button>
                </div>
              </details>
            )}
          </div>
        </div>
      </section>

      {/* Export Center */}
      <section className="inv-card" aria-label="ศูนย์ส่งออกเอกสารบัญชีวัสดุและรายงานตรวจนับ">
        <div className="inv-between" style={{marginBottom: 8}}>
          <h3 style={{margin: 0}}>ศูนย์ส่งออกเอกสารราชการ (PDF พร้อมพิมพ์ &amp; Word .docx แก้ไขได้ · เลขไทย 100%)</h3>
          <button
            type="button"
            className="inv-btn inv-btn-primary inv-btn-sm"
            disabled={busy}
            onClick={() => void onArchiveLocalYear(fiscalYearBE, landscapeStockCard)}
          >
            จัดเก็บแฟ้มพัสดุปีงบ {fiscalYearBE} ลงโฟลเดอร์เครื่อง (Word ครบชุด)
          </button>
        </div>
        <div className="inv-grid-3">
          <div className="inv-card" style={{background: '#f8fbfa', display: 'grid', gap: 8}}>
            <strong>1. บัญชีวัสดุทั้งกอง (INV-02 Binder)</strong>
            <p style={{margin: 0, fontSize: 12, color: '#4c665f'}}>
              พิมพ์บัญชีวัสดุครบทุกรายการเรียงตามลำดับทะเบียน พร้อมหัวตารางซ้ำอัตโนมัติทุกหน้า
            </p>
            <div className="inv-row">
              <button
                type="button"
                className="inv-btn inv-btn-primary inv-btn-sm"
                disabled={busy || state.materials.length === 0}
                onClick={() =>
                  void onExport(
                    'pdf',
                    {
                      kind: 'INV-02',
                      fiscalYearBE,
                      landscape: landscapeStockCard,
                      periodMode: preset,
                      periodStart: periodSpec.periodStart,
                      periodEnd: periodSpec.periodEnd,
                      includeCoverPage,
                    },
                    `บัญชีวัสดุทั้งกอง-${fiscalYearBE}.pdf`,
                  )
                }
              >
                PDF ทั้งกอง
              </button>
              <button
                type="button"
                className="inv-btn inv-btn-sm"
                disabled={busy || state.materials.length === 0}
                onClick={() =>
                  void onExport(
                    'docx',
                    {
                      kind: 'INV-02',
                      fiscalYearBE,
                      landscape: landscapeStockCard,
                      periodMode: preset,
                      periodStart: periodSpec.periodStart,
                      periodEnd: periodSpec.periodEnd,
                      includeCoverPage,
                    },
                    `บัญชีวัสดุทั้งกอง-${fiscalYearBE}.docx`,
                  )
                }
              >
                Word รวมไฟล์
              </button>
              <button
                type="button"
                className="inv-btn inv-btn-sm"
                disabled={busy || state.materials.length === 0}
                onClick={() =>
                  void onExport(
                    'docx',
                    {kind: 'INV-02_ZIP', fiscalYearBE, landscape: landscapeStockCard},
                    `บัญชีวัสดุทั้งกอง-${fiscalYearBE}.zip`,
                  )
                }
              >
                Word ZIP แยกแผ่น
              </button>
            </div>
          </div>

          <div className="inv-card" style={{background: '#f8fbfa', display: 'grid', gap: 8}}>
            <strong>2. รายงานสรุปตัดพัสดุ (INV-04)</strong>
            <p style={{margin: 0, fontSize: 12, color: '#4c665f'}}>
              สรุปยอดยกมา-รับ-จ่าย-คงเหลือ แยกกลุ่มตามหมวดวัสดุราชการ 18 หมวด พร้อมยอดรวม
            </p>
            <div className="inv-row">
              <button
                type="button"
                className="inv-btn inv-btn-primary inv-btn-sm"
                disabled={busy}
                onClick={() =>
                  void onExport(
                    'pdf',
                    {
                      kind: 'INV-04',
                      fiscalYearBE,
                      asOfDate: periodSpec.asOfDate,
                      periodLabel: periodSpec.periodLabel,
                      periodStart: periodSpec.periodStart,
                      periodEnd: periodSpec.periodEnd,
                      periodMode: preset,
                      includeCoverPage,
                    },
                    `รายงานสรุปตัดพัสดุ-${fiscalYearBE}.pdf`,
                  )
                }
              >
                ดาวน์โหลด INV-04 (PDF)
              </button>
              <button
                type="button"
                className="inv-btn inv-btn-sm"
                disabled={busy}
                onClick={() =>
                  void onExport(
                    'docx',
                    {
                      kind: 'INV-04',
                      fiscalYearBE,
                      asOfDate: periodSpec.asOfDate,
                      periodLabel: periodSpec.periodLabel,
                      periodStart: periodSpec.periodStart,
                      periodEnd: periodSpec.periodEnd,
                      periodMode: preset,
                      includeCoverPage,
                    },
                    `รายงานสรุปตัดพัสดุ-${fiscalYearBE}.docx`,
                  )
                }
              >
                Word (.docx)
              </button>
            </div>
          </div>

          <div className="inv-card" style={{background: '#f8fbfa', display: 'grid', gap: 8}}>
            <strong>3. รายงานตรวจสอบพัสดุ ข้อ 213 (INV-05)</strong>
            <p style={{margin: 0, fontSize: 12, color: '#4c665f'}}>
              บันทึกข้อความรายงานผลตรวจสอบพัสดุประจำปี (ตราครุฑ 1.5 ซม.) พร้อมตารางวัสดุ &amp; ครุภัณฑ์
            </p>
            <div className="inv-row">
              <button
                type="button"
                className="inv-btn inv-btn-primary inv-btn-sm"
                disabled={busy}
                onClick={() =>
                  void onExport(
                    'pdf',
                    {kind: 'INV-05', fiscalYearBE, auditDate: `${fiscalYearBE - 543}-09-30`},
                    `รายงานตรวจสอบพัสดุข้อ213-${fiscalYearBE}.pdf`,
                  )
                }
              >
                INV-05 (PDF)
              </button>
              <button
                type="button"
                className="inv-btn inv-btn-sm"
                disabled={busy}
                onClick={() =>
                  void onExport(
                    'docx',
                    {kind: 'INV-05', fiscalYearBE, auditDate: `${fiscalYearBE - 543}-09-30`},
                    `รายงานตรวจสอบพัสดุข้อ213-${fiscalYearBE}.docx`,
                  )
                }
              >
                Word
              </button>
              <button
                type="button"
                className="inv-btn inv-btn-warn inv-btn-sm"
                disabled={busy}
                onClick={() =>
                  void onExport(
                    'pdf',
                    {kind: 'ANNUAL_AUDIT_BINDER', fiscalYearBE, landscape: landscapeStockCard},
                    `ชุดรายงานตรวจนับพัสดุประจำปี-${fiscalYearBE}.pdf`,
                  )
                }
              >
                รวมแฟ้มทั้งชุด PDF
              </button>
              <button
                type="button"
                className="inv-btn inv-btn-sm"
                disabled={busy}
                onClick={() =>
                  void onExport(
                    'docx',
                    {kind: 'ANNUAL_AUDIT_ZIP', fiscalYearBE, landscape: landscapeStockCard},
                    `ชุดรายงานตรวจนับพัสดุประจำปี-${fiscalYearBE}.zip`,
                  )
                }
              >
                ชุด Word ZIP
              </button>
            </div>
          </div>

          <div className="inv-card" style={{background: '#f8fbfa', display: 'grid', gap: 8}}>
            <strong>4. รายงานวัสดุคงเหลือ (แบบ อปท. - วส.)</strong>
            <p style={{margin: 0, fontSize: 12, color: '#4c665f'}}>
              แบบฟอร์มมาตรฐาน อปท. แยกล็อต FIFO พร้อมช่องลงนาม 4 ตำแหน่ง
            </p>
            <div className="inv-row" style={{flexWrap: 'wrap'}}>
              <button
                type="button"
                className="inv-btn inv-btn-primary inv-btn-sm"
                disabled={busy}
                onClick={() =>
                  void onExport(
                    'pdf',
                    {kind: 'OPT_WS_REMAINING', fiscalYearBE, asOfDate: periodSpec.asOfDate},
                    `รายงานวัสดุคงเหลือ-อปท-วส-${fiscalYearBE}.pdf`,
                  )
                }
              >
                แบบ อปท. - วส. (PDF)
              </button>
              <button
                type="button"
                className="inv-btn inv-btn-sm"
                disabled={busy}
                onClick={() =>
                  void onExport(
                    'docx',
                    {kind: 'OPT_WS_REMAINING', fiscalYearBE, asOfDate: periodSpec.asOfDate},
                    `รายงานวัสดุคงเหลือ-อปท-วส-${fiscalYearBE}.docx`,
                  )
                }
              >
                Word (.docx)
              </button>
              {onOpenSettings && (
                <button
                  type="button"
                  className="inv-btn inv-btn-sm"
                  disabled={busy}
                  onClick={onOpenSettings}
                >
                  ตั้งค่าผู้ลงนาม 4 ตำแหน่ง
                </button>
              )}
            </div>
          </div>

          <div className="inv-card" style={{background: '#f8fbfa', display: 'grid', gap: 8}}>
            <strong>5. รวมใบเบิกวัสดุทั้งปี (INV-01 Binder · {fyRequisitionsCount} ใบ)</strong>
            <label className="inv-inline-check" style={{fontSize: 12}}>
              <input
                type="checkbox"
                checked={includePendingInBinder}
                onChange={e => setIncludePendingInBinder(e.target.checked)}
              />
              รวมใบเบิกที่ยังรอเซ็นด้วย (พิมพ์รวบเล่ม / เลือกพิมพ์เฉพาะหน้าได้)
            </label>
            <div className="inv-row">
              <button
                type="button"
                className="inv-btn inv-btn-primary inv-btn-sm"
                disabled={busy || fyRequisitionsCount === 0}
                onClick={() =>
                  void onExport(
                    'pdf',
                    {kind: 'INV-01_BINDER', fiscalYearBE, includePending: includePendingInBinder},
                    `รวมใบเบิกวัสดุ-${fiscalYearBE}.pdf`,
                  )
                }
              >
                PDF รวมใบเบิก
              </button>
              <button
                type="button"
                className="inv-btn inv-btn-sm"
                disabled={busy || fyRequisitionsCount === 0}
                onClick={() =>
                  void onExport(
                    'docx',
                    {kind: 'INV-01_BINDER', fiscalYearBE, includePending: includePendingInBinder},
                    `รวมใบเบิกวัสดุ-${fiscalYearBE}.docx`,
                  )
                }
              >
                Word รวมใบเบิก
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Collapsible PC Shelf Cycle Count (Synced with Mobile /api/inventory/inspect) */}
      {onSubmitCycleCount && cycleRows.length > 0 && (
        <details className="inv-card">
          <summary style={{cursor: 'pointer', fontWeight: 700, fontSize: 14, color: '#05386B'}}>
            ตรวจนับสต๊อกจริงเทียบระบบ (Cycle Count · {cycleRows.length} รายการ)
          </summary>
          <div style={{marginTop: 12, display: 'grid', gap: 10}}>
            <div style={{overflowX: 'auto'}}>
              <table className="inv-table">
                <thead>
                  <tr>
                    <th>รายการพัสดุ</th>
                    <th>ที่เก็บ</th>
                    <th style={{textAlign: 'right'}}>ยอดระบบ</th>
                    <th style={{textAlign: 'center', width: 130}}>นับได้จริง</th>
                    <th style={{textAlign: 'right'}}>ส่วนต่าง</th>
                  </tr>
                </thead>
                <tbody>
                  {cycleRows.map(row => (
                    <tr key={row.materialId}>
                      <td><strong>{row.materialName}</strong></td>
                      <td>{row.storageLocation || '—'}</td>
                      <td style={{textAlign: 'right', fontVariantNumeric: 'tabular-nums'}}>
                        {row.systemQty} {row.unit}
                      </td>
                      <td style={{textAlign: 'center'}}>
                        <input
                          type="number"
                          min={0}
                          step="1"
                          value={row.actualQty}
                          onChange={e =>
                            setCycleCounts(prev => ({
                              ...prev,
                              [row.materialId]: Math.max(0, Number(e.target.value) || 0),
                            }))
                          }
                          style={{width: 88, textAlign: 'center', padding: '4px 6px'}}
                        />
                      </td>
                      <td
                        style={{
                          textAlign: 'right',
                          fontWeight: 700,
                          fontVariantNumeric: 'tabular-nums',
                          color: row.diff === 0 ? '#047857' : row.diff < 0 ? '#be123c' : '#b45309',
                        }}
                      >
                        {row.diff === 0 ? 'ตรงกัน' : row.diff > 0 ? `+${row.diff}` : row.diff}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="inv-row" style={{justifyContent: 'flex-end'}}>
              <button
                type="button"
                className="inv-btn inv-btn-primary inv-btn-sm"
                disabled={busy}
                onClick={() =>
                  void onSubmitCycleCount(
                    cycleRows.map(r => ({
                      materialId: r.materialId,
                      materialName: r.materialName,
                      systemQty: r.systemQty,
                      actualQty: r.actualQty,
                      unit: r.unit,
                    })),
                  )
                }
              >
                บันทึกผลตรวจนับสต๊อก ({cycleRows.length} รายการ)
              </button>
            </div>
          </div>
        </details>
      )}

      {/* Live Cover Page Preview Card */}
      {includeCoverPage && (
        <section
          className="inv-card"
          aria-label="ตัวอย่างใบปะหน้ารายงาน"
          data-testid="live-cover-preview"
          style={{
            border: '2px double #0b4f3d',
            background: '#fbfefd',
            padding: '16px 20px',
            display: 'grid',
            gap: 10,
          }}
        >
          <div style={{textAlign: 'center'}}>
            <div style={{fontSize: 11.5, fontWeight: 700, color: '#0b664b', letterSpacing: 0.4}}>
              ตัวอย่างใบปะหน้ารายงาน (หน้า 1 ก่อนตารางตัดพัสดุ)
            </div>
            <div style={{fontSize: 16.5, fontWeight: 800, color: '#0f172a', marginTop: 4}}>
              รายงานสรุปการรับ-จ่าย และวัสดุคงเหลือ (รายงานตัดพัสดุ)
            </div>
            <div style={{fontSize: 14.5, fontWeight: 700, color: '#1e293b', marginTop: 2}}>
              {resolvedPeriod.uiFiscalYearLabel}
            </div>
            <div style={{fontSize: 14, fontWeight: 700, color: '#0b4f3d'}}>
              {resolvedPeriod.uiPeriodLabel}
            </div>
            <div style={{fontSize: 12.5, color: '#475569'}}>
              {resolvedPeriod.uiDateRangeLabel}
            </div>
          </div>

          <div className="inv-grid-4">
            <div className="inv-stat-card" style={{background: '#ffffff'}}>
              <span>ยอดยกมาต้นงวด</span>
              <strong>{(formatBaht(summary.totals.openingAmount))} บ.</strong>
            </div>
            <div className="inv-stat-card" style={{background: '#ffffff'}}>
              <span>รับเข้าคลังระหว่างงวด</span>
              <strong>{(formatBaht(summary.totals.totalInAmount))} บ.</strong>
            </div>
            <div className="inv-stat-card" style={{background: '#ffffff'}}>
              <span>เบิกจ่ายใช้ไประหว่างงวด</span>
              <strong>{(formatBaht(summary.totals.totalOutAmount))} บ.</strong>
            </div>
            <div className="inv-stat-card" style={{background: '#ecfdf5', borderColor: '#6ee7b7'}}>
              <span>คงเหลือยกไป ณ วันสิ้นงวด</span>
              <strong style={{color: '#065f46'}}>{(formatBaht(summary.totals.closingAmount))} บ.</strong>
            </div>
          </div>
        </section>
      )}

      {/* Preview Table of INV-04 with expandable FIFO split inspection & sticky summary footer */}
      <section className="inv-card" aria-label="ตัวอย่างรายงานสรุปตัดพัสดุแยกหมวด" style={{position: 'relative'}}>
        <div className="inv-between" style={{marginBottom: 8}}>
          <h3 style={{margin: 0}}>สรุปการรับ-จ่าย-คงเหลือวัสดุ แยกหมวด ({summary.items.length} รายการ)</h3>
          <small style={{color: '#4c665f'}}>คลิกแถวรายการเพื่อขยายดูการตัดราคา FIFO แยกรายล็อต</small>
        </div>
        {groupedItems.length === 0 ? (
          <p style={{color: '#5a726c', margin: '10px 0'}}>ยังไม่มีรายการวัสดุในปีงบประมาณ {fiscalYearBE}</p>
        ) : (
          <>
            <div className="inv-table-wrap">
              <table className="inv-table-ui" data-testid="audit-valuation-table">
                <thead>
                  <tr>
                    <th className="inv-center">ลำดับ</th>
                    <th>รายการวัสดุ</th>
                    <th className="inv-center">หน่วย</th>
                    <th className="inv-num">ยอดยกมา (จำนวน / บ.)</th>
                    <th className="inv-num">รับระหว่างงวด (จำนวน / บ.)</th>
                    <th className="inv-num">จ่ายระหว่างงวด (จำนวน / บ.)</th>
                    <th className="inv-num">คงเหลือสิ้นงวด (จำนวน / บ.)</th>
                    <th className="inv-center">กระทบยอด</th>
                  </tr>
                </thead>
                <tbody>
                  {groupedItems.map(group => (
                    <GroupRows
                      key={group.code}
                      group={group}
                      state={state}
                      fiscalYearBE={fiscalYearBE}
                      expandedMaterialId={expandedMaterialId}
                      onToggleExpand={id => setExpandedMaterialId(prev => (prev === id ? null : id))}
                    />
                  ))}
                  <tr style={{background: '#edf6f2', fontWeight: 700}} data-testid="audit-grand-total-row">
                    <td colSpan={3}>รวมทั้งสิ้นทุกหมวด</td>
                    <td className="inv-num">
                      {summary.totals.openingQty} / {formatBaht(summary.totals.openingAmount)}
                    </td>
                    <td className="inv-num">
                      {summary.totals.totalInQty} / {formatBaht(summary.totals.totalInAmount)}
                    </td>
                    <td className="inv-num">
                      {summary.totals.totalOutQty} / {formatBaht(summary.totals.totalOutAmount)}
                    </td>
                    <td className="inv-num">
                      {summary.totals.closingQty} / {formatBaht(summary.totals.closingAmount)}
                    </td>
                    <td className="inv-center">{summary.allBalanced ? 'ตรงกัน' : 'คลาดเคลื่อน'}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Sticky Bottom Summary Footer Bar */}
            <div
              data-testid="audit-sticky-footer"
              style={{
                position: 'sticky',
                bottom: 0,
                zIndex: 10,
                marginTop: 12,
                padding: '10px 14px',
                borderRadius: 10,
                background: '#0f172a',
                color: '#ffffff',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                boxShadow: '0 -4px 16px rgba(15, 23, 42, 0.16)',
                fontSize: 12.5,
              }}
            >
              <strong>สรุปยอดรวมทั้งตาราง</strong>
              <div style={{display: 'flex', flexWrap: 'wrap', gap: 16}}>
                <span>
                  รับเข้าทั้งหมด (รวมยกมา):{' '}
                  <b>
                    {(String(summary.totals.openingQty + summary.totals.totalInQty))} หน่วย ·{' '}
                    {(formatBaht(summary.totals.openingAmount + summary.totals.totalInAmount))} บ.
                  </b>
                </span>
                <span>
                  เบิกจ่ายรวม:{' '}
                  <b style={{color: '#fcd34d'}}>
                    {(String(summary.totals.totalOutQty))} หน่วย ·{' '}
                    {(formatBaht(summary.totals.totalOutAmount))} บ.
                  </b>
                </span>
                <span>
                  คงเหลือสุทธิ:{' '}
                  <b style={{color: '#6ee7b7'}}>
                    {(String(summary.totals.closingQty))} หน่วย ·{' '}
                    {(formatBaht(summary.totals.closingAmount))} บ.
                  </b>
                </span>
              </div>
            </div>
          </>
        )}
      </section>
      </>
      )}
    </div>
  );
}

function GroupRows({
  group,
  state,
  fiscalYearBE,
  expandedMaterialId,
  onToggleExpand,
}: {
  group: {code: string; name: string; items: ReturnType<typeof buildFiscalYearSummary>['items']};
  state: InventoryDomainState;
  fiscalYearBE: number;
  expandedMaterialId: string | null;
  onToggleExpand: (materialId: string) => void;
}) {
  return (
    <>
      <tr style={{background: '#f5f9f7'}}>
        <td colSpan={8}>
          <b>
            หมวด {group.code} : {group.name}
          </b>
        </td>
      </tr>
      {group.items.map(item => {
        const isExpanded = expandedMaterialId === item.materialId;
        const expandedCard = isExpanded
          ? buildMaterialStockCard(state, item.materialId, {fiscalYearBE})
          : null;
        return (
          <FragmentRow
            key={item.materialId}
            item={item}
            isExpanded={isExpanded}
            expandedCard={expandedCard}
            onToggle={() => onToggleExpand(item.materialId)}
          />
        );
      })}
    </>
  );
}

function FragmentRow({
  item,
  isExpanded,
  expandedCard,
  onToggle,
}: {
  item: ReturnType<typeof buildFiscalYearSummary>['items'][number];
  isExpanded: boolean;
  expandedCard: ReturnType<typeof buildMaterialStockCard> | null;
  onToggle: () => void;
}) {
  return (
    <>
      <tr
        onClick={onToggle}
        data-testid={`audit-item-row-${item.materialId}`}
        style={{cursor: 'pointer', background: isExpanded ? '#f0fdf4' : undefined}}
      >
        <td className="inv-center">
          {isExpanded ? '▾ ' : '▸ '}#{item.ledgerSeqNo}
        </td>
        <td>{item.name}</td>
        <td className="inv-center">{item.unit}</td>
        <td className="inv-num">
          {item.openingQty} / {formatBaht(item.openingAmount)}
        </td>
        <td className="inv-num">
          {item.totalInQty} / {formatBaht(item.totalInAmount)}
        </td>
        <td className="inv-num">
          {item.totalOutQty} / {formatBaht(item.totalOutAmount)}
        </td>
        <td className="inv-num">
          <b>
            {item.closingQty} / {formatBaht(item.closingAmount)}
          </b>
        </td>
        <td className="inv-center">
          <span className={`inv-pill ${item.qtyBalanced && item.amountBalanced ? 'inv-pill-ok' : 'inv-pill-danger'}`}>
            {item.qtyBalanced && item.amountBalanced ? 'ตรงกัน' : 'คลาดเคลื่อน'}
          </span>
        </td>
      </tr>
      {isExpanded && expandedCard && (
        <tr data-testid={`audit-expanded-${item.materialId}`}>
          <td colSpan={8} style={{background: '#f8fafc', padding: '10px 14px'}}>
            <div style={{fontSize: 12, fontWeight: 700, color: '#0f172a', marginBottom: 6}}>
              รายละเอียดการรับ-เบิก และแยกตัด Lot ราคา FIFO: {item.name}
            </div>
            {expandedCard.rows.length === 0 ? (
              <div style={{fontSize: 12, color: '#64748b'}}>ยังไม่มีรายการเคลื่อนไหวในปีงบประมาณนี้</div>
            ) : (
              <table className="inv-table-ui" style={{fontSize: 12}}>
                <thead>
                  <tr>
                    <th>วันที่</th>
                    <th>รายการ / เอกสาร</th>
                    <th className="inv-num">ราคา/หน่วย</th>
                    <th className="inv-num">รับ (จำนวน / บ.)</th>
                    <th className="inv-num">เบิก (จำนวน / บ.)</th>
                    <th className="inv-num">คงเหลือหลังเบิก (จำนวน / บ.)</th>
                  </tr>
                </thead>
                <tbody>
                  {expandedCard.rows.map(r => (
                    <tr key={r.id}>
                      <td>{r.entryDateTh}</td>
                      <td>
                        <div>
                          {r.partyDescription}
                          {r.lotSplitLabel && (
                            <span
                              style={{
                                marginLeft: 6,
                                padding: '1px 6px',
                                borderRadius: 999,
                                fontSize: 10.5,
                                fontWeight: 700,
                                background: r.splitIndex === 0 ? '#fef3c7' : '#e0e7ff',
                                color: r.splitIndex === 0 ? '#92400e' : '#3730a3',
                              }}
                            >
                              {r.lotSplitLabel}
                            </span>
                          )}
                        </div>
                        <div style={{fontSize: 11, color: '#64748b'}}>{r.docNo || '-'}</div>
                      </td>
                      <td className="inv-num">{formatBaht(r.unitPrice)}</td>
                      <td className="inv-num" style={{color: r.inQty > 0 ? '#047857' : '#94a3b8'}}>
                        {r.inQty > 0 ? `${r.inQty} / ${formatBaht(r.inAmount)}` : '—'}
                      </td>
                      <td className="inv-num" style={{color: r.outQty > 0 ? '#b45309' : '#94a3b8'}}>
                        {r.outQty > 0 ? `${r.outQty} / ${formatBaht(r.outAmount)}` : '—'}
                      </td>
                      <td className="inv-num">
                        <b>
                          {r.balanceQty} {item.unit} / {formatBaht(r.balanceAmount)}
                        </b>
                      </td>
                    </tr>
                  ))}
                  <tr style={{background: '#edf6f2', fontWeight: 800}}>
                    <td colSpan={3}>สรุปยอดรวมท้ายตาราง</td>
                    <td className="inv-num">
                      {expandedCard.totals.totalInQty} / {formatBaht(expandedCard.totals.totalInAmount)}
                    </td>
                    <td className="inv-num">
                      {expandedCard.totals.totalOutQty} / {formatBaht(expandedCard.totals.totalOutAmount)}
                    </td>
                    <td className="inv-num">
                      {expandedCard.totals.closingQty} {item.unit} / {formatBaht(expandedCard.totals.closingAmount)}
                    </td>
                  </tr>
                </tbody>
              </table>
            )}
          </td>
        </tr>
      )}
    </>
  );
}
