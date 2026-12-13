import { withMongoTransaction } from '../../db/withMongoTransaction.js';
import type { Types, ClientSession } from 'mongoose';
import { OrderItemModel } from '../../models/OrderItem.js';
import { OrderModel } from '../../models/Order.js';
import { ProductModel } from '../../models/Product.js';
import { ApiError } from '../../utils/apiError.js';

/** Atomically reserves `qty` units at variant level (with top-level fallback); returns false when stock/active state fails. */
export async function reserveStock(
  productId: Types.ObjectId | string,
  qty: number,
  variantId: Types.ObjectId | string | null,
  session: ClientSession,
): Promise<boolean> {
  if (variantId) {
    const result = await ProductModel.updateOne(
      {
        _id: productId,
        isActive: true,
        isDeleted: false,
        variants: {
          $elemMatch: {
            _id: variantId,
            isActive: { $ne: false },
            availableStock: { $gte: qty },
          },
        },
      },
      {
        $inc: {
          'variants.$.stockReserved': qty,
          'variants.$.availableStock': -qty,
          stockReserved: qty,
          availableStock: -qty,
        },
      },
    ).session(session).exec();
    return result.modifiedCount === 1;
  }

  const result = await ProductModel.updateOne(
    {
      _id: productId,
      isActive: true,
      isDeleted: false,
      availableStock: { $gte: qty },
    },
    { $inc: { stockReserved: qty, availableStock: -qty } },
  ).session(session).exec();
  return result.modifiedCount === 1;
}

type StockId = Types.ObjectId | string;

// The transaction snapshot keeps variant activity stable through this write.
// Only active variants contribute to Product totals (see Product.pre('validate')).
async function moveReservedStock(
  productId: StockId,
  qty: number,
  variantId: StockId | null,
  session: ClientSession,
  ship: boolean,
): Promise<void> {
  const inactive = variantId && await ProductModel.exists({
    _id: productId, variants: { $elemMatch: { _id: variantId, isActive: false } },
  }).session(session);
  const guard = { stockReserved: { $gte: qty }, ...(ship && { stockOnHand: { $gte: qty } }) };
  const result = await ProductModel.updateOne(
    {
      _id: productId,
      ...(!inactive && guard),
      ...(variantId && { variants: { $elemMatch: { _id: variantId, ...guard } } }),
    },
    {
      $inc: {
        ...(!inactive && {
          stockReserved: -qty,
          ...(ship ? { stockOnHand: -qty } : { availableStock: qty }),
        }),
        ...(variantId && {
          'variants.$.stockReserved': -qty,
          ...(ship ? { 'variants.$.stockOnHand': -qty } : { 'variants.$.availableStock': qty }),
        }),
        ...(ship && { soldCount: qty }),
      },
    },
    { session },
  );
  if (result.modifiedCount !== 1) {
    throw new ApiError(409, 'INVENTORY_CONFLICT', 'Không đủ hàng đã giữ cho đơn', {
      productId: String(productId), variantId: variantId ? String(variantId) : null,
    });
  }
}

export function releaseStock(productId: StockId, qty: number, variantId: StockId | null = null, session?: ClientSession) {
  const work = (tx: ClientSession) => moveReservedStock(productId, qty, variantId, tx, false);
  return session ? work(session) : withMongoTransaction(work);
}

async function settleReservation(
  orderId: StockId,
  state: 'released' | 'deducted',
  session: ClientSession,
): Promise<boolean> {
  const claimed = await OrderModel.updateOne(
    { _id: orderId, inventoryState: 'reserved' },
    { $set: { inventoryState: state } },
    { session },
  );
  if (claimed.modifiedCount !== 1) return false;

  const items = await OrderItemModel.find({ orderId }).session(session);
  if (!items.length) throw new ApiError(409, 'INVENTORY_CONFLICT', 'Đơn hàng thiếu sản phẩm');
  for (const item of items) {
    if (state === 'released') {
      await releaseStock(item.productId, item.qty, item.variantId ?? null, session);
    } else {
      await moveReservedStock(item.productId, item.qty, item.variantId ?? null, session, true);
    }
  }
  return true;
}

export function releaseOrderReservation(orderId: StockId, session?: ClientSession) {
  const work = (tx: ClientSession) => settleReservation(orderId, 'released', tx);
  return session ? work(session) : withMongoTransaction(work);
}

export function consumeOrderReservation(orderId: StockId, session?: ClientSession) {
  const work = (tx: ClientSession) => settleReservation(orderId, 'deducted', tx);
  return session ? work(session) : withMongoTransaction(work);
}
