'use client';

export async function openFolderInExplorer(folder: string): Promise<{ok: boolean; error?: string}> {
  const trimmed = folder.trim();
  if (!trimmed) return {ok: false, error: 'ยังไม่ได้ระบุพาธโฟลเดอร์'};

  const desktopApp = (
    window as unknown as {
      desktopApp?: {openFolder?: (dir: string) => Promise<{ok: boolean; error?: string}>};
    }
  ).desktopApp;

  if (desktopApp?.openFolder) {
    return desktopApp.openFolder(trimmed);
  }

  try {
    const res = await fetch('/api/desktop/open-folder', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({folder: trimmed}),
    });
    const json = (await res.json()) as {ok?: boolean; error?: string};
    if (!res.ok) return {ok: false, error: json.error || 'เปิดโฟลเดอร์ไม่สำเร็จ'};
    return {ok: true};
  } catch (e) {
    return {ok: false, error: e instanceof Error ? e.message : 'เปิดโฟลเดอร์ไม่สำเร็จ'};
  }
}
