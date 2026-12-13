import { withMongoTransaction } from '../../db/withMongoTransaction.js';
import path from 'node:path';
import { Types, type ClientSession } from 'mongoose';
import { z } from 'zod';
import { BrandModel } from '../../models/Brand.js';
import { CategoryModel } from '../../models/Category.js';
import { ProductModel, type ProductDocument } from '../../models/Product.js';
import { ApiError } from '../../utils/apiError.js';
import {
  buildPageMeta,
  paginationQuerySchema,
  skipForPage,
  type PageMeta,
} from '../../utils/pagination.js';
import { slugify } from '../../utils/slug.js';
import { storageService } from '../../utils/uploads.js';
import { parseInput } from '../../utils/validate.js';
import { recordAudit, type AuditActorInput } from '../audit/audit.service.js';
import { toAdminProductDto, type AdminProductDto } from './admin.dto.js';
import { MAX_PRODUCT_IMAGES } from './uploads.middleware.js';

/**
 * Story 5.2 — admin product management. Write paths go through the same
 * models as the storefront so `isActive`/`isDeleted` changes show up in
 * public browsing immediately (FR-03.6), and historical orders are never
 * touched — they resolve their own item snapshots.
 */

const objectIdSchema = z
  .string()
  .refine((value) => Types.ObjectId.isValid(value), { message: 'ID không hợp lệ' });

const moneyField = z.number().finite().min(0).max(1_000_000_000);
const stockField = z.number().int().min(0).max(1_000_000);
const stringList = z.array(z.string().trim().min(1).max(200)).max(30);

const variantInputSchema = z.object({
  id: objectIdSchema.optional(),
  sku: z.string().trim().min(1, 'Vui lòng nhập SKU biến thể').max(64),
  label: z.string().trim().min(1, 'Vui lòng nhập tên phân loại').max(80),
  price: moneyField,
  salePrice: moneyField.nullable().optional(),
  stockOnHand: stockField.default(0),
  lowStockThreshold: z.number().int().min(0).max(100_000).default(5),
  imageUrl: z.string().trim().max(500).default(''),
  isActive: z.boolean().default(true),
  displayOrder: z.number().int().min(0).max(10_000).optional(),
});

const productCreateSchema = z.object({
  name: z.string().trim().min(1, 'Vui lòng nhập tên sản phẩm').max(200),
  slug: z.string().trim().min(1).max(200).optional(),
  sku: z.string().trim().min(1, 'Vui lòng nhập SKU').max(64).optional(),
  shortDescription: z.string().trim().max(500).default(''),
  description: z.string().max(20_000).default(''),
  ingredients: z.string().max(20_000).default(''),
  benefits: stringList.max(30).default([]),
  usageInstructions: z.string().max(20_000).default(''),
  volume: z.string().trim().max(60).default(''),
  skinTypes: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  price: moneyField.optional(),
  salePrice: moneyField.nullable().optional(),
  stockOnHand: stockField.default(0),
  lowStockThreshold: z.number().int().min(0).max(100_000).default(5),
  variants: z
    .array(variantInputSchema)
    .min(1, 'Sản phẩm phải có ít nhất 1 biến thể')
    .max(50)
    .optional(),
  category: objectIdSchema,
  brand: objectIdSchema,
  isActive: z.boolean().default(true),
});

const productUpdateSchema = productCreateSchema.partial();

const adminProductListQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(120).optional(),
  status: z.enum(['all', 'active', 'inactive', 'deleted']).default('all'),
});

async function findProduct(id: string, session: ClientSession | null = null): Promise<ProductDocument> {
  if (!Types.ObjectId.isValid(id)) {
    throw ApiError.badRequest('ID sản phẩm không hợp lệ');
  }
  const product = await ProductModel.findById(id).session(session);
  if (!product) {
    throw ApiError.notFound('Không tìm thấy sản phẩm');
  }
  await product.populate({ path: 'category', options: { session } });
  await product.populate({ path: 'brand', options: { session } });
  return product;
}

async function assertCategory(id: string, session: ClientSession): Promise<void> {
  const category = await CategoryModel.updateOne(
    { _id: id, isDeleted: false }, { $inc: { __v: 1 } }, { session, timestamps: false },
  );
  if (!category.matchedCount) {
    throw new ApiError(400, 'INVALID_CATEGORY', 'Danh mục không hợp lệ');
  }
}

async function assertBrand(id: string, session: ClientSession): Promise<void> {
  const brand = await BrandModel.updateOne(
    { _id: id, isDeleted: false }, { $inc: { __v: 1 } }, { session, timestamps: false },
  );
  if (!brand.matchedCount) {
    throw new ApiError(400, 'INVALID_BRAND', 'Thương hiệu không hợp lệ');
  }
}

async function assertUniqueSlug(slug: string, session: ClientSession, excludeId?: string): Promise<void> {
  if (slug === 'featured') {
    throw new ApiError(400, 'RESERVED_SLUG', 'Slug "featured" dành riêng cho danh sách sản phẩm nổi bật');
  }
  const taken = await ProductModel.exists({ slug, ...(excludeId ? { _id: { $ne: excludeId } } : {}) }).session(session);
  if (taken) {
    throw new ApiError(409, 'SLUG_TAKEN', 'Slug đã được sử dụng');
  }
}

async function assertUniqueSku(list: string[], session: ClientSession, excludeId?: string): Promise<void> {
  if (list.length === 0) return;

  const seen = new Set<string>();
  for (const sku of list) {
    if (seen.has(sku)) {
      throw new ApiError(409, 'SKU_TAKEN', `SKU ${sku} bị trùng lặp trong cùng sản phẩm`);
    }
    seen.add(sku);
  }

  const taken = await ProductModel.exists({
    $or: [{ sku: { $in: list } }, { 'variants.sku': { $in: list } }],
    ...(excludeId ? { _id: { $ne: excludeId } } : {}),
  }).session(session);
  if (taken) {
    throw new ApiError(409, 'SKU_TAKEN', 'SKU đã được sử dụng');
  }
}

export async function listAdminProducts(
  query: unknown,
): Promise<{ items: AdminProductDto[]; meta: PageMeta }> {
  const { page, limit, q, status } = parseInput(
    adminProductListQuerySchema,
    query,
    'Tham số truy vấn không hợp lệ',
  );

  const filter: Record<string, unknown> = {};
  if (status === 'active') {
    filter.isActive = true;
    filter.isDeleted = false;
  } else if (status === 'inactive') {
    filter.isActive = false;
    filter.isDeleted = false;
  } else if (status === 'deleted') {
    filter.isDeleted = true;
  }
  if (q) {
    const keyword = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [
      { name: keyword },
      { sku: keyword },
      { slug: keyword },
      { 'variants.sku': keyword },
    ];
  }

  const [products, total] = await Promise.all([
    ProductModel.find(filter)
      .sort({ createdAt: -1 })
      .skip(skipForPage(page, limit))
      .limit(limit)
      .populate('category')
      .populate('brand')
      .exec(),
    ProductModel.countDocuments(filter).exec(),
  ]);

  return { items: products.map(toAdminProductDto), meta: buildPageMeta(page, limit, total) };
}

export async function getAdminProduct(id: string): Promise<AdminProductDto> {
  return toAdminProductDto(await findProduct(id));
}

export async function createAdminProduct(
  input: unknown,
  actor: AuditActorInput,
): Promise<AdminProductDto> {
  const data = parseInput(productCreateSchema, input);
  const slug = slugify(data.slug ?? data.name);

  let normalizedVariants: Array<{
    sku: string;
    label: string;
    price: number;
    salePrice: number | null;
    stockOnHand: number;
    stockReserved: number;
    lowStockThreshold: number;
    imageUrl: string;
    isActive: boolean;
    displayOrder: number;
  }>;

  if (data.variants) {
    if (data.variants.some((variant) => variant.id)) {
      throw ApiError.conflict('Biến thể mới không được chỉ định ID');
    }
    normalizedVariants = data.variants.map((variant, index) => ({
      sku: variant.sku.toUpperCase(),
      label: variant.label,
      price: variant.price,
      salePrice: variant.salePrice ?? null,
      stockOnHand: variant.stockOnHand,
      stockReserved: 0,
      lowStockThreshold: variant.lowStockThreshold,
      imageUrl: variant.imageUrl,
      isActive: variant.isActive,
      displayOrder: variant.displayOrder ?? index,
    }));
  } else {
    if (!data.sku || data.price === undefined) {
      throw new ApiError(
        400,
        'VALIDATION_ERROR',
        'Vui lòng cung cấp danh sách biến thể hoặc SKU và giá sản phẩm',
      );
    }
    normalizedVariants = [
      {
        sku: data.sku.toUpperCase(),
        label: data.volume || 'Mặc định',
        price: data.price,
        salePrice: data.salePrice ?? null,
        stockOnHand: data.stockOnHand,
        stockReserved: 0,
        lowStockThreshold: data.lowStockThreshold,
        imageUrl: '',
        isActive: true,
        displayOrder: 0,
      },
    ];
  }

  const variantSkus = normalizedVariants.map((variant) => variant.sku);

  const id = await withMongoTransaction(async (session) => {
    await assertUniqueSlug(slug, session);
    await assertUniqueSku(variantSkus, session);
    await assertCategory(data.category, session);
    await assertBrand(data.brand, session);

    const product = new ProductModel({
      ...data,
      slug,
      sku: normalizedVariants[0].sku,
      price: normalizedVariants[0].price,
      salePrice: normalizedVariants[0].salePrice,
      stockOnHand: normalizedVariants[0].stockOnHand,
      lowStockThreshold: normalizedVariants[0].lowStockThreshold,
      variants: normalizedVariants,
      images: [],
    });
    await product.save({ session });

    await recordAudit({
      actor,
      action: 'product.create',
      entityType: 'product',
      entityId: product._id,
      nextValue: {
        name: product.name,
        slug: product.slug,
        sku: product.sku,
        price: product.price,
        variantsCount: product.variants.length,
      },
    }, session);
    return String(product._id);
  });
  return getAdminProduct(id);
}

const UPDATABLE_FIELDS = [
  'name',
  'shortDescription',
  'description',
  'ingredients',
  'benefits',
  'usageInstructions',
  'volume',
  'skinTypes',
  'price',
  'salePrice',
  'stockOnHand',
  'lowStockThreshold',
  'isActive',
] as const;

export async function updateAdminProduct(
  id: string,
  input: unknown,
  actor: AuditActorInput,
): Promise<AdminProductDto> {
  const data = parseInput(productUpdateSchema, input);
  return withMongoTransaction((session) => updateProduct(id, data, actor, session));
}

async function updateProduct(
  id: string,
  data: z.infer<typeof productUpdateSchema>,
  actor: AuditActorInput,
  session: ClientSession,
): Promise<AdminProductDto> {
  const product = await findProduct(id, session);
  if (product.isDeleted) {
    throw new ApiError(409, 'PRODUCT_DELETED', 'Sản phẩm đã bị xóa');
  }

  const previousValue: Record<string, unknown> = {};
  const nextValue: Record<string, unknown> = {};

  for (const field of UPDATABLE_FIELDS) {
    if (data[field] === undefined) continue;
    if (product.variants.length > 1 && (field === 'price' || field === 'salePrice' || field === 'stockOnHand')) {
      continue;
    }
    const next = data[field];
    const prev = product[field];
    if (JSON.stringify(prev) !== JSON.stringify(next)) {
      previousValue[field] = prev;
      nextValue[field] = next;
    }
  }

  // Slug only changes when explicitly provided — renaming a product never
  // silently changes its storefront URL.
  if (data.slug !== undefined) {
    const slug = slugify(data.slug);
    if (slug !== product.slug) {
      await assertUniqueSlug(slug, session, String(product._id));
      previousValue.slug = product.slug;
      nextValue.slug = slug;
      product.slug = slug;
    }
  }
  if (data.variants !== undefined) {
    const existingById = new Map(product.variants.map((v) => [String(v._id), v]));
    const existingBySku = new Map(product.variants.map((v) => [v.sku, v]));
    const ids = new Set<string>();
    const nextVariants = data.variants.map((variant, index) => {
      const normalizedSku = variant.sku.toUpperCase();
      const bySku = existingBySku.get(normalizedSku);
      const matched = variant.id ? existingById.get(variant.id.toLowerCase()) : bySku;
      if (variant.id && !matched) throw ApiError.conflict('ID biến thể không thuộc sản phẩm');
      const _id = matched?._id ?? new Types.ObjectId();
      if (ids.has(String(_id))) throw ApiError.conflict('ID biến thể bị trùng');
      ids.add(String(_id));
      if (bySku && bySku.stockReserved > 0 && bySku !== matched) {
        throw ApiError.conflict('Không thể đổi ID biến thể đang giữ hàng');
      }
      return {
        _id,
        sku: normalizedSku,
        label: variant.label,
        price: variant.price,
        salePrice: variant.salePrice ?? null,
        stockOnHand: variant.stockOnHand,
        stockReserved: matched?.stockReserved ?? 0,
        lowStockThreshold: variant.lowStockThreshold,
        imageUrl: variant.imageUrl,
        isActive: variant.isActive,
        displayOrder: variant.displayOrder ?? index,
      };
    });

    // Inventory writes touch this same document. A concurrent reservation
    // forces a transaction retry and a fresh check before replacing the array.
    if (product.variants.some((v) => v.stockReserved > 0 && !ids.has(String(v._id)))) {
      throw ApiError.conflict('Không thể xóa biến thể đang giữ hàng');
    }
    await assertUniqueSku(
      nextVariants.map((variant) => variant.sku),
      session,
      String(product._id),
    );

    previousValue.variants = (product.variants ?? []).map((variant) => ({
      sku: variant.sku,
      label: variant.label,
      price: variant.price,
      salePrice: variant.salePrice,
      stockOnHand: variant.stockOnHand,
      isActive: variant.isActive,
    }));
    nextValue.variants = nextVariants.map((variant) => ({
      sku: variant.sku,
      label: variant.label,
      price: variant.price,
      salePrice: variant.salePrice,
      stockOnHand: variant.stockOnHand,
      isActive: variant.isActive,
    }));
    product.set('variants', nextVariants);
  } else {
    if (data.sku !== undefined) {
      const sku = data.sku.toUpperCase();
      if (sku !== product.sku) {
        const skus = [sku, ...product.variants.slice(1).map(variant => variant.sku)];
        await assertUniqueSku(skus, session, String(product._id));
        previousValue.sku = product.sku;
        nextValue.sku = sku;
        product.sku = sku;
        if (product.variants?.[0]) {
          product.variants[0].sku = sku;
        }
      }
    }
    if (product.variants.length === 1) {
      if (data.price !== undefined) product.variants[0].price = data.price;
      if (data.salePrice !== undefined) product.variants[0].salePrice = data.salePrice ?? null;
      if (data.stockOnHand !== undefined) product.variants[0].stockOnHand = data.stockOnHand;
    }
    if (product.variants[0] && data.lowStockThreshold !== undefined) {
      product.variants[0].lowStockThreshold = data.lowStockThreshold;
    }
  }
  if (data.category !== undefined && String(product.category?._id ?? product.category) !== data.category) {
    await assertCategory(data.category, session);
    previousValue.category = String(product.category?._id ?? product.category);
    nextValue.category = data.category;
    product.category = new Types.ObjectId(data.category);
  }
  if (data.brand !== undefined && String(product.brand?._id ?? product.brand) !== data.brand) {
    await assertBrand(data.brand, session);
    previousValue.brand = String(product.brand?._id ?? product.brand);
    nextValue.brand = data.brand;
    product.brand = new Types.ObjectId(data.brand);
  }

  for (const field of UPDATABLE_FIELDS) {
    if (data[field] !== undefined && field in nextValue) {
      (product as unknown as Record<string, unknown>)[field] = data[field];
    }
  }

  if (Object.keys(nextValue).length === 0) {
    return toAdminProductDto(product);
  }

  await product.save({ session });

  const prevRest = { ...previousValue };
  const nextRest = { ...nextValue };
  delete prevRest.isActive;
  delete nextRest.isActive;

  if (previousValue.isActive !== undefined) {
    await recordAudit({
      actor,
      action: 'product.status_change',
      entityType: 'product',
      entityId: product._id,
      previousValue: { isActive: previousValue.isActive },
      nextValue: { isActive: nextValue.isActive },
    }, session);
  }
  if (Object.keys(nextRest).length > 0) {
    await recordAudit({
      actor,
      action: 'product.update',
      entityType: 'product',
      entityId: product._id,
      previousValue: prevRest,
      nextValue: nextRest,
    }, session);
  }

  return toAdminProductDto(await findProduct(id, session));
}

export async function deleteAdminProduct(
  id: string,
  actor: AuditActorInput,
): Promise<AdminProductDto> {
  const product = await findProduct(id);
  if (product.isDeleted) {
    throw new ApiError(409, 'PRODUCT_DELETED', 'Sản phẩm đã bị xóa');
  }

  const suffix = Date.now();
  const deletedVariants = (product.variants ?? []).map((variant) => ({
    ...(typeof (variant as { toObject?: () => Record<string, unknown> }).toObject === 'function'
      ? (variant as { toObject: () => Record<string, unknown> }).toObject()
      : variant),
    sku: `${variant.sku}--del-${suffix}`,
  }));

  await ProductModel.updateOne(
    { _id: product._id },
    {
      $set: {
        isDeleted: true,
        isActive: false,
        // Release the unique namespace so a replacement product can reuse it.
        slug: `${product.slug}--del-${suffix}`,
        sku: `${product.sku}--del-${suffix}`,
        variants: deletedVariants,
      },
    },
  ).exec();

  await recordAudit({
    actor,
    action: 'product.delete',
    entityType: 'product',
    entityId: product._id,
    previousValue: { isDeleted: false, slug: product.slug, sku: product.sku },
    nextValue: { isDeleted: true },
  });

  return getAdminProduct(id);
}

// ---------- Images (FR-12.6-12.9) ----------

function imageFileName(imageUrl: string): string {
  return path.basename(imageUrl);
}

function findImageIndex(product: ProductDocument, imageId: string): number {
  return product.images.findIndex(
    (image) => imageFileName(image.url) === imageId && path.basename(imageId) === imageId,
  );
}

async function persistImage(file: Express.Multer.File): Promise<string> {
  const saved = await storageService.saveImage('products', file);
  return saved.url;
}

export async function addProductImages(
  id: string,
  files: Express.Multer.File[] | undefined,
  alt: string | undefined,
  actor: AuditActorInput,
): Promise<AdminProductDto> {
  const product = await findProduct(id);
  if (product.isDeleted) {
    throw new ApiError(409, 'PRODUCT_DELETED', 'Sản phẩm đã bị xóa');
  }

  const uploads = files ?? [];
  if (uploads.length === 0) {
    throw new ApiError(400, 'INVALID_IMAGE_COUNT', 'Vui lòng chọn ít nhất một ảnh');
  }
  if (product.images.length + uploads.length > MAX_PRODUCT_IMAGES) {
    throw new ApiError(
      400,
      'IMAGE_LIMIT_EXCEEDED',
      `Sản phẩm chỉ hỗ trợ tối đa ${MAX_PRODUCT_IMAGES} ảnh`,
    );
  }

  const addedUrls: string[] = [];
  try {
    for (const file of uploads) {
      const url = await persistImage(file);
      addedUrls.push(url);
      product.images.push({
        url,
        alt: alt ?? product.name,
        isPrimary: product.images.length === 0,
      });
    }
    await product.save();
  } catch (error) {
    await Promise.all(addedUrls.map((url) => storageService.removeImage('products', url)));
    throw error;
  }

  await recordAudit({
    actor,
    action: 'product.image_add',
    entityType: 'product',
    entityId: product._id,
    nextValue: { added: addedUrls },
  });

  return toAdminProductDto(await product.populate(['category', 'brand']));
}

export async function replaceProductImage(
  id: string,
  imageId: string,
  file: Express.Multer.File | undefined,
  actor: AuditActorInput,
): Promise<AdminProductDto> {
  const product = await findProduct(id);
  const index = findImageIndex(product, imageId);
  if (index === -1) {
    throw ApiError.notFound('Không tìm thấy ảnh');
  }
  if (!file) {
    throw new ApiError(400, 'INVALID_IMAGE_COUNT', 'Vui lòng chọn một ảnh thay thế');
  }

  const previousUrl = product.images[index].url;
  product.images[index].url = await persistImage(file);
  await product.save();
  await storageService.removeImage('products', previousUrl);

  await recordAudit({
    actor,
    action: 'product.image_replace',
    entityType: 'product',
    entityId: product._id,
    previousValue: { url: previousUrl },
    nextValue: { url: product.images[index].url },
  });

  return toAdminProductDto(await product.populate(['category', 'brand']));
}

export async function deleteProductImage(
  id: string,
  imageId: string,
  actor: AuditActorInput,
): Promise<AdminProductDto> {
  const product = await findProduct(id);
  const index = findImageIndex(product, imageId);
  if (index === -1) {
    throw ApiError.notFound('Không tìm thấy ảnh');
  }

  const [removed] = product.images.splice(index, 1);
  if (removed.isPrimary && product.images.length > 0) {
    product.images[0].isPrimary = true;
  }
  await product.save();
  await storageService.removeImage('products', removed.url);

  await recordAudit({
    actor,
    action: 'product.image_remove',
    entityType: 'product',
    entityId: product._id,
    previousValue: { url: removed.url },
  });

  return toAdminProductDto(await product.populate(['category', 'brand']));
}
