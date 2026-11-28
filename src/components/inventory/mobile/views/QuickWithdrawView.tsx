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
        <Package size={24} strokeWidth={1.75} />
        <div>ไม่พบรายการวัสดุ</div>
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
