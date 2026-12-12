import { useState } from 'react';
import { Link } from 'react-router-dom';
import { removeCartItem, updateCartItem } from '../api/cart';
import { ApiRequestError } from '../api/client';
import { useCart } from '../cart/CartContext';
import type { CartItem } from '../types/commerce';
import { formatVnd } from '../utils/format';
import { Drawer } from './ui/Drawer';

function drawerItemUnavailable(item: CartItem): string | null {
  if (!item.product || !item.product.purchasable) {
    return 'Sản phẩm không còn kinh doanh.';
  }
  if (!item.product.inStock) {
    return 'Sản phẩm tạm hết hàng.';
  }
  if (item.qty > item.product.availableStock) {
    return `Chỉ còn ${item.product.availableStock} sản phẩm trong kho.`;
  }
  return null;
}

export function CartDrawer() {
  const { cart, status, drawerOpen, closeDrawer, setCart, refresh } = useCart();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleUpdate(itemId: string, qty: number) {
    setError(null);
    setPendingId(itemId);
    try {
      const { data } = await updateCartItem(itemId, qty);
      setCart(data);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Không cập nhật được giỏ hàng.');
      await refresh();
    } finally {
      setPendingId(null);
    }
  }

  async function handleRemove(itemId: string) {
    setError(null);
    setPendingId(itemId);
    try {
      const { data } = await removeCartItem(itemId);
      setCart(data);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : 'Không xoá được sản phẩm.');
      await refresh();
    } finally {
      setPendingId(null);
    }
  }

  const itemCount = cart?.itemCount ?? 0;
  const items = cart?.items ?? [];
  const hasUnavailable = items.some((item) => drawerItemUnavailable(item) !== null);

  return (
    <Drawer open={drawerOpen} onClose={closeDrawer} title={`Giỏ hàng (${itemCount})`} side="right">
      {status === 'loading' ? (
        <p className="py-8 text-center text-sm text-text-muted">Đang tải giỏ hàng…</p>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-4 py-12 text-center">
          <p className="font-display text-lg font-medium text-forest-deep m-0">
            Giỏ hàng đang trống
          </p>
          <p className="text-sm text-text-muted m-0">
            Khám phá các sản phẩm chăm sóc da và thêm vào giỏ nhé.
          </p>
          <Link
            to="/products"
            onClick={closeDrawer}
            className="inline-flex items-center justify-center rounded-full bg-forest px-5 py-2.5 text-sm font-medium text-ivory hover:bg-forest-deep transition-colors"
          >
            Tiếp tục mua sắm
          </Link>
        </div>
      ) : (
        <div className="flex min-h-full flex-col justify-between gap-5">
          <div className="flex flex-col gap-3">
            {error ? (
              <p className="rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger m-0" role="alert">
                {error}
              </p>
            ) : null}

            {items.map((item) => {
              const warning = drawerItemUnavailable(item);
              const pending = pendingId === item.id;
              const maxQty = item.product ? Math.max(1, item.product.availableStock) : 1;
              const variantLabel = item.product?.variantLabel ?? item.variantLabel;
              const itemName = `${item.product?.name ?? 'sản phẩm'}${variantLabel ? ` (${variantLabel})` : ''}`;

              return (
                <article
                  key={item.id}
                  className="flex gap-3 rounded-2xl border border-border bg-surface p-3"
                >
                  <Link
                    to={item.product ? `/products/${item.product.slug}` : '/cart'}
                    onClick={closeDrawer}
                    className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-border bg-sand/40"
                  >
                    {item.product?.imageUrl ? (
                      <img
                        src={item.product.imageUrl}
                        alt={item.product.imageAlt}
                        className="h-full w-full object-cover"
                      />
                    ) : null}
                  </Link>

                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        to={item.product ? `/products/${item.product.slug}` : '/cart'}
                        onClick={closeDrawer}
                        className="truncate text-sm font-medium text-forest-deep hover:text-forest"
                      >
                        {item.product?.name ?? 'Sản phẩm không còn tồn tại'}
                      </Link>
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => handleRemove(item.id)}
                        className="shrink-0 text-xs text-text-muted hover:text-danger disabled:opacity-50"
                        aria-label={`Xoá ${itemName}`}
                      >
                        Xoá
                      </button>
                    </div>

                    {variantLabel ? (
                      <p className="text-xs text-text-muted m-0">Phân loại: {variantLabel}</p>
                    ) : null}

                    {warning ? (
                      <p className="text-xs text-danger m-0" role="alert">
                        {warning}
                      </p>
                    ) : null}

                    <div className="mt-1 flex items-center justify-between gap-2">
                      <div className="inline-flex items-center rounded-full border border-border bg-ivory">
                        <button
                          type="button"
                          disabled={pending || item.qty <= 1}
                          onClick={() => handleUpdate(item.id, item.qty - 1)}
                          aria-label={`Giảm số lượng ${itemName}`}
                          className="inline-flex h-7 w-7 items-center justify-center text-sm text-forest-deep disabled:opacity-40"
                        >
                          −
                        </button>
                        <span className="min-w-[24px] text-center text-xs font-medium text-forest-deep">
                          {item.qty}
                        </span>
                        <button
                          type="button"
                          disabled={pending || item.qty >= maxQty}
                          onClick={() => handleUpdate(item.id, item.qty + 1)}
                          aria-label={`Tăng số lượng ${itemName}`}
                          className="inline-flex h-7 w-7 items-center justify-center text-sm text-forest-deep disabled:opacity-40"
                        >
                          +
                        </button>
                      </div>

                      <span className="text-sm font-semibold text-forest-deep">
                        {formatVnd(item.lineTotal)}
                      </span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          <div className="border-t border-border pt-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm text-text-muted">Tạm tính</span>
              <strong className="font-display text-lg font-semibold text-forest-deep">
                {formatVnd(cart?.subtotal ?? 0)}
              </strong>
            </div>

            {hasUnavailable ? (
              <p className="mb-3 text-xs text-danger m-0">
                Vui lòng cập nhật các sản phẩm không khả dụng trước khi đặt hàng.
              </p>
            ) : null}

            <div className="flex flex-col gap-2">
              <Link
                to="/checkout"
                onClick={(e) => {
                  if (hasUnavailable) {
                    e.preventDefault();
                    return;
                  }
                  closeDrawer();
                }}
                aria-disabled={hasUnavailable}
                className={`inline-flex items-center justify-center rounded-full px-5 py-2.5 text-sm font-medium transition-colors ${
                  hasUnavailable
                    ? 'cursor-not-allowed bg-border text-text-muted'
                    : 'bg-forest text-ivory hover:bg-forest-deep'
                }`}
              >
                Tiến hành thanh toán
              </Link>
              <Link
                to="/cart"
                onClick={closeDrawer}
                className="inline-flex items-center justify-center rounded-full border border-border bg-surface px-5 py-2 text-sm font-medium text-forest-deep hover:border-forest transition-colors"
              >
                Xem giỏ hàng
              </Link>
            </div>
          </div>
        </div>
      )}
    </Drawer>
  );
}
