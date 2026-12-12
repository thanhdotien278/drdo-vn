import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';

/**
 * Story 2.3 integration checks — active-variant visibility, skinTypes filter,
 * variant SKU / ingredients search, and active-variant price/stock aggregation.
 */

process.env.NODE_ENV = 'test';
const TEST_MONGO_URI =
  process.env.MONGODB_TEST_URI_CATALOG ?? 'mongodb://127.0.0.1:27017/drdo_vn_test_catalog';

let server: Server;
let baseUrl: string;

async function getJson(path: string): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await fetch(`${baseUrl}${path}`, { headers: { Accept: 'application/json' } });
  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: response.status, body };
}

before(async () => {
  const { connectDatabase } = await import('../../db/connect.js');
  const { createApp } = await import('../../app.js');
  const { BrandModel } = await import('../../models/Brand.js');
  const { CategoryModel } = await import('../../models/Category.js');
  const { ProductModel } = await import('../../models/Product.js');

  await connectDatabase(TEST_MONGO_URI);
  await Promise.all([
    ProductModel.deleteMany({}),
    CategoryModel.deleteMany({}),
    BrandModel.deleteMany({}),
  ]);

  const category = await CategoryModel.create({
    name: 'Sữa rửa mặt',
    slug: 'sua-rua-mat',
    description: 'Làm sạch dịu nhẹ',
    isActive: true,
    isDeleted: false,
  });

  const brand = await BrandModel.create({
    name: 'La Roche-Posay',
    slug: 'la-roche-posay',
    country: 'Pháp',
    isActive: true,
    isDeleted: false,
  });

  await ProductModel.create([
    {
      name: 'Gel rửa mặt Effaclar',
      slug: 'gel-rua-mat-effaclar',
      sku: 'LRP-EFC-400',
      shortDescription: 'Làm sạch dịu nhẹ cho da dầu mụn',
      ingredients: 'Zinc PCA, Nước khoáng La Roche-Posay',
      skinTypes: ['Da dầu', 'Da mụn'],
      price: 495000,
      salePrice: 429000,
      category: category._id,
      brand: brand._id,
      variants: [
        {
          sku: 'LRP-EFC-400',
          label: '400ml',
          price: 495000,
          salePrice: 429000,
          stockOnHand: 20,
          stockReserved: 2,
          imageUrl: '/images/products/effaclar-400.webp',
          isActive: true,
          displayOrder: 1,
        },
        {
          sku: 'LRP-EFC-200',
          label: '200ml',
          price: 335000,
          salePrice: 289000,
          stockOnHand: 10,
          stockReserved: 0,
          imageUrl: '/images/products/effaclar-200.webp',
          isActive: true,
          displayOrder: 0,
        },
        {
          sku: 'LRP-EFC-50-INACTIVE',
          label: '50ml',
          price: 99000,
          salePrice: null,
          stockOnHand: 100,
          stockReserved: 0,
          isActive: false,
          displayOrder: 2,
        },
      ],
      soldCount: 120,
      isActive: true,
      isDeleted: false,
    },
    {
      name: 'Kem dưỡng B5 phục hồi',
      slug: 'kem-duong-b5',
      sku: 'LRP-B5-100',
      shortDescription: 'Phục hồi da nhạy cảm',
      ingredients: 'Panthenol 5%, Madecassoside',
      skinTypes: ['Da nhạy cảm', 'Da khô'],
      price: 390000,
      salePrice: null,
      category: category._id,
      brand: brand._id,
      variants: [
        {
          sku: 'LRP-B5-100',
          label: '100ml',
          price: 390000,
          salePrice: null,
          stockOnHand: 0,
          stockReserved: 0,
          isActive: true,
        },
      ],
      soldCount: 50,
      isActive: true,
      isDeleted: false,
    },
    {
      name: 'Sản phẩm ẩn không có variant active',
      slug: 'hidden-no-active-variant',
      sku: 'HIDDEN-01',
      shortDescription: 'Không hiển thị',
      skinTypes: ['Da dầu'],
      price: 200000,
      category: category._id,
      brand: brand._id,
      variants: [
        {
          sku: 'HIDDEN-01-V1',
          label: 'Mặc định',
          price: 200000,
          stockOnHand: 15,
          stockReserved: 0,
          isActive: false,
        },
      ],
      isActive: true,
      isDeleted: false,
    },
  ]);

  server = createApp().listen(0);
  const { port } = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${port}`;
});

after(async () => {
  const { disconnectDatabase } = await import('../../db/connect.js');
  server.close();
  await disconnectDatabase();
});

test('hides products without active variants in list, featured, and detail', async () => {
  const listRes = await getJson('/api/products');
  assert.equal(listRes.status, 200);
  const items = listRes.body.data as Array<{ slug: string }>;
  assert.equal(items.length, 2);
  assert.ok(!items.some((item) => item.slug === 'hidden-no-active-variant'));

  const featuredRes = await getJson('/api/products/featured');
  assert.equal(featuredRes.status, 200);
  const featured = featuredRes.body.data as {
    bestSellers: Array<{ slug: string }>;
    newArrivals: Array<{ slug: string }>;
    onSale: Array<{ slug: string }>;
  };
  assert.ok(!featured.bestSellers.some((item) => item.slug === 'hidden-no-active-variant'));
  assert.ok(!featured.newArrivals.some((item) => item.slug === 'hidden-no-active-variant'));

  const detailRes = await getJson('/api/products/hidden-no-active-variant');
  assert.equal(detailRes.status, 404);
});

test('aggregates price range and availableStock from active variants only', async () => {
  const res = await getJson('/api/products?q=LRP-EFC-200');
  assert.equal(res.status, 200);
  const items = res.body.data as Array<{
    slug: string;
    effectivePrice: number;
    minPrice: number;
    maxPrice: number;
    hasMultiplePrices: boolean;
    availableStock: number;
    inStock: boolean;
    skinTypes: string[];
  }>;
  assert.equal(items.length, 1);
  const effaclar = items[0];
  assert.equal(effaclar.slug, 'gel-rua-mat-effaclar');
  // Inactive 99k / 100 stock variant must be ignored
  assert.equal(effaclar.effectivePrice, 289000);
  assert.equal(effaclar.minPrice, 289000);
  assert.equal(effaclar.maxPrice, 429000);
  assert.equal(effaclar.hasMultiplePrices, true);
  assert.equal(effaclar.availableStock, 28); // (20 - 2) + 10
  assert.equal(effaclar.inStock, true);
  assert.deepEqual(effaclar.skinTypes, ['Da dầu', 'Da mụn']);
});

test('filters by skinTypes (English alias and Vietnamese) and inStock', async () => {
  const oilyRes = await getJson('/api/products?skinTypes=oily');
  assert.equal(oilyRes.status, 200);
  const oilyItems = oilyRes.body.data as Array<{ slug: string }>;
  assert.equal(oilyItems.length, 1);
  assert.equal(oilyItems[0].slug, 'gel-rua-mat-effaclar');

  const multiRes = await getJson('/api/products?skinTypes=oily,sensitive');
  assert.equal(multiRes.status, 200);
  assert.equal((multiRes.body.data as unknown[]).length, 2);

  const inStockRes = await getJson('/api/products?inStock=true');
  assert.equal(inStockRes.status, 200);
  const inStockItems = inStockRes.body.data as Array<{ slug: string }>;
  assert.equal(inStockItems.length, 1);
  assert.equal(inStockItems[0].slug, 'gel-rua-mat-effaclar');
});

test('searches by ingredients and price range on active variants', async () => {
  const ingRes = await getJson('/api/products?q=Panthenol');
  assert.equal(ingRes.status, 200);
  const ingItems = ingRes.body.data as Array<{ slug: string }>;
  assert.equal(ingItems.length, 1);
  assert.equal(ingItems[0].slug, 'kem-duong-b5');

  const priceRes = await getJson('/api/products?minPrice=400000&maxPrice=450000');
  assert.equal(priceRes.status, 200);
  const priceItems = priceRes.body.data as Array<{ slug: string }>;
  assert.equal(priceItems.length, 1);
  assert.equal(priceItems[0].slug, 'gel-rua-mat-effaclar');
});

test('detail returns active variants sorted by displayOrder and hides inactive variants', async () => {
  const res = await getJson('/api/products/gel-rua-mat-effaclar');
  assert.equal(res.status, 200);
  const detail = res.body.data as {
    slug: string;
    variants: Array<{
      id: string;
      sku: string;
      label: string;
      price: number;
      salePrice: number | null;
      effectivePrice: number;
      availableStock: number;
      inStock: boolean;
      imageUrl: string;
      isActive: boolean;
      displayOrder: number;
    }>;
  };
  assert.equal(detail.slug, 'gel-rua-mat-effaclar');
  assert.equal(detail.variants.length, 2);
  assert.ok(!detail.variants.some((variant) => variant.sku === 'LRP-EFC-50-INACTIVE'));

  // Sorted by displayOrder ascending (200ml has displayOrder 0, 400ml has displayOrder 1)
  const [first, second] = detail.variants;
  assert.ok(first.id);
  assert.equal(first.sku, 'LRP-EFC-200');
  assert.equal(first.label, '200ml');
  assert.equal(first.price, 335000);
  assert.equal(first.salePrice, 289000);
  assert.equal(first.effectivePrice, 289000);
  assert.equal(first.availableStock, 10);
  assert.equal(first.inStock, true);
  assert.equal(first.imageUrl, '/images/products/effaclar-200.webp');
  assert.equal(first.isActive, true);

  assert.ok(second.id);
  assert.equal(second.sku, 'LRP-EFC-400');
  assert.equal(second.label, '400ml');
  assert.equal(second.price, 495000);
  assert.equal(second.salePrice, 429000);
  assert.equal(second.effectivePrice, 429000);
  assert.equal(second.availableStock, 18);
  assert.equal(second.inStock, true);
  assert.equal(second.imageUrl, '/images/products/effaclar-400.webp');
  assert.equal(second.isActive, true);
});

test('related products excludes self and hidden products, and returns 404 for hidden slug', async () => {
  const relatedRes = await getJson('/api/products/gel-rua-mat-effaclar/related');
  assert.equal(relatedRes.status, 200);
  const related = relatedRes.body.data as Array<{ slug: string }>;
  assert.equal(related.length, 1);
  assert.equal(related[0].slug, 'kem-duong-b5');

  const hiddenRelatedRes = await getJson('/api/products/hidden-no-active-variant/related');
  assert.equal(hiddenRelatedRes.status, 404);
});
