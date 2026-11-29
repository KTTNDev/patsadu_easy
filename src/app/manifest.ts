import type {MetadataRoute} from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/m/inventory',
    name: 'พัสดุกองสวัสดิการฯ — เทศบาลตำบลฉลอง',
    short_name: 'พัสดุกองสวัสดิการฯ',
    description: 'ระบบเบิก-จ่าย รับพัสดุเข้าคลัง และรายงานวัสดุคงเหลือบนมือถือ',
    start_url: '/m/inventory',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#fafafa',
    theme_color: '#047857',
    lang: 'th',
    icons: [
      {
        src: '/icons/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/icon-512.png',
        sizes: '512x512',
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
