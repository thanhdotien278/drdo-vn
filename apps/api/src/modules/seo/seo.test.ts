import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';

process.env.NODE_ENV = 'test';
const origin = 'https://shop.example.test';
process.env.APP_URL = origin + '/';
const forwarded = { 'X-Forwarded-Host': 'untrusted.example', 'X-Forwarded-Proto': 'http' };
const TEST_MONGO_URI =
  process.env.MONGODB_TEST_URI_SEO ?? 'mongodb://127.0.0.1:27017/drdo_vn_test_seo';

let server: Server;
let baseUrl: string;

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

  const [activeCat, inactiveCat] = await CategoryModel.create([
    {
      name: 'Sữa rửa mặt',
      slug: 'sua-rua-mat',
      isActive: true,
      isDeleted: false,
    },
    {
      name: 'Danh mục ẩn',
      slug: 'danh-muc-an',
      isActive: false,
      isDeleted: false,
    },
  ]);

  const [activeBrand, inactiveBrand] = await BrandModel.create([
    {
      name: 'La Roche-Posay',
      slug: 'la-roche-posay',
      isActive: true,
      isDeleted: false,
    },
    {
      name: 'Brand Ẩn',
      slug: 'brand-an',
      isActive: false,
      isDeleted: false,
    },
  ]);

  await ProductModel.create([
    {
      name: 'Gel rửa mặt "Effaclar" & <Chăm sóc>',
      slug: 'gel-rua-mat-effaclar',
      sku: 'SEO-VIS-01',
      shortDescription: 'Làm sạch <script>alert(1)</script> dịu nhẹ & an toàn',
      price: 335000,
      salePrice: 289000,
      images: [{ url: '/images/products/effaclar.webp', alt: 'Effaclar', isPrimary: true }],
      category: activeCat._id,
      brand: activeBrand._id,
      variants: [
        {
          sku: 'SEO-VIS-01-V1',
          label: '200ml',
          price: 335000,
          salePrice: 289000,
          stockOnHand: 10,
          stockReserved: 0,
          isActive: true,
        },
      ],
      isActive: true,
      isDeleted: false,
    },
    {
      name: 'Sản phẩm ngưng bán',
      slug: 'inactive-product',
      sku: 'SEO-INACT-01',
      price: 200000,
      category: activeCat._id,
      brand: activeBrand._id,
      variants: [
        {
          sku: 'SEO-INACT-01-V1',
          label: '100ml',
          price: 200000,
          stockOnHand: 5,
          stockReserved: 0,
          isActive: true,
        },
      ],
      isActive: false,
      isDeleted: false,
    },
    {
      name: 'Sản phẩm đã xóa',
      slug: 'deleted-product',
      sku: 'SEO-DEL-01',
      price: 200000,
      category: activeCat._id,
      brand: activeBrand._id,
      variants: [
        {
          sku: 'SEO-DEL-01-V1',
          label: '100ml',
          price: 200000,
          stockOnHand: 5,
          stockReserved: 0,
          isActive: true,
        },
      ],
      isActive: true,
      isDeleted: true,
    },
    {
      name: 'Sản phẩm không có variant active',
      slug: 'no-active-variant-product',
      sku: 'SEO-NOVAR-01',
      price: 200000,
      category: inactiveCat._id,
      brand: inactiveBrand._id,
      variants: [
        {
          sku: 'SEO-NOVAR-01-V1',
          label: '100ml',
          price: 200000,
          stockOnHand: 5,
          stockReserved: 0,
          isActive: false,
        },
      ],
      isActive: true,
      isDeleted: false,
    },
  ]);

  const app = createApp();
  server = app.listen(0);
  const address = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
  const mongoose = await import('mongoose');
  await mongoose.default.disconnect();
});

test('GET /robots.txt returns valid robots directives and sitemap URL', async () => {
  const res = await fetch(`${baseUrl}/robots.txt`, { headers: forwarded });
  assert.equal(res.status, 200);
  const contentType = res.headers.get('content-type') ?? '';
  assert.match(contentType, /^text\/plain/i);

  const body = await res.text();
  assert.match(body, /Allow:\s*\//);
  assert.match(body, /Disallow:\s*\/admin\//);
  assert.match(body, /Disallow:\s*\/account\//);
  assert.match(body, /Disallow:\s*\/checkout/);
  assert.ok(body.includes(`Sitemap: ${origin}/sitemap.xml`));
});

test('GET /sitemap.xml returns valid XML with active categories/brands and VISIBLE products only', async () => {
  const res = await fetch(`${baseUrl}/sitemap.xml`, { headers: forwarded });
  assert.equal(res.status, 200);
  const contentType = res.headers.get('content-type') ?? '';
  assert.match(contentType, /^application\/xml/i);

  const xml = await res.text();
  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(xml, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);

  // Included
  assert.ok(xml.includes(`<loc>${origin}/</loc>`));
  assert.ok(xml.includes(`<loc>${origin}/products</loc>`));
  assert.ok(xml.includes(`<loc>${origin}/products?category=sua-rua-mat</loc>`));
  assert.ok(xml.includes(`<loc>${origin}/products?brand=la-roche-posay</loc>`));
  assert.ok(xml.includes(`<loc>${origin}/products/gel-rua-mat-effaclar</loc>`));
  assert.match(xml, /<lastmod>\d{4}-\d{2}-\d{2}T/);

  // Excluded
  assert.ok(!xml.includes('danh-muc-an'));
  assert.ok(!xml.includes('brand-an'));
  assert.ok(!xml.includes('inactive-product'));
  assert.ok(!xml.includes('deleted-product'));
  assert.ok(!xml.includes('no-active-variant-product'));
});

test('GET /products/:slug injects escaped OG HTML for Facebook and Zalo bots', async () => {
  for (const ua of ['facebookexternalhit/1.1', 'Zalo']) {
    const res = await fetch(`${baseUrl}/products/gel-rua-mat-effaclar`, {
      headers: { ...forwarded, 'User-Agent': ua },
    });
    assert.equal(res.status, 200);
    const contentType = res.headers.get('content-type') ?? '';
    assert.match(contentType, /^text\/html/i);

    const html = await res.text();
    assert.match(html, /<title>Gel rửa mặt &quot;Effaclar&quot; &amp; &lt;Chăm sóc&gt; — DRDO<\/title>/);
    assert.match(html, /<meta name="description" content="Làm sạch &lt;script&gt;alert\(1\)&lt;\/script&gt; dịu nhẹ &amp; an toàn" \/>/);
    assert.match(html, /<meta property="og:title" content="Gel rửa mặt &quot;Effaclar&quot; &amp; &lt;Chăm sóc&gt; — DRDO" \/>/);
    assert.match(html, /<meta property="og:description" content="Làm sạch &lt;script&gt;alert\(1\)&lt;\/script&gt; dịu nhẹ &amp; an toàn" \/>/);
    assert.ok(html.includes(`<meta property="og:image" content="${origin}/images/products/effaclar.webp" />`));
    assert.ok(html.includes(`<meta property="og:url" content="${origin}/products/gel-rua-mat-effaclar" />`));
    assert.ok(html.includes('<meta property="og:type" content="product" />'));
    assert.ok(html.includes(`<link rel="canonical" href="${origin}/products/gel-rua-mat-effaclar" />`));
    assert.ok(!html.includes('<script>alert(1)</script>'));
  }
});

test('GET /products/:slug returns 404 to bot for hidden or missing products', async () => {
  for (const slug of ['inactive-product', 'deleted-product', 'no-active-variant-product', 'non-existent']) {
    const res = await fetch(`${baseUrl}/products/${slug}`, {
      headers: { 'User-Agent': 'facebookexternalhit/1.1' },
    });
    assert.equal(res.status, 404);
  }
});

test('GET /products/:slug passes through for regular browser User-Agent', async () => {
  const res = await fetch(`${baseUrl}/products/gel-rua-mat-effaclar`, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
    },
  });
  // In API-only Express app, next() falls through to notFoundHandler (404 JSON), not bot OG HTML.
  assert.equal(res.status, 404);
  const contentType = res.headers.get('content-type') ?? '';
  assert.match(contentType, /^application\/json/i);
});
