import { withMongoTransaction } from '../../db/withMongoTransaction.js';
import { Types } from 'mongoose';
import { z } from 'zod';
import { ProductModel } from '../../models/Product.js';
import { WishlistItemModel } from '../../models/WishlistItem.js';
import { ApiError } from '../../utils/apiError.js';
import { parseInput } from '../../utils/validate.js';
import { addCartItem } from '../cart/cart.service.js';
import type { CartDto } from '../cart/cart.dto.js';
import { toWishlistItemDto, type WishlistItemDto } from './wishlist.dto.js';

/**
 * Stories 7.1/7.2 — the customer's persistent wishlist. Rows are keyed by
 * (userId, productId) so customer isolation is structural: every query is
 * scoped by the caller's userId and there is no route that accepts another
 * customer's id.
 */

const addItemSchema = z.object({
  productId: z.string().trim().min(1),
});

const moveToCartSchema = z.object({
  variantId: z.string().trim().min(1).optional(),
});

function assertProductId(productId: string): void {
  if (!Types.ObjectId.isValid(productId)) {
    throw ApiError.notFound('Không tìm thấy sản phẩm trong danh sách yêu thích');
  }
}

/**
 * List entries with live product data. Inactive, soft-deleted, or zero-active-variant
 * products are filtered out of the response but the row is deliberately kept — a
 * reactivated product reappears automatically (Story 6.1).
 */
export async function listWishlist(userId: string): Promise<WishlistItemDto[]> {
  const items = await WishlistItemModel.find({ userId }).sort({ addedAt: -1 }).exec();
  const products = await ProductModel.find({
    _id: { $in: items.map((item) => item.productId) },
  })
    .populate('brand')
    .exec();
  const productById = new Map(products.map((product) => [String(product._id), product]));

  return items.flatMap((item) => {
    const product = productById.get(String(item.productId));
    const hasActiveVariant = (product?.variants ?? []).some((v) => v.isActive !== false);
    if (!product || !product.isActive || product.isDeleted || !hasActiveVariant) {
      return [];
    }
    return [toWishlistItemDto(item, product)];
  });
}

/**
 * Add a product to the wishlist. Re-adding is a safe no-op: the upsert only
 * sets fields on insert and the unique index is the backstop against races.
 */
export async function addWishlistItem(
  userId: string,
  input: unknown,
): Promise<WishlistItemDto[]> {
  const data = parseInput(addItemSchema, input);
  if (!Types.ObjectId.isValid(data.productId)) {
    throw ApiError.notFound('Không tìm thấy sản phẩm');
  }
  const product = await ProductModel.findById(data.productId).exec();
  const hasActiveVariant = (product?.variants ?? []).some((v) => v.isActive !== false);
  if (!product || !product.isActive || product.isDeleted || !hasActiveVariant) {
    throw new ApiError(400, 'PRODUCT_UNAVAILABLE', 'Sản phẩm không còn kinh doanh');
  }

  await WishlistItemModel.findOneAndUpdate(
    { userId, productId: product._id },
    { $setOnInsert: { userId, productId: product._id } },
    { upsert: true, setDefaultsOnInsert: true },
  ).exec();

  return listWishlist(userId);
}

export async function removeWishlistItem(
  userId: string,
  productId: string,
): Promise<WishlistItemDto[]> {
  assertProductId(productId);
  const removed = await WishlistItemModel.findOneAndDelete({ userId, productId }).exec();
  if (!removed) {
    throw ApiError.notFound('Không tìm thấy sản phẩm trong danh sách yêu thích');
  }
  return listWishlist(userId);
}

/**
 * Claim the row before adding to the cart. A rejected add rolls back the claim.
 */
export async function moveWishlistItemToCart(
  userId: string,
  productId: string,
  input: unknown = {},
): Promise<{ wishlist: WishlistItemDto[]; cart: CartDto }> {
  const data = parseInput(moveToCartSchema, input ?? {});
  assertProductId(productId);
  const cart = await withMongoTransaction(async (session) => {
    const item = await WishlistItemModel.findOneAndDelete({ userId, productId }, { session });
    if (!item) {
      throw ApiError.notFound('Không tìm thấy sản phẩm trong danh sách yêu thích');
    }

    const product = await ProductModel.findById(productId).session(session);
    if (!product || !product.isActive || product.isDeleted) {
      throw new ApiError(400, 'PRODUCT_UNAVAILABLE', 'Sản phẩm không còn kinh doanh');
    }

    const activeVariants = (product.variants ?? []).filter((v) => v.isActive !== false);
    if (activeVariants.length === 0) {
      throw new ApiError(400, 'PRODUCT_UNAVAILABLE', 'Sản phẩm không còn kinh doanh');
    }

    let resolvedVariantId: string;
    if (data.variantId !== undefined) {
      if (!Types.ObjectId.isValid(data.variantId)) {
        throw ApiError.badRequest('Phân loại sản phẩm không hợp lệ');
      }
      const foundActive = activeVariants.find((v) => String(v._id) === data.variantId);
      if (!foundActive) {
        const existsInactive = (product.variants ?? []).some((v) => String(v._id) === data.variantId);
        if (existsInactive) {
          throw new ApiError(400, 'PRODUCT_UNAVAILABLE', 'Phân loại sản phẩm không còn kinh doanh');
        }
        throw ApiError.badRequest('Phân loại sản phẩm không thuộc sản phẩm này');
      }
      resolvedVariantId = String(foundActive._id);
    } else if (activeVariants.length === 1) {
      resolvedVariantId = String(activeVariants[0]._id);
    } else {
      throw ApiError.badRequest('Vui lòng chọn phân loại sản phẩm trước khi chuyển vào giỏ hàng');
    }

    return addCartItem(userId, { productId, variantId: resolvedVariantId, qty: 1 }, session);
  });

  return { wishlist: await listWishlist(userId), cart };
}
