import type {InventoryRepository, InventoryStateRecord} from '../repository';
import type {InventoryDomainState} from '../types';
import {
  getServiceAccountAccessToken,
  readGoogleInventoryConfig,
} from './sheets-auth';
import {GoogleSheetsClient} from './sheets-client';
import {
  GoogleSheetsInventoryRepository,
  type AsyncInventoryRepository,
} from './sheets-repository';

export class LocalFileInventoryRepository implements AsyncInventoryRepository {
  readonly mode = 'local' as const;
  private readonly inner: InventoryRepository;

  constructor(inner: InventoryRepository) {
    this.inner = inner;
  }

  invalidateCache(): void {
    // SQLite / memory repository reads live without TTL cache
  }

  async load(): Promise<InventoryStateRecord> {
    return this.inner.load();
  }

  async save(record: InventoryStateRecord): Promise<InventoryStateRecord> {
    return this.inner.save(record);
  }

  async update(
    mutator: (current: InventoryDomainState) => InventoryDomainState,
  ): Promise<InventoryStateRecord> {
    return this.inner.update(mutator);
  }
}

export function createActiveInventoryRepository(
  localFallback: InventoryRepository,
  env: Record<string, string | undefined> = process.env,
  fetchImpl?: typeof fetch,
): AsyncInventoryRepository {
  const cfg = readGoogleInventoryConfig(env);
  if (!cfg) {
    return new LocalFileInventoryRepository(localFallback);
  }
  const client = new GoogleSheetsClient({
    spreadsheetId: cfg.spreadsheetId,
    getAccessToken: () =>
      getServiceAccountAccessToken({
        email: cfg.email,
        privateKey: cfg.privateKey,
        fetchImpl,
      }),
    fetchImpl,
  });
  return new GoogleSheetsInventoryRepository({client});
}
