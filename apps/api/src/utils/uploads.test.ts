import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { after, test } from 'node:test';
import { storageService, uploadsDir } from './uploads.js';

const PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5EQlI=',
  'base64',
);

const createdFiles: string[] = [];

after(async () => {
  await Promise.all(createdFiles.map((fileName) => storageService.removeImage('products', fileName)));
});

test('storageService converts uploaded images to WebP and rejects corrupted payloads', async () => {
  const saved = await storageService.saveImage('products', {
    buffer: PNG_BYTES,
    originalname: 'serum-vitamin-c.png',
  });
  createdFiles.push(saved.fileName);

  assert.ok(saved.fileName.endsWith('.webp'));
  assert.ok(saved.url.startsWith('/uploads/products/'));

  const diskBytes = await readFile(path.join(uploadsDir('products'), saved.fileName));
  assert.equal(diskBytes.subarray(0, 4).toString('ascii'), 'RIFF');
  assert.equal(diskBytes.subarray(8, 12).toString('ascii'), 'WEBP');

  await assert.rejects(
    () =>
      storageService.saveImage('products', {
        buffer: Buffer.from('not-a-real-image'),
        originalname: 'fake.png',
      }),
    (err: unknown) =>
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code: string }).code === 'INVALID_IMAGE_FILE',
  );

  await assert.rejects(
    () =>
      storageService.saveImage('products', {
        buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
        originalname: 'spoofed.png',
      }),
    (err: unknown) =>
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code: string }).code === 'INVALID_IMAGE_FILE',
  );
});
