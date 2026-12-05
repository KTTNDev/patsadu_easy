'use client';
import {useCallback, useEffect, useMemo, useState} from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ClipboardCheck,
  Download,
  FileBarChart2,
  Laptop,
  Monitor,
  MoreVertical,
  Printer,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Users,
  X,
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
  OptWsAgencyMeta,
  Requisition,
  StaffMember,
  StockLotSourceType,
} from '@/lib/inventory/types';
import {
  MaterialDetailDrawer,
  type MaterialUpdatePatch,
} from '../MaterialDetailDrawer';
import {ChalongLoadingOverlay} from '../ChalongLoadingOverlay';
import {DeveloperCreditFooter} from '../DeveloperCreditFooter';
import {QuickWithdrawView} from './views/QuickWithdrawView';
import {
  StockInspectAndManageView,
  type InspectSubTab,
} from './views/StockInspectAndManageView';
import type {AssetFormSaveInput} from './sheets/AssetFormSheet';
import {QuickAssetView} from './views/QuickAssetView';
import {MobileReportsCutOffView} from './views/MobileReportsCutOffView';
import {RequisitionFormSheet} from './sheets/RequisitionFormSheet';
import {StaffDirectorySheet} from './sheets/StaffDirectorySheet';
import {ItemFormSheet} from './sheets/ItemFormSheet';
import {QuickIntakeSheet} from './sheets/QuickIntakeSheet';
import {MobileA4PrintSheet} from './sheets/MobileA4PrintSheet';
import {OptWsSettingsSheet} from './sheets/OptWsSettingsSheet';
import {SecurityAuditSheet} from './sheets/SecurityAuditSheet';
import './mobile-inventory.css';

type MobileTab = 'withdraw' | 'inspect' | 'reports' | 'assets';

interface PrintTarget {
  title: string;
  payload: Record<string, unknown>;
  docxFilename: string;
}

interface LastCreatedReqSummary {
  id: string;
  runningNo: string;
  fiscalYearBE: number;
  requesterName: string;
}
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
  const [inspectSubTab, setInspectSubTab] = useState<InspectSubTab>('cycle');
  const [payload, setPayload] = useState<MobileInventorySyncPayload | null>(null);
  const [syncState, setSyncState] = useState<'synced' | 'syncing' | 'offline'>('syncing');
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState('กำลังดำเนินการ…');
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
  const [printTarget, setPrintTarget] = useState<PrintTarget | null>(null);
  const [settingsSheetOpen, setSettingsSheetOpen] = useState(false);
  const [securitySheetOpen, setSecuritySheetOpen] = useState(false);
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [lastCreatedReq, setLastCreatedReq] = useState<LastCreatedReqSummary | null>(null);
  const [toast, setToast] = useState<{text: string; error?: boolean} | null>(null);
  const [installPrompt, setInstallPrompt] = useState<{
    prompt: () => Promise<void>;
    userChoice: Promise<{outcome: 'accepted' | 'dismissed'}>;
  } | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const qTab = params.get('tab');
    if (qTab === 'withdraw' || qTab === 'inspect' || qTab === 'reports' || qTab === 'assets') {
      setTab(qTab);
    } else if (qTab === 'pending') {
      setTab('inspect');
      setInspectSubTab('pending');
    } else if (qTab === 'manage') {
      setTab('inspect');
      setInspectSubTab('manage');
    }
    const qItem = params.get('itemId');
    if (qItem && qTab === 'withdraw') {
      setCart(prev => ({...prev, [qItem]: (prev[qItem] ?? 0) + 1}));
    }
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(
        e as unknown as {
          prompt: () => Promise<void>;
          userChoice: Promise<{outcome: 'accepted' | 'dismissed'}>;
        },
      );
    };
    const onInstalled = () => setInstallPrompt(null);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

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
    code?: string;
    name: string;
    categoryCode: CategoryCode;
    categoryType: string;
    specification: string;
    unit: string;
    storageLocation: string;
    maxStockQty?: number | null;
    minStockQty: number;
    photoDriveFileId?: string;
    photoUrl?: string;
  }) {
    setBusyLabel(input.id ? 'กำลังบันทึกการแก้ไขวัสดุ…' : 'กำลังเพิ่มรายการวัสดุใหม่…');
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
    fiscalYearBE?: number;
    receivedDate?: string;
    initialQty: number;
    unitPrice: number;
    sourceType: StockLotSourceType;
    vendorName?: string;
    referenceDocNo: string;
  }) {
    setBusyLabel('กำลังรับพัสดุเข้าคลัง…');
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
    receiverPosition?: string;
    receiverId?: string;
    purpose: string;
    mode: 'RESERVE' | 'COMMIT_NOW';
    lines: Array<{materialId: string; requestedQty: number}>;
  }) {
    setBusyLabel(input.mode === 'COMMIT_NOW' ? 'กำลังตัดสต๊อกและบันทึกใบเบิก…' : 'กำลังบันทึกใบเบิกและจองยอด FIFO…');
    setBusy(true);
    try {
      const res = await apiJson<{createdId?: string; sync: MobileInventorySyncPayload}>(
        '/api/inventory/requisitions',
        {
          method: 'POST',
          body: JSON.stringify(input),
        },
      );
      persistCache(res.sync);
      setCart({});
      setReqSheetMode(null);
      const created =
        (res.sync.requisitions ?? []).find(r => r.id === res.createdId) ??
        (res.sync.pendingRequisitions ?? []).find(r => r.id === res.createdId) ??
        null;
      if (created) {
        setLastCreatedReq({
          id: created.id,
          runningNo: created.requisitionRunningNo,
          fiscalYearBE: created.fiscalYearBE,
          requesterName: created.requesterName,
        });
      }
      setToast({
        text:
          input.mode === 'COMMIT_NOW'
            ? 'ยืนยันเบิกและตัดสต๊อกเรียบร้อยแล้ว'
            : 'จองยอดเรียบร้อย — กดปุ่มพิมพ์ใบเบิก (INV-01) ได้ทันที',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleDownloadDocx(exportPayload: Record<string, unknown>, filename: string) {
    setBusyLabel('กำลังสร้างไฟล์ Word (.docx)…');
    setBusy(true);
    try {
      const res = await fetch('/api/inventory/export/docx', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(exportPayload),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as {
          error?: string;
          issues?: Array<{messageTh?: string}>;
        };
        throw new Error(
          err.error || err.issues?.[0]?.messageTh || 'สร้างไฟล์ Word (.docx) ไม่สำเร็จ',
        );
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      setToast({text: `ดาวน์โหลด ${filename} เรียบร้อยแล้ว`});
    } catch (e) {
      setToast({
        text: e instanceof Error ? e.message : 'ดาวน์โหลดไฟล์ Word ไม่สำเร็จ',
        error: true,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitCycleCount(
    items: Array<{
      materialId: string;
      materialName: string;
      systemQty: number;
      actualQty: number;
      unit: string;
    }>,
  ) {
    setBusyLabel('กำลังบันทึกผลตรวจนับสต๊อก…');
    setBusy(true);
    try {
      const res = await apiJson<{
        ok: boolean;
        matchedCount: number;
        varianceCount: number;
      }>('/api/inventory/inspect', {
        method: 'POST',
        body: JSON.stringify({items}),
      });
      setToast({
        text: `บันทึกผลตรวจนับแล้ว (ตรงกัน ${res.matchedCount} · คลาดเคลื่อน ${res.varianceCount})`,
      });
    } catch (e) {
      setToast({
        text: e instanceof Error ? e.message : 'บันทึกผลตรวจนับไม่สำเร็จ',
        error: true,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleRollover(fromFiscalYearBE: number, toFiscalYearBE: number) {
    setBusyLabel(`กำลังปิดยอดและยกยอดไปปีงบ ${toFiscalYearBE}…`);
    setBusy(true);
    try {
      const res = await apiJson<{
        carriedLots: number;
        sync: MobileInventorySyncPayload;
      }>('/api/inventory/rollover', {
        method: 'POST',
        body: JSON.stringify({fromFiscalYearBE, toFiscalYearBE}),
      });
      persistCache(res.sync);
      setToast({
        text: `ปิดยอดและยกยอดคงเหลือจำนวน ${res.carriedLots} ล็อต ไปปีงบประมาณ ${toFiscalYearBE} เรียบร้อยแล้ว`,
      });
    } catch (e) {
      setToast({
        text: e instanceof Error ? e.message : 'ปิดยอดสิ้นปีงบประมาณไม่สำเร็จ',
        error: true,
      });
    } finally {
      setBusy(false);
    }
  }

  function openRequisitionPrint(req: {
    id: string;
    runningNo: string;
    fiscalYearBE: number;
  }) {
    setPrintTarget({
      title: `ใบเบิกวัสดุ ${req.runningNo}/${req.fiscalYearBE} (INV-01)`,
      payload: {
        kind: 'INV-01',
        requisitionId: req.id,
      },
      docxFilename: `INV-01-${req.runningNo}-${req.fiscalYearBE}.docx`,
    });
  }

  function openStockCardPrint(material: MaterialItem) {
    const fy =
      Math.max(
        new Date().getFullYear() + 543 + (new Date().getMonth() >= 9 ? 1 : 0),
        ...domainStateForDrawer.lots
          .filter(l => l.materialId === material.id)
          .map(l => l.fiscalYearBE),
      ) || 2569;
    setPrintTarget({
      title: `บัญชีวัสดุ (INV-02 แนวนอน) — ${material.name}`,
      payload: {
        kind: 'INV-02',
        materialId: material.id,
        fiscalYearBE: fy,
        landscape: true,
      },
      docxFilename: `INV-02-${material.code || material.id}-${fy}.docx`,
    });
  }

  async function handleSaveReportSettings(next: OptWsAgencyMeta) {
    setBusyLabel('กำลังบันทึกค่าหัวแบบฟอร์ม & ผู้ลงนาม…');
    setBusy(true);
    try {
      const res = await apiJson<{sync: MobileInventorySyncPayload}>('/api/inventory/settings', {
        method: 'PATCH',
        body: JSON.stringify(next),
      });
      persistCache(res.sync);
      setSettingsSheetOpen(false);
      setToast({text: 'บันทึกค่าหัวแบบฟอร์มและผู้ลงนามเรียบร้อยแล้ว'});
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
      receiverPosition?: string;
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

  async function handleSaveAsset(input: AssetFormSaveInput) {
    setBusyLabel(input.id ? 'กำลังบันทึกการแก้ไขครุภัณฑ์…' : 'กำลังเพิ่มครุภัณฑ์ใหม่…');
    setBusy(true);
    try {
      const res = await apiJson<{sync: MobileInventorySyncPayload}>('/api/inventory/assets-quick', {
        method: 'POST',
        body: JSON.stringify({
          action: input.id ? 'UPDATE' : 'CREATE',
          assetId: input.id,
          ...input,
        }),
      });
      persistCache(res.sync);
      setToast({text: input.id ? 'บันทึกการแก้ไขครุภัณฑ์แล้ว' : 'เพิ่มครุภัณฑ์เข้าทะเบียนแล้ว'});
    } finally {
      setBusy(false);
    }
  }

  async function handleMoveAssetLocation(input: {
    assetId: string;
    toLocation: string;
    movedBy: string;
    note?: string;
  }) {
    setBusyLabel('กำลังบันทึกการย้ายที่เก็บครุภัณฑ์…');
    setBusy(true);
    try {
      const res = await apiJson<{sync: MobileInventorySyncPayload}>('/api/inventory/assets-quick', {
        method: 'POST',
        body: JSON.stringify({
          action: 'MOVE_LOCATION',
          ...input,
        }),
      });
      persistCache(res.sync);
      setToast({text: `ย้ายที่เก็บไปที่ "${input.toLocation}" เรียบร้อยแล้ว`});
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteAsset(input: {
    assetId: string;
    confirmationText: string;
    reason?: string;
  }) {
    setBusyLabel('กำลังดำเนินการลบ/จัดเก็บครุภัณฑ์…');
    setBusy(true);
    try {
      const res = await apiJson<{action: 'DELETED' | 'ARCHIVED'; sync: MobileInventorySyncPayload}>(
        '/api/inventory/assets-quick',
        {
          method: 'DELETE',
          body: JSON.stringify({
            id: input.assetId,
            confirmationText: input.confirmationText,
            reason: input.reason,
          }),
        },
      );
      persistCache(res.sync);
      setToast({
        text:
          res.action === 'ARCHIVED'
            ? 'จัดเก็บ (Archive) ครุภัณฑ์เรียบร้อยแล้ว'
            : 'ลบครุภัณฑ์ออกจากทะเบียนถาวรแล้ว',
      });
    } finally {
      setBusy(false);
    }
  }

  function openAssetLoanPrint(loanId: string) {
    const loan = (payload?.assetLoans ?? []).find(l => l.id === loanId);
    const runNo = loan ? `${loan.loanRunningNo}/${loan.fiscalYearBE}` : loanId;
    setPrintTarget({
      title: `ใบยืมครุภัณฑ์ ${runNo} (INV-03)`,
      payload: {
        kind: 'INV-03',
        loanId,
      },
      docxFilename: `INV-03-${loan?.loanRunningNo ?? 'loan'}-${loan?.fiscalYearBE ?? ''}.docx`,
    });
  }

  async function handleLoanOut(input: {assetId: string; borrowerName: string; purpose: string}) {
    setBusy(true);
    try {
      const res = await apiJson<{sync: MobileInventorySyncPayload}>('/api/inventory/assets-quick', {
        method: 'POST',
        body: JSON.stringify({action: 'LOAN', ...input}),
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

  function handleNavTabPress(nextTab: MobileTab) {
    if (tab === nextTab) {
      window.scrollTo({top: 0, behavior: 'smooth'});
      document.documentElement.scrollTo?.({top: 0, behavior: 'smooth'});
      return;
    }
    setTab(nextTab);
    window.scrollTo({top: 0, behavior: 'instant' as ScrollBehavior});
  }

  return (
    <div className="mi-app">
      <ChalongLoadingOverlay
        visible={(payload === null && syncState === 'syncing') || busy}
        label={busy ? busyLabel : 'กำลังซิงก์ข้อมูลคลังพัสดุ…'}
      />
      <header className="mi-header">
        <div className="mi-header-top">
          <div className="mi-brand">
            <img
              src="/icons/work-inventory-logo.jpg"
              alt="ทำงาน ทำงาน ทำงาน — คลังพัสดุฉลอง"
              width={28}
              height={28}
              style={{
                width: 28,
                height: 28,
                borderRadius: 8,
                objectFit: 'cover',
                border: '1px solid rgba(203, 213, 225, 0.9)',
                flexShrink: 0,
              }}
            />
            <h1>คลังพัสดุกองสวัสดิการฯ</h1>
            <span
              className={`mi-dot ${syncState === 'syncing' ? 'is-syncing' : syncState === 'offline' ? 'is-offline' : ''}`}
              title={
                syncState === 'syncing'
                  ? 'กำลังซิงก์…'
                  : syncState === 'offline'
                    ? 'ออฟไลน์'
                    : payload?.storageMode === 'google-sheets'
                      ? 'ซิงก์ Google Sheets แล้ว'
                      : 'พร้อมใช้งาน'
              }
              style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                display: 'inline-block',
                flexShrink: 0,
                background:
                  syncState === 'offline'
                    ? '#e11d48'
                    : syncState === 'syncing'
                      ? '#d97706'
                      : '#10b981',
              }}
            />
          </div>

          <div className="mi-header-actions" style={{position: 'relative'}}>
            {installPrompt && (
              <button
                type="button"
                className="mi-icon-btn"
                style={{background: '#0F766E', borderColor: '#0F766E', color: '#fff'}}
                aria-label="ติดตั้งแอปลงหน้าจอมือถือ"
                onClick={async () => {
                  await installPrompt.prompt();
                  const choice = await installPrompt.userChoice;
                  if (choice.outcome === 'accepted') setInstallPrompt(null);
                }}
              >
                <Download size={14} strokeWidth={1.75} />
                <span>ติดตั้ง</span>
              </button>
            )}
            <button
              type="button"
              className="mi-icon-btn"
              aria-label="รีเฟรชข้อมูล"
              onClick={() => void syncNow(true)}
            >
              <RefreshCw size={16} strokeWidth={1.75} />
            </button>
            <button
              type="button"
              className="mi-icon-btn"
              aria-label="เมนูเพิ่มเติม"
              aria-expanded={headerMenuOpen}
              aria-haspopup="menu"
              onClick={() => setHeaderMenuOpen(prev => !prev)}
            >
              <MoreVertical size={16} strokeWidth={1.75} />
            </button>

            {headerMenuOpen && (
              <div className="mi-overflow-menu" role="menu" aria-label="เมนูจัดการระบบ">
                <button
                  type="button"
                  role="menuitem"
                  className="mi-overflow-item"
                  aria-label="รายชื่อเจ้าหน้าที่"
                  onClick={() => {
                    setHeaderMenuOpen(false);
                    setStaffSheetOpen(true);
                  }}
                >
                  <Users size={15} strokeWidth={1.75} />
                  <span>รายชื่อเจ้าหน้าที่</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="mi-overflow-item"
                  aria-label="ความปลอดภัยและประวัติการใช้งาน"
                  onClick={() => {
                    setHeaderMenuOpen(false);
                    setSecuritySheetOpen(true);
                  }}
                >
                  <ShieldCheck size={15} strokeWidth={1.75} />
                  <span>บัญชีและประวัติ</span>
                </button>
                {process.env.NEXT_PUBLIC_APP_MODE !== 'INVENTORY_ONLY' && (
                  <Link
                    href="/?view=inventory"
                    role="menuitem"
                    className="mi-overflow-item"
                    aria-label="เปิดโหมด PC พิมพ์ฟอร์ม"
                    onClick={() => setHeaderMenuOpen(false)}
                  >
                    <Monitor size={15} strokeWidth={1.75} />
                    <span>เปิดโหมด PC</span>
                  </Link>
                )}
              </div>
            )}
          </div>
        </div>

        {(tab === 'withdraw' || (tab === 'inspect' && inspectSubTab !== 'pending')) && (
          <>
            <div className="mi-search-row">
              <Search size={16} strokeWidth={1.75} className="mi-search-icon" />
              <input
                type="search"
                className="mi-search-input"
                aria-label="ค้นหาชื่อพัสดุ"
                placeholder="ค้นหาพัสดุ รหัส หรือที่เก็บ..."
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>

            <div className="mi-cat-strip" role="tablist" aria-label="หมวดวัสดุ">
              <button
                type="button"
                role="tab"
                aria-selected={categoryFilter === 'ALL'}
                className={`mi-cat-pill ${categoryFilter === 'ALL' ? 'is-active' : ''}`}
                onClick={() => setCategoryFilter('ALL')}
              >
                ทั้งหมด ({materials.filter(m => !m.isArchived).length})
              </button>
              {usedCategories.map(c => {
                const count = materials.filter(m => !m.isArchived && m.categoryCode === c.code).length;
                return (
                  <button
                    key={c.code}
                    type="button"
                    role="tab"
                    aria-selected={categoryFilter === c.code}
                    className={`mi-cat-pill ${categoryFilter === c.code ? 'is-active' : ''}`}
                    onClick={() => setCategoryFilter(c.code)}
                  >
                    {c.code} {c.categoryName.replace(/^วัสดุ/, '')} ({count})
                  </button>
                );
              })}
            </div>
          </>
        )}
      </header>

      {headerMenuOpen && (
        <div
          className="mi-menu-backdrop"
          aria-hidden="true"
          onClick={() => setHeaderMenuOpen(false)}
        />
      )}

      <main className="mi-main">
        {toast && (
          <div className={`mi-toast ${toast.error ? 'mi-toast-err' : 'mi-toast-ok'}`} role="status">
            <span>{toast.text}</span>
          </div>
        )}

        {tab === 'withdraw' && lastCreatedReq && (
          <div
            data-testid="last-created-req-banner"
            style={{
              background: '#eff6ff',
              border: '1.5px solid #93c5fd',
              borderRadius: 14,
              padding: '10px 12px',
              marginBottom: 10,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8}}>
              <div className="mi-num" style={{fontSize: '0.82rem', fontWeight: 700, color: '#065f46'}}>
                บันทึกใบเบิกที่ {lastCreatedReq.runningNo}/{lastCreatedReq.fiscalYearBE} ({lastCreatedReq.requesterName}) แล้ว
              </div>
              <button
                type="button"
                aria-label="ปิดแถบพิมพ์ใบเบิก"
                onClick={() => setLastCreatedReq(null)}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: '#475569',
                  cursor: 'pointer',
                  padding: 4,
                  display: 'inline-flex',
                }}
              >
                <X size={16} />
              </button>
            </div>
            <button
              type="button"
              className="mi-btn mi-btn-primary"
              style={{width: '100%'}}
              onClick={() => openRequisitionPrint(lastCreatedReq)}
            >
              <Printer size={16} /> พิมพ์ใบเบิกวัสดุ (INV-01)
            </button>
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

        {tab === 'inspect' && (
          <StockInspectAndManageView
            materials={filteredMaterials}
            allMaterials={materials}
            timeline={timeline.filter(ev => {
              if (categoryFilter !== 'ALL' && ev.categoryCode !== categoryFilter) return false;
              const q = search.trim().toLowerCase();
              if (!q) return true;
              return [ev.materialName, ev.docNo, ev.actorOrSource].join(' ').toLowerCase().includes(q);
            })}
            latestByMaterial={latestByMaterial}
            viewTab={manageViewTab}
            onViewTabChange={setManageViewTab}
            pendingRequisitions={payload?.pendingRequisitions ?? []}
            allRequisitions={payload?.requisitions ?? []}
            busy={busy}
            initialSubTab={inspectSubTab}
            onSubTabChange={setInspectSubTab}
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
            onUploadSignedPhoto={handleUploadPhoto}
            onEditRequisition={req => {
              setEditingReq(req);
              setReqSheetMode('edit');
            }}
            onPrintRequisition={req =>
              openRequisitionPrint({
                id: req.id,
                runningNo: req.requisitionRunningNo,
                fiscalYearBE: req.fiscalYearBE,
              })
            }
            onPrintFiscalYearBinder={(fy, includePending) =>
              setPrintTarget({
                title: `รวมใบเบิกวัสดุ ปีงบ ${fy}`,
                payload: {kind: 'INV-01_BINDER', fiscalYearBE: fy, includePending},
                docxFilename: `รวมใบเบิกวัสดุ-${fy}.docx`,
              })
            }
            onDownloadFiscalYearBinderDocx={(fy, includePending) =>
              handleDownloadDocx(
                {kind: 'INV-01_BINDER', fiscalYearBE: fy, includePending},
                `รวมใบเบิกวัสดุ-${fy}.docx`,
              )
            }
            onCommitRequisition={handleCommitReq}
            onCancelRequisition={handleDeleteReq}
            onSubmitCycleCount={handleSubmitCycleCount}
          />
        )}

        {tab === 'assets' && (
          <QuickAssetView
            assets={payload?.assets ?? []}
            assetLoans={payload?.assetLoans ?? []}
            activeLoans={payload?.activeLoans ?? []}
            savedLocations={payload?.savedLocations ?? []}
            staffDirectory={payload?.staffDirectory ?? []}
            busy={busy}
            onCreateStaff={handleCreateStaff}
            onUploadPhoto={handleUploadPhoto}
            onSaveAsset={handleSaveAsset}
            onMoveAssetLocation={handleMoveAssetLocation}
            onDeleteAsset={handleDeleteAsset}
            onLoanOut={handleLoanOut}
            onReturnAsset={handleReturnAsset}
            onPrintLoanForm={openAssetLoanPrint}
          />
        )}

        {tab === 'reports' && (
          <MobileReportsCutOffView
            state={domainStateForDrawer}
            busy={busy}
            onOpenPrint={target => setPrintTarget(target)}
            onDownloadDocx={handleDownloadDocx}
            onRollover={handleRollover}
            onOpenSettings={() => setSettingsSheetOpen(true)}
          />
        )}

        <DeveloperCreditFooter compact />
      </main>

      {tab === 'withdraw' && cartEntries.length > 0 && (
        <div className="mi-cart-bar" role="region" aria-label="ตะกร้าเบิกพัสดุ">
          <div className="mi-num" style={{fontSize: '0.84rem', fontWeight: 600}}>
            {cartEntries.length} รายการ · {cartTotalUnits} ชิ้น
          </div>
          <button
            type="button"
            aria-label="ดำเนินการเบิก"
            onClick={() => {
              setEditingReq(null);
              setReqSheetMode('create');
            }}
          >
            <span>เบิกเลย</span>
            <ArrowRight size={15} strokeWidth={2.2} />
          </button>
        </div>
      )}

      <nav className="mi-nav" aria-label="เมนูหลักมือถือ">
        <div className="mi-nav-inner">
          <button
            type="button"
            className={`mi-nav-btn ${tab === 'withdraw' ? 'is-active' : ''}`}
            aria-label="เบิกพัสดุ"
            aria-current={tab === 'withdraw' ? 'page' : undefined}
            onClick={() => handleNavTabPress('withdraw')}
          >
            <span className="mi-nav-icon-wrap">
              <ShoppingBag size={20} strokeWidth={1.75} />
            </span>
            <span>เบิกพัสดุ</span>
          </button>
          <button
            type="button"
            className={`mi-nav-btn ${tab === 'inspect' ? 'is-active' : ''}`}
            aria-label="ตรวจพัสดุ"
            aria-current={tab === 'inspect' ? 'page' : undefined}
            onClick={() => handleNavTabPress('inspect')}
          >
            <span className="mi-nav-icon-wrap">
              <ClipboardCheck size={20} strokeWidth={1.75} />
              {pendingCount > 0 && (
                <span className="mi-badge" data-testid="pending-badge">
                  {pendingCount}
                </span>
              )}
            </span>
            <span>ตรวจพัสดุ</span>
          </button>
          <button
            type="button"
            className={`mi-nav-btn ${tab === 'reports' ? 'is-active' : ''}`}
            aria-label="ดูรายงาน"
            aria-current={tab === 'reports' ? 'page' : undefined}
            onClick={() => handleNavTabPress('reports')}
          >
            <span className="mi-nav-icon-wrap">
              <FileBarChart2 size={20} strokeWidth={1.75} />
            </span>
            <span>ดูรายงาน</span>
          </button>
          <button
            type="button"
            className={`mi-nav-btn ${tab === 'assets' ? 'is-active' : ''}`}
            aria-label="ครุภัณฑ์"
            aria-current={tab === 'assets' ? 'page' : undefined}
            onClick={() => handleNavTabPress('assets')}
          >
            <span className="mi-nav-icon-wrap">
              <Laptop size={20} strokeWidth={1.75} />
            </span>
            <span>ครุภัณฑ์</span>
          </button>
        </div>
      </nav>

      {reqSheetMode && (
        <RequisitionFormSheet
          mode={reqSheetMode}
          initialCart={cart}
          editingRequisition={editingReq}
          materials={materials}
          activeLots={payload?.activeLots ?? []}
          staffDirectory={staffDirectory}
          defaultIssuerName={payload?.reportSettings?.defaultIssuerName}
          defaultIssuerPosition={payload?.reportSettings?.defaultIssuerPosition}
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
          onOpenPrintStockCard={matId => {
            const mat = domainStateForDrawer.materials.find(m => m.id === matId);
            if (mat) openStockCardPrint(mat);
          }}
          onDownloadStockCardDocx={matId => {
            const mat = domainStateForDrawer.materials.find(m => m.id === matId);
            const fy =
              Math.max(
                new Date().getFullYear() + 543 + (new Date().getMonth() >= 9 ? 1 : 0),
                ...domainStateForDrawer.lots
                  .filter(l => l.materialId === matId)
                  .map(l => l.fiscalYearBE),
              ) || 2569;
            return handleDownloadDocx(
              {kind: 'INV-02', materialId: matId, fiscalYearBE: fy, landscape: true},
              `INV-02-${mat?.code || matId}-${fy}.docx`,
            );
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

      {settingsSheetOpen && (
        <OptWsSettingsSheet
          staffDirectory={staffDirectory}
          initial={
            payload?.reportSettings ?? {
              divisionName: 'กองสวัสดิการสังคม',
              localOrgName: 'เทศบาลตำบลฉลอง',
              parentGovName: 'เทศบาลตำบลฉลอง',
              district: 'เมืองภูเก็ต',
              province: 'ภูเก็ต',
              postalCode: '83130',
              coordinatorName: '',
              coordinatorPosition: '',
              phone: '',
              fax: '',
              preparerName: '',
              preparerPosition: '',
              financeDirectorName: '',
              clerkName: '',
              executiveName: '',
              defaultIssuerName: 'นางสาววีนัส ลิมปนะวิทย์',
              defaultIssuerPosition: 'ผู้ช่วยเจ้าพนักงานธุรการ',
            }
          }
          busy={busy}
          onSave={handleSaveReportSettings}
          onClose={() => setSettingsSheetOpen(false)}
        />
      )}

      {securitySheetOpen && (
        <SecurityAuditSheet
          onClose={() => setSecuritySheetOpen(false)}
          onAfterClearCache={async () => {
            await syncNow(true);
          }}
        />
      )}

      {printTarget && (
        <MobileA4PrintSheet
          title={printTarget.title}
          exportPayload={printTarget.payload}
          docxFilename={printTarget.docxFilename}
          onClose={() => setPrintTarget(null)}
        />
      )}
    </div>
  );
}
