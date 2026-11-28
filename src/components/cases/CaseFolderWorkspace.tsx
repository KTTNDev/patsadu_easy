'use client';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileEdit,
  FileText,
  Layers,
  Link2,
  Paperclip,
  RefreshCw,
  Save,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import {CORE_DRAFT_SAVED} from '@/lib/core-draft-events';
import {statusLabels, type SavedDraft} from '@/lib/document';
import {template, type DocumentType} from '@/lib/templates';
import {validateCaseFolder} from '@/lib/cases/validator';
import type {
  CaseFolder,
  CaseFolderStatus,
  CaseItem,
  CaseValidationIssue,
  CoreDocumentItem,
  ExternalFileSlotItem,
  LinkedModuleSummary,
  LinkedModuleTarget,
} from '@/lib/cases/types';
import {
  createExternalSlotItem,
  createLinkedModuleItem,
  downloadCaseExport,
  fetchCasePreviewHtml,
  uploadCaseAttachmentFile,
  type AvailableAssetLoanLink,
  type AvailableCoreDraftLink,
  type AvailableInventoryReqLink,
  type AvailableProcurementLink,
} from './client-api';
import {CaseVariablesBar} from './roadmap/CaseVariablesBar';
import {RoadmapSidebar} from './roadmap/RoadmapSidebar';
import {LinkModuleModal} from './editor/LinkModuleModal';
import {ExportCaseModal} from './modals/ExportCaseModal';

interface Props {
  initialFolder: CaseFolder;
  initialItemId?: string;
  draftsById: Record<string, SavedDraft>;
  availableCoreDrafts: AvailableCoreDraftLink[];
  initialLinkedSummaries: Record<string, LinkedModuleSummary>;
  availableProcurement: AvailableProcurementLink[];
  availableRequisitions: AvailableInventoryReqLink[];
  availableAssetLoans: AvailableAssetLoanLink[];
  driveConnected: boolean;
  busy: boolean;
  onBack: () => void;
  onReloadDomain: () => Promise<void>;
  onSaveFolder: (folder: CaseFolder) => Promise<void>;
  onCreateCoreDoc: (
    folderId: string,
    stageId: string,
    templateId: DocumentType,
  ) => Promise<{itemId?: string; document?: SavedDraft}>;
  onAttachCoreDoc: (
    folderId: string,
    stageId: string,
    documentId: string,
  ) => Promise<{itemId?: string; document?: SavedDraft}>;
  onSaveBlueprint: (folderId: string, name: string) => Promise<void>;
  onSafeClone: (folderId: string) => Promise<void>;
  onImportedFolder: (newFolderId: string) => Promise<void>;
  onOpenDocument?: (draft: SavedDraft) => boolean | void;
  onDirtyChange?: (dirty: boolean) => void;
}

export function CaseFolderWorkspace({
  initialFolder,
  initialItemId,
  draftsById: draftsByIdObj,
  availableCoreDrafts,
  initialLinkedSummaries,
  availableProcurement,
  availableRequisitions,
  availableAssetLoans,
  driveConnected,
  busy,
  onBack,
  onReloadDomain,
  onSaveFolder,
  onCreateCoreDoc,
  onAttachCoreDoc,
  onSaveBlueprint,
  onSafeClone,
  onImportedFolder,
  onOpenDocument,
  onDirtyChange,
}: Props) {
  const [folder, setFolder] = useState<CaseFolder>(initialFolder);
  const [baseline, setBaseline] = useState<string>(() => JSON.stringify(initialFolder));
  const [selectedItemId, setSelectedItemId] = useState<string | null>(
    initialItemId && initialFolder.items.some(i => i.id === initialItemId)
      ? initialItemId
      : initialFolder.items[0]?.id ?? null,
  );
  const [linkedMapObj, setLinkedMapObj] = useState<Record<string, LinkedModuleSummary>>(
    initialLinkedSummaries,
  );
  const [previewHtml, setPreviewHtml] = useState<string>('');
  const [previewHeight, setPreviewHeight] = useState<number>(1123);
  const [previewPages, setPreviewPages] = useState<number>(0);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewZoom, setPreviewZoom] = useState(65);
  const [highlightBlanks, setHighlightBlanks] = useState(true);
  const [serverIssues, setServerIssues] = useState<CaseValidationIssue[] | null>(null);
  const [linkModalStageId, setLinkModalStageId] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const previewFrameRef = useRef<HTMLIFrameElement>(null);

  const prevFolderRef = useRef(initialFolder);
  const appliedInitialItemRef = useRef<string | undefined>(initialItemId);
  useEffect(() => {
    if (prevFolderRef.current.id !== initialFolder.id) {
      prevFolderRef.current = initialFolder;
      appliedInitialItemRef.current = initialItemId;
      setFolder(initialFolder);
      setBaseline(JSON.stringify(initialFolder));
      setSelectedItemId(
        initialItemId && initialFolder.items.some(i => i.id === initialItemId)
          ? initialItemId
          : initialFolder.items[0]?.id ?? null,
      );
    } else if (prevFolderRef.current.updatedAt !== initialFolder.updatedAt) {
      prevFolderRef.current = initialFolder;
      setFolder(initialFolder);
      setBaseline(JSON.stringify(initialFolder));
    }
    if (
      initialItemId &&
      initialItemId !== appliedInitialItemRef.current &&
      initialFolder.items.some(i => i.id === initialItemId)
    ) {
      appliedInitialItemRef.current = initialItemId;
      setSelectedItemId(initialItemId);
    }
    setLinkedMapObj(initialLinkedSummaries);
  }, [initialFolder, initialItemId, initialLinkedSummaries]);

  // Refresh domain automatically when returning from Core Editor or another tab
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') void onReloadDomain();
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === CORE_DRAFT_SAVED) refresh();
    };
    window.addEventListener('focus', refresh);
    window.addEventListener(CORE_DRAFT_SAVED, refresh);
    window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener(CORE_DRAFT_SAVED, refresh);
      window.removeEventListener('storage', onStorage);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [onReloadDomain]);

  // Listen to Core documentHtml's `sarabun-preview` measurement postMessage
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== previewFrameRef.current?.contentWindow) return;
      const data = event.data;
      if (data?.source !== 'sarabun-preview') return;
      if (Number.isFinite(data.height) && data.height > 0) setPreviewHeight(data.height);
      if (Number.isFinite(data.pages) && data.pages > 0) setPreviewPages(data.pages);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const dirty = useMemo(() => JSON.stringify(folder) !== baseline, [folder, baseline]);
  useEffect(() => {
    onDirtyChange?.(dirty);
    return () => onDirtyChange?.(false);
  }, [dirty, onDirtyChange]);

  const draftsById = useMemo(
    () => new Map<string, SavedDraft>(Object.entries(draftsByIdObj)),
    [draftsByIdObj],
  );

  const linkedSummaries = useMemo(
    () => new Map<string, LinkedModuleSummary>(Object.entries(linkedMapObj)),
    [linkedMapObj],
  );

  const selectedItem = useMemo(
    () => folder.items.find(i => i.id === selectedItemId) ?? folder.items[0] ?? null,
    [folder.items, selectedItemId],
  );

  const selectedDraft = useMemo(
    () =>
      selectedItem?.kind === 'CORE_DOCUMENT'
        ? draftsById.get(selectedItem.documentId) ?? null
        : null,
    [selectedItem, draftsById],
  );

  const localIssues = useMemo(
    () => validateCaseFolder(folder, {draftsById, linkedSummaries}),
    [folder, draftsById, linkedSummaries],
  );
  const validationIssues = serverIssues ?? localIssues;

  // Core A4 Preview (debounced 200ms) — renders directly through Core `documentHtml`
  useEffect(() => {
    if (!selectedItem || selectedItem.kind !== 'CORE_DOCUMENT' || !selectedDraft) {
      setPreviewHtml('');
      setServerIssues(null);
      setPreviewPages(0);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(() => {
      setPreviewLoading(true);
      void fetchCasePreviewHtml({
        folder,
        itemId: selectedItem.id,
        highlightBlanks,
      })
        .then(res => {
          if (cancelled) return;
          setPreviewHtml(res.html);
          setServerIssues(res.validationIssues);
          if (res.linkedSummaries) {
            setLinkedMapObj(prev => ({...prev, ...res.linkedSummaries}));
          }
        })
        .catch(() => {
          // Keep previous preview visible
        })
        .finally(() => {
          if (!cancelled) setPreviewLoading(false);
        });
    }, 200);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [folder, selectedItem, selectedDraft, highlightBlanks]);

  const handleSave = useCallback(async () => {
    setError('');
    setNotice('');
    try {
      await onSaveFolder(folder);
      setBaseline(JSON.stringify(folder));
      setNotice('บันทึกแฟ้มงานสารบรรณเรียบร้อยแล้ว');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'บันทึกแฟ้มงานไม่สำเร็จ');
    }
  }, [folder, onSaveFolder]);

  const ensureSaved = useCallback(async () => {
    if (dirty) {
      await onSaveFolder(folder);
      setBaseline(JSON.stringify(folder));
    }
  }, [dirty, folder, onSaveFolder]);

  async function handleCreateCoreDoc(templateId: DocumentType, stageId: string) {
    setError('');
    setNotice('');
    try {
      await ensureSaved();
      const res = await onCreateCoreDoc(folder.id, stageId, templateId);
      if (res.itemId) setSelectedItemId(res.itemId);
      setNotice(`สร้างเอกสาร "${template(templateId).name}" ในระบบ Core แล้ว`);
      if (res.document && onOpenDocument) {
        onOpenDocument(res.document);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'สร้างเอกสารในระบบ Core ไม่สำเร็จ');
    }
  }

  async function handleAttachCoreDoc(documentId: string, stageId: string) {
    setError('');
    setNotice('');
    try {
      await ensureSaved();
      const res = await onAttachCoreDoc(folder.id, stageId, documentId);
      if (res.itemId) setSelectedItemId(res.itemId);
      setNotice('ผูกเอกสาร Core เข้าสู่ลายแทงแล้ว');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'ผูกเอกสาร Core ไม่สำเร็จ');
    }
  }

  function handleAddExternalSlot(stageId: string) {
    const stageItems = folder.items.filter(i => i.stageId === stageId);
    const nextOrder = stageItems.reduce((m, i) => Math.max(m, i.order), -1) + 1;
    const created = createExternalSlotItem(stageId, nextOrder);
    setFolder(f => ({...f, items: [...f.items, created]}));
    setSelectedItemId(created.id);
  }

  function handleLinkModule(selection: {
    stageId: string;
    targetModule: LinkedModuleTarget;
    targetId: string;
    title: string;
    includePdfInBinder: boolean;
  }) {
    const stageItems = folder.items.filter(i => i.stageId === selection.stageId);
    const nextOrder = stageItems.reduce((m, i) => Math.max(m, i.order), -1) + 1;
    const created = createLinkedModuleItem({
      stageId: selection.stageId,
      order: nextOrder,
      targetModule: selection.targetModule,
      targetId: selection.targetId,
      title: selection.title,
      includePdfInBinder: selection.includePdfInBinder,
    });

    if (selection.targetModule === 'PROCUREMENT') {
      const p = availableProcurement.find(x => x.id === selection.targetId);
      if (p) {
        setLinkedMapObj(prev => ({
          ...prev,
          [created.id]: {
            itemId: created.id,
            targetModule: 'PROCUREMENT',
            targetId: p.id,
            found: true,
            title: p.title,
            referenceNo: p.poNumber,
            date: p.date,
            totalAmount: p.grandTotal,
            status: p.methodLabel,
            isIncomplete: false,
            incompleteReasons: [],
            pdfAvailable: true,
          },
        }));
      }
    } else if (selection.targetModule === 'INVENTORY_REQUISITION') {
      const r = availableRequisitions.find(x => x.id === selection.targetId);
      if (r) {
        setLinkedMapObj(prev => ({
          ...prev,
          [created.id]: {
            itemId: created.id,
            targetModule: 'INVENTORY_REQUISITION',
            targetId: r.id,
            found: true,
            title: r.purpose,
            referenceNo: `${r.runningNo}/${r.fiscalYearBE}`,
            date: r.requestDate,
            totalAmount: r.totalValue,
            status: r.status,
            isIncomplete: false,
            incompleteReasons: [],
            pdfAvailable: true,
          },
        }));
      }
    } else if (selection.targetModule === 'INVENTORY_ASSET_LOAN') {
      const l = availableAssetLoans.find(x => x.id === selection.targetId);
      if (l) {
        setLinkedMapObj(prev => ({
          ...prev,
          [created.id]: {
            itemId: created.id,
            targetModule: 'INVENTORY_ASSET_LOAN',
            targetId: l.id,
            found: true,
            title: l.assetName,
            referenceNo: `${l.runningNo}/${l.fiscalYearBE}`,
            date: l.loanDate,
            status: l.status,
            isIncomplete: false,
            incompleteReasons: [],
            pdfAvailable: true,
          },
        }));
      }
    }

    setFolder(f => ({...f, items: [...f.items, created]}));
    setSelectedItemId(created.id);
    setLinkModalStageId(null);
    setNotice(`ผูก "${selection.title}" เข้าสู่ลายแทงแล้ว`);
  }

  function handleAddStage(title: string) {
    const nextOrder = folder.stages.reduce((m, s) => Math.max(m, s.order), -1) + 1;
    setFolder(f => ({
      ...f,
      stages: [...f.stages, {id: `stage-${crypto.randomUUID().slice(0, 8)}`, title, order: nextOrder}],
    }));
  }

  function handleMoveItem(itemId: string, direction: 'up' | 'down') {
    const target = folder.items.find(i => i.id === itemId);
    if (!target) return;
    const peers = folder.items
      .filter(i => i.stageId === target.stageId)
      .sort((a, b) => a.order - b.order);
    const idx = peers.findIndex(i => i.id === itemId);
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= peers.length) return;
    const reordered = [...peers];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(swapIdx, 0, moved);
    const orderById = new Map(reordered.map((it, i) => [it.id, i]));
    setFolder(f => ({
      ...f,
      items: f.items.map(it =>
        orderById.has(it.id) ? {...it, order: orderById.get(it.id)!} : it,
      ),
    }));
  }

  function handleDeleteItem(itemId: string) {
    setFolder(f => ({...f, items: f.items.filter(i => i.id !== itemId)}));
    if (selectedItemId === itemId) {
      const remaining = folder.items.filter(i => i.id !== itemId);
      setSelectedItemId(remaining[0]?.id ?? null);
    }
  }

  function handleUpdateItem(nextItem: CaseItem) {
    setFolder(f => ({
      ...f,
      items: f.items.map(i => (i.id === nextItem.id ? nextItem : i)),
    }));
  }

  async function handleUploadForSelected(file: File | undefined) {
    if (!file || !selectedItem) return;
    setUploadBusy(true);
    setError('');
    try {
      const saved = await uploadCaseAttachmentFile(file);
      if (selectedItem.kind === 'EXTERNAL_FILE_SLOT') {
        handleUpdateItem({
          ...selectedItem,
          attachmentId: saved.id,
          binderBehavior: saved.fileType === 'DOCX' ? 'PRINT_DIVIDER_CHECKLIST' : 'EMBED_UPLOADED_FILE',
        });
      } else if (selectedItem.kind === 'CORE_DOCUMENT') {
        handleUpdateItem({
          ...selectedItem,
          externalOverrideAttachmentId: saved.id,
          externalOverrideNote: `อัปโหลดฉบับแก้ไขภายนอก (${saved.originalName})`,
        });
      }
      setNotice(`อัปโหลดไฟล์ "${saved.originalName}" เข้าคลังแนบ Core แล้ว`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'อัปโหลดไฟล์ไม่สำเร็จ');
    } finally {
      setUploadBusy(false);
    }
  }

  async function handleDownloadSingleWord(item: CoreDocumentItem) {
    setError('');
    try {
      const draft = draftsById.get(item.documentId);
      const res = await downloadCaseExport(
        '/api/cases/export/blank-word',
        {mode: 'single_doc', folder, itemId: item.id, highlightBlanks},
        `${draft?.subject || 'document'}.docx`,
      );
      setNotice(`ดาวน์โหลด ${res.fileName} เรียบร้อยแล้ว`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'ส่งออกไฟล์ Word ไม่สำเร็จ');
    }
  }

  async function handleDownloadRoadmap() {
    setError('');
    try {
      const res = await downloadCaseExport(
        '/api/cases/export/blank-word',
        {mode: 'roadmap', folder},
        `00_ลายแทง_${folder.title}.docx`,
      );
      setNotice(`ดาวน์โหลดใบลายแทง (${res.fileName}) แล้ว`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'ดาวน์โหลดใบลายแทงไม่สำเร็จ');
    }
  }

  async function handleBlueprintClick() {
    setError('');
    try {
      await ensureSaved();
      await onSaveBlueprint(folder.id, `${folder.title} (แม่แบบ)`);
      setNotice('บันทึกแฟ้มงานนี้เป็นแม่แบบ (Blueprint) เรียบร้อยแล้ว');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'บันทึกแม่แบบไม่สำเร็จ');
    }
  }

  async function handleSafeCloneClick() {
    setError('');
    try {
      await ensureSaved();
      await onSafeClone(folder.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'ทำ Safe Clone ไม่สำเร็จ');
    }
  }

  const errorCount = validationIssues.filter(i => i.severity === 'ERROR').length;
  const warnCount = validationIssues.filter(i => i.severity === 'WARNING').length;
  const isBusy = busy || uploadBusy;

  return (
    <div className="cf-shell" data-case-folder-id={folder.id}>
      <header className="cf-header">
        <div style={{display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap'}}>
          <button
            type="button"
            className="cf-btn cf-btn-sm"
            onClick={() => {
              if (dirty && !confirm('มีการแก้ไขที่ยังไม่บันทึก ต้องการกลับหน้ารายการแฟ้มหรือไม่?')) return;
              onBack();
            }}
          >
            <ArrowLeft size={15} />
            กลับรายการแฟ้ม
          </button>
          <div>
            <h1>{folder.title}</h1>
            <p>
              ปีงบประมาณ พ.ศ. {folder.fiscalYearBE} · หมวด: {folder.category} ·{' '}
              {dirty ? 'มีการแก้ไขที่ยังไม่บันทึก' : 'บันทึกแล้ว'}
            </p>
          </div>
        </div>

        <div className="cf-actions">
          <select
            aria-label="สถานะแฟ้มงาน"
            value={folder.status}
            onChange={e => setFolder(f => ({...f, status: e.target.value as CaseFolderStatus}))}
            style={{
              border: '1px solid #cbd5e1',
              borderRadius: 8,
              padding: '7px 10px',
              fontSize: '0.84rem',
            }}
          >
            <option value="ACTIVE">กำลังดำเนินการ</option>
            <option value="COMPLETED">เสร็จสิ้น</option>
            <option value="ARCHIVED">เก็บเข้าคลัง</option>
          </select>

          <button
            type="button"
            className="cf-btn"
            disabled={isBusy}
            onClick={() => void handleBlueprintClick()}
          >
            <Layers size={15} />
            บันทึกเป็นแม่แบบ
          </button>

          <button
            type="button"
            className="cf-btn"
            disabled={isBusy}
            onClick={() => void handleSafeCloneClick()}
          >
            <Copy size={15} />
            Safe Clone
          </button>

          <button
            type="button"
            className="cf-btn cf-btn-accent"
            disabled={isBusy}
            onClick={() => setExportOpen(true)}
          >
            <Download size={15} />
            ส่งออก PDF / ชุด Word (.zip)
          </button>

          <button
            type="button"
            className="cf-btn cf-btn-primary"
            disabled={isBusy}
            onClick={() => void handleSave()}
          >
            <Save size={15} />
            {busy ? 'กำลังบันทึก…' : 'บันทึกแฟ้มงาน'}
          </button>
        </div>
      </header>

      {notice && (
        <div className="cf-notice" role="status">
          <span>{notice}</span>
          <button type="button" className="cf-btn cf-btn-sm" onClick={() => setNotice('')}>
            ปิด
          </button>
        </div>
      )}
      {error && (
        <div className="cf-error" role="alert">
          <span>{error}</span>
          <button type="button" className="cf-btn cf-btn-sm" onClick={() => setError('')}>
            ปิด
          </button>
        </div>
      )}

      {/* Top Strip: Shared Case Variables */}
      <CaseVariablesBar
        variables={folder.variables}
        onChange={nextVars => setFolder(f => ({...f, variables: nextVars}))}
      />

      {/* Core-Native 2-Pane Workspace: Left = Roadmap, Right = Inspector & Live Core A4 Preview */}
      <div
        className="cf-workspace-grid"
        style={{gridTemplateColumns: 'minmax(320px, 400px) minmax(0, 1fr)'}}
      >
        <RoadmapSidebar
          folder={folder}
          draftsById={draftsById}
          availableCoreDrafts={availableCoreDrafts}
          selectedItemId={selectedItem?.id ?? null}
          linkedSummaries={linkedSummaries}
          onSelectItem={setSelectedItemId}
          onCreateCoreDoc={(tplId, stageId) => void handleCreateCoreDoc(tplId, stageId)}
          onAttachCoreDoc={(docId, stageId) => void handleAttachCoreDoc(docId, stageId)}
          onAddExternalSlot={handleAddExternalSlot}
          onOpenLinkModule={stageId => setLinkModalStageId(stageId)}
          onAddStage={handleAddStage}
          onMoveItem={handleMoveItem}
          onDeleteItem={handleDeleteItem}
          onDownloadRoadmap={() => void handleDownloadRoadmap()}
          busy={isBusy}
        />

        <section className="cf-panel cf-preview-col" aria-label="รายละเอียดรายการและพรีวิว A4 (Core)">
          <div className="cf-panel-head">
            <h2>
              <ShieldCheck size={16} style={{display: 'inline', marginRight: 5}} />
              รายละเอียดเอกสาร &amp; พรีวิว A4 (Core Engine)
            </h2>
            <div style={{display: 'flex', gap: 6, alignItems: 'center'}}>
              <select
                aria-label="ขนาดพรีวิว A4"
                value={previewZoom}
                onChange={e => setPreviewZoom(Number(e.target.value))}
                style={{
                  border: '1px solid #cbd5e1',
                  borderRadius: 6,
                  padding: '3px 6px',
                  fontSize: '0.78rem',
                }}
              >
                <option value={50}>50%</option>
                <option value={65}>65%</option>
                <option value={80}>80%</option>
                <option value={95}>95%</option>
              </select>
              {previewLoading && <RefreshCw size={14} className="spin" />}
            </div>
          </div>

          {/* Validator Banner */}
          <div className="cf-validation-box" aria-label="ผลการตรวจสอบความถูกต้อง">
            <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
              <strong>
                {errorCount === 0 && warnCount === 0 ? (
                  <>
                    <CheckCircle2
                      size={14}
                      style={{display: 'inline', marginRight: 4, color: '#16a34a'}}
                    />
                    ลำดับเลข วันที่ และอ้างอิงถูกต้อง
                  </>
                ) : (
                  <>
                    <AlertTriangle
                      size={14}
                      style={{display: 'inline', marginRight: 4, color: '#d97706'}}
                    />
                    พบข้อควรตรวจสอบ {validationIssues.length} รายการ
                  </>
                )}
              </strong>
              <label style={{fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: 4}}>
                <input
                  type="checkbox"
                  checked={highlightBlanks}
                  onChange={e => setHighlightBlanks(e.target.checked)}
                />
                ไฮไลต์ช่องว่าง
              </label>
            </div>
            {validationIssues.length > 0 && (
              <ul style={{margin: '6px 0 0', paddingLeft: 18, fontSize: '0.8rem'}}>
                {validationIssues.slice(0, 8).map((iss, idx) => (
                  <li
                    key={`${iss.code}-${iss.itemIds[0] ?? 'all'}-${idx}`}
                    style={{color: iss.severity === 'ERROR' ? '#b91c1c' : '#92400e'}}
                  >
                    {iss.messageTh}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {!selectedItem ? (
            <div className="cf-empty">
              <h3>เริ่มสร้างหรือผูกเอกสารแรกในแฟ้มนี้</h3>
              <p>
                กดปุ่ม &ldquo;+ สร้างเอกสารในระบบ Core (13 แบบฟอร์ม)&rdquo; หรือ &ldquo;+ ผูกเอกสารที่มีอยู่แล้วใน Core&rdquo; ทางซ้ายมือ
              </p>
            </div>
          ) : selectedItem.kind === 'CORE_DOCUMENT' ? (
            <>
              <div
                style={{
                  background: '#f8fafc',
                  border: '1px solid #bfdbfe',
                  borderRadius: 10,
                  padding: 12,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 8,
                  }}
                >
                  <div>
                    <div style={{fontWeight: 700, fontSize: '0.96rem'}}>
                      <FileText size={15} style={{display: 'inline', marginRight: 5, color: '#2563eb'}} />
                      {selectedDraft ? selectedDraft.subject || template(selectedDraft.type).name : 'ไม่พบเอกสารในระบบ Core'}
                    </div>
                    <div style={{fontSize: '0.8rem', color: '#475569', marginTop: 2}}>
                      {selectedDraft ? (
                        <>
                          แบบฟอร์ม Core: <strong>{template(selectedDraft.type).name}</strong> · เลขที่:{' '}
                          {selectedDraft.number || 'รอจองเลข'} · สถานะ:{' '}
                          {statusLabels[selectedDraft.status]} · รหัสอ้างอิง:{' '}
                          <code>{`{{ref:${selectedDraft.id}:short}}`}</code>
                        </>
                      ) : (
                        'เอกสารต้นฉบับอยู่ในถังขยะหรือถูกลบออกจากระบบ Core แล้ว'
                      )}
                    </div>
                  </div>
                  <div className="cf-actions">
                    {selectedDraft && onOpenDocument && (
                      <button
                        type="button"
                        className="cf-btn cf-btn-primary cf-btn-sm"
                        disabled={isBusy}
                        onClick={() => onOpenDocument(selectedDraft)}
                      >
                        <FileEdit size={13} />
                        แก้ไขใน Core Editor
                        <ExternalLink size={12} />
                      </button>
                    )}
                    {selectedDraft && (
                      <button
                        type="button"
                        className="cf-btn cf-btn-sm"
                        disabled={isBusy}
                        onClick={() => void handleDownloadSingleWord(selectedItem)}
                      >
                        <Download size={13} />
                        โหลด .docx
                      </button>
                    )}
                  </div>
                </div>

                <div className="cf-form-grid">
                  <div className="cf-field">
                    <label htmlFor="cf-core-copies">จำนวนชุดที่ต้องพิมพ์</label>
                    <input
                      id="cf-core-copies"
                      type="number"
                      min={1}
                      max={10}
                      value={selectedItem.copies}
                      onChange={e =>
                        handleUpdateItem({
                          ...selectedItem,
                          copies: Math.max(1, Math.min(10, Number(e.target.value) || 1)),
                        })
                      }
                    />
                  </div>
                  <div className="cf-field">
                    <label htmlFor="cf-core-copynote">หมายเหตุชุดพิมพ์ / ฉบับแก้ไขภายนอก</label>
                    <input
                      id="cf-core-copynote"
                      value={selectedItem.externalOverrideNote ?? ''}
                      onChange={e =>
                        handleUpdateItem({...selectedItem, externalOverrideNote: e.target.value})
                      }
                      placeholder="เช่น ตัวจริง 1 ชุด + คู่ฉบับ 1 ชุด"
                    />
                  </div>
                </div>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 8,
                    fontSize: '0.8rem',
                    color: '#475569',
                  }}
                >
                  <span>
                    {selectedItem.externalOverrideAttachmentId
                      ? `ใช้ไฟล์แก้ไขภายนอกแทน: ${selectedItem.externalOverrideNote || selectedItem.externalOverrideAttachmentId}`
                      : 'ใช้ร่างเอกสารจากระบบ Core โดยตรง (รองรับการอัปโหลดฉบับแก้ไขภายนอก .docx/.pdf)'}
                  </span>
                  <div style={{display: 'flex', gap: 6}}>
                    <label className="cf-btn cf-btn-sm" style={{cursor: 'pointer'}}>
                      <Upload size={12} />
                      อัปโหลดฉบับแก้ไขภายนอก
                      <input
                        type="file"
                        accept=".pdf,.docx,image/*"
                        style={{display: 'none'}}
                        disabled={isBusy}
                        onChange={e => {
                          void handleUploadForSelected(e.target.files?.[0]);
                          e.target.value = '';
                        }}
                      />
                    </label>
                    {selectedItem.externalOverrideAttachmentId && (
                      <button
                        type="button"
                        className="cf-btn cf-btn-sm cf-btn-danger"
                        onClick={() =>
                          handleUpdateItem({
                            ...selectedItem,
                            externalOverrideAttachmentId: undefined,
                            externalOverrideNote: undefined,
                          })
                        }
                      >
                        กลับไปใช้ฉบับ Core
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {selectedDraft && (
                <div className="cf-preview-stage" style={{minHeight: 540}}>
                  {previewHtml ? (
                    <div
                      style={{
                        width: Math.round(794 * (previewZoom / 100)),
                        height: Math.round(previewHeight * (previewZoom / 100)),
                        margin: '0 auto',
                        position: 'relative',
                        overflow: 'hidden',
                      }}
                    >
                      <iframe
                        ref={previewFrameRef}
                        title="พรีวิวเอกสาร A4 (Core)"
                        srcDoc={previewHtml}
                        style={{
                          width: 794,
                          height: previewHeight,
                          border: 'none',
                          transform: `scale(${previewZoom / 100})`,
                          transformOrigin: 'top left',
                          background: 'transparent',
                        }}
                      />
                    </div>
                  ) : (
                    <div className="cf-empty">กำลังสร้างพรีวิว A4 จากเครื่องยนต์ Core…</div>
                  )}
                  {previewPages > 0 && (
                    <div style={{textAlign: 'center', fontSize: '0.78rem', color: '#64748b', marginTop: 6}}>
                      ทั้งหมด {previewPages} หน้า A4 (ตรงกับ PDF / Word 100%)
                    </div>
                  )}
                </div>
              )}
            </>
          ) : selectedItem.kind === 'EXTERNAL_FILE_SLOT' ? (
            <div style={{display: 'flex', flexDirection: 'column', gap: 12}}>
              <div style={{fontWeight: 700, fontSize: '0.96rem'}}>
                <Paperclip size={15} style={{display: 'inline', marginRight: 5}} />
                เอกสารภายนอก / แผ่นคั่นประจำแฟ้ม
              </div>
              <div className="cf-form-grid">
                <div className="cf-field cf-wide">
                  <label htmlFor="cf-ext-title">ชื่อรายการเอกสารแนบ</label>
                  <input
                    id="cf-ext-title"
                    value={selectedItem.title}
                    onChange={e =>
                      handleUpdateItem({...selectedItem, title: e.target.value} as ExternalFileSlotItem)
                    }
                  />
                </div>
                <div className="cf-field">
                  <label htmlFor="cf-ext-no">เลขที่เอกสาร (ถ้ามี)</label>
                  <input
                    id="cf-ext-no"
                    value={selectedItem.externalDocNo ?? ''}
                    onChange={e =>
                      handleUpdateItem({
                        ...selectedItem,
                        externalDocNo: e.target.value,
                      } as ExternalFileSlotItem)
                    }
                  />
                </div>
                <div className="cf-field">
                  <label htmlFor="cf-ext-date">ลงวันที่ (ค.ศ. YYYY-MM-DD)</label>
                  <input
                    id="cf-ext-date"
                    type="date"
                    value={selectedItem.externalDate ?? ''}
                    onChange={e =>
                      handleUpdateItem({
                        ...selectedItem,
                        externalDate: e.target.value,
                      } as ExternalFileSlotItem)
                    }
                  />
                </div>
                <div className="cf-field">
                  <label htmlFor="cf-ext-behavior">รูปแบบการรวมเล่ม PDF</label>
                  <select
                    id="cf-ext-behavior"
                    value={selectedItem.binderBehavior}
                    onChange={e =>
                      handleUpdateItem({
                        ...selectedItem,
                        binderBehavior: e.target.value as ExternalFileSlotItem['binderBehavior'],
                      } as ExternalFileSlotItem)
                    }
                  >
                    <option value="PRINT_DIVIDER_CHECKLIST">พิมพ์แผ่นคั่นสี (สำหรับแทรกเอกสารตัวจริง)</option>
                    <option value="EMBED_UPLOADED_FILE">รวมไฟล์ที่อัปโหลดเข้าเล่ม PDF</option>
                  </select>
                </div>
                <div className="cf-field">
                  <label htmlFor="cf-ext-copies">จำนวนชุด</label>
                  <input
                    id="cf-ext-copies"
                    type="number"
                    min={1}
                    max={10}
                    value={selectedItem.copies}
                    onChange={e =>
                      handleUpdateItem({
                        ...selectedItem,
                        copies: Math.max(1, Math.min(10, Number(e.target.value) || 1)),
                      } as ExternalFileSlotItem)
                    }
                  />
                </div>
                <div className="cf-field cf-wide">
                  <label htmlFor="cf-ext-stamp">หมายเหตุเตือนบนแผ่นคั่น</label>
                  <input
                    id="cf-ext-stamp"
                    value={selectedItem.stampReminderNote ?? ''}
                    onChange={e =>
                      handleUpdateItem({
                        ...selectedItem,
                        stampReminderNote: e.target.value,
                      } as ExternalFileSlotItem)
                    }
                  />
                </div>
              </div>

              <div className="cf-actions">
                <label className="cf-btn cf-btn-primary cf-btn-sm" style={{cursor: 'pointer'}}>
                  <Upload size={13} />
                  {selectedItem.attachmentId ? 'เปลี่ยนไฟล์แนบ (PDF/รูปภาพ/Word)' : 'อัปโหลดไฟล์แนบ'}
                  <input
                    type="file"
                    accept=".pdf,.docx,image/*"
                    style={{display: 'none'}}
                    disabled={isBusy}
                    onChange={e => {
                      void handleUploadForSelected(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
                {selectedItem.attachmentId && (
                  <span className="cf-pill cf-pill-green">
                    แนบไฟล์ในคลัง Core แล้ว ({selectedItem.attachmentId.slice(0, 8)}…)
                  </span>
                )}
              </div>
            </div>
          ) : (
            <div style={{display: 'flex', flexDirection: 'column', gap: 12}}>
              <div style={{fontWeight: 700, fontSize: '0.96rem'}}>
                <Link2 size={15} style={{display: 'inline', marginRight: 5, color: '#7c3aed'}} />
                งานเชื่อมโยงจากโมดูลอื่น (Live Reference)
              </div>
              {(() => {
                const summary = linkedSummaries.get(selectedItem.id);
                return (
                  <div
                    style={{
                      background: '#faf5ff',
                      border: '1px solid #d8b4fe',
                      borderRadius: 10,
                      padding: 12,
                      fontSize: '0.86rem',
                    }}
                  >
                    <div>
                      <strong>ชื่อรายการ:</strong> {summary?.title || selectedItem.title}
                    </div>
                    <div>
                      <strong>เลขที่อ้างอิง:</strong> {summary?.referenceNo || '-'} · <strong>วันที่:</strong>{' '}
                      {summary?.date || '-'}
                    </div>
                    {summary?.totalAmount !== undefined && (
                      <div>
                        <strong>วงเงินรวม:</strong>{' '}
                        {summary.totalAmount.toLocaleString('th-TH', {minimumFractionDigits: 2})} บาท
                      </div>
                    )}
                    <div>
                      <strong>สถานะ:</strong> {summary?.status || 'ยังไม่พบข้อมูล'}
                    </div>
                  </div>
                );
              })()}
              <label className="cf-check-row">
                <input
                  type="checkbox"
                  checked={selectedItem.includePdfInBinder}
                  onChange={e =>
                    handleUpdateItem({
                      ...selectedItem,
                      includePdfInBinder: e.target.checked,
                    })
                  }
                />
                <span>รวมไฟล์ PDF ของโมดูลนี้เข้าเล่มพิมพ์อัตโนมัติ</span>
              </label>
            </div>
          )}
        </section>
      </div>

      {linkModalStageId && (
        <LinkModuleModal
          stages={folder.stages}
          initialStageId={linkModalStageId}
          availableProcurement={availableProcurement}
          availableRequisitions={availableRequisitions}
          availableAssetLoans={availableAssetLoans}
          onLink={handleLinkModule}
          onClose={() => setLinkModalStageId(null)}
        />
      )}

      {exportOpen && (
        <ExportCaseModal
          folder={folder}
          driveConnected={driveConnected}
          onImported={async newId => {
            setExportOpen(false);
            await onImportedFolder(newId);
          }}
          onNotice={setNotice}
          onClose={() => setExportOpen(false)}
        />
      )}
    </div>
  );
}
