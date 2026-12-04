import 'server-only';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {
  getBootstrapAdminEmails,
  INVENTORY_TOKEN_COOKIE,
  resolvePinAuthSecret,
  verifyInventorySessionToken,
  type InventorySessionUser,
  type InventoryUserRole,
} from '../auth/inventory-auth';
import {getServiceAccountAccessToken, readGoogleInventoryConfig} from './storage/sheets-auth';
import {GoogleSheetsClient} from './storage/sheets-client';

export const AuthorizedUserSchema = z.object({
  email: z.string().trim().email().transform(v => v.toLowerCase()),
  fullName: z.string().trim().min(1).max(160),
  position: z.string().trim().max(160).default(''),
  role: z.enum(['ADMIN', 'STAFF']).default('STAFF'),
  isActive: z.boolean().default(true),
  addedAt: z.string().default(() => new Date().toISOString()),
  addedBy: z.string().default('system'),
});

export type AuthorizedUser = z.infer<typeof AuthorizedUserSchema>;

export type AuditAction =
  | 'LOGIN'
  | 'LOGOUT'
  | 'LOGIN_DENIED'
  | 'CREATE'
  | 'UPDATE'
  | 'DELETE'
  | 'ARCHIVE'
  | 'INTAKE'
  | 'COMMIT'
  | 'CANCEL'
  | 'MOVE_LOCATION'
  | 'LOAN'
  | 'RETURN'
  | 'ROLLOVER'
  | 'LINK_LINE_ACCOUNT'
  | 'INSPECT';

export type AuditEntityType =
  | 'AUTH'
  | 'MATERIAL'
  | 'STOCK_LOT'
  | 'REQUISITION'
  | 'ASSET'
  | 'ASSET_LOAN'
  | 'STAFF'
  | 'AUTHORIZED_USER'
  | 'SETTINGS'
  | 'FISCAL_YEAR'
  | 'LINE_BINDING';

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorEmail: string;
  actorName: string;
  actorPosition: string;
  action: AuditAction;
  entityType: AuditEntityType;
  entityId: string;
  summary: string;
  detailJson?: string;
}

export function serializeAuthorizedUserRow(u: AuthorizedUser): string[] {
  return [
    u.email.toLowerCase(),
    u.fullName,
    u.position,
    u.role,
    u.isActive ? 'TRUE' : 'FALSE',
    u.addedAt,
    u.addedBy,
  ];
}

export function parseAuthorizedUserRow(r: string[]): AuthorizedUser | null {
  const email = (r[0] ?? '').trim().toLowerCase();
  if (!email || !email.includes('@')) return null;
  const rawActive = (r[4] ?? 'TRUE').trim().toUpperCase();
  const isActive = rawActive !== 'FALSE' && rawActive !== '0' && rawActive !== 'NO';
  const rawRole = (r[3] ?? 'STAFF').trim().toUpperCase();
  const role: InventoryUserRole = rawRole === 'ADMIN' ? 'ADMIN' : 'STAFF';
  return {
    email,
    fullName: (r[1] ?? '').trim() || email,
    position: (r[2] ?? '').trim(),
    role,
    isActive,
    addedAt: (r[5] ?? '').trim() || new Date().toISOString(),
    addedBy: (r[6] ?? '').trim() || 'sheet',
  };
}

export function serializeAuditLogRow(e: AuditLogEntry): string[] {
  return [
    e.id,
    e.timestamp,
    e.actorEmail,
    e.actorName,
    e.actorPosition,
    e.action,
    e.entityType,
    e.entityId,
    e.summary,
    e.detailJson ?? '',
  ];
}

export function parseAuditLogRow(r: string[]): AuditLogEntry | null {
  if (!r[0]) return null;
  return {
    id: r[0],
    timestamp: r[1] ?? '',
    actorEmail: r[2] ?? '',
    actorName: r[3] ?? '-',
    actorPosition: r[4] ?? '',
    action: ((r[5] ?? 'UPDATE').trim() || 'UPDATE') as AuditAction,
    entityType: ((r[6] ?? 'MATERIAL').trim() || 'MATERIAL') as AuditEntityType,
    entityId: r[7] ?? '',
    summary: r[8] ?? '',
    detailJson: r[9] || undefined,
  };
}

// Local in-memory fallback when Google Sheets env is not configured (e.g. unit tests / offline dev)
const localUsersStore: AuthorizedUser[] = [];
const localAuditStore: AuditLogEntry[] = [];

let cachedSheetsClient: GoogleSheetsClient | null | undefined;
function getSecuritySheetsClient(): GoogleSheetsClient | null {
  if (cachedSheetsClient !== undefined) return cachedSheetsClient;
  const cfg = readGoogleInventoryConfig(process.env);
  if (!cfg) {
    cachedSheetsClient = null;
    return null;
  }
  cachedSheetsClient = new GoogleSheetsClient({
    spreadsheetId: cfg.spreadsheetId,
    getAccessToken: () =>
      getServiceAccountAccessToken({
        email: cfg.email,
        privateKey: cfg.privateKey,
      }),
  });
  return cachedSheetsClient;
}

export async function listAuthorizedUsers(): Promise<AuthorizedUser[]> {
  const client = getSecuritySheetsClient();
  if (!client) {
    return [...localUsersStore];
  }
  const data = await client.batchGet(['AuthorizedUsers']);
  return data.AuthorizedUsers
    .map(parseAuthorizedUserRow)
    .filter((u): u is AuthorizedUser => u !== null);
}

export async function findActiveAuthorizedUser(
  email: string,
  fallbackDisplayName?: string,
): Promise<AuthorizedUser | null> {
  const normalized = email.trim().toLowerCase();
  if (!normalized || !normalized.includes('@')) return null;

  const users = await listAuthorizedUsers();
  const matched = users.find(u => u.email.toLowerCase() === normalized);
  if (matched) {
    return matched.isActive ? matched : null;
  }

  // Bootstrap admin fallback via INVENTORY_ADMIN_EMAILS so owner can never be locked out
  const bootstrapAdmins = getBootstrapAdminEmails(process.env);
  if (bootstrapAdmins.includes(normalized)) {
    const bootstrapped: AuthorizedUser = {
      email: normalized,
      fullName: fallbackDisplayName?.trim() || normalized,
      position: 'ผู้ดูแลระบบพัสดุ',
      role: 'ADMIN',
      isActive: true,
      addedAt: new Date().toISOString(),
      addedBy: 'env:INVENTORY_ADMIN_EMAILS',
    };
    // Auto-seed into Google Sheet so it appears cleanly in AuthorizedUsers tab
    try {
      await upsertAuthorizedUser(bootstrapped, 'system-bootstrap');
    } catch {
      // non-fatal if sheet write fails during login
    }
    return bootstrapped;
  }

  return null;
}

export async function upsertAuthorizedUser(
  input: {
    email: string;
    fullName: string;
    position?: string;
    role?: InventoryUserRole;
    isActive?: boolean;
  },
  actorEmail: string,
): Promise<AuthorizedUser[]> {
  const parsed = AuthorizedUserSchema.parse({
    ...input,
    addedAt: new Date().toISOString(),
    addedBy: actorEmail || 'system',
  });

  const current = await listAuthorizedUsers();
  const idx = current.findIndex(u => u.email.toLowerCase() === parsed.email);
  const next =
    idx >= 0
      ? current.map((u, i) =>
          i === idx
            ? {
                ...u,
                fullName: parsed.fullName,
                position: parsed.position,
                role: parsed.role,
                isActive: parsed.isActive,
              }
            : u,
        )
      : [...current, parsed];

  const client = getSecuritySheetsClient();
  if (!client) {
    localUsersStore.splice(0, localUsersStore.length, ...next);
    return next;
  }
  await client.replaceTabs([
    {tab: 'AuthorizedUsers', rows: next.map(serializeAuthorizedUserRow)},
  ]);
  return next;
}

export async function deleteAuthorizedUser(
  email: string,
  actorEmail?: string,
): Promise<AuthorizedUser[]> {
  const target = email.trim().toLowerCase();
  if (actorEmail && actorEmail.trim().toLowerCase() === target) {
    throw new Error('ไม่สามารถลบสิทธิ์ของบัญชีที่คุณกำลังใช้งานอยู่ได้');
  }
  const current = await listAuthorizedUsers();
  const next = current.filter(u => u.email.toLowerCase() !== target);
  if (next.length === current.length) {
    throw new Error('ไม่พบอีเมลที่ต้องการลบในรายชื่อผู้มีสิทธิ์');
  }
  const client = getSecuritySheetsClient();
  if (!client) {
    localUsersStore.splice(0, localUsersStore.length, ...next);
    return next;
  }
  await client.replaceTabs([
    {tab: 'AuthorizedUsers', rows: next.map(serializeAuthorizedUserRow)},
  ]);
  return next;
}

export async function appendAuditLog(input: {
  actorEmail: string;
  actorName: string;
  actorPosition: string;
  action: AuditAction;
  entityType: AuditEntityType;
  entityId?: string;
  summary: string;
  detail?: unknown;
}): Promise<AuditLogEntry> {
  const entry: AuditLogEntry = {
    id: `AUD-${Date.now()}-${randomUUID().slice(0, 6)}`,
    timestamp: new Date().toISOString(),
    actorEmail: input.actorEmail || 'system',
    actorName: input.actorName || 'ระบบ',
    actorPosition: input.actorPosition || '',
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId ?? '',
    summary: input.summary,
    detailJson: input.detail !== undefined ? JSON.stringify(input.detail).slice(0, 2000) : undefined,
  };

  const client = getSecuritySheetsClient();
  if (!client) {
    localAuditStore.push(entry);
    if (localAuditStore.length > 500) localAuditStore.splice(0, localAuditStore.length - 500);
    return entry;
  }

  await client.appendRows('AuditLog', [serializeAuditLogRow(entry)]);
  return entry;
}

export async function listAuditLogs(limit = 150): Promise<AuditLogEntry[]> {
  const client = getSecuritySheetsClient();
  const rows: AuditLogEntry[] = client
    ? (await client.batchGet(['AuditLog'])).AuditLog
        .map(parseAuditLogRow)
        .filter((e): e is AuditLogEntry => e !== null)
    : [...localAuditStore];

  return rows
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
    .slice(0, Math.max(1, Math.min(limit, 500)));
}

function readCookieFromHeader(cookieHeader: string | null, name: string): string {
  if (!cookieHeader) return '';
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return '';
}

export async function resolveActorFromRequest(request: Request): Promise<InventorySessionUser> {
  const token = readCookieFromHeader(request.headers.get('cookie'), INVENTORY_TOKEN_COOKIE);
  if (token) {
    const user = await verifyInventorySessionToken(token, resolvePinAuthSecret());
    if (user) return user;
  }
  return {
    authMethod: 'pin',
    email: 'local@desktop',
    fullName: 'ผู้ใช้งานบนเครื่อง (PC)',
    position: 'เจ้าหน้าที่พัสดุ',
    role: 'ADMIN',
  };
}

/**
 * Safely appends an audit entry for any API mutation without ever failing the primary operation.
 */
export async function recordInventoryAudit(
  request: Request,
  payload: {
    action: AuditAction;
    entityType: AuditEntityType;
    entityId?: string;
    summary: string;
    detail?: unknown;
  },
): Promise<void> {
  try {
    const actor = await resolveActorFromRequest(request);
    await appendAuditLog({
      actorEmail: actor.email,
      actorName: actor.fullName,
      actorPosition: actor.position,
      action: payload.action,
      entityType: payload.entityType,
      entityId: payload.entityId,
      summary: payload.summary,
      detail: payload.detail,
    });
  } catch (err) {
    console.warn('[inventory-audit] failed to append audit log:', err);
  }
}
