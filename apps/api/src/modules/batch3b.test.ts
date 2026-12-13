import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import mongoose, { Types } from 'mongoose';
import { BannerModel } from '../models/Banner.js';
import { BrandModel } from '../models/Brand.js';
import { CategoryModel } from '../models/Category.js';
import { ProductModel } from '../models/Product.js';
import { SiteSettingModel } from '../models/SiteSetting.js';
import { storageService } from '../utils/uploads.js';
import { createAdminProduct, updateAdminProduct } from './admin/products.service.js';
import { updateAdminBanner } from './banners/banner.service.js';
import { listProducts } from './catalog/catalog.service.js';
import { productListQuerySchema } from './catalog/product.query.js';
import { updateShopSettings } from './settings/settings.service.js';

const actor = { userId: String(new Types.ObjectId()), role: 'admin' } as const;
let category: string;
let brand: string;

before(async () => {
  await mongoose.connect(process.env.MONGODB_TEST_URI ?? 'mongodb://127.0.0.1:27017', {
    dbName: 'drdo_test_batch3b_' + new Types.ObjectId(),
  });
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  category = (await CategoryModel.create({ name: 'C', slug: 'c' })).id;
  brand = (await BrandModel.create({ name: 'B', slug: 'b' })).id;
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

test('BE-23 clearing free shipping persists null, distinct from zero', async () => {
  for (const value of [0, 100000, null]) {
    await updateShopSettings({ shipping: { freeShippingThreshold: value } }, actor);
    assert.equal((await SiteSettingModel.findOne().lean().orFail()).freeShippingThreshold, value);
  }
});

function multi(sku: string) {
  return createAdminProduct({
    name: sku, category, brand,
    variants: [
      { sku, label: 'A', price: 150000, stockOnHand: 3 },
      { sku: sku + '-B', label: 'B', price: 120000, salePrice: 90000, stockOnHand: 7 },
    ],
  }, actor);
}

test('BE-24 top-level SKU cannot duplicate another variant after normalization', async () => {
  const p = await multi('SKU');
  await assert.rejects(updateAdminProduct(p.id, { sku: 'sku-b' }, actor), { status: 409, code: 'SKU_TAKEN' });
  const saved = await updateAdminProduct(p.id, { sku: 'new' }, actor);
  assert.deepEqual(saved.variants.map(v => v.sku), ['NEW', 'SKU-B']);
});

test('BE-25 resubmitting representative prices and total stock preserves each variant', async () => {
  const p = await multi('STOCK');
  const saved = await updateAdminProduct(p.id, {
    name: 'Updated', price: p.price, salePrice: p.salePrice, stockOnHand: p.stockOnHand,
  }, actor);
  assert.equal(saved.stockOnHand, 10);
  assert.deepEqual(saved.variants, p.variants);
});

test('BE-27 price and available stock must match one active variant', async () => {
  await ProductModel.create({
    name: 'Filter', slug: 'filter', sku: 'FILTER', category, brand, price: 90000,
    variants: [
      { sku: 'FILTER', label: 'A', price: 90000, stockOnHand: 1, stockReserved: 1 },
      { sku: 'FILTER-B', label: 'B', price: 180000, salePrice: 150000, stockOnHand: 1 },
      { sku: 'FILTER-C', label: 'C', price: 90000, stockOnHand: 1, isActive: false },
    ],
  });
  const count = async (filter: object) =>
    (await listProducts(productListQuerySchema.parse({ q: 'Filter', ...filter }))).items.length;
  assert.equal(await count({ maxPrice: 100000 }), 1);
  assert.equal(await count({ maxPrice: 100000, inStock: 'true' }), 0);
  assert.equal(await count({ minPrice: 150000, maxPrice: 150000, inStock: 'true' }), 1);
});

test('BE-28 inherited keys are literal skin type filters', async () => {
  for (const key of ['constructor', 'toString', '__proto__']) {
    const result = await listProducts({ ...productListQuerySchema.parse({}), skinTypes: [key] });
    assert.deepEqual(result.items, []);
  }
});

test('BE-29 featured is reserved for both generated and edited slugs', async () => {
  const input = { name: 'FEATURED!', sku: 'RESERVED', price: 10, category, brand };
  await assert.rejects(createAdminProduct(input, actor), { status: 400, code: 'RESERVED_SLUG' });
  const p = await createAdminProduct({ ...input, slug: 'allowed' }, actor);
  await assert.rejects(updateAdminProduct(p.id, { slug: '--Featured--' }, actor),
    { status: 400, code: 'RESERVED_SLUG' });
});

test('BE-31 remove only the unreferenced image after save succeeds or fails', async t => {
  const banner = await BannerModel.create({ imageUrl: '/old.webp' });
  const file = {} as Express.Multer.File;
  t.mock.method(storageService, 'saveImage', async () => ({ url: '/new.webp' }));
  const removed: string[] = [];
  t.mock.method(storageService, 'removeImage', async (_area: string, url: string) => {
    const current = await BannerModel.findById(banner.id).orFail();
    assert.notEqual(url, current.imageUrl);
    removed.push(url);
  });
  t.mock.method(BannerModel.prototype, 'save', async () => { throw new Error('save failed'); }, { times: 1 });
  await assert.rejects(updateAdminBanner(banner.id, {}, file, actor), /save failed/);
  assert.deepEqual(removed, ['/new.webp']);
  await updateAdminBanner(banner.id, {}, file, actor);
  assert.deepEqual(removed, ['/new.webp', '/old.webp']);
});

test('SEC-01 only product image uploads get 32m instead of 10m', async () => {
  const config = await readFile(new URL('../../../../deploy/nginx/drdo.vn.conf', import.meta.url), 'utf8');
  assert.deepEqual(config.match(/client_max_body_size \d+m;/g), ['client_max_body_size 10m;', 'client_max_body_size 32m;']);
  const match = config.match(/location ~ (\S+) \{\s*client_max_body_size 32m;/);
  assert.ok(match);
  const route = new RegExp(match[1]);
  const path = '/api/admin/products/abc123/images';
  assert.match(path, route);
  assert.match(path + '/', route);
  for (const other of [path + '/id', '/api/admin/banners', '/api/products/abc123/images', path + '-other']) {
    assert.doesNotMatch(other, route);
  }
});
