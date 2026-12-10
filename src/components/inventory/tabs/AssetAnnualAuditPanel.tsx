'use client';
import {useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  LoaderCircle,
  Search,
  Wrench,
} from 'lucide-react';
import type {SavedDraft} from '@/lib/document';
import type {AssetCondition, AssetItem} from '@/lib/inventory/types';
import {effectiveAssetLocation} from '@/lib/inventory/asset-service';
import {
  assetConditionLabelTh,
  defaultAuditDeadlineISO,
  summarizeAssetsForAnnualAudit,
  type AnnualAssetAuditConfig,
} from '@/lib/inventory/asset-audit-report';
import {procurementFetch, procurementJson} from '@/lib/procurement/storage/client-request';
import {formatBaht} from '../client-api';

interface Props {
  assets: AssetItem[];
  fiscalYearBE: number;
  organization: string;
  department: string;
  busy: boolean;
  onBatchUpdateCondition: (
    assetIds: string[],
    condition: AssetCondition,
    noteText?: string,
  ) => Promise<void>;
  onOpenDocument?: (draft: SavedDraft) => boolean | void;
  onDraftsChanged?: (drafts: SavedDraft[]) => void;
}

const CONDITION_BADGE: Record<AssetCondition, {label: string; bg: string; color: string; dot: string}> = {
  GOOD: {label: 'สภาพดี ใช้งานได้', bg: '#ECFDF5', color: '#047857', dot: '#10B981'},
  DAMAGED_REPAIRABLE: {label: 'ชำรุด (ซ่อมได้)', bg: '#FFFBEB', color: '#B45309', dot: '#F59E0B'},
  UNSERVICEABLE_DISPOSE: {label: 'ชำรุด เสื่อมสภาพ (รอจำหน่าย)', bg: '#FEF2F2', color: '#B91C1C', dot: '#DC2626'},
  MISSING: {label: 'สูญหาย', bg: '#F4F4F5', color: '#52525B', dot: '#71717A'},
};

function fmtShortDateArabic(iso?: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '-';
  const [y, m, d] = iso.split('-').map(Number);
  const months = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  return `${d} ${months[m - 1]} ${y + 543}`;
}

export function AssetAnnualAuditPanel({
  assets,
  fiscalYearBE,
  organization,
  department,
  busy,
  onBatchUpdateCondition,
  onOpenDocument,
  onDraftsChanged,
}: Props) {
  const [cfg, setCfg] = useState<AnnualAssetAuditConfig>({
    fiscalYearBE,
    memoNo: `ภก 52906/`,
    memoDate: `${fiscalYearBE - 543}-10-29`,
    orderNo: `1848/${fiscalYearBE}`,
    orderDate: `${fiscalYearBE - 543}-09-21`,
    deadlineDate: defaultAuditDeadlineISO(fiscalYearBE),
    organizationName: organization || 'เทศบาลตำบลฉลอง',
    divisionName: department || 'กองสวัสดิการสังคม',
    provinceAddress: 'อำเภอเมืองภูเก็ต จังหวัดภูเก็ต',
    chairperson: {fullName: 'นางอรวรรณ สุขเลี้ยง', position: 'หัวหน้าฝ่ายพัฒนาชุมชน'},
    member1: {fullName: 'นางสาวยุวพา ไชยสวัสดิ์', position: 'นักพัฒนาชุมชนปฏิบัติการ'},
    member2: {fullName: 'นายปฐมพงษ์ ไกรสันติ', position: 'นักพัฒนาชุมชนปฏิบัติการ'},
  });

  useEffect(() => {
    setCfg(prev => ({
      ...prev,
      fiscalYearBE,
      memoDate: `${fiscalYearBE - 543}-10-29`,
      orderNo: prev.orderNo.replace(/\/\d{4}$/, `/${fiscalYearBE}`),
      orderDate: `${fiscalYearBE - 543}-09-21`,
      deadlineDate: defaultAuditDeadlineISO(fiscalYearBE),
    }));
    setBatchNote(`ชำรุด (ตรวจสอบพัสดุประจำปีงบประมาณ พ.ศ. ${fiscalYearBE})`);
  }, [fiscalYearBE]);

  const [statusFilter, setStatusFilter] = useState<'ALL' | 'GOOD' | 'DAMAGED' | 'MISSING'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [batchNote, setBatchNote] = useState(`ชำรุด (ตรวจสอบพัสดุประจำปีงบประมาณ พ.ศ. ${fiscalYearBE})`);
  const [generating, setGenerating] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [createdDrafts, setCreatedDrafts] = useState<SavedDraft[]>([]);

  const summary = useMemo(() => summarizeAssetsForAnnualAudit(assets), [assets]);

  const categories = useMemo(
    () => summary.byCategory.map(c => c.category),
    [summary.byCategory],
  );

  const filteredAssets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return summary.allActive.filter(a => {
      if (statusFilter === 'GOOD' && a.condition !== 'GOOD') return false;
      if (statusFilter === 'DAMAGED' && a.condition !== 'DAMAGED_REPAIRABLE' && a.condition !== 'UNSERVICEABLE_DISPOSE') {
        return false;
      }
      if (statusFilter === 'MISSING' && a.condition !== 'MISSING') return false;
      if (categoryFilter !== 'ALL' && (a.categoryCode || 'ครุภัณฑ์อื่น') !== categoryFilter) return false;
      if (q) {
        const hay = [a.assetCode, a.name, a.custodianName, effectiveAssetLocation(a), a.note]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [summary.allActive, statusFilter, categoryFilter, search]);

  async function handleGenerateCore(kind: 'MEMO' | 'REGISTER_GOOD' | 'REGISTER_DAMAGED' | 'ALL_BUNDLE') {
    setGenerating(kind);
    setError('');
    setNotice('');
    try {
      const payloadCfg: AnnualAssetAuditConfig = {...cfg, fiscalYearBE};
      const res = await procurementJson<{ok: boolean; drafts: SavedDraft[]}>(
        '/api/inventory/asset-audit/core-draft',
        {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({kind, config: payloadCfg}),
        },
        'สร้างร่างเอกสารไม่สำเร็จ',
      );
      setCreatedDrafts(res.drafts);
      onDraftsChanged?.(res.drafts);
      if (res.drafts.length === 1 && onOpenDocument) {
        setNotice(`สร้างเอกสาร "${res.drafts[0].subject}" เรียบร้อยแล้ว กำลังเปิดหน้าแก้ไข…`);
        onOpenDocument(res.drafts[0]);
      } else {
        setNotice(`สร้างชุดเอกสารครบ ${res.drafts.length} ฉบับในระบบเรียบร้อยแล้ว — คลิกเปิดแก้ไขหรือส่งออก PDF/Word ด้านล่างได้เลย`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'สร้างเอกสารไม่สำเร็จ');
    } finally {
      setGenerating(null);
    }
  }

  async function handleDownloadExcel() {
    setGenerating('EXCEL');
    setError('');
    setNotice('');
    try {
      const payloadCfg: AnnualAssetAuditConfig = {...cfg, fiscalYearBE};
      const res = await procurementFetch(
        '/api/inventory/asset-audit/excel',
        {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({config: payloadCfg}),
        },
        120000,
      );
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || 'สร้างไฟล์ Excel ไม่สำเร็จ');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `รายงานตรวจสอบครุภัณฑ์ประจำปี_${fiscalYearBE}.xlsx`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      setNotice(`ดาวน์โหลด Excel ครบ 4 ชีต (สรุปยอด / ob ให้คลัง / ชำรุด / ทะเบียนทั้งหมด) เรียบร้อยแล้ว`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'สร้างไฟล์ Excel ไม่สำเร็จ');
    } finally {
      setGenerating(null);
    }
  }

  async function applyBatchCondition(condition: AssetCondition) {
    if (selectedIds.length === 0) return;
    setError('');
    setNotice('');
    try {
      const noteToAdd =
        condition === 'GOOD'
          ? ''
          : batchNote.trim() || `${assetConditionLabelTh(condition)} (ตรวจสอบพัสดุประจำปีงบประมาณ พ.ศ. ${fiscalYearBE})`;
      await onBatchUpdateCondition(selectedIds, condition, noteToAdd);
      setNotice(`อัปเดตสภาพครุภัณฑ์ ${selectedIds.length} รายการเป็น "${assetConditionLabelTh(condition)}" เรียบร้อยแล้ว`);
      setSelectedIds([]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'อัปเดตสภาพครุภัณฑ์ไม่สำเร็จ');
    }
  }

  const allVisibleSelected =
    filteredAssets.length > 0 && filteredAssets.every(a => selectedIds.includes(a.id));

  return (
    <div style={{display: 'grid', gap: 14}}>
      {/* 1. Summary KPI Row */}
      <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 10}}>
        <div className="inv-card" style={{borderLeft: '4px solid #05386B'}}>
          <div style={{fontSize: 12, opacity: 0.72}}>ครุภัณฑ์ตามทะเบียนทั้งหมด</div>
          <div style={{fontSize: 22, fontWeight: 700, fontVariantNumeric: 'tabular-nums', marginTop: 2}}>
            {summary.totalCount.toLocaleString('en-US')} รายการ
          </div>
          <div style={{fontSize: 12.5, opacity: 0.8, fontVariantNumeric: 'tabular-nums'}}>
            มูลค่ารวม {formatBaht(summary.totalValue)} บาท
          </div>
        </div>

        <div className="inv-card" style={{borderLeft: '4px solid #10B981'}}>
          <div style={{fontSize: 12, color: '#047857', fontWeight: 600}}>สภาพดี ใช้งานได้ (ob ให้คลัง)</div>
          <div style={{fontSize: 22, fontWeight: 700, color: '#047857', fontVariantNumeric: 'tabular-nums', marginTop: 2}}>
            {summary.goodCount.toLocaleString('en-US')} รายการ
          </div>
          <div style={{fontSize: 12.5, opacity: 0.8, fontVariantNumeric: 'tabular-nums'}}>
            มูลค่ารวม {formatBaht(summary.goodValue)} บาท
          </div>
        </div>

        <div className="inv-card" style={{borderLeft: '4px solid #DC2626'}}>
          <div style={{fontSize: 12, color: '#B91C1C', fontWeight: 600}}>ชำรุด / รอจำหน่าย (ชีต ชำรุด)</div>
          <div style={{fontSize: 22, fontWeight: 700, color: '#B91C1C', fontVariantNumeric: 'tabular-nums', marginTop: 2}}>
            {summary.damagedCount.toLocaleString('en-US')} รายการ
          </div>
          <div style={{fontSize: 12.5, opacity: 0.8, fontVariantNumeric: 'tabular-nums'}}>
            มูลค่ารวม {formatBaht(summary.damagedValue)} บาท
          </div>
        </div>

        <div className="inv-card" style={{borderLeft: '4px solid #64748B'}}>
          <div style={{fontSize: 12, opacity: 0.75}}>สูญหาย</div>
          <div style={{fontSize: 22, fontWeight: 700, fontVariantNumeric: 'tabular-nums', marginTop: 2}}>
            {summary.missingCount.toLocaleString('en-US')} รายการ
          </div>
          <div style={{fontSize: 12.5, opacity: 0.8, fontVariantNumeric: 'tabular-nums'}}>
            มูลค่ารวม {formatBaht(summary.missingValue)} บาท
          </div>
        </div>
      </div>

      {error && (
        <div className="inv-banner inv-banner-err" role="alert">
          <AlertTriangle size={15} strokeWidth={1.75} style={{marginRight: 6, verticalAlign: -2}} />
          {error}
        </div>
      )}
      {notice && (
        <div className="inv-banner inv-banner-ok" role="status">
          <CheckCircle2 size={15} strokeWidth={1.75} style={{marginRight: 6, verticalAlign: -2}} />
          {notice}
        </div>
      )}

      {/* 2. Annual Audit Report Setup + Document Generation (Core + Multi-Sheet Excel) */}
      <section className="inv-card" style={{display: 'grid', gap: 12}}>
        <div className="inv-between" style={{flexWrap: 'wrap', gap: 8}}>
          <strong style={{fontSize: 15, display: 'inline-flex', alignItems: 'center', gap: 7}}>
            <ClipboardCheck size={17} strokeWidth={1.75} />
            จัดทำรายงานตรวจสอบพัสดุประจำปี พ.ศ. {fiscalYearBE} (บันทึกข้อความ + บัญชี ob ให้คลัง + บัญชีชำรุด)
          </strong>
        </div>

        <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 8}}>
          <label className="inv-field">
            <span>เลขที่บันทึกข้อความ</span>
            <input
              value={cfg.memoNo}
              onChange={e => setCfg(c => ({...c, memoNo: e.target.value}))}
              placeholder="เช่น ภก 52906/1323"
            />
          </label>
          <label className="inv-field">
            <span>วันที่บันทึกข้อความ</span>
            <input
              type="date"
              value={cfg.memoDate}
              onChange={e => setCfg(c => ({...c, memoDate: e.target.value}))}
            />
          </label>
          <label className="inv-field">
            <span>คำสั่งแต่งตั้งคณะกรรมการ ที่</span>
            <input
              value={cfg.orderNo}
              onChange={e => setCfg(c => ({...c, orderNo: e.target.value}))}
              placeholder="เช่น 1848/2569"
            />
          </label>
          <label className="inv-field">
            <span>ลงวันที่คำสั่ง</span>
            <input
              type="date"
              value={cfg.orderDate}
              onChange={e => setCfg(c => ({...c, orderDate: e.target.value}))}
            />
          </label>
          <label className="inv-field">
            <span>กำหนดรายงาน (ภายใน 30 วันทำการ)</span>
            <input
              type="date"
              value={cfg.deadlineDate}
              onChange={e => setCfg(c => ({...c, deadlineDate: e.target.value}))}
            />
          </label>
        </div>

        <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 8}}>
          <div style={{padding: 8, borderRadius: 8, background: 'rgba(15,23,42,0.03)', display: 'grid', gap: 6}}>
            <span style={{fontSize: 12, fontWeight: 700}}>ประธานกรรมการตรวจสอบพัสดุ</span>
            <input
              value={cfg.chairperson.fullName}
              onChange={e => setCfg(c => ({...c, chairperson: {...c.chairperson, fullName: e.target.value}}))}
              placeholder="ชื่อ-สกุล"
            />
            <input
              value={cfg.chairperson.position}
              onChange={e => setCfg(c => ({...c, chairperson: {...c.chairperson, position: e.target.value}}))}
              placeholder="ตำแหน่ง"
            />
          </div>
          <div style={{padding: 8, borderRadius: 8, background: 'rgba(15,23,42,0.03)', display: 'grid', gap: 6}}>
            <span style={{fontSize: 12, fontWeight: 700}}>กรรมการ คนที่ 1</span>
            <input
              value={cfg.member1.fullName}
              onChange={e => setCfg(c => ({...c, member1: {...c.member1, fullName: e.target.value}}))}
              placeholder="ชื่อ-สกุล"
            />
            <input
              value={cfg.member1.position}
              onChange={e => setCfg(c => ({...c, member1: {...c.member1, position: e.target.value}}))}
              placeholder="ตำแหน่ง"
            />
          </div>
          <div style={{padding: 8, borderRadius: 8, background: 'rgba(15,23,42,0.03)', display: 'grid', gap: 6}}>
            <span style={{fontSize: 12, fontWeight: 700}}>กรรมการ คนที่ 2</span>
            <input
              value={cfg.member2.fullName}
              onChange={e => setCfg(c => ({...c, member2: {...c.member2, fullName: e.target.value}}))}
              placeholder="ชื่อ-สกุล"
            />
            <input
              value={cfg.member2.position}
              onChange={e => setCfg(c => ({...c, member2: {...c.member2, position: e.target.value}}))}
              placeholder="ตำแหน่ง"
            />
          </div>
        </div>

        <div className="inv-row" style={{flexWrap: 'wrap', gap: 8}}>
          <button
            type="button"
            className="inv-btn inv-btn-primary"
            disabled={busy || generating !== null}
            onClick={() => void handleGenerateCore('MEMO')}
          >
            {generating === 'MEMO' ? <LoaderCircle size={14} className="spin" /> : <FileText size={14} strokeWidth={1.75} />}
            สร้างบันทึกข้อความรายงานผล (แก้ไข / PDF / Word)
          </button>
          <button
            type="button"
            className="inv-btn"
            disabled={busy || generating !== null}
            onClick={() => void handleGenerateCore('REGISTER_GOOD')}
          >
            {generating === 'REGISTER_GOOD' ? <LoaderCircle size={14} className="spin" /> : <FileText size={14} strokeWidth={1.75} />}
            สร้างบัญชี ob ให้คลัง · A4 แนวนอน ({summary.goodCount})
          </button>
          <button
            type="button"
            className="inv-btn"
            disabled={busy || generating !== null}
            onClick={() => void handleGenerateCore('REGISTER_DAMAGED')}
          >
            {generating === 'REGISTER_DAMAGED' ? <LoaderCircle size={14} className="spin" /> : <Wrench size={14} strokeWidth={1.75} />}
            สร้างบัญชีชำรุด · A4 แนวนอน ({summary.damagedCount})
          </button>
          <button
            type="button"
            className="inv-btn"
            disabled={busy || generating !== null}
            onClick={() => void handleGenerateCore('ALL_BUNDLE')}
          >
            {generating === 'ALL_BUNDLE' ? <LoaderCircle size={14} className="spin" /> : <ClipboardCheck size={14} strokeWidth={1.75} />}
            สร้างเอกสารชุดครบ 3 ฉบับ
          </button>
          <button
            type="button"
            className="inv-btn"
            disabled={busy || generating !== null}
            onClick={() => void handleDownloadExcel()}
            style={{background: '#ECFDF5', borderColor: '#10B981', color: '#065F46', fontWeight: 700}}
          >
            {generating === 'EXCEL' ? <LoaderCircle size={14} className="spin" /> : <FileSpreadsheet size={14} strokeWidth={1.75} />}
            ดาวน์โหลด Excel ครบ 4 ชีต (.xlsx)
          </button>
        </div>

        {createdDrafts.length > 0 && (
          <div style={{display: 'flex', flexWrap: 'wrap', gap: 8, paddingTop: 6, borderTop: '1px solid #E2E8F0'}}>
            {createdDrafts.map(d => (
              <div
                key={d.id}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '6px 10px',
                  borderRadius: 8,
                  background: '#FFFFFF',
                  border: '1px solid #CBD5E1',
                  fontSize: 12.5,
                }}
              >
                <span style={{fontWeight: 600}}>
                  {d.layout === 'asset-register-landscape'
                    ? `${d.subject} (${d.body.includes('เลขรหัสครุภัณฑ์') ? 'บัญชีชำรุด · A4 แนวนอน' : 'ob ให้คลัง · A4 แนวนอน'})`
                    : d.subject}
                </span>
                {onOpenDocument && (
                  <button
                    type="button"
                    className="inv-btn inv-btn-sm inv-btn-primary"
                    onClick={() => onOpenDocument(d)}
                  >
                    <ExternalLink size={12} /> เปิดแก้ไข
                  </button>
                )}
                <a className="inv-btn inv-btn-sm" href={`/api/documents/${encodeURIComponent(d.id)}/pdf`}>
                  <Download size={12} /> PDF
                </a>
                <a className="inv-btn inv-btn-sm" href={`/api/documents/${encodeURIComponent(d.id)}/word`}>
                  <Download size={12} /> Word
                </a>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. Summary Breakdown by Category */}
      <section className="inv-card" style={{display: 'grid', gap: 8}}>
        <strong style={{fontSize: 14}}>สรุปยอดครุภัณฑ์จำแนกตามประเภท</strong>
        <div style={{overflowX: 'auto'}}>
          <table className="inv-table">
            <thead>
              <tr>
                <th>ประเภทครุภัณฑ์</th>
                <th style={{textAlign: 'right'}}>สภาพดี</th>
                <th style={{textAlign: 'right'}}>มูลค่าสภาพดี (บาท)</th>
                <th style={{textAlign: 'right'}}>ชำรุด</th>
                <th style={{textAlign: 'right'}}>มูลค่าชำรุด (บาท)</th>
                <th style={{textAlign: 'right'}}>รวมทั้งหมด</th>
                <th style={{textAlign: 'right'}}>มูลค่ารวม (บาท)</th>
              </tr>
            </thead>
            <tbody style={{fontVariantNumeric: 'tabular-nums'}}>
              {summary.byCategory.map(row => (
                <tr key={row.category}>
                  <td>{row.category}</td>
                  <td style={{textAlign: 'right', color: '#047857', fontWeight: 600}}>{row.goodCount}</td>
                  <td style={{textAlign: 'right'}}>{formatBaht(row.goodValue)}</td>
                  <td style={{textAlign: 'right', color: row.damagedCount > 0 ? '#B91C1C' : undefined, fontWeight: row.damagedCount > 0 ? 700 : 400}}>
                    {row.damagedCount}
                  </td>
                  <td style={{textAlign: 'right'}}>{formatBaht(row.damagedValue)}</td>
                  <td style={{textAlign: 'right', fontWeight: 700}}>{row.totalCount}</td>
                  <td style={{textAlign: 'right', fontWeight: 700}}>{formatBaht(row.totalValue)}</td>
                </tr>
              ))}
              <tr style={{fontWeight: 700, background: 'rgba(15,23,42,0.04)'}}>
                <td>รวมทั้งสิ้น</td>
                <td style={{textAlign: 'right', color: '#047857'}}>{summary.goodCount}</td>
                <td style={{textAlign: 'right'}}>{formatBaht(summary.goodValue)}</td>
                <td style={{textAlign: 'right', color: '#B91C1C'}}>{summary.damagedCount}</td>
                <td style={{textAlign: 'right'}}>{formatBaht(summary.damagedValue)}</td>
                <td style={{textAlign: 'right'}}>{summary.totalCount}</td>
                <td style={{textAlign: 'right'}}>{formatBaht(summary.totalValue)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* 4. Interactive Damage Write-Off & Annual Audit Table */}
      <section className="inv-card" style={{display: 'grid', gap: 10}}>
        <div className="inv-between" style={{flexWrap: 'wrap', gap: 8}}>
          <strong style={{fontSize: 14, display: 'inline-flex', alignItems: 'center', gap: 6}}>
            <Wrench size={15} strokeWidth={1.75} />
            ตรวจสอบสภาพและแทงชำรุดครุภัณฑ์ (เลือกหลายรายการได้)
          </strong>
          <div className="inv-row" style={{flexWrap: 'wrap', gap: 6}}>
            {(
              [
                ['ALL', `ทั้งหมด (${summary.totalCount})`],
                ['GOOD', `สภาพดี (${summary.goodCount})`],
                ['DAMAGED', `ชำรุด (${summary.damagedCount})`],
                ['MISSING', `สูญหาย (${summary.missingCount})`],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                className="inv-tab-btn"
                aria-pressed={statusFilter === k}
                onClick={() => setStatusFilter(k)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="inv-row" style={{flexWrap: 'wrap', gap: 8}}>
          <div style={{position: 'relative', flex: '1 1 220px'}}>
            <Search size={14} strokeWidth={1.75} style={{position: 'absolute', left: 10, top: 10, opacity: 0.55}} />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="ค้นหารหัสครุภัณฑ์ / ชื่อ / ผู้รับผิดชอบ…"
              style={{paddingLeft: 30, width: '100%'}}
            />
          </div>
          <select value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)} style={{minWidth: 190}}>
            <option value="ALL">ทุกประเภทครุภัณฑ์</option>
            {categories.map(cat => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        {selectedIds.length > 0 && (
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              padding: '10px 12px',
              borderRadius: 8,
              background: '#FEF3C7',
              border: '1px solid #FCD34D',
            }}
          >
            <div style={{display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', flex: 1}}>
              <strong style={{fontSize: 13, fontVariantNumeric: 'tabular-nums'}}>
                เลือกแล้ว {selectedIds.length} รายการ
              </strong>
              <input
                value={batchNote}
                onChange={e => setBatchNote(e.target.value)}
                placeholder="หมายเหตุการแทงชำรุด (เช่น ชำรุดปีงบฯ 2569)"
                style={{minWidth: 240, flex: 1}}
              />
            </div>
            <div className="inv-row" style={{gap: 6, flexWrap: 'wrap'}}>
              <button
                type="button"
                className="inv-btn inv-btn-sm"
                disabled={busy}
                onClick={() => void applyBatchCondition('UNSERVICEABLE_DISPOSE')}
                style={{background: '#DC2626', color: '#FFFFFF', borderColor: '#DC2626'}}
              >
                แทงชำรุด (รอจำหน่าย)
              </button>
              <button
                type="button"
                className="inv-btn inv-btn-sm"
                disabled={busy}
                onClick={() => void applyBatchCondition('DAMAGED_REPAIRABLE')}
              >
                ชำรุด (ซ่อมได้)
              </button>
              <button
                type="button"
                className="inv-btn inv-btn-sm"
                disabled={busy}
                onClick={() => void applyBatchCondition('GOOD')}
              >
                ตั้งเป็นสภาพดี
              </button>
              <button
                type="button"
                className="inv-btn inv-btn-sm"
                disabled={busy}
                onClick={() => setSelectedIds([])}
              >
                ยกเลิกเลือก
              </button>
            </div>
          </div>
        )}

        <div style={{overflowX: 'auto', maxHeight: 460}}>
          <table className="inv-table">
            <thead>
              <tr>
                <th style={{width: 34}}>
                  <input
                    type="checkbox"
                    aria-label="เลือกทุกรายการที่แสดง"
                    checked={allVisibleSelected}
                    onChange={e =>
                      setSelectedIds(e.target.checked ? filteredAssets.map(a => a.id) : [])
                    }
                  />
                </th>
                <th>รหัสครุภัณฑ์</th>
                <th>รายการ</th>
                <th>วันที่ได้มา</th>
                <th style={{textAlign: 'right'}}>ราคา (บาท)</th>
                <th>สถานที่ / ผู้ดูแล</th>
                <th>สภาพครุภัณฑ์</th>
              </tr>
            </thead>
            <tbody style={{fontVariantNumeric: 'tabular-nums'}}>
              {filteredAssets.map(a => {
                const badge = CONDITION_BADGE[a.condition] ?? CONDITION_BADGE.GOOD;
                const price = Number(a.acquisitionPrice || a.acquisitionCost || 0);
                return (
                  <tr key={a.id}>
                    <td>
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(a.id)}
                        onChange={e =>
                          setSelectedIds(prev =>
                            e.target.checked ? [...prev, a.id] : prev.filter(id => id !== a.id),
                          )
                        }
                      />
                    </td>
                    <td style={{fontWeight: 600, whiteSpace: 'nowrap'}}>{a.assetCode}</td>
                    <td>
                      <div>{a.name}</div>
                      {a.note && <div style={{fontSize: 11.5, opacity: 0.72}}>{a.note}</div>}
                    </td>
                    <td style={{whiteSpace: 'nowrap'}}>{fmtShortDateArabic(a.acquisitionDate || a.acquiredDate)}</td>
                    <td style={{textAlign: 'right', whiteSpace: 'nowrap'}}>{formatBaht(price)}</td>
                    <td>
                      <div>{effectiveAssetLocation(a)}</div>
                      <div style={{fontSize: 11.5, opacity: 0.72}}>{a.custodianName}</div>
                    </td>
                    <td>
                      <select
                        aria-label={`สภาพครุภัณฑ์ ${a.assetCode}`}
                        disabled={busy}
                        value={a.condition}
                        onChange={e => {
                          const nextCond = e.target.value as AssetCondition;
                          const noteText =
                            nextCond === 'GOOD'
                              ? ''
                              : `ชำรุด (ตรวจสอบพัสดุประจำปีงบประมาณ พ.ศ. ${fiscalYearBE})`;
                          void onBatchUpdateCondition([a.id], nextCond, noteText);
                        }}
                        style={{
                          fontSize: 12,
                          fontWeight: 600,
                          background: badge.bg,
                          color: badge.color,
                          borderColor: badge.dot,
                          borderRadius: 6,
                          padding: '3px 6px',
                        }}
                      >
                        <option value="GOOD">สภาพดี ใช้งานได้</option>
                        <option value="DAMAGED_REPAIRABLE">ชำรุด (ซ่อมได้)</option>
                        <option value="UNSERVICEABLE_DISPOSE">ชำรุด เสื่อมสภาพ (รอจำหน่าย)</option>
                        <option value="MISSING">สูญหาย</option>
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
