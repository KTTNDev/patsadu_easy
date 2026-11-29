'use client';
import {useState} from 'react';
import {PackagePlus, X} from 'lucide-react';
import type {MobileMaterialSummary} from '@/lib/inventory/mobile-service';
import type {StockLotSourceType} from '@/lib/inventory/types';

interface Props {
  materials: MobileMaterialSummary[];
  initialMaterialId?: string;
  busy: boolean;
  onSubmit: (input: {
    materialId: string;
    fiscalYearBE?: number;
    receivedDate?: string;
    initialQty: number;
    unitPrice: number;
    sourceType: StockLotSourceType;
    vendorName?: string;
    referenceDocNo: string;
  }) => Promise<void>;
  onClose: () => void;
}

function todayIsoBangkok(): string {
  return new Date().toLocaleDateString('en-CA', {timeZone: 'Asia/Bangkok'});
}

function currentFyBE(): number {
  const now = new Date();
  return now.getFullYear() + 543 + (now.getMonth() >= 9 ? 1 : 0);
}

export function QuickIntakeSheet({
  materials,
  initialMaterialId,
  busy,
  onSubmit,
  onClose,
}: Props) {
  const activeMaterials = materials.filter(m => !m.isArchived);
  const [materialId, setMaterialId] = useState(
    initialMaterialId || activeMaterials[0]?.id || '',
  );
  const [fiscalYearBE, setFiscalYearBE] = useState<number>(currentFyBE());
  const [receivedDate, setReceivedDate] = useState<string>(todayIsoBangkok());
  const [qty, setQty] = useState('10');
  const [unitPrice, setUnitPrice] = useState('100');
  const [sourceType, setSourceType] = useState<StockLotSourceType>('PURCHASE');
  const [vendorName, setVendorName] = useState('');
  const [referenceDocNo, setReferenceDocNo] = useState('');
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    const parsedQty = Number(qty);
    const parsedPrice = Number(unitPrice);
    if (!materialId) {
      setError('กรุณาเลือกรายการวัสดุ');
      return;
    }
    if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
      setError('กรุณาระบุจำนวนรับเข้าที่มากกว่า 0');
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setError('กรุณาระบุราคาต่อหน่วยให้ถูกต้อง');
      return;
    }
    try {
      await onSubmit({
        materialId,
        fiscalYearBE,
        receivedDate: receivedDate || undefined,
        initialQty: parsedQty,
        unitPrice: parsedPrice,
        sourceType,
        vendorName: sourceType === 'OPENING_BALANCE' ? undefined : vendorName.trim() || undefined,
        referenceDocNo: referenceDocNo.trim(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'รับพัสดุเข้าคลังไม่สำเร็จ');
    }
  }

  return (
    <div
      className="mi-sheet-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="รับพัสดุเข้าคลัง"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form className="mi-sheet" onSubmit={handleSubmit}>
        <div className="mi-sheet-handle" aria-hidden="true" />
        <div className="mi-sheet-head">
          <h2>รับพัสดุเข้าคลัง (สร้างล็อต FIFO)</h2>
          <button type="button" className="mi-icon-btn" onClick={onClose} aria-label="ปิด">
            <X size={18} />
          </button>
        </div>

        <div className="mi-sheet-body">
          {error && <div className="mi-toast mi-toast-err">{error}</div>}

          <div className="mi-field">
            <label htmlFor="mi-in-mat">เลือกรายการวัสดุ *</label>
            <select
              id="mi-in-mat"
              value={materialId}
              onChange={e => setMaterialId(e.target.value)}
            >
              {activeMaterials.map(m => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.unit}) — คงเหลือ {m.availableQty}
                </option>
              ))}
            </select>
          </div>

          <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10}}>
            <div className="mi-field">
              <label htmlFor="mi-in-qty">จำนวนรับเข้า *</label>
              <input
                id="mi-in-qty"
                type="number"
                inputMode="decimal"
                min={0.01}
                step="any"
                required
                value={qty}
                onChange={e => setQty(e.target.value)}
              />
            </div>
            <div className="mi-field">
              <label htmlFor="mi-in-price">ราคาต่อหน่วย (บาท) *</label>
              <input
                id="mi-in-price"
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                required
                value={unitPrice}
                onChange={e => setUnitPrice(e.target.value)}
              />
            </div>
          </div>

          <div className="mi-field">
            <label htmlFor="mi-in-source">ประเภทการรับเข้า</label>
            <select
              id="mi-in-source"
              value={sourceType}
              onChange={e => {
                const next = e.target.value as StockLotSourceType;
                setSourceType(next);
                if (next === 'OPENING_BALANCE') {
                  setReceivedDate(`${fiscalYearBE - 544}-10-01`);
                  if (!referenceDocNo) setReferenceDocNo(`ปี ${fiscalYearBE - 1}`);
                }
              }}
            >
              <option value="PURCHASE">ซื้อ (รับพัสดุเข้าใหม่)</option>
              <option value="OPENING_BALANCE">ยอดยกมา (ต้นปีงบประมาณ 1 ต.ค.)</option>
              <option value="TRANSFER_IN">รับโอนจากหน่วยงานอื่น</option>
              <option value="DONATION_OR_OTHER">รับบริจาค / อื่นๆ</option>
            </select>
          </div>

          <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10}}>
            <div className="mi-field">
              <label htmlFor="mi-in-fy">ปีงบประมาณ พ.ศ.</label>
              <input
                id="mi-in-fy"
                type="number"
                inputMode="numeric"
                min={2560}
                max={2600}
                value={fiscalYearBE}
                onChange={e => {
                  const fy = Number(e.target.value) || currentFyBE();
                  setFiscalYearBE(fy);
                  if (sourceType === 'OPENING_BALANCE') {
                    setReceivedDate(`${fy - 544}-10-01`);
                  }
                }}
              />
            </div>
            <div className="mi-field">
              <label htmlFor="mi-in-date">
                {sourceType === 'OPENING_BALANCE' ? 'วันที่ยกมา' : 'วันที่รับเข้า'}
              </label>
              <input
                id="mi-in-date"
                type="date"
                value={receivedDate}
                onChange={e => setReceivedDate(e.target.value)}
              />
            </div>
          </div>

          {sourceType !== 'OPENING_BALANCE' && (
            <div className="mi-field">
              <label htmlFor="mi-in-vendor">ชื่อร้านค้า / ผู้ขาย (ไม่บังคับ)</label>
              <input
                id="mi-in-vendor"
                value={vendorName}
                onChange={e => setVendorName(e.target.value)}
                placeholder="เว้นว่างจะพิมพ์ &ldquo;ซื้อ&rdquo;"
              />
            </div>
          )}

          <div className="mi-field">
            <label htmlFor="mi-in-ref">
              {sourceType === 'OPENING_BALANCE'
                ? 'อ้างอิงยอดยกมา (เช่น ปี 2568)'
                : 'เลขที่ใบสั่งซื้อ / ใบเสร็จ (ถ้ามี)'}
            </label>
            <input
              id="mi-in-ref"
              value={referenceDocNo}
              onChange={e => setReferenceDocNo(e.target.value)}
              placeholder={sourceType === 'OPENING_BALANCE' ? `ปี ${fiscalYearBE - 1}` : 'เช่น สว 15/2569'}
            />
          </div>
        </div>

        <div className="mi-sheet-foot">
          <button
            type="submit"
            className="mi-btn mi-btn-primary"
            disabled={busy || activeMaterials.length === 0}
          >
            <PackagePlus size={17} />
            {busy ? 'กำลังบันทึก…' : 'ยืนยันรับเข้าคลัง'}
          </button>
        </div>
      </form>
    </div>
  );
}
