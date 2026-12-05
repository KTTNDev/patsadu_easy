'use client';
import {useEffect, useMemo, useState} from 'react';
import {CheckCircle2, Clock, PlusCircle, Trash2, X} from 'lucide-react';
import {previewFifoAllocation} from '@/lib/inventory/fifo-engine';
import type {MobileMaterialSummary} from '@/lib/inventory/mobile-service';
import type {Requisition, StaffMember, StockLot} from '@/lib/inventory/types';
import {ItemPhotoThumb} from '../components/ItemPhotoThumb';
import {StaffQuickPicker} from '../components/StaffQuickPicker';

interface Props {
  mode: 'create' | 'edit';
  initialCart?: Record<string, number>;
  editingRequisition?: Requisition | null;
  materials: MobileMaterialSummary[];
  activeLots: StockLot[];
  staffDirectory: StaffMember[];
  defaultIssuerName?: string;
  defaultIssuerPosition?: string;
  busy: boolean;
  onCreateStaff: (input: {
    fullName: string;
    nickname: string;
    position: string;
    subUnit: string;
  }) => Promise<StaffMember | undefined>;
  onOpenStaffDirectory: () => void;
  onSubmitCreate?: (input: {
    requesterName: string;
    requesterPosition: string;
    requesterId?: string;
    receiverName?: string;
    receiverPosition?: string;
    receiverId?: string;
    issuerName?: string;
    issuerPosition?: string;
    purpose: string;
    mode: 'RESERVE' | 'COMMIT_NOW';
    lines: Array<{materialId: string; requestedQty: number}>;
  }) => Promise<void>;
  onSubmitEdit?: (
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
  ) => Promise<void>;
  onDeleteRequisition?: (reqId: string) => Promise<void>;
  onClose: () => void;
}

export function RequisitionFormSheet({
  mode,
  initialCart = {},
  editingRequisition,
  materials,
  activeLots,
  staffDirectory,
  defaultIssuerName = 'นางสาววีนัส ลิมปนะวิทย์',
  defaultIssuerPosition = 'ผู้ช่วยเจ้าพนักงานธุรการ',
  busy,
  onCreateStaff,
  onOpenStaffDirectory,
  onSubmitCreate,
  onSubmitEdit,
  onDeleteRequisition,
  onClose,
}: Props) {
  const defaultStaff = staffDirectory[0];
  const [requesterName, setRequesterName] = useState(
    editingRequisition?.requesterName ?? defaultStaff?.fullName ?? '',
  );
  const [requesterPosition, setRequesterPosition] = useState(
    editingRequisition?.requesterPosition ??
      defaultStaff?.position ??
      'เจ้าหน้าที่กองสวัสดิการสังคม',
  );
  const [requesterId, setRequesterId] = useState<string | undefined>(
    editingRequisition?.requesterId ?? defaultStaff?.id,
  );
  const [sameReceiver, setSameReceiver] = useState(
    !editingRequisition?.receiverName ||
      editingRequisition.receiverName === editingRequisition.requesterName,
  );
  const [receiverName, setReceiverName] = useState(editingRequisition?.receiverName ?? '');
  const [receiverPosition, setReceiverPosition] = useState(
    editingRequisition?.receiverPosition ?? '',
  );
  const [receiverId, setReceiverId] = useState<string | undefined>(editingRequisition?.receiverId);
  const [issuerName, setIssuerName] = useState(
    editingRequisition?.issuerName ?? defaultIssuerName,
  );
  const [issuerPosition, setIssuerPosition] = useState(
    editingRequisition?.issuerPosition ?? defaultIssuerPosition,
  );
  const [showIssuerPicker, setShowIssuerPicker] = useState(false);
  const [purpose, setPurpose] = useState(
    editingRequisition?.purpose ?? 'เพื่อใช้ในการปฏิบัติราชการ กองสวัสดิการสังคม',
  );

  const [lines, setLines] = useState<Array<{materialId: string; requestedQty: number}>>(() => {
    if (mode === 'edit' && editingRequisition) {
      return editingRequisition.lines.map(l => ({
        materialId: l.materialId,
        requestedQty: l.requestedQty,
      }));
    }
    return Object.entries(initialCart)
      .filter(([, qty]) => qty > 0)
      .map(([materialId, requestedQty]) => ({materialId, requestedQty}));
  });

  const [addingItem, setAddingItem] = useState(false);
  const [addItemSearch, setAddItemSearch] = useState('');
  const [error, setError] = useState('');

  // Keep selected requester/receiver synchronized with live StaffDirectory (DB) updates
  useEffect(() => {
    if (mode !== 'create') return;
    if (requesterId) {
      const matched = staffDirectory.find(s => s.id === requesterId);
      if (matched) {
        setRequesterName(matched.fullName);
        setRequesterPosition(matched.position);
      } else {
        const next = staffDirectory[0];
        setRequesterId(next?.id);
        setRequesterName(next?.fullName ?? '');
        setRequesterPosition(next?.position ?? 'เจ้าหน้าที่กองสวัสดิการสังคม');
      }
    } else if (!requesterName.trim() && staffDirectory.length > 0) {
      const next = staffDirectory[0]!;
      setRequesterId(next.id);
      setRequesterName(next.fullName);
      setRequesterPosition(next.position);
    }
  }, [staffDirectory, mode, requesterId, requesterName]);

  useEffect(() => {
    if (mode !== 'create' || sameReceiver || !receiverId) return;
    const matched = staffDirectory.find(s => s.id === receiverId);
    if (matched) {
      setReceiverName(matched.fullName);
      setReceiverPosition(matched.position);
    } else {
      setReceiverId(undefined);
      setReceiverName('');
      setReceiverPosition('');
    }
  }, [staffDirectory, mode, sameReceiver, receiverId]);

  const byId = useMemo(() => new Map(materials.map(m => [m.id, m])), [materials]);

  // In edit mode, virtually release this requisition's held reservedQty for live FIFO preview
  const previewLotPool = useMemo(() => {
    const cloned: StockLot[] = structuredClone(activeLots);
    if (mode === 'edit' && editingRequisition?.status === 'PENDING_SIGNATURE') {
      const map = new Map(cloned.map(l => [l.id, l]));
      for (const line of editingRequisition.lines) {
        for (const alloc of line.allocations) {
          const lot = map.get(alloc.lotId);
          if (lot) {
            lot.reservedQty = Math.max(0, lot.reservedQty - alloc.allocatedQty);
          }
        }
      }
    }
    return cloned;
  }, [activeLots, mode, editingRequisition]);

  const previewLines = useMemo(() => {
    return lines.map(line => {
      const mat = byId.get(line.materialId);
      let fifoError = '';
      let splits: Array<{ref: string; unitPrice: number; allocatedQty: number; lineAmount: number}> =
        [];
      let totalAmount = 0;
      let maxAllowed = mat?.availableQty ?? 0;
      if (mode === 'edit' && editingRequisition?.status === 'PENDING_SIGNATURE') {
        const prevLine = editingRequisition.lines.find(l => l.materialId === line.materialId);
        if (prevLine) maxAllowed += prevLine.requestedQty;
      }
      try {
        const preview = previewFifoAllocation(previewLotPool, line.materialId, line.requestedQty);
        splits = preview.allocations.map(a => ({
          ref: a.referenceDocNo || 'ยกมา',
          unitPrice: a.unitPrice,
          allocatedQty: a.allocatedQty,
          lineAmount: a.lineAmount,
        }));
        totalAmount = preview.totalAmount;
      } catch (e) {
        fifoError = e instanceof Error ? e.message : 'สต๊อกไม่เพียงพอ';
      }
      return {...line, mat, splits, totalAmount, fifoError, maxAllowed};
    });
  }, [lines, byId, previewLotPool, mode, editingRequisition]);

  const grandTotal = previewLines.reduce((sum, l) => sum + l.totalAmount, 0);
  const hasError = lines.length === 0 || previewLines.some(l => Boolean(l.fifoError));

  const addableMaterials = useMemo(() => {
    const chosen = new Set(lines.map(l => l.materialId));
    const q = addItemSearch.trim().toLowerCase();
    return materials.filter(m => {
      if (m.isArchived || chosen.has(m.id) || m.availableQty <= 0) return false;
      if (!q) return true;
      return `${m.name} ${m.specification}`.toLowerCase().includes(q);
    });
  }, [materials, lines, addItemSearch]);

  function updateQty(materialId: string, nextQty: number) {
    if (nextQty <= 0) {
      setLines(prev => prev.filter(l => l.materialId !== materialId));
      return;
    }
    setLines(prev =>
      prev.map(l => (l.materialId === materialId ? {...l, requestedQty: nextQty} : l)),
    );
  }

  async function handleCreate(submitMode: 'RESERVE' | 'COMMIT_NOW') {
    setError('');
    if (!requesterName.trim()) {
      setError('กรุณาระบุชื่อผู้เบิกวัสดุ');
      return;
    }
    if (hasError || !onSubmitCreate) {
      setError('กรุณาตรวจสอบรายการและจำนวนเบิกให้ถูกต้อง');
      return;
    }
    try {
      await onSubmitCreate({
        requesterName: requesterName.trim(),
        requesterPosition: requesterPosition.trim() || 'เจ้าหน้าที่กองสวัสดิการสังคม',
        requesterId,
        receiverName: sameReceiver ? undefined : receiverName.trim() || undefined,
        receiverPosition: sameReceiver ? undefined : receiverPosition.trim() || undefined,
        receiverId: sameReceiver ? undefined : receiverId,
        issuerName: issuerName.trim() || undefined,
        issuerPosition: issuerPosition.trim() || undefined,
        purpose: purpose.trim(),
        mode: submitMode,
        lines,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'บันทึกใบเบิกไม่สำเร็จ');
    }
  }

  async function handleSaveEdit() {
    setError('');
    if (!editingRequisition || !onSubmitEdit) return;
    if (!requesterName.trim()) {
      setError('กรุณาระบุชื่อผู้เบิกวัสดุ');
      return;
    }
    if (hasError) {
      setError('กรุณาตรวจสอบรายการและจำนวนเบิกให้ถูกต้อง');
      return;
    }
    try {
      await onSubmitEdit(editingRequisition.id, {
        requesterName: requesterName.trim(),
        requesterPosition: requesterPosition.trim() || 'เจ้าหน้าที่กองสวัสดิการสังคม',
        requesterId,
        receiverName: sameReceiver ? '' : receiverName.trim(),
        receiverPosition: sameReceiver ? '' : receiverPosition.trim(),
        receiverId: sameReceiver ? undefined : receiverId,
        purpose: purpose.trim(),
        lines,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'แก้ไขใบเบิกไม่สำเร็จ');
    }
  }

  return (
    <div
      className="mi-sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'edit' ? 'แก้ไขใบเบิกพัสดุ' : 'ยืนยันการเบิกพัสดุ'}
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="mi-sheet" style={{maxHeight: '92dvh'}}>
        <div className="mi-sheet-handle" aria-hidden="true" />
        <div className="mi-sheet-head">
          <h2>
            {mode === 'edit' && editingRequisition
              ? `แก้ไขใบเบิก เลขที่ ${(editingRequisition.requisitionRunningNo)}/${(String(editingRequisition.fiscalYearBE))}`
              : `สร้างใบเบิกวัสดุใหม่ (${lines.length} รายการ)`}
          </h2>
          <button type="button" className="mi-icon-btn" onClick={onClose} aria-label="ปิด">
            <X size={18} />
          </button>
        </div>

        <div className="mi-sheet-body">
          {error && <div className="mi-toast mi-toast-err">{error}</div>}

          <StaffQuickPicker
            label="ชื่อผู้เบิก *"
            inputId="mi-req-name"
            staffDirectory={staffDirectory}
            selectedName={requesterName}
            selectedId={requesterId}
            onSelect={st => {
              setRequesterName(st.fullName);
              setRequesterPosition(st.position);
              setRequesterId(st.id);
            }}
            onCreateStaff={onCreateStaff}
            onOpenDirectory={onOpenStaffDirectory}
            busy={busy}
          />

          <label style={{display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.82rem', fontWeight: 600, color: '#334155'}}>
            <input
              type="checkbox"
              checked={sameReceiver}
              onChange={e => setSameReceiver(e.target.checked)}
            />
            ผู้เบิกรับเอง
          </label>

          {!sameReceiver && (
            <>
              <StaffQuickPicker
                label="ชื่อผู้รับของแทน"
                inputId="mi-req-receiver"
                staffDirectory={staffDirectory}
                selectedName={receiverName}
                selectedId={receiverId}
                onSelect={st => {
                  setReceiverName(st.fullName);
                  setReceiverPosition(st.position);
                  setReceiverId(st.id);
                }}
                onCreateStaff={onCreateStaff}
                busy={busy}
              />
              <div className="mi-field">
                <label htmlFor="mi-req-receiver-pos">ตำแหน่งผู้รับของแทน</label>
                <input
                  id="mi-req-receiver-pos"
                  value={receiverPosition}
                  onChange={e => setReceiverPosition(e.target.value)}
                  placeholder="ระบุตำแหน่งผู้รับของ"
                />
              </div>
            </>
          )}

          <div className="mi-field">
            <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8}}>
              <label style={{margin: 0}}>ผู้จ่ายวัสดุ: <strong style={{color: '#0f172a'}}>{issuerName || 'นางสาววีนัส ลิมปนะวิทย์'}</strong></label>
              <button
                type="button"
                className="mi-btn mi-btn-ghost"
                style={{padding: '2px 8px', minHeight: 26, fontSize: '0.75rem'}}
                onClick={() => setShowIssuerPicker(v => !v)}
              >
                {showIssuerPicker ? 'ซ่อน' : 'เปลี่ยนผู้จ่าย'}
              </button>
            </div>
            {showIssuerPicker && (
              <div style={{marginTop: 6, display: 'grid', gap: 6}}>
                <StaffQuickPicker
                  label="เลือกผู้จ่ายวัสดุ"
                  inputId="mi-req-issuer"
                  staffDirectory={staffDirectory}
                  selectedName={issuerName}
                  onSelect={st => {
                    setIssuerName(st.fullName);
                    setIssuerPosition(st.position);
                  }}
                  onCreateStaff={onCreateStaff}
                  busy={busy}
                />
              </div>
            )}
          </div>

          <div className="mi-field">
            <label htmlFor="mi-req-purpose">วัตถุประสงค์</label>
            <input
              id="mi-req-purpose"
              value={purpose}
              onChange={e => setPurpose(e.target.value)}
            />
          </div>

          <div style={{display: 'flex', flexDirection: 'column', gap: 8}}>
            <div style={{fontSize: '0.82rem', fontWeight: 700, color: '#334155'}}>
              รายการพัสดุในฟอร์ม ({lines.length} รายการ · รวม{' '}
              {grandTotal.toLocaleString('th-TH', {minimumFractionDigits: 2})} บาท)
            </div>

            {previewLines.map(line => (
              <div
                key={line.materialId}
                data-form-line-id={line.materialId}
                style={{
                  border: '1px solid #e2e8f0',
                  borderRadius: 12,
                  padding: 10,
                  background: '#f8fafc',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{display: 'flex', alignItems: 'center', gap: 10}}>
                  <ItemPhotoThumb
                    src={line.mat?.photoUrl}
                    alt={line.mat?.name || line.materialId}
                    categoryCode={line.mat?.categoryCode}
                    size={48}
                    zoomable
                  />
                  <div style={{flex: 1, minWidth: 0}}>
                    <div style={{fontWeight: 800, fontSize: '0.88rem'}}>
                      {line.mat?.name || line.materialId}
                    </div>
                    <div style={{fontSize: '0.76rem', color: '#475569'}}>
                      พร้อมเบิก {(String(line.maxAllowed))} {line.mat?.unit || 'ชิ้น'}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="mi-icon-btn"
                    style={{borderColor: '#fca5a5', color: '#b91c1c'}}
                    aria-label={`ลบรายการ ${line.mat?.name || line.materialId}`}
                    onClick={() => updateQty(line.materialId, 0)}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>

                <div style={{display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8}}>
                  <div className="mi-stepper" style={{width: 136, minHeight: 38}}>
                    <button
                      type="button"
                      style={{minHeight: 36}}
                      aria-label={`ลดจำนวนในฟอร์ม ${line.mat?.name || ''}`}
                      onClick={() => updateQty(line.materialId, line.requestedQty - 1)}
                    >
                      −
                    </button>
                    <span>{line.requestedQty}</span>
                    <button
                      type="button"
                      style={{minHeight: 36}}
                      aria-label={`เพิ่มจำนวนในฟอร์ม ${line.mat?.name || ''}`}
                      disabled={line.requestedQty >= line.maxAllowed}
                      onClick={() => updateQty(line.materialId, line.requestedQty + 1)}
                    >
                      +
                    </button>
                  </div>
                  <span style={{fontSize: '0.82rem', fontWeight: 700, color: '#0f172a'}}>
                    {line.totalAmount.toLocaleString('th-TH', {minimumFractionDigits: 2})} บ.
                  </span>
                </div>

                {line.fifoError ? (
                  <div style={{fontSize: '0.78rem', color: '#b91c1c'}}>{line.fifoError}</div>
                ) : (
                  <div style={{fontSize: '0.75rem', color: '#475569'}}>
                    {line.splits.map((s, idx) => (
                      <div key={idx}>
                        Lot {s.ref}: {(String(s.allocatedQty))} {line.mat?.unit || ''} @{' '}
                        {s.unitPrice.toLocaleString('th-TH')} บ.
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}

            {!addingItem ? (
              <button
                type="button"
                className="mi-btn"
                style={{borderStyle: 'dashed', borderColor: '#05386B', color: '#05386B', minHeight: 38, fontSize: '0.8rem'}}
                onClick={() => setAddingItem(true)}
              >
                <PlusCircle size={15} />
                เพิ่มพัสดุ
              </button>
            ) : (
              <div
                style={{
                  border: '1px solid #93c5fd',
                  borderRadius: 12,
                  padding: 10,
                  background: '#fff',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{display: 'flex', gap: 6}}>
                  <input
                    placeholder="ค้นหาพัสดุที่จะเพิ่ม..."
                    value={addItemSearch}
                    onChange={e => setAddItemSearch(e.target.value)}
                    style={{flex: 1, minHeight: 38, padding: '6px 10px', borderRadius: 8, border: '1px solid #cbd5e1'}}
                  />
                  <button
                    type="button"
                    className="mi-icon-btn"
                    onClick={() => setAddingItem(false)}
                    aria-label="ปิดตัวเลือกเพิ่มพัสดุ"
                  >
                    <X size={16} />
                  </button>
                </div>
                {addableMaterials.length === 0 ? (
                  <div style={{fontSize: '0.8rem', color: '#64748b'}}>ไม่มีรายการอื่นที่พร้อมเบิก</div>
                ) : (
                  addableMaterials.slice(0, 8).map(m => (
                    <button
                      key={m.id}
                      type="button"
                      className="mi-btn"
                      style={{justifyContent: 'flex-start', textAlign: 'left', padding: 8}}
                      onClick={() => {
                        setLines(prev => [...prev, {materialId: m.id, requestedQty: 1}]);
                        setAddingItem(false);
                        setAddItemSearch('');
                      }}
                    >
                      <ItemPhotoThumb src={m.photoUrl} alt={m.name} size={36} />
                      <span style={{flex: 1}}>
                        {m.name} ({(String(m.availableQty))} {m.unit})
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        </div>

        <div className="mi-sheet-foot">
          {mode === 'create' ? (
            <button
              type="button"
              className="mi-btn mi-btn-primary"
              aria-label="จองยอดรอเซ็น"
              disabled={busy || hasError}
              onClick={() => void handleCreate('RESERVE')}
              style={{width: '100%', fontWeight: 700}}
            >
              <Clock size={16} />
              {busy ? 'กำลังบันทึก…' : 'สร้างใบเบิก'}
            </button>
          ) : (
            <div style={{display: 'grid', gridTemplateColumns: editingRequisition && onDeleteRequisition ? '1fr auto' : '1fr', gap: 8, width: '100%'}}>
              <button
                type="button"
                className="mi-btn mi-btn-primary"
                aria-label="บันทึกการแก้ไขใบเบิก"
                disabled={busy || hasError}
                onClick={() => void handleSaveEdit()}
              >
                <CheckCircle2 size={16} />
                {busy ? 'บันทึก…' : 'บันทึก'}
              </button>
              {editingRequisition && onDeleteRequisition && (
                <button
                  type="button"
                  className="mi-btn mi-btn-danger"
                  aria-label="ยกเลิกใบเบิกนี้ (คืนสต๊อก)"
                  style={{width: 'auto', padding: '0 14px'}}
                  disabled={busy}
                  onClick={() => void onDeleteRequisition(editingRequisition.id)}
                >
                  <Trash2 size={15} />
                  ยกเลิก
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
