'use client';

import {useEffect, useMemo, useState} from 'react';
import {Download, Loader2, PieChart, X} from 'lucide-react';
import {money} from './fields';
import type {BudgetLineSummary} from '@/app/api/procurement/budget-summary/route';

interface BudgetSummaryPayload {
  fiscalYears: number[];
  lines: BudgetLineSummary[];
  unmappedCases: Array<{
    id: string;
    fiscalYearBE: number;
    title: string;
    vendor: string;
    amount: number;
    budgetLabel: string;
  }>;
  error?: string;
}

export function BudgetSummaryCard({onClose}: {onClose: () => void}) {
  const [data, setData] = useState<BudgetSummaryPayload | null>(null);
  const [selectedYear, setSelectedYear] = useState<number | 'ALL'>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/procurement/budget-summary', {cache: 'no-store'})
      .then(r => r.json())
      .then((json: BudgetSummaryPayload) => {
        if (!active) return;
        if (json.error) throw new Error(json.error);
        setData(json);
        if (json.fiscalYears.length > 0) {
          setSelectedYear(json.fiscalYears[0]);
        }
      })
      .catch(e => {
        if (active) setError(e instanceof Error ? e.message : 'โหลดสรุปงบประมาณไม่สำเร็จ');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const visibleLines = useMemo(() => {
    if (!data) return [];
    return selectedYear === 'ALL'
      ? data.lines
      : data.lines.filter(l => l.fiscalYearBE === selectedYear);
  }, [data, selectedYear]);

  const visibleUnmapped = useMemo(() => {
    if (!data) return [];
    return selectedYear === 'ALL'
      ? data.unmappedCases
      : data.unmappedCases.filter(u => u.fiscalYearBE === selectedYear);
  }, [data, selectedYear]);

  const totals = useMemo(() => {
    const net = visibleLines.reduce((s, l) => s + l.netBudget, 0);
    const usedFromLines = visibleLines.reduce((s, l) => s + l.usedAmount, 0);
    const usedUnmapped = visibleUnmapped.reduce((s, u) => s + u.amount, 0);
    const totalUsed = usedFromLines + usedUnmapped;
    const remaining = net - usedFromLines;
    const pct = net > 0 ? Math.round((usedFromLines / net) * 1000) / 10 : 0;
    return {net, usedFromLines, usedUnmapped, totalUsed, remaining, pct};
  }, [visibleLines, visibleUnmapped]);

  function exportCsv() {
    const header = [
      'ปีงบประมาณ',
      'แผนงาน',
      'งาน',
      'หมวดรายจ่าย',
      'ประเภท',
      'ตั้งไว้ (บาท)',
      'โอนเพิ่ม (บาท)',
      'โอนลด (บาท)',
      'งบสุทธิ (บาท)',
      'ใช้ไปแล้ว (บาท)',
      'คงเหลือ (บาท)',
      'ใช้ไป (%)',
      'จำนวนงาน',
    ];
    const rows = visibleLines.map(l => [
      String(l.fiscalYearBE),
      l.planName,
      l.workName,
      l.categoryGroup,
      l.categoryType,
      l.allocatedAmount.toFixed(2),
      l.transferInAmount.toFixed(2),
      l.transferOutAmount.toFixed(2),
      l.netBudget.toFixed(2),
      l.usedAmount.toFixed(2),
      l.remainingAmount.toFixed(2),
      String(l.percentUsed),
      String(l.caseCount),
    ]);
    const csvCell = (v: string) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = '\uFEFF' + [header, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], {type: 'text/csv;charset=utf-8'}));
    const a = document.createElement('a');
    a.href = url;
    a.download = `สรุปงบประมาณจัดซื้อจัดจ้าง-${selectedYear === 'ALL' ? 'ทุกปี' : selectedYear}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <section
      className="pw-card"
      aria-label="สรุปงบประมาณรายโครงการ"
      style={{marginBottom: 14, background: '#F2F4F7', border: '1px solid #CBD5E1'}}
    >
      <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 12}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 8}}>
          <PieChart size={18} strokeWidth={1.75} style={{color: '#1D4ED8'}} />
          <h3 style={{margin: 0, fontSize: 15, fontWeight: 700, color: '#0F172A'}}>
            สรุปงบประมาณจัดซื้อจัดจ้าง (ตั้งงบ / ใช้ไป / คงเหลือ)
          </h3>
        </div>

        <div style={{display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap'}}>
          {data && data.fiscalYears.length > 0 && (
            <select
              aria-label="เลือกปีงบประมาณ"
              value={String(selectedYear)}
              onChange={e => setSelectedYear(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))}
              style={{padding: '5px 10px', borderRadius: 8, border: '1px solid #CBD5E1', background: '#FFFFFF', fontSize: 13}}
            >
              <option value="ALL">ทุกปีงบประมาณ</option>
              {data.fiscalYears.map(y => (
                <option key={y} value={y}>ปีงบประมาณ {y}</option>
              ))}
            </select>
          )}
          <button
            type="button"
            disabled={loading || visibleLines.length === 0}
            onClick={exportCsv}
            style={{display: 'inline-flex', alignItems: 'center', gap: 5, padding: '6px 11px', fontSize: 12.5, fontWeight: 600}}
          >
            <Download size={14} strokeWidth={1.75} />
            ส่งออก CSV ส่งกองคลัง
          </button>
          <button type="button" aria-label="ปิดสรุปงบประมาณ" onClick={onClose} style={{padding: '5px 8px'}}>
            <X size={15} strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {loading && (
        <div style={{display: 'flex', alignItems: 'center', gap: 8, padding: 14, color: '#64748B', fontSize: 13}}>
          <Loader2 size={15} className="spin" />
          กำลังคำนวณยอดงบประมาณ…
        </div>
      )}

      {error && <p className="pw-error" role="alert">{error}</p>}

      {!loading && !error && (
        <>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: 10,
              marginBottom: 12,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            <div style={{padding: '10px 14px', borderRadius: 10, background: '#FFFFFF', border: '1px solid #E2E8F0'}}>
              <div style={{fontSize: 12, color: '#64748B'}}>งบประมาณสุทธิ</div>
              <div style={{fontSize: 18, fontWeight: 700, color: '#0F172A'}}>{money(totals.net)} บาท</div>
            </div>
            <div style={{padding: '10px 14px', borderRadius: 10, background: '#FFFFFF', border: '1px solid #E2E8F0'}}>
              <div style={{fontSize: 12, color: '#64748B'}}>ใช้ไปแล้ว (ในหมวดงบ)</div>
              <div style={{fontSize: 18, fontWeight: 700, color: '#1D4ED8'}}>
                {money(totals.usedFromLines)} บาท <span style={{fontSize: 12, fontWeight: 600}}>({totals.pct}%)</span>
              </div>
            </div>
            <div style={{padding: '10px 14px', borderRadius: 10, background: '#FFFFFF', border: '1px solid #E2E8F0'}}>
              <div style={{fontSize: 12, color: '#64748B'}}>งบประมาณคงเหลือ</div>
              <div style={{fontSize: 18, fontWeight: 700, color: totals.remaining < 0 ? '#DC2626' : '#166534'}}>
                {money(totals.remaining)} บาท
              </div>
            </div>
          </div>

          {visibleLines.length === 0 ? (
            <p className="pw-muted" style={{margin: '6px 0'}}>
              ยังไม่มีรายการงบประมาณในข้อมูลหลัก (เพิ่มได้ที่ปุ่ม “ข้อมูลหลัก → งบประมาณ”)
            </p>
          ) : (
            <div style={{overflowX: 'auto', background: '#FFFFFF', borderRadius: 10, border: '1px solid #E2E8F0'}}>
              <table className="pw-items" style={{fontVariantNumeric: 'tabular-nums', margin: 0}}>
                <thead>
                  <tr>
                    <th>งาน / ประเภทรายจ่าย</th>
                    <th style={{textAlign: 'right'}}>งบสุทธิ</th>
                    <th style={{textAlign: 'right'}}>ใช้ไปแล้ว</th>
                    <th style={{textAlign: 'right'}}>คงเหลือ</th>
                    <th style={{width: 150}}>สัดส่วนการใช้</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleLines.map(l => {
                    const barColor =
                      l.percentUsed >= 95 ? '#DC2626' : l.percentUsed >= 75 ? '#D97706' : '#16A34A';
                    return (
                      <tr key={l.id}>
                        <td>
                          <div style={{fontWeight: 600, color: '#0F172A'}}>
                            {l.categoryType || l.categoryGroup || 'ไม่ระบุประเภท'}
                          </div>
                          <div style={{fontSize: 11.5, color: '#64748B'}}>
                            {[l.planName, l.workName].filter(Boolean).join(' · ')} ({l.caseCount} งาน)
                          </div>
                        </td>
                        <td style={{textAlign: 'right', whiteSpace: 'nowrap'}}>{money(l.netBudget)}</td>
                        <td style={{textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 600, color: '#1D4ED8'}}>
                          {money(l.usedAmount)}
                        </td>
                        <td
                          style={{
                            textAlign: 'right',
                            whiteSpace: 'nowrap',
                            fontWeight: 600,
                            color: l.remainingAmount < 0 ? '#DC2626' : '#166534',
                          }}
                        >
                          {money(l.remainingAmount)}
                        </td>
                        <td>
                          <div style={{display: 'flex', alignItems: 'center', gap: 6}}>
                            <div style={{flex: 1, height: 7, borderRadius: 999, background: '#E2E8F0', overflow: 'hidden'}}>
                              <div
                                style={{
                                  width: `${Math.min(100, Math.max(0, l.percentUsed))}%`,
                                  height: '100%',
                                  background: barColor,
                                }}
                              />
                            </div>
                            <span style={{fontSize: 11.5, fontWeight: 600, minWidth: 42, textAlign: 'right'}}>
                              {l.percentUsed}%
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {visibleUnmapped.length > 0 && (
            <div style={{marginTop: 10, fontSize: 12.5, color: '#475569', fontVariantNumeric: 'tabular-nums'}}>
              หมายเหตุ: มีงานจัดซื้อจัดจ้างอีก <strong>{visibleUnmapped.length} งาน</strong> (ยอดรวม{' '}
              <strong>{money(totals.usedUnmapped)} บาท</strong>) ที่ยังไม่ได้ผูกกับรายการงบประมาณในข้อมูลหลัก
            </div>
          )}
        </>
      )}
    </section>
  );
}
