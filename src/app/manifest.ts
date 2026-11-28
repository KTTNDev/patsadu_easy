import type {MetadataRoute} from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'พัสดุกองสวัสดิการฯ — Sarabun Mobile Inventory',
    short_name: 'พัสดุกองสวัสดิการฯ',
    description: 'ระบบเบิก-จ่าย รับพัสดุเข้าคลัง และยืมครุภัณฑ์แบบพกพาบนมือถือ',
    start_url: '/m/inventory',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#f8fafc',
    theme_color: '#1d4ed8',
    lang: 'th',
    icons: [
      {
        src: '/favicon.ico',
        sizes: 'any',
        type: 'image/x-icon',
      },
    ],
  };
}
