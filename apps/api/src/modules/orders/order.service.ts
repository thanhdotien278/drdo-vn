import { Types } from 'mongoose';
import { z } from 'zod';
import { AddressModel } from '../../models/Address.js';
import { CartItemModel } from '../../models/CartItem.js';
import { OrderItemModel } from '../../models/OrderItem.js';
import {
  OrderModel,
  PAYMENT_METHODS,
  type OrderDocument,
} from '../../models/Order.js';
import { OrderStatusEventModel } from '../../models/OrderStatusEvent.js';
import { CouponRedemptionModel } from '../../models/CouponRedemption.js';
import { LoyaltyLedgerEntryModel } from '../../models/LoyaltyLedgerEntry.js';
import { ProductModel, primaryImage, type ProductDocument, type ProductVariant } from '../../models/Product.js';
import type { UserDto } from '../auth/auth.dto.js';
import { ApiError } from '../../utils/apiError.js';
import { formatSafeError } from '../../utils/logSanitizer.js';
import { buildPageMeta, paginationQuerySchema, skipForPage } from '../../utils/pagination.js';
import { parseInput } from '../../utils/validate.js';
import { recordAudit } from '../audit/audit.service.js';
import { createAddress } from '../addresses/address.service.js';
import { loadCartItems } from '../cart/cart.service.js';
import { releaseOrderReservation, releaseStock, reserveStock } from './inventory.js';
import {
  toOrderDetailDto,
  toOrderListItemDto,
  type OrderDetailDto,
  type OrderListItemDto,
} from './order.dto.js';
import { nextOrderNo } from './orderNo.js';
import { countItemsByOrder } from './orderItemCounts.js';
import { computeOrderTotals, type OrderTotals } from './orderTotals.js';
import {
  aggregatePoints,
  getAccount,
  getActiveTierByCode,
  getOrCreateAccount,
  maxRedeemablePoints,
  redeemPoints,
  refundPointsForOrder,
  resolveEffectiveShipping,
  validateRedemption,
  type EffectiveShippingResult,
} from '../loyalty/loyalty.service.js';
import {
  releaseCouponRedemption,
  resolveCoupon,
  type ResolvedCoupon,
} from '../promotions/promotion.service.js';
import { getShopSettings, type ShopSettingsDto } from '../settings/settings.service.js';
import {
  notifyCustomerOrderCancelled,
  notifyNewOrder,
} from '../notifications/orderNotification.service.js';
import type { MembershipTierDocument } from '../../models/MembershipTier.js';

/**
 * Flat shipping fee lives in `orderTotals.ts` with the other money constants;
 * tier free-shipping (Epic 8) can zero it out via `shippingFeeForTier`.
 */
export { SHIPPING_FEE_VND } from './orderTotals.js';

const shippingFieldsSchema = z.object({
  fullName: z.string().trim().min(2, 'Vui lòng nhập họ tên người nhận').max(120),
  phone: z.string().trim().min(8, 'Số điện thoại không hợp lệ').max(20),
  line1: z.string().trim().min(1, 'Vui lòng nhập địa chỉ').max(200),
  line2: z.string().trim().max(200).optional().default(''),
  ward: z.string().trim().min(1, 'Vui lòng nhập phường/xã').max(120),
  district: z.string().trim().min(1, 'Vui lòng nhập quận/huyện').max(120),
  province: z.string().trim().min(1, 'Vui lòng nhập tỉnh/thành phố').max(120),
});

const orderItemInputSchema = z.object({
  productId: z.string().trim().min(1, 'Thiếu mã sản phẩm'),
  variantId: z.string().trim().min(1, 'Mã phân loại sản phẩm không hợp lệ').optional(),
  qty: z.coerce.number().int().min(1, 'Số lượng tối thiểu là 1').max(999, 'Số lượng tối đa là 999'),
});

const checkoutSchema = z.object({
  paymentMethod: z.enum(PAYMENT_METHODS, {
    errorMap: () => ({ message: 'Phương thức thanh toán không hợp lệ' }),
  }),
  addressId: z.string().trim().min(1).optional(),
  shipping: shippingFieldsSchema.optional(),
  contactEmail: z.preprocess(
    (val) => (typeof val === 'string' && val.trim() === '' ? undefined : val),
    z.string().trim().toLowerCase().email('Email không hợp lệ').max(254).optional(),
  ),
  notesCustomer: z.string().trim().max(500).optional().default(''),
  pointsToRedeem: z.number().int().min(0).optional().default(0),
  couponCode: z.string().trim().max(50).optional(),
  saveAddress: z.boolean().optional().default(false),
  items: z.array(orderItemInputSchema).min(1, 'Giỏ hàng đang trống').optional(),
});

const previewSchema = z.object({
  pointsToRedeem: z.number().int().min(0).optional().default(0),
  couponCode: z.string().trim().max(50).optional(),
  items: z.array(orderItemInputSchema).min(1, 'Giỏ hàng đang trống').optional(),
});

const orderListQuerySchema = paginationQuerySchema;

const orderLookupSchema = z.object({
  orderNo: z.string().trim().min(1, 'Vui lòng nhập mã đơn hàng').max(40, 'Mã đơn hàng không hợp lệ'),
  shippingPhone: z
    .string()
    .trim()
    .min(8, 'Số điện thoại không hợp lệ')
    .max(20, 'Số điện thoại không hợp lệ'),
});

const cancelReasonSchema = z.object({
  reason: z.string().trim().max(500, 'Lý do hủy tối đa 500 ký tự').optional().default(''),
});

const lookupCancelSchema = orderLookupSchema.merge(cancelReasonSchema);

interface ShippingSnapshot {
  fullName: string;
  phone: string;
  line1: string;
  line2: string;
  ward: string;
  district: string;
  province: string;
  contactEmail: string;
}

interface OrderLine {
  productId: Types.ObjectId;
  variantId: Types.ObjectId | null;
  nameSnapshot: string;
  variantLabelSnapshot: string;
  skuSnapshot: string;
  imageUrlSnapshot: string;
  unitPrice: number;
  qty: number;
  lineTotal: number;
}

async function resolveShipping(
  user: UserDto | null,
  data: z.infer<typeof checkoutSchema>,
): Promise<ShippingSnapshot> {
  if (!user) {
    if (data.addressId) {
      throw ApiError.badRequest('Khách vãng lai không thể sử dụng sổ địa chỉ');
    }
    if (data.saveAddress) {
      throw ApiError.badRequest('Khách vãng lai không thể lưu địa chỉ');
    }
    if (!data.shipping) {
      throw new ApiError(400, 'SHIPPING_REQUIRED', 'Vui lòng nhập đầy đủ thông tin giao hàng');
    }
    return { ...data.shipping, contactEmail: data.contactEmail ?? '' };
  }

  const contactEmail = data.contactEmail ?? user.email;

  if (data.addressId) {
    // Saved address is read through the ownership filter — customers can
    // never snapshot someone else's address (FR-09.5).
    if (!Types.ObjectId.isValid(data.addressId)) {
      throw ApiError.notFound('Không tìm thấy địa chỉ đã lưu');
    }
    const address = await AddressModel.findOne({ _id: data.addressId, userId: user.id }).exec();
    if (!address) {
      throw ApiError.notFound('Không tìm thấy địa chỉ đã lưu');
    }
    return {
      fullName: address.fullName,
      phone: address.phone,
      line1: address.line1,
      line2: address.line2 ?? '',
      ward: address.ward,
      district: address.district,
      province: address.province,
      contactEmail,
    };
  }

  if (!data.shipping) {
    throw new ApiError(400, 'SHIPPING_REQUIRED', 'Vui lòng chọn hoặc nhập địa chỉ giao hàng');
  }
  return { ...data.shipping, contactEmail };
}

function resolveLineVariant(
  product: ProductDocument,
  variantId?: Types.ObjectId | string | null,
): ProductVariant {
  if (variantId) {
    const targetId = String(variantId);
    const found = product.variants.find((v) => String(v._id) === targetId);
    if (!found || found.isActive === false) {
      throw new ApiError(400, 'PRODUCT_UNAVAILABLE', 'Phân loại sản phẩm không còn kinh doanh', {
        productId: String(product._id),
        variantId: targetId,
      });
    }
    return found;
  }

  const activeVariants = product.variants.filter((v) => v.isActive !== false);
  const inStock = activeVariants.find(
    (v) => Math.max(0, (v.stockOnHand ?? 0) - (v.stockReserved ?? 0)) > 0,
  );
  const fallback = inStock ?? activeVariants[0];
  if (!fallback) {
    throw new ApiError(400, 'PRODUCT_UNAVAILABLE', 'Một số sản phẩm không còn kinh doanh', {
      productId: String(product._id),
    });
  }
  return fallback;
}

function mergeRequestedItems(
  items: Array<{ productId: Types.ObjectId | string; variantId?: Types.ObjectId | string | null; qty: number }>,
): Array<{ productId: Types.ObjectId; variantId: Types.ObjectId | null; qty: number }> {
  const merged = new Map<string, { productId: Types.ObjectId; variantId: Types.ObjectId | null; qty: number }>();
  for (const item of items) {
    const pid = String(item.productId);
    if (!Types.ObjectId.isValid(pid)) {
      throw ApiError.badRequest('Mã sản phẩm không hợp lệ');
    }
    const vid = item.variantId ? String(item.variantId) : null;
    if (vid && !Types.ObjectId.isValid(vid)) {
      throw ApiError.badRequest('Mã phân loại sản phẩm không hợp lệ');
    }
    const key = `${pid}:${vid ?? ''}`;
    const existing = merged.get(key);
    if (existing) {
      existing.qty += item.qty;
    } else {
      merged.set(key, {
        productId: new Types.ObjectId(pid),
        variantId: vid ? new Types.ObjectId(vid) : null,
        qty: item.qty,
      });
    }
  }
  return [...merged.values()];
}

/**
 * Validates the cart/items against live product/variant state and returns order lines.
 * Prices always come from the variant/product document — client-supplied prices or
 * totals are ignored entirely (FR-06, Story 3.3).
 */
async function buildOrderLines(
  rawItems: Array<{ productId: Types.ObjectId | string; variantId?: Types.ObjectId | string | null; qty: number }>,
): Promise<{ lines: OrderLine[]; products: Map<string, ProductDocument> }> {
  const items = mergeRequestedItems(rawItems);
  const products = await ProductModel.find({ _id: { $in: items.map((item) => item.productId) } }).exec();
  const productById = new Map(products.map((product) => [String(product._id), product]));

  const lineByKey = new Map<string, { product: ProductDocument; variant: ProductVariant; qty: number }>();
  for (const item of items) {
    const product = productById.get(String(item.productId));
    if (!product || !product.isActive || product.isDeleted) {
      throw new ApiError(400, 'PRODUCT_UNAVAILABLE', 'Một số sản phẩm không còn kinh doanh', {
        productId: String(item.productId),
      });
    }

    const variant = resolveLineVariant(product, item.variantId);
    const key = `${String(product._id)}:${String(variant._id)}`;
    const existing = lineByKey.get(key);
    if (existing) {
      existing.qty += item.qty;
    } else {
      lineByKey.set(key, { product, variant, qty: item.qty });
    }
  }

  const lines: OrderLine[] = [];
  for (const { product, variant, qty } of lineByKey.values()) {
    const availableStock = Math.max(0, (variant.stockOnHand ?? 0) - (variant.stockReserved ?? 0));
    if (qty > availableStock) {
      throw new ApiError(400, 'INSUFFICIENT_STOCK', 'Số lượng vượt quá tồn kho khả dụng', {
        productId: String(product._id),
        variantId: String(variant._id),
        name: product.name,
        availableStock,
      });
    }

    const unitPrice = variant.effectivePrice ?? variant.price;
    lines.push({
      productId: product._id,
      variantId: variant._id ?? null,
      nameSnapshot: product.name,
      variantLabelSnapshot: variant.label,
      skuSnapshot: variant.sku,
      imageUrlSnapshot: (variant.imageUrl && variant.imageUrl.trim()) || primaryImage(product)?.url || '',
      unitPrice,
      qty,
      lineTotal: unitPrice * qty,
    });
  }
  return { lines, products: productById };
}

/** Story 3.3/3.6 — reserve each variant line atomically; on any failure release the rest. */
async function reserveOrderStock(lines: OrderLine[]): Promise<void> {
  const reserved: OrderLine[] = [];
  try {
    for (const line of lines) {
      const ok = await reserveStock(line.productId, line.qty, line.variantId);
      if (!ok) {
        throw new ApiError(400, 'INSUFFICIENT_STOCK', 'Số lượng vượt quá tồn kho khả dụng', {
          productId: String(line.productId),
          variantId: line.variantId ? String(line.variantId) : null,
        });
      }
      reserved.push(line);
    }
  } catch (error) {
    for (const line of reserved) {
      await releaseStock(line.productId, line.qty, line.variantId).catch(() => undefined);
    }
    throw error;
  }
}

/** Epic 9 — the redemption row tying the applied coupon to the new order. */
async function writeCouponRedemption(
  applied: ResolvedCoupon,
  order: OrderDocument,
  userId: string | null,
): Promise<void> {
  await CouponRedemptionModel.create({
    couponId: applied.coupon._id,
    promotionId: applied.promotion._id,
    orderId: order._id,
    orderNo: order.orderNo,
    userId,
    code: applied.coupon.code,
    discountAmount: applied.discountAmount,
    status: 'applied',
  });
}

async function undoOrderWrites(orderId: Types.ObjectId | undefined, lines: OrderLine[]): Promise<void> {
  if (orderId) {
    await OrderItemModel.deleteMany({ orderId }).catch(() => undefined);
    await OrderStatusEventModel.deleteMany({ orderId }).catch(() => undefined);
    // Epic 8 — a compensated order must not leave its redemption behind.
    await LoyaltyLedgerEntryModel.deleteMany({ orderId }).catch(() => undefined);
    // Epic 9 — same for the coupon redemption written inside the try block.
    await CouponRedemptionModel.deleteMany({ orderId }).catch(() => undefined);
    await OrderModel.deleteOne({ _id: orderId }).catch(() => undefined);
  }
  for (const line of lines) {
    await releaseStock(line.productId, line.qty, line.variantId).catch(() => undefined);
  }
}

function computeShipping(
  discountedSubtotal: number,
  settings: ShopSettingsDto,
  tier: MembershipTierDocument | null,
): EffectiveShippingResult {
  return resolveEffectiveShipping({
    discountedSubtotal,
    defaultShippingFee: settings.shipping.defaultFee,
    siteFreeShippingThreshold: settings.shipping.freeShippingThreshold,
    tier,
  });
}

/**
 * Story 3.4 — creates a pending/unpaid order from the current cart.
 * Story 3.6 — reserves stock without deducting stock on hand.
 *
 * No multi-document transaction (ADR-0011): reservations are atomic
 * conditional updates claimed before the order is written, and any failure
 * after that point compensates — the order document is removed and every
 * reservation released — so a failure can never leave an order without
 * reservation, a reservation without an order, or a half-cleared cart.
 */
export async function checkout(user: UserDto | null, input: unknown): Promise<OrderDetailDto> {
  const data = parseInput(checkoutSchema, input);
  const shipping = await resolveShipping(user, data);

  if (!user && data.pointsToRedeem > 0) {
    throw ApiError.badRequest('Khách vãng lai không thể đổi điểm thưởng');
  }

  let cartId: Types.ObjectId | null = null;
  let rawItems: Array<{
    productId: Types.ObjectId | string;
    variantId?: Types.ObjectId | string | null;
    qty: number;
  }>;

  if (user) {
    const loaded = await loadCartItems(user.id);
    cartId = loaded.cart._id;
    rawItems = loaded.items;
  } else {
    rawItems = data.items ?? [];
  }

  if (rawItems.length === 0) {
    throw new ApiError(400, 'CART_EMPTY', 'Giỏ hàng đang trống');
  }

  const { lines, products } = await buildOrderLines(rawItems);

  // Epic 8/9 — coupon and loyalty resolve BEFORE stock is reserved so a
  // rejected coupon/redemption never leaks reservations. Totals ordering
  // (Epic 8 contract): subtotal → coupon discountAmount → site/tier free
  // shipping on (subtotal − discountAmount) → points redemption (cap still
  // on the full subtotal).
  const subtotal = lines.reduce((sum, line) => sum + line.lineTotal, 0);
  const settings = await getShopSettings();

  let loyaltyTierCode: string | null = null;
  let tier: MembershipTierDocument | null = null;

  if (user) {
    const loyaltyAccount = await getOrCreateAccount(user.id);
    loyaltyTierCode = loyaltyAccount.tierCode;
    tier = await getActiveTierByCode(loyaltyAccount.tierCode);
    if (data.pointsToRedeem > 0) {
      const { balance } = await aggregatePoints(user.id);
      validateRedemption(data.pointsToRedeem, subtotal, balance);
    }
  }

  const applied = data.couponCode
    ? await resolveCoupon({
        code: data.couponCode,
        userId: user ? user.id : null,
        lines,
        products,
        tierCode: loyaltyTierCode,
      })
    : null;

  const discountAmount = applied?.discountAmount ?? 0;
  const shippingFee = computeShipping(subtotal - discountAmount, settings, tier).shippingFee;
  const totals = computeOrderTotals({
    lineItems: lines,
    discountAmount,
    couponRef: applied?.snapshot ?? null,
    shippingFee,
    pointsRedeemed: data.pointsToRedeem,
  });

  await reserveOrderStock(lines);

  let order: OrderDocument | null = null;
  try {
    order = await OrderModel.create({
      orderNo: await nextOrderNo(),
      userId: user ? user.id : null,
      paymentMethod: data.paymentMethod,
      paymentStatus: 'unpaid',
      orderStatus: 'pending',
      paidAt: null,
      totals,
      inventoryState: 'reserved',
      membershipTierCode: loyaltyTierCode,
      shippingFullName: shipping.fullName,
      shippingPhone: shipping.phone,
      shippingLine1: shipping.line1,
      shippingLine2: shipping.line2,
      shippingWard: shipping.ward,
      shippingDistrict: shipping.district,
      shippingProvince: shipping.province,
      contactEmail: shipping.contactEmail,
      notesCustomer: data.notesCustomer,
      createdBy: user ? user.id : null,
    });

    await OrderItemModel.insertMany(lines.map((line) => ({ orderId: order!._id, ...line })));
    await OrderStatusEventModel.create({
      orderId: order!._id,
      fromStatus: null,
      toStatus: 'pending',
      changedBy: user ? user.id : null,
      reason: 'Đặt hàng thành công',
    });
    // Epic 8 — redemption is deducted at order creation, inside the
    // compensate-on-failure block; pre-shipment cancellations refund via refundPointsForOrder.
    if (user && data.pointsToRedeem > 0) {
      await redeemPoints({
        userId: user.id,
        orderId: order!._id,
        orderNo: order!.orderNo,
        points: data.pointsToRedeem,
      });
    }
    // Epic 9 — one `applied` redemption per order; the unique orderId index
    // makes a second coupon on the same order impossible, and
    // `undoOrderWrites` removes it if anything below fails.
    if (applied) {
      await writeCouponRedemption(applied, order!, user ? user.id : null);
    }
    await recordAudit({
      actor: user
        ? { userId: user.id, role: 'customer', label: user.fullName }
        : { userId: null, role: 'guest', label: shipping.fullName },
      action: 'order.create',
      entityType: 'order',
      entityId: order!._id,
      nextValue: { orderNo: order!.orderNo, orderStatus: 'pending', paymentStatus: 'unpaid' },
    });

    // Story 3.4 — the cart clears only after the order exists (FR-06.7).
    if (cartId) {
      await CartItemModel.deleteMany({ cartId }).exec();
    }
  } catch (error) {
    await undoOrderWrites(order?._id, lines);
    throw error;
  }

  // FR-09.5 — "save this address" at checkout is best-effort: the order is
  // already committed, so a failure here must not roll it back. The first
  // saved address becomes default automatically via createAddress; only
  // explicit opt-in writes to the address book — order snapshots are never
  // copied into it.
  let addressSaved = false;
  if (user && data.saveAddress && data.shipping) {
    try {
      await createAddress(user.id, data.shipping);
      addressSaved = true;
    } catch (error) {
      // Best-effort, but never silent: the failure is logged for ops and the
      // `addressSaved` flag tells the client the opt-in did not take effect.
      console.error('[checkout] failed to save address for user', user.id, formatSafeError(error));
    }
  }

  const orderItems = await OrderItemModel.find({ orderId: order!._id }).exec();
  const events = await OrderStatusEventModel.find({ orderId: order!._id }).sort({ createdAt: 1 }).exec();
  const detail = { ...toOrderDetailDto(order!, orderItems, events), addressSaved };
  notifyNewOrder(detail);
  return detail;
}

export interface OrderPreviewDto {
  itemCount: number;
  totals: OrderTotals;
  loyalty: {
    balance: number;
    tierCode: string;
    tierName: string;
    earnMultiplier: number;
    freeShippingThreshold: number | null;
    freeShippingApplied: boolean;
    freeShippingSource: 'tier' | 'store' | null;
    maxRedeemablePoints: number;
    pointsToRedeem: number;
  } | null;
}

/**
 * `POST /orders/preview` — server-side totals for the checkout screen so the
 * client never computes money (FR-09.7a). Supports both Guest (`items[]`) and
 * Customer (persistent cart). Reads shipping fee & free-shipping threshold
 * from `SiteSetting`.
 */
export async function previewOrder(user: UserDto | null, input: unknown): Promise<OrderPreviewDto> {
  const data = parseInput(previewSchema, input ?? {});

  if (!user && data.pointsToRedeem > 0) {
    throw ApiError.badRequest('Khách vãng lai không thể đổi điểm thưởng');
  }

  const rawItems: Array<{
    productId: Types.ObjectId | string;
    variantId?: Types.ObjectId | string | null;
    qty: number;
  }> = user ? (await loadCartItems(user.id)).items : (data.items ?? []);

  if (rawItems.length === 0) {
    throw new ApiError(400, 'CART_EMPTY', 'Giỏ hàng đang trống');
  }
  const { lines, products } = await buildOrderLines(rawItems);

  const subtotal = lines.reduce((sum, line) => sum + line.lineTotal, 0);
  const settings = await getShopSettings();

  if (!user) {
    const applied = data.couponCode
      ? await resolveCoupon({
          code: data.couponCode,
          userId: null,
          lines,
          products,
          tierCode: null,
        })
      : null;
    const discountAmount = applied?.discountAmount ?? 0;
    const shippingFee = computeShipping(subtotal - discountAmount, settings, null).shippingFee;
    return {
      itemCount: lines.reduce((sum, item) => sum + item.qty, 0),
      totals: computeOrderTotals({
        lineItems: lines,
        discountAmount,
        couponRef: applied?.snapshot ?? null,
        shippingFee,
        pointsRedeemed: 0,
      }),
      loyalty: null,
    };
  }

  const account = await getAccount(user.id);
  const tierCode = account?.tierCode ?? 'BRONZE';
  // Epic 9 — the same resolveCoupon validation as checkout, so the checkout
  // screen shows real discounts and never disagrees with the order (§14.6).
  const applied = data.couponCode
    ? await resolveCoupon({
        code: data.couponCode,
        userId: user.id,
        lines,
        products,
        tierCode,
      })
    : null;
  const discountAmount = applied?.discountAmount ?? 0;
  const tier = await getActiveTierByCode(tierCode);
  const { balance } = await aggregatePoints(user.id);
  if (data.pointsToRedeem > 0) {
    validateRedemption(data.pointsToRedeem, subtotal, balance);
  }
  const shippingResult = computeShipping(subtotal - discountAmount, settings, tier);

  return {
    itemCount: lines.reduce((sum, item) => sum + item.qty, 0),
    totals: computeOrderTotals({
      lineItems: lines,
      discountAmount,
      couponRef: applied?.snapshot ?? null,
      shippingFee: shippingResult.shippingFee,
      pointsRedeemed: data.pointsToRedeem,
    }),
    loyalty: {
      balance,
      tierCode,
      tierName: tier?.name ?? tierCode,
      earnMultiplier: tier?.earnMultiplier ?? 1,
      freeShippingThreshold: shippingResult.effectiveThreshold,
      freeShippingApplied: shippingResult.freeShippingApplied,
      freeShippingSource: shippingResult.freeShippingSource,
      maxRedeemablePoints: maxRedeemablePoints(balance, subtotal),
      pointsToRedeem: data.pointsToRedeem,
    },
  };
}

/** Story 3.5 — the customer's own orders, newest first. */
export async function listOrders(
  userId: string,
  query: unknown,
): Promise<{ items: OrderListItemDto[]; meta: ReturnType<typeof buildPageMeta> }> {
  const { page, limit } = parseInput(orderListQuerySchema, query, 'Tham số truy vấn không hợp lệ');
  const filter = { userId };
  const [orders, total] = await Promise.all([
    OrderModel.find(filter).sort({ createdAt: -1 }).skip(skipForPage(page, limit)).limit(limit).exec(),
    OrderModel.countDocuments(filter).exec(),
  ]);

  const countByOrder = await countItemsByOrder(orders.map((order) => order._id));

  return {
    items: orders.map((order) => toOrderListItemDto(order, countByOrder.get(String(order._id)) ?? 0)),
    meta: buildPageMeta(page, limit, total),
  };
}

async function loadOrderDetailDto(order: OrderDocument): Promise<OrderDetailDto> {
  const [items, events] = await Promise.all([
    OrderItemModel.find({ orderId: order._id }).sort({ createdAt: 1 }).exec(),
    OrderStatusEventModel.find({ orderId: order._id }).sort({ createdAt: 1 }).exec(),
  ]);
  return toOrderDetailDto(order, items, events);
}

async function findOrderByLookup(orderNoInput: string, shippingPhoneInput: string): Promise<OrderDocument> {
  const orderNo = orderNoInput.trim().toUpperCase();
  const shippingPhone = shippingPhoneInput.trim();
  const order = await OrderModel.findOne({ orderNo, shippingPhone }).exec();
  if (!order) {
    // Generic 404 prevents enumerating whether an orderNo exists (FR-06.6).
    throw ApiError.notFound('Không tìm thấy đơn hàng khớp với thông tin đã nhập');
  }
  return order;
}

async function performSelfCancel(
  order: OrderDocument,
  reason: string,
  actor: { userId: string; email: string } | null,
): Promise<OrderDetailDto> {
  if (order.orderStatus !== 'pending') {
    throw ApiError.badRequest('Chỉ có thể tự hủy đơn hàng khi đơn đang ở trạng thái chờ xác nhận');
  }

  const moved = await OrderModel.updateOne(
    { _id: order._id, orderStatus: 'pending' },
    { $set: { orderStatus: 'cancelled' } },
  ).exec();
  if (moved.modifiedCount !== 1) {
    throw ApiError.badRequest('Chỉ có thể tự hủy đơn hàng khi đơn đang ở trạng thái chờ xác nhận');
  }

  await releaseOrderReservation(order._id);
  await releaseCouponRedemption(order._id);
  await refundPointsForOrder(
    order,
    actor
      ? { userId: actor.userId, role: 'customer', label: actor.email }
      : { userId: null, role: 'guest', label: order.shippingPhone },
  );

  await OrderStatusEventModel.create({
    orderId: order._id,
    fromStatus: 'pending',
    toStatus: 'cancelled',
    changedBy: actor ? actor.userId : null,
    reason,
  });

  await recordAudit({
    actor: actor
      ? { userId: actor.userId, role: 'customer', label: actor.email }
      : { userId: null, role: 'guest', label: order.shippingPhone },
    action: 'order.status_change',
    entityType: 'order',
    entityId: order._id,
    previousValue: { orderStatus: 'pending' },
    nextValue: { orderStatus: 'cancelled' },
    note: reason,
  });

  const updatedOrder = await OrderModel.findById(order._id).exec();
  const dto = await loadOrderDetailDto(updatedOrder ?? order);
  notifyCustomerOrderCancelled(dto, reason);
  return dto;
}

/** Story 3.5 — order detail scoped to the owning customer (FR-06.8). */
export async function getOrderDetail(userId: string, orderNo: string): Promise<OrderDetailDto> {
  const order = await OrderModel.findOne({ orderNo: orderNo.toUpperCase(), userId }).exec();
  if (!order) {
    throw ApiError.notFound('Không tìm thấy đơn hàng');
  }
  return loadOrderDetailDto(order);
}

/** Story 3.5 — public order lookup by exact orderNo + shippingPhone (FR-06.6). */
export async function lookupPublicOrder(input: unknown): Promise<OrderDetailDto> {
  const data = parseInput(orderLookupSchema, input);
  const order = await findOrderByLookup(data.orderNo, data.shippingPhone);
  return loadOrderDetailDto(order);
}

/** Story 3.5 — guest self-cancel while pending (FR-07.3). */
export async function cancelLookupOrder(input: unknown): Promise<OrderDetailDto> {
  const data = parseInput(lookupCancelSchema, input);
  const order = await findOrderByLookup(data.orderNo, data.shippingPhone);
  return performSelfCancel(order, data.reason, null);
}

/** Story 3.5 — customer self-cancel own order while pending (FR-07.3). */
export async function cancelCustomerOrder(
  user: UserDto,
  orderNo: string,
  input: unknown,
): Promise<OrderDetailDto> {
  const data = parseInput(cancelReasonSchema, input ?? {});
  const order = await OrderModel.findOne({ orderNo: orderNo.trim().toUpperCase(), userId: user.id }).exec();
  if (!order) {
    throw ApiError.notFound('Không tìm thấy đơn hàng');
  }
  return performSelfCancel(order, data.reason, { userId: user.id, email: user.email });
}
