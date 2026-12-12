import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiRequestError } from '../../api/client';
import type { staffOrdersApi } from '../../api/staffOrders';
import { StateBlock } from '../StateBlock';
import { Dialog } from '../ui/Dialog';
import { useAsync } from '../../hooks/useAsync';
import type { OrderStatus, StaffOrderDetail } from '../../types/commerce';
import { formatVnd } from '../../utils/format';
import {
  formatDateTime,
  ORDER_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
} from '../../utils/labels';

/**
 * Only the legal next moves are offered; the backend state machine remains
 * authoritative (FR-07, Story 4.2).
 */
const NEXT_ACTIONS: Record<OrderStatus, Array<{ status: OrderStatus; label: string; danger?: boolean; confirm?: string }>> = {
  pending: [
    { status: 'processing', label: 'Xác nhận xử lý' },
    { status: 'cancelled', label: 'Hủy đơn', danger: true, confirm: 'Hủy đơn hàng này? Tồn kho đã giữ sẽ được trả lại.' },
  ],
  processing: [
    { status: 'shipped', label: 'Giao hàng' },
    { status: 'cancelled', label: 'Hủy đơn', danger: true, confirm: 'Hủy đơn hàng này? Tồn kho đã giữ sẽ được trả lại.' },
  ],
  shipped: [
    { status: 'delivered', label: 'Đã giao hàng', confirm: 'Xác nhận đơn đã giao thành công? Thao tác này không thể hoàn tác.' },
  ],
  delivered: [],
  cancelled: [],
};

const INVENTORY_STATE_LABELS: Record<StaffOrderDetail['inventoryState'], string> = {
  reserved: 'Đang giữ hàng',
  deducted: 'Đã trừ kho',
  released: 'Đã trả hàng giữ',
};

interface StaffOrderDetailPageProps {
  listPath: string;
  api: ReturnType<typeof staffOrdersApi>;
  allowPaymentRevert?: boolean;
}

/** Shared staff order detail — identical for `/employee/orders` and `/admin/orders`. */
export function StaffOrderDetailPage({
  listPath,
  api,
  allowPaymentRevert = false,
}: StaffOrderDetailPageProps) {
  const { orderNo = '' } = useParams();
  const order = useAsync<StaffOrderDetail>(
    async () => (await api.fetchOrder(orderNo)).data,
    [orderNo],
  );
  const [note, setNote] = useState('');
  const [shipDialogOpen, setShipDialogOpen] = useState(false);
  const [revertDialogOpen, setRevertDialogOpen] = useState(false);
  const [revertReason, setRevertReason] = useState('');
  const [carrierName, setCarrierName] = useState('');
  const [trackingCode, setTrackingCode] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState(false);

  function closeShipDialog() {
    if (pendingAction) return;
    setActionError(null);
    setShipDialogOpen(false);
  }

  function closeRevertDialog() {
    if (pendingAction) return;
    setActionError(null);
    setRevertDialogOpen(false);
  }

  async function runAction(action: () => Promise<unknown>) {
    setActionError(null);
    setPendingAction(true);
    try {
      await action();
      setNote('');
      setRevertReason('');
      setCarrierName('');
      setTrackingCode('');
      setShipDialogOpen(false);
      setRevertDialogOpen(false);
      order.reload();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Thao tác thất bại');
    } finally {
      setPendingAction(false);
    }
  }

  if (order.status === 'loading') {
    return (
      <div className="page-container page">
        <StateBlock title="Đang tải đơn hàng…" />
      </div>
    );
  }

  if (order.status === 'error' || !order.data) {
    const status = order.error instanceof ApiRequestError ? order.error.status : null;
    const notFound = status === 404;
    const title =
      status === 401
        ? 'Phiên đăng nhập đã hết hạn'
        : status === 403
          ? 'Không có quyền truy cập'
          : notFound
            ? 'Không tìm thấy đơn hàng'
            : 'Không tải được đơn hàng';
    const description =
      status === 401
        ? 'Vui lòng đăng nhập lại để xem chi tiết đơn hàng.'
        : status === 403
          ? 'Tài khoản của bạn không có quyền xem đơn hàng này.'
          : notFound
            ? undefined
            : order.error?.message;
    return (
      <div className="page-container page">
        <StateBlock
          title={title}
          description={description}
          actionLabel={notFound || status === 401 || status === 403 ? undefined : 'Thử lại'}
          onAction={notFound || status === 401 || status === 403 ? undefined : order.reload}
        />
      </div>
    );
  }

  const data = order.data;
  const { shipping, totals, customer } = data;
  const actions = NEXT_ACTIONS[data.orderStatus];

  return (
    <div className="page-container page order-detail">
      <nav className="breadcrumb" aria-label="Đường dẫn">
        <Link to={listPath}>Đơn hàng</Link>
        <span aria-hidden="true">/</span>
        <span>{data.orderNo}</span>
      </nav>

      <div className="order-detail__header">
        <div>
          <h1>Đơn hàng {data.orderNo}</h1>
          <p className="muted">Đặt lúc {formatDateTime(data.createdAt)}</p>
        </div>
        <div className="order-card__status">
          <span className={`status status--${data.orderStatus}`}>
            {ORDER_STATUS_LABELS[data.orderStatus]}
          </span>
          <span className={`status status--pay-${data.paymentStatus}`}>
            {PAYMENT_STATUS_LABELS[data.paymentStatus]}
          </span>
        </div>
      </div>

      <div className="order-detail__layout">
        <div className="order-detail__main">
          <section className="checkout-panel" aria-labelledby="items-heading">
            <h2 id="items-heading">Sản phẩm</h2>
            <ul className="order-items">
              {data.items.map((item) => (
                <li key={item.id} className="order-item">
                  <div className="order-item__info">
                    <p className="order-item__name">
                      {item.name}
                      {item.variantLabel ? ` — ${item.variantLabel}` : ''}
                    </p>
                    <p className="muted">
                      SKU: {item.sku} · {formatVnd(item.unitPrice)} × {item.qty}
                    </p>
                  </div>
                  <p className="price price--current">{formatVnd(item.lineTotal)}</p>
                </li>
              ))}
            </ul>
            <dl className="summary-rows">
              <div className="summary-row">
                <dt>Tạm tính</dt>
                <dd>{formatVnd(totals.subtotal)}</dd>
              </div>
              <div className="summary-row">
                <dt>
                  Giảm giá
                  {totals.couponRef ? ` (${totals.couponRef.code})` : ''}
                </dt>
                <dd>{totals.discountAmount > 0 ? `-${formatVnd(totals.discountAmount)}` : formatVnd(0)}</dd>
              </div>
              {totals.couponRef ? (
                <div className="summary-row">
                  <dt>Mã giảm giá (chỉ đọc)</dt>
                  <dd>
                    {totals.couponRef.code} ·{' '}
                    {totals.couponRef.discountType === 'percentage'
                      ? `${totals.couponRef.discountValue}%`
                      : formatVnd(totals.couponRef.discountValue)}
                    {totals.couponRef.maxDiscountAmount != null
                      ? ` (tối đa ${formatVnd(totals.couponRef.maxDiscountAmount)})`
                      : ''}
                  </dd>
                </div>
              ) : null}
              <div className="summary-row">
                <dt>Điểm thưởng ({totals.pointsRedeemed} điểm)</dt>
                <dd>
                  {totals.pointsDiscountAmount > 0
                    ? `-${formatVnd(totals.pointsDiscountAmount)}`
                    : formatVnd(0)}
                </dd>
              </div>
              <div className="summary-row">
                <dt>Phí vận chuyển</dt>
                <dd>{formatVnd(totals.shippingFee)}</dd>
              </div>
              <div className="summary-row summary-row--total">
                <dt>Tổng cộng</dt>
                <dd>{formatVnd(totals.grandTotal)}</dd>
              </div>
            </dl>
          </section>

          <section className="checkout-panel" aria-labelledby="timeline-heading">
            <h2 id="timeline-heading">Trạng thái đơn hàng</h2>
            <ol className="timeline">
              {data.timeline.map((event, index) => (
                <li key={index} className="timeline__item">
                  <span className="timeline__dot" aria-hidden="true" />
                  <div>
                    <p>
                      <strong>{ORDER_STATUS_LABELS[event.toStatus]}</strong>
                    </p>
                    {event.reason ? <p className="muted">{event.reason}</p> : null}
                    <p className="muted">{formatDateTime(event.createdAt)}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="order-detail__side">
          <section className="checkout-panel" aria-labelledby="actions-heading">
            <h2 id="actions-heading">Thao tác</h2>
            <div className="form-field">
              <label htmlFor="action-note">Ghi chú / lý do (không bắt buộc)</label>
              <input
                id="action-note"
                type="text"
                value={note}
                maxLength={500}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Ví dụ: đã gọi xác nhận với khách"
              />
            </div>
            {!shipDialogOpen && !revertDialogOpen && actionError ? (
              <p className="error-text" role="alert">
                {actionError}
              </p>
            ) : null}
            {actions.length > 0 ? (
              <div className="order-actions">
                {actions.map((action) => (
                  <button
                    key={action.status}
                    type="button"
                    className={action.danger ? 'button button--danger' : 'button button--primary'}
                    disabled={pendingAction}
                    onClick={() => {
                      if (action.status === 'shipped') {
                        setActionError(null);
                        setCarrierName(data.carrierName || '');
                        setTrackingCode(data.trackingCode || '');
                        setShipDialogOpen(true);
                        return;
                      }
                      if (action.confirm && !window.confirm(action.confirm)) return;
                      void runAction(() =>
                        api.updateStatus(data.orderNo, action.status, note.trim()),
                      );
                    }}
                  >
                    {action.label}
                  </button>
                ))}
              </div>
            ) : (
              <p className="muted">Đơn hàng đã ở trạng thái cuối — không còn thao tác.</p>
            )}
          </section>

          <section className="checkout-panel" aria-labelledby="shipping-heading">
            <h2 id="shipping-heading">Giao hàng</h2>
            <p>
              <strong>{shipping.fullName}</strong>
            </p>
            <p className="muted">{shipping.phone}</p>
            <p className="muted">
              {shipping.line1}
              {shipping.line2 ? `, ${shipping.line2}` : ''}, {shipping.ward}, {shipping.district},{' '}
              {shipping.province}
            </p>
            <p className="muted">{shipping.contactEmail}</p>
            {data.notesCustomer ? <p className="muted">Ghi chú: {data.notesCustomer}</p> : null}
            {customer ? (
              <p className="muted">
                Tài khoản: {customer.fullName} · {customer.email}
                {customer.phone ? ` · ${customer.phone}` : ''}
              </p>
            ) : (
              <p className="muted">
                Loại khách: <strong>Khách vãng lai (Guest)</strong>
              </p>
            )}
            <p className="muted">
              Đơn vị vận chuyển: <strong>{data.carrierName || 'Chưa cập nhật'}</strong>
            </p>
            <p className="muted">
              Mã vận đơn: <strong>{data.trackingCode || 'Chưa cập nhật'}</strong>
            </p>
            {data.notesInternal ? <p className="muted">Nội bộ: {data.notesInternal}</p> : null}
          </section>

          <section className="checkout-panel" aria-labelledby="payment-heading">
            <h2 id="payment-heading">Thanh toán</h2>
            <p>{PAYMENT_METHOD_LABELS[data.paymentMethod]}</p>
            <p className="muted">{PAYMENT_STATUS_LABELS[data.paymentStatus]}</p>
            {data.paidAt ? (
              <p className="muted">Thanh toán lúc {formatDateTime(data.paidAt)}</p>
            ) : null}
            <p className="muted">Tồn kho: {INVENTORY_STATE_LABELS[data.inventoryState]}</p>
            {data.paymentStatus === 'unpaid' ? (
              <button
                type="button"
                className="button button--outline"
                disabled={pendingAction}
                onClick={() => {
                  if (!window.confirm('Xác nhận đã nhận thanh toán cho đơn này?')) return;
                  void runAction(() => api.updatePayment(data.orderNo, 'paid', note.trim()));
                }}
              >
                Xác nhận đã thanh toán
              </button>
            ) : allowPaymentRevert ? (
              <button
                type="button"
                className="button button--outline"
                disabled={pendingAction}
                onClick={() => {
                  setActionError(null);
                  setRevertReason(note.trim());
                  setRevertDialogOpen(true);
                }}
              >
                Đặt lại chưa thanh toán
              </button>
            ) : null}
          </section>
        </aside>
      </div>
      <Dialog
        open={shipDialogOpen}
        onClose={closeShipDialog}
        title="Giao hàng & Nhập vận đơn"
        description={`Xác nhận chuyển đơn ${data.orderNo} sang trạng thái Đang giao hàng.`}
        footer={
          <>
            <button
              type="button"
              className="button button--outline"
              disabled={pendingAction}
              onClick={closeShipDialog}
            >
              Hủy
            </button>
            <button
              type="submit"
              form="ship-order-form"
              className="button button--primary"
              disabled={pendingAction}
            >
              {pendingAction ? 'Đang xử lý…' : 'Xác nhận giao hàng'}
            </button>
          </>
        }
      >
        <form
          id="ship-order-form"
          className="stack"
          onSubmit={(event) => {
            event.preventDefault();
            void runAction(() =>
              api.updateStatus(data.orderNo, 'shipped', {
                note: note.trim(),
                carrierName: carrierName.trim(),
                trackingCode: trackingCode.trim(),
              }),
            );
          }}
        >
          <div className="form-field">
            <label htmlFor="ship-carrier-name">Đơn vị vận chuyển</label>
            <input
              id="ship-carrier-name"
              type="text"
              value={carrierName}
              maxLength={120}
              onChange={(event) => setCarrierName(event.target.value)}
              placeholder="Ví dụ: Giao Hàng Nhanh, GHTK, Viettel Post"
            />
          </div>
          <div className="form-field">
            <label htmlFor="ship-tracking-code">Mã vận đơn</label>
            <input
              id="ship-tracking-code"
              type="text"
              value={trackingCode}
              maxLength={120}
              onChange={(event) => setTrackingCode(event.target.value)}
              placeholder="Ví dụ: GHN-123456789"
            />
          </div>
          {actionError ? (
            <p className="error-text" role="alert">
              {actionError}
            </p>
          ) : null}
        </form>
      </Dialog>
      <Dialog
        open={revertDialogOpen}
        onClose={closeRevertDialog}
        title="Hoàn tác trạng thái thanh toán"
        description={`Đặt lại đơn ${data.orderNo} về trạng thái chưa thanh toán.`}
        footer={
          <>
            <button
              type="button"
              className="button button--outline"
              disabled={pendingAction}
              onClick={closeRevertDialog}
            >
              Hủy
            </button>
            <button
              type="submit"
              form="revert-payment-form"
              className="button button--danger"
              disabled={pendingAction}
            >
              {pendingAction ? 'Đang xử lý…' : 'Xác nhận hoàn tác'}
            </button>
          </>
        }
      >
        <form
          id="revert-payment-form"
          className="stack"
          onSubmit={(event) => {
            event.preventDefault();
            const trimmedReason = revertReason.trim();
            if (!trimmedReason) {
              setActionError('Vui lòng nhập lý do hoàn tác thanh toán');
              return;
            }
            void runAction(() =>
              api.updatePayment(data.orderNo, 'unpaid', { reason: trimmedReason }),
            );
          }}
        >
          <div className="form-field">
            <label htmlFor="revert-payment-reason">Lý do hoàn tác (bắt buộc)</label>
            <input
              id="revert-payment-reason"
              type="text"
              value={revertReason}
              maxLength={500}
              onChange={(event) => setRevertReason(event.target.value)}
              placeholder="Ví dụ: Khách chuyển khoản nhầm số tiền"
            />
          </div>
          {actionError ? (
            <p className="error-text" role="alert">
              {actionError}
            </p>
          ) : null}
        </form>
      </Dialog>
    </div>
  );
}
