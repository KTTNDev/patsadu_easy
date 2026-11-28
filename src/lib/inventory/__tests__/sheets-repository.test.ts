import {describe, expect, it} from 'vitest';
import {createEmptyInventoryState, recordStockIntake} from '../fifo-engine';
import {createMemoryInventoryRepository, InventoryConflictError} from '../repository';
import {MaterialItemSchema} from '../schema';
import {createActiveInventoryRepository, LocalFileInventoryRepository} from '../storage/local-repository';
import {
  GoogleSheetsClient,
  INVENTORY_SHEET_TABS,
  SHEET_HEADERS,
  type InventorySheetTab,
} from '../storage/sheets-client';
import {GoogleSheetsInventoryRepository} from '../storage/sheets-repository';

function createMockSheetsFetch(options?: {
  onBeforeSecondRead?: (store: Record<InventorySheetTab, string[][]>) => void;
}) {
  const store = {} as Record<InventorySheetTab, string[][]>;
  const existingSheets = new Set<string>();
  const calls: Array<{method: string; url: string}> = [];
  let lotReads = 0;

  const fetchImpl: typeof fetch = async (input, init) => {
    const url = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    calls.push({method, url});

    // Metadata check
    if (method === 'GET' && url.includes('fields=sheets.properties.title')) {
      return new Response(
        JSON.stringify({
          sheets: [...existingSheets].map(title => ({properties: {title}})),
        }),
        {status: 200},
      );
    }

    // Add missing sheets (spreadsheet-level :batchUpdate, not /values:batchUpdate)
    if (method === 'POST' && url.endsWith(':batchUpdate') && !url.includes('/values:batchUpdate')) {
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        requests?: Array<{addSheet?: {properties?: {title?: string}}}>;
      };
      for (const req of body.requests ?? []) {
        const title = req.addSheet?.properties?.title;
        if (title) {
          existingSheets.add(title);
          store[title as InventorySheetTab] = [];
        }
      }
      return new Response(JSON.stringify({replies: []}), {status: 200});
    }

    // batchGet
    if (method === 'GET' && url.includes('/values:batchGet')) {
      const parsedUrl = new URL(url);
      const ranges = parsedUrl.searchParams.getAll('ranges');
      if (ranges.some(r => r.startsWith('StockLots'))) {
        lotReads += 1;
        if (lotReads === 2) {
          options?.onBeforeSecondRead?.(store);
        }
      }
      const valueRanges = ranges.map(range => {
        const tab = range.split('!')[0] as InventorySheetTab;
        const rows = store[tab] ?? [];
        return {range, values: [[...SHEET_HEADERS[tab]], ...rows]};
      });
      return new Response(JSON.stringify({valueRanges}), {status: 200});
    }

    // batchClear
    if (method === 'POST' && url.includes('/values:batchClear')) {
      const body = JSON.parse(String(init?.body ?? '{}')) as {ranges?: string[]};
      for (const range of body.ranges ?? []) {
        const tab = range.split('!')[0] as InventorySheetTab;
        store[tab] = [];
      }
      return new Response(JSON.stringify({clearedRanges: body.ranges ?? []}), {status: 200});
    }

    // values:batchUpdate
    if (method === 'POST' && url.includes('/values:batchUpdate')) {
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        data?: Array<{range: string; values: string[][]}>;
      };
      for (const entry of body.data ?? []) {
        const tab = entry.range.split('!')[0] as InventorySheetTab;
        const vals = entry.values ?? [];
        store[tab] = vals[0]?.[0] === 'id' ? vals.slice(1) : vals;
      }
      return new Response(JSON.stringify({totalUpdatedRows: 1}), {status: 200});
    }

    // append
    if (method === 'POST' && url.includes(':append')) {
      const body = JSON.parse(String(init?.body ?? '{}')) as {values?: string[][]};
      const match = url.match(/\/values\/([^:%]+)/);
      const tab = decodeURIComponent(match?.[1] ?? 'LedgerEntries').split('!')[0] as InventorySheetTab;
      store[tab] = [...(store[tab] ?? []), ...(body.values ?? [])];
      return new Response(JSON.stringify({updates: {updatedRows: body.values?.length ?? 0}}), {
        status: 200,
      });
    }

    return new Response(JSON.stringify({error: 'Unhandled mock route'}), {status: 404});
  };

  return {fetchImpl, store, existingSheets, calls};
}

describe('Phase 9 Google Sheets Inventory Repository & Fallback', () => {
  it('auto-initializes 6 structured tabs, formats batchGet/update payloads, and persists FIFO stock', async () => {
    const mock = createMockSheetsFetch();
    const client = new GoogleSheetsClient({
      spreadsheetId: 'sheet-test-123',
      getAccessToken: async () => 'mock-token',
      fetchImpl: mock.fetchImpl,
    });
    const repo = new GoogleSheetsInventoryRepository({client, cacheTtlMs: 15_000});

    const initial = await repo.load();
    expect(initial.data.materials).toEqual([]);
    for (const tab of INVENTORY_SHEET_TABS) {
      expect(mock.existingSheets.has(tab)).toBe(true);
    }

    const saved = await repo.update(state => {
      const mat = MaterialItemSchema.parse({
        id: 'mat-1',
        ledgerSeqNo: 1,
        name: 'กระดาษ A4',
        categoryCode: '01',
        categoryType: 'วัสดุสำนักงาน',
        unit: 'รีม',
        photoUrl: '/api/inventory/photos/abc123',
      });
      const withMat = {...state, materials: [...state.materials, mat]};
      return recordStockIntake(withMat, {
        materialId: mat.id,
        fiscalYearBE: 2569,
        receivedDate: '2026-06-15',
        sourceType: 'PROCUREMENT_PO',
        referenceDocNo: 'สว 10/2569',
        unitPrice: 120,
        initialQty: 10,
      }).state;
    });

    expect(saved.data.materials).toHaveLength(1);
    expect(saved.data.lots).toHaveLength(1);
    expect(saved.data.lots[0].rowVersion).toBe(1);
    expect(mock.store.Materials).toHaveLength(1);
    expect(mock.store.StockLots).toHaveLength(1);
    expect(mock.store.LedgerEntries).toHaveLength(1);

    // Reload from Sheets -> round-trip matches 1:1
    const reloaded = await repo.load({bypassCache: true});
    expect(reloaded.data.materials[0].name).toBe('กระดาษ A4');
    expect(reloaded.data.materials[0].photoUrl).toBe('/api/inventory/photos/abc123');
    expect(reloaded.data.lots[0].remainingQty).toBe(10);
    expect(reloaded.data.lots[0].rowVersion).toBe(1);
  });

  it('detects concurrent StockLot rowVersion conflict and automatically retries up to 3 times', async () => {
    let injectedConflict = false;
    const mock = createMockSheetsFetch({
      onBeforeSecondRead: store => {
        // Simulate another device bumping StockLots[0].rowVersion from 1 -> 2 right before save!
        if (!injectedConflict && store.StockLots?.[0]) {
          injectedConflict = true;
          store.StockLots[0][13] = '2';
        }
      },
    });
    const client = new GoogleSheetsClient({
      spreadsheetId: 'sheet-conflict-test',
      getAccessToken: async () => 'mock-token',
      fetchImpl: mock.fetchImpl,
    });
    const repo = new GoogleSheetsInventoryRepository({client});

    // Seed 1 lot
    await repo.update(state => {
      const mat = MaterialItemSchema.parse({
        id: 'mat-c',
        ledgerSeqNo: 1,
        name: 'ปากกาลูกลื่น',
        categoryCode: '01',
        categoryType: 'วัสดุสำนักงาน',
        unit: 'แท่ง',
      });
      return recordStockIntake({...state, materials: [mat]}, {
        materialId: mat.id,
        fiscalYearBE: 2569,
        receivedDate: '2026-06-15',
        sourceType: 'OPENING_BALANCE',
        referenceDocNo: 'ยกมา',
        unitPrice: 10,
        initialQty: 20,
      }).state;
    });

    // Direct save with stale rowVersion must throw InventoryConflictError
    const staleRecord = await repo.load({bypassCache: true});
    mock.store.StockLots[0][13] = '99';
    await expect(repo.save(staleRecord)).rejects.toThrow(InventoryConflictError);

    // update() automatically retries after conflict and succeeds on fresh rowVersion!
    const recovered = await repo.update(state => ({
      ...state,
      lots: state.lots.map(l => ({...l, reservedQty: 3})),
    }));
    expect(recovered.data.lots[0].reservedQty).toBe(3);
    expect(recovered.data.lots[0].rowVersion).toBe(100);
  });

  it('automatically falls back to LocalFileInventoryRepository when Google env vars are unset', async () => {
    const mem = createMemoryInventoryRepository(createEmptyInventoryState());
    const repo = createActiveInventoryRepository(mem, {});
    expect(repo).toBeInstanceOf(LocalFileInventoryRepository);
    expect(repo.mode).toBe('local');
    const loaded = await repo.load();
    expect(loaded.data.materials).toEqual([]);
  });
});
