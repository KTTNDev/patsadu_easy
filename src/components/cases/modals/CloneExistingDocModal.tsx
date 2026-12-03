'use client';
import {useMemo, useState} from 'react';
import {CopyPlus, FileEdit, FileText, FolderOpen, Search, X} from 'lucide-react';
import type {CaseStage} from '@/lib/cases/types';
import type {AvailableCoreDraftLink} from '../client-api';

interface Props {
  stages: CaseStage[];
  defaultStageId: string;
  availableDrafts: AvailableCoreDraftLink[];
  busy: boolean;
  onClone: (input: {
    sourceDocumentId: string;
    stageId: string;
    subject: string;
    clearRegistration: boolean;
    openEditorAfter: boolean;
  }) => Promise<void>;
  onClose: () => void;
}

export function CloneExistingDocModal({
  stages,
  defaultStageId,
  availableDrafts,
  busy,
  onClone,
  onClose,
}: Props) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [selectedId, setSelectedId] = useState<string>('');
  const [subject, setSubject] = useState('');
  const [stageId, setStageId] = useState(defaultStageId || stages[0]?.id || '');
  const [clearRegistration, setClearRegistration] = useState(true);
  const [error, setError] = useState('');

  const typeOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of availableDrafts) {
      map.set(d.type, d.typeName);
    }
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1], 'th'));
  }, [availableDrafts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...availableDrafts]
      .filter(d => (typeFilter === 'ALL' ? true : d.type === typeFilter))
      .filter(d =>
        !q
          ? true
          : [d.subject, d.typeName, d.number, d.folderName || '']
              .join(' ')
              .toLowerCase()
              .includes(q),
      )
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [availableDrafts, search, typeFilter]);

  const selectedDoc = useMemo(
    () => availableDrafts.find(d => d.id === selectedId) ?? null,
    [availableDrafts, selectedId],
  );

  function handleSelect(doc: AvailableCoreDraftLink) {
    setSelectedId(doc.id);
    setSubject(doc.subject);
    setError('');
  }

  async function submit(openEditorAfter: boolean) {
    if (!selectedDoc) {
      setError('กรุณาเลือกเอกสารต้นฉบับที่ต้องการดึงมาทำสำเนา');
      return;
    }
    if (!stageId) {
      setError('กรุณาเลือกรอบเสนอเซ็นปลายทาง');
      return;
    }
    setError('');
    try {
      await onClone({
        sourceDocumentId: selectedDoc.id,
        stageId,
        subject: subject.trim() || selectedDoc.subject,
        clearRegistration,
        openEditorAfter,
      });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'คัดลอกเอกสารเข้าแฟ้มไม่สำเร็จ');
    }
  }

  return (
    <div className="cf-modal-backdrop" role="dialog" aria-modal="true" aria-label="ดึงเอกสารเก่ามาทำสำเนาใหม่">
      <div className="cf-modal" style={{maxWidth: 680}}>
        <div className="cf-modal-header">
          <h3 style={{display: 'flex', alignItems: 'center', gap: 8, margin: 0}}>
            <CopyPlus size={18} />
            ดึงเอกสารเก่ามาทำสำเนาในแฟ้มนี้
          </h3>
          <button type="button" className="cf-btn cf-btn-sm" onClick={onClose} aria-label="ปิดหน้าต่าง">
            <X size={15} />
          </button>
        </div>

        <div className="cf-modal-body" style={{display: 'flex', flexDirection: 'column', gap: 10}}>
          {error && <div className="cf-alert cf-alert-error">{error}</div>}

          <div style={{display: 'flex', gap: 8, flexWrap: 'wrap'}}>
            <div style={{position: 'relative', flex: '1 1 240px'}}>
              <Search
                size={14}
                style={{
                  position: 'absolute',
                  left: 10,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: '#64748b',
                  pointerEvents: 'none',
                }}
              />
              <input
                type="search"
                aria-label="ค้นหาเอกสารเก่า"
                placeholder="ค้นหาชื่อเรื่อง, เลขที่หนังสือ, หรือชื่อแฟ้มเดิม…"
                value={search}
                onChange={e => setSearch(e.target.value)}
                style={{
                  width: '100%',
                  padding: '7px 10px 7px 32px',
                  borderRadius: 7,
                  border: '1px solid #cbd5e1',
                  fontSize: '0.84rem',
                }}
              />
            </div>
            <select
              aria-label="กรองตามประเภทเอกสาร"
              value={typeFilter}
              onChange={e => setTypeFilter(e.target.value)}
              style={{
                padding: '7px 10px',
                borderRadius: 7,
                border: '1px solid #cbd5e1',
                fontSize: '0.84rem',
              }}
            >
              <option value="ALL">ทุกประเภท ({availableDrafts.length})</option>
              {typeOptions.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          <div className="cf-clone-list" role="listbox" aria-label="รายการเอกสารเก่า">
            {filtered.length === 0 ? (
              <div style={{padding: 20, textAlign: 'center', color: '#64748b', fontSize: '0.84rem'}}>
                ไม่พบเอกสารที่ตรงกับคำค้นหา
              </div>
            ) : (
              filtered.map(doc => {
                const isSelected = doc.id === selectedId;
                return (
                  <button
                    key={doc.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`cf-clone-item ${isSelected ? 'is-selected' : ''}`}
                    onClick={() => handleSelect(doc)}
                  >
                    <div className="cf-clone-item-top">
                      <span className="cf-pill cf-pill-slate">
                        <FileText size={11} style={{marginRight: 3}} />
                        {doc.typeName}
                      </span>
                      {doc.folderName && (
                        <span className="cf-clone-folder-tag">
                          <FolderOpen size={11} />
                          {doc.folderName}
                        </span>
                      )}
                    </div>
                    <div className="cf-clone-item-title">{doc.subject}</div>
                    <div className="cf-clone-item-meta">
                      <span>เลขที่: {doc.number || 'ยังไม่ระบุ'}</span>
                      <span>· วันที่: {doc.date || 'ยังไม่ระบุ'}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {selectedDoc && (
            <div className="cf-clone-config">
              <div className="cf-field">
                <label htmlFor="cf-clone-subject">ชื่อเรื่องสำเนาใหม่ (แก้ให้ตรงงานใหม่ได้เลย)</label>
                <input
                  id="cf-clone-subject"
                  maxLength={300}
                  value={subject}
                  onChange={e => setSubject(e.target.value)}
                />
              </div>
              <div style={{display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center'}}>
                <div className="cf-field" style={{flex: '1 1 200px'}}>
                  <label htmlFor="cf-clone-stage">เพิ่มลงในรอบเสนอเซ็น</label>
                  <select
                    id="cf-clone-stage"
                    value={stageId}
                    onChange={e => setStageId(e.target.value)}
                  >
                    {stages.map(s => (
                      <option key={s.id} value={s.id}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                </div>
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: '0.82rem',
                    marginTop: 14,
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={clearRegistration}
                    onChange={e => setClearRegistration(e.target.checked)}
                  />
                  ล้างเลขที่หนังสือและตั้งวันที่เป็นวันนี้
                </label>
              </div>
            </div>
          )}
        </div>

        <div className="cf-modal-footer">
          <button type="button" className="cf-btn" onClick={onClose} disabled={busy}>
            ยกเลิก
          </button>
          <button
            type="button"
            className="cf-btn"
            disabled={busy || !selectedDoc}
            onClick={() => void submit(false)}
          >
            <CopyPlus size={14} />
            คัดลอกเข้าแฟ้มนี้
          </button>
          <button
            type="button"
            className="cf-btn cf-btn-primary"
            disabled={busy || !selectedDoc}
            onClick={() => void submit(true)}
          >
            <FileEdit size={14} />
            คัดลอกและเปิดแก้ไขทันที
          </button>
        </div>
      </div>
    </div>
  );
}
