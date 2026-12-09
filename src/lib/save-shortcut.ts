'use client';

import {useEffect, useRef} from 'react';
import {isBackgroundSyncRunning} from './sync-status-store';

type SaveHandler = () => void | Promise<void>;

interface HandlerEntry {
  id: number;
  handler: SaveHandler;
}

let nextId = 1;
const stack: HandlerEntry[] = [];

export function registerSaveShortcut(handler: SaveHandler): () => void {
  const id = nextId++;
  stack.push({id, handler});
  return () => {
    const idx = stack.findIndex(item => item.id === id);
    if (idx !== -1) stack.splice(idx, 1);
  };
}

/**
 * Registers a Ctrl+S / Cmd+S (and Thai keyboard Ctrl+ห) save handler for the current view or modal.
 * Most-recently-mounted active handler wins (LIFO), so open modals automatically override the page behind them.
 */
export function useSaveShortcut(handler: SaveHandler, enabled = true): void {
  const ref = useRef<SaveHandler>(handler);
  ref.current = handler;

  useEffect(() => {
    if (!enabled) return;
    return registerSaveShortcut(() => ref.current());
  }, [enabled]);
}

function isVisibleButton(btn: HTMLButtonElement): boolean {
  if (btn.disabled) return false;
  const rect = btn.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function findFallbackSaveButton(): HTMLButtonElement | null {
  // 1. Prefer an open modal/dialog first
  const dialogs = Array.from(
    document.querySelectorAll<HTMLElement>('dialog[open], [role="dialog"], [aria-modal="true"]'),
  ).filter(el => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && !el.closest('.no-print');
  });

  const containers: ParentNode[] = dialogs.length ? [dialogs[dialogs.length - 1]!] : [document];

  for (const root of containers) {
    // 1a. Active focused form's submit button
    const activeForm = (document.activeElement as HTMLElement | null)?.closest('form');
    if (activeForm && root.contains(activeForm)) {
      const formSubmit = activeForm.querySelector<HTMLButtonElement>('button[type="submit"], button:not([type])');
      if (formSubmit && isVisibleButton(formSubmit)) return formSubmit;
    }

    // 1b. Any visible button labeled "บันทึก..."
    const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>('button')).filter(isVisibleButton);
    const saveBtn = buttons.find(b => {
      const text = (b.textContent || '').trim();
      return /^(บันทึก|เซฟ)/.test(text) && !/PDF|Word|Drive/i.test(text);
    });
    if (saveBtn) return saveBtn;

    // 1c. Any primary submit button
    const submitBtn = buttons.find(b => b.type === 'submit');
    if (submitBtn) return submitBtn;
  }

  return null;
}

function showShortcutToast(message: string, isError = false): void {
  const existing = document.getElementById('sarabun-ctrl-s-toast');
  if (existing) existing.remove();

  const el = document.createElement('div');
  el.id = 'sarabun-ctrl-s-toast';
  el.setAttribute('role', 'status');
  el.textContent = message;
  Object.assign(el.style, {
    position: 'fixed',
    left: '50%',
    bottom: '24px',
    transform: 'translateX(-50%)',
    zIndex: '9999',
    padding: '8px 16px',
    borderRadius: '999px',
    fontSize: '13px',
    fontWeight: '600',
    color: '#FFFFFF',
    background: isError ? '#B91C1C' : '#05386B',
    boxShadow: '0 8px 24px rgba(15, 23, 42, 0.24)',
    pointerEvents: 'none',
    transition: 'opacity 180ms ease',
  });
  document.body.appendChild(el);
  window.setTimeout(() => {
    el.style.opacity = '0';
    window.setTimeout(() => el.remove(), 220);
  }, 1800);
}

/**
 * Mounted once in Root Layout to intercept Ctrl+S / Cmd+S / Ctrl+ห across the entire application.
 */
export function GlobalSaveShortcutProvider() {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const isSaveCombo =
        (e.ctrlKey || e.metaKey) &&
        !e.altKey &&
        (e.code === 'KeyS' || e.key.toLowerCase() === 's' || e.key === 'ห');
      if (!isSaveCombo) return;

      e.preventDefault();

      if (isBackgroundSyncRunning()) {
        showShortcutToast('กำลังซิงก์โฟลเดอร์อยู่ รอซิงก์เสร็จก่อนบันทึก (Ctrl+S)', true);
        return;
      }

      const top = stack[stack.length - 1];
      if (top) {
        void top.handler();
        return;
      }

      const fallback = findFallbackSaveButton();
      if (fallback) {
        fallback.click();
        showShortcutToast('สั่งบันทึกด้วยคีย์ลัด Ctrl+S แล้ว');
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  return null;
}
