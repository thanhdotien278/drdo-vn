import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ApiRequestError } from '../../api/client';
import type { staffOrdersApi } from '../../api/staffOrders';
import { Pagination } from '../Pagination';
import { StateBlock } from '../StateBlock';
import { useAsync } from '../../hooks/useAsync';
import type { PageMeta } from '../../types/catalog';
import type { OrderStatus, PaymentStatus, StaffOrderListItem } from '../../types/commerce';
import { formatVnd } from '../../utils/format';
import { formatDateTime, ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS } from '../../utils/labels';

const STATUS_OPTIONS: Array<{ value: OrderStatus | ''; label: string }> = [
  { value: '', label: 'Tất cả trạng thái' },
  { value: 'pending', label: ORDER_STATUS_LABELS.pending },
  { value: 'processing', label: ORDER_STATUS_LABELS.processing },
  { value: 'shipped', label: ORDER_STATUS_LABELS.shipped },
  { value: 'delivered', label: ORDER_STATUS_LABELS.delivered },
  { value: 'cancelled', label: ORDER_STATUS_LABELS.cancelled },
];

const PAYMENT_OPTIONS: Array<{ value: PaymentStatus | ''; label: string }> = [
  { value: '', label: 'Tất cả thanh toán' },
  { value: 'unpaid', label: PAYMENT_STATUS_LABELS.unpaid },
  { value: 'paid', label: PAYMENT_STATUS_LABELS.paid },
];

interface StaffOrdersPageProps {
  title: string;
  listPath: string;
  api: ReturnType<typeof staffOrdersApi>;
}

function getOrderListErrorMessage(error: Error | null): {
  title: string;
  description?: string;
  retryable: boolean;
} {
  if (error instanceof ApiRequestError) {
    if (error.status === 401) {
      return {
        title: 'Phiên đăng nhập đã hết hạn',
        description: 'Vui lòng đăng nhập lại để tiếp tục xem danh sách đơn hàng.',
        retryable: false,
      };
    }
    if (error.status === 403) {
      return {
        title: 'Không có quyền truy cập',
        description: 'Tài khoản của bạn không có quyền xem khu vực đơn hàng này.',
        retryable: false,
      };
    }
  }
  return {
    title: 'Không tải được đơn hàng',
    description: error?.message,
    retryable: true,
  };
}

/** Shared staff order list — used by both `/employee/orders` and `/admin/orders`. */
export function StaffOrdersPage({ title, listPath, api }: StaffOrdersPageProps) {
  const [searchInput, setSearchInput] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<OrderStatus | ''>('');
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus | ''>('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);

  const dateRangeInvalid = Boolean(fromDate && toDate && fromDate > toDate);

  const orders = useAsync<{ items: StaffOrderListItem[]; meta: PageMeta }>(
    () =>
      dateRangeInvalid
        ? Promise.resolve({
            items: [],
            meta: { page: 1, limit: 10, total: 0, totalPages: 0, hasNextPage: false, hasPrevPage: false },
          })
        : api.fetchOrders({ q, status, paymentStatus, fromDate, toDate, page }),
    [q, status, paymentStatus, fromDate, toDate, page, dateRangeInvalid],
  );

  const hasFilters = Boolean(q || searchInput || status || paymentStatus || fromDate || toDate);

  function handleSearchSubmit(event: FormEvent) {
    event.preventDefault();
    setQ(searchInput.trim());
    setPage(1);
  }

  function handleResetFilters() {
    setSearchInput('');
    setQ('');
    setStatus('');
    setPaymentStatus('');
    setFromDate('');
    setToDate('');
    setPage(1);
  }

  const errorInfo = orders.status === 'error' ? getOrderListErrorMessage(orders.error) : null;

  return (
    <div className="page-container page orders-page">
      <h1>{title}</h1>

      <form className="staff-toolbar" onSubmit={handleSearchSubmit}>
        <div className="form-field">
          <label htmlFor="order-search-q">Tìm mã đơn / SĐT</label>
          <input
            id="order-search-q"
            type="search"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Ví dụ: DRD-2026 hoặc 0912..."
          />
        </div>
        <div className="form-field">
          <label htmlFor="order-status-filter">Trạng thái đơn hàng</label>
          <select
            id="order-status-filter"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as OrderStatus | '');
              setPage(1);
            }}
          >
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <div className="form-field">
          <label htmlFor="order-payment-filter">Thanh toán</label>
          <select
            id="order-payment-filter"
            value={paymentStatus}
            onChange={(event) => {
              setPaymentStatus(event.target.value as PaymentStatus | '');
              setPage(1);
            }}
          >
            {PAYMENT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <div className="form-field">
          <label htmlFor="order-from-date">Từ ngày</label>
          <input
            id="order-from-date"
            type="date"
            value={fromDate}
            onChange={(event) => {
              setFromDate(event.target.value);
              setPage(1);
            }}
          />
        </div>
        <div className="form-field">
          <label htmlFor="order-to-date">Đến ngày</label>
          <input
            id="order-to-date"
            type="date"
            value={toDate}
            onChange={(event) => {
              setToDate(event.target.value);
              setPage(1);
            }}
          />
        </div>
        <div className="staff-toolbar__actions">
          <button type="submit" className="button button--primary">
            Tìm kiếm
          </button>
          {hasFilters ? (
            <button type="button" className="button button--outline" onClick={handleResetFilters}>
              Đặt lại
            </button>
          ) : null}
        </div>
      </form>

      {dateRangeInvalid ? (
        <p className="error-text" role="alert">
          Ngày bắt đầu không được lớn hơn ngày kết thúc.
        </p>
      ) : orders.status === 'loading' ? (
        <StateBlock title="Đang tải đơn hàng…" />
      ) : orders.status === 'error' ? (
        <StateBlock
          title={errorInfo!.title}
          description={errorInfo!.description}
          actionLabel={errorInfo!.retryable ? 'Thử lại' : undefined}
          onAction={errorInfo!.retryable ? orders.reload : undefined}
        />
      ) : (orders.data?.items.length ?? 0) === 0 ? (
        <StateBlock
          title="Không có đơn hàng nào"
          description="Chưa có đơn hàng phù hợp với bộ lọc hiện tại."
        />
      ) : (
        <>
          <ul className="order-list">
            {orders.data!.items.map((order) => (
              <li key={order.id}>
                <Link className="order-card" to={`${listPath}/${order.orderNo}`}>
                  <div className="order-card__main">
                    <p className="order-card__no">
                      {order.orderNo}{' '}
                      {order.isGuest ? <span className="status status--guest">Khách vãng lai</span> : null}
                    </p>
                    <p className="muted">
                      {order.customerName} · {order.shippingPhone} · {formatDateTime(order.createdAt)} ·{' '}
                      {order.itemCount} sản phẩm
                    </p>
                  </div>
                  <div className="order-card__status">
                    <span className={`status status--${order.orderStatus}`}>
                      {ORDER_STATUS_LABELS[order.orderStatus]}
                    </span>
                    <span className={`status status--pay-${order.paymentStatus}`}>
                      {PAYMENT_STATUS_LABELS[order.paymentStatus]}
                    </span>
                  </div>
                  <p className="order-card__total price price--current">
                    {formatVnd(order.grandTotal)}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
          {orders.data && orders.data.meta.totalPages > 1 ? (
            <Pagination
              meta={orders.data.meta}
              onPageChange={(next) => {
                setPage(next);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          ) : null}
        </>
      )}
    </div>
  );
}
