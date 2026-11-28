'use client';
import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {ArrowLeft, ChevronLeft, ChevronRight, FolderOpen, FolderPlus, Link2, Sparkles} from 'lucide-react';
import type {Draft, SavedDraft} from '@/lib/document';
import {template} from '@/lib/templates';
import type {CaseFolder} from '@/lib/cases/types';
import {
  createBlankCaseFolder,
  currentFiscalYearBE,
  fetchCaseDomain,
  postCaseAction,
} from './client-api';

interface Props {
  draft: Draft;
  savedId?: string;
  allDocuments?: SavedDraft[];
  onChange: (patch: Partial<Draft>) => void;
  onOpenCaseFolder?: (source: {caseId: string; itemId?: string}) => void;
  onOpenSiblingDraft?: (draft: SavedDraft) => void;
  onCaseFolderLoaded?: (folder: CaseFolder | null) => void;
}

const CREATE_NEW_SENTINEL = '__CREATE_NEW__';

export function CoreDocumentCasePanel({
  draft,
  savedId,
  allDocuments = [],
  onChange,
  onOpenCaseFolder,
  onOpenSiblingDraft,
  onCaseFolderLoaded,
}: Props) {
  const [folders, setFolders] = useState<CaseFolder[]>([]);
  const [version, setVersion] = useState<number | undefined>(undefined);
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newStageTitle, setNewStageTitle] = useState('รอบที่ 1 ขออนุมัติโครงการและคำสั่ง');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lastFocusedRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);

  const loadFolders = useCallback(async () => {
    try {
      const payload = await fetchCaseDomain();
      setFolders(payload.record.data.folders);
      setVersion(payload.record.version);
    } catch {
      // Non-fatal if user is offline or unauthenticated
    }
  }, []);

  useEffect(() => {
    void loadFolders();
  }, [loadFolders]);

  // Track last focused text input/textarea inside DocumentForm so variable/@ref insert lands at cursor
  useEffect(() => {
    const onFocusIn = (e: FocusEvent) => {
      const el = e.target;
      if (el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && el.type === 'text')) {
        if (!el.closest('[data-case-panel="true"]')) {
          lastFocusedRef.current = el;
        }
      }
    };
    document.addEventListener('focusin', onFocusIn);
    return () => document.removeEventListener('focusin', onFocusIn);
  }, []);

  const selectedCaseId = draft.caseFolderSource?.caseId ?? '';
  const activeFolder = useMemo(
    () => folders.find(f => f.id === selectedCaseId) ?? null,
    [folders, selectedCaseId],
  );

  useEffect(() => {
    onCaseFolderLoaded?.(activeFolder);
  }, [activeFolder, onCaseFolderLoaded]);

  const siblingDocs = useMemo(() => {
    if (!activeFolder) return [];
    const byId = new Map(allDocuments.map(d => [d.id, d]));
    const stageOrder = new Map(activeFolder.stages.map(s => [s.id, s.order]));
    return activeFolder.items
      .filter(i => i.kind === 'CORE_DOCUMENT')
      .sort((a, b) => {
        const sa = stageOrder.get(a.stageId) ?? 9999;
        const sb = stageOrder.get(b.stageId) ?? 9999;
        return sa !== sb ? sa - sb : a.order - b.order;
      })
      .map(i => ({
        item: i,
        doc: byId.get(i.documentId) ?? null,
      }))
      .filter((entry): entry is {item: typeof entry.item; doc: SavedDraft} => Boolean(entry.doc));
  }, [activeFolder, allDocuments]);

  const currentIdx = useMemo(
    () => (savedId ? siblingDocs.findIndex(s => s.doc.id === savedId) : -1),
    [siblingDocs, savedId],
  );

  function insertToken(token: string) {
    const el = lastFocusedRef.current;
    if (el && el.isConnected && !el.disabled && !el.readOnly) {
      const start = el.selectionStart ?? el.value.length;
      const end = el.selectionEnd ?? el.value.length;
      const next = el.value.slice(0, start) + token + el.value.slice(end);
      // Trigger React controlled input change via native setter
      const proto =
        el instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) {
        setter.call(el, next);
        el.dispatchEvent(new Event('input', {bubbles: true}));
        el.focus();
        el.setSelectionRange(start + token.length, start + token.length);
        return;
      }
    }

    // Fallback: append directly into the primary body field of the draft
    if (draft.type === 'internal' && draft.bodyMode === 'structured') {
      const sep = draft.background && !draft.background.endsWith(' ') ? ' ' : '';
      onChange({background: `${draft.background}${sep}${token}`});
    } else if (draft.type === 'external' && token.startsWith('{{ref:') && !draft.reference) {
      onChange({reference: token});
    } else {
      const sep = draft.body && !draft.body.endsWith('\n') && !draft.body.endsWith(' ') ? ' ' : '';
      onChange({body: `${draft.body}${sep}${token}`});
    }
  }

  function handleSelectFolder(value: string) {
    setError('');
    if (value === CREATE_NEW_SENTINEL) {
      setCreating(true);
      return;
    }
    setCreating(false);
    if (!value) {
      onChange({caseFolderSource: undefined});
      return;
    }
    const target = folders.find(f => f.id === value);
    if (!target) return;
    const firstStage = [...target.stages].sort((a, b) => a.order - b.order)[0];
    onChange({
      caseFolderSource: {
        caseId: target.id,
        itemId:
          draft.caseFolderSource?.caseId === target.id
            ? draft.caseFolderSource.itemId
            : `item-${crypto.randomUUID().slice(0, 8)}`,
        stageId: firstStage?.id ?? 'stage-1',
        folderName: target.title,
        docLabel: draft.subject || template(draft.type).name,
      },
    });
  }

  async function handleCreateNewFolder() {
    if (!newTitle.trim()) {
      setError('กรุณาระบุชื่อแฟ้มงานใหม่');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const created = createBlankCaseFolder({
        title: newTitle.trim(),
        fiscalYearBE: currentFiscalYearBE(),
        category: 'โครงการทั่วไป',
      });
      if (newStageTitle.trim() && created.stages[0]) {
        created.stages[0].title = newStageTitle.trim();
      }
      const res = await postCaseAction({
        action: 'upsertFolder',
        expectedVersion: version,
        folder: created,
      });
      setFolders(res.record.data.folders);
      setVersion(res.record.version);
      setCreating(false);
      setNewTitle('');
      onChange({
        caseFolderSource: {
          caseId: created.id,
          itemId: `item-${crypto.randomUUID().slice(0, 8)}`,
          stageId: created.stages[0].id,
          folderName: created.title,
          docLabel: draft.subject || template(draft.type).name,
        },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'สร้างแฟ้มงานใหม่ไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  }

  const activeFolders = folders.filter(f => f.status !== 'ARCHIVED' || f.id === selectedCaseId);

  return (
    <section
      data-case-panel="true"
      aria-label="จัดเก็บเข้าแฟ้มงานสารบรรณ"
      style={{
        background: activeFolder ? '#eff6ff' : '#f8fafc',
        border: `1px solid ${activeFolder ? '#93c5fd' : '#cbd5e1'}`,
        borderRadius: 12,
        padding: '10px 14px',
        marginBottom: 12,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 8,
        }}
      >
        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flex: '1 1 280px',
            fontSize: '0.86rem',
            fontWeight: 600,
            color: '#1e293b',
            margin: 0,
          }}
        >
          <FolderOpen size={16} style={{color: '#2563eb', flexShrink: 0}} />
          <span style={{whiteSpace: 'nowrap'}}>จัดเก็บเข้าแฟ้มงาน</span>
          <select
            aria-label="จัดเก็บเข้าแฟ้มงาน"
            value={creating ? CREATE_NEW_SENTINEL : selectedCaseId}
            onChange={e => handleSelectFolder(e.target.value)}
            style={{
              flex: 1,
              minWidth: 180,
              padding: '6px 10px',
              borderRadius: 8,
              border: '1px solid #cbd5e1',
              background: '#fff',
              fontSize: '0.84rem',
            }}
          >
            <option value="">ไม่จัดเข้าแฟ้ม (เอกสารเดี่ยว)</option>
            {activeFolders.map(f => (
              <option key={f.id} value={f.id}>
                {f.title} (พ.ศ. {f.fiscalYearBE})
              </option>
            ))}
            <option value={CREATE_NEW_SENTINEL}>+ สร้างแฟ้มงานใหม่...</option>
          </select>
        </label>

        {activeFolder && (
          <div style={{display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap'}}>
            {onOpenCaseFolder && (
              <button
                type="button"
                className="secondary"
                style={{padding: '5px 10px', fontSize: '0.8rem'}}
                onClick={() =>
                  onOpenCaseFolder({
                    caseId: activeFolder.id,
                    itemId: draft.caseFolderSource?.itemId,
                  })
                }
              >
                <ArrowLeft size={14} />
                กลับไปดูลายแทงแฟ้ม
              </button>
            )}
            {siblingDocs.length > 1 && onOpenSiblingDraft && currentIdx >= 0 && (
              <div style={{display: 'inline-flex', gap: 4}}>
                <button
                  type="button"
                  className="secondary"
                  style={{padding: '5px 8px', fontSize: '0.78rem'}}
                  disabled={currentIdx <= 0}
                  title="เอกสารก่อนหน้าในแฟ้ม"
                  onClick={() => onOpenSiblingDraft(siblingDocs[currentIdx - 1].doc)}
                >
                  <ChevronLeft size={14} />
                </button>
                <button
                  type="button"
                  className="secondary"
                  style={{padding: '5px 8px', fontSize: '0.78rem'}}
                  disabled={currentIdx >= siblingDocs.length - 1}
                  title="เอกสารถัดไปในแฟ้ม"
                  onClick={() => onOpenSiblingDraft(siblingDocs[currentIdx + 1].doc)}
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {creating && (
        <div
          style={{
            display: 'flex',
            gap: 8,
            flexWrap: 'wrap',
            alignItems: 'center',
            background: '#fff',
            border: '1px solid #bfdbfe',
            borderRadius: 8,
            padding: 8,
          }}
        >
          <FolderPlus size={15} style={{color: '#2563eb'}} />
          <input
            aria-label="ชื่อแฟ้มงานใหม่"
            placeholder="ชื่อแฟ้มงาน / โครงการใหม่..."
            value={newTitle}
            onChange={e => setNewTitle(e.target.value)}
            style={{
              flex: '2 1 200px',
              padding: '6px 9px',
              borderRadius: 6,
              border: '1px solid #cbd5e1',
              fontSize: '0.84rem',
            }}
          />
          <input
            aria-label="ชื่อรอบเสนอเซ็นแรก"
            placeholder="รอบเสนอเซ็นแรก"
            value={newStageTitle}
            onChange={e => setNewStageTitle(e.target.value)}
            style={{
              flex: '1 1 160px',
              padding: '6px 9px',
              borderRadius: 6,
              border: '1px solid #cbd5e1',
              fontSize: '0.84rem',
            }}
          />
          <button
            type="button"
            className="primary"
            disabled={busy}
            style={{padding: '6px 12px', fontSize: '0.82rem'}}
            onClick={() => void handleCreateNewFolder()}
          >
            {busy ? 'กำลังสร้าง…' : 'สร้างและผูกแฟ้ม'}
          </button>
          <button
            type="button"
            className="secondary"
            style={{padding: '6px 10px', fontSize: '0.82rem'}}
            onClick={() => {
              setCreating(false);
              setError('');
            }}
          >
            ยกเลิก
          </button>
        </div>
      )}

      {error && (
        <div style={{color: '#b91c1c', fontSize: '0.8rem'}} role="alert">
          {error}
        </div>
      )}

      {/* Case Context Toolbar: Insert Shared Variables & Live @ref Citations */}
      {activeFolder && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 8,
            paddingTop: 6,
            borderTop: '1px dashed #93c5fd',
            fontSize: '0.8rem',
          }}
        >
          <label style={{display: 'inline-flex', alignItems: 'center', gap: 5, margin: 0}}>
            <Sparkles size={13} style={{color: '#2563eb'}} />
            <select
              aria-label="แทรกตัวแปรแฟ้ม"
              value=""
              onChange={e => {
                if (e.target.value) insertToken(`{{var.${e.target.value}}}`);
              }}
              style={{
                padding: '4px 8px',
                borderRadius: 6,
                border: '1px solid #93c5fd',
                background: '#fff',
                fontSize: '0.8rem',
              }}
            >
              <option value="">+ แทรกตัวแปรแฟ้ม ({activeFolder.variables.length})</option>
              {activeFolder.variables.map(v => (
                <option key={v.key} value={v.key}>
                  {v.label} ({`{{var.${v.key}}}`}) {v.value ? `= ${v.value}` : ''}
                </option>
              ))}
            </select>
          </label>

          <label style={{display: 'inline-flex', alignItems: 'center', gap: 5, margin: 0}}>
            <Link2 size={13} style={{color: '#7c3aed'}} />
            <select
              aria-label="อ้างอิงเอกสารในแฟ้ม"
              value=""
              onChange={e => {
                if (e.target.value) insertToken(e.target.value);
              }}
              style={{
                padding: '4px 8px',
                borderRadius: 6,
                border: '1px solid #c4b5fd',
                background: '#fff',
                fontSize: '0.8rem',
              }}
            >
              <option value="">
                @ อ้างอิงเอกสารในแฟ้ม ({siblingDocs.filter(s => s.doc.id !== savedId).length})
              </option>
              {siblingDocs
                .filter(s => s.doc.id !== savedId)
                .map(({doc}) => (
                  <option key={doc.id} value={`{{ref:${doc.id}:full}}`}>
                    อ้างเต็ม: {doc.subject || template(doc.type).name} ({doc.number || 'รอเลข'})
                  </option>
                ))}
            </select>
          </label>

          {activeFolder.stages.length > 1 && (
            <label style={{display: 'inline-flex', alignItems: 'center', gap: 5, margin: 0}}>
              <span>รอบ:</span>
              <select
                aria-label="รอบเสนอเซ็นในแฟ้ม"
                value={draft.caseFolderSource?.stageId ?? activeFolder.stages[0]?.id ?? ''}
                onChange={e =>
                  onChange({
                    caseFolderSource: {
                      ...draft.caseFolderSource!,
                      stageId: e.target.value,
                    },
                  })
                }
                style={{
                  padding: '4px 8px',
                  borderRadius: 6,
                  border: '1px solid #cbd5e1',
                  background: '#fff',
                  fontSize: '0.8rem',
                }}
              >
                {[...activeFolder.stages]
                  .sort((a, b) => a.order - b.order)
                  .map(s => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
              </select>
            </label>
          )}
        </div>
      )}
    </section>
  );
}
