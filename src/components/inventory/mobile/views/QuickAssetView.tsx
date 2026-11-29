'use client';
import {useMemo, useState} from 'react';
import {ArrowLeftRight, Laptop, MapPin, Plus, Search, X} from 'lucide-react';
import type {AssetItem, AssetLoan, StaffMember} from '@/lib/inventory/types';
import {effectiveAssetLocation, mapLegacyConditionToStatus} from '@/lib/inventory/asset-service';
import {toArabicDigits} from '@/lib/inventory/arabic-format';
import {VisualAssetCard} from '../components/VisualAssetCard';
import {AssetFormSheet, type AssetFormSaveInput} from '../sheets/AssetFormSheet';
import {AssetLocationMoveSheet} from '../sheets/AssetLocationMoveSheet';
import {AssetDetailSheet} from '../sheets/AssetDetailSheet';
import {StaffQuickPicker} from '../components/StaffQuickPicker';

type AssetFilterTab = 'ALL' | 'AVAILABLE' | 'LOANED' | 'ISSUES';

interface Props {
  assets: AssetItem[];
  assetLoans: AssetLoan[];
  activeLoans: AssetLoan[];
  savedLocations: string[];
  staffDirectory: StaffMember[];
  busy: boolean;
  onCreateStaff: (input: {
    fullName: string;
    nickname: string;
    position: string;
    subUnit: string;
  }) => Promise<StaffMember | undefined>;
  onUploadPhoto: (file: File) => Promise<{fileId: string; previewUrl: string}>;
  onSaveAsset: (input: AssetFormSaveInput) => Promise<void>;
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
  onLoanOut: (input: {assetId: string; borrowerName: string; purpose: string}) => Promise<void>;
  onReturnAsset: (loanId: string) => Promise<void>;
  onPrintLoanForm: (loanId: string) => void;
}

export function QuickAssetView({
  assets,
  assetLoans,
  activeLoans,
  savedLocations,
  staffDirectory,
  busy,
  onCreateStaff,
  onUploadPhoto,
  onSaveAsset,
  onMoveAssetLocation,
  onDeleteAsset,
  onLoanOut,
  onReturnAsset,
  onPrintLoanForm,
}: Props) {
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<AssetFilterTab>('ALL');
  const [locationFilter, setLocationFilter] = useState<string>('ALL');

  const [formOpen, setFormOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<AssetItem | null>(null);
  const [movingAsset, setMovingAsset] = useState<AssetItem | null>(null);
  const [detailAssetId, setDetailAssetId] = useState<string | null>(null);

  const [loanAsset, setLoanAsset] = useState<AssetItem | null>(null);
  const [borrowerName, setBorrowerName] = useState('');
  const [borrowerId, setBorrowerId] = useState<string | undefined>(undefined);
  const [purpose, setPurpose] = useState('ยืมใช้งานภาคสนาม');

  const visibleAssets = useMemo(() => assets.filter(a => !a.isArchived), [assets]);
  const loanByAsset = useMemo(
    () => new Map(activeLoans.map(l => [l.assetId, l])),
    [activeLoans],
  );

  const detailAsset = useMemo(
    () => (detailAssetId ? visibleAssets.find(a => a.id === detailAssetId) ?? null : null),
    [visibleAssets, detailAssetId],
  );

  const activeLocationPills = useMemo(() => {
    const set = new Set<string>();
    for (const a of visibleAssets) {
      const loc = effectiveAssetLocation(a);
      if (loc) set.add(loc);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [visibleAssets]);

  const counts = useMemo(() => {
    let available = 0;
    let loaned = 0;
    let issues = 0;
    for (const a of visibleAssets) {
      const hasLoan = loanByAsset.has(a.id);
      const status = hasLoan
        ? 'LOANED'
        : a.conditionStatus ?? mapLegacyConditionToStatus(a.condition);
      if (status === 'LOANED') loaned++;
      else if (status === 'MAINTENANCE' || status === 'DISPOSED') issues++;
      else available++;
    }
    return {all: visibleAssets.length, available, loaned, issues};
  }, [visibleAssets, loanByAsset]);

  const filteredAssets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return visibleAssets.filter(asset => {
      const hasLoan = loanByAsset.has(asset.id);
      const status = hasLoan
        ? 'LOANED'
        : asset.conditionStatus ?? mapLegacyConditionToStatus(asset.condition);
      if (tab === 'AVAILABLE' && status !== 'AVAILABLE') return false;
      if (tab === 'LOANED' && status !== 'LOANED') return false;
      if (tab === 'ISSUES' && status !== 'MAINTENANCE' && status !== 'DISPOSED') {
        return false;
      }
      const loc = effectiveAssetLocation(asset);
      if (locationFilter !== 'ALL' && loc !== locationFilter) return false;
      if (!q) return true;
      return (
        asset.name.toLowerCase().includes(q) ||
        asset.assetCode.toLowerCase().includes(q) ||
        loc.toLowerCase().includes(q) ||
        (asset.brandModel ?? '').toLowerCase().includes(q) ||
        (asset.custodianName ?? '').toLowerCase().includes(q)
      );
    });
  }, [visibleAssets, loanByAsset, tab, locationFilter, search]);

  return (
    <div style={{display: 'flex', flexDirection: 'column', gap: 10}} aria-label="ทะเบียนครุภัณฑ์และที่เก็บ">
      {/* Top Action Bar: Search + Add Asset */}
      <div style={{display: 'flex', gap: 8, alignItems: 'center'}}>
        <div
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '0 10px',
            height: 40,
            borderRadius: 10,
            background: '#FFFFFF',
            border: '1px solid rgba(228,228,231,0.9)',
          }}
        >
          <Search size={15} color="#71717A" />
          <input
            type="search"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="ค้นหาชื่อ, รหัส, ห้องเก็บ..."
            aria-label="ค้นหาครุภัณฑ์"
            style={{
              flex: 1,
              border: 'none',
              outline: 'none',
              background: 'transparent',
              fontSize: '0.84rem',
              color: '#09090B',
              minWidth: 0,
            }}
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="ล้างคำค้นหา"
              style={{border: 'none', background: 'none', color: '#71717A', cursor: 'pointer', padding: 2}}
            >
              <X size={14} />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => {
            setEditingAsset(null);
            setFormOpen(true);
          }}
          disabled={busy}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            height: 40,
            padding: '0 12px',
            borderRadius: 10,
            border: 'none',
            background: '#0F766E',
            color: '#FFFFFF',
            fontSize: '0.82rem',
            fontWeight: 700,
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          <Plus size={16} />
          เพิ่มครุภัณฑ์
        </button>
      </div>

      {/* 4 Progressive-Disclosure Segmented Filter Tabs */}
      <div
        role="tablist"
        aria-label="ตัวกรองสถานะครุภัณฑ์"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: 4,
          padding: 4,
          borderRadius: 10,
          background: '#F4F4F5',
        }}
      >
        {(
          [
            {id: 'ALL', label: `ทั้งหมด (${toArabicDigits(counts.all)})`},
            {id: 'AVAILABLE', label: `พร้อมใช้ (${toArabicDigits(counts.available)})`},
            {id: 'LOANED', label: `ถูกยืม (${toArabicDigits(counts.loaned)})`},
            {id: 'ISSUES', label: `ชำรุด/ซ่อม (${toArabicDigits(counts.issues)})`},
          ] as const
        ).map(item => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
            style={{
              border: 'none',
              borderRadius: 8,
              padding: '6px 4px',
              fontSize: '0.72rem',
              fontWeight: 600,
              cursor: 'pointer',
              background: tab === item.id ? '#FFFFFF' : 'transparent',
              color: tab === item.id ? '#09090B' : '#71717A',
              boxShadow: tab === item.id ? '0 1px 2px rgba(9,9,11,0.06)' : 'none',
              fontVariantNumeric: 'tabular-nums',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Horizontal Location Filter Pills */}
      {activeLocationPills.length > 0 && (
        <div
          style={{
            display: 'flex',
            gap: 6,
            overflowX: 'auto',
            paddingBottom: 2,
            scrollbarWidth: 'none',
          }}
          aria-label="กรองตามสถานที่จัดเก็บ"
        >
          <button
            type="button"
            onClick={() => setLocationFilter('ALL')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              padding: '5px 10px',
              borderRadius: 999,
              border: `1px solid ${locationFilter === 'ALL' ? '#0F766E' : 'rgba(228,228,231,0.9)'}`,
              background: locationFilter === 'ALL' ? '#F0FDFA' : '#FFFFFF',
              color: locationFilter === 'ALL' ? '#0F766E' : '#52525B',
              fontSize: '0.74rem',
              fontWeight: 600,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            ทุกห้อง / จุดเก็บ
          </button>
          {activeLocationPills.map(loc => {
            const active = locationFilter === loc;
            return (
              <button
                key={loc}
                type="button"
                onClick={() => setLocationFilter(active ? 'ALL' : loc)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  padding: '5px 10px',
                  borderRadius: 999,
                  border: `1px solid ${active ? '#0F766E' : 'rgba(228,228,231,0.9)'}`,
                  background: active ? '#F0FDFA' : '#FFFFFF',
                  color: active ? '#0F766E' : '#52525B',
                  fontSize: '0.74rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                <MapPin size={11} />
                {loc}
              </button>
            );
          })}
        </div>
      )}

      {/* Visual 2-Column Asset Card Grid */}
      {filteredAssets.length === 0 ? (
        <div className="mi-empty">
          <Laptop size={32} style={{marginBottom: 8}} />
          <div style={{fontWeight: 700, marginBottom: 4}}>
            {visibleAssets.length === 0 ? 'ยังไม่มีทะเบียนครุภัณฑ์' : 'ไม่พบครุภัณฑ์ที่ตรงกับตัวกรอง'}
          </div>
          <div style={{fontSize: '0.8rem', marginBottom: 12}}>
            {visibleAssets.length === 0
              ? 'กดปุ่ม "+ เพิ่มครุภัณฑ์" เพื่อถ่ายรูปและบันทึกจุดจัดเก็บได้ทันที'
              : 'ลองล้างคำค้นหาหรือเลือกแท็บทั้งหมด'}
          </div>
          {visibleAssets.length === 0 && (
            <button
              type="button"
              className="mi-btn mi-btn-primary"
              onClick={() => {
                setEditingAsset(null);
                setFormOpen(true);
              }}
            >
              <Plus size={15} />
              เพิ่มครุภัณฑ์รายการแรก
            </button>
          )}
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            gap: 10,
          }}
        >
          {filteredAssets.map(asset => (
            <VisualAssetCard
              key={asset.id}
              asset={asset}
              activeLoan={loanByAsset.get(asset.id)}
              busy={busy}
              onOpenDetail={a => setDetailAssetId(a.id)}
              onQuickMove={a => setMovingAsset(a)}
              onQuickLoanOrReturn={(a, activeLoan) => {
                if (activeLoan) {
                  void onReturnAsset(activeLoan.id);
                } else {
                  setLoanAsset(a);
                  setBorrowerName('');
                  setBorrowerId(undefined);
                }
              }}
            />
          ))}
        </div>
      )}

      {/* Asset Detail Sheet (base layer — rendered before sub-sheets so Edit/Move/Loan stack on top) */}
      {detailAsset && (
        <AssetDetailSheet
          asset={detailAsset}
          loans={assetLoans}
          busy={busy}
          onClose={() => setDetailAssetId(null)}
          onEdit={a => {
            setEditingAsset(a);
            setFormOpen(true);
          }}
          onMoveLocation={a => setMovingAsset(a)}
          onLoanOut={a => {
            setLoanAsset(a);
            setBorrowerName('');
            setBorrowerId(undefined);
          }}
          onReturnAsset={onReturnAsset}
          onPrintLoanForm={onPrintLoanForm}
          onDeleteAsset={onDeleteAsset}
        />
      )}

      {/* Add / Edit Asset Sheet */}
      {formOpen && (
        <AssetFormSheet
          editing={editingAsset}
          savedLocations={savedLocations}
          busy={busy}
          onClose={() => {
            setFormOpen(false);
            setEditingAsset(null);
          }}
          onUploadPhoto={onUploadPhoto}
          onSave={async input => {
            await onSaveAsset(input);
            setFormOpen(false);
            setEditingAsset(null);
          }}
        />
      )}

      {/* 1-Tap Location Move Sheet */}
      {movingAsset && (
        <AssetLocationMoveSheet
          asset={movingAsset}
          savedLocations={savedLocations}
          staffDirectory={staffDirectory}
          busy={busy}
          onCreateStaff={onCreateStaff}
          onClose={() => setMovingAsset(null)}
          onConfirmMove={async input => {
            await onMoveAssetLocation(input);
            setMovingAsset(null);
          }}
        />
      )}

      {/* Loan Out Modal */}
      {loanAsset && (
        <div className="mi-sheet-backdrop" role="dialog" aria-modal="true" aria-label="ยืมครุภัณฑ์">
          <form
            className="mi-sheet"
            onSubmit={async e => {
              e.preventDefault();
              if (!borrowerName.trim()) return;
              await onLoanOut({
                assetId: loanAsset.id,
                borrowerName: borrowerName.trim(),
                purpose: purpose.trim() || 'ยืมใช้งานภาคสนาม',
              });
              setLoanAsset(null);
            }}
          >
            <div className="mi-sheet-head">
              <h2>ยืมออก: {loanAsset.name}</h2>
              <button
                type="button"
                className="mi-icon-btn"
                onClick={() => setLoanAsset(null)}
                aria-label="ปิด"
              >
                <X size={18} />
              </button>
            </div>
            <div className="mi-sheet-body">
              <StaffQuickPicker
                label="ชื่อผู้ยืม *"
                inputId="mi-loan-borrower"
                selectedName={borrowerName}
                selectedId={borrowerId}
                staffDirectory={staffDirectory}
                onSelect={staff => {
                  setBorrowerName(staff.fullName);
                  setBorrowerId(staff.id);
                }}
                onCreateStaff={onCreateStaff}
                busy={busy}
              />
              <div className="mi-field">
                <label htmlFor="mi-loan-purpose">เหตุผลการยืม</label>
                <input
                  id="mi-loan-purpose"
                  value={purpose}
                  onChange={e => setPurpose(e.target.value)}
                />
              </div>
            </div>
            <div className="mi-sheet-foot">
              <button type="submit" className="mi-btn mi-btn-primary" disabled={busy || !borrowerName.trim()}>
                <ArrowLeftRight size={15} />
                ยืนยันการยืมออก
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
