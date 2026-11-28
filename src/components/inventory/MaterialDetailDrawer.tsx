'use client';
import {useMemo, useState} from 'react';
import {Camera, FileDown, FileSpreadsheet, PackagePlus, Printer, ShieldAlert, Trash2, X, ZoomIn} from 'lucide-react';
import {MATERIAL_CATEGORIES} from '@/lib/inventory/catalog/standard-units';
import {getMaterialStockTotals, sortLotsFifo} from '@/lib/inventory/fifo-engine';
import {evaluateMaterialDeletion} from '@/lib/inventory/delete-guard';
import {formatThaiDateTime} from '@/lib/inventory/movement-timeline';
import {buildMaterialStockCard} from '@/lib/inventory/reports';
import type {
  CategoryCode,
  InventoryDomainState,
  MaterialItem,
} from '@/lib/inventory/types';
import {ItemPhotoThumb} from './mobile/components/ItemPhotoThumb';
import {DeleteMaterialConfirmModal} from './modals/DeleteMaterialConfirmModal';

type DrawerTab = 'stock' | 'history' | 'edit';

export interface MaterialUpdatePatch {
  code?: string;
  name?: string;
  categoryCode?: CategoryCode;
  categoryType?: string;
  specification?: string;
  unit?: string;
  storageLocation?: string;
  maxStockQty?: number | null;
  minStockQty?: number;
  photoDriveFileId?: string;
  photoUrl?: string;
}

interface Props {
  material: MaterialItem;
  state: InventoryDomainState;
  variant: 'drawer' | 'sheet';
  busy: boolean;
  onClose: () => void;
  onUpdate: (materialId: string, patch: MaterialUpdatePatch) => Promise<void>;
  onDelete: (materialId: string, confirmationText: string, reason?: string) => Promise<void>;
  onOpenIntake?: (materialId: string) => void;
  onOpenStockCard?: (materialId: string) => void;
  onOpenPrintStockCard?: (materialId: string) => void;
  onDownloadStockCardDocx?: (materialId: string) => Promise<void>;
  onUploadPhoto?: (file: File) => Promise<{fileId: string; previewUrl: string}>;
}

function formatMoney(v: number): string {
  return v.toLocaleString('th-TH', {minimumFractionDigits: 2, maximumFractionDigits: 2});
}

export function MaterialDetailDrawer({
  material,
  state,
  variant,
  busy,
  onClose,
  onUpdate,
  onDelete,
  onOpenIntake,
  onOpenStockCard,
  onOpenPrintStockCard,
  onDownloadStockCardDocx,
  onUploadPhoto,
}: Props) {
  const [activeTab, setActiveTab] = useState<DrawerTab>('stock');
  const [zoomOpen, setZoomOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  // Edit form state
  const [name, setName] = useState(material.name);
  const [code, setCode] = useState(material.code);
  const [categoryCode, setCategoryCode] = useState<CategoryCode>(material.categoryCode);
  const [specification, setSpecification] = useState(material.specification);
  const [unit, setUnit] = useState(material.unit);
  const [storageLocation, setStorageLocation] = useState(material.storageLocation);
  const [minStockQty, setMinStockQty] = useState(String(material.minStockQty));
  const [maxStockQty, setMaxStockQty] = useState(
    material.maxStockQty === null || material.maxStockQty === undefined ? '' : String(material.maxStockQty),
  );
  const [photoDriveFileId, setPhotoDriveFileId] = useState(material.photoDriveFileId);
  const [photoUrl, setPhotoUrl] = useState(material.photoUrl);
  const [uploading, setUploading] = useState(false);
  const [saveError, setSaveError] = useState('');

  const selectedCategory = useMemo(
    () => MATERIAL_CATEGORIES.find(c => c.code === categoryCode) ?? MATERIAL_CATEGORIES[0],
    [categoryCode],
  );

  const totals = useMemo(() => getMaterialStockTotals(state.lots, material.id), [state.lots, material.id]);
  const activeLots = useMemo(
    () => sortLotsFifo(state.lots, material.id).filter(l => l.remainingQty > 0),
    [state.lots, material.id],
  );
  const stockCardView = useMemo(
    () => buildMaterialStockCard(state, material.id),
    [state, material.id],
  );

  const deleteEvaluation = useMemo(
    () => evaluateMaterialDeletion(state, material.id),
    [state, material.id],
  );

  async function handlePhotoPick(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    setSaveError('');
    try {
      let res: {fileId: string; previewUrl: string};
      if (onUploadPhoto) {
        res = await onUploadPhoto(file);
      } else {
        const fd = new FormData();
        fd.append('file', file);
        const r = await fetch('/api/inventory/photos', {method: 'POST', body: fd});
        const data = (await r.json().catch(() => ({}))) as {
          fileId?: string;
          previewUrl?: string;
          error?: string;
        };
        if (!r.ok || !data.fileId || !data.previewUrl) {
          throw new Error(data.error || 'อัปโหลดรูปภาพไม่สำเร็จ');
        }
        res = {fileId: data.fileId, previewUrl: data.previewUrl};
      }
      setPhotoDriveFileId(res.fileId);
      setPhotoUrl(res.previewUrl);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'อัปโหลดรูปภาพไม่สำเร็จ');
    } finally {
      setUploading(false);
    }
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    setSaveError('');
    if (!name.trim()) {
      setSaveError('กรุณาระบุชื่อวัสดุ');
      return;
    }
    if (!unit.trim()) {
      setSaveError('กรุณาระบุหน่วยนับ');
      return;
    }
    try {
      await onUpdate(material.id, {
        code: code.trim(),
        name: name.trim(),
        categoryCode,
        categoryType: selectedCategory.categoryName,
        specification: specification.trim(),
        unit: unit.trim(),
        storageLocation: storageLocation.trim() || 'กองสวัสดิการสังคม',
        minStockQty: Math.max(0, Number(minStockQty) || 0),
        maxStockQty: maxStockQty.trim() === '' ? null : Math.max(0, Number(maxStockQty) || 0),
        photoDriveFileId,
        photoUrl,
      });
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'บันทึกการแก้ไขไม่สำเร็จ');
    }
  }

  const isSheet = variant === 'sheet';

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`รายละเอียดพัสดุ ${material.name}`}
        data-testid="material-detail-drawer"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 1100,
          background: 'rgba(15, 23, 42, 0.48)',
          display: 'flex',
          justifyContent: isSheet ? 'center' : 'flex-end',
          alignItems: isSheet ? 'flex-end' : 'stretch',
        }}
        onClick={e => {
          if (e.target === e.currentTarget && !busy) onClose();
        }}
      >
        <div
          style={{
            width: isSheet ? 'min(480px, 100%)' : 'min(540px, 100%)',
            height: isSheet ? '88vh' : '100vh',
            background: '#ffffff',
            borderRadius: isSheet ? '20px 20px 0 0' : '16px 0 0 16px',
            boxShadow: '-12px 0 40px rgba(15, 23, 42, 0.22)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}
        >
          {/* Header */}
          <div
            style={{
              padding: '14px 16px',
              borderBottom: '1px solid #e2e8f0',
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              background: '#f8fafc',
            }}
          >
            <ItemPhotoThumb
              src={photoUrl}
              alt={material.name}
              categoryCode={material.categoryCode}
              size={44}
            />
            <div style={{flex: 1, minWidth: 0}}>
              <div style={{fontWeight: 800, fontSize: 15, color: '#0f172a', lineHeight: 1.25}}>
                {material.name}
                {material.isArchived && (
                  <span
                    style={{
                      marginLeft: 6,
                      fontSize: 11,
                      padding: '2px 7px',
                      borderRadius: 999,
                      background: '#e2e8f0',
                      color: '#475569',
                    }}
                  >
                    ปิดใช้งานแล้ว
                  </span>
                )}
              </div>
              <div style={{fontSize: 12, color: '#475569', marginTop: 2}}>
                หมวด {(material.categoryCode)} · พร้อมเบิก{' '}
                <b>{(String(totals.availableQty))} {material.unit}</b>
                {totals.reservedQty > 0 && ` (จองรอเซ็น ${(String(totals.reservedQty))})`}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="ปิดรายละเอียดพัสดุ"
              style={{
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                borderRadius: 8,
                padding: 6,
                cursor: 'pointer',
                color: '#334155',
              }}
            >
              <X size={18} />
            </button>
          </div>

          {/* 3-tab bar */}
          <div
            role="tablist"
            aria-label="แท็บรายละเอียดพัสดุ"
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr 1fr',
              gap: 4,
              padding: '8px 12px',
              background: '#f1f5f9',
              borderBottom: '1px solid #e2e8f0',
            }}
          >
            {(
              [
                ['stock', 'สต๊อก & Lot ราคา FIFO'],
                ['history', 'ประวัติเฉพาะชิ้นนี้'],
                ['edit', 'แก้ไข / ลบรายการ'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={activeTab === key}
                onClick={() => setActiveTab(key)}
                style={{
                  border: 'none',
                  borderRadius: 8,
                  padding: '8px 6px',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  background: activeTab === key ? '#ffffff' : 'transparent',
                  color: activeTab === key ? '#0f172a' : '#64748b',
                  boxShadow: activeTab === key ? '0 1px 3px rgba(15,23,42,0.1)' : 'none',
                }}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Body */}
          <div style={{flex: 1, overflowY: 'auto', padding: 16, display: 'flex', flexDirection: 'column', gap: 14}}>
            {activeTab === 'stock' && (
              <>
                {/* Large zoomable photo */}
                <div
                  style={{
                    position: 'relative',
                    borderRadius: 12,
                    overflow: 'hidden',
                    background: '#f1f5f9',
                    border: '1px solid #e2e8f0',
                    minHeight: 160,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {photoUrl ? (
                    <>
                      <img
                        src={photoUrl}
                        alt={material.name}
                        onClick={() => setZoomOpen(true)}
                        style={{
                          width: '100%',
                          maxHeight: 220,
                          objectFit: 'cover',
                          cursor: 'zoom-in',
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => setZoomOpen(true)}
                        aria-label="ขยายรูปภาพ"
                        style={{
                          position: 'absolute',
                          right: 10,
                          bottom: 10,
                          border: 'none',
                          borderRadius: 999,
                          background: 'rgba(15,23,42,0.72)',
                          color: '#ffffff',
                          padding: '5px 10px',
                          fontSize: 11.5,
                          fontWeight: 700,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          cursor: 'pointer',
                        }}
                      >
                        <ZoomIn size={13} /> ขยายรูป
                      </button>
                    </>
                  ) : (
                    <div style={{color: '#94a3b8', fontSize: 13}}>ยังไม่มีรูปภาพอุปกรณ์</div>
                  )}
                </div>

                {/* Active FIFO Lots */}
                <div>
                  <div style={{fontWeight: 800, fontSize: 13, color: '#0f172a', marginBottom: 8}}>
                    ล็อตคงเหลือแบบ FIFO ({(String(activeLots.length))} ล็อต)
                  </div>
                  {activeLots.length === 0 ? (
                    <div style={{fontSize: 12.5, color: '#64748b', padding: 12, background: '#f8fafc', borderRadius: 10}}>
                      ไม่มีล็อตคงเหลือในคลังขณะนี้
                    </div>
                  ) : (
                    <div style={{display: 'grid', gap: 8}}>
                      {activeLots.map(lot => (
                        <div
                          key={lot.id}
                          style={{
                            padding: '10px 12px',
                            borderRadius: 10,
                            border: '1px solid #e2e8f0',
                            background: '#ffffff',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 10,
                          }}
                        >
                          <div>
                            <div style={{fontWeight: 700, fontSize: 13, color: '#0f172a'}}>
                              {lot.referenceDocNo ?(lot.referenceDocNo) : lot.sourceLabel}
                            </div>
                            <div style={{fontSize: 11.5, color: '#64748b'}}>
                              {lot.id} · รับเมื่อ {(lot.receivedDate)} · {formatMoney(lot.unitPrice)} บ./{material.unit}
                            </div>
                          </div>
                          <div style={{textAlign: 'right'}}>
                            <div style={{fontWeight: 800, fontSize: 13.5, color: '#0b664b'}}>
                              {(String(lot.remainingQty))} {material.unit}
                            </div>
                            {lot.reservedQty > 0 && (
                              <div style={{fontSize: 11, color: '#b45309'}}>
                                จองรอเซ็น {(String(lot.reservedQty))}
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Administrative metadata */}
                <div
                  style={{
                    padding: 12,
                    borderRadius: 12,
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: 10,
                    fontSize: 12.5,
                  }}
                >
                  <div>
                    <div style={{color: '#64748b', fontSize: 11}}>ลำดับที่ในเล่ม</div>
                    <b>#{(String(material.ledgerSeqNo))}</b>
                  </div>
                  <div>
                    <div style={{color: '#64748b', fontSize: 11}}>รหัสวัสดุ</div>
                    <b>{material.code || '—'}</b>
                  </div>
                  <div>
                    <div style={{color: '#64748b', fontSize: 11}}>ที่เก็บ</div>
                    <b>{material.storageLocation || 'กองสวัสดิการสังคม'}</b>
                  </div>
                  <div>
                    <div style={{color: '#64748b', fontSize: 11}}>จำนวนอย่างต่ำ / อย่างสูง</div>
                    <b>
                      {(String(material.minStockQty))} /{' '}
                      {material.maxStockQty != null ?(String(material.maxStockQty)) : '—'}
                    </b>
                  </div>
                </div>
              </>
            )}

            {activeTab === 'history' && (
              <>
                <div style={{display: 'flex', flexWrap: 'wrap', gap: 8}}>
                  {onOpenStockCard && (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenStockCard(material.id);
                        onClose();
                      }}
                      style={{
                        flex: 1,
                        border: '1px solid #1d4ed8',
                        background: '#eff6ff',
                        color: '#1d4ed8',
                        borderRadius: 10,
                        padding: '9px 12px',
                        fontSize: 13,
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 6,
                      }}
                    >
                      <FileSpreadsheet size={16} />
                      ดูบัญชีวัสดุ (INV-02)
                    </button>
                  )}

                  {onOpenPrintStockCard && (
                    <button
                      type="button"
                      data-testid="drawer-print-inv02-btn"
                      onClick={() => onOpenPrintStockCard(material.id)}
                      style={{
                        flex: 1,
                        border: '1px solid #1d4ed8',
                        background: '#1d4ed8',
                        color: '#ffffff',
                        borderRadius: 10,
                        padding: '9px 10px',
                        fontSize: 12.5,
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 5,
                      }}
                    >
                      <Printer size={15} />
                      ดู / พิมพ์บัญชีวัสดุ (INV-02)
                    </button>
                  )}

                  {onDownloadStockCardDocx && (
                    <button
                      type="button"
                      data-testid="drawer-docx-inv02-btn"
                      disabled={busy}
                      onClick={() => void onDownloadStockCardDocx(material.id)}
                      style={{
                        border: '1px solid #cbd5e1',
                        background: '#ffffff',
                        color: '#1e293b',
                        borderRadius: 10,
                        padding: '9px 10px',
                        fontSize: 12.5,
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 5,
                      }}
                    >
                      <FileDown size={15} />
                      โหลด Word (.docx)
                    </button>
                  )}
                </div>

                {stockCardView.rows.length === 0 ? (
                  <div style={{textAlign: 'center', color: '#64748b', padding: 24, fontSize: 13}}>
                    ยังไม่มีประวัติการรับเข้าหรือเบิกจ่ายสำหรับวัสดุชิ้นนี้
                  </div>
                ) : (
                  <div style={{overflowX: 'auto'}} data-testid="drawer-valuation-ledger">
                    <table
                      style={{
                        width: '100%',
                        borderCollapse: 'collapse',
                        fontSize: 11.5,
                      }}
                    >
                      <thead>
                        <tr style={{background: '#f1f5f9', borderBottom: '1px solid #cbd5e1'}}>
                          <th style={{padding: '7px 6px', textAlign: 'left'}}>วันที่ / รายการ</th>
                          <th style={{padding: '7px 6px', textAlign: 'right'}}>ราคา/หน่วย</th>
                          <th style={{padding: '7px 6px', textAlign: 'right'}}>รับ (จำนวน/เงิน)</th>
                          <th style={{padding: '7px 6px', textAlign: 'right'}}>เบิก (จำนวน/เงิน)</th>
                          <th style={{padding: '7px 6px', textAlign: 'right'}}>คงเหลือหลังเบิก</th>
                        </tr>
                      </thead>
                      <tbody>
                        {stockCardView.rows.map(row => (
                          <tr key={row.id} style={{borderBottom: '1px solid #e2e8f0'}}>
                            <td style={{padding: '7px 6px', verticalAlign: 'top'}}>
                              <div style={{fontWeight: 700, color: '#0f172a', fontVariantNumeric: 'tabular-nums'}}>
                                {formatThaiDateTime(row.entryDate)} · {row.docNo || '-'}
                              </div>
                              <div style={{color: '#475569', fontSize: 11}}>
                                {row.partyDescription}
                                {row.lotSplitLabel && (
                                  <span
                                    style={{
                                      marginLeft: 5,
                                      padding: '1px 6px',
                                      borderRadius: 999,
                                      fontSize: 10,
                                      fontWeight: 700,
                                      background: row.splitIndex === 0 ? '#fef3c7' : '#e0e7ff',
                                      color: row.splitIndex === 0 ? '#92400e' : '#3730a3',
                                    }}
                                  >
                                    {row.lotSplitLabel}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td style={{padding: '7px 6px', textAlign: 'right', whiteSpace: 'nowrap'}}>
                              {(formatMoney(row.unitPrice))}
                            </td>
                            <td style={{padding: '7px 6px', textAlign: 'right', color: row.inQty > 0 ? '#047857' : '#94a3b8', whiteSpace: 'nowrap'}}>
                              {row.inQty > 0
                                ? `${(String(row.inQty))} / ${(formatMoney(row.inAmount))}`
                                : '—'}
                            </td>
                            <td style={{padding: '7px 6px', textAlign: 'right', color: row.outQty > 0 ? '#b45309' : '#94a3b8', whiteSpace: 'nowrap'}}>
                              {row.outQty > 0
                                ? `${(String(row.outQty))} / ${(formatMoney(row.outAmount))}`
                                : '—'}
                            </td>
                            <td style={{padding: '7px 6px', textAlign: 'right', fontWeight: 800, color: '#0f172a', whiteSpace: 'nowrap'}}>
                              {(String(row.balanceQty))} {material.unit}
                              <div style={{fontSize: 10.5, fontWeight: 600, color: '#047857'}}>
                                {(formatMoney(row.balanceAmount))} บ.
                              </div>
                            </td>
                          </tr>
                        ))}
                        <tr
                          data-testid="drawer-valuation-footer"
                          style={{background: '#edf6f2', fontWeight: 800, borderTop: '2px solid #0b664b'}}
                        >
                          <td colSpan={2} style={{padding: '8px 6px', color: '#0b4f3d'}}>
                            สรุปยอดรวมท้ายตาราง
                          </td>
                          <td style={{padding: '8px 6px', textAlign: 'right', color: '#047857', whiteSpace: 'nowrap'}}>
                            {(String(stockCardView.totals.totalInQty))} /{' '}
                            {(formatMoney(stockCardView.totals.totalInAmount))}
                          </td>
                          <td style={{padding: '8px 6px', textAlign: 'right', color: '#b45309', whiteSpace: 'nowrap'}}>
                            {(String(stockCardView.totals.totalOutQty))} /{' '}
                            {(formatMoney(stockCardView.totals.totalOutAmount))}
                          </td>
                          <td style={{padding: '8px 6px', textAlign: 'right', color: '#0b4f3d', whiteSpace: 'nowrap'}}>
                            {(String(stockCardView.totals.closingQty))} {material.unit}
                            <div style={{fontSize: 10.5}}>
                              {(formatMoney(stockCardView.totals.closingAmount))} บ.
                            </div>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}

            {activeTab === 'edit' && (
              <>
                {onOpenIntake && !material.isArchived && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      onOpenIntake(material.id);
                      onClose();
                    }}
                    style={{
                      border: '1px solid #0b664b',
                      background: '#ecfdf5',
                      color: '#065f46',
                      borderRadius: 10,
                      padding: '10px 12px',
                      fontSize: 13,
                      fontWeight: 800,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                    }}
                  >
                    <PackagePlus size={16} />
                    + รับของเข้าชิ้นนี้
                  </button>
                )}

                <form onSubmit={handleSaveEdit} style={{display: 'grid', gap: 11}}>
                  {saveError && (
                    <div
                      role="alert"
                      style={{
                        padding: '8px 12px',
                        borderRadius: 8,
                        background: '#fee2e2',
                        color: '#991b1b',
                        fontSize: 12.5,
                      }}
                    >
                      {saveError}
                    </div>
                  )}

                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      padding: 10,
                      borderRadius: 10,
                      border: '1.5px dashed #94a3b8',
                      background: '#f8fafc',
                      cursor: 'pointer',
                    }}
                  >
                    <ItemPhotoThumb
                      src={photoUrl}
                      alt={name || material.name}
                      categoryCode={categoryCode}
                      size={48}
                    />
                    <div style={{fontSize: 12.5, color: '#334155', fontWeight: 700}}>
                      <Camera size={14} style={{display: 'inline', marginRight: 5}} />
                      {uploading ? 'กำลังย่อรูปและอัปโหลด…' : 'เลือกรูปจากคลังภาพ / ถ่ายรูปใหม่'}
                    </div>
                    <input
                      type="file"
                      accept="image/*"
                      aria-label="เลือกรูปจากคลังภาพหรือถ่ายรูปใหม่"
                      style={{display: 'none'}}
                      disabled={uploading || busy}
                      onChange={e => {
                        void handlePhotoPick(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>

                  <div style={{display: 'grid', gap: 4}}>
                    <label htmlFor="drawer-mat-name" style={{fontSize: 12, fontWeight: 700}}>ชื่อวัสดุ *</label>
                    <input
                      id="drawer-mat-name"
                      required
                      value={name}
                      onChange={e => setName(e.target.value)}
                      style={{border: '1px solid #cbd5e1', borderRadius: 8, padding: '8px 10px', fontSize: 13.5}}
                    />
                  </div>

                  <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8}}>
                    <div style={{display: 'grid', gap: 4}}>
                      <label htmlFor="drawer-mat-code" style={{fontSize: 12, fontWeight: 700}}>รหัสวัสดุ</label>
                      <input
                        id="drawer-mat-code"
                        value={code}
                        onChange={e => setCode(e.target.value)}
                        style={{border: '1px solid #cbd5e1', borderRadius: 8, padding: '8px 10px', fontSize: 13}}
                      />
                    </div>
                    <div style={{display: 'grid', gap: 4}}>
                      <label htmlFor="drawer-mat-unit" style={{fontSize: 12, fontWeight: 700}}>หน่วยนับ *</label>
                      <input
                        id="drawer-mat-unit"
                        required
                        value={unit}
                        onChange={e => setUnit(e.target.value)}
                        style={{border: '1px solid #cbd5e1', borderRadius: 8, padding: '8px 10px', fontSize: 13}}
                      />
                    </div>
                  </div>

                  <div style={{display: 'grid', gap: 4}}>
                    <label htmlFor="drawer-mat-cat" style={{fontSize: 12, fontWeight: 700}}>หมวดวัสดุ</label>
                    <select
                      id="drawer-mat-cat"
                      value={categoryCode}
                      onChange={e => setCategoryCode(e.target.value as CategoryCode)}
                      style={{border: '1px solid #cbd5e1', borderRadius: 8, padding: '8px 10px', fontSize: 13}}
                    >
                      {MATERIAL_CATEGORIES.map(c => (
                        <option key={c.code} value={c.code}>
                          {c.code} · {c.categoryName}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div style={{display: 'grid', gap: 4}}>
                    <label htmlFor="drawer-mat-spec" style={{fontSize: 12, fontWeight: 700}}>ขนาด / สเปก</label>
                    <input
                      id="drawer-mat-spec"
                      value={specification}
                      onChange={e => setSpecification(e.target.value)}
                      style={{border: '1px solid #cbd5e1', borderRadius: 8, padding: '8px 10px', fontSize: 13}}
                    />
                  </div>

                  <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8}}>
                    <div style={{display: 'grid', gap: 4}}>
                      <label htmlFor="drawer-mat-loc" style={{fontSize: 12, fontWeight: 700}}>ที่เก็บ</label>
                      <input
                        id="drawer-mat-loc"
                        value={storageLocation}
                        onChange={e => setStorageLocation(e.target.value)}
                        style={{border: '1px solid #cbd5e1', borderRadius: 8, padding: '8px 10px', fontSize: 12.5}}
                      />
                    </div>
                    <div style={{display: 'grid', gap: 4}}>
                      <label htmlFor="drawer-mat-min" style={{fontSize: 12, fontWeight: 700}}>อย่างต่ำ</label>
                      <input
                        id="drawer-mat-min"
                        type="number"
                        min={0}
                        value={minStockQty}
                        onChange={e => setMinStockQty(e.target.value)}
                        style={{border: '1px solid #cbd5e1', borderRadius: 8, padding: '8px 10px', fontSize: 12.5}}
                      />
                    </div>
                    <div style={{display: 'grid', gap: 4}}>
                      <label htmlFor="drawer-mat-max" style={{fontSize: 12, fontWeight: 700}}>อย่างสูง</label>
                      <input
                        id="drawer-mat-max"
                        type="number"
                        min={0}
                        value={maxStockQty}
                        onChange={e => setMaxStockQty(e.target.value)}
                        placeholder="—"
                        style={{border: '1px solid #cbd5e1', borderRadius: 8, padding: '8px 10px', fontSize: 12.5}}
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy || uploading}
                    style={{
                      border: 'none',
                      background: '#1d4ed8',
                      color: '#ffffff',
                      borderRadius: 10,
                      padding: '10px 14px',
                      fontSize: 13.5,
                      fontWeight: 800,
                      cursor: busy || uploading ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {busy ? 'กำลังบันทึก…' : 'บันทึกการแก้ไข'}
                  </button>
                </form>

                {/* Danger Zone */}
                <section
                  aria-label="Danger Zone"
                  data-testid="material-danger-zone"
                  style={{
                    marginTop: 12,
                    padding: 14,
                    borderRadius: 12,
                    border: '1.5px solid #fca5a5',
                    background: '#fef2f2',
                    display: 'grid',
                    gap: 8,
                  }}
                >
                  <div style={{display: 'flex', alignItems: 'center', gap: 6, color: '#991b1b', fontWeight: 800, fontSize: 13}}>
                    <ShieldAlert size={16} />
                    Danger Zone — พื้นที่จัดการลบรายการ
                  </div>
                  <div style={{fontSize: 12, color: '#7f1d1d', lineHeight: 1.5}}>
                    {deleteEvaluation.reasonSummary}
                  </div>
                  <button
                    type="button"
                    data-testid="open-delete-confirm-btn"
                    disabled={busy}
                    onClick={() => setConfirmDeleteOpen(true)}
                    style={{
                      border: '1px solid #dc2626',
                      background: '#ffffff',
                      color: '#dc2626',
                      borderRadius: 9,
                      padding: '9px 12px',
                      fontSize: 13,
                      fontWeight: 800,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                    }}
                  >
                    <Trash2 size={15} />
                    ลบรายการพัสดุนี้
                  </button>
                </section>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Lightbox Zoom */}
      {zoomOpen && photoUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="ภาพขยายอุปกรณ์"
          onClick={() => setZoomOpen(false)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 1300,
            background: 'rgba(15,23,42,0.88)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 20,
            cursor: 'zoom-out',
          }}
        >
          <img
            src={photoUrl}
            alt={material.name}
            style={{maxWidth: '92vw', maxHeight: '88vh', borderRadius: 12, objectFit: 'contain'}}
          />
        </div>
      )}

      {/* Two-Step Safe Delete Modal */}
      {confirmDeleteOpen && (
        <DeleteMaterialConfirmModal
          evaluation={deleteEvaluation}
          busy={busy}
          onClose={() => setConfirmDeleteOpen(false)}
          onConfirm={async (confirmationText, reason) => {
            await onDelete(material.id, confirmationText, reason);
            setConfirmDeleteOpen(false);
            onClose();
          }}
        />
      )}
    </>
  );
}
