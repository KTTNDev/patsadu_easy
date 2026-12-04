import {jwtVerify, SignJWT} from 'jose';
import {
  INVENTORY_TOKEN_COOKIE,
  isInventoryOnlyMode,
  isPinAuthEnabled,
  resolvePinAuthSecret,
} from './pin-auth';

export {INVENTORY_TOKEN_COOKIE, isInventoryOnlyMode, isPinAuthEnabled, resolvePinAuthSecret};

const JWT_ISSUER = 'sarabun-inventory';
const JWT_AUDIENCE = 'mobile';
const JWT_SUBJECT = 'inventory-staff';

export type InventoryUserRole = 'ADMIN' | 'STAFF';

export interface InventorySessionUser {
  authMethod: 'google' | 'pin' | 'line';
  email: string;
  fullName: string;
  position: string;
  role: InventoryUserRole;
  picture?: string;
  lineUserId?: string;
  staffId?: string;
}

export function isGoogleInventoryAuthConfigured(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID?.trim() && env.GOOGLE_CLIENT_SECRET?.trim());
}

/**
 * Enables Google OAuth login guard for Mobile Inventory when:
 * - GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET are configured, AND
 * - Either INVENTORY_GOOGLE_AUTH='1' or NEXT_PUBLIC_APP_MODE='INVENTORY_ONLY' (Vercel standalone).
 */
export function isGoogleInventoryAuthEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (!isGoogleInventoryAuthConfigured(env)) return false;
  if (env.INVENTORY_GOOGLE_AUTH === '0') return false;
  return env.INVENTORY_GOOGLE_AUTH === '1' || isInventoryOnlyMode(env);
}

export function isInventoryAuthRequired(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return isGoogleInventoryAuthEnabled(env) || isPinAuthEnabled(env);
}

export function getBootstrapAdminEmails(
  env: Record<string, string | undefined> = process.env,
): string[] {
  const raw = env.INVENTORY_ADMIN_EMAILS?.trim() ?? '';
  if (!raw) return [];
  return raw
    .split(/[,;\s]+/)
    .map(e => e.trim().toLowerCase())
    .filter(e => e.includes('@'));
}

export async function signInventoryUserToken(
  user: InventorySessionUser,
  secret: string,
  expiresIn = '14d',
): Promise<string> {
  const key = new TextEncoder().encode(secret);
  return new SignJWT({
    authMethod: user.authMethod,
    email: user.email.toLowerCase(),
    fullName: user.fullName,
    position: user.position,
    role: user.role,
    picture: user.picture ?? '',
    ...(user.lineUserId ? {lineUserId: user.lineUserId} : {}),
    ...(user.staffId ? {staffId: user.staffId} : {}),
  })
    .setProtectedHeader({alg: 'HS256'})
    .setSubject(JWT_SUBJECT)
    .setIssuer(JWT_ISSUER)
    .setAudience(JWT_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(key);
}

export async function verifyInventorySessionToken(
  token: string,
  secret: string,
): Promise<InventorySessionUser | null> {
  if (!token) return null;
  try {
    const key = new TextEncoder().encode(secret);
    const {payload} = await jwtVerify(token, key, {
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    });
    if (payload.sub !== JWT_SUBJECT) return null;

    if (payload.authMethod === 'line' && typeof payload.lineUserId === 'string' && payload.lineUserId) {
      return {
        authMethod: 'line',
        email: typeof payload.email === 'string' && payload.email ? payload.email.toLowerCase() : `${payload.lineUserId}@line.local`,
        fullName: typeof payload.fullName === 'string' && payload.fullName ? payload.fullName : 'เจ้าหน้าที่ LINE',
        position: typeof payload.position === 'string' ? payload.position : '',
        role: payload.role === 'ADMIN' ? 'ADMIN' : 'STAFF',
        picture: typeof payload.picture === 'string' && payload.picture ? payload.picture : undefined,
        lineUserId: payload.lineUserId,
        staffId: typeof payload.staffId === 'string' && payload.staffId ? payload.staffId : undefined,
      };
    }

    if (payload.authMethod === 'google' && typeof payload.email === 'string' && payload.email) {
      return {
        authMethod: 'google',
        email: payload.email.toLowerCase(),
        fullName: typeof payload.fullName === 'string' && payload.fullName ? payload.fullName : payload.email,
        position: typeof payload.position === 'string' ? payload.position : '',
        role: payload.role === 'ADMIN' ? 'ADMIN' : 'STAFF',
        picture: typeof payload.picture === 'string' && payload.picture ? payload.picture : undefined,
      };
    }

    return {
      authMethod: 'pin',
      email: 'pin@inventory.local',
      fullName: 'เจ้าหน้าที่พัสดุ (PIN)',
      position: 'กองสวัสดิการสังคม',
      role: 'ADMIN',
    };
  } catch {
    return null;
  }
}

export function resolvePublicOrigin(request: Request, env = process.env): string {
  const configured = env.INVENTORY_PUBLIC_URL?.trim() || env.APP_URL?.trim();
  if (configured && /^https?:\/\//.test(configured)) {
    return configured.replace(/\/+$/, '');
  }
  const forwardedHost = request.headers.get('x-forwarded-host');
  const forwardedProto = request.headers.get('x-forwarded-proto') || 'https';
  if (forwardedHost) {
    return `${forwardedProto}://${forwardedHost}`.replace(/\/+$/, '');
  }
  return new URL(request.url).origin;
}
