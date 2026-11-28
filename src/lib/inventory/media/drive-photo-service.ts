import {randomUUID} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {Readable} from 'node:stream';
import {drive as createDrive, auth as googleAuth} from '@googleapis/drive';
import sharp from 'sharp';
import {
  GOOGLE_INVENTORY_SCOPES,
  readGoogleInventoryConfig,
} from '../storage/sheets-auth';

export interface UploadedInventoryPhoto {
  fileId: string;
  previewUrl: string;
  bytes: number;
  mime: 'image/jpeg';
  storage: 'google-drive' | 'local';
}

export const SAFE_PHOTO_ID_RE = /^[a-zA-Z0-9_-]{6,120}$/;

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

function createServiceAccountDrive(email: string, privateKey: string) {
  const jwtClient = new googleAuth.JWT({
    email,
    key: privateKey,
    scopes: GOOGLE_INVENTORY_SCOPES.split(' '),
  });
  return createDrive({version: 'v3', auth: jwtClient});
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
    if (!fileId) {
      throw new Error('อัปโหลดรูปภาพไปยัง Google Drive ไม่สำเร็จ');
    }
    return {
      fileId,
      previewUrl: `/api/inventory/photos/${encodeURIComponent(fileId)}`,
      bytes: processed.length,
      mime: 'image/jpeg',
      storage: 'google-drive',
    };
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
