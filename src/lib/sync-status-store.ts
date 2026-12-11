'use client';

import {useSyncExternalStore} from 'react';

export type BackgroundSyncMode =
  | 'all'
  | 'cases'
  | 'procurement'
  | 'plan-packs'
  | 'spending-plans'
  | 'documents'
  | 'inventory'
  | 'db';

export interface GlobalSyncState {
  syncing: boolean;
  mode: BackgroundSyncMode | null;
  stepIndex: number;
  totalSteps: number;
  stepLabel: string;
  statusLines: string[];
  errorMsg: string;
  lastSyncedAt: string;
}

const INITIAL_STATE: GlobalSyncState = {
  syncing: false,
  mode: null,
  stepIndex: 0,
  totalSteps: 0,
  stepLabel: '',
  statusLines: [],
  errorMsg: '',
  lastSyncedAt: '',
};

let state: GlobalSyncState = INITIAL_STATE;
const listeners = new Set<() => void>();

function setState(patch: Partial<GlobalSyncState>) {
  state = {...state, ...patch};
  listeners.forEach(fn => fn());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): GlobalSyncState {
  return state;
}

export function useGlobalSyncStatus(): GlobalSyncState {
  return useSyncExternalStore(subscribe, getSnapshot, () => INITIAL_STATE);
}

export function isBackgroundSyncRunning(): boolean {
  return state.syncing;
}

async function syncCasesApi(): Promise<string> {
  const res = await fetch('/api/cases/mirror-backup', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({action: 'syncNow'}),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'ซิงก์แฟ้มงานไม่สำเร็จ');
  return `แฟ้มงาน: ${json.message || json.config?.lastSummary || 'สำเร็จ'}`;
}

async function syncProcurementApi(): Promise<string> {
  const res = await fetch('/api/procurement/mirror-backup', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({action: 'syncNow'}),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'ซิงก์จัดซื้อจัดจ้างไม่สำเร็จ');
  return `จัดซื้อจัดจ้าง: ${json.message || json.config?.lastSummary || 'สำเร็จ'}`;
}

async function syncPlanPacksApi(): Promise<string> {
  const res = await fetch('/api/plan-packs/mirror-backup', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({action: 'syncNow'}),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'ซิงก์งานแผนพัฒนาท้องถิ่นไม่สำเร็จ');
  return `งานแผนพัฒนาท้องถิ่น: ${json.message || 'สำเร็จ'}`;
}

async function syncSpendingPlansApi(): Promise<string> {
  const res = await fetch('/api/spending-plans/mirror-backup', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({action: 'syncNow'}),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'ซิงก์แผนการใช้จ่ายเงินรวมไม่สำเร็จ');
  return `แผนการใช้จ่ายเงินรวม: ${json.message || 'สำเร็จ'}`;
}

async function syncStandaloneDocsApi(): Promise<string> {
  const res = await fetch('/api/documents/mirror-backup', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({action: 'syncNow'}),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'ซิงก์เอกสารเดี่ยวไม่สำเร็จ');
  return `เอกสารเดี่ยว: ${json.message || 'สำเร็จ'}`;
}

async function syncInventoryApi(): Promise<string> {
  const res = await fetch('/api/inventory/mirror-backup', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({action: 'syncNow'}),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'ซิงก์รายงานคลังพัสดุไม่สำเร็จ');
  return `คลังพัสดุ: ${json.message || 'สำเร็จ'}`;
}

async function backupDbApi(): Promise<string> {
  const res = await fetch('/api/settings/sqlite-backup', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({action: 'backupNow'}),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.error || 'สำรองฐานข้อมูลไม่สำเร็จ');
  return `ฐานข้อมูล: ${json.message || 'สำรองสำเร็จ'}`;
}

/**
 * Starts a non-blocking background sync job. Users can continue navigating and editing
 * in any module while save buttons stay safely locked until sync completes.
 */
export async function runBackgroundSync(mode: BackgroundSyncMode): Promise<void> {
  if (state.syncing) return;

  const steps: Array<{label: string; run: () => Promise<string>}> = [];
  if (mode === 'cases' || mode === 'all') {
    steps.push({label: 'แฟ้มงานสารบรรณ', run: syncCasesApi});
  }
  if (mode === 'procurement' || mode === 'all') {
    steps.push({label: 'จัดซื้อจัดจ้าง (รวม ว 804/ว 119)', run: syncProcurementApi});
  }
  if (mode === 'plan-packs' || mode === 'all') {
    steps.push({label: 'งานแผนพัฒนาท้องถิ่น', run: syncPlanPacksApi});
  }
  if (mode === 'spending-plans' || mode === 'all') {
    steps.push({label: 'แผนการใช้จ่ายเงินรวม', run: syncSpendingPlansApi});
  }
  if (mode === 'documents' || mode === 'all') {
    steps.push({label: 'เอกสารเดี่ยว', run: syncStandaloneDocsApi});
  }
  if (mode === 'inventory' || mode === 'all') {
    steps.push({label: 'รายงานคลังพัสดุ (.xlsx)', run: syncInventoryApi});
  }
  if (mode === 'db' || mode === 'all') {
    steps.push({label: 'สำรองฐานข้อมูล', run: backupDbApi});
  }

  setState({
    syncing: true,
    mode,
    stepIndex: 1,
    totalSteps: steps.length,
    stepLabel: steps[0]?.label || '',
    statusLines: [],
    errorMsg: '',
  });

  const lines: string[] = [];
  try {
    for (let i = 0; i < steps.length; i++) {
      const step = steps[i]!;
      setState({
        stepIndex: i + 1,
        stepLabel: step.label,
      });
      const result = await step.run();
      lines.push(result);
      setState({statusLines: [...lines]});
    }
    const now = new Intl.DateTimeFormat('th-TH-u-nu-latn', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Bangkok',
    }).format(new Date());
    setState({lastSyncedAt: now});
  } catch (e) {
    setState({errorMsg: e instanceof Error ? e.message : 'ซิงก์ไม่สำเร็จ'});
  } finally {
    setState({
      syncing: false,
      mode: null,
      stepIndex: 0,
      totalSteps: 0,
      stepLabel: '',
    });
  }
}
