'use client';
import {useMemo, useState} from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowLeftRight,
  ArrowRight,
  Calendar,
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
import type {AssetItem, AssetLoan} from '@/lib/inventory/types';
import {effectiveAssetLocation, mapLegacyConditionToStatus} from '@/lib/inventory/asset-service';
import {DELETE_CONFIRM_KEYWORD} from '@/lib/inventory/delete-guard';
import {toArabicDigits} from '@/lib/inventory/arabic-format';

type DetailTab = 'INFO' | 'HISTORY' | 'MANAGE';

interface Props {
  asset: AssetItem;
  loans: AssetLoan[];
  busy: boolean;
  onClose: () => void;
  onEdit: (asset: AssetItem) => void;
  onMoveLocation: (asset: AssetItem) => void;
  onLoanOut: (asset: AssetItem) => void;
  onReturnAsset: (loanId: string) => Promise<void>;
  onPrintLoanForm: (loanId: string) => void;
  onDeleteAsset: (input: {
    assetId: string;
    confirmationText: string;
    reason?: string;
  }) => Promise<void>;
}

const CONDITION_BADGE: Record<string, {label: string; bg: string; color: string; dot: string}> = {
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

function formatDateArabic(iso?: string): string {
  if (!iso) return '-';
  const parts = iso.slice(0, 10).split('-');
  if (parts.length !== 3) return toArabicDigits(iso);
  const yyyy = Number(parts[0]) + 543;
  return toArabicDigits(`${parts[2]}/${parts[1]}/${yyyy}`);
}

export function AssetDetailSheet({
  asset,
  loans,
  busy,
  onClose,
  onEdit,
  onMoveLocation,
  onLoanOut,
  onReturnAsset,
  onPrintLoanForm,
  onDeleteAsset,
}: Props) {
  const [tab, setTab] = useState<DetailTab>('INFO');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [deleteReason, setDeleteReason] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const assetLoans = useMemo(
    () =>
      loans
        .filter(l => l.assetId === asset.id)
        .sort((a, b) => (b.loanDate || '').localeCompare(a.loanDate || '')),
    [loans, asset.id],
  );
  const activeLoan = useMemo(
    () => assetLoans.find(l => l.status === 'ACTIVE_LOAN' || l.status === 'PENDING_SIGNATURE'),
    [assetLoans],
  );
  const hasHistory =
    assetLoans.length > 0 || (asset.locationHistory && asset.locationHistory.length > 0);
  const canHardDelete = !activeLoan && !hasHistory;
  const canArchive = !activeLoan && hasHistory;

  const location = effectiveAssetLocation(asset);
  const statusKey = activeLoan
    ? 'LOANED'
    : asset.conditionStatus ?? mapLegacyConditionToStatus(asset.condition);
  const badge = CONDITION_BADGE[statusKey] ?? CONDITION_BADGE.AVAILABLE;
  const price = asset.acquisitionPrice ?? asset.acquisitionCost ?? 0;

  const trimmedConfirm = confirmText.trim();
  const isConfirmValid =
    trimmedConfirm === DELETE_CONFIRM_KEYWORD || trimmedConfirm === asset.name.trim();

  async function handleConfirmDelete() {
    if (!isConfirmValid) return;
    setDeleteError(null);
    try {
      await onDeleteAsset({
        assetId: asset.id,
        confirmationText: trimmedConfirm,
        reason: deleteReason.trim() || undefined,
      });
      setConfirmOpen(false);
      onClose();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'ไม่สามารถดำเนินการลบได้');
    }
  }

  return (
    <div
      className="mi-sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`รายละเอียดครุภัณฑ์ ${asset.name}`}
    >
      <div className="mi-sheet" style={{maxHeight: '92dvh'}}>
        {/* Header */}
        <div className="mi-sheet-head" style={{paddingBottom: 10}}>
          <div style={{minWidth: 0}}>
            <div style={{fontSize: '0.72rem', color: '#71717A', fontWeight: 600, fontVariantNumeric: 'tabular-nums'}}>
              {toArabicDigits(asset.assetCode)}
            </div>
            <h2 style={{margin: 0, fontSize: '1rem', fontWeight: 700, color: '#09090B', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'}}>
              {asset.name}
            </h2>
          </div>
          <button
            type="button"
            className="mi-icon-btn"
            onClick={onClose}
            aria-label="ปิดรายละเอียดครุภัณฑ์"
          >
            <X size={18} />
          </button>
        </div>

        {/* 3 Segmented Tabs */}
        <div
          role="tablist"
          aria-label="แท็บรายละเอียดครุภัณฑ์"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: 4,
            padding: '4px',
            margin: '0 16px 10px',
            background: '#F4F4F5',
            borderRadius: 10,
          }}
        >
          {(
            [
              {id: 'INFO', label: 'ข้อมูล & รูปภาพ'},
              {id: 'HISTORY', label: `ประวัติ (${toArabicDigits((asset.locationHistory?.length ?? 0) + assetLoans.length)})`},
              {id: 'MANAGE', label: 'แก้ไข / ลบ'},
            ] as const
          ).map(t => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              style={{
                border: 'none',
                borderRadius: 8,
                padding: '7px 6px',
                fontSize: '0.76rem',
                fontWeight: 600,
                cursor: 'pointer',
                background: tab === t.id ? '#FFFFFF' : 'transparent',
                color: tab === t.id ? '#09090B' : '#71717A',
                boxShadow: tab === t.id ? '0 1px 2px rgba(9,9,11,0.06)' : 'none',
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="mi-sheet-body" style={{gap: 12}}>
          {tab === 'INFO' && (
            <>
              {/* Hero Photo */}
              <div
                style={{
                  position: 'relative',
                  width: '100%',
                  aspectRatio: '16 / 10',
                  borderRadius: 12,
                  overflow: 'hidden',
                  background: '#F4F4F5',
                  border: '1px solid rgba(228,228,231,0.85)',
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
                    <Laptop size={36} strokeWidth={1.4} />
                    <span style={{fontSize: '0.76rem'}}>ยังไม่มีรูปภาพครุภัณฑ์</span>
                  </div>
                )}

                <span
                  style={{
                    position: 'absolute',
                    top: 10,
                    left: 10,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '4px 10px',
                    borderRadius: 999,
                    background: badge.bg,
                    color: badge.color,
                    fontSize: '0.74rem',
                    fontWeight: 700,
                    border: '1px solid rgba(9,9,11,0.06)',
                  }}
                >
                  <span style={{width: 6, height: 6, borderRadius: '50%', background: badge.dot}} />
                  {badge.label}
                </span>
              </div>

              {/* Location highlight bar */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: '#FAFAFA',
                  border: '1px solid rgba(228,228,231,0.85)',
                }}
              >
                <div style={{minWidth: 0}}>
                  <div style={{fontSize: '0.7rem', color: '#71717A', fontWeight: 600}}>
                    จุดเก็บ / จุดติดตั้งปัจจุบัน
                  </div>
                  <div
                    data-testid="asset-detail-location"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      fontSize: '0.88rem',
                      fontWeight: 700,
                      color: '#09090B',
                      marginTop: 2,
                    }}
                  >
                    <MapPin size={14} color="#0F766E" />
                    <span>{location}</span>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onMoveLocation(asset)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '7px 11px',
                    borderRadius: 8,
                    border: '1px solid #0F766E',
                    background: '#F0FDFA',
                    color: '#0F766E',
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  <MapPin size={13} />
                  ย้ายที่เก็บ
                </button>
              </div>

              {/* Active Loan Banner */}
              {activeLoan && (
                <div
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: '#FFFBEB',
                    border: '1px solid #FDE68A',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{fontSize: '0.78rem', fontWeight: 700, color: '#92400E'}}>
                    กำลังถูกยืมโดย {activeLoan.borrowerName}
                  </div>
                  <div style={{fontSize: '0.74rem', color: '#B45309', fontVariantNumeric: 'tabular-nums'}}>
                    วันที่ยืม: {formatDateArabic(activeLoan.loanDate)} · เหตุผล: {activeLoan.purpose}
                  </div>
                  <div style={{display: 'flex', gap: 6}}>
                    <button
                      type="button"
                      className="mi-btn mi-btn-success"
                      style={{flex: 1, padding: '8px 10px', fontSize: '0.8rem'}}
                      disabled={busy}
                      onClick={() => void onReturnAsset(activeLoan.id)}
                    >
                      <ArrowLeftRight size={14} />
                      รับคืนครุภัณฑ์
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onPrintLoanForm(activeLoan.id)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 5,
                        padding: '8px 10px',
                        borderRadius: 8,
                        border: '1px solid rgba(228,228,231,0.9)',
                        background: '#FFFFFF',
                        color: '#09090B',
                        fontSize: '0.78rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      <Printer size={14} />
                      พิมพ์ INV-03
                    </button>
                  </div>
                </div>
              )}

              {/* Metadata Grid */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: 8,
                }}
              >
                <div style={{padding: '8px 10px', borderRadius: 8, border: '1px solid rgba(228,228,231,0.85)', background: '#FFFFFF'}}>
                  <div style={{fontSize: '0.7rem', color: '#71717A'}}>ยี่ห้อ / รุ่น</div>
                  <div style={{fontSize: '0.82rem', fontWeight: 600, color: '#09090B', marginTop: 2}}>
                    {asset.brandModel || '-'}
                  </div>
                </div>
                <div style={{padding: '8px 10px', borderRadius: 8, border: '1px solid rgba(228,228,231,0.85)', background: '#FFFFFF'}}>
                  <div style={{fontSize: '0.7rem', color: '#71717A'}}>ผู้รับผิดชอบ</div>
                  <div style={{fontSize: '0.82rem', fontWeight: 600, color: '#09090B', marginTop: 2}}>
                    {asset.custodianName || '-'}
                  </div>
                </div>
                <div style={{padding: '8px 10px', borderRadius: 8, border: '1px solid rgba(228,228,231,0.85)', background: '#FFFFFF'}}>
                  <div style={{fontSize: '0.7rem', color: '#71717A'}}>วันที่ได้มา</div>
                  <div style={{fontSize: '0.82rem', fontWeight: 600, color: '#09090B', marginTop: 2, fontVariantNumeric: 'tabular-nums'}}>
                    {formatDateArabic(asset.acquisitionDate ?? asset.acquiredDate)}
                  </div>
                </div>
                <div style={{padding: '8px 10px', borderRadius: 8, border: '1px solid rgba(228,228,231,0.85)', background: '#FFFFFF'}}>
                  <div style={{fontSize: '0.7rem', color: '#71717A'}}>ราคาที่ได้มา</div>
                  <div style={{fontSize: '0.82rem', fontWeight: 700, color: '#09090B', marginTop: 2, fontVariantNumeric: 'tabular-nums'}}>
                    {price > 0 ? `${toArabicDigits(price.toLocaleString('en-US'))} บาท` : '-'}
                  </div>
                </div>
              </div>

              {asset.note && (
                <div style={{padding: '8px 10px', borderRadius: 8, background: '#FAFAFA', border: '1px solid rgba(228,228,231,0.85)'}}>
                  <div style={{fontSize: '0.7rem', color: '#71717A'}}>หมายเหตุ</div>
                  <div style={{fontSize: '0.8rem', color: '#27272A', marginTop: 2}}>{asset.note}</div>
                </div>
              )}

              {/* Quick Actions Footer inside INFO */}
              <div style={{display: 'flex', gap: 8, marginTop: 4}}>
                {!activeLoan && (
                  <button
                    type="button"
                    className="mi-btn mi-btn-primary"
                    style={{flex: 1}}
                    disabled={busy}
                    onClick={() => onLoanOut(asset)}
                  >
                    <ArrowLeftRight size={15} />
                    ยืมออก
                  </button>
                )}
                {assetLoans[0] && !activeLoan && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onPrintLoanForm(assetLoans[0].id)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                      padding: '10px 14px',
                      borderRadius: 10,
                      border: '1px solid rgba(228,228,231,0.9)',
                      background: '#FFFFFF',
                      color: '#09090B',
                      fontSize: '0.82rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    <Printer size={15} />
                    พิมพ์ INV-03 ล่าสุด
                  </button>
                )}
              </div>
            </>
          )}

          {tab === 'HISTORY' && (
            <>
              {/* Location Movement Timeline */}
              <div>
                <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8}}>
                  <div style={{display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.82rem', fontWeight: 700, color: '#09090B'}}>
                    <History size={15} color="#0F766E" />
                    ประวัติการย้ายที่เก็บ ({toArabicDigits(asset.locationHistory?.length ?? 0)})
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onMoveLocation(asset)}
                    style={{
                      border: '1px solid #0F766E',
                      background: '#F0FDFA',
                      color: '#0F766E',
                      borderRadius: 8,
                      padding: '4px 9px',
                      fontSize: '0.74rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    + ย้ายที่เก็บ
                  </button>
                </div>

                {!asset.locationHistory || asset.locationHistory.length === 0 ? (
                  <div style={{padding: '12px', borderRadius: 10, border: '1px dashed #D4D4D8', color: '#71717A', fontSize: '0.78rem', textAlign: 'center'}}>
                    ยังไม่มีประวัติการย้ายที่เก็บ (ปัจจุบันอยู่ที่ {location})
                  </div>
                ) : (
                  <div
                    data-testid="asset-location-timeline"
                    style={{display: 'flex', flexDirection: 'column', gap: 8}}
                  >
                    {asset.locationHistory.map(log => (
                      <div
                        key={log.id}
                        style={{
                          padding: '10px 12px',
                          borderRadius: 10,
                          border: '1px solid rgba(228,228,231,0.85)',
                          background: '#FFFFFF',
                        }}
                      >
                        <div style={{display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6, fontSize: '0.82rem', fontWeight: 700, color: '#09090B'}}>
                          <span style={{color: '#52525B'}}>{log.fromLocation}</span>
                          <ArrowRight size={13} color="#0F766E" />
                          <span style={{color: '#0F766E'}}>{log.toLocation}</span>
                        </div>
                        <div style={{display: 'flex', alignItems: 'center', gap: 10, marginTop: 4, fontSize: '0.72rem', color: '#71717A', fontVariantNumeric: 'tabular-nums'}}>
                          <span style={{display: 'inline-flex', alignItems: 'center', gap: 3}}>
                            <Clock size={11} />
                            {formatDateTimeArabic(log.movedAt)}
                          </span>
                          <span style={{display: 'inline-flex', alignItems: 'center', gap: 3}}>
                            <User size={11} />
                            {log.movedBy}
                          </span>
                        </div>
                        {log.note && (
                          <div style={{marginTop: 4, fontSize: '0.74rem', color: '#52525B'}}>
                            หมายเหตุ: {log.note}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Loan History */}
              <div style={{marginTop: 6}}>
                <div style={{display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.82rem', fontWeight: 700, color: '#09090B', marginBottom: 8}}>
                  <Calendar size={15} color="#0F766E" />
                  ประวัติการยืม-คืน ({toArabicDigits(assetLoans.length)})
                </div>
                {assetLoans.length === 0 ? (
                  <div style={{padding: '12px', borderRadius: 10, border: '1px dashed #D4D4D8', color: '#71717A', fontSize: '0.78rem', textAlign: 'center'}}>
                    ยังไม่มีประวัติการยืม-คืน
                  </div>
                ) : (
                  <div style={{display: 'flex', flexDirection: 'column', gap: 8}}>
                    {assetLoans.map(loan => (
                      <div
                        key={loan.id}
                        style={{
                          padding: '10px 12px',
                          borderRadius: 10,
                          border: '1px solid rgba(228,228,231,0.85)',
                          background: '#FFFFFF',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        <div style={{minWidth: 0}}>
                          <div style={{fontSize: '0.82rem', fontWeight: 700, color: '#09090B'}}>
                            {loan.borrowerName}
                          </div>
                          <div style={{fontSize: '0.72rem', color: '#71717A', fontVariantNumeric: 'tabular-nums'}}>
                            ใบยืม {toArabicDigits(loan.loanRunningNo)}/{toArabicDigits(loan.fiscalYearBE)} · {formatDateArabic(loan.loanDate)}
                          </div>
                          <div style={{fontSize: '0.72rem', color: '#52525B'}}>{loan.purpose}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onPrintLoanForm(loan.id)}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            padding: '6px 9px',
                            borderRadius: 8,
                            border: '1px solid rgba(228,228,231,0.9)',
                            background: '#FAFAFA',
                            color: '#09090B',
                            fontSize: '0.72rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                            flexShrink: 0,
                          }}
                        >
                          <Printer size={12} />
                          INV-03
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {tab === 'MANAGE' && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => onEdit(asset)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  padding: '11px 14px',
                  borderRadius: 10,
                  border: '1px solid rgba(228,228,231,0.9)',
                  background: '#FFFFFF',
                  color: '#09090B',
                  fontSize: '0.86rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <Edit3 size={16} />
                แก้ไขข้อมูลและรูปภาพครุภัณฑ์
              </button>

              {/* Danger Zone */}
              <div
                style={{
                  marginTop: 8,
                  padding: 14,
                  borderRadius: 12,
                  border: '1px solid #FECACA',
                  background: '#FEF2F2',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{display: 'flex', alignItems: 'center', gap: 6, color: '#991B1B', fontWeight: 700, fontSize: '0.84rem'}}>
                  <AlertTriangle size={16} />
                  พื้นที่อันตราย (ลบ / จัดเก็บครุภัณฑ์)
                </div>

                {activeLoan ? (
                  <div style={{fontSize: '0.78rem', color: '#991B1B', lineHeight: 1.5}}>
                    ไม่สามารถลบครุภัณฑ์นี้ได้ เนื่องจากกำลังถูกยืมโดย <strong>{activeLoan.borrowerName}</strong> กรุณากดรับคืนครุภัณฑ์ก่อนดำเนินการ
                  </div>
                ) : (
                  <>
                    <div style={{fontSize: '0.76rem', color: '#7F1D1D', lineHeight: 1.5}}>
                      {canArchive
                        ? 'ครุภัณฑ์นี้มีประวัติการยืม-คืน หรือการย้ายที่เก็บแล้ว เพื่อความถูกต้องทางราชการ ระบบจะจัดเก็บ (Archive) แทนการลบถาวร'
                        : 'ครุภัณฑ์นี้ยังไม่มีประวัติการยืม-คืนหรือการย้ายที่เก็บ สามารถลบออกจากทะเบียนถาวรได้'}
                    </div>

                    {!confirmOpen ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setConfirmOpen(true);
                          setConfirmText('');
                          setDeleteError(null);
                        }}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 6,
                          padding: '9px 12px',
                          borderRadius: 8,
                          border: '1px solid #DC2626',
                          background: '#FFFFFF',
                          color: '#DC2626',
                          fontSize: '0.82rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {canHardDelete ? <Trash2 size={15} /> : <Archive size={15} />}
                        {canHardDelete ? 'ลบครุภัณฑ์ถาวร' : 'จัดเก็บ (Archive) ครุภัณฑ์'}
                      </button>
                    ) : (
                      <div style={{display: 'flex', flexDirection: 'column', gap: 8}}>
                        <div style={{fontSize: '0.75rem', color: '#991B1B', fontWeight: 600}}>
                          พิมพ์คำว่า &quot;{DELETE_CONFIRM_KEYWORD}&quot; หรือชื่อครุภัณฑ์ &quot;{asset.name}&quot; เพื่อยืนยัน
                        </div>
                        <input
                          type="text"
                          value={confirmText}
                          onChange={e => setConfirmText(e.target.value)}
                          placeholder={DELETE_CONFIRM_KEYWORD}
                          aria-label="พิมพ์คำยืนยันการลบครุภัณฑ์"
                          style={{
                            width: '100%',
                            padding: '9px 11px',
                            borderRadius: 8,
                            border: '1px solid #FCA5A5',
                            background: '#FFFFFF',
                            fontSize: '0.84rem',
                          }}
                        />
                        <input
                          type="text"
                          value={deleteReason}
                          onChange={e => setDeleteReason(e.target.value)}
                          placeholder="เหตุผลในการลบ / จำหน่าย (ถ้ามี)"
                          aria-label="เหตุผลในการลบครุภัณฑ์"
                          style={{
                            width: '100%',
                            padding: '8px 11px',
                            borderRadius: 8,
                            border: '1px solid #E4E4E7',
                            background: '#FFFFFF',
                            fontSize: '0.8rem',
                          }}
                        />
                        {deleteError && (
                          <div style={{fontSize: '0.76rem', color: '#B91C1C', fontWeight: 600}}>
                            {deleteError}
                          </div>
                        )}
                        <div style={{display: 'flex', gap: 8}}>
                          <button
                            type="button"
                            onClick={() => setConfirmOpen(false)}
                            style={{
                              flex: 1,
                              padding: '9px 10px',
                              borderRadius: 8,
                              border: '1px solid #D4D4D8',
                              background: '#FFFFFF',
                              color: '#3F3F46',
                              fontSize: '0.8rem',
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            ยกเลิก
                          </button>
                          <button
                            type="button"
                            disabled={!isConfirmValid || busy}
                            onClick={() => void handleConfirmDelete()}
                            data-testid="asset-confirm-delete-btn"
                            style={{
                              flex: 1,
                              padding: '9px 10px',
                              borderRadius: 8,
                              border: 'none',
                              background: isConfirmValid && !busy ? '#DC2626' : '#FCA5A5',
                              color: '#FFFFFF',
                              fontSize: '0.8rem',
                              fontWeight: 700,
                              cursor: isConfirmValid && !busy ? 'pointer' : 'not-allowed',
                            }}
                          >
                            {canHardDelete ? 'ยืนยันลบถาวร' : 'ยืนยันจัดเก็บ'}
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
