import type { FilterQuery } from 'mongoose';
import { BrandModel } from '../../models/Brand.js';
import { CategoryModel } from '../../models/Category.js';
import { ProductModel, type Product } from '../../models/Product.js';
import { ApiError } from '../../utils/apiError.js';
import { buildPageMeta, skipForPage, type PageMeta } from '../../utils/pagination.js';
import { slugify } from '../../utils/slug.js';
import {
  toBrandDto,
  toCategoryDto,
  toProductDetailDto,
  toProductListItemDto,
  type BrandDto,
  type CategoryDto,
  type ProductDetailDto,
  type ProductListItemDto,
} from './catalog.dto.js';
import type { ProductListQuery, ProductSort } from './product.query.js';

export const VISIBLE: FilterQuery<Product> = {
  isActive: true,
  isDeleted: false,
  variants: { $elemMatch: { isActive: true } },
};

const SKIN_TYPE_ALIASES: Record<string, string[]> = {
  oily: ['oily', 'Da dầu'],
  dry: ['dry', 'Da khô', 'Da rất khô'],
  combination: ['combination', 'Da hỗn hợp'],
  sensitive: ['sensitive', 'Da nhạy cảm', 'Da kích ứng'],
  normal: ['normal', 'Da thường'],
  acne: ['acne', 'Da mụn'],
  all: ['all', 'Mọi loại da'],
};

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const SORT_SPECS: Record<ProductSort, Record<string, 1 | -1>> = {
  newest: { createdAt: -1 },
  price_asc: { effectivePrice: 1 },
  price_desc: { effectivePrice: -1 },
  popular: { soldCount: -1, ratingAverage: -1 },
};

export async function listCategories(): Promise<CategoryDto[]> {
  const categories = await CategoryModel.find({ isActive: true, isDeleted: false })
    .sort({ displayOrder: 1, name: 1 })
    .exec();
  return categories.map(toCategoryDto);
}

export async function listBrands(): Promise<BrandDto[]> {
  const brands = await BrandModel.find({ isActive: true, isDeleted: false })
    .sort({ displayOrder: 1, name: 1 })
    .exec();
  return brands.map(toBrandDto);
}

async function resolveCategoryIds(slugs: string[]): Promise<string[]> {
  const docs = await CategoryModel.find({ slug: { $in: slugs }, isDeleted: false }).select('_id').exec();
  return docs.map((doc) => String(doc._id));
}

async function resolveBrandIds(slugs: string[]): Promise<string[]> {
  const docs = await BrandModel.find({ slug: { $in: slugs }, isDeleted: false }).select('_id').exec();
  return docs.map((doc) => String(doc._id));
}

async function buildProductFilter(query: ProductListQuery): Promise<FilterQuery<Product>> {
  const filter: FilterQuery<Product> = { ...VISIBLE };
  const andConditions: FilterQuery<Product>[] = [];

  if (query.q) {
    const keyword = new RegExp(escapeRegex(query.q), 'i');
    const orConditions: FilterQuery<Product>[] = [
      { name: keyword },
      { shortDescription: keyword },
      { sku: keyword },
      { 'variants.sku': keyword },
      { ingredients: keyword },
    ];
    const slugPart = slugify(query.q);
    if (slugPart) {
      orConditions.push({ slug: new RegExp(slugPart, 'i') });
    }
    filter.$or = orConditions;
  }

  if (query.category?.length) {
    filter.category = { $in: await resolveCategoryIds(query.category) };
  }

  if (query.brand?.length) {
    filter.brand = { $in: await resolveBrandIds(query.brand) };
  }

  if (query.skinTypes?.length) {
    const expanded = new Set<string>();
    for (const term of query.skinTypes) {
      for (const alias of SKIN_TYPE_ALIASES[term] ?? [term]) {
        expanded.add(alias);
      }
    }
    const skinTypeRegexes = Array.from(expanded).map((val) => new RegExp(`^${escapeRegex(val)}$`, 'i'));
    filter.skinTypes = { $in: skinTypeRegexes };
  }

  if (query.minPrice !== undefined || query.maxPrice !== undefined) {
    const price: Record<string, number> = {};
    if (query.minPrice !== undefined) price.$gte = query.minPrice;
    if (query.maxPrice !== undefined) price.$lte = query.maxPrice;
    andConditions.push({ variants: { $elemMatch: { isActive: true, effectivePrice: price } } });
  }

  const effectiveAvailability =
    query.inStock === 'true' ? 'in_stock' : query.inStock === 'false' ? 'out_of_stock' : query.availability;

  if (effectiveAvailability === 'in_stock') {
    andConditions.push({ variants: { $elemMatch: { isActive: true, availableStock: { $gt: 0 } } } });
  } else if (effectiveAvailability === 'out_of_stock') {
    andConditions.push({ variants: { $not: { $elemMatch: { isActive: true, availableStock: { $gt: 0 } } } } });
  }

  if (andConditions.length > 0) {
    filter.$and = andConditions;
  }

  return filter;
}

export async function listProducts(
  query: ProductListQuery,
): Promise<{ items: ProductListItemDto[]; meta: PageMeta }> {
  if (query.minPrice !== undefined && query.maxPrice !== undefined && query.minPrice > query.maxPrice) {
    throw ApiError.badRequest('minPrice không được lớn hơn maxPrice');
  }

  const filter = await buildProductFilter(query);
  const skip = skipForPage(query.page, query.limit);

  const [products, total] = await Promise.all([
    ProductModel.find(filter)
      .sort(SORT_SPECS[query.sort])
      .skip(skip)
      .limit(query.limit)
      .populate('category')
      .populate('brand')
      .exec(),
    ProductModel.countDocuments(filter).exec(),
  ]);

  return { items: products.map(toProductListItemDto), meta: buildPageMeta(query.page, query.limit, total) };
}

export async function getProductBySlug(slug: string): Promise<ProductDetailDto> {
  const product = await ProductModel.findOne({ slug: slug.toLowerCase(), ...VISIBLE })
    .populate('category')
    .populate('brand')
    .exec();

  if (!product) {
    throw ApiError.notFound('Không tìm thấy sản phẩm');
  }

  return toProductDetailDto(product);
}

export async function listRelatedProducts(slug: string, limit = 4): Promise<ProductListItemDto[]> {
  const product = await ProductModel.findOne({ slug: slug.toLowerCase(), ...VISIBLE }).exec();
  if (!product) {
    throw ApiError.notFound('Không tìm thấy sản phẩm');
  }

  const related = await ProductModel.find({
    ...VISIBLE,
    _id: { $ne: product._id },
    $or: [{ category: product.category }, { brand: product.brand }],
  })
    .sort({ soldCount: -1 })
    .limit(limit)
    .populate('category')
    .populate('brand')
    .exec();

  return related.map(toProductListItemDto);
}

export async function listFeaturedProducts(limit = 8): Promise<{
  bestSellers: ProductListItemDto[];
  newArrivals: ProductListItemDto[];
  onSale: ProductListItemDto[];
}> {
  const [bestSellers, newArrivals, onSale] = await Promise.all([
    ProductModel.find(VISIBLE).sort({ soldCount: -1 }).limit(limit).populate('category').populate('brand').exec(),
    ProductModel.find(VISIBLE).sort({ createdAt: -1 }).limit(limit).populate('category').populate('brand').exec(),
    ProductModel.find({ ...VISIBLE, $expr: { $lt: ['$effectivePrice', '$price'] } })
      .sort({ createdAt: -1 })
      .limit(limit)
      .populate('category')
      .populate('brand')
      .exec(),
  ]);

  return {
    bestSellers: bestSellers.map(toProductListItemDto),
    newArrivals: newArrivals.map(toProductListItemDto),
    onSale: onSale.map(toProductListItemDto),
  };
}
