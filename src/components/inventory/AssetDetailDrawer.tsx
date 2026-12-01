'use client';
import {useEffect, useMemo, useState} from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowLeftRight,
  ArrowRight,
  Camera,
  Clock,
  Edit3,
  History,
  Laptop,
  MapPin,
  Printer,
  Trash2,
  User,
  X,
} from 'lucide-react';
import type {AssetConditionStatus, AssetItem, AssetLoan} from '@/lib/inventory/types';
import {ASSET_CATEGORIES, effectiveAssetLocation, mapLegacyConditionToStatus} from '@/lib/inventory/asset-service';
import {DELETE_CONFIRM_KEYWORD} from '@/lib/inventory/delete-guard';
import {toArabicDigits} from '@/lib/inventory/arabic-format';

interface Props {
  asset: AssetItem | null;
  loans: AssetLoan[];
  savedLocations: string[];
  busy: boolean;
  onClose: () => void;
  onUploadPhoto: (file: File) => Promise<{fileId: string; previewUrl: string}>;
  onSaveAsset: (asset: Record<string, unknown>) => Promise<void>;
  onMoveAssetLocation: (input: {
    assetId: string;
    toLocation: string;
    movedBy: string;
    note?: string;
  }) => Promise<void>;
  onDeleteAsset: (input: {
    assetId: string;
    confirmationText: string;
    reason?: string;
  }) => Promise<void>;
  onOpenCreateLoan: () => void;
  onOpenReturnLoan: (loan: AssetLoan) => void;
  onExport: (
    format: 'pdf' | 'docx',
    payload: Record<string, unknown>,
    filename: string,
  ) => Promise<void>;
}

const STATUS_BADGE: Record<string, {label: string; bg: string; color: string; dot: string}> = {
  AVAILABLE: {label: 'พร้อมใช้', bg: '#ECFDF5', color: '#047857', dot: '#10B981'},
  LOANED: {label: 'กำลังถูกยืม', bg: '#FFFBEB', color: '#B45309', dot: '#F59E0B'},
  MAINTENANCE: {label: 'ชำรุด / ซ่อมบำรุง', bg: '#FEF3C7', color: '#92400E', dot: '#D97706'},
  DISPOSED: {label: 'จำหน่าย / สูญหาย', bg: '#F4F4F5', color: '#52525B', dot: '#71717A'},
};

function formatDateTimeArabic(iso?: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return toArabicDigits(iso);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear() + 543;
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return toArabicDigits(`${dd}/${mm}/${yyyy} ${hh}:${min}`);
}

export function AssetDetailDrawer({
  asset,
  loans,
  savedLocations,
  busy,
  onClose,
  onUploadPhoto,
  onSaveAsset,
  onMoveAssetLocation,
  onDeleteAsset,
  onOpenCreateLoan,
  onOpenReturnLoan,
  onExport,
}: Props) {
  const [section, setSection] = useState<'OVERVIEW' | 'MOVE' | 'EDIT' | 'DELETE'>('OVERVIEW');
  const [moveTo, setMoveTo] = useState('');
  const [moveBy, setMoveBy] = useState('เจ้าหน้าที่พัสดุ');
  const [moveNote, setMoveNote] = useState('');

  // Edit form states
  const [editCode, setEditCode] = useState('');
  const [editName, setEditName] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editBrand, setEditBrand] = useState('');
  const [editLoc, setEditLoc] = useState('');
  const [editCustodian, setEditCustodian] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editPrice, setEditPrice] = useState('0');
  const [editStatus, setEditStatus] = useState<AssetConditionStatus>('AVAILABLE');
  const [editNote, setEditNote] = useState('');
  const [editPhotoUrl, setEditPhotoUrl] = useState<string | undefined>(undefined);
  const [editPhotoId, setEditPhotoId] = useState<string | undefined>(undefined);
  const [uploading, setUploading] = useState(false);

  // Safe delete states
  const [confirmText, setConfirmText] = useState('');
  const [deleteReason, setDeleteReason] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!asset) return;
    setSection('OVERVIEW');
    setMoveTo('');
    setMoveBy(asset.custodianName || 'เจ้าหน้าที่พัสดุ');
    setMoveNote('');
    setEditCode(asset.assetCode);
    setEditName(asset.name);
    setEditCategory(asset.categoryCode ?? '');
    setEditBrand(asset.brandModel ?? '');
    setEditLoc(effectiveAssetLocation(asset));
    setEditCustodian(asset.custodianName ?? 'เจ้าหน้าที่พัสดุ');
    setEditDate(asset.acquisitionDate || asset.acquiredDate || new Date().toISOString().slice(0, 10));
    setEditPrice(String(asset.acquisitionPrice ?? asset.acquisitionCost ?? 0));
    setEditStatus(asset.conditionStatus ?? mapLegacyConditionToStatus(asset.condition));
    setEditNote(asset.note ?? '');
    setEditPhotoUrl(asset.photoUrl);
    setEditPhotoId(asset.photoDriveFileId);
    setConfirmText('');
    setDeleteReason('');
    setError('');
  }, [asset]);

  useEffect(() => {
    if (!asset) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [asset, onClose]);

  const assetLoans = useMemo(
    () =>
      asset
        ? loans
            .filter(l => l.assetId === asset.id)
            .sort((a, b) => (b.loanDate || '').localeCompare(a.loanDate || ''))
        : [],
    [loans, asset],
  );
  const activeLoan = useMemo(
    () => assetLoans.find(l => l.status === 'ACTIVE_LOAN' || l.status === 'PENDING_SIGNATURE'),
    [assetLoans],
  );

  if (!asset) return null;

  const location = effectiveAssetLocation(asset);
  const statusKey = activeLoan
    ? 'LOANED'
    : asset.conditionStatus ?? mapLegacyConditionToStatus(asset.condition);
  const badge = STATUS_BADGE[statusKey] ?? STATUS_BADGE.AVAILABLE;
  const price = asset.acquisitionPrice ?? asset.acquisitionCost ?? 0;

  const hasHistory =
    assetLoans.length > 0 || (asset.locationHistory && asset.locationHistory.length > 0);
  const canHardDelete = !activeLoan && !hasHistory;
  const trimmedConfirm = confirmText.trim();
  const isConfirmValid =
    trimmedConfirm === DELETE_CONFIRM_KEYWORD || trimmedConfirm === asset.name.trim();

  async function handlePhotoFile(file: File | null) {
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const uploaded = await onUploadPhoto(file);
      setEditPhotoUrl(uploaded.previewUrl);
      setEditPhotoId(uploaded.fileId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'อัปโหลดรูปภาพไม่สำเร็จ');
    } finally {
      setUploading(false);
    }
  }

  async function submitMove(e: React.FormEvent) {
    e.preventDefault();
    if (!asset || !moveTo.trim()) return;
    setError('');
    try {
      await onMoveAssetLocation({
        assetId: asset.id,
        toLocation: moveTo.trim(),
        movedBy: moveBy.trim() || 'เจ้าหน้าที่พัสดุ',
        note: moveNote.trim() || undefined,
      });
      setSection('OVERVIEW');
      setMoveTo('');
      setMoveNote('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ย้ายที่เก็บไม่สำเร็จ');
    }
  }

  async function submitEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!asset) return;
    setError('');
    try {
      await onSaveAsset({
        id: asset.id,
        assetCode: editCode.trim(),
        name: editName.trim(),
        categoryCode: editCategory.trim(),
        brandModel: editBrand.trim(),
        storageLocation: editLoc.trim(),
        assignedLocation: editLoc.trim(),
        custodianName: editCustodian.trim() || 'เจ้าหน้าที่พัสดุ',
        acquisitionDate: editDate,
        acquiredDate: editDate,
        acquisitionPrice: Math.max(0, Number(editPrice) || 0),
        acquisitionCost: Math.max(0, Number(editPrice) || 0),
        conditionStatus: editStatus,
        note: editNote.trim(),
        photoUrl: editPhotoUrl,
        photoDriveFileId: editPhotoId,
      });
      setSection('OVERVIEW');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกการแก้ไขไม่สำเร็จ');
    }
  }

  async function submitDelete() {
    if (!asset || !isConfirmValid) return;
    setError('');
    try {
      await onDeleteAsset({
        assetId: asset.id,
        confirmationText: trimmedConfirm,
        reason: deleteReason.trim() || undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถลบ/จัดเก็บครุภัณฑ์ได้');
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`รายละเอียดครุภัณฑ์ ${asset.name}`}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 60,
        background: 'rgba(9,9,11,0.32)',
        display: 'flex',
        justifyContent: 'flex-end',
      }}
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        style={{
          width: 'min(480px, 100vw)',
          height: '100%',
          background: '#FFFFFF',
          borderLeft: '1px solid rgba(228,228,231,0.9)',
          boxShadow: '-12px 0 32px rgba(9,9,11,0.08)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '16px 20px 12px',
            borderBottom: '1px solid rgba(228,228,231,0.85)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 12,
          }}
        >
          <div style={{minWidth: 0}}>
            <div style={{fontSize: 12, color: '#71717A', fontWeight: 600, fontVariantNumeric: 'tabular-nums'}}>
              {toArabicDigits(asset.assetCode)}
            </div>
            <h2 style={{margin: '2px 0 0', fontSize: 17, fontWeight: 700, color: '#09090B', lineHeight: 1.3}}>
              {asset.name}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดแถบรายละเอียดครุภัณฑ์"
            style={{
              border: '1px solid rgba(228,228,231,0.9)',
              background: '#FAFAFA',
              borderRadius: 8,
              width: 32,
              height: 32,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              color: '#52525B',
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Sub-nav pills */}
        <div
          style={{
            display: 'flex',
            gap: 6,
            padding: '10px 20px',
            borderBottom: '1px solid rgba(228,228,231,0.75)',
            background: '#FAFAFA',
          }}
        >
          {(
            [
              {id: 'OVERVIEW', label: 'ข้อมูล & ประวัติ'},
              {id: 'MOVE', label: 'ย้ายที่เก็บ'},
              {id: 'EDIT', label: 'แก้ไขข้อมูล'},
              {id: 'DELETE', label: 'ลบ / จัดเก็บ'},
            ] as const
          ).map(item => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSection(item.id);
                setError('');
              }}
              style={{
                padding: '6px 10px',
                borderRadius: 8,
                border: `1px solid ${section === item.id ? (item.id === 'DELETE' ? '#DC2626' : '#0F766E') : 'rgba(228,228,231,0.9)'}`,
                background:
                  section === item.id
                    ? item.id === 'DELETE'
                      ? '#FEF2F2'
                      : '#F0FDFA'
                    : '#FFFFFF',
                color:
                  section === item.id
                    ? item.id === 'DELETE'
                      ? '#DC2626'
                      : '#0F766E'
                    : '#52525B',
                fontSize: 12.5,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* Scrollable Body */}
        <div style={{flex: 1, overflowY: 'auto', padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 16}}>
          {error && (
            <div className="inv-banner inv-banner-err" role="alert">
              {error}
            </div>
          )}

          {section === 'OVERVIEW' && (
            <>
              {/* Hero photo */}
              <div
                style={{
                  position: 'relative',
                  width: '100%',
                  aspectRatio: '16 / 10',
                  borderRadius: 12,
                  overflow: 'hidden',
                  border: '1px solid rgba(228,228,231,0.85)',
                  background: '#F4F4F5',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {asset.photoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={asset.photoUrl}
                    alt={asset.name}
                    style={{width: '100%', height: '100%', objectFit: 'cover'}}
                  />
                ) : (
                  <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, color: '#A1A1AA'}}>
                    <Laptop size={38} strokeWidth={1.3} />
                    <span style={{fontSize: 12.5}}>ยังไม่มีรูปภาพครุภัณฑ์</span>
                  </div>
                )}
                <span
                  style={{
                    position: 'absolute',
                    top: 10,
                    left: 10,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '4px 10px',
                    borderRadius: 999,
                    background: badge.bg,
                    color: badge.color,
                    fontSize: 12,
                    fontWeight: 700,
                  }}
                >
                  <span style={{width: 6, height: 6, borderRadius: '50%', background: badge.dot}} />
                  {badge.label}
                </span>
              </div>

              {/* Location Card */}
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: 10,
                  border: '1px solid rgba(228,228,231,0.85)',
                  background: '#FAFAFA',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <div>
                  <div style={{fontSize: 11.5, color: '#71717A', fontWeight: 600}}>จุดเก็บ / จุดติดตั้งปัจจุบัน</div>
                  <div
                    data-testid="drawer-asset-location"
                    style={{display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 15, fontWeight: 700, color: '#09090B', marginTop: 2}}
                  >
                    <MapPin size={15} color="#0F766E" />
                    {location}
                  </div>
                </div>
                <button
                  type="button"
                  className="inv-btn inv-btn-sm"
                  onClick={() => setSection('MOVE')}
                >
                  <MapPin size={13} /> ย้ายที่เก็บ
                </button>
              </div>

              {/* Metadata Grid */}
              <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10}}>
                <div style={{padding: '10px 12px', borderRadius: 8, border: '1px solid rgba(228,228,231,0.85)'}}>
                  <div style={{fontSize: 11.5, color: '#71717A'}}>ยี่ห้อ / รุ่น</div>
                  <div style={{fontSize: 13.5, fontWeight: 600, color: '#09090B', marginTop: 2}}>
                    {asset.brandModel || '-'}
                  </div>
                </div>
                <div style={{padding: '10px 12px', borderRadius: 8, border: '1px solid rgba(228,228,231,0.85)'}}>
                  <div style={{fontSize: 11.5, color: '#71717A'}}>ผู้รับผิดชอบ</div>
                  <div style={{fontSize: 13.5, fontWeight: 600, color: '#09090B', marginTop: 2}}>
                    {asset.custodianName || '-'}
                  </div>
                </div>
                <div style={{padding: '10px 12px', borderRadius: 8, border: '1px solid rgba(228,228,231,0.85)'}}>
                  <div style={{fontSize: 11.5, color: '#71717A'}}>วันที่ได้มา</div>
                  <div style={{fontSize: 13.5, fontWeight: 600, color: '#09090B', marginTop: 2, fontVariantNumeric: 'tabular-nums'}}>
                    {toArabicDigits(asset.acquisitionDate || asset.acquiredDate || '-')}
                  </div>
                </div>
                <div style={{padding: '10px 12px', borderRadius: 8, border: '1px solid rgba(228,228,231,0.85)'}}>
                  <div style={{fontSize: 11.5, color: '#71717A'}}>ราคาทุน</div>
                  <div style={{fontSize: 13.5, fontWeight: 700, color: '#09090B', marginTop: 2, fontVariantNumeric: 'tabular-nums'}}>
                    {toArabicDigits(price.toLocaleString('en-US'))} บาท
                  </div>
                </div>
              </div>

              {/* Active Loan / Loan CTA */}
              <div style={{display: 'flex', gap: 8, flexWrap: 'wrap'}}>
                {activeLoan ? (
                  <>
                    <button
                      type="button"
                      className="inv-btn inv-btn-primary inv-btn-sm"
                      disabled={busy}
                      onClick={() => onOpenReturnLoan(activeLoan)}
                    >
                      <ArrowLeftRight size={14} /> รับคืนจาก {activeLoan.borrowerName}
                    </button>
                    <button
                      type="button"
                      className="inv-btn inv-btn-sm"
                      disabled={busy}
                      onClick={() =>
                        void onExport(
                          'pdf',
                          {kind: 'INV-03', loanId: activeLoan.id},
                          `ใบยืมครุภัณฑ์-${activeLoan.loanRunningNo}-${activeLoan.fiscalYearBE}.pdf`,
                        )
                      }
                    >
                      <Printer size={14} /> พิมพ์ INV-03 (PDF)
                    </button>
                    <button
                      type="button"
                      className="inv-btn inv-btn-sm"
                      disabled={busy}
                      onClick={() =>
                        void onExport(
                          'docx',
                          {kind: 'INV-03', loanId: activeLoan.id},
                          `ใบยืมครุภัณฑ์-${activeLoan.loanRunningNo}-${activeLoan.fiscalYearBE}.docx`,
                        )
                      }
                    >
                      Word
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="inv-btn inv-btn-primary inv-btn-sm"
                    disabled={busy}
                    onClick={onOpenCreateLoan}
                  >
                    <ArrowLeftRight size={14} /> สร้างใบยืม (INV-03)
                  </button>
                )}
              </div>

              {/* Location History Timeline */}
              <div>
                <div style={{display: 'flex', alignItems: 'center', gap: 6, fontSize: 13.5, fontWeight: 700, color: '#09090B', marginBottom: 8}}>
                  <History size={15} color="#0F766E" />
                  ประวัติการย้ายที่เก็บ ({toArabicDigits(asset.locationHistory?.length ?? 0)})
                </div>
                {!asset.locationHistory || asset.locationHistory.length === 0 ? (
                  <div style={{padding: 12, borderRadius: 8, border: '1px dashed #D4D4D8', fontSize: 12.5, color: '#71717A'}}>
                    ยังไม่มีประวัติการย้ายที่เก็บ
                  </div>
                ) : (
                  <div data-testid="drawer-location-timeline" style={{display: 'flex', flexDirection: 'column', gap: 8}}>
                    {asset.locationHistory.map(log => (
                      <div
                        key={log.id}
                        style={{
                          padding: '10px 12px',
                          borderRadius: 8,
                          border: '1px solid rgba(228,228,231,0.85)',
                          background: '#FFFFFF',
                        }}
                      >
                        <div style={{display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 700, color: '#09090B'}}>
                          <span style={{color: '#52525B'}}>{log.fromLocation}</span>
                          <ArrowRight size={13} color="#0F766E" />
                          <span style={{color: '#0F766E'}}>{log.toLocation}</span>
                        </div>
                        <div style={{display: 'flex', gap: 12, marginTop: 4, fontSize: 11.5, color: '#71717A', fontVariantNumeric: 'tabular-nums'}}>
                          <span style={{display: 'inline-flex', alignItems: 'center', gap: 4}}>
                            <Clock size={11} /> {formatDateTimeArabic(log.movedAt)}
                          </span>
                          <span style={{display: 'inline-flex', alignItems: 'center', gap: 4}}>
                            <User size={11} /> {log.movedBy}
                          </span>
                        </div>
                        {log.note && (
                          <div style={{fontSize: 12, color: '#52525B', marginTop: 4}}>หมายเหตุ: {log.note}</div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Loan History */}
              <div>
                <div style={{fontSize: 13.5, fontWeight: 700, color: '#09090B', marginBottom: 8}}>
                  ประวัติการยืม-คืน ({toArabicDigits(assetLoans.length)})
                </div>
                {assetLoans.length === 0 ? (
                  <div style={{padding: 12, borderRadius: 8, border: '1px dashed #D4D4D8', fontSize: 12.5, color: '#71717A'}}>
                    ยังไม่มีประวัติการยืม-คืน
                  </div>
                ) : (
                  <div style={{display: 'flex', flexDirection: 'column', gap: 8}}>
                    {assetLoans.map(loan => (
                      <div
                        key={loan.id}
                        style={{
                          padding: '10px 12px',
                          borderRadius: 8,
                          border: '1px solid rgba(228,228,231,0.85)',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        <div>
                          <div style={{fontSize: 13, fontWeight: 700, color: '#09090B'}}>
                            ยค. {toArabicDigits(loan.loanRunningNo)}/{toArabicDigits(loan.fiscalYearBE)} · {loan.borrowerName}
                          </div>
                          <div style={{fontSize: 12, color: '#71717A', fontVariantNumeric: 'tabular-nums'}}>
                            {toArabicDigits(loan.loanDate)} → {toArabicDigits(loan.actualReturnDate ?? loan.dueReturnDate)}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="inv-btn inv-btn-sm"
                          onClick={() =>
                            void onExport(
                              'pdf',
                              {kind: 'INV-03', loanId: loan.id},
                              `ใบยืมครุภัณฑ์-${loan.loanRunningNo}-${loan.fiscalYearBE}.pdf`,
                            )
                          }
                        >
                          <Printer size={12} /> INV-03
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {section === 'MOVE' && (
            <form onSubmit={submitMove} style={{display: 'flex', flexDirection: 'column', gap: 12}}>
              <div style={{padding: '10px 12px', borderRadius: 8, background: '#FAFAFA', border: '1px solid rgba(228,228,231,0.85)'}}>
                <div style={{fontSize: 11.5, color: '#71717A'}}>ตำแหน่งเก็บปัจจุบัน</div>
                <div style={{fontSize: 14, fontWeight: 700, color: '#09090B', marginTop: 2}}>{location}</div>
              </div>

              <label className="inv-field">
                <span>ย้ายไปที่เก็บ / ห้องปลายทาง *</span>
                <input
                  required
                  value={moveTo}
                  onChange={e => setMoveTo(e.target.value)}
                  placeholder="เช่น ห้องประชุม, ห้องธุรการ, อาคาร 2"
                />
              </label>

              {savedLocations.length > 0 && (
                <div style={{display: 'flex', flexWrap: 'wrap', gap: 6}}>
                  {savedLocations
                    .filter(loc => loc !== location)
                    .map(loc => (
                      <button
                        key={loc}
                        type="button"
                        onClick={() => setMoveTo(loc)}
                        style={{
                          padding: '4px 10px',
                          borderRadius: 999,
                          border: `1px solid ${moveTo === loc ? '#0F766E' : 'rgba(228,228,231,0.9)'}`,
                          background: moveTo === loc ? '#F0FDFA' : '#FFFFFF',
                          color: moveTo === loc ? '#0F766E' : '#52525B',
                          fontSize: 12,
                          cursor: 'pointer',
                        }}
                      >
                        {loc}
                      </button>
                    ))}
                </div>
              )}

              <label className="inv-field">
                <span>ผู้ดำเนินการย้าย *</span>
                <input
                  required
                  value={moveBy}
                  onChange={e => setMoveBy(e.target.value)}
                />
              </label>

              <label className="inv-field">
                <span>หมายเหตุการย้าย</span>
                <input
                  value={moveNote}
                  onChange={e => setMoveNote(e.target.value)}
                  placeholder="เช่น ย้ายเพื่อใช้งานประชุมสภา"
                />
              </label>

              <div style={{display: 'flex', gap: 8, justifyContent: 'flex-end'}}>
                <button type="button" className="inv-btn" onClick={() => setSection('OVERVIEW')}>
                  ยกเลิก
                </button>
                <button type="submit" className="inv-btn inv-btn-primary" disabled={busy || !moveTo.trim()}>
                  ยืนยันการย้ายที่เก็บ
                </button>
              </div>
            </form>
          )}

          {section === 'EDIT' && (
            <form onSubmit={submitEdit} style={{display: 'flex', flexDirection: 'column', gap: 10}}>
              {/* Photo upload */}
              <div style={{display: 'flex', alignItems: 'center', gap: 12}}>
                <div
                  style={{
                    width: 72,
                    height: 72,
                    borderRadius: 10,
                    overflow: 'hidden',
                    border: '1px solid rgba(228,228,231,0.9)',
                    background: '#F4F4F5',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {editPhotoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={editPhotoUrl} alt={editName} style={{width: '100%', height: '100%', objectFit: 'cover'}} />
                  ) : (
                    <Laptop size={24} color="#A1A1AA" />
                  )}
                </div>
                <label className="inv-btn inv-btn-sm" style={{cursor: 'pointer'}}>
                  <Camera size={14} /> {uploading ? 'กำลังอัปโหลด…' : 'เปลี่ยนรูปภาพครุภัณฑ์'}
                  <input
                    type="file"
                    accept="image/*"
                    style={{display: 'none'}}
                    onChange={e => void handlePhotoFile(e.target.files?.[0] ?? null)}
                  />
                </label>
              </div>

              <label className="inv-field">
                <span>เลขครุภัณฑ์ *</span>
                <input required value={editCode} onChange={e => setEditCode(e.target.value)} />
              </label>
              <label className="inv-field">
                <span>ชื่อครุภัณฑ์ *</span>
                <input required value={editName} onChange={e => setEditName(e.target.value)} />
              </label>
              <label className="inv-field">
                <span>ประเภทครุภัณฑ์</span>
                <input
                  list="drawer-asset-categories"
                  value={editCategory}
                  onChange={e => setEditCategory(e.target.value)}
                  placeholder="เลือกหรือพิมพ์ประเภทครุภัณฑ์"
                />
                <datalist id="drawer-asset-categories">
                  {ASSET_CATEGORIES.map(cat => (
                    <option key={cat} value={cat} />
                  ))}
                </datalist>
              </label>
              <label className="inv-field">
                <span>ยี่ห้อ / รุ่น</span>
                <input value={editBrand} onChange={e => setEditBrand(e.target.value)} />
              </label>
              <label className="inv-field">
                <span>จุดเก็บ / สถานที่ติดตั้ง *</span>
                <input required value={editLoc} onChange={e => setEditLoc(e.target.value)} />
              </label>
              <label className="inv-field">
                <span>ผู้รับผิดชอบ</span>
                <input value={editCustodian} onChange={e => setEditCustodian(e.target.value)} />
              </label>
              <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8}}>
                <label className="inv-field">
                  <span>วันที่ได้มา</span>
                  <input type="date" value={editDate} onChange={e => setEditDate(e.target.value)} />
                </label>
                <label className="inv-field">
                  <span>ราคาทุน (บาท)</span>
                  <input type="number" min={0} step="0.01" value={editPrice} onChange={e => setEditPrice(e.target.value)} />
                </label>
              </div>
              <label className="inv-field">
                <span>สถานะครุภัณฑ์</span>
                <select value={editStatus} onChange={e => setEditStatus(e.target.value as AssetConditionStatus)}>
                  <option value="AVAILABLE">พร้อมใช้</option>
                  <option value="MAINTENANCE">ชำรุด / ซ่อมบำรุง</option>
                  <option value="DISPOSED">จำหน่าย / สูญหาย</option>
                </select>
              </label>
              <label className="inv-field">
                <span>หมายเหตุ</span>
                <input value={editNote} onChange={e => setEditNote(e.target.value)} />
              </label>

              <div style={{display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 4}}>
                <button type="button" className="inv-btn" onClick={() => setSection('OVERVIEW')}>
                  ยกเลิก
                </button>
                <button type="submit" className="inv-btn inv-btn-primary" disabled={busy || uploading}>
                  <Edit3 size={14} /> บันทึกการแก้ไข
                </button>
              </div>
            </form>
          )}

          {section === 'DELETE' && (
            <div
              style={{
                padding: 16,
                borderRadius: 12,
                border: '1px solid #FECACA',
                background: '#FEF2F2',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div style={{display: 'flex', alignItems: 'center', gap: 6, color: '#991B1B', fontWeight: 700, fontSize: 14}}>
                <AlertTriangle size={16} />
                {canHardDelete ? 'ลบครุภัณฑ์ออกจากทะเบียนถาวร' : 'จัดเก็บ (Archive) ครุภัณฑ์'}
              </div>

              {activeLoan ? (
                <div style={{fontSize: 13, color: '#991B1B', lineHeight: 1.5}}>
                  ไม่สามารถลบครุภัณฑ์นี้ได้ เนื่องจากกำลังถูกยืมโดย <strong>{activeLoan.borrowerName}</strong> กรุณารับคืนครุภัณฑ์ก่อน
                </div>
              ) : (
                <>
                  <div style={{fontSize: 12.5, color: '#7F1D1D', lineHeight: 1.5}}>
                    {canHardDelete
                      ? 'ครุภัณฑ์นี้ยังไม่มีประวัติการยืม-คืนหรือการย้ายที่เก็บ สามารถลบออกจากระบบได้ทันที'
                      : 'ครุภัณฑ์นี้มีประวัติการยืม-คืนหรือการย้ายที่เก็บแล้ว ระบบจะจัดเก็บ (Archive) เพื่อคงความถูกต้องของหลักฐานทางราชการ'}
                  </div>
                  <div style={{fontSize: 12.5, color: '#991B1B', fontWeight: 600}}>
                    พิมพ์คำว่า &quot;{DELETE_CONFIRM_KEYWORD}&quot; หรือชื่อครุภัณฑ์ &quot;{asset.name}&quot; เพื่อยืนยัน
                  </div>
                  <input
                    type="text"
                    value={confirmText}
                    onChange={e => setConfirmText(e.target.value)}
                    placeholder={DELETE_CONFIRM_KEYWORD}
                    aria-label="พิมพ์คำยืนยันการลบครุภัณฑ์"
                    style={{padding: '9px 11px', borderRadius: 8, border: '1px solid #FCA5A5', background: '#FFFFFF', fontSize: 13.5}}
                  />
                  <input
                    type="text"
                    value={deleteReason}
                    onChange={e => setDeleteReason(e.target.value)}
                    placeholder="เหตุผลในการลบ / จำหน่าย (ถ้ามี)"
                    style={{padding: '8px 11px', borderRadius: 8, border: '1px solid #E4E4E7', background: '#FFFFFF', fontSize: 13}}
                  />
                  <button
                    type="button"
                    disabled={!isConfirmValid || busy}
                    onClick={() => void submitDelete()}
                    data-testid="drawer-confirm-delete-btn"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                      padding: '10px 14px',
                      borderRadius: 8,
                      border: 'none',
                      background: isConfirmValid && !busy ? '#DC2626' : '#FCA5A5',
                      color: '#FFFFFF',
                      fontSize: 13.5,
                      fontWeight: 700,
                      cursor: isConfirmValid && !busy ? 'pointer' : 'not-allowed',
                    }}
                  >
                    {canHardDelete ? <Trash2 size={15} /> : <Archive size={15} />}
                    {canHardDelete ? 'ยืนยันลบครุภัณฑ์ถาวร' : 'ยืนยันจัดเก็บครุภัณฑ์'}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
