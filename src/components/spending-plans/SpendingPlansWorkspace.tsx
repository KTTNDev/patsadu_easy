'use client';

import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Copy,
  Download,
  Equal,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FolderSync,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  createDefaultSpendingPlan,
  createWorkUnit,
  getQuarterMeta,
  sumSpendingPlan,
  sumWorkUnit,
  type StoredSpendingPlan,
} from '@/lib/spending-plans/schema';
import type {SpendingPlanCoreBinding} from '@/lib/spending-plans/storage';
import {getDocuments} from '@/app/actions';
import type {SavedDraft} from '@/lib/document';
import {useSaveShortcut} from '@/lib/save-shortcut';
import {isBackgroundSyncRunning, runBackgroundSync} from '@/lib/sync-status-store';
import {BackgroundActivityPill} from '../ui/BackgroundActivityPill';
import {SafeDeleteDialog} from '../ui/SafeDeleteDialog';
import {WorkspaceLoading} from '../workspace-loading';

interface PlanEntry {
  plan: StoredSpendingPlan;
  bindings: SpendingPlanCoreBinding[];
}

export interface SpendingPlansWorkspaceProps {
  organization?: string;
  department?: string;
  phone?: string;
  requestedPlan?: {planId: string; docKey?: string} | null;
  onRequestedPlanHandled?: () => void;
  onDirty?: (dirty: boolean) => void;
  onBusy?: (busy: boolean) => void;
  onOpenDocument?: (doc: SavedDraft) => boolean;
  onDraftsChanged?: (docs: SavedDraft[]) => void;
}

const fmtNum = (n: number) =>
  n === 0
    ? '0'
    : n.toLocaleString('en-US', {
        minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
        maximumFractionDigits: 2,
      });

const CARD: React.CSSProperties = {
  background: '#F2F4F7',
  border: '1px solid #CBD5E1',
  borderRadius: 12,
  padding: 16,
};

const INPUT: React.CSSProperties = {
  width: '100%',
  padding: '7px 10px',
  borderRadius: 8,
  border: '1px solid #CBD5E1',
  background: '#FFFFFF',
  color: '#0F172A',
  fontSize: 13.5,
  fontFamily: 'inherit',
  boxSizing: 'border-box',
};

const NUM_INPUT: React.CSSProperties = {
  ...INPUT,
  textAlign: 'right',
  fontVariantNumeric: 'tabular-nums',
  padding: '6px 8px',
};

const LABEL: React.CSSProperties = {
  display: 'block',
  fontSize: 12,
  fontWeight: 600,
  color: '#334155',
  marginBottom: 4,
};

export function SpendingPlansWorkspace({
  organization,
  department,
  phone,
  requestedPlan,
  onRequestedPlanHandled,
  onDirty,
  onBusy,
  onOpenDocument,
  onDraftsChanged,
}: SpendingPlansWorkspaceProps) {
  const [loading, setLoading] = useState(true);
  const [entries, setEntries] = useState<PlanEntry[]>([]);
  const [activePlan, setActivePlan] = useState<StoredSpendingPlan | null>(null);
  const [activeBindings, setActiveBindings] = useState<SpendingPlanCoreBinding[]>([]);
  const [activeUnitIdx, setActiveUnitIdx] = useState(0);
  const [baseline, setBaseline] = useState('');
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [syncingMirror, setSyncingMirror] = useState(false);
  const [toast, setToast] = useState<{text: string; error?: boolean} | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StoredSpendingPlan | null>(null);

  const dirty = activePlan ? JSON.stringify(activePlan.planInput) !== baseline : false;
  const busy = saving || generating || syncingMirror;

  useEffect(() => {
    onDirty?.(dirty);
  }, [dirty, onDirty]);

  useEffect(() => {
    onBusy?.(busy);
  }, [busy, onBusy]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/spending-plans', {cache: 'no-store'});
      if (!res.ok) throw new Error('โหลดรายการแผนการใช้จ่ายเงินรวมไม่สำเร็จ');
      const data = (await res.json()) as {plans: PlanEntry[]};
      setEntries(data.plans || []);
    } catch (e) {
      setToast({
        text: e instanceof Error ? e.message : 'โหลดข้อมูลไม่สำเร็จ',
        error: true,
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    if (!requestedPlan?.planId || loading) return;
    const found = entries.find(e => e.plan.planInput.id === requestedPlan.planId);
    if (found) {
      setActivePlan(found.plan);
      setActiveBindings(found.bindings);
      setBaseline(JSON.stringify(found.plan.planInput));
      if (requestedPlan.docKey && requestedPlan.docKey.startsWith('unit:')) {
        const uid = requestedPlan.docKey.slice(5);
        const idx = found.plan.planInput.workUnits.findIndex(u => u.id === uid);
        setActiveUnitIdx(idx >= 0 ? idx : 0);
      } else {
        setActiveUnitIdx(0);
      }
      onRequestedPlanHandled?.();
    }
  }, [requestedPlan, entries, loading, onRequestedPlanHandled]);

  const openEntry = (entry: PlanEntry) => {
    setActivePlan(entry.plan);
    setActiveBindings(entry.bindings);
    setBaseline(JSON.stringify(entry.plan.planInput));
    setActiveUnitIdx(0);
  };

  const handleCreateNew = () => {
    const id = `sp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const fresh = createDefaultSpendingPlan(id, {
      organization,
      divisionName: department,
      phone,
    });
    setActivePlan(fresh);
    setActiveBindings([]);
    setBaseline('');
    setActiveUnitIdx(0);
  };

  const handleCloneNextQuarter = (source: StoredSpendingPlan) => {
    const id = `sp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const src = source.planInput;
    const nextQ = ((src.quarter % 4) + 1) as 1 | 2 | 3 | 4;
    const nextFy = src.quarter === 4 ? src.fiscalYearBE + 1 : src.fiscalYearBE;
    const nowIso = new Date().toISOString();
    const cloned: StoredSpendingPlan = {
      version: 1,
      createdAt: nowIso,
      updatedAt: nowIso,
      planInput: {
        ...src,
        id,
        fiscalYearBE: nextFy,
        quarter: nextQ,
        memoNo: '',
        memoDate: nowIso.slice(0, 10),
        dueDate: '',
        workUnits: src.workUnits.map((u, idx) => ({
          id: `wu-${Date.now().toString(36)}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
          workName: u.workName,
          rows: u.rows.map(r => ({...r})),
          note: u.note,
        })),
      },
    };
    setActivePlan(cloned);
    setActiveBindings([]);
    setBaseline('');
    setActiveUnitIdx(0);
    setToast({text: `คัดลอกข้อมูลไปไตรมาส ${nextQ}/${nextFy} แล้ว — ตรวจยอดแล้วกดบันทึกได้เลย`});
  };

  const updateInput = (patch: Partial<StoredSpendingPlan['planInput']>) => {
    setActivePlan(prev => (prev ? {...prev, planInput: {...prev.planInput, ...patch}} : prev));
  };

  const updateActiveUnit = (
    updater: (
      u: StoredSpendingPlan['planInput']['workUnits'][number],
    ) => StoredSpendingPlan['planInput']['workUnits'][number],
  ) => {
    setActivePlan(prev => {
      if (!prev) return prev;
      const units = prev.planInput.workUnits.map((u, i) => (i === activeUnitIdx ? updater(u) : u));
      return {...prev, planInput: {...prev.planInput, workUnits: units}};
    });
  };

  const persistPlan = useCallback(
    async (planToSave: StoredSpendingPlan): Promise<PlanEntry | null> => {
      if (isBackgroundSyncRunning()) {
        setToast({
          text: 'กำลังซิงก์โฟลเดอร์อยู่ กรุณารอซิงก์เสร็จก่อนบันทึก',
          error: true,
        });
        return null;
      }
      setSaving(true);
      try {
        const isExisting = entries.some(e => e.plan.planInput.id === planToSave.planInput.id);
        const res = await fetch('/api/spending-plans', {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({
            plan: planToSave,
            expectedVersion: isExisting ? planToSave.version : undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'บันทึกไม่สำเร็จ');
        const entry: PlanEntry = {plan: data.plan, bindings: data.bindings || []};
        setActivePlan(entry.plan);
        setActiveBindings(entry.bindings);
        setBaseline(JSON.stringify(entry.plan.planInput));
        setEntries(prev => [
          entry,
          ...prev.filter(e => e.plan.planInput.id !== entry.plan.planInput.id),
        ]);
        return entry;
      } catch (e) {
        setToast({text: e instanceof Error ? e.message : 'บันทึกไม่สำเร็จ', error: true});
        return null;
      } finally {
        setSaving(false);
      }
    },
    [entries],
  );

  const handleSave = useCallback(async () => {
    if (!activePlan || saving || generating) return;
    const saved = await persistPlan(activePlan);
    if (saved) setToast({text: 'บันทึกแผนการใช้จ่ายเงินรวมเรียบร้อยแล้ว'});
  }, [activePlan, saving, generating, persistPlan]);

  const saveRef = useRef(handleSave);
  saveRef.current = handleSave;
  useSaveShortcut(() => {
    void saveRef.current();
  }, Boolean(activePlan));

  const handleGenerateCoreDocs = async (mode: 'create' | 'sync') => {
    if (!activePlan || busy) return;
    let current = activePlan;
    if (dirty || !entries.some(e => e.plan.planInput.id === activePlan.planInput.id)) {
      const saved = await persistPlan(activePlan);
      if (!saved) return;
      current = saved.plan;
    }
    setGenerating(true);
    try {
      const res = await fetch('/api/spending-plans/core-drafts', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          planId: current.planInput.id,
          planVersion: current.version,
          mode,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'สร้างเอกสารไม่สำเร็จ');
      const bindings = data as SpendingPlanCoreBinding[];
      setActiveBindings(bindings);
      setEntries(prev =>
        prev.map(e =>
          e.plan.planInput.id === current.planInput.id ? {plan: current, bindings} : e,
        ),
      );
      const allDocs = await getDocuments();
      onDraftsChanged?.(allDocs);
      setToast({
        text:
          mode === 'create'
            ? `สร้างเอกสารครบชุด ${bindings.length} ฉบับเรียบร้อยแล้ว`
            : `ซิงก์อัปเดตเอกสารทั้งชุด ${bindings.length} ฉบับเรียบร้อยแล้ว`,
      });
    } catch (e) {
      setToast({text: e instanceof Error ? e.message : 'สร้างเอกสารไม่สำเร็จ', error: true});
    } finally {
      setGenerating(false);
    }
  };

  const handleOpenCoreDraft = async (coreDraftId: string) => {
    if (!onOpenDocument) return;
    try {
      const allDocs = await getDocuments();
      onDraftsChanged?.(allDocs);
      const found = allDocs.find(d => d.id === coreDraftId);
      if (!found) {
        setToast({text: 'ไม่พบร่างเอกสาร กรุณากดสร้างเอกสารใหม่', error: true});
        return;
      }
      onOpenDocument(found);
    } catch {
      setToast({text: 'เปิดเอกสารไม่สำเร็จ', error: true});
    }
  };

  const handleSyncMirror = async (planId?: string) => {
    if (syncingMirror) return;
    if (!planId) {
      void runBackgroundSync('spending-plans');
      setToast({text: 'เริ่มซิงก์แผนการใช้จ่ายเงินรวมเบื้องหลังแล้ว'});
      return;
    }
    setSyncingMirror(true);
    try {
      const res = await fetch('/api/spending-plans/mirror-backup', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({action: 'syncNow', planId}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'ซิงก์โฟลเดอร์ไม่สำเร็จ');
      setToast({text: data.message || 'ซิงก์โฟลเดอร์เรียบร้อยแล้ว'});
    } catch (e) {
      setToast({text: e instanceof Error ? e.message : 'ซิงก์โฟลเดอร์ไม่สำเร็จ', error: true});
    } finally {
      setSyncingMirror(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const id = deleteTarget.planInput.id;
    setDeleteTarget(null);
    try {
      const res = await fetch(`/api/spending-plans?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('ลบไม่สำเร็จ');
      setEntries(prev => prev.filter(e => e.plan.planInput.id !== id));
      if (activePlan?.planInput.id === id) {
        setActivePlan(null);
        setActiveBindings([]);
      }
      setToast({text: 'ลบรายงานแผนการใช้จ่ายเงินรวมแล้ว'});
    } catch (e) {
      setToast({text: e instanceof Error ? e.message : 'ลบไม่สำเร็จ', error: true});
    }
  };

  const activeInput = activePlan?.planInput;
  const qMeta = useMemo(
    () =>
      activeInput
        ? getQuarterMeta(activeInput.quarter, activeInput.fiscalYearBE)
        : null,
    [activeInput?.quarter, activeInput?.fiscalYearBE],
  );
  const activeUnit = activeInput?.workUnits[activeUnitIdx] ?? activeInput?.workUnits[0];
  const unitSum = useMemo(() => (activeUnit ? sumWorkUnit(activeUnit) : null), [activeUnit]);
  const planSum = useMemo(() => (activeInput ? sumSpendingPlan(activeInput) : null), [activeInput]);

  if (loading) {
    return <WorkspaceLoading label="กำลังโหลดรายงานแผนการใช้จ่ายเงินรวม…" />;
  }

  return (
    <div
      style={{
        padding: '18px 22px 48px',
        maxWidth: 1240,
        margin: '0 auto',
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
      }}
    >
      <BackgroundActivityPill
        visible={saving || generating || syncingMirror}
        label={
          generating
            ? 'กำลังสร้างชุดเอกสารแผนการใช้จ่ายเงินรวม…'
            : syncingMirror
              ? 'กำลังซิงก์ไฟล์ลงโฟลเดอร์กลาง…'
              : 'กำลังบันทึกข้อมูล…'
        }
      />

      {toast && (
        <div
          role="status"
          style={{
            position: 'fixed',
            top: 64,
            right: 20,
            zIndex: 950,
            padding: '10px 14px',
            borderRadius: 10,
            background: toast.error ? '#FEF2F2' : '#ECFDF5',
            border: `1px solid ${toast.error ? '#FECACA' : '#A7F3D0'}`,
            color: toast.error ? '#991B1B' : '#065F46',
            fontSize: 13,
            fontWeight: 600,
            boxShadow: '0 8px 24px rgba(15,23,42,0.14)',
          }}
        >
          {toast.text}
        </div>
      )}

      <SafeDeleteDialog
        open={Boolean(deleteTarget)}
        title="ยืนยันการลบรายงานแผนการใช้จ่ายเงินรวม"
        itemName={
          deleteTarget
            ? `ไตรมาส ${deleteTarget.planInput.quarter}/${deleteTarget.planInput.fiscalYearBE} (${deleteTarget.planInput.divisionName})`
            : ''
        }
        description="ข้อมูลรายงานแผนการใช้จ่ายเงินรวมนี้จะถูกลบออกจากรายการ"
        confirmLabel="ลบรายงาน"
        busy={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          void handleConfirmDelete();
        }}
      />

      {!activePlan ? (
        <>
          {/* LIST VIEW */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 12,
            }}
          >
            <div style={{display: 'flex', alignItems: 'center', gap: 10}}>
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 10,
                  background: '#05386B',
                  color: '#FFFFFF',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Wallet size={19} strokeWidth={1.75} />
              </div>
              <div>
                <h1 style={{margin: 0, fontSize: 19, fontWeight: 700, color: '#0F172A'}}>
                  แผนการใช้จ่ายเงินรวม รายไตรมาส
                </h1>
                <div style={{fontSize: 12.5, color: '#475569', fontVariantNumeric: 'tabular-nums'}}>
                  ทั้งหมด {entries.length} รายการ
                </div>
              </div>
            </div>

            <div style={{display: 'flex', alignItems: 'center', gap: 8}}>
              <button
                type="button"
                onClick={() => void handleSyncMirror()}
                disabled={busy}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '8px 13px',
                  borderRadius: 9,
                  border: '1px solid #CBD5E1',
                  background: '#FFFFFF',
                  color: '#0F172A',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <FolderSync size={15} strokeWidth={1.75} color="#05386B" />
                ซิงก์โฟลเดอร์กลาง
              </button>
              <button
                type="button"
                onClick={handleCreateNew}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '8px 14px',
                  borderRadius: 9,
                  border: 'none',
                  background: '#05386B',
                  color: '#FFFFFF',
                  fontSize: 13.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <Plus size={16} strokeWidth={2} />
                สร้างรายงานไตรมาสใหม่
              </button>
            </div>
          </div>

          {entries.length === 0 ? (
            <div
              style={{
                ...CARD,
                textAlign: 'center',
                padding: '44px 20px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 12,
              }}
            >
              <Wallet size={34} strokeWidth={1.5} color="#64748B" />
              <div style={{fontSize: 15, fontWeight: 700, color: '#0F172A'}}>
                ยังไม่มีรายงานแผนการใช้จ่ายเงินรวม
              </div>
              <button
                type="button"
                onClick={handleCreateNew}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '9px 16px',
                  borderRadius: 9,
                  border: 'none',
                  background: '#05386B',
                  color: '#FFFFFF',
                  fontSize: 13.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <Plus size={16} strokeWidth={2} />
                สร้างรายงานไตรมาสแรก
              </button>
            </div>
          ) : (
            <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: 14}}>
              {entries.map(entry => {
                const p = entry.plan.planInput;
                const q = getQuarterMeta(p.quarter, p.fiscalYearBE);
                const totals = sumSpendingPlan(p);
                const expectedDocs = 1 + p.workUnits.length;
                const syncedDocs = entry.bindings.length;
                return (
                  <div
                    key={p.id}
                    style={{
                      ...CARD,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8}}>
                      <div>
                        <div style={{display: 'flex', alignItems: 'center', gap: 7}}>
                          <span
                            style={{
                              padding: '2px 8px',
                              borderRadius: 999,
                              background: '#05386B',
                              color: '#FFFFFF',
                              fontSize: 12,
                              fontWeight: 700,
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            ไตรมาส {p.quarter}/{p.fiscalYearBE}
                          </span>
                          <span style={{fontSize: 12, color: '#475569'}}>{q.shortRangeLabel}</span>
                        </div>
                        <div style={{marginTop: 6, fontSize: 15, fontWeight: 700, color: '#0F172A'}}>
                          {p.divisionName || 'กองสวัสดิการสังคม'}
                        </div>
                        <div style={{fontSize: 12.5, color: '#475569', fontVariantNumeric: 'tabular-nums'}}>
                          {p.workUnits.length} งาน · รวม {fmtNum(totals.total)} บาท
                        </div>
                      </div>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          padding: '3px 8px',
                          borderRadius: 999,
                          fontSize: 11.5,
                          fontWeight: 600,
                          background: syncedDocs >= expectedDocs ? '#ECFDF5' : '#FEF3C7',
                          color: syncedDocs >= expectedDocs ? '#065F46' : '#92400E',
                          fontVariantNumeric: 'tabular-nums',
                        }}
                      >
                        <span
                          style={{
                            width: 6,
                            height: 6,
                            borderRadius: 999,
                            background: syncedDocs >= expectedDocs ? '#059669' : '#D97706',
                          }}
                        />
                        {syncedDocs}/{expectedDocs} ฉบับ
                      </span>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 6,
                        paddingTop: 8,
                        borderTop: '1px solid #D5DCE4',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => openEntry(entry)}
                        style={{
                          flex: 1,
                          padding: '7px 10px',
                          borderRadius: 8,
                          border: 'none',
                          background: '#05386B',
                          color: '#FFFFFF',
                          fontSize: 13,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        เปิดแก้ไข / ส่งออก
                      </button>
                      <button
                        type="button"
                        title="คัดลอกยอดไปไตรมาสถัดไป"
                        onClick={() => handleCloneNextQuarter(entry.plan)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          padding: '7px 10px',
                          borderRadius: 8,
                          border: '1px solid #CBD5E1',
                          background: '#FFFFFF',
                          color: '#0F172A',
                          fontSize: 12.5,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        <Copy size={13} strokeWidth={1.75} />
                        ไตรมาสถัดไป
                      </button>
                      <button
                        type="button"
                        aria-label="ลบรายงาน"
                        onClick={() => setDeleteTarget(entry.plan)}
                        style={{
                          padding: '7px 9px',
                          borderRadius: 8,
                          border: '1px solid #FECACA',
                          background: '#FFFFFF',
                          color: '#DC2626',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                        }}
                      >
                        <Trash2 size={14} strokeWidth={1.75} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : (
        /* EDITOR VIEW */
        activeInput &&
        qMeta &&
        activeUnit &&
        unitSum &&
        planSum && (
          <>
            {/* Sticky Action Header */}
            <div
              style={{
                position: 'sticky',
                top: 0,
                zIndex: 20,
                background: '#E6EBF0',
                padding: '8px 0 10px',
                borderBottom: '1px solid #CBD5E1',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 10,
              }}
            >
              <div style={{display: 'flex', alignItems: 'center', gap: 10}}>
                <button
                  type="button"
                  onClick={() => {
                    if (dirty && !confirm('มีการแก้ไขที่ยังไม่ได้บันทึก ต้องการกลับหน้ารายการหรือไม่?')) {
                      return;
                    }
                    setActivePlan(null);
                    setActiveBindings([]);
                  }}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '7px 11px',
                    borderRadius: 8,
                    border: '1px solid #CBD5E1',
                    background: '#FFFFFF',
                    color: '#0F172A',
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <ArrowLeft size={14} strokeWidth={1.75} />
                  รายการทั้งหมด
                </button>
                <div>
                  <div style={{fontSize: 15.5, fontWeight: 700, color: '#0F172A', fontVariantNumeric: 'tabular-nums'}}>
                    แผนการใช้จ่ายเงินรวม ไตรมาส {activeInput.quarter}/{activeInput.fiscalYearBE}
                  </div>
                  <div style={{fontSize: 12, color: '#475569'}}>
                    {qMeta.rangeLabel} · {activeInput.workUnits.length} งาน
                  </div>
                </div>
              </div>

              <div style={{display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8}}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSave()}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '8px 13px',
                    borderRadius: 8,
                    border: '1px solid #05386B',
                    background: dirty ? '#05386B' : '#FFFFFF',
                    color: dirty ? '#FFFFFF' : '#05386B',
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: busy ? 'wait' : 'pointer',
                  }}
                >
                  {saving ? (
                    <Loader2 size={14} strokeWidth={1.75} className="spin" />
                  ) : (
                    <Save size={14} strokeWidth={1.75} />
                  )}
                  บันทึก (Ctrl+S)
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void handleGenerateCoreDocs(activeBindings.length > 0 ? 'sync' : 'create')
                  }
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '8px 14px',
                    borderRadius: 8,
                    border: 'none',
                    background: '#0D9488',
                    color: '#FFFFFF',
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: busy ? 'wait' : 'pointer',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {generating ? (
                    <Loader2 size={14} strokeWidth={1.75} className="spin" />
                  ) : activeBindings.length > 0 ? (
                    <RefreshCw size={14} strokeWidth={1.75} />
                  ) : (
                    <FileSpreadsheet size={14} strokeWidth={1.75} />
                  )}
                  {activeBindings.length > 0
                    ? `ซิงก์อัปเดตทั้งชุด (${1 + activeInput.workUnits.length} ฉบับ)`
                    : `สร้างเอกสารครบชุด (${1 + activeInput.workUnits.length} ฉบับ)`}
                </button>

                {activeBindings.length > 0 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSyncMirror(activeInput.id)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '8px 12px',
                      borderRadius: 8,
                      border: '1px solid #CBD5E1',
                      background: '#FFFFFF',
                      color: '#0F172A',
                      fontSize: 13,
                      fontWeight: 600,
                      cursor: busy ? 'wait' : 'pointer',
                    }}
                  >
                    <FolderSync size={14} strokeWidth={1.75} color="#05386B" />
                    ซิงก์โฟลเดอร์
                  </button>
                )}
              </div>
            </div>

            {/* Generated Core Documents Strip */}
            {activeBindings.length > 0 && (
              <div style={{...CARD, display: 'flex', flexDirection: 'column', gap: 10}}>
                <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between'}}>
                  <div style={{display: 'flex', alignItems: 'center', gap: 7, fontSize: 13.5, fontWeight: 700, color: '#0F172A'}}>
                    <CheckCircle2 size={16} strokeWidth={1.75} color="#0D9488" />
                    เอกสารชุดพร้อมพิมพ์ / ส่งออก ({activeBindings.length} ฉบับ)
                  </div>
                </div>
                <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 10}}>
                  {activeBindings.map(b => {
                    const matchedUnit = b.doc_key.startsWith('unit:')
                      ? activeInput.workUnits.find(u => u.id === b.doc_key.slice(5))
                      : undefined;
                    const docLabel =
                      b.doc_key === 'memo'
                        ? 'บันทึกข้อความ ขอส่งรายงานแผนการใช้จ่ายเงินรวม'
                        : matchedUnit
                          ? `แผนการใช้จ่ายเงินรวม — ${matchedUnit.workName}`
                          : b.draft?.subject || b.doc_key;
                    return (
                      <div
                        key={b.doc_key}
                        style={{
                          background: '#FFFFFF',
                          border: '1px solid #CBD5E1',
                          borderRadius: 10,
                          padding: '10px 12px',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 8,
                        }}
                      >
                        <div style={{display: 'flex', alignItems: 'flex-start', gap: 7}}>
                          {b.doc_key === 'memo' ? (
                            <FileText size={15} strokeWidth={1.75} color="#05386B" style={{flexShrink: 0, marginTop: 2}} />
                          ) : (
                            <FileSpreadsheet size={15} strokeWidth={1.75} color="#0D9488" style={{flexShrink: 0, marginTop: 2}} />
                          )}
                          <div style={{fontSize: 13, fontWeight: 600, color: '#0F172A', lineHeight: 1.35}}>
                            {docLabel}
                          </div>
                        </div>
                        <div style={{display: 'flex', alignItems: 'center', gap: 6}}>
                          <button
                            type="button"
                            onClick={() => void handleOpenCoreDraft(b.draft_id)}
                            style={{
                              flex: 1,
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: 5,
                              padding: '6px 8px',
                              borderRadius: 7,
                              border: 'none',
                              background: '#05386B',
                              color: '#FFFFFF',
                              fontSize: 12,
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            <ExternalLink size={12} strokeWidth={1.75} />
                            เปิดแก้ไข / พรีวิว A4
                          </button>
                          <a
                            href={`/api/documents/${b.draft_id}/pdf`}
                            target="_blank"
                            rel="noreferrer"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              padding: '6px 8px',
                              borderRadius: 7,
                              border: '1px solid #CBD5E1',
                              background: '#F8FAFC',
                              color: '#0F172A',
                              fontSize: 12,
                              fontWeight: 600,
                              textDecoration: 'none',
                            }}
                          >
                            <Download size={12} strokeWidth={1.75} />
                            PDF
                          </a>
                          <a
                            href={`/api/documents/${b.draft_id}/word`}
                            target="_blank"
                            rel="noreferrer"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              padding: '6px 8px',
                              borderRadius: 7,
                              border: '1px solid #CBD5E1',
                              background: '#F8FAFC',
                              color: '#0F172A',
                              fontSize: 12,
                              fontWeight: 600,
                              textDecoration: 'none',
                            }}
                          >
                            <Download size={12} strokeWidth={1.75} />
                            Word
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Header Metadata Card */}
            <div style={{...CARD, display: 'flex', flexDirection: 'column', gap: 14}}>
              <div style={{fontSize: 14, fontWeight: 700, color: '#0F172A'}}>
                ข้อมูลบันทึกข้อความและรอบไตรมาส
              </div>

              <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12}}>
                <div>
                  <label style={LABEL}>ปีงบประมาณ พ.ศ.</label>
                  <input
                    type="number"
                    min={2500}
                    max={2700}
                    style={{...INPUT, fontVariantNumeric: 'tabular-nums'}}
                    value={activeInput.fiscalYearBE}
                    onChange={e =>
                      updateInput({fiscalYearBE: Math.max(2500, Number(e.target.value) || 2569)})
                    }
                  />
                </div>

                <div style={{gridColumn: 'span 2'}}>
                  <label style={LABEL}>ไตรมาส ({qMeta.rangeLabel})</label>
                  <div style={{display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6}}>
                    {([1, 2, 3, 4] as const).map(q => {
                      const selected = activeInput.quarter === q;
                      return (
                        <button
                          key={q}
                          type="button"
                          onClick={() => updateInput({quarter: q})}
                          style={{
                            padding: '7px 8px',
                            borderRadius: 8,
                            border: `1px solid ${selected ? '#05386B' : '#CBD5E1'}`,
                            background: selected ? '#05386B' : '#FFFFFF',
                            color: selected ? '#FFFFFF' : '#0F172A',
                            fontSize: 13,
                            fontWeight: 700,
                            cursor: 'pointer',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          ไตรมาส {q}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label style={LABEL}>เลขที่หนังสือ (ที่)</label>
                  <input
                    type="text"
                    placeholder="เช่น ภก 52906/..."
                    style={INPUT}
                    value={activeInput.memoNo}
                    onChange={e => updateInput({memoNo: e.target.value})}
                  />
                </div>

                <div>
                  <label style={LABEL}>วันที่บันทึกข้อความ</label>
                  <input
                    type="date"
                    style={INPUT}
                    value={activeInput.memoDate}
                    onChange={e => updateInput({memoDate: e.target.value})}
                  />
                </div>

                <div>
                  <label style={LABEL}>กำหนดส่งกองคลัง (ภายในวันที่)</label>
                  <input
                    type="date"
                    style={INPUT}
                    value={activeInput.dueDate}
                    onChange={e => updateInput({dueDate: e.target.value})}
                  />
                </div>
              </div>

              <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12}}>
                <div>
                  <label style={LABEL}>หน่วยงาน (อปท.)</label>
                  <input
                    type="text"
                    style={INPUT}
                    value={activeInput.organization}
                    onChange={e => updateInput({organization: e.target.value})}
                  />
                </div>
                <div>
                  <label style={LABEL}>กอง / สำนัก</label>
                  <input
                    type="text"
                    style={INPUT}
                    value={activeInput.divisionName}
                    onChange={e => updateInput({divisionName: e.target.value})}
                  />
                </div>
                <div>
                  <label style={LABEL}>งาน / ฝ่าย</label>
                  <input
                    type="text"
                    style={INPUT}
                    value={activeInput.sectionName}
                    onChange={e => updateInput({sectionName: e.target.value})}
                  />
                </div>
                <div>
                  <label style={LABEL}>โทรศัพท์</label>
                  <input
                    type="text"
                    style={INPUT}
                    value={activeInput.phone}
                    onChange={e => updateInput({phone: e.target.value})}
                  />
                </div>
                <div>
                  <label style={LABEL}>เรียน (ผู้รับบันทึก)</label>
                  <input
                    type="text"
                    style={INPUT}
                    value={activeInput.recipient}
                    onChange={e => updateInput({recipient: e.target.value})}
                  />
                </div>
              </div>

              <div style={{display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12}}>
                <div>
                  <label style={LABEL}>ผู้รายงาน (ลงนามซ้าย)</label>
                  <input
                    type="text"
                    style={INPUT}
                    value={activeInput.reporterName}
                    onChange={e => updateInput({reporterName: e.target.value})}
                  />
                </div>
                <div>
                  <label style={LABEL}>ตำแหน่งผู้รายงาน</label>
                  <input
                    type="text"
                    style={INPUT}
                    value={activeInput.reporterPosition}
                    onChange={e => updateInput({reporterPosition: e.target.value})}
                  />
                </div>
                <div>
                  <label style={LABEL}>หัวหน้าหน่วยงาน (ลงนามขวา / บันทึกข้อความ)</label>
                  <input
                    type="text"
                    style={INPUT}
                    value={activeInput.directorName}
                    onChange={e => updateInput({directorName: e.target.value})}
                  />
                </div>
                <div>
                  <label style={LABEL}>ตำแหน่งหัวหน้าหน่วยงาน</label>
                  <input
                    type="text"
                    style={INPUT}
                    value={activeInput.directorPosition}
                    onChange={e => updateInput({directorPosition: e.target.value})}
                  />
                </div>
              </div>
            </div>

            {/* Work-Unit Tabs + 11-Row Numeric Table */}
            <div style={{...CARD, display: 'flex', flexDirection: 'column', gap: 14}}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 10,
                }}
              >
                <div style={{display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6}}>
                  {activeInput.workUnits.map((u, idx) => {
                    const active = idx === activeUnitIdx;
                    const s = sumWorkUnit(u);
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => setActiveUnitIdx(idx)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '7px 12px',
                          borderRadius: 9,
                          border: `1px solid ${active ? '#05386B' : '#CBD5E1'}`,
                          background: active ? '#05386B' : '#FFFFFF',
                          color: active ? '#FFFFFF' : '#0F172A',
                          fontSize: 12.5,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        <span>
                          {idx + 1}. {u.workName}
                        </span>
                        <span
                          style={{
                            padding: '1px 6px',
                            borderRadius: 999,
                            background: active ? 'rgba(255,255,255,0.18)' : '#E2E8F0',
                            color: active ? '#FFFFFF' : '#334155',
                            fontSize: 11.5,
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        >
                          {fmtNum(s.total)}
                        </span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => {
                      const nextIdx = activeInput.workUnits.length;
                      const created = createWorkUnit(`งานใหม่ ${nextIdx + 1}`);
                      updateInput({workUnits: [...activeInput.workUnits, created]});
                      setActiveUnitIdx(nextIdx);
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      padding: '7px 11px',
                      borderRadius: 9,
                      border: '1px dashed #64748B',
                      background: 'transparent',
                      color: '#05386B',
                      fontSize: 12.5,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    <Plus size={14} strokeWidth={2} />
                    เพิ่มงานใหม่
                  </button>
                </div>
              </div>

              {/* Active Work Unit Name + Delete */}
              <div style={{display: 'flex', alignItems: 'flex-end', gap: 10}}>
                <div style={{flex: 1}}>
                  <label style={LABEL}>ชื่องาน (บรรทัดที่ 5 บนหัวตาราง A4)</label>
                  <input
                    type="text"
                    style={{...INPUT, fontWeight: 600}}
                    value={activeUnit.workName}
                    onChange={e => updateActiveUnit(u => ({...u, workName: e.target.value}))}
                  />
                </div>
                {activeInput.workUnits.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      const nextUnits = activeInput.workUnits.filter((_, i) => i !== activeUnitIdx);
                      updateInput({workUnits: nextUnits});
                      setActiveUnitIdx(Math.max(0, activeUnitIdx - 1));
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      padding: '7px 11px',
                      borderRadius: 8,
                      border: '1px solid #FECACA',
                      background: '#FFFFFF',
                      color: '#DC2626',
                      fontSize: 12.5,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    <Trash2 size={14} strokeWidth={1.75} />
                    ลบงานนี้
                  </button>
                )}
              </div>

              {/* 11-Row Numeric Table */}
              <div style={{overflowX: 'auto'}}>
                <table
                  style={{
                    width: '100%',
                    borderCollapse: 'collapse',
                    background: '#FFFFFF',
                    borderRadius: 10,
                    overflow: 'hidden',
                    border: '1px solid #CBD5E1',
                  }}
                >
                  <thead>
                    <tr style={{background: '#E2E8F0', color: '#0F172A', fontSize: 12.5}}>
                      <th style={{padding: '8px 8px', width: 52, textAlign: 'center', borderBottom: '1px solid #CBD5E1'}}>
                        ลำดับ
                      </th>
                      <th style={{padding: '8px 10px', textAlign: 'left', borderBottom: '1px solid #CBD5E1'}}>
                        รายการ
                      </th>
                      <th style={{padding: '8px 8px', width: 135, textAlign: 'right', borderBottom: '1px solid #CBD5E1'}}>
                        เดือน {qMeta.months[0]}
                      </th>
                      <th style={{padding: '8px 8px', width: 135, textAlign: 'right', borderBottom: '1px solid #CBD5E1'}}>
                        เดือน {qMeta.months[1]}
                      </th>
                      <th style={{padding: '8px 8px', width: 135, textAlign: 'right', borderBottom: '1px solid #CBD5E1'}}>
                        เดือน {qMeta.months[2]}
                      </th>
                      <th style={{padding: '8px 10px', width: 130, textAlign: 'right', borderBottom: '1px solid #CBD5E1'}}>
                        รวม (บาท)
                      </th>
                      <th style={{padding: '8px 6px', width: 44, textAlign: 'center', borderBottom: '1px solid #CBD5E1'}} title="คัดลอกยอดเดือนแรกให้ครบ 3 เดือน">
                        เท่ากัน
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeUnit.rows.map((row, rowIdx) => {
                      const rowTotal =
                        Math.round(((row.m1 || 0) + (row.m2 || 0) + (row.m3 || 0)) * 100) / 100;
                      const setField = (field: 'm1' | 'm2' | 'm3', raw: string) => {
                        const parsed = raw.trim() === '' ? 0 : Number(raw.replace(/,/g, ''));
                        const val = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
                        updateActiveUnit(u => ({
                          ...u,
                          rows: u.rows.map((r, i) => (i === rowIdx ? {...r, [field]: val} : r)),
                        }));
                      };
                      return (
                        <tr
                          key={row.order}
                          style={{
                            borderBottom: '1px solid #E2E8F0',
                            background: rowIdx % 2 === 1 ? '#F8FAFC' : '#FFFFFF',
                          }}
                        >
                          <td
                            style={{
                              padding: '6px 8px',
                              textAlign: 'center',
                              fontSize: 13,
                              color: '#475569',
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {row.order}
                          </td>
                          <td style={{padding: '5px 8px'}}>
                            <input
                              type="text"
                              style={{...INPUT, padding: '5px 8px', borderColor: 'transparent', background: 'transparent'}}
                              value={row.label}
                              onChange={e =>
                                updateActiveUnit(u => ({
                                  ...u,
                                  rows: u.rows.map((r, i) =>
                                    i === rowIdx ? {...r, label: e.target.value} : r,
                                  ),
                                }))
                              }
                            />
                          </td>
                          <td style={{padding: '5px 6px'}}>
                            <input
                              type="number"
                              min={0}
                              step="any"
                              aria-label={`${row.label} เดือน ${qMeta.months[0]}`}
                              style={NUM_INPUT}
                              value={row.m1 === 0 ? '' : row.m1}
                              placeholder="0"
                              onChange={e => setField('m1', e.target.value)}
                            />
                          </td>
                          <td style={{padding: '5px 6px'}}>
                            <input
                              type="number"
                              min={0}
                              step="any"
                              aria-label={`${row.label} เดือน ${qMeta.months[1]}`}
                              style={NUM_INPUT}
                              value={row.m2 === 0 ? '' : row.m2}
                              placeholder="0"
                              onChange={e => setField('m2', e.target.value)}
                            />
                          </td>
                          <td style={{padding: '5px 6px'}}>
                            <input
                              type="number"
                              min={0}
                              step="any"
                              aria-label={`${row.label} เดือน ${qMeta.months[2]}`}
                              style={NUM_INPUT}
                              value={row.m3 === 0 ? '' : row.m3}
                              placeholder="0"
                              onChange={e => setField('m3', e.target.value)}
                            />
                          </td>
                          <td
                            style={{
                              padding: '6px 10px',
                              textAlign: 'right',
                              fontSize: 13.5,
                              fontWeight: rowTotal > 0 ? 700 : 400,
                              color: rowTotal > 0 ? '#0F172A' : '#94A3B8',
                              fontVariantNumeric: 'tabular-nums',
                            }}
                          >
                            {fmtNum(rowTotal)}
                          </td>
                          <td style={{padding: '5px 6px', textAlign: 'center'}}>
                            <button
                              type="button"
                              title="คัดลอกยอดเดือนแรกให้เท่ากันทั้ง 3 เดือน"
                              onClick={() =>
                                updateActiveUnit(u => ({
                                  ...u,
                                  rows: u.rows.map((r, i) =>
                                    i === rowIdx ? {...r, m2: r.m1, m3: r.m1} : r,
                                  ),
                                }))
                              }
                              style={{
                                padding: '5px 7px',
                                borderRadius: 6,
                                border: '1px solid #CBD5E1',
                                background: '#F8FAFC',
                                color: '#334155',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                              }}
                            >
                              <Equal size={13} strokeWidth={1.75} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr style={{background: '#EFF6FF', fontWeight: 700, color: '#05386B', fontSize: 13.5}}>
                      <td colSpan={2} style={{padding: '9px 12px', textAlign: 'center'}}>
                        รวม ({activeUnit.workName})
                      </td>
                      <td style={{padding: '9px 10px', textAlign: 'right', fontVariantNumeric: 'tabular-nums'}}>
                        {fmtNum(unitSum.m1)}
                      </td>
                      <td style={{padding: '9px 10px', textAlign: 'right', fontVariantNumeric: 'tabular-nums'}}>
                        {fmtNum(unitSum.m2)}
                      </td>
                      <td style={{padding: '9px 10px', textAlign: 'right', fontVariantNumeric: 'tabular-nums'}}>
                        {fmtNum(unitSum.m3)}
                      </td>
                      <td style={{padding: '9px 10px', textAlign: 'right', fontVariantNumeric: 'tabular-nums'}}>
                        {fmtNum(unitSum.total)}
                      </td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* Note */}
              <div>
                <label style={LABEL}>หมายเหตุ (แสดงใต้ตารางของงานนี้)</label>
                <textarea
                  rows={2}
                  placeholder="ปล่อยว่างได้ (ระบบจะพิมพ์เส้นประ 2 บรรทัดให้อัตโนมัติ)"
                  style={{...INPUT, resize: 'vertical'}}
                  value={activeUnit.note}
                  onChange={e => updateActiveUnit(u => ({...u, note: e.target.value}))}
                />
              </div>

              {/* Grand Total Bar across all work units */}
              <div
                style={{
                  background: '#FFFFFF',
                  border: '1px solid #CBD5E1',
                  borderRadius: 10,
                  padding: '10px 14px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 10,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                <div style={{fontSize: 13, fontWeight: 700, color: '#0F172A'}}>
                  สรุปรวมทุกงานของกอง ({activeInput.workUnits.length} งาน)
                </div>
                <div style={{display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 16, fontSize: 13}}>
                  <span style={{color: '#475569'}}>
                    {qMeta.months[0]}: <strong style={{color: '#0F172A'}}>{fmtNum(planSum.m1)}</strong>
                  </span>
                  <span style={{color: '#475569'}}>
                    {qMeta.months[1]}: <strong style={{color: '#0F172A'}}>{fmtNum(planSum.m2)}</strong>
                  </span>
                  <span style={{color: '#475569'}}>
                    {qMeta.months[2]}: <strong style={{color: '#0F172A'}}>{fmtNum(planSum.m3)}</strong>
                  </span>
                  <span style={{color: '#05386B', fontWeight: 700}}>
                    รวมทั้งไตรมาส: {fmtNum(planSum.total)} บาท
                  </span>
                </div>
              </div>
            </div>
          </>
        )
      )}
    </div>
  );
}
