'use client';
import {useState} from 'react';
import {AlertTriangle, ShieldAlert, Trash2, X} from 'lucide-react';
import {toThaiDigits} from '@/lib/procurement/formatting';
import {
  DELETE_CONFIRM_KEYWORD,
  isValidDeleteConfirmation,
  type MaterialDeletionEvaluation,
} from '@/lib/inventory/delete-guard';
import {ItemPhotoThumb} from '../mobile/components/ItemPhotoThumb';

interface Props {
  evaluation: MaterialDeletionEvaluation;
  busy: boolean;
  onConfirm: (confirmationText: string, reason?: string) => Promise<void>;
  onClose: () => void;
}

export function DeleteMaterialConfirmModal({
  evaluation,
  busy,
  onConfirm,
  onClose,
}: Props) {
  const [confirmationText, setConfirmationText] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  const {material, mode, blockingRequisitions, remainingQty, reasonSummary} = evaluation;
  const isBlocked = mode === 'BLOCKED_BY_PENDING';
  const isValid = !isBlocked && isValidDeleteConfirmation(material.name, confirmationText);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isValid || busy) return;
    setError('');
    try {
      await onConfirm(confirmationText.trim(), reason.trim() || undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ดำเนินการไม่สำเร็จ');
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ยืนยันการลบรายการพัสดุ"
      data-testid="delete-material-confirm-modal"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1200,
        background: 'rgba(15, 23, 42, 0.58)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
      onClick={e => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        style={{
          width: 'min(480px, 100%)',
          maxHeight: '90vh',
          overflowY: 'auto',
          background: '#ffffff',
          borderRadius: 16,
          boxShadow: '0 24px 60px rgba(15, 23, 42, 0.28)',
          border: '1px solid #fecaca',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '14px 18px',
            borderBottom: '1px solid #fee2e2',
            background: '#fef2f2',
            borderRadius: '16px 16px 0 0',
          }}
        >
          <div style={{display: 'flex', alignItems: 'center', gap: 8, color: '#991b1b'}}>
            <ShieldAlert size={20} />
            <strong style={{fontSize: 15}}>ยืนยันการลบรายการพัสดุ (2 ขั้นตอน)</strong>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="ปิดหน้าต่างยืนยันการลบ"
            style={{
              border: 'none',
              background: 'transparent',
              color: '#991b1b',
              cursor: 'pointer',
              padding: 4,
              borderRadius: 6,
            }}
          >
            <X size={18} />
          </button>
        </div>

        <div style={{padding: 18, display: 'grid', gap: 14}}>
          {/* Material summary card */}
          <div
            style={{
              display: 'flex',
              gap: 12,
              alignItems: 'center',
              padding: 12,
              borderRadius: 12,
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
            }}
          >
            <ItemPhotoThumb
              src={material.photoUrl}
              alt={material.name}
              categoryCode={material.categoryCode}
              size={52}
            />
            <div style={{flex: 1, minWidth: 0}}>
              <div style={{fontWeight: 800, fontSize: 14.5, color: '#0f172a'}}>{material.name}</div>
              <div style={{fontSize: 12.5, color: '#475569', marginTop: 2}}>
                คงเหลือปัจจุบัน: <b>{toThaiDigits(String(remainingQty))} {material.unit}</b>
              </div>
              <div style={{marginTop: 6}}>
                {mode === 'BLOCKED_BY_PENDING' ? (
                  <span
                    data-testid="delete-mode-badge"
                    style={{
                      display: 'inline-block',
                      padding: '2px 8px',
                      borderRadius: 999,
                      fontSize: 11.5,
                      fontWeight: 700,
                      background: '#fee2e2',
                      color: '#991b1b',
                    }}
                  >
                    ถูกระงับการลบ (มีใบเบิกค้าง)
                  </span>
                ) : mode === 'ARCHIVE_ONLY' ? (
                  <span
                    data-testid="delete-mode-badge"
                    style={{
                      display: 'inline-block',
                      padding: '2px 8px',
                      borderRadius: 999,
                      fontSize: 11.5,
                      fontWeight: 700,
                      background: '#fef3c7',
                      color: '#92400e',
                    }}
                  >
                    ปิดใช้งานถาวร
                  </span>
                ) : (
                  <span
                    data-testid="delete-mode-badge"
                    style={{
                      display: 'inline-block',
                      padding: '2px 8px',
                      borderRadius: 999,
                      fontSize: 11.5,
                      fontWeight: 700,
                      background: '#fee2e2',
                      color: '#b91c1c',
                    }}
                  >
                    ลบถาวร
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Rule explanation */}
          <div
            style={{
              padding: '10px 12px',
              borderRadius: 10,
              fontSize: 12.5,
              lineHeight: 1.55,
              background: isBlocked ? '#fef2f2' : mode === 'ARCHIVE_ONLY' ? '#fffbeb' : '#fef2f2',
              border: `1px solid ${isBlocked ? '#fca5a5' : mode === 'ARCHIVE_ONLY' ? '#fcd34d' : '#fecaca'}`,
              color: isBlocked ? '#991b1b' : mode === 'ARCHIVE_ONLY' ? '#78350f' : '#991b1b',
            }}
          >
            <div style={{display: 'flex', gap: 8, alignItems: 'flex-start'}}>
              <AlertTriangle size={16} style={{flexShrink: 0, marginTop: 2}} />
              <div>
                <div>{reasonSummary}</div>
                {blockingRequisitions.length > 0 && (
                  <ul style={{margin: '6px 0 0', paddingLeft: 18}}>
                    {blockingRequisitions.map(req => (
                      <li key={req.id}>
                        <b>{req.label}</b> ({req.status === 'PENDING_SIGNATURE' ? 'รอเซ็นรับ' : 'ร่าง'})
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              style={{
                padding: '8px 12px',
                borderRadius: 8,
                background: '#fee2e2',
                color: '#991b1b',
                fontSize: 12.5,
                fontWeight: 600,
              }}
            >
              {error}
            </div>
          )}

          {!isBlocked && (
            <>
              <div style={{display: 'grid', gap: 4}}>
                <label htmlFor="del-mat-reason" style={{fontSize: 12.5, fontWeight: 700, color: '#334155'}}>
                  เหตุผลในการลบ / ปิดใช้งาน (ไม่บังคับ)
                </label>
                <input
                  id="del-mat-reason"
                  type="text"
                  value={reason}
                  onChange={e => setReason(e.target.value)}
                  placeholder="เช่น เพิ่มรายการซ้ำ, เลิกใช้งานวัสดุรุ่นนี้"
                  disabled={busy}
                  style={{
                    border: '1px solid #cbd5e1',
                    borderRadius: 8,
                    padding: '9px 11px',
                    fontSize: 13.5,
                  }}
                />
              </div>

              <div style={{display: 'grid', gap: 6}}>
                <label htmlFor="del-mat-confirm" style={{fontSize: 12.5, fontWeight: 700, color: '#991b1b'}}>
                  พิมพ์คำว่า &ldquo;{DELETE_CONFIRM_KEYWORD}&rdquo; หรือชื่อวัสดุ &ldquo;{material.name}&rdquo; เพื่อยืนยัน *
                </label>
                <input
                  id="del-mat-confirm"
                  data-testid="delete-confirm-input"
                  type="text"
                  autoComplete="off"
                  value={confirmationText}
                  onChange={e => setConfirmationText(e.target.value)}
                  placeholder={DELETE_CONFIRM_KEYWORD}
                  disabled={busy}
                  style={{
                    border: `1.5px solid ${isValid ? '#16a34a' : '#fca5a5'}`,
                    borderRadius: 8,
                    padding: '10px 12px',
                    fontSize: 14,
                    fontWeight: 600,
                  }}
                />
              </div>
            </>
          )}

          <div style={{display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4}}>
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              style={{
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                color: '#334155',
                borderRadius: 8,
                padding: '9px 14px',
                fontSize: 13,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              ยกเลิก
            </button>
            {!isBlocked && (
              <button
                type="submit"
                data-testid="delete-confirm-submit"
                disabled={!isValid || busy}
                style={{
                  border: 'none',
                  background: isValid && !busy ? '#dc2626' : '#fca5a5',
                  color: '#ffffff',
                  borderRadius: 8,
                  padding: '9px 16px',
                  fontSize: 13,
                  fontWeight: 800,
                  cursor: isValid && !busy ? 'pointer' : 'not-allowed',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Trash2 size={15} />
                {busy
                  ? 'กำลังดำเนินการ…'
                  : mode === 'ARCHIVE_ONLY'
                    ? 'ยืนยันปิดใช้งานถาวร'
                    : 'ยืนยันลบรายการถาวร'}
              </button>
            )}
          </div>
        </div>
      </form>
    </div>
  );
}
