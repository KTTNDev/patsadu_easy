'use client';
import {Package} from 'lucide-react';
import type {MobileMaterialSummary} from '@/lib/inventory/mobile-service';
import {VisualItemCard} from '../components/VisualItemCard';

interface Props {
  materials: MobileMaterialSummary[];
  cart: Record<string, number>;
  onSetCartQty: (materialId: string, nextQty: number) => void;
  onQuickEditPhoto?: (item: MobileMaterialSummary) => void;
}

export function QuickWithdrawView({materials, cart, onSetCartQty, onQuickEditPhoto}: Props) {
  const active = materials.filter(m => !m.isArchived);

  if (active.length === 0) {
    return (
      <div className="mi-empty">
        <Package size={32} style={{marginBottom: 8}} />
        <div style={{fontWeight: 700, marginBottom: 4}}>ไม่พบรายการวัสดุที่ตรงเงื่อนไข</div>
        <div style={{fontSize: '0.82rem'}}>
          ไปที่แท็บ &ldquo;นำเข้า / จัดการ&rdquo; เพื่อเพิ่มรายการวัสดุและรับสต๊อกเข้าคลัง
        </div>
      </div>
    );
  }

  return (
    <div className="mi-grid" aria-label="รายการพัสดุสำหรับเบิกด่วน">
      {active.map(item => (
        <VisualItemCard
          key={item.id}
          item={item}
          qtyInCart={cart[item.id] ?? 0}
          onSetCartQty={onSetCartQty}
          onQuickEditPhoto={onQuickEditPhoto}
        />
      ))}
    </div>
  );
}
