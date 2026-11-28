import {randomUUID} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {Readable} from 'node:stream';
import {drive as createDrive, auth as googleAuth} from '@googleapis/drive';
import sharp from 'sharp';
import {
  getServiceAccountAccessToken,
  GOOGLE_INVENTORY_SCOPES,
  readGoogleInventoryConfig,
  type GoogleServiceAccountConfig,
} from '../storage/sheets-auth';

export interface UploadedInventoryPhoto {
  fileId: string;
  previewUrl: string;
  bytes: number;
  mime: 'image/jpeg';
  storage: 'google-drive' | 'google-sheets' | 'local';
}

export const SAFE_PHOTO_ID_RE = /^[a-zA-Z0-9_-]{6,120}$/;
const PHOTO_SHEET_TAB = 'PhotoBlobs';
const SHEETS_API_BASE = 'https://sheets.googleapis.com/v4/spreadsheets';
const MAX_SHEET_BASE64_CHARS = 46_000;

const sheetPhotoCache = new Map<string, Buffer>();

export function defaultLocalPhotoDir(): string {
  const base = process.env.SARABUN_SOURCE_DIR?.trim() || process.cwd();
  return path.join(base, 'public', 'uploads', 'inventory');
}

/**
 * Normalizes EXIF rotation, caps dimensions at 900x900, and compresses to mozjpeg (~80–120 KB)
 * for fast 4G/5G mobile rendering.
 */
export async function processMobilePhoto(inputBuffer: Buffer): Promise<Buffer> {
  if (!inputBuffer || inputBuffer.length === 0) {
    throw new Error('ไฟล์รูปภาพว่างเปล่า');
  }
  return sharp(inputBuffer)
    .rotate()
    .resize({
      width: 900,
      height: 900,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .jpeg({quality: 80, mozjpeg: true})
    .toBuffer();
}

/**
 * Compresses photo further so its base64 string fits safely under Google Sheets' 50,000-char cell limit.
 */
async function compressForSheetsCell(inputBuffer: Buffer): Promise<Buffer> {
  const presets: Array<{size: number; quality: number}> = [
    {size: 480, quality: 72},
    {size: 380, quality: 65},
    {size: 300, quality: 58},
    {size: 240, quality: 50},
  ];
  let best = inputBuffer;
  for (const p of presets) {
    best = await sharp(inputBuffer)
      .rotate()
      .resize({width: p.size, height: p.size, fit: 'inside', withoutEnlargement: true})
      .jpeg({quality: p.quality, mozjpeg: true})
      .toBuffer();
    if (best.toString('base64').length <= MAX_SHEET_BASE64_CHARS) {
      return best;
    }
  }
  return best;
}

function createServiceAccountDrive(email: string, privateKey: string) {
  const jwtClient = new googleAuth.JWT({
    email,
    key: privateKey,
    scopes: GOOGLE_INVENTORY_SCOPES.split(' '),
  });
  return createDrive({version: 'v3', auth: jwtClient});
}

async function ensurePhotoBlobsSheet(cfg: GoogleServiceAccountConfig, token: string): Promise<void> {
  const metaRes = await fetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(cfg.spreadsheetId)}?fields=sheets.properties.title`,
    {headers: {Authorization: `Bearer ${token}`}},
  );
  if (!metaRes.ok) return;
  const meta = (await metaRes.json()) as {sheets?: Array<{properties?: {title?: string}}>};
  const exists = (meta.sheets ?? []).some(s => s.properties?.title === PHOTO_SHEET_TAB);
  if (exists) return;

  await fetch(`${SHEETS_API_BASE}/${encodeURIComponent(cfg.spreadsheetId)}:batchUpdate`, {
    method: 'POST',
    headers: {Authorization: `Bearer ${token}`, 'Content-Type': 'application/json'},
    body: JSON.stringify({requests: [{addSheet: {properties: {title: PHOTO_SHEET_TAB}}}]}),
  });
  await fetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(cfg.spreadsheetId)}/values/${encodeURIComponent(`${PHOTO_SHEET_TAB}!A1:D1`)}?valueInputOption=RAW`,
    {
      method: 'PUT',
      headers: {Authorization: `Bearer ${token}`, 'Content-Type': 'application/json'},
      body: JSON.stringify({values: [['fileId', 'mimeType', 'base64Data', 'createdAt']]}),
    },
  );
}

async function uploadPhotoToSheetsFallback(
  cfg: GoogleServiceAccountConfig,
  inputBuffer: Buffer,
): Promise<UploadedInventoryPhoto> {
  const compact = await compressForSheetsCell(inputBuffer);
  const base64 = compact.toString('base64');
  const fileId = `sheet-${randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const token = await getServiceAccountAccessToken({
    email: cfg.email,
    privateKey: cfg.privateKey,
  });
  await ensurePhotoBlobsSheet(cfg, token);

  const appendRes = await fetch(
    `${SHEETS_API_BASE}/${encodeURIComponent(cfg.spreadsheetId)}/values/${encodeURIComponent(`${PHOTO_SHEET_TAB}!A:D`)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    {
      method: 'POST',
      headers: {Authorization: `Bearer ${token}`, 'Content-Type': 'application/json'},
      body: JSON.stringify({
        values: [[fileId, 'image/jpeg', base64, new Date().toISOString()]],
      }),
    },
  );
  if (!appendRes.ok) {
    const errText = await appendRes.text().catch(() => '');
    throw new Error(`บันทึกรูปภาพลงฐานข้อมูล Sheets ไม่สำเร็จ (${appendRes.status}): ${errText.slice(0, 160)}`);
  }

  sheetPhotoCache.set(fileId, compact);
  return {
    fileId,
    previewUrl: `/api/inventory/photos/${encodeURIComponent(fileId)}`,
    bytes: compact.length,
    mime: 'image/jpeg',
    storage: 'google-sheets',
  };
}

async function readPhotoFromSheets(
  cfg: GoogleServiceAccountConfig,
  fileId: string,
): Promise<{buffer: Buffer; contentType: string} | null> {
  const cached = sheetPhotoCache.get(fileId);
  if (cached) {
    return {buffer: cached, contentType: 'image/jpeg'};
  }
  try {
    const token = await getServiceAccountAccessToken({
      email: cfg.email,
      privateKey: cfg.privateKey,
    });
    const res = await fetch(
      `${SHEETS_API_BASE}/${encodeURIComponent(cfg.spreadsheetId)}/values/${encodeURIComponent(`${PHOTO_SHEET_TAB}!A2:C`)}`,
      {headers: {Authorization: `Bearer ${token}`}},
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {values?: string[][]};
    for (const row of data.values ?? []) {
      if (row[0] === fileId && row[2]) {
        const buf = Buffer.from(row[2], 'base64');
        sheetPhotoCache.set(fileId, buf);
        return {buffer: buf, contentType: row[1] || 'image/jpeg'};
      }
    }
    return null;
  } catch {
    return null;
  }
}

export async function uploadInventoryPhoto(
  inputBuffer: Buffer,
  originalName = 'photo.jpg',
  options: {
    env?: Record<string, string | undefined>;
    localDir?: string;
  } = {},
): Promise<UploadedInventoryPhoto> {
  const processed = await processMobilePhoto(inputBuffer);
  const cfg = readGoogleInventoryConfig(options.env ?? process.env);

  if (cfg) {
    try {
      const drive = createServiceAccountDrive(cfg.email, cfg.privateKey);
      const cleanName = `${Date.now()}_${originalName.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.[^.]+$/, '')}.jpg`;
      const created = await drive.files.create({
        requestBody: {
          name: cleanName,
          parents: [cfg.driveFolderId],
          mimeType: 'image/jpeg',
          appProperties: {application: 'sarabun-inventory'},
        },
        media: {
          mimeType: 'image/jpeg',
          body: Readable.from(processed),
        },
        fields: 'id',
      });
      const fileId = created.data.id;
      if (fileId) {
        return {
          fileId,
          previewUrl: `/api/inventory/photos/${encodeURIComponent(fileId)}`,
          bytes: processed.length,
          mime: 'image/jpeg',
          storage: 'google-drive',
        };
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      // Personal Gmail Drive folders deny Service Account file creation (0 GB quota).
      // Fall back transparently to storing a compact JPEG in the PhotoBlobs tab of the connected Google Sheet.
      if (
        msg.includes('storage quota') ||
        msg.includes('storageQuotaExceeded') ||
        msg.includes('Shared Drives') ||
        msg.includes('403')
      ) {
        return uploadPhotoToSheetsFallback(cfg, processed);
      }
      throw err;
    }
  }

  const dir = options.localDir ?? defaultLocalPhotoDir();
  fs.mkdirSync(dir, {recursive: true});
  const fileId = `inv-${randomUUID().replace(/-/g, '').slice(0, 16)}`;
  fs.writeFileSync(path.join(dir, `${fileId}.jpg`), processed);

  return {
    fileId,
    previewUrl: `/api/inventory/photos/${encodeURIComponent(fileId)}`,
    bytes: processed.length,
    mime: 'image/jpeg',
    storage: 'local',
  };
}

export async function readInventoryPhoto(
  fileId: string,
  options: {
    env?: Record<string, string | undefined>;
    localDir?: string;
  } = {},
): Promise<{buffer: Buffer; contentType: string} | null> {
  if (!SAFE_PHOTO_ID_RE.test(fileId)) {
    return null;
  }

  const dir = options.localDir ?? defaultLocalPhotoDir();
  const localPath = path.join(dir, `${fileId}.jpg`);
  if (fs.existsSync(localPath)) {
    return {
      buffer: fs.readFileSync(localPath),
      contentType: 'image/jpeg',
    };
  }

  const cfg = readGoogleInventoryConfig(options.env ?? process.env);
  if (!cfg) return null;

  if (fileId.startsWith('sheet-')) {
    return readPhotoFromSheets(cfg, fileId);
  }

  try {
    const drive = createServiceAccountDrive(cfg.email, cfg.privateKey);
    const res = await drive.files.get(
      {fileId, alt: 'media'},
      {responseType: 'arraybuffer'},
    );
    return {
      buffer: Buffer.from(res.data as ArrayBuffer),
      contentType: 'image/jpeg',
    };
  } catch {
    return null;
  }
}

export async function deleteInventoryPhoto(
  fileId: string | undefined,
  options: {
    env?: Record<string, string | undefined>;
    localDir?: string;
  } = {},
): Promise<boolean> {
  if (!fileId || !SAFE_PHOTO_ID_RE.test(fileId)) {
    return false;
  }
  let deleted = false;
  const dir = options.localDir ?? defaultLocalPhotoDir();
  const localPath = path.join(dir, `${fileId}.jpg`);
  try {
    if (fs.existsSync(localPath)) {
      fs.unlinkSync(localPath);
      deleted = true;
    }
  } catch {
    // best-effort local cleanup
  }

  if (fileId.startsWith('sheet-')) {
    sheetPhotoCache.delete(fileId);
    return true;
  }

  const cfg = readGoogleInventoryConfig(options.env ?? process.env);
  if (cfg) {
    try {
      const drive = createServiceAccountDrive(cfg.email, cfg.privateKey);
      await drive.files.delete({fileId});
      deleted = true;
    } catch {
      // best-effort drive cleanup
    }
  }
  return deleted;
}
