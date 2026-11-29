import type {MetadataRoute} from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/m/inventory',
    name: 'ทำงาน ทำงาน ทำงาน พัสดุ',
    short_name: 'ทำงาน พัสดุ',
    description: 'ระบบเบิก-จ่าย รับพัสดุเข้าคลัง และรายงานวัสดุคงเหลือบนมือถือ',
    start_url: '/m/inventory',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#0D1014',
    theme_color: '#0D1014',
    lang: 'th',
    icons: [
      {
        src: '/icons/work-inventory-logo.jpg',
        sizes: '512x512',
        type: 'image/jpeg',
        purpose: 'any',
      },
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}
