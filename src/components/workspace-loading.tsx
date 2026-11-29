'use client';
import {ChalongLoadingOverlay} from './inventory/ChalongLoadingOverlay';

export function WorkspaceLoading({label = 'กำลังเปิดระบบ…'}: {label?: string}) {
  return (
    <main
      className="page-main"
      style={{position: 'relative', minHeight: 'calc(100vh - 60px)'}}
      aria-label={label}
    >
      <ChalongLoadingOverlay visible inline label={label} />
    </main>
  );
}
