import { Link, useLocation } from 'react-router-dom';
import { StateBlock } from '../components/StateBlock';
import { VietQrPaymentBox } from '../components/VietQrPaymentBox';
import type { OrderDetail } from '../types/commerce';
import { formatVnd } from '../utils/format';
import {
  formatDateTime,
  ORDER_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
} from '../utils/labels';

export function OrderLookupPage() {
  const location = useLocation();
  const order = (location.state as { order?: OrderDetail } | null)?.order ?? null;

  if (!order) {
    return (
      <div className="page-container page">
        <StateBlock
          title="Tra cứu đơn hàng"
          description="Vui lòng đặt hàng hoặc đăng nhập để xem chi tiết đơn hàng của bạn."
        />
        <p className="cart-empty__cta">
          <Link className="button button--primary" to="/products">
            Tiếp tục mua sắm
          </Link>
        </p>
      </div>
    );
  }

  const { shipping, totals } = order;

  return (
    <div className="page-container page order-detail">
      <div className="order-detail__header">
        <div>
          <h1>Đặt hàng thành công · {order.orderNo}</h1>
          <p className="muted">Đặt lúc {formatDateTime(order.createdAt)}</p>
        </div>
        <div className="order-card__status">
          <span className={`status status--${order.orderStatus}`}>
            {ORDER_STATUS_LABELS[order.orderStatus]}
          </span>
          <span className={`status status--pay-${order.paymentStatus}`}>
            {PAYMENT_STATUS_LABELS[order.paymentStatus]}
          </span>
        </div>
      </div>

      <div className="order-detail__layout">
        <div className="order-detail__main">
          <section className="checkout-panel" aria-labelledby="items-heading">
            <h2 id="items-heading">Sản phẩm</h2>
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
        </div>

        <aside className="order-detail__side">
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
            {shipping.contactEmail ? <p className="muted">{shipping.contactEmail}</p> : null}
            {order.notesCustomer ? <p className="muted">Ghi chú: {order.notesCustomer}</p> : null}
          </section>

          <section className="checkout-panel" aria-labelledby="payment-heading">
            <h2 id="payment-heading">Thanh toán</h2>
            <p>{PAYMENT_METHOD_LABELS[order.paymentMethod]}</p>
            <p className="muted">{PAYMENT_STATUS_LABELS[order.paymentStatus]}</p>
          </section>

          {order.paymentMethod === 'bank_transfer' &&
          order.paymentStatus === 'unpaid' &&
          order.orderStatus !== 'cancelled' &&
          totals.grandTotal > 0 ? (
            <VietQrPaymentBox orderNo={order.orderNo} amount={totals.grandTotal} />
          ) : null}

          <p className="cart-empty__cta">
            <Link className="button button--primary button--full" to="/products">
              Tiếp tục mua sắm
            </Link>
          </p>
        </aside>
      </div>
    </div>
  );
}
