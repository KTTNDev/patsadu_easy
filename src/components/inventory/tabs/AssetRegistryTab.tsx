'use client';
import {useEffect, useMemo, useRef, useState} from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Camera,
  History,
  Laptop,
  MapPin,
  Plus,
  Printer,
  Search,
} from 'lucide-react';
import type {AssetConditionStatus, AssetItem, AssetLoan, InventoryDomainState} from '@/lib/inventory/types';
import {
  effectiveAssetLocation,
  extractSavedAssetCategories,
  extractSavedAssetLocations,
  mapLegacyConditionToStatus,
} from '@/lib/inventory/asset-service';
import {toArabicDigits} from '@/lib/inventory/arabic-format';
import {AssetDetailDrawer} from '../AssetDetailDrawer';
import {todayIso} from '../client-api';

type RegistryTab = 'ALL' | 'LOANED' | 'ISSUES' | 'HISTORY';

interface Props {
  state: InventoryDomainState;
  defaultLocation: string;
  busy: boolean;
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

const STATUS_META: Record<string, {label: string; dot: string; bg: string; color: string}> = {
  AVAILABLE: {label: 'พร้อมใช้', dot: '#10B981', bg: '#ECFDF5', color: '#047857'},
  LOANED: {label: 'กำลังถูกยืม', dot: '#F59E0B', bg: '#FFFBEB', color: '#B45309'},
  MAINTENANCE: {label: 'ชำรุด / ซ่อมบำรุง', dot: '#D97706', bg: '#FEF3C7', color: '#92400E'},
  DISPOSED: {label: 'จำหน่าย / สูญหาย', dot: '#71717A', bg: '#F4F4F5', color: '#52525B'},
};

function blankForm(defaultLocation: string) {
  return {
    assetCode: '',
    name: '',
    brandModel: '',
    categoryCode: 'ครุภัณฑ์สำนักงาน',
    acquisitionDate: todayIso(),
    acquisitionPrice: '0',
    storageLocation: defaultLocation || 'ห้องธุรการ',
    custodianName: 'เจ้าหน้าที่พัสดุ',
    conditionStatus: 'AVAILABLE' as AssetConditionStatus,
    note: '',
    photoUrl: '',
    photoDriveFileId: '',
  };
}

function formatShortDateArabic(iso?: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return toArabicDigits(iso.slice(0, 10));
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear() + 543;
  return toArabicDigits(`${dd}/${mm}/${yyyy}`);
}

export function AssetRegistryTab({
  state,
  defaultLocation,
  busy,
  onUploadPhoto,
  onSaveAsset,
  onMoveAssetLocation,
  onDeleteAsset,
  onOpenCreateLoan,
  onOpenReturnLoan,
  onExport,
}: Props) {
  const [activeTab, setActiveTab] = useState<RegistryTab>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [locationFilter, setLocationFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState<ReturnType<typeof blankForm> | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [formError, setFormError] = useState('');
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);
  const [quickMoveAsset, setQuickMoveAsset] = useState<AssetItem | null>(null);
  const [quickMoveTarget, setQuickMoveTarget] = useState('');
  const [quickMoveBy, setQuickMoveBy] = useState('เจ้าหน้าที่พัสดุ');
  const [quickMoveNote, setQuickMoveNote] = useState('');

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const today = todayIso();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA' &&
        document.activeElement?.tagName !== 'SELECT'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const visibleAssets = useMemo(() => state.assets.filter(a => !a.isArchived), [state.assets]);
  const assetById = useMemo(() => new Map(state.assets.map(a => [a.id, a])), [state.assets]);
  const savedLocations = useMemo(() => extractSavedAssetLocations(state.assets), [state.assets]);
  const savedCategories = useMemo(() => extractSavedAssetCategories(state.assets), [state.assets]);

  const activeLoans = useMemo(
    () => state.assetLoans.filter(l => l.status === 'ACTIVE_LOAN' || l.status === 'PENDING_SIGNATURE'),
    [state.assetLoans],
  );
  const activeLoanByAssetId = useMemo(
    () => new Map(activeLoans.map(l => [l.assetId, l])),
    [activeLoans],
  );
  const overdueLoans = useMemo(
    () => activeLoans.filter(l => l.status === 'ACTIVE_LOAN' && l.dueReturnDate < today),
    [activeLoans, today],
  );

  const selectedAsset = useMemo(
    () => (selectedAssetId ? visibleAssets.find(a => a.id === selectedAssetId) ?? null : null),
    [visibleAssets, selectedAssetId],
  );

  const counts = useMemo(() => {
    let available = 0;
    let loaned = 0;
    let issues = 0;
    for (const a of visibleAssets) {
      const hasLoan = activeLoanByAssetId.has(a.id);
      const status = hasLoan
        ? 'LOANED'
        : a.conditionStatus ?? mapLegacyConditionToStatus(a.condition);
      if (status === 'LOANED') loaned++;
      else if (status === 'MAINTENANCE' || status === 'DISPOSED') issues++;
      else available++;
    }
    return {all: visibleAssets.length, available, loaned, issues};
  }, [visibleAssets, activeLoanByAssetId]);

  const filteredAssets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...visibleAssets]
      .sort((a, b) => a.assetCode.localeCompare(b.assetCode))
      .filter(a => {
        const hasLoan = activeLoanByAssetId.has(a.id);
        const status = hasLoan
          ? 'LOANED'
          : a.conditionStatus ?? mapLegacyConditionToStatus(a.condition);
        if (activeTab === 'LOANED' && status !== 'LOANED') return false;
        if (activeTab === 'ISSUES' && status !== 'MAINTENANCE' && status !== 'DISPOSED') return false;
        const loc = effectiveAssetLocation(a);
        if (categoryFilter !== 'ALL' && (a.categoryCode || '') !== categoryFilter) return false;
        if (locationFilter !== 'ALL' && loc !== locationFilter) return false;
        if (!q) return true;
        return [a.assetCode, a.name, a.brandModel, a.categoryCode, loc, a.custodianName, a.note]
          .join(' ')
          .toLowerCase()
          .includes(q);
      });
  }, [visibleAssets, activeLoanByAssetId, activeTab, categoryFilter, locationFilter, search]);

  const allLocationLogs = useMemo(() => {
    const rows: Array<{
      assetId: string;
      assetCode: string;
      assetName: string;
      id: string;
      fromLocation: string;
      toLocation: string;
      movedBy: string;
      movedAt: string;
      note: string;
    }> = [];
    for (const asset of state.assets) {
      for (const log of asset.locationHistory ?? []) {
        rows.push({
          assetId: asset.id,
          assetCode: asset.assetCode,
          assetName: asset.name,
          ...log,
        });
      }
    }
    return rows.sort((a, b) => b.movedAt.localeCompare(a.movedAt));
  }, [state.assets]);

  async function handleAddPhoto(file: File | null) {
    if (!file || !adding) return;
    setUploadingPhoto(true);
    setFormError('');
    try {
      const res = await onUploadPhoto(file);
      setAdding(prev => (prev ? {...prev, photoUrl: res.previewUrl, photoDriveFileId: res.fileId} : prev));
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'อัปโหลดรูปภาพไม่สำเร็จ');
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function submitNewAsset(e: React.FormEvent) {
    e.preventDefault();
    if (!adding) return;
    setFormError('');
    const price = Number(adding.acquisitionPrice);
    if (!Number.isFinite(price) || price < 0) {
      setFormError('ราคาทุนต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป');
      return;
    }
    try {
      await onSaveAsset({
        assetCode: adding.assetCode.trim(),
        name: adding.name.trim(),
        brandModel: adding.brandModel.trim(),
        categoryCode: adding.categoryCode.trim(),
        acquisitionDate: adding.acquisitionDate,
        acquiredDate: adding.acquisitionDate,
        acquisitionPrice: price,
        acquisitionCost: price,
        storageLocation: adding.storageLocation.trim() || defaultLocation || 'ห้องธุรการ',
        assignedLocation: adding.storageLocation.trim() || defaultLocation || 'ห้องธุรการ',
        custodianName: adding.custodianName.trim() || 'เจ้าหน้าที่พัสดุ',
        conditionStatus: adding.conditionStatus,
        note: adding.note.trim(),
        photoUrl: adding.photoUrl || undefined,
        photoDriveFileId: adding.photoDriveFileId || undefined,
      });
      setAdding(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'บันทึกทะเบียนครุภัณฑ์ไม่สำเร็จ');
    }
  }

  async function submitQuickMove(e: React.FormEvent) {
    e.preventDefault();
    if (!quickMoveAsset || !quickMoveTarget.trim()) return;
    await onMoveAssetLocation({
      assetId: quickMoveAsset.id,
      toLocation: quickMoveTarget.trim(),
      movedBy: quickMoveBy.trim() || 'เจ้าหน้าที่พัสดุ',
      note: quickMoveNote.trim() || undefined,
    });
    setQuickMoveAsset(null);
    setQuickMoveTarget('');
    setQuickMoveNote('');
  }

  return (
    <div style={{display: 'grid', gap: 14}}>
      {/* KPI Strip — Arabic numerals tabular-nums */}
      <div className="inv-grid-4">
        <div className="inv-stat-card">
          <span>ครุภัณฑ์ทั้งหมด</span>
          <strong style={{fontVariantNumeric: 'tabular-nums'}}>{toArabicDigits(counts.all)} รายการ</strong>
        </div>
        <div className="inv-stat-card">
          <span>พร้อมใช้งาน</span>
          <strong style={{fontVariantNumeric: 'tabular-nums', color: '#047857'}}>{toArabicDigits(counts.available)} รายการ</strong>
        </div>
        <div className="inv-stat-card">
          <span>กำลังถูกยืม</span>
          <strong style={{fontVariantNumeric: 'tabular-nums', color: '#B45309'}}>{toArabicDigits(counts.loaned)} รายการ</strong>
        </div>
        <div className="inv-stat-card">
          <span>ชำรุด / เกินกำหนดคืน</span>
          <strong style={{fontVariantNumeric: 'tabular-nums', color: counts.issues + overdueLoans.length > 0 ? '#B91C1C' : '#09090B'}}>
            {toArabicDigits(counts.issues)} / {toArabicDigits(overdueLoans.length)}
          </strong>
        </div>
      </div>

      {/* Top Toolbar: Segmented Tabs + Search (/) + Location Filter + CTAs */}
      <div
        className="inv-card"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 10,
          padding: '12px 14px',
        }}
      >
        <div
          role="tablist"
          aria-label="แท็บกรองทะเบียนครุภัณฑ์"
          style={{
            display: 'inline-flex',
            gap: 4,
            padding: 4,
            borderRadius: 10,
            background: '#F4F4F5',
            flexWrap: 'wrap',
          }}
        >
          {(
            [
              {id: 'ALL', label: `ทั้งหมด / พร้อมใช้ (${toArabicDigits(counts.all)})`},
              {id: 'LOANED', label: `กำลังถูกยืม (${toArabicDigits(counts.loaned)})`},
              {id: 'ISSUES', label: `ชำรุด / ซ่อมบำรุง (${toArabicDigits(counts.issues)})`},
              {id: 'HISTORY', label: `ประวัติย้ายที่ & ยืม-คืน (${toArabicDigits(allLocationLogs.length + state.assetLoans.length)})`},
            ] as const
          ).map(item => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={activeTab === item.id}
              onClick={() => setActiveTab(item.id)}
              style={{
                border: 'none',
                borderRadius: 8,
                padding: '6px 11px',
                fontSize: 12.5,
                fontWeight: 600,
                cursor: 'pointer',
                background: activeTab === item.id ? '#FFFFFF' : 'transparent',
                color: activeTab === item.id ? '#09090B' : '#71717A',
                boxShadow: activeTab === item.id ? '0 1px 2px rgba(9,9,11,0.06)' : 'none',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="inv-row" style={{gap: 8, flexWrap: 'wrap'}}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '0 10px',
              height: 34,
              borderRadius: 8,
              border: '1px solid rgba(228,228,231,0.9)',
              background: '#FFFFFF',
            }}
          >
            <Search size={14} color="#71717A" />
            <input
              ref={searchInputRef}
              type="search"
              aria-label="ค้นหาทะเบียนครุภัณฑ์"
              placeholder="ค้นหาชื่อ, รหัส, ห้องเก็บ... (กด /)"
              value={search}
              onChange={e => setSearch(e.target.value)}
              style={{border: 'none', outline: 'none', fontSize: 12.5, width: 195}}
            />
          </div>

          <select
            aria-label="กรองตามประเภทครุภัณฑ์"
            value={categoryFilter}
            onChange={e => setCategoryFilter(e.target.value)}
            style={{
              border: '1px solid rgba(228,228,231,0.9)',
              borderRadius: 8,
              padding: '0 10px',
              height: 34,
              fontSize: 12.5,
              background: '#FFFFFF',
            }}
          >
            <option value="ALL">ทุกประเภทครุภัณฑ์</option>
            {savedCategories.map(cat => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            aria-label="กรองตามสถานที่จัดเก็บ"
            value={locationFilter}
            onChange={e => setLocationFilter(e.target.value)}
            style={{
              border: '1px solid rgba(228,228,231,0.9)',
              borderRadius: 8,
              padding: '0 10px',
              height: 34,
              fontSize: 12.5,
              background: '#FFFFFF',
            }}
          >
            <option value="ALL">ทุกห้อง / จุดเก็บ</option>
            {savedLocations.map(loc => (
              <option key={loc} value={loc}>
                {loc}
              </option>
            ))}
          </select>

          <button
            type="button"
            className="inv-btn inv-btn-primary inv-btn-sm"
            disabled={busy}
            onClick={() => {
              setFormError('');
              setAdding(blankForm(defaultLocation));
            }}
          >
            <Plus size={14} /> เพิ่มครุภัณฑ์
          </button>

          <button
            type="button"
            className="inv-btn inv-btn-sm"
            disabled={busy || visibleAssets.length === 0}
            onClick={onOpenCreateLoan}
          >
            <ArrowLeftRight size={14} /> ใบยืม (INV-03)
          </button>
        </div>
      </div>

      {/* Add New Asset Inline Card */}
      {adding && (
        <form className="inv-card" onSubmit={submitNewAsset} style={{display: 'grid', gap: 12}}>
          <div className="inv-between">
            <h3 style={{margin: 0}}>ขึ้นทะเบียนครุภัณฑ์ใหม่</h3>
            <button type="button" className="inv-btn inv-btn-sm" onClick={() => setAdding(null)}>
              ปิดฟอร์ม
            </button>
          </div>
          {formError && (
            <div className="inv-banner inv-banner-err" role="alert">
              {formError}
            </div>
          )}

          {/* Photo Picker */}
          <div style={{display: 'flex', alignItems: 'center', gap: 12}}>
            <div
              style={{
                width: 64,
                height: 64,
                borderRadius: 10,
                border: '1px solid rgba(228,228,231,0.9)',
                background: '#F4F4F5',
                overflow: 'hidden',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {adding.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={adding.photoUrl} alt="ตัวอย่างรูปครุภัณฑ์" style={{width: '100%', height: '100%', objectFit: 'cover'}} />
              ) : (
                <Laptop size={22} color="#A1A1AA" />
              )}
            </div>
            <label className="inv-btn inv-btn-sm" style={{cursor: 'pointer'}}>
              <Camera size={14} /> {uploadingPhoto ? 'กำลังอัปโหลด…' : 'อัปโหลดรูปภาพครุภัณฑ์'}
              <input
                type="file"
                accept="image/*"
                style={{display: 'none'}}
                onChange={e => void handleAddPhoto(e.target.files?.[0] ?? null)}
              />
            </label>
          </div>

          <div className="inv-grid-3">
            <label className="inv-field">
              <span>เลขครุภัณฑ์ *</span>
              <input
                required
                value={adding.assetCode}
                onChange={e => setAdding(v => v && {...v, assetCode: e.target.value})}
                placeholder="เช่น 7440-001-0001/69"
              />
            </label>
            <label className="inv-field">
              <span>ชื่อรายการครุภัณฑ์ *</span>
              <input
                required
                value={adding.name}
                onChange={e => setAdding(v => v && {...v, name: e.target.value})}
                placeholder="เช่น เครื่องโปรเจกเตอร์ Epson"
              />
            </label>
            <label className="inv-field">
              <span>ประเภทครุภัณฑ์ *</span>
              <input
                required
                list="pc-asset-categories"
                value={adding.categoryCode}
                onChange={e => setAdding(v => v && {...v, categoryCode: e.target.value})}
                placeholder="เลือกหรือพิมพ์ประเภทครุภัณฑ์"
              />
              <datalist id="pc-asset-categories">
                {savedCategories.map(cat => (
                  <option key={cat} value={cat} />
                ))}
              </datalist>
            </label>
            <label className="inv-field">
              <span>ยี่ห้อ / รุ่น</span>
              <input
                value={adding.brandModel}
                onChange={e => setAdding(v => v && {...v, brandModel: e.target.value})}
                placeholder="เช่น Epson EB-X51"
              />
            </label>
            <label className="inv-field">
              <span>จุดเก็บ / สถานที่ติดตั้ง *</span>
              <input
                required
                list="pc-asset-locations"
                value={adding.storageLocation}
                onChange={e => setAdding(v => v && {...v, storageLocation: e.target.value})}
                placeholder="เช่น ห้องธุรการ, ห้องประชุม"
              />
              <datalist id="pc-asset-locations">
                {savedLocations.map(loc => (
                  <option key={loc} value={loc} />
                ))}
              </datalist>
            </label>
            <label className="inv-field">
              <span>ผู้รับผิดชอบดูแล</span>
              <input
                value={adding.custodianName}
                onChange={e => setAdding(v => v && {...v, custodianName: e.target.value})}
              />
            </label>
            <label className="inv-field">
              <span>สถานะครุภัณฑ์</span>
              <select
                value={adding.conditionStatus}
                onChange={e =>
                  setAdding(v => v && {...v, conditionStatus: e.target.value as AssetConditionStatus})
                }
              >
                <option value="AVAILABLE">พร้อมใช้</option>
                <option value="MAINTENANCE">ชำรุด / ซ่อมบำรุง</option>
                <option value="DISPOSED">จำหน่าย / สูญหาย</option>
              </select>
            </label>
            <label className="inv-field">
              <span>วันที่ได้มา</span>
              <input
                type="date"
                value={adding.acquisitionDate}
                onChange={e => setAdding(v => v && {...v, acquisitionDate: e.target.value})}
              />
            </label>
            <label className="inv-field">
              <span>ราคาทุน (บาท)</span>
              <input
                type="number"
                min={0}
                step="0.01"
                value={adding.acquisitionPrice}
                onChange={e => setAdding(v => v && {...v, acquisitionPrice: e.target.value})}
              />
            </label>
            <label className="inv-field">
              <span>หมายเหตุ</span>
              <input
                value={adding.note}
                onChange={e => setAdding(v => v && {...v, note: e.target.value})}
              />
            </label>
          </div>
          <div className="inv-row" style={{justifyContent: 'flex-end'}}>
            <button type="button" className="inv-btn" onClick={() => setAdding(null)}>
              ยกเลิก
            </button>
            <button type="submit" className="inv-btn inv-btn-primary" disabled={busy || uploadingPhoto}>
              {busy ? 'กำลังบันทึก…' : 'บันทึกทะเบียนครุภัณฑ์'}
            </button>
          </div>
        </form>
      )}

      {/* Main Content: Either Hairline Asset Table or History View */}
      {activeTab !== 'HISTORY' ? (
        <section className="inv-card" aria-label="ตารางทะเบียนครุภัณฑ์ประจำกอง" style={{padding: 0, overflow: 'hidden'}}>
          {filteredAssets.length === 0 ? (
            <div style={{padding: '32px 20px', textAlign: 'center', color: '#71717A'}}>
              <Laptop size={32} style={{margin: '0 auto 8px', opacity: 0.5}} />
              <div style={{fontWeight: 600, color: '#09090B', marginBottom: 4}}>
                {visibleAssets.length === 0 ? 'ยังไม่มีครุภัณฑ์ในทะเบียน' : 'ไม่พบครุภัณฑ์ที่ตรงกับเงื่อนไข'}
              </div>
              <div style={{fontSize: 12.5}}>
                กดปุ่ม &quot;+ เพิ่มครุภัณฑ์&quot; เพื่อบันทึกภาพและจุดจัดเก็บ
              </div>
            </div>
          ) : (
            <div className="inv-table-wrap">
              <table className="inv-table-ui" style={{borderCollapse: 'collapse'}}>
                <thead>
                  <tr>
                    <th>ครุภัณฑ์ & รูปภาพ</th>
                    <th>รหัสครุภัณฑ์</th>
                    <th>ที่เก็บ / จุดติดตั้ง</th>
                    <th>สถานะ / ผู้ถือครอง</th>
                    <th className="inv-num">อัปเดตล่าสุด</th>
                    <th className="inv-center">จัดการ</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredAssets.map(asset => {
                    const loan = activeLoanByAssetId.get(asset.id);
                    const loc = effectiveAssetLocation(asset);
                    const statusKey = loan
                      ? 'LOANED'
                      : asset.conditionStatus ?? mapLegacyConditionToStatus(asset.condition);
                    const meta = STATUS_META[statusKey] ?? STATUS_META.AVAILABLE;
                    return (
                      <tr
                        key={asset.id}
                        onClick={() => setSelectedAssetId(asset.id)}
                        style={{cursor: 'pointer'}}
                      >
                        <td>
                          <div style={{display: 'flex', alignItems: 'center', gap: 10}}>
                            <div
                              style={{
                                width: 36,
                                height: 36,
                                borderRadius: 8,
                                overflow: 'hidden',
                                border: '1px solid rgba(228,228,231,0.85)',
                                background: '#F4F4F5',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexShrink: 0,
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
                                <Laptop size={16} color="#A1A1AA" />
                              )}
                            </div>
                            <div style={{minWidth: 0}}>
                              <div style={{fontWeight: 600, color: '#09090B', fontSize: 13.5}}>{asset.name}</div>
                              <div style={{display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 1}}>
                                {asset.categoryCode && (
                                  <span style={{fontSize: 11, fontWeight: 600, padding: '1px 6px', borderRadius: 999, background: '#EFF6FF', color: '#1D4ED8'}}>
                                    {asset.categoryCode}
                                  </span>
                                )}
                                {asset.brandModel && (
                                  <span style={{fontSize: 11.5, color: '#71717A'}}>{asset.brandModel}</span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td style={{fontVariantNumeric: 'tabular-nums', fontWeight: 600, color: '#27272A'}}>
                          {toArabicDigits(asset.assetCode)}
                        </td>
                        <td>
                          <div style={{display: 'flex', alignItems: 'center', gap: 6}}>
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                padding: '3px 8px',
                                borderRadius: 999,
                                background: '#F4F4F5',
                                color: '#27272A',
                                fontSize: 12,
                                fontWeight: 600,
                              }}
                            >
                              <MapPin size={11} color="#0F766E" />
                              {loc}
                            </span>
                            <button
                              type="button"
                              className="inv-btn inv-btn-sm"
                              style={{padding: '2px 7px', fontSize: 11.5}}
                              disabled={busy}
                              onClick={e => {
                                e.stopPropagation();
                                setQuickMoveAsset(asset);
                                setQuickMoveTarget('');
                                setQuickMoveBy(asset.custodianName || 'เจ้าหน้าที่พัสดุ');
                                setQuickMoveNote('');
                              }}
                            >
                              ย้ายที่
                            </button>
                          </div>
                        </td>
                        <td>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 5,
                              padding: '3px 9px',
                              borderRadius: 999,
                              background: meta.bg,
                              color: meta.color,
                              fontSize: 12,
                              fontWeight: 600,
                            }}
                          >
                            <span style={{width: 6, height: 6, borderRadius: '50%', background: meta.dot}} />
                            {loan ? `ยืมโดย ${loan.borrowerName}` : meta.label}
                          </span>
                          <div style={{fontSize: 11.5, color: '#71717A', marginTop: 2}}>
                            ผู้ดูแล: {asset.custodianName || '-'}
                          </div>
                        </td>
                        <td className="inv-num" style={{fontVariantNumeric: 'tabular-nums', color: '#52525B', fontSize: 12.5}}>
                          {formatShortDateArabic(asset.updatedAt || asset.acquisitionDate || asset.acquiredDate)}
                        </td>
                        <td className="inv-center" onClick={e => e.stopPropagation()}>
                          <div className="inv-row" style={{justifyContent: 'center', gap: 6}}>
                            {loan ? (
                              <button
                                type="button"
                                className="inv-btn inv-btn-primary inv-btn-sm"
                                disabled={busy}
                                onClick={() => onOpenReturnLoan(loan)}
                              >
                                รับคืน
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="inv-btn inv-btn-sm"
                                disabled={busy}
                                onClick={onOpenCreateLoan}
                              >
                                ยืม
                              </button>
                            )}
                            <button
                              type="button"
                              className="inv-btn inv-btn-sm"
                              onClick={() => setSelectedAssetId(asset.id)}
                            >
                              รายละเอียด
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        <div style={{display: 'grid', gap: 14}}>
          {/* Location Movement History Table */}
          <section className="inv-card" aria-label="ประวัติการย้ายที่เก็บครุภัณฑ์ทั้งหมด">
            <h3 style={{margin: '0 0 10px', display: 'flex', alignItems: 'center', gap: 6}}>
              <History size={16} color="#0F766E" />
              ประวัติการย้ายที่เก็บ ({toArabicDigits(allLocationLogs.length)} รายการ)
            </h3>
            {allLocationLogs.length === 0 ? (
              <p style={{color: '#71717A', fontSize: 13, margin: 0}}>ยังไม่มีประวัติการย้ายที่เก็บ</p>
            ) : (
              <div className="inv-table-wrap">
                <table className="inv-table-ui">
                  <thead>
                    <tr>
                      <th>วันที่</th>
                      <th>ครุภัณฑ์</th>
                      <th>การย้ายที่เก็บ</th>
                      <th>ผู้ดำเนินการ</th>
                      <th>หมายเหตุ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allLocationLogs.map(log => (
                      <tr key={log.id}>
                        <td style={{fontVariantNumeric: 'tabular-nums'}}>{formatShortDateArabic(log.movedAt)}</td>
                        <td>
                          <strong>{log.assetName}</strong>{' '}
                          <span style={{color: '#71717A', fontSize: 12}}>({toArabicDigits(log.assetCode)})</span>
                        </td>
                        <td>
                          <span style={{display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600}}>
                            <span>{log.fromLocation}</span>
                            <ArrowRight size={13} color="#0F766E" />
                            <span style={{color: '#0F766E'}}>{log.toLocation}</span>
                          </span>
                        </td>
                        <td>{log.movedBy}</td>
                        <td>{log.note || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Loan History Table */}
          <section className="inv-card" aria-label="ประวัติการยืม-คืนครุภัณฑ์">
            <h3 style={{margin: '0 0 10px'}}>ประวัติการยืม-คืนครุภัณฑ์ ({toArabicDigits(state.assetLoans.length)} ใบ)</h3>
            {state.assetLoans.length === 0 ? (
              <p style={{color: '#71717A', fontSize: 13, margin: 0}}>ยังไม่มีรายการยืม-คืนครุภัณฑ์</p>
            ) : (
              <div className="inv-table-wrap">
                <table className="inv-table-ui">
                  <thead>
                    <tr>
                      <th>เลขที่ใบยืม</th>
                      <th>ครุภัณฑ์</th>
                      <th>ผู้ยืม</th>
                      <th>วันที่ยืม → คืน</th>
                      <th>สถานะ</th>
                      <th className="inv-center">พิมพ์ INV-03</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.assetLoans.map(loan => {
                      const asset = assetById.get(loan.assetId);
                      return (
                        <tr key={loan.id}>
                          <td style={{fontVariantNumeric: 'tabular-nums'}}>
                            ยค. {toArabicDigits(loan.loanRunningNo)}/{toArabicDigits(loan.fiscalYearBE)}
                          </td>
                          <td>
                            {asset?.name ?? loan.assetId}{' '}
                            {asset && <span style={{color: '#71717A', fontSize: 12}}>({toArabicDigits(asset.assetCode)})</span>}
                          </td>
                          <td>{loan.borrowerName}</td>
                          <td style={{fontVariantNumeric: 'tabular-nums'}}>
                            {toArabicDigits(loan.loanDate)} → {toArabicDigits(loan.actualReturnDate ?? loan.dueReturnDate)}
                          </td>
                          <td>{loan.status === 'RETURNED' ? 'คืนแล้ว' : loan.status === 'CANCELLED' ? 'ยกเลิก' : 'กำลังยืม'}</td>
                          <td className="inv-center">
                            <div className="inv-row" style={{justifyContent: 'center'}}>
                              <button
                                type="button"
                                className="inv-btn inv-btn-sm"
                                disabled={busy}
                                onClick={() =>
                                  void onExport(
                                    'pdf',
                                    {kind: 'INV-03', loanId: loan.id},
                                    `ใบยืมครุภัณฑ์-${loan.loanRunningNo}-${loan.fiscalYearBE}.pdf`,
                                  )
                                }
                              >
                                <Printer size={12} /> PDF
                              </button>
                              <button
                                type="button"
                                className="inv-btn inv-btn-sm"
                                disabled={busy}
                                onClick={() =>
                                  void onExport(
                                    'docx',
                                    {kind: 'INV-03', loanId: loan.id},
                                    `ใบยืมครุภัณฑ์-${loan.loanRunningNo}-${loan.fiscalYearBE}.docx`,
                                  )
                                }
                              >
                                Word
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Quick Inline Move Modal */}
      {quickMoveAsset && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="ย้ายที่เก็บครุภัณฑ์ด่วน"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 65,
            background: 'rgba(9,9,11,0.35)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
          onClick={e => {
            if (e.target === e.currentTarget) setQuickMoveAsset(null);
          }}
        >
          <form
            className="inv-card"
            onSubmit={submitQuickMove}
            style={{width: 'min(440px, 100%)', display: 'grid', gap: 12}}
          >
            <h3 style={{margin: 0}}>ย้ายที่เก็บ: {quickMoveAsset.name}</h3>
            <div style={{fontSize: 12.5, color: '#52525B'}}>
              ที่เก็บปัจจุบัน: <strong>{effectiveAssetLocation(quickMoveAsset)}</strong>
            </div>
            <label className="inv-field">
              <span>ที่เก็บปลายทาง *</span>
              <input
                required
                autoFocus
                value={quickMoveTarget}
                onChange={e => setQuickMoveTarget(e.target.value)}
                placeholder="เช่น ห้องประชุม, ห้องธุรการ"
              />
            </label>
            <div style={{display: 'flex', flexWrap: 'wrap', gap: 6}}>
              {savedLocations
                .filter(loc => loc !== effectiveAssetLocation(quickMoveAsset))
                .map(loc => (
                  <button
                    key={loc}
                    type="button"
                    onClick={() => setQuickMoveTarget(loc)}
                    style={{
                      padding: '4px 10px',
                      borderRadius: 999,
                      border: `1px solid ${quickMoveTarget === loc ? '#0F766E' : 'rgba(228,228,231,0.9)'}`,
                      background: quickMoveTarget === loc ? '#F0FDFA' : '#FFFFFF',
                      color: quickMoveTarget === loc ? '#0F766E' : '#52525B',
                      fontSize: 12,
                      cursor: 'pointer',
                    }}
                  >
                    {loc}
                  </button>
                ))}
            </div>
            <label className="inv-field">
              <span>ผู้ดำเนินการย้าย</span>
              <input value={quickMoveBy} onChange={e => setQuickMoveBy(e.target.value)} />
            </label>
            <label className="inv-field">
              <span>หมายเหตุ</span>
              <input value={quickMoveNote} onChange={e => setQuickMoveNote(e.target.value)} />
            </label>
            <div className="inv-row" style={{justifyContent: 'flex-end'}}>
              <button type="button" className="inv-btn" onClick={() => setQuickMoveAsset(null)}>
                ยกเลิก
              </button>
              <button type="submit" className="inv-btn inv-btn-primary" disabled={busy || !quickMoveTarget.trim()}>
                ยืนยันย้ายที่เก็บ
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Slide-Over Detail Inspector Drawer */}
      <AssetDetailDrawer
        asset={selectedAsset}
        loans={state.assetLoans}
        savedLocations={savedLocations}
        busy={busy}
        onClose={() => setSelectedAssetId(null)}
        onUploadPhoto={onUploadPhoto}
        onSaveAsset={onSaveAsset}
        onMoveAssetLocation={onMoveAssetLocation}
        onDeleteAsset={onDeleteAsset}
        onOpenCreateLoan={onOpenCreateLoan}
        onOpenReturnLoan={onOpenReturnLoan}
        onExport={onExport}
      />
    </div>
  );
}
