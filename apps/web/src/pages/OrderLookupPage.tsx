import { useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ApiRequestError } from '../api/client';
import { cancelLookupOrder, lookupOrder } from '../api/orders';
import { VietQrPaymentBox } from '../components/VietQrPaymentBox';
import { Button, Dialog, Input, useToast } from '../components/ui';
import type { OrderDetail } from '../types/commerce';
import { copyText } from '../utils/clipboard';
import { formatVnd } from '../utils/format';
import {
  formatDateTime,
  ORDER_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
} from '../utils/labels';

export function OrderLookupPage() {
  const location = useLocation();
  const { showToast } = useToast();
  const initialOrder = (location.state as { order?: OrderDetail } | null)?.order ?? null;

  const [order, setOrder] = useState<OrderDetail | null>(initialOrder);
  const [justPlaced, setJustPlaced] = useState(Boolean(initialOrder));
  const [orderNo, setOrderNo] = useState(initialOrder?.orderNo ?? '');
  const [shippingPhone, setShippingPhone] = useState(initialOrder?.shipping.phone ?? '');
  const [lookupError, setLookupError] = useState('');
  const [lookingUp, setLookingUp] = useState(false);

  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState('');

  async function handleLookupSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedNo = orderNo.trim().toUpperCase();
    const trimmedPhone = shippingPhone.trim();
    if (!trimmedNo) {
      setLookupError('Vui lòng nhập mã đơn hàng');
      return;
    }
    if (trimmedPhone.length < 8) {
      setLookupError('Vui lòng nhập số điện thoại giao hàng hợp lệ');
      return;
    }

    setLookingUp(true);
    setLookupError('');
    try {
      const res = await lookupOrder({ orderNo: trimmedNo, shippingPhone: trimmedPhone });
      setOrder(res.data);
      setJustPlaced(false);
      setOrderNo(res.data.orderNo);
      setShippingPhone(trimmedPhone);
    } catch (err) {
      setOrder(null);
      setLookupError(
        err instanceof ApiRequestError
          ? err.message
          : 'Không thể tra cứu đơn hàng. Vui lòng thử lại.',
      );
    } finally {
      setLookingUp(false);
    }
  }

  async function handleConfirmCancel() {
    if (!order) return;
    const phone = shippingPhone.trim() || order.shipping.phone;
    setCancelling(true);
    setCancelError('');
    try {
      const res = await cancelLookupOrder({
        orderNo: order.orderNo,
        shippingPhone: phone,
        reason: cancelReason.trim() || undefined,
      });
      setOrder(res.data);
      setJustPlaced(false);
      setCancelOpen(false);
      setCancelReason('');
      showToast('Đã hủy đơn hàng', 'success');
    } catch (err) {
      const msg =
        err instanceof ApiRequestError
          ? err.message
          : 'Không thể hủy đơn hàng. Vui lòng thử lại.';
      setCancelError(msg);
      showToast(msg, 'error');
    } finally {
      setCancelling(false);
    }
  }

  if (!order) {
    return (
      <div className="page-container page">
        <div className="mx-auto max-w-lg">
          <div className="checkout-panel">
            <h1>Tra cứu đơn hàng</h1>
            <p className="muted">
              Nhập mã đơn hàng và số điện thoại nhận hàng để kiểm tra trạng thái, thanh toán VietQR,
              mã vận đơn hoặc hủy đơn khi đơn còn chờ xác nhận.
            </p>
            <form className="mt-4 flex flex-col gap-4" onSubmit={handleLookupSubmit} noValidate>
              <Input
                id="lookup-order-no"
                label="Mã đơn hàng"
                type="text"
                maxLength={40}
                value={orderNo}
                onChange={(e) => setOrderNo(e.target.value)}
                placeholder="Ví dụ: DRD-20261212-0001"
                autoComplete="off"
              />
              <Input
                id="lookup-shipping-phone"
                label="Số điện thoại giao hàng"
                type="tel"
                maxLength={20}
                value={shippingPhone}
                onChange={(e) => setShippingPhone(e.target.value)}
                placeholder="Ví dụ: 0901234567"
                autoComplete="tel"
              />
              {lookupError ? (
                <p className="error-text" role="alert">
                  {lookupError}
                </p>
              ) : null}
              <Button type="submit" fullWidth disabled={lookingUp}>
                {lookingUp ? 'Đang tra cứu…' : 'Tra cứu đơn hàng'}
              </Button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  const { shipping, totals } = order;
  const canSelfCancel = order.orderStatus === 'pending';

  return (
    <div className="page-container page order-detail">
      <div className="order-detail__header">
        <div>
          <h1>{justPlaced ? `Đặt hàng thành công · ${order.orderNo}` : `Đơn hàng ${order.orderNo}`}</h1>
          <p className="muted">
            Đặt lúc {formatDateTime(order.createdAt)}
            {justPlaced ? ' · Lưu mã đơn để tra cứu lại trạng thái đơn hàng bất cứ lúc nào.' : ''}
          </p>
        </div>
        <div className="order-card__status">
          <span className={`status status--${order.orderStatus}`}>
            {ORDER_STATUS_LABELS[order.orderStatus]}
          </span>
          <span className={`status status--pay-${order.paymentStatus}`}>
            {PAYMENT_STATUS_LABELS[order.paymentStatus]}
          </span>
          {canSelfCancel ? (
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                setCancelError('');
                setCancelOpen(true);
              }}
            >
              Hủy đơn hàng
            </Button>
          ) : null}
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setOrder(null);
              setJustPlaced(false);
              setOrderNo('');
              setShippingPhone('');
              setLookupError('');
            }}
          >
            Tra cứu đơn khác
          </Button>
        </div>
      </div>

      <div className="order-detail__layout">
        <div className="order-detail__main">
          <section className="checkout-panel" aria-labelledby="lookup-items-heading">
            <h2 id="lookup-items-heading">Sản phẩm</h2>
            <ul className="order-items">
              {order.items.map((item) => (
                <li key={item.id} className="order-item">
                  <div className="order-item__media">
                    {item.imageUrl ? (
                      <img src={item.imageUrl} alt={item.name} />
                    ) : (
                      <div className="product-card__media-placeholder" aria-hidden="true" />
                    )}
                  </div>
                  <div className="order-item__info">
                    <p className="order-item__name">{item.name}</p>
                    <p className="muted">
                      {item.variantLabel ? `${item.variantLabel} · ` : ''}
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
              {totals.discountAmount > 0 ? (
                <div className="summary-row">
                  <dt>
                    Giảm giá
                    {totals.couponRef ? ` (${totals.couponRef.code})` : ''}
                  </dt>
                  <dd>-{formatVnd(totals.discountAmount)}</dd>
                </div>
              ) : null}
              {totals.pointsDiscountAmount > 0 ? (
                <div className="summary-row">
                  <dt>Điểm thưởng ({totals.pointsRedeemed} điểm)</dt>
                  <dd>-{formatVnd(totals.pointsDiscountAmount)}</dd>
                </div>
              ) : null}
              <div className="summary-row">
                <dt>Phí vận chuyển</dt>
                <dd>{totals.shippingFee === 0 ? 'Miễn phí' : formatVnd(totals.shippingFee)}</dd>
              </div>
              <div className="summary-row summary-row--total">
                <dt>Tổng cộng</dt>
                <dd>{formatVnd(totals.grandTotal)}</dd>
              </div>
            </dl>
          </section>

          <section className="checkout-panel" aria-labelledby="lookup-timeline-heading">
            <h2 id="lookup-timeline-heading">Trạng thái đơn hàng</h2>
            <ol className="timeline">
              {order.timeline.map((event, index) => (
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
          <section className="checkout-panel" aria-labelledby="lookup-shipping-heading">
            <h2 id="lookup-shipping-heading">Giao hàng</h2>
            <p>
              <strong>{shipping.fullName}</strong>
            </p>
            <p className="muted">{shipping.phone}</p>
            <p className="muted">
              {shipping.line1}
              {shipping.line2 ? `, ${shipping.line2}` : ''}, {shipping.ward}, {shipping.district},{' '}
              {shipping.province}
            </p>
            {shipping.contactEmail ? <p className="muted">{shipping.contactEmail}</p> : null}
            {order.notesCustomer ? <p className="muted">Ghi chú: {order.notesCustomer}</p> : null}
          </section>

          <section className="checkout-panel" aria-labelledby="lookup-payment-heading">
            <h2 id="lookup-payment-heading">Thanh toán</h2>
            <p>{PAYMENT_METHOD_LABELS[order.paymentMethod]}</p>
            <p className="muted">{PAYMENT_STATUS_LABELS[order.paymentStatus]}</p>
          </section>

          {order.paymentMethod === 'bank_transfer' &&
          order.paymentStatus === 'unpaid' &&
          order.orderStatus !== 'cancelled' &&
          totals.grandTotal > 0 ? (
            <VietQrPaymentBox orderNo={order.orderNo} amount={totals.grandTotal} />
          ) : null}

          {order.carrierName || order.trackingCode ? (
            <section className="checkout-panel" aria-labelledby="lookup-tracking-heading">
              <h2 id="lookup-tracking-heading">Vận đơn</h2>
              {order.carrierName ? (
                <p>
                  Đơn vị vận chuyển: <strong>{order.carrierName}</strong>
                </p>
              ) : null}
              {order.trackingCode ? (
                <div className="vietqr-box__row">
                  <div>
                    <span className="muted">Mã vận đơn: </span>
                    <strong>{order.trackingCode}</strong>
                  </div>
                  <button
                    type="button"
                    className="button button--outline button--sm"
                    onClick={async () => {
                      const ok = await copyText(order.trackingCode);
                      if (ok) {
                        showToast('Đã sao chép mã vận đơn', 'success');
                      } else {
                        showToast('Không thể sao chép. Vui lòng sao chép thủ công.', 'error');
                      }
                    }}
                  >
                    Sao chép
                  </button>
                </div>
              ) : null}
            </section>
          ) : null}

          <p className="cart-empty__cta">
            <Link className="button button--primary button--full" to="/products">
              Tiếp tục mua sắm
            </Link>
          </p>
        </aside>
      </div>

      <Dialog
        open={cancelOpen}
        onClose={() => {
          if (!cancelling) setCancelOpen(false);
        }}
        title={`Hủy đơn hàng ${order.orderNo}`}
        description="Đơn hàng đang chờ xác nhận sẽ được hủy ngay và hoàn lại tồn kho sản phẩm."
        footer={
          <>
            <Button variant="outline" onClick={() => setCancelOpen(false)} disabled={cancelling}>
              Quay lại
            </Button>
            <Button variant="danger" onClick={handleConfirmCancel} disabled={cancelling}>
              {cancelling ? 'Đang hủy…' : 'Xác nhận hủy đơn'}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-1.5">
          <label htmlFor="lookup-cancel-reason" className="text-sm font-medium text-forest-deep">
            Lý do hủy đơn (tùy chọn)
          </label>
          <textarea
            id="lookup-cancel-reason"
            rows={3}
            maxLength={500}
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            placeholder="Ví dụ: Đổi địa chỉ nhận hàng, đặt nhầm sản phẩm…"
            className="w-full rounded-[8px] border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-forest-deep placeholder:text-text-muted/75 focus:border-forest focus-visible:outline-3 focus-visible:outline-forest focus-visible:outline-offset-2"
          />
        </div>
        {cancelError ? (
          <p className="error-text" role="alert">
            {cancelError}
          </p>
        ) : null}
      </Dialog>
    </div>
  );
}
