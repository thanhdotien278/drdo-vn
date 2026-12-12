import { z } from 'zod';
import {
  ORDER_STATUSES,
  OrderModel,
  PAYMENT_STATUSES,
  type OrderStatus,
} from '../../models/Order.js';
import { OrderItemModel } from '../../models/OrderItem.js';
import { OrderStatusEventModel } from '../../models/OrderStatusEvent.js';
import { UserModel } from '../../models/User.js';
import type { UserRole } from '../../models/User.js';
import { ApiError } from '../../utils/apiError.js';
import { buildPageMeta, paginationQuerySchema, skipForPage } from '../../utils/pagination.js';
import { parseInput } from '../../utils/validate.js';
import { recordAudit, type AuditActorInput } from '../audit/audit.service.js';
import { accrueForOrder, refundPointsForOrder } from '../loyalty/loyalty.service.js';
import { releaseCouponRedemption } from '../promotions/promotion.service.js';
import { consumeOrderReservation, releaseOrderReservation } from './inventory.js';
import { countItemsByOrder } from './orderItemCounts.js';
import {
  toStaffOrderDetailDto,
  toStaffOrderListItemDto,
  type StaffOrderDetailDto,
  type StaffOrderListItemDto,
} from './order.dto.js';

/**
 * Epic 4 — shared order operations for staff. Employees reach these through
 * `/employee/orders`; Epic 5 mounts the same handlers under `/admin/orders`,
 * so transition and payment rules cannot diverge between roles (FR-13.3).
 */

export interface StaffActor extends AuditActorInput {
  userId: string;
  role: UserRole;
}

/** FR-07.2/07.3 — the only legal moves; anything absent is rejected. */
export const ORDER_STATUS_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  pending: ['processing', 'cancelled'],
  processing: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: [],
};

const emptyToUndefined = (value: unknown) =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

function isValidDateInput(value: string): boolean {
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (dateOnly) {
    const year = Number(dateOnly[1]);
    const month = Number(dateOnly[2]);
    const day = Number(dateOnly[3]);
    const d = new Date(Date.UTC(year, month - 1, day));
    return (
      d.getUTCFullYear() === year &&
      d.getUTCMonth() === month - 1 &&
      d.getUTCDate() === day
    );
  }
  return /^\d{4}-\d{2}-\d{2}T/.test(value) && !Number.isNaN(Date.parse(value));
}

const dateQuerySchema = z.preprocess(
  emptyToUndefined,
  z
    .string()
    .trim()
    .refine(isValidDateInput, {
      message: 'Ngày không hợp lệ',
    })
    .optional(),
);

const staffOrderListQuerySchema = paginationQuerySchema
  .extend({
    page: z.preprocess(emptyToUndefined, paginationQuerySchema.shape.page),
    limit: z.preprocess(emptyToUndefined, paginationQuerySchema.shape.limit),
    q: z.preprocess(emptyToUndefined, z.string().trim().max(100).optional()),
    status: z.preprocess(emptyToUndefined, z.enum(ORDER_STATUSES).optional()),
    paymentStatus: z.preprocess(emptyToUndefined, z.enum(PAYMENT_STATUSES).optional()),
    fromDate: dateQuerySchema,
    toDate: dateQuerySchema,
  })
  .refine(
    (data) => {
      if (!data.fromDate || !data.toDate) return true;
      return parseDateStart(data.fromDate).getTime() <= parseDateEnd(data.toDate).getTime();
    },
    { message: 'Ngày bắt đầu không được lớn hơn ngày kết thúc', path: ['fromDate'] },
  );

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseDateStart(value: string): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Date(`${value}T00:00:00.000Z`);
  }
  return new Date(value);
}

function parseDateEnd(value: string): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Date(`${value}T23:59:59.999Z`);
  }
  return new Date(value);
}

const statusUpdateSchema = z.object({
  status: z.enum(ORDER_STATUSES),
  reason: z.string().trim().max(500).optional(),
  note: z.string().trim().max(500).optional(),
  carrierName: z.preprocess(emptyToUndefined, z.string().trim().max(120).optional()),
  trackingCode: z.preprocess(emptyToUndefined, z.string().trim().max(120).optional()),
});

const paymentUpdateSchema = z.object({
  paymentStatus: z.enum(PAYMENT_STATUSES),
  reason: z.string().trim().max(500).optional(),
  note: z.string().trim().max(500).optional(),
});

async function findOrderByNo(orderNo: string) {
  const order = await OrderModel.findOne({ orderNo: orderNo.toUpperCase() }).exec();
  if (!order) {
    throw ApiError.notFound('Không tìm thấy đơn hàng');
  }
  return order;
}

/** Story 4.1 — all orders for fulfillment, newest first, filterable by search, statuses, and date range. */
export async function listOrdersForStaff(
  query: unknown,
): Promise<{ items: StaffOrderListItemDto[]; meta: ReturnType<typeof buildPageMeta> }> {
  const { page, limit, q, status, paymentStatus, fromDate, toDate } = parseInput(
    staffOrderListQuerySchema,
    query,
    'Tham số truy vấn không hợp lệ',
  );
  const filter: Record<string, unknown> = {};
  if (status) {
    filter.orderStatus = status;
  }
  if (paymentStatus) {
    filter.paymentStatus = paymentStatus;
  }
  if (q) {
    const keyword = new RegExp(escapeRegExp(q), 'i');
    filter.$or = [{ orderNo: keyword }, { shippingPhone: keyword }];
  }
  if (fromDate || toDate) {
    const createdAt: Record<string, Date> = {};
    if (fromDate) createdAt.$gte = parseDateStart(fromDate);
    if (toDate) createdAt.$lte = parseDateEnd(toDate);
    filter.createdAt = createdAt;
  }

  const [orders, total] = await Promise.all([
    OrderModel.find(filter).sort({ createdAt: -1 }).skip(skipForPage(page, limit)).limit(limit).exec(),
    OrderModel.countDocuments(filter).exec(),
  ]);

  const countByOrder = await countItemsByOrder(orders.map((order) => order._id));

  return {
    items: orders.map((order) =>
      toStaffOrderListItemDto(order, countByOrder.get(String(order._id)) ?? 0),
    ),
    meta: buildPageMeta(page, limit, total),
  };
}

/** Story 4.1 — any order detail plus the customer account behind it. */
export async function getOrderForStaff(orderNo: string): Promise<StaffOrderDetailDto> {
  const order = await findOrderByNo(orderNo);
  const [items, events, customer] = await Promise.all([
    OrderItemModel.find({ orderId: order._id }).sort({ createdAt: 1 }).exec(),
    OrderStatusEventModel.find({ orderId: order._id }).sort({ createdAt: 1 }).exec(),
    order.userId ? UserModel.findById(order.userId).exec() : Promise.resolve(null),
  ]);
  return toStaffOrderDetailDto(order, items, events, customer);
}

/**
 * Story 4.2 — the single order state machine. The conditional update on the
 * current status is the decision point: only one concurrent request can move
 * the order, so an invalid or lost race can never touch inventory. Only after
 * the status flips does the Epic 3 reservation marker apply its side effect
 * (`reserved -> deducted` on ship, `reserved -> released` on cancel), which is
 * itself a claim-before-work update — a crash under-applies, never doubles.
 */
export async function transitionOrderStatus(
  orderNo: string,
  input: unknown,
  actor: StaffActor,
): Promise<StaffOrderDetailDto> {
  const data = parseInput(statusUpdateSchema, input);
  const reason = data.reason ?? data.note ?? '';
  const order = await findOrderByNo(orderNo);

  const fromStatus = order.orderStatus;
  const toStatus = data.status;
  if (!ORDER_STATUS_TRANSITIONS[fromStatus].includes(toStatus)) {
    throw new ApiError(400, 'INVALID_STATUS_TRANSITION', 'Không thể chuyển trạng thái đơn hàng', {
      fromStatus,
      toStatus,
    });
  }

  const updateSet: Record<string, unknown> = { orderStatus: toStatus };
  if (toStatus === 'shipped') {
    if (data.carrierName !== undefined) updateSet.carrierName = data.carrierName;
    if (data.trackingCode !== undefined) updateSet.trackingCode = data.trackingCode;
  }

  const moved = await OrderModel.updateOne(
    { _id: order._id, orderStatus: fromStatus },
    { $set: updateSet },
  ).exec();
  if (moved.modifiedCount !== 1) {
    throw new ApiError(409, 'ORDER_STATE_CHANGED', 'Đơn hàng vừa được cập nhật bởi người khác', {
      fromStatus,
      toStatus,
    });
  }

  if (toStatus === 'shipped') {
    try {
      await consumeOrderReservation(order._id);
    } catch (error) {
      const revertSet: Record<string, unknown> = { orderStatus: fromStatus };
      if (data.carrierName !== undefined) revertSet.carrierName = order.carrierName ?? '';
      if (data.trackingCode !== undefined) revertSet.trackingCode = order.trackingCode ?? '';
      await OrderModel.updateOne(
        { _id: order._id, orderStatus: toStatus },
        { $set: revertSet },
      ).exec();
      throw error;
    }
  } else if (toStatus === 'delivered') {
    // Story 5.3 — loyalty accrual runs once per order at `delivered` (FR-18.2).
    // Duplicate-key replay is a silent no-op inside accrueForOrder.
    if (order.userId) {
      await accrueForOrder(order, actor);
    }
  } else if (toStatus === 'cancelled') {
    await releaseOrderReservation(order._id);
    // Epic 9 — pre-shipment cancel frees the coupon usage limits via the
    // claim-before-work `applied → released` flip; no coupon is a no-op.
    await releaseCouponRedemption(order._id);
    // Story 5.4 — refund redeemed loyalty points once per cancelled pre-shipment order.
    await refundPointsForOrder(order, actor);
  }

  await OrderStatusEventModel.create({
    orderId: order._id,
    fromStatus,
    toStatus,
    changedBy: actor.userId,
    reason,
  });

  const previousValue: Record<string, unknown> = { orderStatus: fromStatus };
  const nextValue: Record<string, unknown> = { orderStatus: toStatus };
  if (toStatus === 'shipped') {
    if (data.carrierName !== undefined) {
      previousValue.carrierName = order.carrierName ?? '';
      nextValue.carrierName = data.carrierName;
    }
    if (data.trackingCode !== undefined) {
      previousValue.trackingCode = order.trackingCode ?? '';
      nextValue.trackingCode = data.trackingCode;
    }
  }

  await recordAudit({
    actor,
    action: 'order.status_change',
    entityType: 'order',
    entityId: order._id,
    previousValue,
    nextValue,
    note: reason,
  });

  return getOrderForStaff(orderNo);
}

/**
 * Story 4.4 — manual payment correction after offline verification. Setting
 * the current value is a safe no-op (no audit noise); real changes are claimed
 * conditionally, set/clear `paidAt`, and always write an audit entry.
 */
export async function updateOrderPaymentStatus(
  orderNo: string,
  input: unknown,
  actor: StaffActor,
): Promise<StaffOrderDetailDto> {
  const data = parseInput(paymentUpdateSchema, input);
  const note = data.reason ?? data.note ?? '';
  const order = await findOrderByNo(orderNo);

  const fromStatus = order.paymentStatus;
  const toStatus = data.paymentStatus;
  if (fromStatus === toStatus) {
    return getOrderForStaff(orderNo);
  }

  if (fromStatus === 'paid' && toStatus === 'unpaid') {
    if (actor.role !== 'admin') {
      throw ApiError.forbidden('Chỉ Admin mới có quyền đặt lại trạng thái chưa thanh toán');
    }
    if (!note.trim()) {
      throw ApiError.badRequest('Vui lòng nhập lý do hoàn tác thanh toán');
    }
  }

  const paidAt = toStatus === 'paid' ? new Date() : null;
  const moved = await OrderModel.updateOne(
    { _id: order._id, paymentStatus: fromStatus },
    { $set: { paymentStatus: toStatus, paidAt } },
  ).exec();
  if (moved.modifiedCount !== 1) {
    throw new ApiError(409, 'ORDER_STATE_CHANGED', 'Đơn hàng vừa được cập nhật bởi người khác', {
      fromStatus,
      toStatus,
    });
  }

  await recordAudit({
    actor,
    action: 'order.payment_status_change',
    entityType: 'order',
    entityId: order._id,
    previousValue: { paymentStatus: fromStatus, paidAt: order.paidAt },
    nextValue: { paymentStatus: toStatus, paidAt },
    note,
  });

  return getOrderForStaff(orderNo);
}
