import { Types, type ClientSession } from 'mongoose';
import { z } from 'zod';
import { CartModel, type CartDocument } from '../../models/Cart.js';
import { CartItemModel, type CartItemDocument } from '../../models/CartItem.js';
import { ProductModel, type ProductDocument, type ProductVariant } from '../../models/Product.js';
import { ApiError } from '../../utils/apiError.js';
import { parseInput } from '../../utils/validate.js';
import { toCartDto, toCartItemDto, type CartDto } from './cart.dto.js';

const MAX_QTY_PER_ITEM = 999;

const addItemSchema = z.object({
  productId: z.string().trim().min(1),
  variantId: z.string().trim().min(1).optional(),
  qty: z.coerce.number().int().min(1).max(MAX_QTY_PER_ITEM).default(1),
  clampToStock: z.boolean().optional(),
});

const updateItemSchema = z.object({
  qty: z.coerce.number().int().min(1).max(MAX_QTY_PER_ITEM),
});

/** Story 3.1 — the customer's single persistent cart, created lazily. */
export async function getOrCreateCart(userId: string, session: ClientSession | null = null): Promise<CartDocument> {
  try {
    return await CartModel.findOneAndUpdate(
      { userId },
      { $setOnInsert: { userId } },
      { upsert: true, new: true, setDefaultsOnInsert: true, session },
    ).exec();
  } catch (error) {
    if (session || (error as { code?: number }).code !== 11000) throw error;
    return CartModel.findOne({ userId }).orFail();
  }
}

function variantAvailableStock(variant: ProductVariant): number {
  return Math.max(0, (variant.stockOnHand ?? 0) - (variant.stockReserved ?? 0));
}

function purchasableProduct(product: ProductDocument | null): ProductDocument {
  if (!product || !product.isActive || product.isDeleted) {
    throw new ApiError(400, 'PRODUCT_UNAVAILABLE', 'Sản phẩm không còn kinh doanh');
  }
  return product;
}

function resolveVariant(product: ProductDocument, variantId?: string): ProductVariant {
  if (variantId !== undefined) {
    if (!Types.ObjectId.isValid(variantId)) {
      throw ApiError.badRequest('Phân loại sản phẩm không hợp lệ');
    }
    const found = product.variants.find((v) => String(v._id) === variantId);
    if (!found || found.isActive === false) {
      throw new ApiError(400, 'PRODUCT_UNAVAILABLE', 'Phân loại sản phẩm không còn kinh doanh');
    }
    return found;
  }

  // Fallback for callers that omit variantId (e.g. wishlist move-to-cart).
  const activeVariants = product.variants.filter((v) => v.isActive !== false);
  const inStockActive = activeVariants.find((v) => variantAvailableStock(v) > 0);
  const fallback = inStockActive ?? activeVariants[0];
  if (!fallback) {
    throw new ApiError(400, 'PRODUCT_UNAVAILABLE', 'Phân loại sản phẩm không còn kinh doanh');
  }
  return fallback;
}

function assertWithinStock(product: ProductDocument, variant: ProductVariant, qty: number): void {
  const availableStock = variantAvailableStock(variant);
  if (qty > availableStock) {
    throw new ApiError(400, 'INSUFFICIENT_STOCK', 'Số lượng vượt quá tồn kho khả dụng', {
      productId: String(product._id),
      variantId: String(variant._id),
      availableStock,
    });
  }
}

async function buildCartDto(cart: CartDocument, session: ClientSession | null = null): Promise<CartDto> {
  const items = await CartItemModel.find({ cartId: cart._id }).sort({ addedAt: 1 }).session(session);
  const productIds = items.map((item) => item.productId);
  const products = await ProductModel.find({ _id: { $in: productIds } }).session(session);
  const productById = new Map(products.map((product) => [String(product._id), product]));
  return toCartDto(
    String(cart._id),
    items.map((item) => toCartItemDto(item, productById.get(String(item.productId)) ?? null)),
  );
}

export async function getCart(userId: string): Promise<CartDto> {
  const cart = await getOrCreateCart(userId);
  return buildCartDto(cart);
}

// A checkout read must not lock the cart while other tabs add items.
export async function loadCartItems(
  userId: string,
  session: ClientSession | null = null,
): Promise<CartItemDocument[]> {
  const cart = await CartModel.findOne({ userId }).session(session);
  return cart ? CartItemModel.find({ cartId: cart._id }).session(session).exec() : [];
}

/**
 * Story 3.1/3.2 — add or merge a product into the cart (FR-05.2/05.3).
 * Price is snapshotted server-side; quantity is validated against the live
 * available stock (`stockOnHand - stockReserved`).
 */
export async function addCartItem(userId: string, input: unknown, session: ClientSession | null = null): Promise<CartDto> {
  const data = parseInput(addItemSchema, input);
  if (!Types.ObjectId.isValid(data.productId)) {
    throw ApiError.badRequest('Sản phẩm không hợp lệ');
  }

  const cart = await getOrCreateCart(userId, session);
  const product = purchasableProduct(await ProductModel.findById(data.productId).session(session));
  const variant = resolveVariant(product, data.variantId);

  const key = { cartId: cart._id, productId: product._id, variantId: variant._id };
  const unitPriceSnapshot = variant.effectivePrice ?? variant.price;
  const available = variantAvailableStock(variant);
  const clamp = data.clampToStock && available > 0;
  if (!clamp) assertWithinStock(product, variant, data.qty);

  // A failed quantity guard also races an upsert against the unique line index.
  const limit = clamp ? MAX_QTY_PER_ITEM : Math.min(available, MAX_QTY_PER_ITEM);
  const filter = { ...key, qty: { $lte: limit - data.qty } };
  const update = clamp
    ? [{ $set: {
        qty: { $min: [available, { $add: [{ $ifNull: ['$qty', 0] }, data.qty] }] },
        unitPriceSnapshot,
        addedAt: { $ifNull: ['$addedAt', '$$NOW'] },
      } }]
    : { $inc: { qty: data.qty }, $set: { unitPriceSnapshot } };
  // Duplicate-key errors abort a transaction. Check the guard before upsert
  // while the cart write above serializes moves for this user.
  if (session) {
    const item = await CartItemModel.findOne(key).session(session);
    const qty = (item?.qty ?? 0) + data.qty;
    if (qty > MAX_QTY_PER_ITEM) throw ApiError.badRequest('Số lượng tối đa là 999');
    if (!clamp) assertWithinStock(product, variant, qty);
  }
  const updateOptions = clamp ? { updatePipeline: true } : {};
  try {
    await CartItemModel.updateOne(filter, update, { ...updateOptions, upsert: true, session: session ?? undefined });
  } catch (error) {
    if (session || (error as { code?: number }).code !== 11000) throw error;
    const retry = await CartItemModel.updateOne(filter, update, updateOptions);
    if (!retry.matchedCount) {
      const item = await CartItemModel.findOne(key);
      if ((item?.qty ?? 0) + data.qty > MAX_QTY_PER_ITEM) {
        throw ApiError.badRequest('Số lượng tối đa là 999');
      }
      throw new ApiError(400, 'INSUFFICIENT_STOCK', 'Số lượng vượt quá tồn kho khả dụng', {
        productId: data.productId, variantId: String(variant._id), availableStock: available,
      });
    }
  }

  return buildCartDto(cart, session);
}

export async function updateCartItem(
  userId: string,
  itemId: string,
  input: unknown,
): Promise<CartDto> {
  const data = parseInput(updateItemSchema, input);
  if (!Types.ObjectId.isValid(itemId)) {
    throw ApiError.notFound('Không tìm thấy sản phẩm trong giỏ hàng');
  }

  const cart = await getOrCreateCart(userId);
  const item = await CartItemModel.findOne({ _id: itemId, cartId: cart._id }).exec();
  if (!item) {
    throw ApiError.notFound('Không tìm thấy sản phẩm trong giỏ hàng');
  }

  const product = purchasableProduct(await ProductModel.findById(item.productId).exec());
  const variant = resolveVariant(product, item.variantId ? String(item.variantId) : undefined);
  assertWithinStock(product, variant, data.qty);

  if (!item.variantId) {
    item.variantId = variant._id;
  }
  item.qty = data.qty;
  item.unitPriceSnapshot = variant.effectivePrice ?? variant.price;
  await item.save();

  return buildCartDto(cart);
}

export async function removeCartItem(userId: string, itemId: string): Promise<CartDto> {
  if (!Types.ObjectId.isValid(itemId)) {
    throw ApiError.notFound('Không tìm thấy sản phẩm trong giỏ hàng');
  }
  const cart = await getOrCreateCart(userId);
  const removed = await CartItemModel.findOneAndDelete({ _id: itemId, cartId: cart._id }).exec();
  if (!removed) {
    throw ApiError.notFound('Không tìm thấy sản phẩm trong giỏ hàng');
  }
  return buildCartDto(cart);
}
