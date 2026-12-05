'use client';
import {useMemo, useState} from 'react';
import {Camera, CheckCircle2, ClipboardCheck, Edit3, History, Printer, Search, XCircle} from 'lucide-react';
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
  onCommit,
  onCancel,
}: Props) {
  const [viewMode, setViewMode] = useState<'pending' | 'history'>('pending');
  const [historyQuery, setHistoryQuery] = useState('');
  const [photosByReq, setPhotosByReq] = useState<Record<string, string>>({});
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const byId = useMemo(() => new Map(materials.map(m => [m.id, m])), [materials]);

  const committedRequisitions = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    return allRequisitions
      .filter(r => r.status === 'COMMITTED')
      .sort((a, b) =>
        (b.committedDate || b.requestDate).localeCompare(a.committedDate || a.requestDate) ||
        b.requisitionRunningNo.localeCompare(a.requisitionRunningNo),
      )
      .filter(r => {
        if (!q) return true;
        const matNames = r.lines.map(l => byId.get(l.materialId)?.name ?? '').join(' ');
        return `${r.requisitionRunningNo}/${r.fiscalYearBE} ${r.requesterName} ${r.receiverName ?? ''} ${matNames}`
          .toLowerCase()
          .includes(q);
      });
  }, [allRequisitions, historyQuery, byId]);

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
        พิมพ์ย้อนหลัง ({allRequisitions.filter(r => r.status === 'COMMITTED').length})
      </button>
    </div>
  );

  if (viewMode === 'history') {
    return (
      <div style={{display: 'flex', flexDirection: 'column', gap: 10}} aria-label="ประวัติใบเบิกสำหรับพิมพ์ย้อนหลัง">
        {modeSwitcher}
        <div className="mi-search-row">
          <Search size={15} className="mi-search-icon" />
          <input
            type="search"
            className="mi-search-input"
            aria-label="ค้นหาใบเบิกย้อนหลัง"
            placeholder="ค้นหาเลขที่ใบเบิก ชื่อผู้เบิก หรือพัสดุ..."
            value={historyQuery}
            onChange={e => setHistoryQuery(e.target.value)}
          />
        </div>
        {committedRequisitions.length === 0 ? (
          <div className="mi-empty">
            <History size={24} strokeWidth={1.75} />
            <div>ไม่พบประวัติใบเบิก</div>
          </div>
        ) : (
          committedRequisitions.map(req => (
            <article key={req.id} className="mi-list-card" data-history-req-id={req.id}>
              <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8}}>
                <div>
                  <div className="mi-num" style={{fontWeight: 800, fontSize: '0.92rem'}}>
                    ใบเบิกที่ {req.requisitionRunningNo}/{req.fiscalYearBE}
                  </div>
                  <div style={{fontSize: '0.78rem', color: '#475569'}}>
                    {req.requesterName} · {req.committedDate || req.requestDate}
                  </div>
                </div>
                <span className="mi-stock-pill mi-stock-ok">ตัดสต๊อกแล้ว</span>
              </div>

              <div
                style={{
                  background: '#f8fafc',
                  borderRadius: 10,
                  padding: '7px 10px',
                  fontSize: '0.8rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 5,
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
                          size={32}
                        />
                        <span style={{overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'}}>
                          {mat?.name || line.materialId}
                        </span>
                      </div>
                      <strong className="mi-num" style={{flexShrink: 0}}>
                        {line.requestedQty} {mat?.unit || 'ชิ้น'}
                      </strong>
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                className="mi-btn mi-btn-primary"
                style={{minHeight: 38, fontSize: '0.8rem'}}
                disabled={busy}
                onClick={() => onPrintRequisition(req)}
              >
                <Printer size={15} />
                พิมพ์ใบเบิกย้อนหลัง
              </button>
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
