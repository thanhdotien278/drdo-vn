import type { Types } from 'mongoose';
import type { BrandDocument } from '../../models/Brand.js';
import type { CategoryDocument } from '../../models/Category.js';
import type { ProductDocument } from '../../models/Product.js';

export interface CategoryDto {
  id: string;
  name: string;
  slug: string;
  description: string;
  imageUrl: string;
  displayOrder: number;
}

export interface BrandDto {
  id: string;
  name: string;
  slug: string;
  description: string;
  logoUrl: string;
  country: string;
}

export interface ProductListItemDto {
  id: string;
  name: string;
  slug: string;
  sku: string;
  shortDescription: string;
  price: number;
  salePrice: number | null;
  effectivePrice: number;
  minPrice: number;
  maxPrice: number;
  hasMultiplePrices: boolean;
  discountPercent: number;
  images: { url: string; alt: string; isPrimary: boolean }[];
  category: CategoryDto | null;
  brand: BrandDto | null;
  availableStock: number;
  inStock: boolean;
  ratingAverage: number;
  ratingCount: number;
  volume: string;
  skinTypes: string[];
}

export interface ProductVariantDto {
  id: string;
  sku: string;
  label: string;
  price: number;
  salePrice: number | null;
  effectivePrice: number;
  discountPercent: number;
  availableStock: number;
  inStock: boolean;
  imageUrl: string;
  isActive: boolean;
  displayOrder: number;
}

export interface ProductDetailDto extends ProductListItemDto {
  description: string;
  ingredients: string;
  benefits: string[];
  usageInstructions: string;
  variants: ProductVariantDto[];
}

function isPopulated<T>(value: unknown): value is T {
  return typeof value === 'object' && value !== null && '_id' in value && 'name' in value;
}

export function toCategoryDto(category: CategoryDocument): CategoryDto {
  return {
    id: String(category._id),
    name: category.name,
    slug: category.slug,
    description: category.description ?? '',
    imageUrl: category.imageUrl ?? '',
    displayOrder: category.displayOrder ?? 0,
  };
}

export function toBrandDto(brand: BrandDocument): BrandDto {
  return {
    id: String(brand._id),
    name: brand.name,
    slug: brand.slug,
    description: brand.description ?? '',
    logoUrl: brand.logoUrl ?? '',
    country: brand.country ?? '',
  };
}

function relation<TDoc, TDto>(
  value: Types.ObjectId | TDoc | null | undefined,
  map: (doc: TDoc) => TDto,
): TDto | null {
  return isPopulated<TDoc>(value) ? map(value) : null;
}

function computeEffectivePrice(price: number, salePrice: number | null | undefined): number {
  const normalizedSale = typeof salePrice === 'number' ? salePrice : null;
  return normalizedSale !== null && normalizedSale > 0 && normalizedSale < price ? normalizedSale : price;
}

function computeDiscountPercent(price: number, effectivePrice: number): number {
  return price > 0 && effectivePrice < price ? Math.round(((price - effectivePrice) / price) * 100) : 0;
}

function toProductVariantDto(variant: ProductDocument['variants'][number]): ProductVariantDto {
  const price = variant.price ?? 0;
  const salePrice = typeof variant.salePrice === 'number' ? variant.salePrice : null;
  const effectivePrice = computeEffectivePrice(price, salePrice);
  const availableStock = Math.max(0, (variant.stockOnHand ?? 0) - (variant.stockReserved ?? 0));
  return {
    id: String((variant as { _id?: Types.ObjectId })._id ?? ''),
    sku: variant.sku,
    label: variant.label,
    price,
    salePrice,
    effectivePrice,
    discountPercent: computeDiscountPercent(price, effectivePrice),
    availableStock,
    inStock: availableStock > 0,
    imageUrl: variant.imageUrl ?? '',
    isActive: variant.isActive !== false,
    displayOrder: variant.displayOrder ?? 0,
  };
}

export function toProductListItemDto(product: ProductDocument): ProductListItemDto {
  const activeVariants = (product.variants ?? [])
    .filter((variant) => variant.isActive !== false)
    .map(toProductVariantDto);

  let price: number;
  let salePrice: number | null;
  let effectivePrice: number;
  let minPrice: number;
  let maxPrice: number;
  let hasMultiplePrices = false;
  let availableStock: number;

  if (activeVariants.length > 0) {
    const computed = [...activeVariants].sort((a, b) => a.effectivePrice - b.effectivePrice);

    const representative = computed[0];
    price = representative.price;
    salePrice = representative.salePrice;
    effectivePrice = representative.effectivePrice;
    minPrice = computed[0].effectivePrice;
    maxPrice = computed[computed.length - 1].effectivePrice;
    hasMultiplePrices = minPrice < maxPrice;
    availableStock = computed.reduce((sum, variant) => sum + variant.availableStock, 0);
  } else {
    salePrice = typeof product.salePrice === 'number' ? product.salePrice : null;
    price = product.price;
    effectivePrice = computeEffectivePrice(price, salePrice);
    minPrice = effectivePrice;
    maxPrice = effectivePrice;
    availableStock = Math.max(0, product.stockOnHand - product.stockReserved);
  }

  return {
    id: String(product._id),
    name: product.name,
    slug: product.slug,
    sku: product.sku,
    shortDescription: product.shortDescription ?? '',
    price,
    salePrice,
    effectivePrice,
    minPrice,
    maxPrice,
    hasMultiplePrices,
    discountPercent: computeDiscountPercent(price, effectivePrice),
    images: product.images.map((image) => ({
      url: image.url,
      alt: image.alt ?? '',
      isPrimary: image.isPrimary ?? false,
    })),
    category: relation<CategoryDocument, CategoryDto>(product.category, toCategoryDto),
    brand: relation<BrandDocument, BrandDto>(product.brand, toBrandDto),
    availableStock,
    inStock: availableStock > 0,
    ratingAverage: product.ratingAverage ?? 0,
    ratingCount: product.ratingCount ?? 0,
    volume: product.volume ?? '',
    skinTypes: product.skinTypes ?? [],
  };
}

export function toProductDetailDto(product: ProductDocument): ProductDetailDto {
  const variants = (product.variants ?? [])
    .filter((variant) => variant.isActive !== false)
    .map(toProductVariantDto)
    .sort((a, b) => a.displayOrder - b.displayOrder);

  return {
    ...toProductListItemDto(product),
    description: product.description ?? '',
    ingredients: product.ingredients ?? '',
    benefits: product.benefits ?? [],
    usageInstructions: product.usageInstructions ?? '',
    variants,
  };
}
