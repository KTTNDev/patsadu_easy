import {requireUser} from '@/lib/auth';
import {db, listDrafts} from '@/lib/db';
import {PRIVATE_HEADERS} from '@/lib/procurement/exporters/api';
import {sqliteRepository} from '@/lib/procurement/storage/sqlite';
import {WORK_STATUS_MAP} from '@/lib/procurement/workspace/tracker';
import type {CaseWorkStatus} from '@/lib/procurement/workspace/model';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export interface ExecutiveSummaryPayload {
  generatedAt: string;
  monthLabel: string;
  documents: {
    total: number;
    thisMonth: number;
    reviewed: number;
    draft: number;
  };
  procurement: {
    totalCases: number;
    totalAmount: number;
    byStatus: Array<{status: CaseWorkStatus; label: string; count: number; amount: number}>;
  };
  caseFolders: {
    totalFolders: number;
    subFolders: number;
    totalItems: number;
  };
  inventory: {
    totalItems: number;
    lowStockCount: number;
  };
  laws: {
    total: number;
  };
  upcomingDeadlines: Array<{
    date: string;
    title: string;
    detail: string;
    overdue: boolean;
  }>;
}

function todayBangkokIso(): string {
  const bkk = new Date(Date.now() + 7 * 3_600_000);
  return bkk.toISOString().slice(0, 10);
}

export async function GET() {
  try {
    await requireUser();
  } catch {
    return Response.json({error: 'กรุณาเข้าสู่ระบบใหม่'}, {status: 401, headers: PRIVATE_HEADERS});
  }

  const todayIso = todayBangkokIso();
  const monthPrefix = todayIso.slice(0, 7);
  const in14DaysIso = new Date(new Date(`${todayIso}T00:00:00Z`).getTime() + 14 * 86_400_000)
    .toISOString()
    .slice(0, 10);

  const monthLabel = new Intl.DateTimeFormat('th-TH-u-nu-latn', {
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Bangkok',
  }).format(new Date());

  // 1. Documents
  const drafts = listDrafts();
  const docSummary = {
    total: drafts.length,
    thisMonth: drafts.filter(d => (d.date || d.updatedAt || '').startsWith(monthPrefix)).length,
    reviewed: drafts.filter(d => d.status === 'reviewed').length,
    draft: drafts.filter(d => d.status !== 'reviewed').length,
  };

  // 2. Procurement
  const procCases = sqliteRepository
    .listCases()
    .filter(
      r =>
        !r.caseInput.projectTitleShort?.trim().startsWith('[ตัวอย่าง]') &&
        r.caseInput.vendor?.id !== 'sample-vendor',
    );

  const statusBuckets = new Map<CaseWorkStatus, {count: number; amount: number}>();
  const upcomingDeadlines: ExecutiveSummaryPayload['upcomingDeadlines'] = [];
  let totalProcAmount = 0;

  for (const rec of procCases) {
    const ci = rec.caseInput;
    const amt = ci.items.reduce(
      (sum, it) => sum + (Number(it.quantity) || 0) * (Number(it.unitPrice) || 0),
      0,
    );
    totalProcAmount += amt;
    const st: CaseWorkStatus = rec.tracker?.status || 'PREPARING_APPROVAL';
    const b = statusBuckets.get(st) ?? {count: 0, amount: 0};
    b.count += 1;
    b.amount += amt;
    statusBuckets.set(st, b);

    const deadline = rec.tracker?.hardDeadline || rec.tracker?.exportSignDate || '';
    if (deadline && st !== 'COMPLETED' && deadline <= in14DaysIso) {
      upcomingDeadlines.push({
        date: deadline,
        title: ci.projectTitleShort || ci.purposeText || 'งานจัดซื้อจัดจ้าง',
        detail: `${ci.vendor.shopName || 'ยังไม่ระบุร้าน'} · ${WORK_STATUS_MAP[st]?.label ?? st}`,
        overdue: deadline < todayIso,
      });
    }
  }

  const byStatus = (Object.keys(WORK_STATUS_MAP) as CaseWorkStatus[]).map(st => {
    const b = statusBuckets.get(st) ?? {count: 0, amount: 0};
    return {
      status: st,
      label: WORK_STATUS_MAP[st].label,
      count: b.count,
      amount: b.amount,
    };
  });

  // 3. Case Folders
  const c = db();
  let totalFolders = 0;
  let subFolders = 0;
  let totalItems = 0;
  try {
    const hasCases = !!c
      .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='case_folder_domain_state'")
      .get();
    if (hasCases) {
      const row = c.prepare('SELECT data FROM case_folder_domain_state LIMIT 1').get() as
        | {data?: string}
        | undefined;
      if (row?.data) {
        const parsed = JSON.parse(String(row.data)) as {
          folders?: Array<{parentFolderId?: string; items?: unknown[]}>;
        };
        const folders = parsed.folders ?? [];
        totalFolders = folders.length;
        subFolders = folders.filter(f => Boolean(f.parentFolderId)).length;
        totalItems = folders.reduce((s, f) => s + (Array.isArray(f.items) ? f.items.length : 0), 0);
      }
    }
  } catch {
    // non-fatal
  }

  // 4. Laws
  let totalLaws = 0;
  try {
    const hasLaws = !!c
      .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='legal_library'")
      .get();
    if (hasLaws) {
      const r = c.prepare('SELECT COUNT(*) AS cnt FROM legal_library').get() as {cnt?: number};
      totalLaws = Number(r?.cnt || 0);
    }
  } catch {
    // non-fatal
  }

  // 5. Inventory (prefer live inventory_domain_state, fallback to legacy inventory_items)
  let invTotal = 0;
  let invLow = 0;
  try {
    const hasDomainInv = !!c
      .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='inventory_domain_state'")
      .get();
    if (hasDomainInv) {
      const row = c.prepare('SELECT data FROM inventory_domain_state LIMIT 1').get() as
        | {data?: string}
        | undefined;
      if (row?.data) {
        const state = JSON.parse(String(row.data)) as {
          materials?: Array<{id: string; minStock?: number; reorderPoint?: number; active?: boolean}>;
          batches?: Array<{materialId: string; remainingQty?: number}>;
        };
        const mats = (state.materials ?? []).filter(m => m.active !== false);
        const qtyByMat = new Map<string, number>();
        for (const b of state.batches ?? []) {
          qtyByMat.set(b.materialId, (qtyByMat.get(b.materialId) ?? 0) + (Number(b.remainingQty) || 0));
        }
        invTotal = mats.length;
        for (const m of mats) {
          const qty = qtyByMat.get(m.id) ?? 0;
          const min = Number(m.minStock ?? m.reorderPoint ?? 0);
          if (qty <= 0 || (min > 0 && qty <= min)) invLow += 1;
        }
      }
    }
    if (invTotal === 0) {
      const hasInv = !!c
        .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='inventory_items'")
        .get();
      if (hasInv) {
        const rows = c.prepare('SELECT data FROM inventory_items').all() as Array<{data: string}>;
        invTotal = rows.length;
        for (const r of rows) {
          const item = JSON.parse(String(r.data)) as {
            quantity?: number;
            minStock?: number;
            reorderPoint?: number;
          };
          const qty = Number(item.quantity ?? 0);
          const min = Number(item.minStock ?? item.reorderPoint ?? 0);
          if (min > 0 && qty <= min) invLow += 1;
        }
      }
    }
  } catch {
    // non-fatal
  }

  upcomingDeadlines.sort((a, b) => a.date.localeCompare(b.date));

  const payload: ExecutiveSummaryPayload = {
    generatedAt: new Date().toISOString(),
    monthLabel,
    documents: docSummary,
    procurement: {
      totalCases: procCases.length,
      totalAmount: totalProcAmount,
      byStatus,
    },
    caseFolders: {
      totalFolders,
      subFolders,
      totalItems,
    },
    inventory: {
      totalItems: invTotal,
      lowStockCount: invLow,
    },
    laws: {
      total: totalLaws,
    },
    upcomingDeadlines: upcomingDeadlines.slice(0, 8),
  };

  return Response.json(payload, {headers: PRIVATE_HEADERS});
}
