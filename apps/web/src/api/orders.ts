import type {
  CheckoutInput,
  CheckoutItemInput,
  OrderDetail,
  OrderListItem,
  OrderPreview,
} from '../types/commerce';
import type { PageMeta } from '../types/catalog';
import { apiGet, apiRequest } from './client';

export function previewOrder(
  input: { pointsToRedeem?: number; couponCode?: string; items?: CheckoutItemInput[] } = {},
): Promise<{ data: OrderPreview }> {
  return apiRequest<OrderPreview>('POST', '/orders/preview', { body: input });
}

export function createOrder(input: CheckoutInput, idempotencyKey: string): Promise<{ data: OrderDetail }> {
  return apiRequest<OrderDetail>('POST', '/orders', { body: input, idempotencyKey });
}

export async function fetchOrders(
  page = 1,
  limit = 10,
): Promise<{ items: OrderListItem[]; meta: PageMeta }> {
  const result = await apiGet<OrderListItem[]>('/orders', { page, limit });
  return { items: result.data, meta: result.meta as PageMeta };
}

export function fetchOrder(orderNo: string): Promise<{ data: OrderDetail }> {
  return apiGet<OrderDetail>(`/orders/${encodeURIComponent(orderNo)}`);
}

export function lookupOrder(input: {
  orderNo: string;
  shippingPhone: string;
}): Promise<{ data: OrderDetail }> {
  return apiRequest<OrderDetail>('POST', '/orders/lookup', { body: input });
}

export function cancelLookupOrder(input: {
  orderNo: string;
  shippingPhone: string;
  reason?: string;
}): Promise<{ data: OrderDetail }> {
  return apiRequest<OrderDetail>('POST', '/orders/lookup/cancel', { body: input });
}

export function cancelOrder(orderNo: string, reason?: string): Promise<{ data: OrderDetail }> {
  return apiRequest<OrderDetail>('POST', `/orders/${encodeURIComponent(orderNo)}/cancel`, {
    body: reason ? { reason } : {},
  });
}
