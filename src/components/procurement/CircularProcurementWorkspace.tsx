'use client';
import {useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileCheck2,
  FileText,
  Info,
  LoaderCircle,
  Plus,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {SavedDraft} from '@/lib/document';
import {documentHtml, type DocumentAssets} from '@/lib/render-document';
import {useSaveShortcut} from '@/lib/save-shortcut';
import type {WorkspaceMaster} from '@/lib/procurement/workspace/model';
import {procurementFetch, procurementJson} from '@/lib/procurement/storage/client-request';
import {
  ACTION_KIND_LABELS,
  CIRCULAR_DEFINITIONS,
  PAYMENT_MODE_LABELS,
  type CircularActionKind,
  type CircularCoreDocId,
  type CircularPaymentMode,
  type CircularStage,
  type CircularType,
} from '@/lib/procurement/circulars/regulations';
import {
  computeCircularAmounts,
  defaultActionForCircular,
  defaultExpenseItemForCircular,
  planCircularDates,
  type CircularCaseInput,
  type StoredCircularCase,
} from '@/lib/procurement/circulars/schema';
import {validateCircularCase, type CircularValidationIssue} from '@/lib/procurement/circulars/validator';
import {mapCircularCaseToCoreDrafts} from '@/lib/procurement/circulars/core-mapper';
import type {CircularCoreBinding} from '@/lib/procurement/circulars/storage';
import {SafeDeleteDialog} from '../ui/SafeDeleteDialog';
import {ChalongLoadingOverlay} from '../inventory/ChalongLoadingOverlay';
import {BackgroundActivityPill} from '../ui/BackgroundActivityPill';

const STAGE_META: Record<CircularStage, {label: string; badgeBg: string; badgeColor: string; dot: string}> = {
  BEFORE: {label: 'ก่อนดำเนินการ', badgeBg: '#EFF6FF', badgeColor: '#1D4ED8', dot: '#2563EB'},
  DURING: {label: 'วันดำเนินการ / หลักฐาน', badgeBg: '#FFFBEB', badgeColor: '#B45309', dot: '#D97706'},
  AFTER: {label: 'หลังดำเนินการ', badgeBg: '#ECFDF5', badgeColor: '#047857', dot: '#10B981'},
};

const FORM_TABS = [
  ['circular', '1 หนังสือเวียนและงบ'],
  ['items', '2 รายการ / ร้านค้า'],
  ['people', '3 ผู้รับผิดชอบ / ลงนาม'],
  ['dates', '4 วันที่ / ตรวจเวลา'],
  ['checklist', '5 เอกสารก่อน-หลัง'],
] as const;

type FormTabId = (typeof FORM_TABS)[number][0];

function todayIsoLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function fmtArabicMoney(n: number): string {
  return n.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2});
}

function fmtThaiDateArabicDigits(iso: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '-';
  const [y, m, d] = iso.split('-').map(Number);
  const months = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  return `${d} ${months[m - 1]} ${y + 543}`;
}

function createNewCircularRecord(master: WorkspaceMaster, type: CircularType): StoredCircularCase {
  const today = todayIsoLocal();
  const paymentMode: CircularPaymentMode = 'DIRECT_DISBURSE';
  const planned = planCircularDates(type, paymentMode, today);
  const byId = new Map(master.people.map(p => [p.id, p]));
  const fallbackPerson = master.people[0] ?? {id: 'p-default', fullName: 'เจ้าหน้าที่พัสดุ', position: 'นักวิชาการพัสดุ'};
  const pick = (key: keyof typeof master.signatories) => byId.get(master.signatories[key]) ?? fallbackPerson;
  const officer = pick('procurementOfficer');
  const budgetLine = master.budgetLines[0] ?? {
    id: 'budget-default',
    fiscalYearBE: new Date().getFullYear() + 543,
    planName: 'แผนงานสังคมสงเคราะห์',
    workName: 'งานสวัสดิการสังคมและสังคมสงเคราะห์',
    categoryGroup: 'งบดำเนินงาน',
    categoryType: 'ค่าวัสดุสำนักงาน',
    allocatedAmount: 100000,
    transferInAmount: 0,
    transferOutAmount: 0,
  };
  const vendor = master.vendors[0] ?? {
    id: 'vendor-default',
    shopName: '',
    contactPersonName: '',
    contactPersonTitle: 'ผู้จัดการ',
    businessTypeTag: 'ขายปลีก',
    address: '',
    phone: '',
    taxId: '',
    isVatRegistered: false,
    isSmeRegistered: false,
  };

  const defaultTitle =
    type === 'W804'
      ? 'วัสดุสำนักงานเพื่อใช้ในการปฏิบัติราชการ'
      : type === 'W119_TABLE1'
        ? 'น้ำดื่มสำหรับใช้ในสำนักงาน'
        : 'อาหารว่างและเครื่องดื่มสำหรับการประชุมราชการ';

  const defaultItemDesc =
    type === 'W804'
      ? 'กระดาษถ่ายเอกสาร A4 80 แกรม'
      : type === 'W119_TABLE1'
        ? 'น้ำดื่มบรรจุขวด ขนาด 600 มล.'
        : 'อาหารว่างและเครื่องดื่มสำหรับผู้เข้าร่วมประชุม';

  return {
    version: 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    agency: structuredClone(master.agency),
    caseInput: {
      id: `circ-${crypto.randomUUID().slice(0, 8)}`,
      circularType: type,
      actionKind: defaultActionForCircular(type),
      paymentMode,
      expenseItemCode: defaultExpenseItemForCircular(type),
      title: defaultTitle,
      purposeText: 'เพื่อใช้ในการปฏิบัติราชการของกองสวัสดิการสังคม เทศบาลตำบลฉลอง',
      assignedOfficerName: officer.fullName,
      assignedOfficerPosition: officer.position,
      budgetLine: structuredClone(budgetLine),
      budgetSpentBefore: 0,
      items: [
        {
          id: crypto.randomUUID(),
          description: defaultItemDesc,
          quantity: type === 'W119_TABLE2' ? 30 : 10,
          unit: type === 'W119_TABLE2' ? 'ชุด' : 'แพ็ค',
          unitPrice: type === 'W119_TABLE2' ? 50 : 120,
        },
      ],
      vendor: structuredClone(vendor),
      dates: {
        beforeApprovalNo: '',
        beforeApprovalDate: planned.beforeApprovalDate ?? '',
        loanRequestNo: '',
        loanRequestDate: planned.loanRequestDate ?? '',
        loanContractNo: '',
        loanClearanceDays: 15,
        executionDate: planned.executionDate ?? today,
        receiptNo: '',
        receiptDate: planned.receiptDate ?? today,
        afterReportNo: '',
        afterReportDate: planned.afterReportDate ?? '',
        disbursementNo: '',
        disbursementDate: planned.disbursementDate ?? today,
      },
      signatories: {
        procurementOfficer: structuredClone(officer),
        divisionDirector: structuredClone(pick('divisionDirector')),
        municipalClerk: structuredClone(pick('municipalClerk')),
        mayor: structuredClone(pick('mayor')),
      },
      checkedEvidenceIds: [],
      note: '',
    },
  };
}

export function CircularProcurementWorkspace({
  master,
  assets,
  requestedCircularCase,
  onRequestedCircularHandled,
  onBackToNormal,
  onDirty,
  onBusy,
  onOpenDocument,
  onDraftsChanged,
}: {
  master: WorkspaceMaster;
  assets: DocumentAssets;
  requestedCircularCase?: {caseId: string; docId?: string} | null;
  onRequestedCircularHandled?: () => void;
  onBackToNormal: () => void;
  onDirty: (v: boolean) => void;
  onBusy: (v: boolean) => void;
  onOpenDocument?: (draft: SavedDraft) => boolean | void;
  onDraftsChanged?: (drafts: SavedDraft[]) => void;
}) {
  const [cases, setCases] = useState<StoredCircularCase[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [record, setRecord] = useState<StoredCircularCase | null>(null);
  const [savedVersion, setSavedVersion] = useState<number | undefined>(undefined);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [bindingBusy, setBindingBusy] = useState(false);
  const [links, setLinks] = useState<CircularCoreBinding[]>([]);
  const [tab, setTab] = useState<FormTabId>('circular');
  const [selectedDocId, setSelectedDocId] = useState<CircularCoreDocId>('C804-1');
  const [filterType, setFilterType] = useState<'ALL' | CircularType>('ALL');
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<StoredCircularCase | null>(null);
  const [fitPreview, setFitPreview] = useState(true);
  const [previewWidth, setPreviewWidth] = useState(480);
  const [previewHeight, setPreviewHeight] = useState(1123);
  const previewContainerRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    onDirty(dirty);
  }, [dirty, onDirty]);

  useEffect(() => {
    onBusy(saving || bindingBusy);
  }, [saving, bindingBusy, onBusy]);

  async function reloadList() {
    setLoadingList(true);
    setError('');
    try {
      const data = await procurementJson<{cases: StoredCircularCase[]}>(
        '/api/procurement/circulars',
        {},
        'โหลดรายการชุดเอกสารหนังสือเวียนไม่สำเร็จ',
      );
      setCases(data.cases ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoadingList(false);
    }
  }

  useEffect(() => {
    void reloadList();
  }, []);

  async function loadBindings(caseId: string) {
    try {
      const data = await procurementJson<CircularCoreBinding[]>(
        `/api/procurement/circulars/core-drafts?caseId=${encodeURIComponent(caseId)}`,
        {},
        'โหลดร่างเอกสาร Core ไม่สำเร็จ',
      );
      setLinks(data);
      const savedDrafts = data.map(l => l.draft).filter((d): d is SavedDraft => Boolean(d));
      if (savedDrafts.length > 0) onDraftsChanged?.(savedDrafts);
      return data;
    } catch {
      setLinks([]);
      return [];
    }
  }

  async function openRecord(rec: StoredCircularCase, isNew = false, initialDocId?: string) {
    setRecord(structuredClone(rec));
    setSavedVersion(isNew ? undefined : rec.version);
    setDirty(isNew);
    setTab('circular');
    setMessage('');
    setError('');
    const mapped = mapCircularCaseToCoreDrafts(rec.caseInput, rec.agency);
    const firstDoc = (initialDocId as CircularCoreDocId) || mapped[0]?.docId || 'C804-1';
    setSelectedDocId(firstDoc);
    if (!isNew) {
      await loadBindings(rec.caseInput.id);
    } else {
      setLinks([]);
    }
  }

  useEffect(() => {
    if (!requestedCircularCase || loadingList) return;
    const found = cases.find(c => c.caseInput.id === requestedCircularCase.caseId);
    if (found) {
      void openRecord(found, false, requestedCircularCase.docId);
      onRequestedCircularHandled?.();
    } else {
      procurementJson<StoredCircularCase>(
        `/api/procurement/circulars?id=${encodeURIComponent(requestedCircularCase.caseId)}`,
        {},
        'ไม่พบชุดเอกสารหนังสือเวียน',
      )
        .then(rec => {
          void openRecord(rec, false, requestedCircularCase.docId);
          onRequestedCircularHandled?.();
        })
        .catch(() => {
          onRequestedCircularHandled?.();
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedCircularCase, loadingList]);

  useEffect(() => {
    const el = previewContainerRef.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setPreviewWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, [record]);

  useEffect(() => {
    const handler = (event: MessageEvent) => {
      if (event.source !== iframeRef.current?.contentWindow) return;
      if (event.data?.source === 'sarabun-preview' && Number.isFinite(event.data.height) && event.data.height > 0) {
        setPreviewHeight(event.data.height);
      }
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, []);

  function updateCase(mutator: (draft: CircularCaseInput) => void) {
    setRecord(prev => {
      if (!prev) return prev;
      const next = structuredClone(prev);
      mutator(next.caseInput);
      return next;
    });
    setDirty(true);
    setMessage('');
  }

  function switchCircular(nextType: CircularType) {
    updateCase(c => {
      c.circularType = nextType;
      const def = CIRCULAR_DEFINITIONS[nextType];
      if (!def.allowedActions.includes(c.actionKind)) {
        c.actionKind = defaultActionForCircular(nextType);
      }
      if (!def.allowedPaymentModes.includes(c.paymentMode)) {
        c.paymentMode = def.allowedPaymentModes[0];
      }
      if (!def.items.some(i => i.code === c.expenseItemCode)) {
        c.expenseItemCode = defaultExpenseItemForCircular(nextType);
      }
      const anchor = c.dates.beforeApprovalDate || c.dates.executionDate || todayIsoLocal();
      const planned = planCircularDates(nextType, c.paymentMode, anchor);
      c.dates = {...c.dates, ...planned};
    });
  }

  async function saveCurrent(): Promise<StoredCircularCase | null> {
    if (!record) return null;
    setSaving(true);
    setError('');
    try {
      const saved = await procurementJson<StoredCircularCase>(
        '/api/procurement/circulars',
        {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({record, expectedVersion: savedVersion}),
        },
        'บันทึกชุดเอกสารหนังสือเวียนไม่สำเร็จ',
      );
      setRecord(saved);
      setSavedVersion(saved.version);
      setDirty(false);
      setMessage('บันทึกข้อมูลชุดเอกสารหนังสือเวียนเรียบร้อยแล้ว');
      setCases(prev => [saved, ...prev.filter(c => c.caseInput.id !== saved.caseInput.id)]);
      return saved;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return null;
    } finally {
      setSaving(false);
    }
  }

  useSaveShortcut(async () => {
    if (!record) return;
    await saveCurrent();
  }, Boolean(record));

  async function createOrSyncCoreDrafts(mode: 'create' | 'sync') {
    if (!record) return;
    if (!compliance?.eligible) {
      setError('ยังมีข้อแจ้งเตือนสำคัญที่ยังไม่ผ่านเงื่อนไขระเบียบ กรุณาแก้ไขก่อนสร้างชุดเอกสาร Core');
      return;
    }
    setBindingBusy(true);
    setError('');
    try {
      const saved = dirty || savedVersion === undefined ? await saveCurrent() : record;
      if (!saved) return;
      const nextLinks = await procurementJson<CircularCoreBinding[]>(
        '/api/procurement/circulars/core-drafts',
        {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({caseId: saved.caseInput.id, caseVersion: saved.version, mode}),
        },
        mode === 'create' ? 'สร้างชุดร่างเอกสาร Core ไม่สำเร็จ' : 'อัปเดตเนื้อหาร่างเอกสารไม่สำเร็จ',
      );
      setLinks(nextLinks);
      const savedDrafts = nextLinks.map(l => l.draft).filter((d): d is SavedDraft => Boolean(d));
      if (savedDrafts.length > 0) onDraftsChanged?.(savedDrafts);
      setMessage(
        mode === 'create'
          ? `สร้างชุดร่างเอกสารในระบบเรียบร้อยแล้ว (${savedDrafts.length} ฉบับ) สามารถเปิดแก้ไขและส่งออก PDF / Word ได้ทันที`
          : `อัปเดตเนื้อหาชุดร่างเอกสารครบทั้ง ${savedDrafts.length} ฉบับเรียบร้อยแล้ว`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBindingBusy(false);
    }
  }

  async function downloadCoreDocument(draft: SavedDraft, format: 'pdf' | 'word') {
    setBindingBusy(true);
    setError('');
    try {
      const res = await procurementFetch(`/api/documents/${encodeURIComponent(draft.id)}/${format}`, {}, 120000);
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || 'ส่งออกเอกสารไม่สำเร็จ');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${draft.subject.slice(0, 60).replace(/[\\/:*?"<>|]/g, '-')}.${format === 'pdf' ? 'pdf' : 'docx'}`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBindingBusy(false);
    }
  }

  async function confirmDeleteCase() {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await procurementJson(
        `/api/procurement/circulars?id=${encodeURIComponent(deleteTarget.caseInput.id)}`,
        {method: 'DELETE'},
        'ลบรายการไม่สำเร็จ',
      );
      setCases(prev => prev.filter(c => c.caseInput.id !== deleteTarget.caseInput.id));
      if (record?.caseInput.id === deleteTarget.caseInput.id) {
        setRecord(null);
        setDirty(false);
      }
      setDeleteTarget(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  const amounts = useMemo(
    () => (record ? computeCircularAmounts(record.caseInput) : null),
    [record],
  );

  const compliance = useMemo(
    () => (record ? validateCircularCase(record.caseInput) : null),
    [record],
  );

  const mappedDrafts = useMemo(() => {
    if (!record) return [];
    try {
      return mapCircularCaseToCoreDrafts(record.caseInput, record.agency);
    } catch {
      return [];
    }
  }, [record]);

  useEffect(() => {
    if (mappedDrafts.length > 0 && !mappedDrafts.some(d => d.docId === selectedDocId)) {
      setSelectedDocId(mappedDrafts[0].docId);
    }
  }, [mappedDrafts, selectedDocId]);

  const activeMapped = mappedDrafts.find(d => d.docId === selectedDocId) ?? mappedDrafts[0] ?? null;
  const activeBinding = links.find(l => l.doc_id === activeMapped?.docId) ?? null;
  const activePreviewDraft = activeBinding?.draft ?? activeMapped?.draft ?? null;

  const previewHtml = useMemo(() => {
    if (!activePreviewDraft) return '';
    try {
      return documentHtml(activePreviewDraft, assets);
    } catch {
      return '';
    }
  }, [activePreviewDraft, assets]);

  function jumpToIssue(issue: CircularValidationIssue) {
    const f = issue.field ?? '';
    if (f.startsWith('dates')) setTab('dates');
    else if (f.startsWith('items') || f.startsWith('vendor')) setTab('items');
    else if (f.startsWith('assignedOfficer') || f.startsWith('signatories')) setTab('people');
    else setTab('circular');
    requestAnimationFrame(() => {
      const el = document.getElementById(`circ-${f}`);
      if (el) {
        el.scrollIntoView({block: 'center', behavior: 'smooth'});
        el.focus({preventScroll: true});
      }
    });
  }

  const filteredCases = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cases.filter(c => {
      if (filterType !== 'ALL' && c.caseInput.circularType !== filterType) return false;
      if (q) {
        const hay = [
          c.caseInput.title,
          c.caseInput.purposeText,
          c.caseInput.vendor.shopName,
          CIRCULAR_DEFINITIONS[c.caseInput.circularType].shortCode,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [cases, filterType, search]);

  // =========================================================================
  // VIEW 1: LIST & QUICK-START PICKER
  // =========================================================================
  if (!record) {
    return (
      <div className="pw-workspace" style={{maxWidth: 1360, margin: '0 auto'}}>
        <ChalongLoadingOverlay visible={loadingList} label="กำลังโหลดชุดเอกสารตามหนังสือเวียน…" />
        <BackgroundActivityPill visible={!loadingList && saving} label="กำลังบันทึกชุดเอกสาร…" />
        <SafeDeleteDialog
          open={Boolean(deleteTarget)}
          title="ลบชุดเอกสารหนังสือเวียน"
          itemName={deleteTarget?.caseInput.title || ''}
          description="ระบบจะลบข้อมูลฟอร์มชุดเอกสารนี้ออกจากรายการ (ร่างหนังสือที่สร้างไว้ในระบบหลักจะยังปลอดภัย)"
          confirmLabel="ยืนยันลบรายการ"
          busy={saving}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => void confirmDeleteCase()}
        />

        <div className="pw-card" style={{marginBottom: 16}}>
          <div style={{display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12}}>
            <div style={{display: 'flex', alignItems: 'center', gap: 12}}>
              <button type="button" onClick={onBackToNormal} style={{display: 'inline-flex', alignItems: 'center', gap: 6}}>
                <ArrowLeft size={15} strokeWidth={1.75} />
                กลับงานจัดซื้อจัดจ้างปกติ
              </button>
              <div>
                <h2 style={{margin: 0, fontSize: 18, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 8}}>
                  <BookOpen size={18} strokeWidth={1.75} />
                  เตรียมชุดเอกสารตามหนังสือเวียน (ว 804 / ว 119)
                </h2>
              </div>
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
              gap: 12,
              marginTop: 14,
            }}
          >
            {(['W804', 'W119_TABLE1', 'W119_TABLE2'] as const).map(type => {
              const def = CIRCULAR_DEFINITIONS[type];
              const accent =
                type === 'W804'
                  ? {border: '#2563EB', bg: '#EFF6FF', color: '#1D4ED8'}
                  : type === 'W119_TABLE1'
                    ? {border: '#D97706', bg: '#FFFBEB', color: '#B45309'}
                    : {border: '#059669', bg: '#ECFDF5', color: '#047857'};
              return (
                <div
                  key={type}
                  style={{
                    border: '1px solid var(--border, #D0D7DE)',
                    borderTop: `3px solid ${accent.border}`,
                    borderRadius: 10,
                    padding: 14,
                    background: 'var(--surface, #F2F4F7)',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: 10,
                  }}
                >
                  <div>
                    <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6}}>
                      <span
                        style={{
                          fontSize: 12,
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: 999,
                          background: accent.bg,
                          color: accent.color,
                        }}
                      >
                        {def.shortCode}
                      </span>
                      <span style={{fontSize: 12, fontWeight: 600, fontVariantNumeric: 'tabular-nums', color: accent.color}}>
                        {def.maxAmount ? `ไม่เกิน ${def.maxAmount.toLocaleString('en-US')} บาท` : 'ไม่จำกัดวงเงิน'}
                      </span>
                    </div>
                    <div style={{fontWeight: 700, fontSize: 14, marginBottom: 4}}>{def.title}</div>
                    <div style={{fontSize: 12.5, opacity: 0.82, lineHeight: 1.45, marginBottom: 8}}>{def.summary}</div>
                    <div style={{display: 'flex', flexWrap: 'wrap', gap: 6, fontSize: 11.5}}>
                      <span style={{padding: '2px 7px', borderRadius: 6, background: 'rgba(15,23,42,0.06)'}}>
                        ทำได้: {def.allowedActions.map(a => ACTION_KIND_LABELS[a].split(' ')[0]).join(' / ')}
                      </span>
                      <span style={{padding: '2px 7px', borderRadius: 6, background: 'rgba(15,23,42,0.06)'}}>
                        {def.mustApproveBeforeExecute ? 'ขออนุมัติก่อนดำเนินการ' : 'ดำเนินการก่อนได้'}
                      </span>
                      {def.reportDeadlineWorkingDays && (
                        <span style={{padding: '2px 7px', borderRadius: 6, background: 'rgba(15,23,42,0.06)', fontVariantNumeric: 'tabular-nums'}}>
                          รายงานผลภายใน {def.reportDeadlineWorkingDays} วันทำการ
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="pw-primary"
                    onClick={() => void openRecord(createNewCircularRecord(master, type), true)}
                    style={{display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, width: '100%'}}
                  >
                    <Plus size={15} strokeWidth={1.75} />
                    สร้างชุดเอกสาร {def.shortCode}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {error && (
          <div className="pw-card" role="alert" style={{borderColor: '#DC2626', color: '#B91C1C', marginBottom: 12}}>
            {error}
          </div>
        )}

        <div className="pw-card">
          <div style={{display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 12}}>
            <div style={{display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap'}}>
              {(['ALL', 'W804', 'W119_TABLE1', 'W119_TABLE2'] as const).map(f => (
                <button
                  key={f}
                  type="button"
                  className={filterType === f ? 'pw-primary' : ''}
                  onClick={() => setFilterType(f)}
                  style={{fontSize: 12.5}}
                >
                  {f === 'ALL' ? `ทั้งหมด (${cases.length})` : CIRCULAR_DEFINITIONS[f].shortCode}
                </button>
              ))}
            </div>
            <div style={{position: 'relative', minWidth: 240}}>
              <Search size={14} strokeWidth={1.75} style={{position: 'absolute', left: 10, top: 10, opacity: 0.55}} />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="ค้นหาชื่อรายการ / ร้านค้า…"
                style={{paddingLeft: 30, width: '100%'}}
              />
            </div>
          </div>

          {filteredCases.length === 0 ? (
            <div style={{textAlign: 'center', padding: '32px 16px', opacity: 0.72}}>
              <FileText size={28} strokeWidth={1.5} style={{marginBottom: 8}} />
              <div>ยังไม่มีชุดเอกสารหนังสือเวียน — เลือกสร้างจาก ว 804 หรือ ว 119 ด้านบน</div>
            </div>
          ) : (
            <div style={{display: 'grid', gap: 8}}>
              {filteredCases.map(item => {
                const def = CIRCULAR_DEFINITIONS[item.caseInput.circularType];
                const amt = computeCircularAmounts(item.caseInput);
                const chk = validateCircularCase(item.caseInput);
                const errCount = chk.issues.filter(i => i.severity === 'ERROR').length;
                return (
                  <div
                    key={item.caseInput.id}
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      padding: '10px 12px',
                      borderRadius: 8,
                      border: '1px solid var(--border, #D0D7DE)',
                      background: 'var(--surface, #F2F4F7)',
                    }}
                  >
                    <div style={{minWidth: 220, flex: 1}}>
                      <div style={{display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap'}}>
                        <span
                          style={{
                            fontSize: 11.5,
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: 999,
                            background: '#E2E8F0',
                            color: '#1E293B',
                          }}
                        >
                          {def.shortCode}
                        </span>
                        <span style={{fontSize: 12, opacity: 0.8}}>
                          {ACTION_KIND_LABELS[item.caseInput.actionKind]}
                        </span>
                        {item.caseInput.paymentMode === 'ADVANCE_LOAN' && (
                          <span style={{fontSize: 11.5, padding: '1px 7px', borderRadius: 999, background: '#FEF3C7', color: '#92400E'}}>
                            ยืมเงินทดรอง
                          </span>
                        )}
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                            fontSize: 11.5,
                            color: errCount === 0 ? '#047857' : '#B91C1C',
                            fontWeight: 600,
                          }}
                        >
                          <span
                            style={{
                              width: 6,
                              height: 6,
                              borderRadius: 999,
                              background: errCount === 0 ? '#10B981' : '#DC2626',
                            }}
                          />
                          {errCount === 0 ? 'ผ่านเกณฑ์' : `ต้องแก้ไข ${errCount} จุด`}
                        </span>
                      </div>
                      <div style={{fontWeight: 600, marginTop: 4}}>{item.caseInput.title}</div>
                      <div style={{fontSize: 12, opacity: 0.72, marginTop: 2, fontVariantNumeric: 'tabular-nums'}}>
                        {item.caseInput.vendor.shopName || 'ไม่ระบุร้านค้า'} · วันที่ดำเนินการ{' '}
                        {fmtThaiDateArabicDigits(item.caseInput.dates.executionDate)}
                      </div>
                    </div>
                    <div style={{display: 'flex', alignItems: 'center', gap: 10}}>
                      <div style={{textAlign: 'right', fontVariantNumeric: 'tabular-nums'}}>
                        <div style={{fontWeight: 700, fontSize: 15}}>{fmtArabicMoney(amt.grandTotal)} บาท</div>
                        <div style={{fontSize: 11.5, opacity: 0.7}}>{item.caseInput.items.length} รายการ</div>
                      </div>
                      <button type="button" className="pw-primary" onClick={() => void openRecord(item, false)}>
                        เปิดจัดการ
                      </button>
                      <button
                        type="button"
                        aria-label="ลบชุดเอกสาร"
                        onClick={() => setDeleteTarget(item)}
                        style={{padding: '6px 8px'}}
                      >
                        <Trash2 size={14} strokeWidth={1.75} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW 2: STRUCTURED CIRCULAR FORM + LIVE COMPLIANCE + CORE A4 PREVIEW
  // =========================================================================
  const c = record.caseInput;
  const def = CIRCULAR_DEFINITIONS[c.circularType];
  const errIssues = (compliance?.issues ?? []).filter(i => i.severity === 'ERROR');
  const warnIssues = (compliance?.issues ?? []).filter(i => i.severity === 'WARNING');
  const infoIssues = (compliance?.issues ?? []).filter(i => i.severity === 'INFO');
  const allLinked =
    mappedDrafts.length > 0 && mappedDrafts.every(m => links.some(l => l.doc_id === m.docId && l.draft));
  const previewScale = fitPreview ? Math.min(1, Math.max(0.35, (previewWidth - 16) / 794)) : 1;

  return (
    <div className="pw-workspace">
      <BackgroundActivityPill visible={saving || bindingBusy} label={bindingBusy ? 'กำลังสร้างและซิงก์ชุดเอกสาร…' : 'กำลังบันทึกข้อมูล…'} />

      {/* Top Command Bar */}
      <div
        className="pw-card"
        style={{
          marginBottom: 12,
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
        }}
      >
        <div style={{display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap'}}>
          <button
            type="button"
            onClick={() => {
              setRecord(null);
              setDirty(false);
              setMessage('');
              setError('');
            }}
            style={{display: 'inline-flex', alignItems: 'center', gap: 6}}
          >
            <ArrowLeft size={14} strokeWidth={1.75} />
            รายการหนังสือเวียน
          </button>
          <span
            style={{
              fontSize: 12,
              fontWeight: 700,
              padding: '3px 10px',
              borderRadius: 999,
              background: '#DBEAFE',
              color: '#1E40AF',
            }}
          >
            {def.shortCode}
          </span>
          <strong style={{fontSize: 15}}>{c.title || 'ชุดเอกสารหนังสือเวียนใหม่'}</strong>
          {amounts && (
            <span style={{fontSize: 13.5, fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: '#0F766E'}}>
              {fmtArabicMoney(amounts.grandTotal)} บาท
            </span>
          )}
          {dirty && (
            <span style={{fontSize: 11.5, color: '#B45309', display: 'inline-flex', alignItems: 'center', gap: 4}}>
              <span style={{width: 6, height: 6, borderRadius: 999, background: '#D97706'}} />
              ยังไม่บันทึก
            </span>
          )}
        </div>

        <div style={{display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap'}}>
          <button
            type="button"
            disabled={saving || bindingBusy}
            onClick={() => void saveCurrent()}
            style={{display: 'inline-flex', alignItems: 'center', gap: 6}}
          >
            {saving ? <LoaderCircle size={14} className="spin" /> : <Save size={14} strokeWidth={1.75} />}
            บันทึก (Ctrl+S)
          </button>
          <button
            type="button"
            className="pw-primary"
            disabled={saving || bindingBusy || !compliance?.eligible}
            onClick={() => void createOrSyncCoreDrafts(allLinked ? 'sync' : 'create')}
            style={{display: 'inline-flex', alignItems: 'center', gap: 6}}
          >
            {bindingBusy ? (
              <LoaderCircle size={14} className="spin" />
            ) : allLinked ? (
              <RefreshCw size={14} strokeWidth={1.75} />
            ) : (
              <FileCheck2 size={14} strokeWidth={1.75} />
            )}
            {allLinked ? `อัปเดตเนื้อหาชุดเอกสาร (${mappedDrafts.length} ฉบับ)` : `สร้างชุดเอกสาร (${mappedDrafts.length} ฉบับ)`}
          </button>
        </div>
      </div>

      {error && (
        <div className="pw-card" role="alert" style={{marginBottom: 10, borderColor: '#DC2626', color: '#B91C1C', display: 'flex', alignItems: 'center', gap: 8}}>
          <AlertCircle size={16} strokeWidth={1.75} />
          <span>{error}</span>
        </div>
      )}
      {message && (
        <div className="pw-card" role="status" style={{marginBottom: 10, borderColor: '#10B981', color: '#047857', display: 'flex', alignItems: 'center', gap: 8}}>
          <CheckCircle2 size={16} strokeWidth={1.75} />
          <span>{message}</span>
        </div>
      )}

      {/* Main 2-column grid matching ProcurementWorkspace */}
      <div className="pw-grid" style={{display: 'grid', gridTemplateColumns: 'minmax(420px, 1.08fr) minmax(380px, 0.92fr)', gap: 14, alignItems: 'start'}}>
        {/* LEFT PANE: STRUCTURED FORM */}
        <div style={{display: 'flex', flexDirection: 'column', gap: 12}}>
          {/* Section tabs */}
          <div className="pw-tabs" role="tablist" style={{display: 'flex', flexWrap: 'wrap', gap: 6}}>
            {FORM_TABS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                className={tab === id ? 'pw-primary' : ''}
                onClick={() => setTab(id)}
              >
                {label}
              </button>
            ))}
          </div>

          {/* TAB 1: CIRCULAR + BUDGET */}
          {tab === 'circular' && (
            <section className="pw-card" style={{display: 'grid', gap: 12}}>
              <div>
                <div style={{fontSize: 12.5, fontWeight: 700, marginBottom: 6}}>เลือกหนังสือเวียนที่ใช้ดำเนินการ</div>
                <div style={{display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8}}>
                  {(['W804', 'W119_TABLE1', 'W119_TABLE2'] as const).map(type => {
                    const d = CIRCULAR_DEFINITIONS[type];
                    const active = c.circularType === type;
                    return (
                      <button
                        key={type}
                        id={active ? 'circ-circularType' : undefined}
                        type="button"
                        onClick={() => switchCircular(type)}
                        style={{
                          textAlign: 'left',
                          padding: '10px 10px',
                          borderRadius: 8,
                          border: active ? '2px solid #2563EB' : '1px solid var(--border, #CBD5E1)',
                          background: active ? '#EFF6FF' : 'var(--surface, #F2F4F7)',
                          color: 'inherit',
                        }}
                      >
                        <div style={{fontWeight: 700, fontSize: 13}}>{d.shortCode}</div>
                        <div style={{fontSize: 11.5, opacity: 0.78, marginTop: 2, fontVariantNumeric: 'tabular-nums'}}>
                          {d.maxAmount ? `≤ ${d.maxAmount.toLocaleString('en-US')} บาท` : 'ไม่จำกัดวงเงิน'}
                        </div>
                        <div style={{fontSize: 11, opacity: 0.72, marginTop: 2}}>
                          {d.mustApproveBeforeExecute ? 'อนุมัติก่อน' : 'ทำก่อนรายงาน'}
                        </div>
                      </button>
                    );
                  })}
                </div>
                <div style={{fontSize: 12, opacity: 0.78, marginTop: 6}}>{def.officialRef}</div>
              </div>

              {/* Action kind (shows ONLY allowed actions for selected circular!) */}
              <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10}}>
                <label className="pw-field">
                  <span>ประเภทการดำเนินการ (เฉพาะที่ทำได้ตาม {def.shortCode})</span>
                  <select
                    id="circ-actionKind"
                    value={c.actionKind}
                    onChange={e => updateCase(d => { d.actionKind = e.target.value as CircularActionKind; })}
                  >
                    {def.allowedActions.map(ak => (
                      <option key={ak} value={ak}>
                        {ACTION_KIND_LABELS[ak]}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="pw-field">
                  <span>วิธีจ่ายเงิน / ยืมเงิน (เฉพาะที่รองรับ)</span>
                  <select
                    id="circ-paymentMode"
                    value={c.paymentMode}
                    onChange={e => {
                      const nextMode = e.target.value as CircularPaymentMode;
                      updateCase(d => {
                        d.paymentMode = nextMode;
                        if (nextMode === 'ADVANCE_LOAN' && !d.dates.loanRequestDate) {
                          d.dates.loanRequestDate = d.dates.beforeApprovalDate || d.dates.executionDate || todayIsoLocal();
                        }
                      });
                    }}
                  >
                    {def.allowedPaymentModes.map(pm => (
                      <option key={pm} value={pm}>
                        {PAYMENT_MODE_LABELS[pm]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="pw-field">
                <span>หมวดรายการตาม {def.shortCode} ({def.items.length} ประเภท)</span>
                <select
                  id="circ-expenseItemCode"
                  value={c.expenseItemCode}
                  onChange={e => updateCase(d => { d.expenseItemCode = e.target.value; })}
                >
                  {def.items.map(item => (
                    <option key={item.code} value={item.code}>
                      {item.orderNo}. {item.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="pw-field">
                <span>ชื่อเรื่อง / รายการที่ดำเนินการ *</span>
                <input
                  id="circ-title"
                  value={c.title}
                  onChange={e => updateCase(d => { d.title = e.target.value; })}
                  placeholder="เช่น วัสดุสำนักงาน, น้ำดื่มสำนักงาน, อาหารว่างประชุม…"
                />
              </label>

              <label className="pw-field">
                <span>เหตุผลความจำเป็น / วัตถุประสงค์ *</span>
                <textarea
                  id="circ-purposeText"
                  rows={2}
                  value={c.purposeText}
                  onChange={e => updateCase(d => { d.purposeText = e.target.value; })}
                />
              </label>

              <div style={{display: 'grid', gridTemplateColumns: '1.5fr 1fr', gap: 10}}>
                <label className="pw-field">
                  <span>รายการงบประมาณที่ใช้เบิกจ่าย</span>
                  <select
                    value={c.budgetLine.id}
                    onChange={e => {
                      const found = master.budgetLines.find(b => b.id === e.target.value);
                      if (found) updateCase(d => { d.budgetLine = structuredClone(found); });
                    }}
                  >
                    {!master.budgetLines.some(b => b.id === c.budgetLine.id) && (
                      <option value={c.budgetLine.id}>
                        {c.budgetLine.categoryType} ({c.budgetLine.fiscalYearBE})
                      </option>
                    )}
                    {master.budgetLines.map(b => (
                      <option key={b.id} value={b.id}>
                        {b.categoryType} · งบ {(b.allocatedAmount + b.transferInAmount - b.transferOutAmount).toLocaleString('en-US')} บาท (ปี {b.fiscalYearBE})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="pw-field">
                  <span>เบิกจ่ายแล้วก่อนรายการนี้ (บาท)</span>
                  <input
                    id="circ-budgetSpentBefore"
                    type="number"
                    min={0}
                    step="0.01"
                    value={c.budgetSpentBefore}
                    onChange={e => updateCase(d => { d.budgetSpentBefore = Math.max(0, Number(e.target.value) || 0); })}
                  />
                </label>
              </div>

              {amounts && (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, 1fr)',
                    gap: 8,
                    padding: 10,
                    borderRadius: 8,
                    background: 'rgba(15,23,42,0.04)',
                    fontVariantNumeric: 'tabular-nums',
                    fontSize: 12.5,
                  }}
                >
                  <div>
                    <div style={{opacity: 0.7}}>งบคงเหลือก่อนเบิก</div>
                    <strong>{fmtArabicMoney(amounts.budgetRemainingBefore)} บาท</strong>
                  </div>
                  <div>
                    <div style={{opacity: 0.7}}>ยอดขอใช้ครั้งนี้</div>
                    <strong style={{color: '#1D4ED8'}}>{fmtArabicMoney(amounts.grandTotal)} บาท</strong>
                  </div>
                  <div>
                    <div style={{opacity: 0.7}}>งบคงเหลือหลังเบิก</div>
                    <strong style={{color: amounts.budgetRemainingAfter < 0 ? '#DC2626' : '#047857'}}>
                      {fmtArabicMoney(amounts.budgetRemainingAfter)} บาท
                    </strong>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* TAB 2: ITEMS & VENDOR */}
          {tab === 'items' && (
            <section className="pw-card" style={{display: 'grid', gap: 12}}>
              <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between'}}>
                <strong style={{fontSize: 14}}>รายการพัสดุ / ค่าใช้จ่าย</strong>
                <button
                  type="button"
                  onClick={() =>
                    updateCase(d => {
                      d.items.push({
                        id: crypto.randomUUID(),
                        description: '',
                        quantity: 1,
                        unit: 'ชิ้น',
                        unitPrice: 0,
                      });
                    })
                  }
                  style={{display: 'inline-flex', alignItems: 'center', gap: 5}}
                >
                  <Plus size={14} strokeWidth={1.75} />
                  เพิ่มรายการ
                </button>
              </div>

              <div id="circ-items" style={{display: 'grid', gap: 8}}>
                {c.items.map((item, idx) => (
                  <div
                    key={item.id}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '2fr 72px 84px 110px auto',
                      gap: 6,
                      alignItems: 'end',
                      padding: 8,
                      borderRadius: 8,
                      border: '1px solid var(--border, #D0D7DE)',
                    }}
                  >
                    <label className="pw-field">
                      <span>รายการที่ {idx + 1}</span>
                      <input
                        value={item.description}
                        onChange={e => updateCase(d => { d.items[idx].description = e.target.value; })}
                        placeholder="รายละเอียดสินค้า/ค่าใช้จ่าย"
                      />
                    </label>
                    <label className="pw-field">
                      <span>จำนวน</span>
                      <input
                        type="number"
                        min={0.01}
                        step="any"
                        value={item.quantity}
                        onChange={e => updateCase(d => { d.items[idx].quantity = Math.max(0, Number(e.target.value) || 0); })}
                      />
                    </label>
                    <label className="pw-field">
                      <span>หน่วย</span>
                      <input
                        value={item.unit}
                        onChange={e => updateCase(d => { d.items[idx].unit = e.target.value; })}
                      />
                    </label>
                    <label className="pw-field">
                      <span>ราคา/หน่วย</span>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={item.unitPrice}
                        onChange={e => updateCase(d => { d.items[idx].unitPrice = Math.max(0, Number(e.target.value) || 0); })}
                      />
                    </label>
                    <button
                      type="button"
                      disabled={c.items.length <= 1}
                      aria-label="ลบรายการ"
                      onClick={() => updateCase(d => { d.items.splice(idx, 1); })}
                      style={{padding: '7px 8px'}}
                    >
                      <Trash2 size={14} strokeWidth={1.75} />
                    </button>
                  </div>
                ))}
              </div>

              <hr style={{border: 0, borderTop: '1px solid var(--border, #D0D7DE)', margin: '4px 0'}} />

              <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8}}>
                <strong style={{fontSize: 14}}>ร้านค้า / ผู้รับเงิน</strong>
                <select
                  value=""
                  onChange={e => {
                    const found = master.vendors.find(v => v.id === e.target.value);
                    if (found) updateCase(d => { d.vendor = structuredClone(found); });
                  }}
                  style={{maxWidth: 260}}
                >
                  <option value="">เลือกจากฐานข้อมูลร้านค้า…</option>
                  {master.vendors.map(v => (
                    <option key={v.id} value={v.id}>
                      {v.shopName} {v.isVatRegistered ? '(VAT)' : '(ไม่จด VAT)'}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{display: 'grid', gridTemplateColumns: '1.3fr 1fr', gap: 10}}>
                <label className="pw-field">
                  <span>ชื่อร้านค้า / ผู้ขาย / ผู้รับเงิน</span>
                  <input
                    value={c.vendor.shopName}
                    onChange={e => updateCase(d => { d.vendor.shopName = e.target.value; })}
                    placeholder="เช่น ร้านแอดไวซ์ ภูเก็ต / บจก...."
                  />
                </label>
                <label className="pw-field">
                  <span>เลขประจำตัวผู้เสียภาษี (13 หลัก)</span>
                  <input
                    value={c.vendor.taxId}
                    onChange={e => updateCase(d => { d.vendor.taxId = e.target.value.replace(/\D/g, '').slice(0, 13); })}
                    placeholder="ไม่บังคับสำหรับ ตาราง 2"
                  />
                </label>
              </div>

              <label className="pw-field">
                <span>ที่อยู่ร้านค้า</span>
                <input
                  value={c.vendor.address}
                  onChange={e => updateCase(d => { d.vendor.address = e.target.value; })}
                />
              </label>

              <label style={{display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer'}}>
                <input
                  id="circ-vendor.isVatRegistered"
                  type="checkbox"
                  checked={c.vendor.isVatRegistered}
                  onChange={e => updateCase(d => { d.vendor.isVatRegistered = e.target.checked; })}
                />
                <span>
                  ผู้ประกอบการจดทะเบียนภาษีมูลค่าเพิ่ม (VAT 7%) —{' '}
                  <strong>{c.vendor.isVatRegistered ? 'ต้องเรียกใบกำกับภาษีแบบเต็มรูป' : 'ใช้ใบเสร็จรับเงิน / ใบรับ'}</strong>
                </span>
              </label>
            </section>
          )}

          {/* TAB 3: PEOPLE & SIGNATORIES */}
          {tab === 'people' && (
            <section className="pw-card" style={{display: 'grid', gap: 12}}>
              <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8}}>
                <strong style={{fontSize: 14}}>
                  {c.circularType === 'W804'
                    ? 'ผู้ได้รับมอบหมายจัดซื้อและตรวจรับพัสดุด้วยตนเอง (ว 804)'
                    : c.paymentMode === 'ADVANCE_LOAN'
                      ? 'ผู้รับผิดชอบ / ผู้ยืมเงินทดรองราชการ'
                      : 'ผู้รับผิดชอบดำเนินการ'}
                </strong>
                <select
                  value=""
                  onChange={e => {
                    const p = master.people.find(x => x.id === e.target.value);
                    if (p) {
                      updateCase(d => {
                        d.assignedOfficerName = p.fullName;
                        d.assignedOfficerPosition = [p.position, p.actingLine, p.actingTarget].filter(Boolean).join(' ');
                      });
                    }
                  }}
                  style={{maxWidth: 240}}
                >
                  <option value="">เลือกจากบุคลากร…</option>
                  {master.people.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.fullName}
                    </option>
                  ))}
                </select>
              </div>

              <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10}}>
                <label className="pw-field">
                  <span>ชื่อ-สกุล ผู้รับผิดชอบ *</span>
                  <input
                    id="circ-assignedOfficerName"
                    value={c.assignedOfficerName}
                    onChange={e => updateCase(d => { d.assignedOfficerName = e.target.value; })}
                  />
                </label>
                <label className="pw-field">
                  <span>ตำแหน่ง</span>
                  <input
                    value={c.assignedOfficerPosition}
                    onChange={e => updateCase(d => { d.assignedOfficerPosition = e.target.value; })}
                  />
                </label>
              </div>

              <hr style={{border: 0, borderTop: '1px solid var(--border, #D0D7DE)', margin: '4px 0'}} />
              <strong style={{fontSize: 14}}>สายผู้เสนอและผู้อนุมัติในบันทึกข้อความ</strong>

              {(
                [
                  ['procurementOfficer', 'เจ้าหน้าที่พัสดุ / ผู้เสนอเรื่อง'],
                  ['divisionDirector', 'ผู้อำนวยการกอง'],
                  ['municipalClerk', 'ปลัดเทศบาล'],
                  ['mayor', 'นายกเทศมนตรี / หัวหน้าหน่วยงาน'],
                ] as const
              ).map(([roleKey, roleLabel]) => (
                <div key={roleKey} style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8}}>
                  <label className="pw-field">
                    <span>{roleLabel}</span>
                    <input
                      value={c.signatories[roleKey].fullName}
                      onChange={e => updateCase(d => { d.signatories[roleKey].fullName = e.target.value; })}
                    />
                  </label>
                  <label className="pw-field">
                    <span>ตำแหน่ง</span>
                    <input
                      value={c.signatories[roleKey].position}
                      onChange={e => updateCase(d => { d.signatories[roleKey].position = e.target.value; })}
                    />
                  </label>
                </div>
              ))}
            </section>
          )}

          {/* TAB 4: DATES, NUMBERS & WORKING-DAY CHECK */}
          {tab === 'dates' && (
            <section className="pw-card" style={{display: 'grid', gap: 12}}>
              <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8}}>
                <strong style={{fontSize: 14, display: 'inline-flex', alignItems: 'center', gap: 6}}>
                  <Calendar size={15} strokeWidth={1.75} />
                  ลำดับวันที่ เลขที่บันทึก และตรวจระยะเวลาทำการ
                </strong>
                <button
                  type="button"
                  onClick={() => {
                    const anchor = c.dates.beforeApprovalDate || c.dates.executionDate || todayIsoLocal();
                    const planned = planCircularDates(c.circularType, c.paymentMode, anchor);
                    updateCase(d => {
                      d.dates = {...d.dates, ...planned};
                    });
                    setMessage('คำนวณวันทำการอัตโนมัติ (ข้ามเสาร์-อาทิตย์และวันหยุดราชการ) เรียบร้อยแล้ว');
                  }}
                  style={{display: 'inline-flex', alignItems: 'center', gap: 5}}
                >
                  <Sparkles size={14} strokeWidth={1.75} />
                  วางแผนวันทำการอัตโนมัติ
                </button>
              </div>

              {/* STAGE 1: BEFORE */}
              {(c.circularType === 'W804' || c.circularType === 'W119_TABLE2' || c.paymentMode === 'ADVANCE_LOAN') && (
                <div style={{padding: 10, borderRadius: 8, border: '1px solid #BFDBFE', background: '#EFF6FF', display: 'grid', gap: 10}}>
                  <div style={{fontSize: 12.5, fontWeight: 700, color: '#1D4ED8'}}>
                    ขั้นตอนที่ 1 · ก่อนดำเนินการ (BEFORE)
                  </div>

                  {(c.circularType === 'W804' || c.circularType === 'W119_TABLE2') && (
                    <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8}}>
                      <label className="pw-field">
                        <span>
                          เลขที่บันทึก{c.circularType === 'W804' ? 'ขออนุมัติจัดซื้อ (ว 804)' : 'ขออนุมัติดำเนินการ (ตาราง 2)'}
                        </span>
                        <input
                          value={c.dates.beforeApprovalNo}
                          onChange={e => updateCase(d => { d.dates.beforeApprovalNo = e.target.value.replace(/\D/g, ''); })}
                          placeholder="เลขรัน เช่น 125"
                        />
                      </label>
                      <label className="pw-field">
                        <span>วันที่บันทึกขออนุมัติก่อนดำเนินการ *</span>
                        <input
                          id="circ-dates.beforeApprovalDate"
                          type="date"
                          value={c.dates.beforeApprovalDate}
                          onChange={e => updateCase(d => { d.dates.beforeApprovalDate = e.target.value; })}
                        />
                      </label>
                    </div>
                  )}

                  {c.paymentMode === 'ADVANCE_LOAN' && (
                    <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 110px', gap: 8}}>
                      <label className="pw-field">
                        <span>เลขที่บันทึกขอยืมเงิน</span>
                        <input
                          value={c.dates.loanRequestNo}
                          onChange={e => updateCase(d => { d.dates.loanRequestNo = e.target.value.replace(/\D/g, ''); })}
                          placeholder="เลขรัน"
                        />
                      </label>
                      <label className="pw-field">
                        <span>วันที่ขอยืมเงิน *</span>
                        <input
                          id="circ-dates.loanRequestDate"
                          type="date"
                          value={c.dates.loanRequestDate}
                          onChange={e => updateCase(d => { d.dates.loanRequestDate = e.target.value; })}
                        />
                      </label>
                      <label className="pw-field">
                        <span>เลขที่สัญญายืมเงิน</span>
                        <input
                          value={c.dates.loanContractNo}
                          onChange={e => updateCase(d => { d.dates.loanContractNo = e.target.value; })}
                          placeholder="เช่น 12/2569"
                        />
                      </label>
                      <label className="pw-field">
                        <span>ล้างภายใน (วัน)</span>
                        <input
                          type="number"
                          min={1}
                          max={60}
                          value={c.dates.loanClearanceDays}
                          onChange={e => updateCase(d => { d.dates.loanClearanceDays = Math.max(1, Number(e.target.value) || 15); })}
                        />
                      </label>
                    </div>
                  )}
                </div>
              )}

              {/* STAGE 2: DURING */}
              <div style={{padding: 10, borderRadius: 8, border: '1px solid #FDE68A', background: '#FFFBEB', display: 'grid', gap: 10}}>
                <div style={{fontSize: 12.5, fontWeight: 700, color: '#B45309'}}>
                  ขั้นตอนที่ 2 · วันดำเนินการและหลักฐานการจ่ายเงิน (DURING)
                </div>
                <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8}}>
                  <label className="pw-field">
                    <span>
                      {c.circularType === 'W119_TABLE2' ? 'วันจัดกิจกรรม / วันใช้จ่าย *' : 'วันจัดซื้อ / จ้าง / รับของ *'}
                    </span>
                    <input
                      id="circ-dates.executionDate"
                      type="date"
                      value={c.dates.executionDate}
                      onChange={e => updateCase(d => {
                        d.dates.executionDate = e.target.value;
                        if (!d.dates.receiptDate) d.dates.receiptDate = e.target.value;
                      })}
                    />
                  </label>
                  <label className="pw-field">
                    <span>เลขที่{c.vendor.isVatRegistered ? 'ใบกำกับภาษีเต็มรูป' : 'ใบเสร็จรับเงิน / บิล'}</span>
                    <input
                      value={c.dates.receiptNo}
                      onChange={e => updateCase(d => { d.dates.receiptNo = e.target.value; })}
                      placeholder="เช่น IV6901-001"
                    />
                  </label>
                  <label className="pw-field">
                    <span>วันที่ใบเสร็จ / ใบกำกับภาษี</span>
                    <input
                      type="date"
                      value={c.dates.receiptDate}
                      onChange={e => updateCase(d => { d.dates.receiptDate = e.target.value; })}
                    />
                  </label>
                </div>
              </div>

              {/* STAGE 3: AFTER */}
              <div style={{padding: 10, borderRadius: 8, border: '1px solid #A7F3D0', background: '#ECFDF5', display: 'grid', gap: 10}}>
                <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6}}>
                  <span style={{fontSize: 12.5, fontWeight: 700, color: '#047857'}}>
                    ขั้นตอนที่ 3 · หลังดำเนินการและเบิกจ่าย (AFTER)
                  </span>
                  {compliance?.deadlines.reportMaxDate && (
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        fontVariantNumeric: 'tabular-nums',
                        padding: '2px 8px',
                        borderRadius: 999,
                        background:
                          (compliance.deadlines.workingDaysUsedForReport ?? 0) > 5 ? '#FEE2E2' : '#D1FAE5',
                        color:
                          (compliance.deadlines.workingDaysUsedForReport ?? 0) > 5 ? '#B91C1C' : '#065F46',
                      }}
                    >
                      <Clock size={12} style={{display: 'inline', marginRight: 4, verticalAlign: -2}} />
                      ใช้ไป {compliance.deadlines.workingDaysUsedForReport ?? '-'} / 5 วันทำการ (ครบกำหนด{' '}
                      {fmtThaiDateArabicDigits(compliance.deadlines.reportMaxDate)})
                    </span>
                  )}
                </div>

                {(c.circularType === 'W804' || c.circularType === 'W119_TABLE1') && (
                  <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8}}>
                    <label className="pw-field">
                      <span>
                        เลขที่{c.circularType === 'W804' ? 'รายงานสรุปผลการจัดซื้อ' : 'รายงานขอความเห็นชอบ (ใช้ตรวจรับโดยอนุโลม)'}
                      </span>
                      <input
                        value={c.dates.afterReportNo}
                        onChange={e => updateCase(d => { d.dates.afterReportNo = e.target.value.replace(/\D/g, ''); })}
                        placeholder="เลขรัน"
                      />
                    </label>
                    <label className="pw-field">
                      <span>วันที่รายงานผล (ภายใน 5 วันทำการ) *</span>
                      <input
                        id="circ-dates.afterReportDate"
                        type="date"
                        value={c.dates.afterReportDate}
                        onChange={e => updateCase(d => { d.dates.afterReportDate = e.target.value; })}
                      />
                    </label>
                  </div>
                )}

                <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8}}>
                  <label className="pw-field">
                    <span>เลขที่บันทึก{c.paymentMode === 'ADVANCE_LOAN' ? 'ส่งใช้คืนเงินยืมและเบิกจ่าย' : 'ขออนุมัติเบิกจ่ายเงิน'}</span>
                    <input
                      value={c.dates.disbursementNo}
                      onChange={e => updateCase(d => { d.dates.disbursementNo = e.target.value.replace(/\D/g, ''); })}
                      placeholder="เลขรัน"
                    />
                  </label>
                  <label className="pw-field">
                    <span>วันที่บันทึกเบิกจ่าย / ล้างเงินยืม</span>
                    <input
                      id="circ-dates.disbursementDate"
                      type="date"
                      value={c.dates.disbursementDate}
                      onChange={e => updateCase(d => { d.dates.disbursementDate = e.target.value; })}
                    />
                  </label>
                </div>

                {compliance?.deadlines.loanClearanceDueDate && (
                  <div style={{fontSize: 12, color: '#065F46', fontVariantNumeric: 'tabular-nums'}}>
                    กำหนดส่งหลักฐานล้างเงินยืม ({c.dates.loanClearanceDays} วันทำการ):{' '}
                    <strong>{fmtThaiDateArabicDigits(compliance.deadlines.loanClearanceDueDate)}</strong>
                  </div>
                )}
              </div>
            </section>
          )}

          {/* TAB 5: BEFORE / DURING / AFTER CHECKLIST */}
          {tab === 'checklist' && (
            <section className="pw-card" style={{display: 'grid', gap: 12}}>
              <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between'}}>
                <strong style={{fontSize: 14, display: 'inline-flex', alignItems: 'center', gap: 6}}>
                  <ShieldCheck size={16} strokeWidth={1.75} />
                  ชุดเอกสารและหลักฐานที่ต้องเตรียม ({def.shortCode})
                </strong>
              </div>

              {(['BEFORE', 'DURING', 'AFTER'] as const).map(stage => {
                const itemsInStage = (compliance?.activeChecklist ?? []).filter(i => i.stage === stage);
                if (itemsInStage.length === 0) return null;
                const sm = STAGE_META[stage];
                return (
                  <div key={stage} style={{display: 'grid', gap: 6}}>
                    <div style={{display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 700, color: sm.badgeColor}}>
                      <span style={{width: 6, height: 6, borderRadius: 999, background: sm.dot}} />
                      {sm.label}
                    </div>
                    {itemsInStage.map(item => {
                      const checked = c.checkedEvidenceIds.includes(item.id);
                      const isLinked = item.coreDocId ? links.some(l => l.doc_id === item.coreDocId && l.draft) : false;
                      return (
                        <div
                          key={item.id}
                          style={{
                            padding: '9px 10px',
                            borderRadius: 8,
                            border: '1px solid var(--border, #D0D7DE)',
                            background: 'var(--surface, #F2F4F7)',
                            display: 'flex',
                            alignItems: 'flex-start',
                            justifyContent: 'space-between',
                            gap: 10,
                          }}
                        >
                          <label style={{display: 'flex', alignItems: 'flex-start', gap: 8, cursor: 'pointer', flex: 1}}>
                            <input
                              type="checkbox"
                              checked={item.isCoreGenerated ? isLinked || checked : checked}
                              onChange={e =>
                                updateCase(d => {
                                  const next = new Set(d.checkedEvidenceIds);
                                  if (e.target.checked) next.add(item.id);
                                  else next.delete(item.id);
                                  d.checkedEvidenceIds = Array.from(next);
                                })
                              }
                              style={{marginTop: 3}}
                            />
                            <div>
                              <div style={{fontWeight: 600, fontSize: 13}}>{item.title}</div>
                              <div style={{fontSize: 12, opacity: 0.78, marginTop: 2}}>{item.detail}</div>
                              {item.deadlineRule && (
                                <div style={{fontSize: 11.5, color: sm.badgeColor, marginTop: 3}}>
                                  กำหนดเวลา: {item.deadlineRule}
                                </div>
                              )}
                            </div>
                          </label>
                          {item.isCoreGenerated && item.coreDocId ? (
                            <button
                              type="button"
                              onClick={() => setSelectedDocId(item.coreDocId as CircularCoreDocId)}
                              style={{fontSize: 11.5, whiteSpace: 'nowrap'}}
                            >
                              {isLinked ? 'ดูร่างที่สร้างแล้ว' : 'ดูตัวอย่าง A4'}
                            </button>
                          ) : (
                            <span style={{fontSize: 11, padding: '2px 7px', borderRadius: 999, background: '#FEF3C7', color: '#92400E', whiteSpace: 'nowrap'}}>
                              หลักฐานแนบ
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })}

              <div style={{padding: 10, borderRadius: 8, background: 'rgba(15,23,42,0.04)', fontSize: 12, display: 'grid', gap: 4}}>
                <strong>หลักเกณฑ์การตรวจรับและข้อยกเว้นของ {def.shortCode}</strong>
                <div>• {def.inspectionRule}</div>
                {def.exemptions.map(ex => (
                  <div key={ex}>• {ex}</div>
                ))}
                {def.quarterlyEgpNote && <div>• {def.quarterlyEgpNote}</div>}
              </div>
            </section>
          )}
        </div>

        {/* RIGHT PANE: LIVE COMPLIANCE ALERTS + CORE A4 PREVIEW */}
        <div style={{display: 'flex', flexDirection: 'column', gap: 12}}>
          {/* Compliance & Smart Alert Panel */}
          <section className="pw-card" aria-label="ผลการตรวจสอบระเบียบและระยะเวลา">
            <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8}}>
              <strong style={{fontSize: 13.5, display: 'inline-flex', alignItems: 'center', gap: 6}}>
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 999,
                    background: errIssues.length > 0 ? '#DC2626' : warnIssues.length > 0 ? '#D97706' : '#10B981',
                  }}
                />
                ตรวจเงื่อนไขระเบียบและระยะเวลา ({def.shortCode})
              </strong>
              <span style={{fontSize: 12, fontVariantNumeric: 'tabular-nums', opacity: 0.8}}>
                ต้องแก้ {errIssues.length} · เตือน {warnIssues.length} · คำแนะนำ {infoIssues.length}
              </span>
            </div>

            {errIssues.length === 0 && warnIssues.length === 0 && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 12.5,
                  color: '#047857',
                  padding: '6px 8px',
                  borderRadius: 6,
                  background: '#ECFDF5',
                  marginBottom: infoIssues.length ? 8 : 0,
                }}
              >
                <Check size={14} strokeWidth={2} />
                ข้อมูล วงเงิน และระยะเวลาทำการผ่านเกณฑ์ตาม {def.shortCode} ครบถ้วน พร้อมสร้างชุดเอกสาร
              </div>
            )}

            <div style={{display: 'grid', gap: 6}}>
              {(compliance?.issues ?? []).map((issue, idx) => {
                const style =
                  issue.severity === 'ERROR'
                    ? {bg: '#FEF2F2', border: '#FCA5A5', color: '#991B1B', Icon: AlertCircle}
                    : issue.severity === 'WARNING'
                      ? {bg: '#FFFBEB', border: '#FCD34D', color: '#92400E', Icon: AlertTriangle}
                      : {bg: '#EFF6FF', border: '#BFDBFE', color: '#1E40AF', Icon: Info};
                const IconComp = style.Icon;
                return (
                  <div
                    key={`${issue.code}-${idx}`}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 8,
                      border: `1px solid ${style.border}`,
                      background: style.bg,
                      color: style.color,
                      fontSize: 12.5,
                    }}
                  >
                    <div style={{display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8}}>
                      <div
                        style={{display: 'flex', alignItems: 'flex-start', gap: 6, cursor: issue.field ? 'pointer' : 'default', flex: 1}}
                        onClick={() => issue.field && jumpToIssue(issue)}
                      >
                        <IconComp size={15} strokeWidth={1.75} style={{marginTop: 2, flexShrink: 0}} />
                        <div>
                          <div style={{fontWeight: 600}}>{issue.messageTh}</div>
                          {issue.detailTh && <div style={{fontSize: 11.5, opacity: 0.9, marginTop: 2}}>{issue.detailTh}</div>}
                        </div>
                      </div>
                      <div style={{display: 'flex', gap: 4, flexShrink: 0}}>
                        {issue.suggestedCircular && (
                          <button
                            type="button"
                            onClick={() => switchCircular(issue.suggestedCircular!)}
                            style={{fontSize: 11.5, padding: '3px 8px', whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: 4}}
                          >
                            สลับไป {CIRCULAR_DEFINITIONS[issue.suggestedCircular].shortCode}
                            <ArrowRight size={12} />
                          </button>
                        )}
                        {issue.suggestedFixDate && (
                          <button
                            type="button"
                            onClick={() => {
                              const fix = issue.suggestedFixDate!;
                              updateCase(d => {
                                (d.dates as Record<string, string | number>)[fix.field] = fix.value;
                              });
                            }}
                            style={{fontSize: 11.5, padding: '3px 8px', whiteSpace: 'nowrap'}}
                          >
                            ปรับเป็น {fmtThaiDateArabicDigits(issue.suggestedFixDate.value)}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Core Document Selector + Live A4 Paper Preview */}
          <section className="pw-card" aria-label="ตัวอย่างเอกสาร A4 จากระบบร่างหนังสือ">
            <div style={{display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8}}>
              <strong style={{fontSize: 13.5}}>ชุดเอกสารในระบบ ({mappedDrafts.length} ฉบับ)</strong>
              <div style={{display: 'flex', gap: 6}}>
                <button type="button" onClick={() => setFitPreview(v => !v)} style={{fontSize: 12}}>
                  {fitPreview ? '100%' : 'พอดีจอ'}
                </button>
              </div>
            </div>

            <div style={{display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10}}>
              {mappedDrafts.map((m, idx) => {
                const linked = links.find(l => l.doc_id === m.docId && l.draft);
                const active = activeMapped?.docId === m.docId;
                const sm = STAGE_META[m.stage];
                return (
                  <button
                    key={m.docId}
                    type="button"
                    className={active ? 'pw-primary' : ''}
                    onClick={() => setSelectedDocId(m.docId)}
                    style={{fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5}}
                  >
                    <span style={{width: 6, height: 6, borderRadius: 999, background: linked ? '#10B981' : sm.dot}} />
                    {idx + 1}. {m.title.replace(/\s*\([^)]+\)\s*$/, '')}
                  </button>
                );
              })}
            </div>

            {activeMapped && (
              <div style={{display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10}}>
                <div style={{fontSize: 12, opacity: 0.8}}>
                  {activeBinding?.draft
                    ? `บันทึกในระบบร่างหนังสือแล้ว (รุ่น ${activeBinding.draft.version})`
                    : 'ตัวอย่างสดก่อนสร้างร่าง — กด "สร้างชุดเอกสาร" ด้านบนเพื่อบันทึกและส่งออก'}
                </div>
                <div style={{display: 'flex', gap: 6, flexWrap: 'wrap'}}>
                  <button
                    type="button"
                    className="pw-primary"
                    disabled={!activeBinding?.draft || !onOpenDocument}
                    onClick={() => activeBinding?.draft && onOpenDocument?.(activeBinding.draft)}
                    style={{fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5}}
                  >
                    <ExternalLink size={13} strokeWidth={1.75} />
                    เปิดแก้ไขเอกสาร
                  </button>
                  <button
                    type="button"
                    disabled={!activeBinding?.draft || bindingBusy}
                    onClick={() => activeBinding?.draft && void downloadCoreDocument(activeBinding.draft, 'pdf')}
                    style={{fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5}}
                  >
                    <Download size={13} strokeWidth={1.75} />
                    PDF
                  </button>
                  <button
                    type="button"
                    disabled={!activeBinding?.draft || bindingBusy}
                    onClick={() => activeBinding?.draft && void downloadCoreDocument(activeBinding.draft, 'word')}
                    style={{fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 5}}
                  >
                    <Download size={13} strokeWidth={1.75} />
                    Word
                  </button>
                </div>
              </div>
            )}

            <div
              ref={previewContainerRef}
              className="pw-preview-canvas"
              style={{
                background: '#CBD5E1',
                borderRadius: 8,
                padding: 8,
                maxHeight: 680,
                overflow: 'auto',
              }}
            >
              {previewHtml ? (
                <div
                  style={{
                    width: Math.floor(794 * previewScale),
                    height: Math.ceil(previewHeight * previewScale),
                    margin: '0 auto',
                    overflow: 'hidden',
                    background: '#FFFFFF',
                    boxShadow: '0 4px 16px rgba(15,23,42,0.16)',
                  }}
                >
                  <iframe
                    ref={iframeRef}
                    title={`ตัวอย่าง A4 ${activeMapped?.title ?? ''}`}
                    sandbox="allow-scripts allow-modals"
                    srcDoc={previewHtml}
                    style={{
                      width: 794,
                      height: previewHeight,
                      border: 0,
                      background: '#FFFFFF',
                      transform: `scale(${previewScale})`,
                      transformOrigin: 'top left',
                    }}
                  />
                </div>
              ) : (
                <div style={{padding: 24, textAlign: 'center', opacity: 0.7}}>กำลังจัดหน้าตัวอย่าง A4…</div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
