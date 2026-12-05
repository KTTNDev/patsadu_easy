import {jwtVerify, SignJWT} from 'jose';

export const INVENTORY_TOKEN_COOKIE = 'sarabun_inv_token';
const JWT_ISSUER = 'sarabun-inventory';
const JWT_AUDIENCE = 'mobile';
const JWT_SUBJECT = 'inventory-staff';

export function isInventoryOnlyMode(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env.NEXT_PUBLIC_APP_MODE === 'INVENTORY_ONLY';
}

export function isPinAuthEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return Boolean(env.INVENTORY_ACCESS_PIN?.trim());
}

export function resolvePinAuthSecret(
  env: Record<string, string | undefined> = process.env,
): string {
  const configured = env.INVENTORY_AUTH_SECRET?.trim() || env.SESSION_SECRET?.trim();
  if (configured && configured.length >= 16) return configured;
  // Derive a non-public deployment secret from runtime credentials if dedicated auth secret wasn't set
  const derivedParts = [
    env.LINE_CHANNEL_SECRET?.trim(),
    env.GOOGLE_CLIENT_SECRET?.trim(),
    env.GOOGLE_SHEETS_SPREADSHEET_ID?.trim(),
  ].filter((v): v is string => Boolean(v));
  if (derivedParts.length > 0) {
    return `sarabun-derived:${derivedParts.join(':')}`;
  }
  return 'sarabun-inventory-pin-default-secret-32chars';
}

/**
 * Edge- & Node-safe constant-time string comparison (avoids timing leaks without Node-only crypto).
 */
export function verifyPinConstantTime(inputPin: string, expectedPin: string): boolean {
  const a = new TextEncoder().encode(inputPin);
  const b = new TextEncoder().encode(expectedPin);
  const maxLen = Math.max(a.length, b.length, 1);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0 && expectedPin.length > 0;
}

export async function signInventoryPinToken(
  secret: string,
  expiresIn = '30d',
): Promise<string> {
  const key = new TextEncoder().encode(secret);
  return new SignJWT({role: 'inventory'})
    .setProtectedHeader({alg: 'HS256'})
    .setSubject(JWT_SUBJECT)
    .setIssuer(JWT_ISSUER)
    .setAudience(JWT_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(key);
}

export async function verifyInventoryPinToken(
  token: string,
  secret: string,
): Promise<boolean> {
  if (!token) return false;
  try {
    const key = new TextEncoder().encode(secret);
    const {payload} = await jwtVerify(token, key, {
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    });
    return payload.sub === JWT_SUBJECT;
  } catch {
    return false;
  }
}
