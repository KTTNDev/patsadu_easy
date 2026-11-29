import type {Metadata, Viewport} from 'next';
import {redirect} from 'next/navigation';
import {authenticated} from '@/lib/auth';
import {MobileInventoryShell} from '@/components/inventory/mobile/MobileInventoryShell';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'คลังพัสดุกองสวัสดิการฯ (มือถือ)',
  description: 'ระบบเบิก-จ่าย รับพัสดุเข้าคลัง และยืมครุภัณฑ์แบบพกพา',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  viewportFit: 'cover',
  themeColor: '#047857',
};

export default async function MobileInventoryPage() {
  if (!(await authenticated())) {
    redirect('/login');
  }
  return <MobileInventoryShell />;
}
