'use client';
import {useMemo, useState} from 'react';
import {Camera, CheckCircle2, ClipboardCheck, Edit3, FileDown, History, Printer, XCircle} from 'lucide-react';
import type {MobileMaterialSummary} from '@/lib/inventory/mobile-service';
import type {Requisition} from '@/lib/inventory/types';
import {ItemPhotoThumb} from '../components/ItemPhotoThumb';

interface Props {
  requisitions: Requisition[];
  allRequisitions?: Requisition[];
  materials: MobileMaterialSummary[];
  busy: boolean;
  onUploadSignedPhoto: (file: File) => Promise<{fileId: string; previewUrl: string}>;
  onEdit: (req: Requisition) => void;
  onPrintRequisition: (req: Requisition) => void;
  onPrintFiscalYearBinder?: (fiscalYearBE: number, includePending: boolean) => void;
  onDownloadFiscalYearBinderDocx?: (fiscalYearBE: number, includePending: boolean) => Promise<void>;
  onCommit: (requisitionId: string, signedPhotoUrl?: string) => Promise<void>;
  onCancel: (requisitionId: string) => Promise<void>;
}

export function PendingQueueView({
  requisitions,
  allRequisitions = [],
  materials,
  busy,
  onUploadSignedPhoto,
  onEdit,
  onPrintRequisition,
  onPrintFiscalYearBinder,
  onDownloadFiscalYearBinderDocx,
  onCommit,
  onCancel,
}: Props) {
  const [viewMode, setViewMode] = useState<'pending' | 'history'>('pending');
  const [includePendingInBinder, setIncludePendingInBinder] = useState(true);
  const [photosByReq, setPhotosByReq] = useState<Record<string, string>>({});
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const byId = useMemo(() => new Map(materials.map(m => [m.id, m])), [materials]);

  const fiscalYearGroups = useMemo(() => {
    const map = new Map<number, Requisition[]>();
    for (const r of allRequisitions) {
      if (r.status === 'CANCELLED') continue;
      if (!includePendingInBinder && r.status !== 'COMMITTED') continue;
      const arr = map.get(r.fiscalYearBE) ?? [];
      arr.push(r);
      map.set(r.fiscalYearBE, arr);
    }
    return [...map.entries()]
      .sort((a, b) => b[0] - a[0])
      .map(([fy, items]) => {
        const sorted = [...items].sort((a, b) =>
          a.requisitionRunningNo.localeCompare(b.requisitionRunningNo, 'en', {numeric: true}),
        );
        return {
          fiscalYearBE: fy,
          count: sorted.length,
          firstNo: sorted[0]?.requisitionRunningNo ?? '',
          lastNo: sorted.at(-1)?.requisitionRunningNo ?? '',
        };
      });
  }, [allRequisitions, includePendingInBinder]);

  const totalPastCount = allRequisitions.filter(r => r.status !== 'CANCELLED').length;

  const modeSwitcher = (
    <div style={{display: 'flex', gap: 6}}>
      <button
        type="button"
        className={`mi-chip ${viewMode === 'pending' ? 'is-selected' : ''}`}
        style={{flex: 1, justifyContent: 'center'}}
        onClick={() => setViewMode('pending')}
      >
        <ClipboardCheck size={14} />
        รอเซ็น ({requisitions.length})
      </button>
      <button
        type="button"
        className={`mi-chip ${viewMode === 'history' ? 'is-selected' : ''}`}
        style={{flex: 1, justifyContent: 'center'}}
        onClick={() => setViewMode('history')}
      >
        <History size={14} />
        พิมพ์รวมรายปี ({totalPastCount})
      </button>
    </div>
  );

  if (viewMode === 'history') {
    return (
      <div style={{display: 'flex', flexDirection: 'column', gap: 10}} aria-label="รวมใบเบิกย้อนหลังตามปีงบประมาณ">
        {modeSwitcher}
        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            fontSize: '0.76rem',
            fontWeight: 600,
            color: '#475569',
            padding: '0 2px',
          }}
        >
          <input
            type="checkbox"
            checked={includePendingInBinder}
            onChange={e => setIncludePendingInBinder(e.target.checked)}
          />
          รวมใบเบิกที่ยังรอเซ็นด้วย
        </label>

        {fiscalYearGroups.length === 0 ? (
          <div className="mi-empty">
            <History size={24} strokeWidth={1.75} />
            <div>ยังไม่มีใบเบิกในปีงบประมาณ</div>
          </div>
        ) : (
          fiscalYearGroups.map(group => (
            <article key={group.fiscalYearBE} className="mi-list-card" data-binder-fy={group.fiscalYearBE}>
              <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8}}>
                <div>
                  <div className="mi-num" style={{fontWeight: 800, fontSize: '0.94rem', color: '#05386B'}}>
                    รวมใบเบิก ปีงบ {group.fiscalYearBE}
                  </div>
                  <div className="mi-num" style={{fontSize: '0.74rem', color: '#64748b', marginTop: 2}}>
                    {group.count} ใบ (เลขที่ {group.firstNo} – {group.lastNo}) · เลือกพิมพ์เฉพาะหน้าได้
                  </div>
                </div>
                <span className="mi-stock-pill mi-stock-ok mi-num">{group.count} หน้า</span>
              </div>

              <div style={{display: 'grid', gridTemplateColumns: '1fr auto', gap: 8}}>
                <button
                  type="button"
                  className="mi-btn mi-btn-primary"
                  style={{minHeight: 38, fontSize: '0.8rem'}}
                  disabled={busy}
                  onClick={() => onPrintFiscalYearBinder?.(group.fiscalYearBE, includePendingInBinder)}
                >
                  <Printer size={15} />
                  ดู / พิมพ์ A4
                </button>
                {onDownloadFiscalYearBinderDocx && (
                  <button
                    type="button"
                    className="mi-btn"
                    style={{width: 'auto', minHeight: 38, padding: '0 12px', fontSize: '0.78rem'}}
                    aria-label={`โหลด Word รวมใบเบิก ปีงบ ${group.fiscalYearBE}`}
                    disabled={busy}
                    onClick={() =>
                      void onDownloadFiscalYearBinderDocx(group.fiscalYearBE, includePendingInBinder)
                    }
                  >
                    <FileDown size={15} />
                    Word
                  </button>
                )}
              </div>
            </article>
          ))
        )}
      </div>
    );
  }

  if (requisitions.length === 0) {
    return (
      <div style={{display: 'flex', flexDirection: 'column', gap: 10}}>
        {modeSwitcher}
        <div className="mi-empty">
          <ClipboardCheck size={24} strokeWidth={1.75} />
          <div>ไม่มีใบเบิกรอเซ็นรับ</div>
        </div>
      </div>
    );
  }

  return (
    <div style={{display: 'flex', flexDirection: 'column', gap: 10}} aria-label="รายการรอเซ็นรับ">
      {modeSwitcher}
      {requisitions.map(req => {
        const photoUrl = photosByReq[req.id];
        return (
          <article key={req.id} className="mi-list-card" data-pending-req-id={req.id}>
            <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8}}>
              <div>
                <div style={{fontWeight: 800, fontSize: '0.96rem'}}>
                  ใบเบิกที่ {(req.requisitionRunningNo)}/{(String(req.fiscalYearBE))}
                </div>
                <div style={{fontSize: '0.8rem', color: '#475569'}}>
                  ผู้เบิก: {req.requesterName} · {req.requestDate}
                </div>
              </div>
              <span className="mi-stock-pill mi-stock-low">รอเซ็นรับ</span>
            </div>

            <div
              style={{
                background: '#f8fafc',
                borderRadius: 10,
                padding: '8px 10px',
                fontSize: '0.83rem',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              {req.lines.map(line => {
                const mat = byId.get(line.materialId);
                return (
                  <div
                    key={line.id}
                    style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8}}
                  >
                    <div style={{display: 'flex', alignItems: 'center', gap: 8, minWidth: 0}}>
                      <ItemPhotoThumb
                        src={mat?.photoUrl}
                        alt={mat?.name || line.materialId}
                        size={36}
                      />
                      <span style={{overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'}}>
                        {mat?.name || line.materialId}
                      </span>
                    </div>
                    <strong style={{flexShrink: 0}}>
                      {(String(line.requestedQty))} {mat?.unit || 'ชิ้น'}
                    </strong>
                  </div>
                );
              })}
            </div>

            <div style={{display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap'}}>
              <button
                type="button"
                className="mi-btn"
                style={{minHeight: 40, fontSize: '0.78rem', flex: 1}}
                disabled={busy}
                onClick={() => onPrintRequisition(req)}
              >
                <Printer size={15} />
                พิมพ์ใบเบิก
              </button>

              <button
                type="button"
                className="mi-btn"
                aria-label="แก้ไขใบเบิก"
                style={{minHeight: 40, fontSize: '0.78rem', width: 'auto', padding: '0 10px'}}
                disabled={busy}
                onClick={() => onEdit(req)}
              >
                <Edit3 size={15} />
                แก้ไข
              </button>

              <label className="mi-icon-btn" style={{minHeight: 40, padding: '0 10px'}}>
                <Camera size={16} />
                <span>
                  {uploadingId === req.id ? 'กำลังอัปโหลด…' : photoUrl ? 'แนบภาพแล้ว' : 'แนบใบเซ็น'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  aria-label="แนบภาพใบเบิกเซ็นรับจากคลังภาพหรือกล้อง"
                  style={{display: 'none'}}
                  disabled={busy || uploadingId === req.id}
                  onChange={async e => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (!f) return;
                    setUploadingId(req.id);
                    try {
                      const res = await onUploadSignedPhoto(f);
                      setPhotosByReq(prev => ({...prev, [req.id]: res.previewUrl}));
                    } finally {
                      setUploadingId(null);
                    }
                  }}
                />
              </label>
            </div>

            <div style={{display: 'grid', gridTemplateColumns: '1fr auto', gap: 8}}>
              <button
                type="button"
                className="mi-btn mi-btn-success"
                aria-label="ยืนยันเซ็นรับแล้ว (ตัดสต๊อก)"
                disabled={busy}
                onClick={() => void onCommit(req.id, photoUrl)}
              >
                <CheckCircle2 size={16} />
                ตัดสต๊อกแล้ว
              </button>
              <button
                type="button"
                className="mi-btn mi-btn-danger"
                style={{width: 'auto', padding: '0 12px'}}
                disabled={busy}
                onClick={() => void onCancel(req.id)}
              >
                <XCircle size={17} />
                ยกเลิก
              </button>
            </div>
          </article>
        );
      })}
    </div>
  );
}
