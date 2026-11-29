'use client';
import {useState} from 'react';
import {ArrowRight, MapPin, X} from 'lucide-react';
import {effectiveAssetLocation} from '@/lib/inventory/asset-service';
import type {AssetItem, StaffMember} from '@/lib/inventory/types';
import {StaffQuickPicker} from '../components/StaffQuickPicker';

interface Props {
  asset: AssetItem;
  savedLocations: string[];
  staffDirectory: StaffMember[];
  busy: boolean;
  onCreateStaff: (input: {
    fullName: string;
    nickname: string;
    position: string;
    subUnit: string;
  }) => Promise<StaffMember | undefined>;
  onConfirmMove: (input: {
    assetId: string;
    toLocation: string;
    movedBy: string;
    note: string;
  }) => Promise<void>;
  onClose: () => void;
}

export function AssetLocationMoveSheet({
  asset,
  savedLocations,
  staffDirectory,
  busy,
  onCreateStaff,
  onConfirmMove,
  onClose,
}: Props) {
  const currentLoc = effectiveAssetLocation(asset);
  const [toLocation, setToLocation] = useState('');
  const [movedBy, setMovedBy] = useState(asset.custodianName || '');
  const [movedById, setMovedById] = useState<string | undefined>(undefined);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!toLocation.trim()) {
      setError('กรุณาระบุที่เก็บปลายทาง');
      return;
    }
    try {
      await onConfirmMove({
        assetId: asset.id,
        toLocation: toLocation.trim(),
        movedBy: movedBy.trim() || asset.custodianName || 'เจ้าหน้าที่พัสดุ',
        note: note.trim(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ย้ายที่เก็บไม่สำเร็จ');
    }
  }

  return (
    <div
      className="mi-sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="ย้ายที่เก็บครุภัณฑ์"
      data-testid="asset-location-move-sheet"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form className="mi-sheet" onSubmit={handleSubmit}>
        <div className="mi-sheet-handle" aria-hidden="true" />
        <div className="mi-sheet-head">
          <h2>ย้ายที่เก็บ: {asset.name}</h2>
          <button type="button" className="mi-icon-btn" onClick={onClose} aria-label="ปิด">
            <X size={18} />
          </button>
        </div>

        <div className="mi-sheet-body">
          {error && <div className="mi-toast mi-toast-err">{error}</div>}

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '9px 12px',
              borderRadius: 10,
              background: '#fafafa',
              border: '1px solid rgba(228, 228, 231, 0.85)',
              fontSize: '0.82rem',
            }}
          >
            <MapPin size={15} color="#047857" />
            <span style={{color: '#71717a'}}>ปัจจุบัน:</span>
            <strong style={{color: '#18181b'}}>{currentLoc || 'ยังไม่ระบุ'}</strong>
          </div>

          <div className="mi-field">
            <label htmlFor="mi-move-to">ที่เก็บ / จุดติดตั้งใหม่ *</label>
            <input
              id="mi-move-to"
              required
              value={toLocation}
              onChange={e => setToLocation(e.target.value)}
              placeholder="เลือกด้านล่าง หรือพิมพ์จุดติดตั้งใหม่"
            />
            <div className="mi-chip-row" style={{marginTop: 6}}>
              {savedLocations
                .filter(loc => loc !== currentLoc)
                .slice(0, 8)
                .map(loc => (
                  <button
                    key={loc}
                    type="button"
                    className={`mi-chip ${toLocation === loc ? 'is-selected' : ''}`}
                    style={{minHeight: 32, fontSize: '0.75rem'}}
                    onClick={() => setToLocation(loc)}
                  >
                    <MapPin size={12} />
                    {loc}
                  </button>
                ))}
            </div>
          </div>

          <StaffQuickPicker
            label="ผู้ดำเนินการย้าย"
            inputId="mi-move-by"
            staffDirectory={staffDirectory}
            selectedName={movedBy}
            selectedId={movedById}
            onSelect={st => {
              setMovedBy(st.fullName);
              setMovedById(st.id);
            }}
            onCreateStaff={onCreateStaff}
            busy={busy}
          />

          <div className="mi-field">
            <label htmlFor="mi-move-note">หมายเหตุ (ถ้ามี)</label>
            <input
              id="mi-move-note"
              value={note}
              onChange={e => setNote(e.target.value)}
              placeholder="เช่น ย้ายไปใช้จัดประชุม"
            />
          </div>
        </div>

        <div className="mi-sheet-foot">
          <button type="submit" className="mi-btn mi-btn-primary" disabled={busy || !toLocation.trim()}>
            <ArrowRight size={16} />
            {busy ? 'กำลังบันทึก…' : 'ยืนยันย้ายที่เก็บ'}
          </button>
        </div>
      </form>
    </div>
  );
}
