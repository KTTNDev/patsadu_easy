'use client';

import {useEffect, useState} from 'react';
import {
  BriefcaseBusiness,
  CalendarClock,
  FileText,
  FolderOpen,
  Loader2,
  Package,
  Printer,
} from 'lucide-react';
import type {ExecutiveSummaryPayload} from '@/app/api/home/executive-summary/route';

function fmtMoney(n: number): string {
  return n.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2});
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function ExecutiveSummaryPanel() {
  const [data, setData] = useState<ExecutiveSummaryPayload | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch('/api/home/executive-summary', {cache: 'no-store'})
      .then(r => (r.ok ? r.json() : null))
      .then((d: ExecutiveSummaryPayload | null) => {
        if (active) setData(d);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  function printOnePageA4() {
    if (!data) return;
    const win = window.open('', '_blank', 'width=900,height=1000');
    if (!win) return;
    const printedAt = new Intl.DateTimeFormat('th-TH-u-nu-latn', {
      dateStyle: 'long',
      timeStyle: 'short',
      timeZone: 'Asia/Bangkok',
    }).format(new Date(data.generatedAt));

    const statusRows = data.procurement.byStatus
      .map(
        s =>
          `<tr><td>${escapeHtml(s.label)}</td><td style="text-align:right">${s.count} งาน</td><td style="text-align:right">${fmtMoney(s.amount)} บาท</td></tr>`,
      )
      .join('');

    const deadlineRows = data.upcomingDeadlines.length
      ? data.upcomingDeadlines
          .map(
            d =>
              `<tr><td style="white-space:nowrap">${escapeHtml(d.date)}</td><td>${escapeHtml(d.title)}</td><td>${escapeHtml(d.detail)}</td><td style="color:${d.overdue ? '#b91c1c' : '#1e40af'};font-weight:600">${d.overdue ? 'เกินกำหนด' : 'ใกล้ครบกำหนด'}</td></tr>`,
          )
          .join('')
      : `<tr><td colspan="4" style="text-align:center;color:#64748b">ไม่มีรายการใกล้ครบกำหนดในช่วง 14 วันนี้</td></tr>`;

    win.document.write(`<!doctype html>
<html lang="th">
<head>
<meta charset="utf-8" />
<title>รายงานสรุปผู้บริหาร — ${escapeHtml(data.monthLabel)}</title>
<style>
  @page { size: A4 portrait; margin: 16mm; }
  body { font-family: 'Sarabun', 'TH SarabunPSK', 'Segoe UI', sans-serif; color: #0f172a; margin: 0; background: #fff; font-size: 13.5px; line-height: 1.5; }
  h1 { margin: 0; font-size: 20px; }
  h2 { margin: 18px 0 8px; font-size: 15px; border-bottom: 1.5px solid #cbd5e1; padding-bottom: 4px; }
  .head { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 14px; }
  .meta { font-size: 12px; color: #475569; text-align: right; }
  .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 14px; }
  .kpi { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px 12px; }
  .kpi-label { font-size: 11.5px; color: #475569; }
  .kpi-val { font-size: 18px; font-weight: 700; margin-top: 2px; }
  .kpi-sub { font-size: 11px; color: #64748B; }
  table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
  th { background: #f1f5f9; font-weight: 700; }
  .footer { margin-top: 22px; display: flex; justify-content: flex-end; font-size: 12px; color: #475569; }
</style>
</head>
<body>
  <div class="head">
    <div>
      <h1>รายงานสรุปภาพรวมการปฏิบัติงาน (Executive Summary)</h1>
      <div style="font-size:13px;color:#334155">กองสวัสดิการสังคม เทศบาลตำบลฉลอง · ประจำเดือน ${escapeHtml(data.monthLabel)}</div>
    </div>
    <div class="meta">พิมพ์เมื่อ: ${escapeHtml(printedAt)}</div>
  </div>
  <div class="kpis">
    <div class="kpi"><div class="kpi-label">หนังสือราชการทั้งหมด</div><div class="kpi-val">${data.documents.total} ฉบับ</div><div class="kpi-sub">เดือนนี้ ${data.documents.thisMonth} ฉบับ</div></div>
    <div class="kpi"><div class="kpi-label">งานจัดซื้อจัดจ้าง</div><div class="kpi-val">${data.procurement.totalCases} งาน</div><div class="kpi-sub">วงเงิน ${fmtMoney(data.procurement.totalAmount)} บาท</div></div>
    <div class="kpi"><div class="kpi-label">แฟ้มงานสารบรรณ</div><div class="kpi-val">${data.caseFolders.totalFolders} แฟ้ม</div><div class="kpi-sub">${data.caseFolders.totalItems} เอกสารในแฟ้ม</div></div>
    <div class="kpi"><div class="kpi-label">คลังพัสดุ / กฎหมาย</div><div class="kpi-val">${data.inventory.totalItems} / ${data.laws.total}</div><div class="kpi-sub">พัสดุใกล้หมด ${data.inventory.lowStockCount} รายการ</div></div>
  </div>
  <h2>สถานะงานจัดซื้อจัดจ้าง</h2>
  <table><thead><tr><th>ขั้นตอนการดำเนินงาน</th><th style="text-align:right">จำนวนงาน</th><th style="text-align:right">วงเงินรวม</th></tr></thead><tbody>${statusRows}</tbody></table>
  <h2>กำหนดการและเส้นตายที่ต้องติดตาม (14 วัน)</h2>
  <table><thead><tr><th>วันที่</th><th>เรื่อง / โครงการ</th><th>รายละเอียด</th><th>สถานะ</th></tr></thead><tbody>${deadlineRows}</tbody></table>
  <div class="footer">จัดทำโดยระบบ ทำงาน ทำงาน ทำงาน — ระบบงานสารบรรณและคลังพัสดุ</div>
  <script>window.onload=function(){window.print();};</script>
</body>
</html>`);
    win.document.close();
  }

  if (loading) {
    return (
      <section style={{marginBottom: 16, padding: 16, borderRadius: 12, background: '#F2F4F7', border: '1px solid #CBD5E1', display: 'flex', alignItems: 'center', gap: 8, color: '#64748B', fontSize: 13}}>
        <Loader2 size={15} className="spin" />
        กำลังรวบรวมสรุปภาพรวมผู้บริหาร…
      </section>
    );
  }

  if (!data) return null;

  return (
    <section
      aria-label="สรุปภาพรวมสำหรับผู้บริหาร"
      style={{
        marginBottom: 18,
        padding: 16,
        borderRadius: 14,
        background: '#F2F4F7',
        border: '1px solid #CBD5E1',
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap'}}>
        <div>
          <h2 style={{margin: 0, fontSize: 16, fontWeight: 700, color: '#0F172A'}}>
            สรุปภาพรวมสำหรับผู้บริหาร — {data.monthLabel}
          </h2>
          <span style={{fontSize: 12.5, color: '#64748B'}}>
            ภาพรวมเอกสารราชการ จัดซื้อจัดจ้าง แฟ้มงาน และกำหนดการสำคัญแบบเรียลไทม์
          </span>
        </div>
        <button
          type="button"
          className="primary"
          onClick={printOnePageA4}
          style={{display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 14px', fontSize: 13}}
        >
          <Printer size={15} strokeWidth={1.75} />
          พิมพ์สรุปรายงานผู้บริหาร (A4 1 หน้า)
        </button>
      </div>

      <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10}}>
        <div style={{padding: '12px 14px', borderRadius: 10, background: '#FFFFFF', border: '1px solid #E2E8F0'}}>
          <div style={{display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#64748B'}}>
            <FileText size={14} strokeWidth={1.75} style={{color: '#2563EB'}} />
            หนังสือราชการทั้งหมด
          </div>
          <div style={{fontSize: 22, fontWeight: 700, color: '#0F172A', marginTop: 4}}>{data.documents.total} ฉบับ</div>
          <div style={{fontSize: 12, color: '#475569'}}>เดือนนี้ {data.documents.thisMonth} ฉบับ · ตรวจแล้ว {data.documents.reviewed}</div>
        </div>

        <div style={{padding: '12px 14px', borderRadius: 10, background: '#FFFFFF', border: '1px solid #E2E8F0'}}>
          <div style={{display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#64748B'}}>
            <BriefcaseBusiness size={14} strokeWidth={1.75} style={{color: '#059669'}} />
            งานจัดซื้อจัดจ้าง
          </div>
          <div style={{fontSize: 22, fontWeight: 700, color: '#0F172A', marginTop: 4}}>{data.procurement.totalCases} งาน</div>
          <div style={{fontSize: 12, color: '#475569'}}>วงเงินรวม {fmtMoney(data.procurement.totalAmount)} บาท</div>
        </div>

        <div style={{padding: '12px 14px', borderRadius: 10, background: '#FFFFFF', border: '1px solid #E2E8F0'}}>
          <div style={{display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#64748B'}}>
            <FolderOpen size={14} strokeWidth={1.75} style={{color: '#7C3AED'}} />
            แฟ้มงานสารบรรณ
          </div>
          <div style={{fontSize: 22, fontWeight: 700, color: '#0F172A', marginTop: 4}}>{data.caseFolders.totalFolders} แฟ้ม</div>
          <div style={{fontSize: 12, color: '#475569'}}>แฟ้มย่อย {data.caseFolders.subFolders} · เอกสาร {data.caseFolders.totalItems} รายการ</div>
        </div>

        <div style={{padding: '12px 14px', borderRadius: 10, background: '#FFFFFF', border: '1px solid #E2E8F0'}}>
          <div style={{display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#64748B'}}>
            <Package size={14} strokeWidth={1.75} style={{color: '#D97706'}} />
            คลังพัสดุ & คลังกฎหมาย
          </div>
          <div style={{fontSize: 22, fontWeight: 700, color: '#0F172A', marginTop: 4}}>
            {data.inventory.totalItems} / {data.laws.total}
          </div>
          <div style={{fontSize: 12, color: data.inventory.lowStockCount > 0 ? '#B91C1C' : '#475569'}}>
            วัสดุใกล้หมด {data.inventory.lowStockCount} รายการ
          </div>
        </div>
      </div>

      {/* Procurement status breakdown pills */}
      <div style={{display: 'flex', gap: 8, flexWrap: 'wrap'}}>
        {data.procurement.byStatus.map(st => (
          <div
            key={st.status}
            style={{
              padding: '6px 11px',
              borderRadius: 8,
              background: '#FFFFFF',
              border: '1px solid #E2E8F0',
              fontSize: 12,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <span style={{color: '#475569'}}>{st.label}:</span>
            <strong style={{color: '#0F172A'}}>{st.count}</strong>
            <span style={{color: '#64748B'}}>({fmtMoney(st.amount)} บ.)</span>
          </div>
        ))}
      </div>

      {/* Upcoming deadlines */}
      {data.upcomingDeadlines.length > 0 && (
        <div style={{background: '#FFFFFF', borderRadius: 10, border: '1px solid #E2E8F0', padding: '10px 12px'}}>
          <div style={{display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 700, color: '#0F172A', marginBottom: 6}}>
            <CalendarClock size={14} strokeWidth={1.75} style={{color: '#DC2626'}} />
            กำหนดการสำคัญที่ต้องติดตาม (14 วัน)
          </div>
          <div style={{display: 'flex', flexDirection: 'column', gap: 5}}>
            {data.upcomingDeadlines.map((d, i) => (
              <div
                key={`${d.date}-${i}`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  fontSize: 12.5,
                  padding: '5px 8px',
                  borderRadius: 6,
                  background: d.overdue ? '#FEF2F2' : '#F8FAFC',
                }}
              >
                <div style={{minWidth: 0}}>
                  <strong style={{color: '#0F172A'}}>{d.title}</strong>
                  <span style={{color: '#64748B', marginLeft: 8}}>{d.detail}</span>
                </div>
                <span style={{fontWeight: 600, whiteSpace: 'nowrap', color: d.overdue ? '#B91C1C' : '#1D4ED8'}}>
                  {d.date} {d.overdue ? '· เกินกำหนด' : ''}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
