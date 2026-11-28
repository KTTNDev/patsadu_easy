import {importPKCS8, SignJWT} from 'jose';

export const GOOGLE_INVENTORY_SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive.file',
].join(' ');

export const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';

export interface GoogleServiceAccountConfig {
  email: string;
  privateKey: string;
  spreadsheetId: string;
  driveFolderId: string;
}

export function readGoogleInventoryConfig(
  env: Record<string, string | undefined> = process.env,
): GoogleServiceAccountConfig | null {
  const email = env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
  const rawKey = env.GOOGLE_PRIVATE_KEY?.trim();
  const spreadsheetId = env.INVENTORY_SPREADSHEET_ID?.trim();
  const driveFolderId = env.INVENTORY_DRIVE_FOLDER_ID?.trim();
  if (!email || !rawKey || !spreadsheetId || !driveFolderId) {
    return null;
  }
  const privateKey = rawKey.replace(/\\n/g, '\n');
  return {email, privateKey, spreadsheetId, driveFolderId};
}

export function isGoogleSheetsConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return readGoogleInventoryConfig(env) !== null;
}

interface CachedToken {
  accessToken: string;
  expiresAtMs: number;
}

const tokenCache = new Map<string, CachedToken>();

export function clearServiceAccountTokenCache(): void {
  tokenCache.clear();
}

export async function createServiceAccountAssertion(
  email: string,
  privateKeyPem: string,
  scopes = GOOGLE_INVENTORY_SCOPES,
  nowSec = Math.floor(Date.now() / 1000),
): Promise<string> {
  const key = await importPKCS8(privateKeyPem, 'RS256');
  return new SignJWT({scope: scopes})
    .setProtectedHeader({alg: 'RS256', typ: 'JWT'})
    .setIssuer(email)
    .setSubject(email)
    .setAudience(GOOGLE_TOKEN_ENDPOINT)
    .setIssuedAt(nowSec)
    .setExpirationTime(nowSec + 3600)
    .sign(key);
}

export async function getServiceAccountAccessToken(options: {
  email: string;
  privateKey: string;
  scopes?: string;
  fetchImpl?: typeof fetch;
}): Promise<string> {
  const scopes = options.scopes ?? GOOGLE_INVENTORY_SCOPES;
  const cacheKey = `${options.email}:${scopes}`;
  const cached = tokenCache.get(cacheKey);
  if (cached && cached.expiresAtMs > Date.now() + 300_000) {
    return cached.accessToken;
  }

  const assertion = await createServiceAccountAssertion(
    options.email,
    options.privateKey,
    scopes,
  );

  const fetchFn = options.fetchImpl ?? fetch;
  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion,
  });

  const res = await fetchFn(GOOGLE_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: {'Content-Type': 'application/x-www-form-urlencoded'},
    body: body.toString(),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Google Service Account auth failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  const json = (await res.json()) as {access_token?: string; expires_in?: number};
  if (!json.access_token) {
    throw new Error('Google Service Account auth returned no access_token');
  }

  const expiresInSec = Number(json.expires_in) || 3600;
  tokenCache.set(cacheKey, {
    accessToken: json.access_token,
    expiresAtMs: Date.now() + expiresInSec * 1000,
  });
  return json.access_token;
}
