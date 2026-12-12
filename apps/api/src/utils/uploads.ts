import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { ApiError } from './apiError.js';
import { slugify } from './slug.js';

export const UPLOADS_ROOT = path.resolve(process.cwd(), 'uploads');

/**
 * Upload areas served under `/uploads/<area>`.
 */
export const UPLOAD_AREAS = ['products', 'banners'] as const;
export type UploadArea = (typeof UPLOAD_AREAS)[number];

const AREA_DIMENSIONS: Record<UploadArea, { width: number; height: number }> = {
  products: { width: 1200, height: 1200 },
  banners: { width: 1920, height: 960 },
};

export interface UploadImageInput {
  buffer: Buffer;
  originalname: string;
}

export interface StoredImageResult {
  fileName: string;
  url: string;
}

export interface StorageService {
  saveImage(area: UploadArea, file: UploadImageInput): Promise<StoredImageResult>;
  removeImage(area: UploadArea, fileNameOrUrl: string): Promise<void>;
}

export function uploadsDir(area: UploadArea): string {
  return path.join(UPLOADS_ROOT, area);
}

export function publicUploadUrl(area: UploadArea, fileName: string): string {
  return `/uploads/${area}/${fileName}`;
}

export async function ensureUploadsDir(area: UploadArea): Promise<string> {
  const dir = uploadsDir(area);
  await mkdir(dir, { recursive: true });
  return dir;
}

/**
 * Collision-safe stored file name: timestamp + random suffix + slugged base.
 */
export function safeUploadFileName(originalName: string, forcedExt?: string): string {
  const rawExt = path.extname(originalName).toLowerCase();
  const ext = forcedExt ?? rawExt;
  const base = slugify(path.basename(originalName, rawExt)) || 'image';
  return `${Date.now()}-${randomUUID().slice(0, 8)}-${base}${ext}`;
}

/**
 * Removes a stored file. `fileName` is basename-normalized so callers can
 * pass either a stored name or a public URL path segment without escaping
 * the upload area directory.
 */
export async function removeUploadFile(area: UploadArea, fileName: string): Promise<void> {
  const filePath = path.join(uploadsDir(area), path.basename(fileName));
  await unlink(filePath).catch(() => undefined);
}

function hasValidImageMagicBytes(buffer: Buffer): boolean {
  if (buffer.length < 12) return false;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return true;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return true;
  }
  // GIF: GIF87a or GIF89a
  const gifHeader = buffer.subarray(0, 6).toString('ascii');
  if (gifHeader === 'GIF87a' || gifHeader === 'GIF89a') return true;
  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return true;
  }
  return false;
}

async function optimizeToWebp(area: UploadArea, buffer: Buffer): Promise<Buffer> {
  if (!hasValidImageMagicBytes(buffer)) {
    throw new ApiError(400, 'INVALID_IMAGE_FILE', 'Định dạng tệp ảnh không hợp lệ (chỉ hỗ trợ JPEG, PNG, WebP, GIF)');
  }
  const bounds = AREA_DIMENSIONS[area];
  try {
    return await sharp(buffer)
      .rotate()
      .resize({
        width: bounds.width,
        height: bounds.height,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    throw new ApiError(400, 'INVALID_IMAGE_FILE', 'Tệp ảnh không hợp lệ hoặc bị hỏng');
  }
}

export const localStorageService: StorageService = {
  async saveImage(area, file) {
    const webpBuffer = await optimizeToWebp(area, file.buffer);
    const dir = await ensureUploadsDir(area);
    const fileName = safeUploadFileName(file.originalname, '.webp');
    await writeFile(path.join(dir, fileName), webpBuffer);
    return {
      fileName,
      url: publicUploadUrl(area, fileName),
    };
  },
  async removeImage(area, fileNameOrUrl) {
    await removeUploadFile(area, fileNameOrUrl);
  },
};

export const storageService: StorageService = localStorageService;
