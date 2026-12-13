import type { CartItemDocument } from '../../models/CartItem.js';
import { primaryImage, type ProductDocument, type ProductVariant } from '../../models/Product.js';

export interface CartItemProductDto {
  id: string;
  variantId: string;
  variantLabel: string;
  name: string;
  slug: string;
  sku: string;
  imageUrl: string;
  imageAlt: string;
  /** Current live price used for checkout. */
  effectivePrice: number;
  availableStock: number;
  inStock: boolean;
  /** False when the product or variant was deactivated/hidden after being added. */
  purchasable: boolean;
}

export interface CartItemDto {
  id: string;
  variantId: string;
  variantLabel: string;
  product: CartItemProductDto | null;
  qty: number;
  unitPriceSnapshot: number;
  priceChanged: boolean;
  unitPrice: number;
  lineTotal: number;
}

export interface CartDto {
  id: string;
  items: CartItemDto[];
  itemCount: number;
  subtotal: number;
}

function findVariant(product: ProductDocument, variantId: unknown): ProductVariant | undefined {
  if (variantId) {
    const target = String(variantId);
    return product.variants.find((v) => String(v._id) === target);
  }
  return product.variants.find((v) => v.isActive !== false) ?? product.variants[0];
}

export function toCartItemDto(
  item: CartItemDocument,
  product: ProductDocument | null,
): CartItemDto {
  const image = product ? primaryImage(product) : undefined;
  const variant = product ? findVariant(product, item.variantId) : undefined;
  const unitPrice = variant?.effectivePrice ?? variant?.price ?? item.unitPriceSnapshot;
  const availableStock = variant
    ? Math.max(0, (variant.stockOnHand ?? 0) - (variant.stockReserved ?? 0))
    : 0;
  const variantId = variant ? String(variant._id) : item.variantId ? String(item.variantId) : '';
  const variantLabel = variant?.label ?? '';

  return {
    id: String(item._id),
    variantId,
    variantLabel,
    qty: item.qty,
    unitPriceSnapshot: item.unitPriceSnapshot,
    priceChanged: unitPrice !== item.unitPriceSnapshot,
    unitPrice,
    lineTotal: unitPrice * item.qty,
    product: product
      ? {
          id: String(product._id),
          variantId,
          variantLabel,
          name: product.name,
          slug: product.slug,
          sku: variant?.sku ?? product.sku,
          imageUrl: (variant?.imageUrl && variant.imageUrl.trim()) || image?.url || '',
          imageAlt: image?.alt ?? product.name,
          effectivePrice: variant ? (variant.effectivePrice ?? variant.price) : unitPrice,
          availableStock,
          inStock: availableStock > 0,
          purchasable: Boolean(
            product.isActive && !product.isDeleted && variant && variant.isActive !== false,
          ),
        }
      : null,
  };
}

export function toCartDto(cartId: string, items: CartItemDto[]): CartDto {
  return {
    id: cartId,
    items,
    itemCount: items.reduce((sum, item) => sum + item.qty, 0),
    subtotal: items.reduce((sum, { product, qty, lineTotal }) => {
      return product?.purchasable && qty <= product.availableStock ? sum + lineTotal : sum;
    }, 0),
  };
}
