import {Suspense} from 'react';
import {LiffSessionProvider} from '@/components/inventory/mobile/LiffSessionProvider';

export const dynamic = 'force-dynamic';

export default function MobileInventoryLiffPage() {
  return (
    <Suspense fallback={<div style={{padding: 24, textAlign: 'center'}}>กำลังเปิดระบบ LINE LIFF…</div>}>
      <LiffSessionProvider />
    </Suspense>
  );
}
