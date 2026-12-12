import type { Types } from 'mongoose';
import type { BrandDocument } from '../../models/Brand.js';
import type { ProductDocument, ProductVariant } from '../../models/Product.js';
import type { WishlistItemDocument } from '../../models/WishlistItem.js';
import { toBrandDto, type BrandDto } from '../catalog/catalog.dto.js';

export interface WishlistVariantDto {
  id: string;
  label: string;
  sku: string;
  price: number;
  salePrice: number | null;
  effectivePrice: number;
  availableStock: number;
  inStock: boolean;
  imageUrl: string;
}

export interface WishlistProductDto {
  id: string;
  name: string;
  slug: string;
  sku: string;
  imageUrl: string;
  imageAlt: string;
  /** Live prices resolved at read time from active variants — no snapshots. */
  price: number;
  salePrice: number | null;
  effectivePrice: number;
  minPrice: number;
  maxPrice: number;
  hasMultiplePrices: boolean;
  discountPercent: number;
  availableStock: number;
  inStock: boolean;
  brand: BrandDto | null;
  ratingAverage: number;
  ratingCount: number;
  volume: string;
  skinTypes: string[];
  variants: WishlistVariantDto[];
}

export interface WishlistItemDto {
  id: string;
  addedAt: string;
  product: WishlistProductDto;
}

function computeEffectivePrice(price: number, salePrice: number | null): number {
  return salePrice !== null && salePrice > 0 && salePrice < price ? salePrice : price;
}

function toWishlistVariantDto(variant: ProductVariant): WishlistVariantDto {
  const price = variant.price ?? 0;
  const salePrice = typeof variant.salePrice === 'number' ? variant.salePrice : null;
  const effectivePrice = computeEffectivePrice(price, salePrice);
  const availableStock = Math.max(0, (variant.stockOnHand ?? 0) - (variant.stockReserved ?? 0));
  return {
    id: String((variant as { _id?: Types.ObjectId })._id ?? ''),
    label: variant.label,
    sku: variant.sku,
    price,
    salePrice,
    effectivePrice,
    availableStock,
    inStock: availableStock > 0,
    imageUrl: variant.imageUrl ?? '',
  };
}

function isPopulatedBrand(value: unknown): value is BrandDocument {
  return typeof value === 'object' && value !== null && '_id' in value && 'name' in value;
}

export function toWishlistItemDto(
  item: WishlistItemDocument,
  product: ProductDocument,
): WishlistItemDto {
  const activeRaw = (product.variants ?? [])
    .filter((variant) => variant.isActive !== false)
    .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
  const variants = activeRaw.map(toWishlistVariantDto);

  const sortedByPrice = [...variants].sort((a, b) => a.effectivePrice - b.effectivePrice);
  const representative = sortedByPrice[0];
  const price = representative?.price ?? product.price;
  const salePrice = representative
    ? representative.salePrice
    : typeof product.salePrice === 'number'
      ? product.salePrice
      : null;
  const effectivePrice = representative?.effectivePrice ?? computeEffectivePrice(price, salePrice);
  const minPrice = sortedByPrice[0]?.effectivePrice ?? effectivePrice;
  const maxPrice = sortedByPrice[sortedByPrice.length - 1]?.effectivePrice ?? effectivePrice;
  const hasMultiplePrices = minPrice < maxPrice;
  const discountPercent =
    price > 0 && effectivePrice < price ? Math.round(((price - effectivePrice) / price) * 100) : 0;
  const availableStock = variants.reduce((sum, variant) => sum + variant.availableStock, 0);

  const image = product.images.find((entry) => entry.isPrimary) ?? product.images[0];
  return {
    id: String(item._id),
    addedAt: item.addedAt.toISOString(),
    product: {
      id: String(product._id),
      name: product.name,
      slug: product.slug,
      sku: product.sku,
      imageUrl: image?.url ?? '',
      imageAlt: image?.alt ?? product.name,
      price,
      salePrice,
      effectivePrice,
      minPrice,
      maxPrice,
      hasMultiplePrices,
      discountPercent,
      availableStock,
      inStock: availableStock > 0,
      brand: isPopulatedBrand(product.brand) ? toBrandDto(product.brand) : null,
      ratingAverage: product.ratingAverage ?? 0,
      ratingCount: product.ratingCount ?? 0,
      volume: product.volume ?? '',
      skinTypes: product.skinTypes ?? [],
      variants,
    },
  };
}
