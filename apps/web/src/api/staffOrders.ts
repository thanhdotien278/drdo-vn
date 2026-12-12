import type { PageMeta } from '../types/catalog';
import type {
  OrderStatus,
  PaymentStatus,
  StaffOrderDetail,
  StaffOrderListItem,
  UpdateOrderStatusInput,
} from '../types/commerce';
import { apiGet, apiRequest } from './client';

/**
 * Epic 4/5 — the same order endpoints exist under `/employee` and `/admin`
 * with identical semantics; the area only changes the URL prefix.
 */
export type StaffArea = 'employee' | 'admin';

export interface StaffOrderQuery {
  q?: string;
  status?: OrderStatus | '';
  paymentStatus?: PaymentStatus | '';
  fromDate?: string;
  toDate?: string;
  page?: number;
  limit?: number;
}

export function staffOrdersApi(area: StaffArea) {
  const base = `/${area}/orders`;
  return {
    async fetchOrders(
      query: StaffOrderQuery = {},
    ): Promise<{ items: StaffOrderListItem[]; meta: PageMeta }> {
      const result = await apiGet<StaffOrderListItem[]>(base, {
        q: query.q?.trim() || undefined,
        status: query.status || undefined,
        paymentStatus: query.paymentStatus || undefined,
        fromDate: query.fromDate || undefined,
        toDate: query.toDate || undefined,
        page: query.page,
        limit: query.limit ?? 10,
      });
      return { items: result.data, meta: result.meta as PageMeta };
    },

    fetchOrder(orderNo: string): Promise<{ data: StaffOrderDetail }> {
      return apiGet<StaffOrderDetail>(`${base}/${encodeURIComponent(orderNo)}`);
    },

    updateStatus(
      orderNo: string,
      status: OrderStatus,
      noteOrInput?: string | UpdateOrderStatusInput,
    ): Promise<{ data: StaffOrderDetail }> {
      const input: UpdateOrderStatusInput =
        typeof noteOrInput === 'string' ? { note: noteOrInput } : (noteOrInput ?? {});
      const note = input.note?.trim();
      const carrierName = input.carrierName?.trim();
      const trackingCode = input.trackingCode?.trim();
      return apiRequest<StaffOrderDetail>('PATCH', `${base}/${encodeURIComponent(orderNo)}/status`, {
        body: {
          status,
          ...(note ? { note } : {}),
          ...(carrierName !== undefined && carrierName !== '' ? { carrierName } : {}),
          ...(trackingCode !== undefined && trackingCode !== '' ? { trackingCode } : {}),
        },
      });
    },

    updatePayment(
      orderNo: string,
      paymentStatus: PaymentStatus,
      noteOrOptions?: string | { note?: string; reason?: string },
    ): Promise<{ data: StaffOrderDetail }> {
      const options =
        typeof noteOrOptions === 'string' ? { note: noteOrOptions } : (noteOrOptions ?? {});
      const note = options.note?.trim();
      const reason = options.reason?.trim();
      return apiRequest<StaffOrderDetail>(
        'PATCH',
        `${base}/${encodeURIComponent(orderNo)}/payment`,
        {
          body: {
            paymentStatus,
            ...(note ? { note } : {}),
            ...(reason ? { reason } : {}),
          },
        },
      );
    },
  };
}
