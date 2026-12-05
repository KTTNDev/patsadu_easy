export const INVENTORY_SHEET_TABS = [
  'Materials',
  'StockLots',
  'Requisitions',
  'LedgerEntries',
  'Assets',
  'AssetLoans',
  'StaffDirectory',
  'AuthorizedUsers',
  'AuditLog',
  'LineBindings',
  'Settings',
] as const;

export type InventorySheetTab = (typeof INVENTORY_SHEET_TABS)[number];

export const SHEET_HEADERS: Record<InventorySheetTab, readonly string[]> = {
  Materials: [
    'id',
    'ledgerSeqNo',
    'code',
    'name',
    'categoryCode',
    'categoryType',
    'specification',
    'unit',
    'storageLocation',
    'maxStockQty',
    'minStockQty',
    'photoDriveFileId',
    'photoUrl',
    'isArchived',
    'updatedAt',
  ],
  StockLots: [
    'id',
    'materialId',
    'fiscalYearBE',
    'receivedDate',
    'createdOrder',
    'sourceType',
    'sourceLabel',
    'referenceDocNo',
    'sourceProcurementCaseId',
    'unitPrice',
    'initialQty',
    'remainingQty',
    'reservedQty',
    'rowVersion',
    'vendorName',
    'createdAt',
    'updatedAt',
  ],
  Requisitions: [
    'id',
    'requisitionRunningNo',
    'fiscalYearBE',
    'requestDate',
    'requesterName',
    'requesterPosition',
    'receiverName',
    'purpose',
    'status',
    'linesJson',
    'committedDate',
    'signedScanAttachmentPath',
    'signedPhotoUrl',
    'createdAt',
    'updatedAt',
    'receiverPosition',
    'issuerName',
    'issuerPosition',
  ],
  LedgerEntries: [
    'id',
    'materialId',
    'fiscalYearBE',
    'entryDate',
    'partyDescription',
    'docNo',
    'lotId',
    'unitPrice',
    'inQty',
    'inAmount',
    'outQty',
    'outAmount',
    'balanceQty',
    'balanceAmount',
    'accountingNote',
    'sourceType',
    'vendorName',
    'createdAt',
  ],
  Assets: [
    'id',
    'assetCode',
    'name',
    'brandModel',
    'acquiredDate',
    'acquisitionCost',
    'assignedLocation',
    'custodianName',
    'condition',
    'note',
    'photoDriveFileId',
    'photoUrl',
    'storageLocation',
    'categoryCode',
    'conditionStatus',
    'locationHistoryJson',
    'isArchived',
    'updatedAt',
  ],
  AssetLoans: [
    'id',
    'loanRunningNo',
    'fiscalYearBE',
    'assetId',
    'borrowerName',
    'borrowerPosition',
    'borrowerDepartment',
    'purpose',
    'loanDate',
    'dueReturnDate',
    'actualReturnDate',
    'conditionBefore',
    'conditionAfter',
    'status',
  ],
  StaffDirectory: [
    'id',
    'prefix',
    'fullName',
    'nickname',
    'position',
    'subUnit',
    'usageCount',
    'isActive',
    'updatedAt',
  ],
  AuthorizedUsers: [
    'email',
    'fullName',
    'position',
    'role',
    'isActive',
    'addedAt',
    'addedBy',
  ],
  AuditLog: [
    'id',
    'timestamp',
    'actorEmail',
    'actorName',
    'actorPosition',
    'action',
    'entityType',
    'entityId',
    'summary',
    'detailJson',
  ],
  LineBindings: [
    'lineUserId',
    'email',
    'staffId',
    'displayName',
    'pictureUrl',
    'notifyRequisition',
    'notifyLowStock',
    'linkedAt',
    'isActive',
  ],
  Settings: [
    'key',
    'valueJson',
    'updatedAt',
  ],
};

export interface GoogleSheetsClientOptions {
  spreadsheetId: string;
  getAccessToken: () => Promise<string>;
  fetchImpl?: typeof fetch;
}

const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';

export class GoogleSheetsClient {
  private readonly spreadsheetId: string;
  private readonly getAccessToken: () => Promise<string>;
  private readonly fetchFn: typeof fetch;
  private initialized = false;

  constructor(options: GoogleSheetsClientOptions) {
    this.spreadsheetId = options.spreadsheetId;
    this.getAccessToken = options.getAccessToken;
    this.fetchFn = options.fetchImpl ?? fetch;
  }

  private async request<T>(pathSuffix: string, init: RequestInit = {}): Promise<T> {
    const token = await this.getAccessToken();
    const url = `${SHEETS_API_BASE}/${encodeURIComponent(this.spreadsheetId)}${pathSuffix}`;
    const res = await this.fetchFn(url, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        ...(init.headers ?? {}),
      },
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Google Sheets API error (${res.status}): ${text.slice(0, 240)}`);
    }
    return (await res.json()) as T;
  }

  /** Ensures all 6 structured inventory tabs exist and have their header rows initialized. */
  async ensureTabsInitialized(): Promise<void> {
    if (this.initialized) return;
    const meta = await this.request<{
      sheets?: Array<{properties?: {title?: string}}>;
    }>('?fields=sheets.properties.title');

    const existingTitles = new Set(
      (meta.sheets ?? []).map(s => s.properties?.title).filter((t): t is string => Boolean(t)),
    );
    const missingTabs = INVENTORY_SHEET_TABS.filter(tab => !existingTitles.has(tab));

    if (missingTabs.length > 0) {
      await this.request(':batchUpdate', {
        method: 'POST',
        body: JSON.stringify({
          requests: missingTabs.map(title => ({
            addSheet: {properties: {title}},
          })),
        }),
      });

      await this.request('/values:batchUpdate', {
        method: 'POST',
        body: JSON.stringify({
          valueInputOption: 'RAW',
          data: missingTabs.map(tab => ({
            range: `${tab}!A1`,
            values: [[...SHEET_HEADERS[tab]]],
          })),
        }),
      });
    }
    this.initialized = true;
  }

  async batchGet(tabs: readonly InventorySheetTab[] = INVENTORY_SHEET_TABS): Promise<Record<InventorySheetTab, string[][]>> {
    await this.ensureTabsInitialized();
    const params = new URLSearchParams();
    for (const tab of tabs) {
      params.append('ranges', `${tab}!A:Z`);
    }
    const res = await this.request<{
      valueRanges?: Array<{range?: string; values?: string[][]}>;
    }>(`/values:batchGet?${params.toString()}`);

    const out = {} as Record<InventorySheetTab, string[][]>;
    for (const tab of INVENTORY_SHEET_TABS) {
      out[tab] = [];
    }
    tabs.forEach((tab, idx) => {
      const vr = res.valueRanges?.[idx];
      const rows = vr?.values ?? [];
      const firstHeader = SHEET_HEADERS[tab][0];
      out[tab] = rows.length > 0 && rows[0]?.[0] === firstHeader ? rows.slice(1) : rows;
    });
    return out;
  }

  async replaceTabs(entries: Array<{tab: InventorySheetTab; rows: string[][]}>): Promise<void> {
    if (entries.length === 0) return;
    await this.ensureTabsInitialized();
    // Clear existing values first so shrinking tables leave no trailing stale rows
    await this.request('/values:batchClear', {
      method: 'POST',
      body: JSON.stringify({
        ranges: entries.map(e => `${e.tab}!A2:Z`),
      }),
    });
    await this.request('/values:batchUpdate', {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: entries.map(e => ({
          range: `${e.tab}!A1`,
          values: [[...SHEET_HEADERS[e.tab]], ...e.rows],
        })),
      }),
    });
  }

  async appendRows(tab: InventorySheetTab, rows: string[][]): Promise<void> {
    if (rows.length === 0) return;
    await this.ensureTabsInitialized();
    await this.request(
      `/values/${encodeURIComponent(`${tab}!A:Z`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
      {
        method: 'POST',
        body: JSON.stringify({values: rows}),
      },
    );
  }
}
