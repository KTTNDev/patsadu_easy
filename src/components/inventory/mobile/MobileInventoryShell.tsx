'use client';
import {useCallback, useEffect, useMemo, useState} from 'react';
import Link from 'next/link';
import {
  Boxes,
  ClipboardCheck,
  Laptop,
  Monitor,
  RefreshCw,
  Search,
  ShoppingBag,
  Users,
} from 'lucide-react';
import {MATERIAL_CATEGORIES} from '@/lib/inventory/catalog/standard-units';
import {
  buildMovementTimeline,
  getLatestMovementByMaterial,
  type InventoryViewTab,
} from '@/lib/inventory/movement-timeline';
import type {
  MobileInventorySyncPayload,
  MobileMaterialSummary,
} from '@/lib/inventory/mobile-service';
import type {
  CategoryCode,
  InventoryDomainState,
  MaterialItem,
  Requisition,
  StaffMember,
  StockLotSourceType,
} from '@/lib/inventory/types';
import {
  MaterialDetailDrawer,
  type MaterialUpdatePatch,
} from '../MaterialDetailDrawer';
import {QuickWithdrawView} from './views/QuickWithdrawView';
import {PendingQueueView} from './views/PendingQueueView';
import {StockManageView} from './views/StockManageView';
import {QuickAssetView} from './views/QuickAssetView';
import {RequisitionFormSheet} from './sheets/RequisitionFormSheet';
import {StaffDirectorySheet} from './sheets/StaffDirectorySheet';
import {ItemFormSheet} from './sheets/ItemFormSheet';
import {QuickIntakeSheet} from './sheets/QuickIntakeSheet';
import './mobile-inventory.css';

type MobileTab = 'withdraw' | 'pending' | 'manage' | 'assets';
const CACHE_KEY = 'sarabun:mobile-inventory:v1';

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const data = (await res.json().catch(() => ({}))) as {error?: string} & T;
  if (!res.ok) {
    throw new Error(data.error || 'ดำเนินการไม่สำเร็จ');
  }
  return data;
}

export function MobileInventoryShell() {
  const [tab, setTab] = useState<MobileTab>('withdraw');
  const [payload, setPayload] = useState<MobileInventorySyncPayload | null>(null);
  const [syncState, setSyncState] = useState<'synced' | 'syncing' | 'offline'>('syncing');
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [reqSheetMode, setReqSheetMode] = useState<'create' | 'edit' | null>(null);
  const [editingReq, setEditingReq] = useState<Requisition | null>(null);
  const [staffSheetOpen, setStaffSheetOpen] = useState(false);
  const [itemSheetOpen, setItemSheetOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MobileMaterialSummary | null>(null);
  const [drawerMaterialId, setDrawerMaterialId] = useState<string | null>(null);
  const [manageViewTab, setManageViewTab] = useState<InventoryViewTab>('available');
  const [intakeOpen, setIntakeOpen] = useState(false);
  const [intakeMaterialId, setIntakeMaterialId] = useState<string | undefined>(undefined);
  const [toast, setToast] = useState<{text: string; error?: boolean} | null>(null);

  const persistCache = useCallback((next: MobileInventorySyncPayload) => {
    setPayload(next);
    setSyncState('synced');
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(next));
    } catch {
      // ignore quota errors
    }
  }, []);

  const syncNow = useCallback(
    async (fresh = false) => {
      setSyncState('syncing');
      try {
        const res = await fetch(`/api/inventory/mobile-sync${fresh ? '?fresh=1' : ''}`, {
          cache: 'no-store',
        });
        if (!res.ok) throw new Error('ซิงก์ข้อมูลไม่สำเร็จ');
        const next = (await res.json()) as MobileInventorySyncPayload;
        persistCache(next);
      } catch {
        setSyncState('offline');
      }
    },
    [persistCache],
  );

  useEffect(() => {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) {
        setPayload(JSON.parse(raw) as MobileInventorySyncPayload);
      }
    } catch {
      // ignore invalid cache
    }
    void syncNow(true);
  }, [syncNow]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  const materials = payload?.materials ?? [];
  const staffDirectory = payload?.staffDirectory ?? [];

  const domainStateForDrawer: InventoryDomainState = useMemo(
    () => ({
      materials: materials.map(m => ({
        id: m.id,
        ledgerSeqNo: m.ledgerSeqNo,
        code: m.code,
        name: m.name,
        categoryCode: m.categoryCode,
        categoryType: m.categoryType,
        specification: m.specification,
        unit: m.unit,
        storageLocation: m.storageLocation,
        maxStockQty: m.maxStockQty ?? null,
        minStockQty: m.minStockQty,
        photoDriveFileId: m.photoDriveFileId,
        photoUrl: m.photoUrl,
        isArchived: m.isArchived,
        updatedAt: m.updatedAt,
      })),
      lots: payload?.lots ?? payload?.activeLots ?? [],
      requisitions: payload?.requisitions ?? payload?.pendingRequisitions ?? [],
      ledger: payload?.ledger ?? [],
      assets: payload?.assets ?? [],
      assetLoans: payload?.activeLoans ?? [],
      staffDirectory,
    }),
    [materials, payload, staffDirectory],
  );

  const timeline = useMemo(
    () =>
      buildMovementTimeline({
        materials,
        lots: domainStateForDrawer.lots,
        requisitions: domainStateForDrawer.requisitions,
        ledger: domainStateForDrawer.ledger,
      }),
    [materials, domainStateForDrawer.lots, domainStateForDrawer.requisitions, domainStateForDrawer.ledger],
  );

  const latestByMaterial = useMemo(() => getLatestMovementByMaterial(timeline), [timeline]);

  const drawerMaterial: MaterialItem | null = useMemo(() => {
    if (!drawerMaterialId) return null;
    return domainStateForDrawer.materials.find(m => m.id === drawerMaterialId) ?? null;
  }, [drawerMaterialId, domainStateForDrawer.materials]);

  const filteredMaterials = useMemo(() => {
    const q = search.trim().toLowerCase();
    return materials.filter(m => {
      if (categoryFilter !== 'ALL' && m.categoryCode !== categoryFilter) return false;
      if (!q) return true;
      return [m.name, m.specification, m.code, m.categoryType, m.unit]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [materials, search, categoryFilter]);

  const usedCategories = useMemo(() => {
    const codes = new Set(materials.filter(m => !m.isArchived).map(m => m.categoryCode));
    return MATERIAL_CATEGORIES.filter(c => codes.has(c.code));
  }, [materials]);

  const cartEntries = Object.entries(cart).filter(([, qty]) => qty > 0);
  const cartTotalUnits = cartEntries.reduce((s, [, qty]) => s + qty, 0);
  const pendingCount = payload?.pendingRequisitions.length ?? 0;

  function handleSetCartQty(materialId: string, nextQty: number) {
    setCart(prev => {
      const copy = {...prev};
      if (nextQty <= 0) delete copy[materialId];
      else copy[materialId] = nextQty;
      return copy;
    });
  }

  async function handleUploadPhoto(file: File): Promise<{fileId: string; previewUrl: string}> {
    const form = new FormData();
    form.set('file', file);
    const res = await fetch('/api/inventory/photos', {method: 'POST', body: form});
    const data = (await res.json().catch(() => ({}))) as {
      fileId?: string;
      previewUrl?: string;
      error?: string;
    };
    if (!res.ok || !data.fileId || !data.previewUrl) {
      throw new Error(data.error || 'อัปโหลดรูปภาพไม่สำเร็จ');
    }
    return {fileId: data.fileId, previewUrl: data.previewUrl};
  }

  async function handleCreateStaff(input: {
    fullName: string;
    nickname: string;
    position: string;
    subUnit: string;
  }): Promise<StaffMember | undefined> {
    setBusy(true);
    try {
      const res = await apiJson<{staff?: StaffMember; sync: MobileInventorySyncPayload}>(
        '/api/inventory/staff',
        {method: 'POST', body: JSON.stringify(input)},
      );
      persistCache(res.sync);
      setToast({text: `เพิ่มรายชื่อ "${input.fullName}" ลงฐานข้อมูลแล้ว`});
      return res.staff;
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateStaff(
    id: string,
    patch: {fullName: string; nickname: string; position: string; subUnit: string},
  ) {
    setBusy(true);
    try {
      const res = await apiJson<{sync: MobileInventorySyncPayload}>('/api/inventory/staff', {
        method: 'PATCH',
        body: JSON.stringify({id, ...patch}),
      });
      persistCache(res.sync);
      setToast({text: 'อัปเดตข้อมูลเจ้าหน้าที่แล้ว'});
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteStaff(id: string) {
    setBusy(true);
    try {
      const res = await apiJson<{action: string; sync: MobileInventorySyncPayload}>(
        '/api/inventory/staff',
        {method: 'DELETE', body: JSON.stringify({id})},
      );
      persistCache(res.sync);
      setToast({
        text:
          res.action === 'DEACTIVATED'
            ? 'ปิดใช้งานรายชื่อเจ้าหน้าที่แล้ว (คงประวัติการเบิกเดิม)'
            : 'ลบรายชื่อเจ้าหน้าที่แล้ว',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveItem(input: {
    id?: string;
    name: string;
    categoryCode: CategoryCode;
    categoryType: string;
    specification: string;
    unit: string;
    storageLocation: string;
    minStockQty: number;
    photoDriveFileId?: string;
    photoUrl?: string;
  }) {
    setBusy(true);
    try {
      const method = input.id ? 'PATCH' : 'POST';
      const res = await apiJson<{sync: MobileInventorySyncPayload}>('/api/inventory/items', {
        method,
        body: JSON.stringify(input),
      });
      persistCache(res.sync);
      setItemSheetOpen(false);
      setEditingItem(null);
      if (!input.id) {
        setManageViewTab('all');
      }
      setToast({text: input.id ? 'บันทึกการแก้ไขวัสดุแล้ว' : 'เพิ่มรายการวัสดุใหม่แล้ว'});
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateMaterialFromDrawer(materialId: string, patch: MaterialUpdatePatch) {
    setBusy(true);
    try {
      const res = await apiJson<{sync: MobileInventorySyncPayload}>('/api/inventory/items', {
        method: 'PATCH',
        body: JSON.stringify({id: materialId, ...patch}),
      });
      persistCache(res.sync);
      setToast({text: 'บันทึกการแก้ไขวัสดุแล้ว'});
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmedDeleteItem(
    materialId: string,
    confirmationText: string,
    reason?: string,
  ) {
    setBusy(true);
    try {
      const res = await apiJson<{action: 'DELETED' | 'ARCHIVED'; sync: MobileInventorySyncPayload}>(
        '/api/inventory/items',
        {method: 'DELETE', body: JSON.stringify({id: materialId, confirmationText, reason})},
      );
      persistCache(res.sync);
      setDrawerMaterialId(null);
      setToast({
        text:
          res.action === 'ARCHIVED'
            ? 'ปิดใช้งานรายการถาวรแล้ว (คงประวัติเดิมสำหรับรายงาน PC)'
            : 'ลบรายการพัสดุถาวรแล้ว',
      });
    } catch (e) {
      setToast({text: e instanceof Error ? e.message : 'ลบรายการไม่สำเร็จ', error: true});
      throw e;
    } finally {
      setBusy(false);
    }
  }

  async function handleQuickIntake(input: {
    materialId: string;
    initialQty: number;
    unitPrice: number;
    sourceType: StockLotSourceType;
    vendorName?: string;
    referenceDocNo: string;
  }) {
    setBusy(true);
    try {
      const res = await apiJson<{sync: MobileInventorySyncPayload}>('/api/inventory/intake', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      persistCache(res.sync);
      setIntakeOpen(false);
      setIntakeMaterialId(undefined);
      setToast({text: 'รับพัสดุเข้าคลังเรียบร้อยแล้ว'});
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitCreateReq(input: {
    requesterName: string;
    requesterPosition: string;
    requesterId?: string;
    receiverName?: string;
    receiverId?: string;
    purpose: string;
    mode: 'RESERVE' | 'COMMIT_NOW';
    lines: Array<{materialId: string; requestedQty: number}>;
  }) {
    setBusy(true);
    try {
      const res = await apiJson<{sync: MobileInventorySyncPayload}>('/api/inventory/requisitions', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      persistCache(res.sync);
      setCart({});
      setReqSheetMode(null);
      setToast({
        text:
          input.mode === 'COMMIT_NOW'
            ? 'ยืนยันเบิกและตัดสต๊อกเรียบร้อยแล้ว'
            : 'จองยอดเรียบร้อย (รอเซ็นรับ / พิมพ์ใบเบิกที่ PC)',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitEditReq(
    reqId: string,
    input: {
      requesterName: string;
      requesterPosition: string;
      requesterId?: string;
      receiverName?: string;
      receiverId?: string;
      purpose: string;
      lines: Array<{materialId: string; requestedQty: number}>;
    },
  ) {
    setBusy(true);
    try {
      const res = await apiJson<{sync: MobileInventorySyncPayload}>(
        `/api/inventory/requisitions/${encodeURIComponent(reqId)}`,
        {method: 'PATCH', body: JSON.stringify(input)},
      );
      persistCache(res.sync);
      setReqSheetMode(null);
      setEditingReq(null);
      setToast({text: 'บันทึกการแก้ไขใบเบิกและอัปเดตยอดจอง FIFO แล้ว'});
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteReq(reqId: string) {
    setBusy(true);
    try {
      const res = await apiJson<{sync: MobileInventorySyncPayload}>(
        `/api/inventory/requisitions/${encodeURIComponent(reqId)}`,
        {method: 'DELETE'},
      );
      persistCache(res.sync);
      setReqSheetMode(null);
      setEditingReq(null);
      setToast({text: 'ยกเลิกใบเบิกและคืนยอดจองเข้าคลังแล้ว'});
    } catch (e) {
      setToast({text: e instanceof Error ? e.message : 'ยกเลิกใบเบิกไม่สำเร็จ', error: true});
    } finally {
      setBusy(false);
    }
  }

  async function handleCommitReq(requisitionId: string, signedPhotoUrl?: string) {
    setBusy(true);
    try {
      const res = await apiJson<{sync: MobileInventorySyncPayload}>('/api/inventory/requisitions', {
        method: 'PATCH',
        body: JSON.stringify({
          requisitionId,
          action: 'COMMIT_AFTER_SIGNATURE',
          signedPhotoUrl,
        }),
      });
      persistCache(res.sync);
      setToast({text: 'ยืนยันเซ็นรับและตัดสต๊อกเรียบร้อยแล้ว'});
    } catch (e) {
      setToast({text: e instanceof Error ? e.message : 'ดำเนินการไม่สำเร็จ', error: true});
    } finally {
      setBusy(false);
    }
  }

  async function handleLoanOut(input: {assetId: string; borrowerName: string; purpose: string}) {
    setBusy(true);
    try {
      const res = await apiJson<{sync: MobileInventorySyncPayload}>('/api/inventory/assets-quick', {
        method: 'POST',
        body: JSON.stringify(input),
      });
      persistCache(res.sync);
      setToast({text: 'บันทึกการยืมครุภัณฑ์แล้ว'});
    } finally {
      setBusy(false);
    }
  }

  async function handleReturnAsset(loanId: string) {
    setBusy(true);
    try {
      const res = await apiJson<{sync: MobileInventorySyncPayload}>('/api/inventory/assets-quick', {
        method: 'PATCH',
        body: JSON.stringify({loanId}),
      });
      persistCache(res.sync);
      setToast({text: 'บันทึกการรับคืนครุภัณฑ์แล้ว'});
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mi-app">
      <header className="mi-header">
        <div className="mi-header-top">
          <div className="mi-brand">
            <h1>คลังพัสดุกองสวัสดิการฯ</h1>
            <span
              className={`mi-sync-badge ${syncState === 'syncing' ? 'is-syncing' : syncState === 'offline' ? 'is-offline' : ''}`}
            >
              <span className="mi-dot" />
              {syncState === 'syncing'
                ? 'กำลังซิงก์…'
                : syncState === 'offline'
                  ? 'ออฟไลน์'
                  : payload?.storageMode === 'google-sheets'
                    ? 'ซิงก์ Sheets'
                    : 'ซิงก์แล้ว'}
            </span>
          </div>

          <div className="mi-header-actions">
            <button
              type="button"
              className="mi-icon-btn"
              aria-label="รายชื่อเจ้าหน้าที่"
              title="รายชื่อเจ้าหน้าที่ (DB)"
              onClick={() => setStaffSheetOpen(true)}
            >
              <Users size={15} />
            </button>
            <button
              type="button"
              className="mi-icon-btn"
              aria-label="รีเฟรชข้อมูล"
              onClick={() => void syncNow(true)}
            >
              <RefreshCw size={15} />
            </button>
            {process.env.NEXT_PUBLIC_APP_MODE === 'INVENTORY_ONLY' ? (
              <span
                className="mi-sync-badge"
                style={{background: '#eff6ff', color: '#1d4ed8'}}
                title="โหมดคลังพัสดุออนไลน์ (ซิงก์ Google Sheets)"
              >
                ออนไลน์
              </span>
            ) : (
              <Link
                href="/?view=inventory"
                className="mi-icon-btn"
                title="เปิดโหมด PC พิมพ์ฟอร์ม"
                aria-label="เปิดโหมด PC พิมพ์ฟอร์ม"
              >
                <Monitor size={15} />
                <span>PC</span>
              </Link>
            )}
          </div>
        </div>

        {(tab === 'withdraw' || tab === 'manage') && (
          <>
            <div className="mi-search-row">
              <Search size={16} className="mi-search-icon" />
              <input
                type="search"
                className="mi-search-input"
                aria-label="ค้นหาชื่อพัสดุ"
                placeholder="ค้นหาชื่อพัสดุ รหัส หรือขนาด..."
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>

            <div className="mi-cat-strip" role="tablist" aria-label="หมวดวัสดุ">
              <button
                type="button"
                className={`mi-cat-pill ${categoryFilter === 'ALL' ? 'is-active' : ''}`}
                onClick={() => setCategoryFilter('ALL')}
              >
                ทั้งหมด
              </button>
              {usedCategories.map(c => (
                <button
                  key={c.code}
                  type="button"
                  className={`mi-cat-pill ${categoryFilter === c.code ? 'is-active' : ''}`}
                  onClick={() => setCategoryFilter(c.code)}
                >
                  {c.code} {c.categoryName.replace(/^วัสดุ/, '')}
                </button>
              ))}
            </div>
          </>
        )}
      </header>

      <main className="mi-main">
        {toast && (
          <div className={`mi-toast ${toast.error ? 'mi-toast-err' : 'mi-toast-ok'}`} role="status">
            <span>{toast.text}</span>
          </div>
        )}

        {tab === 'withdraw' && (
          <QuickWithdrawView
            materials={filteredMaterials}
            cart={cart}
            onSetCartQty={handleSetCartQty}
            onQuickEditPhoto={item => {
              setEditingItem(item);
              setItemSheetOpen(true);
            }}
          />
        )}

        {tab === 'pending' && (
          <PendingQueueView
            requisitions={payload?.pendingRequisitions ?? []}
            materials={materials}
            busy={busy}
            onUploadSignedPhoto={handleUploadPhoto}
            onEdit={req => {
              setEditingReq(req);
              setReqSheetMode('edit');
            }}
            onCommit={handleCommitReq}
            onCancel={handleDeleteReq}
          />
        )}

        {tab === 'manage' && (
          <StockManageView
            materials={filteredMaterials}
            timeline={timeline.filter(ev => {
              if (categoryFilter !== 'ALL' && ev.categoryCode !== categoryFilter) return false;
              const q = search.trim().toLowerCase();
              if (!q) return true;
              return [ev.materialName, ev.docNo, ev.actorOrSource].join(' ').toLowerCase().includes(q);
            })}
            latestByMaterial={latestByMaterial}
            viewTab={manageViewTab}
            onViewTabChange={setManageViewTab}
            busy={busy}
            onOpenIntake={matId => {
              setIntakeMaterialId(matId);
              setIntakeOpen(true);
            }}
            onOpenCreateItem={() => {
              setEditingItem(null);
              setItemSheetOpen(true);
            }}
            onOpenDetail={item => {
              setDrawerMaterialId(item.id);
            }}
          />
        )}

        {tab === 'assets' && (
          <QuickAssetView
            assets={payload?.assets ?? []}
            activeLoans={payload?.activeLoans ?? []}
            busy={busy}
            onLoanOut={handleLoanOut}
            onReturnAsset={handleReturnAsset}
          />
        )}
      </main>

      {tab === 'withdraw' && cartEntries.length > 0 && (
        <div className="mi-cart-bar" role="region" aria-label="ตะกร้าเบิกพัสดุ">
          <div style={{fontSize: '0.84rem', fontWeight: 700}}>
            เลือกแล้ว {cartEntries.length} รายการ (รวม {cartTotalUnits} ชิ้น)
          </div>
          <button
            type="button"
            onClick={() => {
              setEditingReq(null);
              setReqSheetMode('create');
            }}
          >
            ดำเนินการเบิก &gt;
          </button>
        </div>
      )}

      <nav className="mi-nav" aria-label="เมนูหลักมือถือ">
        <button
          type="button"
          className={`mi-nav-btn ${tab === 'withdraw' ? 'is-active' : ''}`}
          onClick={() => setTab('withdraw')}
        >
          <ShoppingBag size={20} />
          <span>เบิกด่วน</span>
        </button>
        <button
          type="button"
          className={`mi-nav-btn ${tab === 'pending' ? 'is-active' : ''}`}
          onClick={() => setTab('pending')}
        >
          <ClipboardCheck size={20} />
          <span>รอเซ็นรับ</span>
          {pendingCount > 0 && (
            <span className="mi-badge" data-testid="pending-badge">
              {pendingCount}
            </span>
          )}
        </button>
        <button
          type="button"
          className={`mi-nav-btn ${tab === 'manage' ? 'is-active' : ''}`}
          onClick={() => setTab('manage')}
        >
          <Boxes size={20} />
          <span>นำเข้า / จัดการ</span>
        </button>
        <button
          type="button"
          className={`mi-nav-btn ${tab === 'assets' ? 'is-active' : ''}`}
          onClick={() => setTab('assets')}
        >
          <Laptop size={20} />
          <span>ยืมครุภัณฑ์</span>
        </button>
      </nav>

      {reqSheetMode && (
        <RequisitionFormSheet
          mode={reqSheetMode}
          initialCart={cart}
          editingRequisition={editingReq}
          materials={materials}
          activeLots={payload?.activeLots ?? []}
          staffDirectory={staffDirectory}
          busy={busy}
          onCreateStaff={handleCreateStaff}
          onOpenStaffDirectory={() => setStaffSheetOpen(true)}
          onSubmitCreate={handleSubmitCreateReq}
          onSubmitEdit={handleSubmitEditReq}
          onDeleteRequisition={handleDeleteReq}
          onClose={() => {
            setReqSheetMode(null);
            setEditingReq(null);
          }}
        />
      )}

      {staffSheetOpen && (
        <StaffDirectorySheet
          staffDirectory={staffDirectory}
          busy={busy}
          onCreate={handleCreateStaff}
          onUpdate={handleUpdateStaff}
          onDelete={handleDeleteStaff}
          onClose={() => setStaffSheetOpen(false)}
        />
      )}

      {itemSheetOpen && (
        <ItemFormSheet
          editing={editingItem}
          busy={busy}
          onUploadPhoto={handleUploadPhoto}
          onSave={handleSaveItem}
          onClose={() => {
            setItemSheetOpen(false);
            setEditingItem(null);
          }}
        />
      )}

      {drawerMaterial && (
        <MaterialDetailDrawer
          material={drawerMaterial}
          state={domainStateForDrawer}
          variant="sheet"
          busy={busy}
          onClose={() => setDrawerMaterialId(null)}
          onUpdate={handleUpdateMaterialFromDrawer}
          onDelete={handleConfirmedDeleteItem}
          onUploadPhoto={handleUploadPhoto}
          onOpenIntake={matId => {
            setIntakeMaterialId(matId);
            setIntakeOpen(true);
          }}
        />
      )}

      {intakeOpen && (
        <QuickIntakeSheet
          materials={materials}
          initialMaterialId={intakeMaterialId}
          busy={busy}
          onSubmit={handleQuickIntake}
          onClose={() => {
            setIntakeOpen(false);
            setIntakeMaterialId(undefined);
          }}
        />
      )}
    </div>
  );
}
