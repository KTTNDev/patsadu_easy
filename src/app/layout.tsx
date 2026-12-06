import type { Metadata } from "next";
import "./globals.css";
import "./system-theme.css";
import "./workspace-tokens.css";
import "./workspace-polish.css";
import "./notion-workspace.css";
import "./workspace-comfort.css";
import "./workspace-appearance.css";
import "./minutes-workspace.css";
import "./workspace-calm.css";
import "./workdesk.css";
import "./workspace-illustrations.css";
import "./project-dossier.css";
import "./workspace-craft.css";
import "./body-typography.css";
import "./home-layout.css";
import "./task-tracking.css";
import "./header-appearance.css";
import "./workspace-navigation-controls.css";
import "./workspace-control-deck.css";
import "./home-canvas.css";
import "./task-alerts.css";
import "./settings-sections.css";
import "./phase21-workspace.css";
import { AppDialogProvider } from "@/components/ui/AppDialogProvider";
export const metadata: Metadata = {
  title: 'ทำงาน ทำงาน ทำงาน — ระบบงานสารบรรณและคลังพัสดุ',
  description: 'จัดทำ ตรวจทาน จัดเก็บเอกสารราชการ และบริหารคลังพัสดุ',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      {url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png'},
      {url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png'},
    ],
    apple: [{url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png'}],
  },
  appleWebApp: {
    capable: true,
    title: 'ทำงาน ทำงาน ทำงาน',
    statusBarStyle: 'black-translucent',
  },
};
export default function Layout({children}:{children:React.ReactNode}) {return <html lang="th"><body>{children}<AppDialogProvider /></body></html>;}
