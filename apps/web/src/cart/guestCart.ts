import { ApiRequestError } from '../api/client';
import type { ProductDetail, ProductListItem, ProductVariant } from '../types/catalog';
import type { Cart, CartProduct } from '../types/commerce';

const STORAGE_KEY = 'drdo.guestCart';
const MAX_QTY_PER_ITEM = 999;

export interface GuestCartEntry {
  product: CartProduct;
  qty: number;
}

export function guestItemId(productId: string, variantId: string): string {
  return `${productId}:${variantId}`;
}

export function toCartProduct(
  product: ProductListItem | ProductDetail,
  variant?: ProductVariant,
): CartProduct {
  const image = product.images.find((item) => item.isPrimary) ?? product.images[0];
  const resolvedVariant =
    variant ??
    ('variants' in product && Array.isArray(product.variants) && product.variants.length > 0
      ? (product.variants.find((v) => v.isActive && v.inStock) ??
          product.variants.find((v) => v.isActive) ??
          product.variants[0])
      : undefined);

  if (resolvedVariant) {
    return {
      id: product.id,
      variantId: resolvedVariant.id,
      variantLabel: resolvedVariant.label,
      name: product.name,
      slug: product.slug,
      sku: resolvedVariant.sku,
      imageUrl: (resolvedVariant.imageUrl && resolvedVariant.imageUrl.trim()) || image?.url || '',
      imageAlt: image?.alt ?? product.name,
      effectivePrice: resolvedVariant.effectivePrice,
      availableStock: resolvedVariant.availableStock,
      inStock: resolvedVariant.inStock,
      purchasable: resolvedVariant.isActive !== false,
    };
  }

  return {
    id: product.id,
    variantId: product.id,
    variantLabel: product.volume || 'Mặc định',
    name: product.name,
    slug: product.slug,
    sku: product.sku,
    imageUrl: image?.url ?? '',
    imageAlt: image?.alt ?? product.name,
    effectivePrice: product.effectivePrice,
    availableStock: product.availableStock,
    inStock: product.inStock,
    purchasable: true,
  };
}

export function readGuestEntries(): GuestCartEntry[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return (parsed as GuestCartEntry[]).filter(
      (entry) =>
        Boolean(entry?.product?.id) &&
        Boolean(entry?.product?.variantId) &&
        Number.isInteger(entry.qty) &&
        entry.qty > 0,
    );
  } catch {
    return [];
  }
}

function writeGuestEntries(entries: GuestCartEntry[]): void {
  if (entries.length === 0) {
    window.localStorage.removeItem(STORAGE_KEY);
  } else {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  }
}

function toCart(entries: GuestCartEntry[]): Cart {
  const items = entries.map((entry) => ({
    id: guestItemId(entry.product.id, entry.product.variantId),
    variantId: entry.product.variantId,
    variantLabel: entry.product.variantLabel,
    product: entry.product,
    qty: entry.qty,
    unitPrice: entry.product.effectivePrice,
    lineTotal: entry.qty * entry.product.effectivePrice,
  }));
  return {
    id: 'guest',
    items,
    itemCount: items.reduce((sum, item) => sum + item.qty, 0),
    subtotal: items.reduce((sum, item) => sum + item.lineTotal, 0),
  };
}

export function guestCart(): Cart {
  return toCart(readGuestEntries());
}

function assertQty(product: CartProduct, qty: number): void {
  if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY_PER_ITEM) {
    throw new ApiRequestError(400, 'Số lượng không hợp lệ', 'INVALID_QTY');
  }
  if (qty > product.availableStock) {
    throw new ApiRequestError(400, 'Số lượng vượt quá tồn kho khả dụng', 'INSUFFICIENT_STOCK');
  }
}

export function addGuestItem(product: CartProduct, qty: number): Cart {
  const entries = readGuestEntries();
  const existing = entries.find(
    (entry) =>
      entry.product.id === product.id && entry.product.variantId === product.variantId,
  );
  assertQty(product, (existing?.qty ?? 0) + qty);
  if (existing) {
    existing.qty += qty;
    existing.product = product;
  } else {
    entries.push({ product, qty });
  }
  writeGuestEntries(entries);
  return toCart(entries);
}

export function updateGuestItem(itemId: string, qty: number): Cart {
  const entries = readGuestEntries();
  const entry = entries.find(
    (item) => guestItemId(item.product.id, item.product.variantId) === itemId,
  );
  if (!entry) {
    throw new ApiRequestError(404, 'Không tìm thấy sản phẩm trong giỏ hàng');
  }
  assertQty(entry.product, qty);
  entry.qty = qty;
  writeGuestEntries(entries);
  return toCart(entries);
}

export function removeGuestItem(itemId: string): Cart {
  const entries = readGuestEntries().filter(
    (entry) => guestItemId(entry.product.id, entry.product.variantId) !== itemId,
  );
  writeGuestEntries(entries);
  return toCart(entries);
}

export function clearGuestCart(): void {
  window.localStorage.removeItem(STORAGE_KEY);
}

/**
 * Replays guest items into the signed-in customer's cart (the server
 * re-validates active/stock per item). Items rejected as invalid (400) are
 * dropped; anything else — network errors, 401/403 — stays in the guest cart
 * for the next sign-in.
 */
export async function mergeGuestCart(
  add: (product: CartProduct, qty: number) => Promise<unknown>,
): Promise<void> {
  const remaining: GuestCartEntry[] = [];
  for (const entry of readGuestEntries()) {
    try {
      await add(entry.product, entry.qty);
    } catch (err) {
      if (!(err instanceof ApiRequestError && err.status === 400)) {
        remaining.push(entry);
      }
    }
  }
  writeGuestEntries(remaining);
}
