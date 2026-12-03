'use client';
import {useState} from 'react';
import {
  ArrowDown,
  ArrowUp,
  CopyPlus,
  FilePlus2,
  FileText,
  FolderPlus,
  Link2,
  Paperclip,
  Plus,
  Printer,
  Trash2,
} from 'lucide-react';
import type {SavedDraft} from '@/lib/document';
import {templates, type DocumentType} from '@/lib/templates';
import type {CaseFolder, LinkedModuleSummary} from '@/lib/cases/types';
import {buildClientRoadmap, type AvailableCoreDraftLink} from '../client-api';

interface Props {
  folder: CaseFolder;
  draftsById: ReadonlyMap<string, SavedDraft>;
  availableCoreDrafts: AvailableCoreDraftLink[];
  selectedItemId: string | null;
  linkedSummaries: ReadonlyMap<string, LinkedModuleSummary>;
  onSelectItem: (itemId: string) => void;
  onCreateCoreDoc: (templateId: DocumentType, stageId: string) => void;
  onOpenCloneDoc: (stageId: string) => void;
  onAttachCoreDoc: (documentId: string, stageId: string) => void;
  onAddExternalSlot: (stageId: string) => void;
  onOpenLinkModule: (stageId: string) => void;
  onAddStage: (title: string) => void;
  onMoveItem: (itemId: string, direction: 'up' | 'down') => void;
  onDeleteItem: (itemId: string) => void;
  onDownloadRoadmap: () => void;
  busy?: boolean;
}

export function RoadmapSidebar({
  folder,
  draftsById,
  availableCoreDrafts,
  selectedItemId,
  linkedSummaries,
  onSelectItem,
  onCreateCoreDoc,
  onOpenCloneDoc,
  onAttachCoreDoc,
  onAddExternalSlot,
  onOpenLinkModule,
  onAddStage,
  onMoveItem,
  onDeleteItem,
  onDownloadRoadmap,
  busy,
}: Props) {
  const [targetStageId, setTargetStageId] = useState<string>(folder.stages[0]?.id ?? '');
  const [showDocPicker, setShowDocPicker] = useState(false);
  const [showAttachPicker, setShowAttachPicker] = useState(false);
  const [addingStage, setAddingStage] = useState(false);
  const [newStageTitle, setNewStageTitle] = useState('');

  const activeStageId = folder.stages.some(s => s.id === targetStageId)
    ? targetStageId
    : folder.stages[0]?.id ?? '';

  const roadmapRows = buildClientRoadmap(folder, draftsById, linkedSummaries);
  const stages = [...folder.stages].sort((a, b) => a.order - b.order);

  const attachedIds = new Set(
    folder.items.filter(i => i.kind === 'CORE_DOCUMENT').map(i => i.documentId),
  );
  const attachableDrafts = availableCoreDrafts.filter(d => !attachedIds.has(d.id));

  function handleCreateStage() {
    if (!newStageTitle.trim()) return;
    onAddStage(newStageTitle.trim());
    setNewStageTitle('');
    setAddingStage(false);
  }

  return (
    <aside className="cf-panel" aria-label="ลายแทงประจำแฟ้ม">
      <div className="cf-panel-head">
        <h2>ลายแทงประจำแฟ้ม ({roadmapRows.length})</h2>
        <button
          type="button"
          className="cf-btn cf-btn-sm"
          disabled={busy}
          onClick={onDownloadRoadmap}
          title="ดาวน์โหลดลายแทง (.docx)"
        >
          <Printer size={14} />
          พิมพ์/โหลดลายแทง
        </button>
      </div>

      {stages.map(stage => {
        const rows = roadmapRows.filter(r => r.stageId === stage.id);
        return (
          <div key={stage.id} className="cf-stage-block" data-stage-id={stage.id}>
            <div className="cf-stage-title">
              <span>{stage.title}</span>
              <span className="cf-pill cf-pill-slate">{rows.length} รายการ</span>
            </div>

            {rows.length === 0 ? (
              <div style={{fontSize: '0.78rem', color: '#64748b', padding: '4px 2px'}}>
                ยังไม่มีเอกสารในรอบนี้
              </div>
            ) : (
              rows.map((row, idx) => {
                const isSelected = row.itemId === selectedItemId;
                const badgeClass = row.isMissingCoreDraft
                  ? 'cf-pill-red'
                  : row.kind === 'LINKED_MODULE_REF'
                    ? 'cf-pill-purple'
                    : row.isExternalOverride
                      ? 'cf-pill-amber'
                      : row.kind === 'EXTERNAL_FILE_SLOT'
                        ? 'cf-pill-slate'
                        : 'cf-pill-green';

                return (
                  <div
                    key={row.itemId}
                    className={`cf-roadmap-item ${isSelected ? 'is-active' : ''}`}
                    data-roadmap-item-id={row.itemId}
                    onClick={() => onSelectItem(row.itemId)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={e => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectItem(row.itemId);
                      }
                    }}
                  >
                    <div className="cf-roadmap-row-top">
                      <span style={{display: 'inline-flex', alignItems: 'center', gap: 5}}>
                        <span className="cf-roadmap-seq">{row.sequence}</span>
                        <span>{row.docTypeLabel}</span>
                      </span>
                      <span className={`cf-pill ${badgeClass}`}>{row.statusBadge}</span>
                    </div>

                    <div className="cf-roadmap-title">{row.title}</div>

                    <div className="cf-roadmap-meta">
                      <span>เลขที่: {row.referenceNo}</span>
                      <span>· {row.dateThai}</span>
                      <span className="cf-pill cf-pill-blue">{row.copies} ชุด</span>
                      {row.totalAmount !== undefined && row.totalAmount > 0 && (
                        <span className="cf-pill cf-pill-purple">
                          {row.totalAmount.toLocaleString('th-TH', {minimumFractionDigits: 2})} บาท
                        </span>
                      )}
                    </div>

                    <div
                      className="cf-roadmap-item-controls"
                      onClick={e => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        className="cf-btn cf-btn-sm"
                        disabled={idx === 0}
                        aria-label={`เลื่อนขึ้น ${row.title}`}
                        onClick={() => onMoveItem(row.itemId, 'up')}
                      >
                        <ArrowUp size={12} />
                      </button>
                      <button
                        type="button"
                        className="cf-btn cf-btn-sm"
                        disabled={idx === rows.length - 1}
                        aria-label={`เลื่อนลง ${row.title}`}
                        onClick={() => onMoveItem(row.itemId, 'down')}
                      >
                        <ArrowDown size={12} />
                      </button>
                      <button
                        type="button"
                        className="cf-btn cf-btn-sm cf-btn-danger"
                        aria-label={`ลบ ${row.title}`}
                        onClick={() => onDeleteItem(row.itemId)}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        );
      })}

      <div className="cf-add-menu">
        <div className="cf-field">
          <label htmlFor="cf-target-stage">เพิ่มลงในรอบเสนอเซ็น</label>
          <select
            id="cf-target-stage"
            value={activeStageId}
            onChange={e => setTargetStageId(e.target.value)}
          >
            {stages.map(s => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          className="cf-btn cf-btn-primary"
          disabled={busy}
          onClick={() => {
            setShowDocPicker(v => !v);
            setShowAttachPicker(false);
          }}
        >
          <FilePlus2 size={15} />
          + สร้างเอกสารใหม่
        </button>

        {showDocPicker && (
          <div className="cf-doc-type-picker" role="menu" aria-label="เลือกประเภทเอกสาร Core">
            {templates.map(tpl => (
              <button
                key={tpl.id}
                type="button"
                className="cf-btn cf-btn-sm"
                style={{justifyContent: 'flex-start'}}
                disabled={busy}
                onClick={() => {
                  onCreateCoreDoc(tpl.id, activeStageId);
                  setShowDocPicker(false);
                }}
              >
                <FileText size={13} />
                {tpl.name}
              </button>
            ))}
          </div>
        )}

        <button
          type="button"
          className="cf-btn"
          disabled={busy || availableCoreDrafts.length === 0}
          onClick={() => {
            setShowDocPicker(false);
            setShowAttachPicker(false);
            onOpenCloneDoc(activeStageId);
          }}
        >
          <CopyPlus size={15} />
          ดึงเอกสารเก่ามาทำสำเนา ({availableCoreDrafts.length})
        </button>

        <button
          type="button"
          className="cf-btn"
          disabled={busy}
          onClick={() => {
            setShowAttachPicker(v => !v);
            setShowDocPicker(false);
          }}
        >
          <FolderPlus size={15} />
          ผูกเอกสารเดิม (ไม่คัดลอก) ({attachableDrafts.length})
        </button>

        {showAttachPicker && (
          <div
            className="cf-doc-type-picker"
            role="menu"
            aria-label="เลือกเอกสาร Core ที่ต้องการผูกเข้าแฟ้ม"
            style={{maxHeight: 220, overflowY: 'auto'}}
          >
            {attachableDrafts.length === 0 ? (
              <div style={{fontSize: '0.78rem', color: '#64748b', padding: 6}}>
                ไม่มีเอกสาร Core อื่นที่ยังไม่ได้ผูก
              </div>
            ) : (
              attachableDrafts.slice(0, 30).map(d => (
                <button
                  key={d.id}
                  type="button"
                  className="cf-btn cf-btn-sm"
                  style={{justifyContent: 'flex-start', textAlign: 'left'}}
                  disabled={busy}
                  onClick={() => {
                    onAttachCoreDoc(d.id, activeStageId);
                    setShowAttachPicker(false);
                  }}
                >
                  <FileText size={13} />
                  <span>
                    [{d.typeName}] {d.subject}
                  </span>
                </button>
              ))
            )}
          </div>
        )}

        <button
          type="button"
          className="cf-btn"
          onClick={() => onAddExternalSlot(activeStageId)}
        >
          <Paperclip size={15} />
          + แทรกไฟล์แนบ / แผ่นคั่น
        </button>

        <button
          type="button"
          className="cf-btn cf-btn-accent"
          onClick={() => onOpenLinkModule(activeStageId)}
        >
          <Link2 size={15} />
          + ผูกงานจัดซื้อจัดจ้าง / พัสดุ
        </button>

        {addingStage ? (
          <div style={{display: 'flex', gap: 6}}>
            <input
              placeholder="ชื่อรอบ เช่น รอบที่ 3 เบิกจ่าย"
              value={newStageTitle}
              onChange={e => setNewStageTitle(e.target.value)}
              style={{
                flex: 1,
                border: '1px solid #cbd5e1',
                borderRadius: 7,
                padding: '5px 8px',
                fontSize: '0.82rem',
              }}
            />
            <button
              type="button"
              className="cf-btn cf-btn-primary cf-btn-sm"
              onClick={handleCreateStage}
            >
              เพิ่ม
            </button>
          </div>
        ) : (
          <button type="button" className="cf-btn cf-btn-sm" onClick={() => setAddingStage(true)}>
            <Plus size={13} />
            เพิ่มรอบเสนอเซ็นใหม่
          </button>
        )}
      </div>
    </aside>
  );
}
