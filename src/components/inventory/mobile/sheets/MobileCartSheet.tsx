'use client';
import {useMemo, useState} from 'react';
import {CheckCircle2, Clock, X} from 'lucide-react';
import {previewFifoAllocation} from '@/lib/inventory/fifo-engine';
import type {MobileMaterialSummary} from '@/lib/inventory/mobile-service';
import type {StockLot} from '@/lib/inventory/types';

interface Props {
  cart: Record<string, number>;
  materials: MobileMaterialSummary[];
  activeLots: StockLot[];
  frequentStaff: Array<{name: string; position: string}>;
  busy: boolean;
  onSubmit: (input: {
    requesterName: string;
    requesterPosition: string;
    receiverName?: string;
    purpose: string;
    mode: 'RESERVE' | 'COMMIT_NOW';
  }) => Promise<void>;
  onClose: () => void;
}

export function MobileCartSheet({
  cart,
  materials,
  activeLots,
  frequentStaff,
  busy,
  onSubmit,
  onClose,
}: Props) {
  const [requesterName, setRequesterName] = useState(frequentStaff[0]?.name ?? '');
  const [requesterPosition, setRequesterPosition] = useState(
    frequentStaff[0]?.position ?? 'เจ้าหน้าที่กองสวัสดิการสังคม',
  );
  const [receiverName, setReceiverName] = useState('');
  const [purpose, setPurpose] = useState('เพื่อใช้ในการปฏิบัติราชการ กองสวัสดิการสังคม');
  const [error, setError] = useState('');

  const byId = useMemo(() => new Map(materials.map(m => [m.id, m])), [materials]);

  const previewLines = useMemo(() => {
    return Object.entries(cart)
      .filter(([, qty]) => qty > 0)
      .map(([materialId, qty]) => {
        const mat = byId.get(materialId);
        let fifoError = '';
        let splits: Array<{unitPrice: number; allocatedQty: number; lineAmount: number}> = [];
        let totalAmount = 0;
        try {
          const preview = previewFifoAllocation(activeLots, materialId, qty);
          splits = preview.allocations.map(a => ({
            unitPrice: a.unitPrice,
            allocatedQty: a.allocatedQty,
            lineAmount: a.lineAmount,
          }));
          totalAmount = preview.totalAmount;
        } catch (e) {
          fifoError = e instanceof Error ? e.message : 'สต๊อกไม่เพียงพอ';
        }
        return {materialId, mat, qty, splits, totalAmount, fifoError};
      });
  }, [cart, byId, activeLots]);

  const grandTotal = previewLines.reduce((sum, l) => sum + l.totalAmount, 0);
  const hasFifoError = previewLines.some(l => Boolean(l.fifoError));

  async function handleAction(mode: 'RESERVE' | 'COMMIT_NOW') {
    setError('');
    if (!requesterName.trim()) {
      setError('กรุณาระบุชื่อผู้เบิกวัสดุ');
      return;
    }
    if (hasFifoError) {
      setError('มีรายการที่สต๊อกไม่เพียงพอ กรุณาปรับจำนวนก่อนยืนยัน');
      return;
    }
    try {
      await onSubmit({
        requesterName: requesterName.trim(),
        requesterPosition: requesterPosition.trim() || 'เจ้าหน้าที่กองสวัสดิการสังคม',
        receiverName: receiverName.trim() || undefined,
        purpose: purpose.trim(),
        mode,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'บันทึกรายการเบิกไม่สำเร็จ');
    }
  }

  return (
    <div className="mi-sheet-backdrop" role="dialog" aria-modal="true" aria-label="ยืนยันการเบิกพัสดุ">
      <div className="mi-sheet">
        <div className="mi-sheet-head">
          <h2>สรุปรายการเบิก ({previewLines.length} รายการ)</h2>
          <button type="button" className="mi-icon-btn" onClick={onClose} aria-label="ปิด">
            <X size={18} />
          </button>
        </div>

        <div className="mi-sheet-body">
          {error && <div className="mi-toast mi-toast-err">{error}</div>}

          {frequentStaff.length > 0 && (
            <div className="mi-field">
              <label>เลือกผู้เบิกด่วน</label>
              <div className="mi-chip-row">
                {frequentStaff.map(st => (
                  <button
                    key={st.name}
                    type="button"
                    className={`mi-chip ${requesterName === st.name ? 'is-selected' : ''}`}
                    onClick={() => {
                      setRequesterName(st.name);
                      setRequesterPosition(st.position);
                    }}
                  >
                    {st.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="mi-field">
            <label htmlFor="mi-req-name">ชื่อผู้เบิก *</label>
            <input
              id="mi-req-name"
              value={requesterName}
              onChange={e => setRequesterName(e.target.value)}
              placeholder="พิมพ์ชื่อ-นามสกุลผู้เบิก"
            />
          </div>

          <div className="mi-field">
            <label htmlFor="mi-req-receiver">ผู้รับของแทน (ถ้ามี)</label>
            <input
              id="mi-req-receiver"
              value={receiverName}
              onChange={e => setReceiverName(e.target.value)}
              placeholder="เว้นว่างหากผู้เบิกรับเอง"
            />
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
            <div style={{fontSize: '0.8rem', fontWeight: 700, color: '#334155'}}>
              ตัวอย่างการตัดยอดแบบ FIFO (รวม {grandTotal.toLocaleString('th-TH', {minimumFractionDigits: 2})} บาท)
            </div>
            {previewLines.map(line => (
              <div
                key={line.materialId}
                style={{
                  border: '1px solid #e2e8f0',
                  borderRadius: 10,
                  padding: '8px 10px',
                  background: '#f8fafc',
                  fontSize: '0.82rem',
                }}
              >
                <div style={{display: 'flex', justifyContent: 'space-between', fontWeight: 700}}>
                  <span>{line.mat?.name || line.materialId}</span>
                  <span>
                    {line.qty} {line.mat?.unit || 'ชิ้น'}
                  </span>
                </div>
                {line.fifoError ? (
                  <div style={{color: '#b91c1c', marginTop: 4}}>{line.fifoError}</div>
                ) : (
                  <div style={{color: '#475569', marginTop: 4}}>
                    {line.splits.map((s, idx) => (
                      <div key={idx}>
                        ล็อต {idx + 1}: {s.allocatedQty} × {s.unitPrice.toLocaleString('th-TH')} บ. ={' '}
                        {s.lineAmount.toLocaleString('th-TH', {minimumFractionDigits: 2})} บ.
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="mi-sheet-foot">
          <button
            type="button"
            className="mi-btn mi-btn-primary"
            disabled={busy || hasFifoError}
            onClick={() => void handleAction('RESERVE')}
          >
            <Clock size={17} />
            {busy ? 'กำลังบันทึก…' : 'จองยอด & รอกลับไปพิมพ์ใบเบิกที่ PC'}
          </button>
          <button
            type="button"
            className="mi-btn mi-btn-success"
            disabled={busy || hasFifoError}
            onClick={() => void handleAction('COMMIT_NOW')}
          >
            <CheckCircle2 size={17} />
            ยืนยันตัดสต๊อกทันที (เซ็นใบเบิกแล้ว)
          </button>
        </div>
      </div>
    </div>
  );
}
