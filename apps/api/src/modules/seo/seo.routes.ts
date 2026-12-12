import { Router, type Request } from 'express';
import { env } from '../../config/env.js';
import { BrandModel } from '../../models/Brand.js';
import { CategoryModel } from '../../models/Category.js';
import { ProductModel } from '../../models/Product.js';
import { VISIBLE } from '../catalog/catalog.service.js';

const SOCIAL_BOT_UA_RE =
  /facebookexternalhit|facebot|zalo|twitterbot|linkedinbot|slackbot|telegrambot|whatsapp|discordbot/i;

const FALLBACK_OG_IMAGE = '/brand/proposals/01-botanical-editorial/logo-mark.png';

function escapeXmlOrHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveOrigin(req: Request): string {
  const rawHost = req.get('x-forwarded-host') || req.get('host');
  const host = rawHost ? rawHost.split(',')[0].trim() : '';
  if (host) {
    const protoHeader = req.get('x-forwarded-proto');
    const proto = protoHeader ? protoHeader.split(',')[0].trim() : req.protocol || 'http';
    return `${proto}://${host}`;
  }
  return env.appUrl.replace(/\/+$/, '');
}

function toAbsoluteUrl(origin: string, pathOrUrl: string): string {
  if (/^https?:\/\//i.test(pathOrUrl)) {
    return pathOrUrl;
  }
  const normalized = pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`;
  return `${origin}${normalized}`;
}

export const seoRouter = Router();

seoRouter.get('/robots.txt', (req, res) => {
  const origin = resolveOrigin(req);
  const content = [
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin/',
    'Disallow: /account/',
    'Disallow: /checkout',
    `Sitemap: ${origin}/sitemap.xml`,
    '',
  ].join('\n');

  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.status(200).send(content);
});

seoRouter.get('/sitemap.xml', async (req, res, next) => {
  try {
    const origin = resolveOrigin(req);
    const [categories, brands, products] = await Promise.all([
      CategoryModel.find({ isActive: true, isDeleted: false }).select('slug updatedAt').lean().exec(),
      BrandModel.find({ isActive: true, isDeleted: false }).select('slug updatedAt').lean().exec(),
      ProductModel.find(VISIBLE).select('slug updatedAt').lean().exec(),
    ]);

    const urls: Array<{ loc: string; lastmod?: string }> = [
      { loc: `${origin}/` },
      { loc: `${origin}/products` },
      ...categories.map((cat) => ({
        loc: `${origin}/products?category=${encodeURIComponent(cat.slug)}`,
        lastmod: cat.updatedAt ? new Date(cat.updatedAt).toISOString() : undefined,
      })),
      ...brands.map((brand) => ({
        loc: `${origin}/products?brand=${encodeURIComponent(brand.slug)}`,
        lastmod: brand.updatedAt ? new Date(brand.updatedAt).toISOString() : undefined,
      })),
      ...products.map((product) => ({
        loc: `${origin}/products/${encodeURIComponent(product.slug)}`,
        lastmod: product.updatedAt ? new Date(product.updatedAt).toISOString() : undefined,
      })),
    ];

    const urlEntries = urls
      .map((entry) => {
        const lastmod = entry.lastmod ? `<lastmod>${escapeXmlOrHtml(entry.lastmod)}</lastmod>` : '';
        return `  <url><loc>${escapeXmlOrHtml(entry.loc)}</loc>${lastmod}</url>`;
      })
      .join('\n');

    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      urlEntries,
      '</urlset>',
      '',
    ].join('\n');

    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.status(200).send(xml);
  } catch (err) {
    next(err);
  }
});

seoRouter.get('/products/:slug', async (req, res, next) => {
  try {
    const userAgent = req.get('user-agent') ?? '';
    if (!SOCIAL_BOT_UA_RE.test(userAgent)) {
      return next();
    }

    const slug = String(req.params.slug ?? '').trim().toLowerCase();
    const product = await ProductModel.findOne({ slug, ...VISIBLE })
      .select('name slug shortDescription description images effectivePrice price')
      .lean()
      .exec();

    if (!product) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.status(404).send(
        '<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Không tìm thấy sản phẩm — DRDO</title></head><body><h1>404 - Không tìm thấy sản phẩm</h1></body></html>',
      );
      return;
    }

    const origin = resolveOrigin(req);
    const title = `${product.name} — DRDO`;
    const rawDescription =
      product.shortDescription?.trim() ||
      product.description?.trim() ||
      `${product.name} chính hãng tại DRDO.`;
    const description = rawDescription.replace(/\s+/g, ' ').slice(0, 200);
    const primaryImage =
      product.images?.find((img) => img.isPrimary)?.url ||
      product.images?.[0]?.url ||
      FALLBACK_OG_IMAGE;
    const ogImage = toAbsoluteUrl(origin, primaryImage);
    const canonicalUrl = `${origin}/products/${encodeURIComponent(product.slug)}`;
    const priceAmount = String(product.effectivePrice ?? product.price ?? 0);

    const html = [
      '<!doctype html>',
      '<html lang="vi">',
      '<head>',
      '  <meta charset="UTF-8" />',
      `  <title>${escapeXmlOrHtml(title)}</title>`,
      `  <meta name="description" content="${escapeXmlOrHtml(description)}" />`,
      `  <link rel="canonical" href="${escapeXmlOrHtml(canonicalUrl)}" />`,
      `  <meta property="og:title" content="${escapeXmlOrHtml(title)}" />`,
      `  <meta property="og:description" content="${escapeXmlOrHtml(description)}" />`,
      `  <meta property="og:image" content="${escapeXmlOrHtml(ogImage)}" />`,
      `  <meta property="og:url" content="${escapeXmlOrHtml(canonicalUrl)}" />`,
      '  <meta property="og:type" content="product" />',
      `  <meta property="product:price:amount" content="${escapeXmlOrHtml(priceAmount)}" />`,
      '  <meta property="product:price:currency" content="VND" />',
      '</head>',
      '<body>',
      `  <h1>${escapeXmlOrHtml(product.name)}</h1>`,
      `  <p>${escapeXmlOrHtml(description)}</p>`,
      '</body>',
      '</html>',
    ].join('\n');

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.status(200).send(html);
  } catch (err) {
    next(err);
  }
});
