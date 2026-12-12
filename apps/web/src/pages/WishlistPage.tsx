import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiRequestError } from '../api/client';
import { moveWishlistToCart, removeWishlistItem } from '../api/wishlist';
import { useCart } from '../cart/CartContext';
import { StateBlock } from '../components/StateBlock';
import { Button, Dialog, useToast } from '../components/ui';
import { useWishlist } from '../wishlist/WishlistContext';
import type { WishlistItem } from '../types/engagement';
import { formatRating, formatVnd } from '../utils/format';

/** Story 6.1 — persistent wishlist with UX-DR6 Product Card grid & variant move-to-cart. */
export function WishlistPage() {
  const { items, status, setItems, refresh } = useWishlist();
  const { setCart, openDrawer } = useCart();
  const { showToast } = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pickerItem, setPickerItem] = useState<WishlistItem | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState<string>('');

  async function run(productId: string, action: () => Promise<void>) {
    setBusyId(productId);
    setError(null);
    try {
      await action();
    } catch (caught) {
      const message = caught instanceof ApiRequestError ? caught.message : 'Thao tác thất bại';
      setError(message);
      showToast(message, 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function executeMove(item: WishlistItem, variantId?: string) {
    await run(item.product.id, async () => {
      const { data } = await moveWishlistToCart(item.product.id, variantId);
      setItems(data.wishlist);
      setCart(data.cart);
      setPickerItem(null);
      openDrawer();
      showToast(`Đã chuyển "${item.product.name}" vào giỏ hàng`, 'success');
    });
  }

  function handleMove(item: WishlistItem) {
    const variants = item.product.variants ?? [];
    if (variants.length >= 2) {
      const firstInStock = variants.find((v) => v.inStock);
      setSelectedVariantId(firstInStock?.id ?? '');
      setPickerItem(item);
      return;
    }
    void executeMove(item, variants[0]?.id);
  }

  function handleRemove(item: WishlistItem) {
    void run(item.product.id, async () => {
      const { data } = await removeWishlistItem(item.product.id);
      setItems(data);
      showToast(`Đã xóa "${item.product.name}" khỏi yêu thích`, 'info');
    });
  }

  if (status === 'loading' && items === null) {
    return (
      <>
        <h1>Yêu thích</h1>
        <StateBlock title="Đang tải danh sách yêu thích…" />
      </>
    );
  }

  if (items === null) {
    return (
      <>
        <h1>Yêu thích</h1>
        <StateBlock
          title="Không tải được danh sách yêu thích"
          actionLabel="Thử lại"
          onAction={() => void refresh()}
        />
      </>
    );
  }

  return (
    <div>
      <div className="admin-page__header">
        <h1>Yêu thích</h1>
        <Link className="button button--outline" to="/products">
          Tiếp tục mua sắm
        </Link>
      </div>

      {error ? (
        <p className="error-text" role="alert">
          {error}
        </p>
      ) : null}

      {items.length === 0 ? (
        <StateBlock
          title="Danh sách yêu thích trống"
          description="Lưu sản phẩm bạn quan tâm để mua sau."
          actionLabel={undefined}
        />
      ) : (
        <div className="product-grid" data-testid="wishlist-grid">
          {items.map((item) => {
            const { product } = item;
            const busy = busyId === product.id;
            const skinChips = (product.skinTypes ?? []).slice(0, 2);
            const discountPercent = product.discountPercent ?? 0;
            const showRange =
              Boolean(product.hasMultiplePrices) &&
              product.minPrice !== undefined &&
              product.maxPrice !== undefined &&
              product.minPrice < product.maxPrice;

            return (
              <article key={item.id} className="product-card flex flex-col">
                <Link className="product-card__link !h-auto flex-1" to={`/products/${product.slug}`}>
                  <div className="product-card__media">
                    {product.imageUrl ? (
                      <img src={product.imageUrl} alt={product.imageAlt || product.name} loading="lazy" />
                    ) : (
                      <div className="product-card__media-placeholder" aria-hidden="true" />
                    )}
                    {!product.inStock ? (
                      <span className="badge badge--muted">Hết hàng</span>
                    ) : discountPercent > 0 ? (
                      <span className="badge badge--sale">-{discountPercent}%</span>
                    ) : null}
                  </div>
                  <div className="product-card__body">
                    <p className="product-card__brand">{product.brand?.name ?? 'Không rõ thương hiệu'}</p>
                    <h3 className="product-card__name">{product.name}</h3>
                    <p className="product-card__meta">
                      {product.volume ? <span>{product.volume}</span> : null}
                      {(product.ratingCount ?? 0) > 0 ? (
                        <span className="product-card__rating">
                          ★ {formatRating(product.ratingAverage ?? 0)} ({product.ratingCount})
                        </span>
                      ) : null}
                    </p>
                    {skinChips.length > 0 ? (
                      <div className="product-card__chips" aria-label="Loại da phù hợp">
                        {skinChips.map((skin) => (
                          <span key={skin} className="product-card__chip">
                            {skin}
                          </span>
                        ))}
                      </div>
                    ) : null}
                    <p className="product-card__price">
                      {showRange ? (
                        <span className="price price--current">
                          {formatVnd(product.minPrice!)} – {formatVnd(product.maxPrice!)}
                        </span>
                      ) : (
                        <>
                          <span className="price price--current">{formatVnd(product.effectivePrice)}</span>
                          {product.effectivePrice < product.price ? (
                            <span className="price price--original">{formatVnd(product.price)}</span>
                          ) : null}
                        </>
                      )}
                    </p>
                    {!product.inStock ? (
                      <p className="stock stock--out text-xs m-0">Tạm hết hàng</p>
                    ) : product.availableStock <= 5 ? (
                      <p className="product-card__stock">Chỉ còn {product.availableStock} sản phẩm</p>
                    ) : (
                      <p className="stock stock--in text-xs m-0">Còn hàng ({product.availableStock})</p>
                    )}
                  </div>
                </Link>
                <div className="px-3 pb-3 pt-2.5 sm:px-4 sm:pb-4 sm:pt-3 mt-auto flex flex-col sm:flex-row items-stretch sm:items-center gap-2 border-t border-border/60">
                  <button
                    type="button"
                    className="button button--primary button--sm flex-1"
                    disabled={busy || !product.inStock}
                    onClick={() => handleMove(item)}
                  >
                    {busy ? 'Đang chuyển…' : 'Chuyển vào giỏ'}
                  </button>
                  <button
                    type="button"
                    className="button button--outline button--sm"
                    disabled={busy}
                    aria-label={`Xóa ${product.name} khỏi yêu thích`}
                    onClick={() => handleRemove(item)}
                  >
                    Xóa
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <Dialog
        open={Boolean(pickerItem)}
        onClose={() => setPickerItem(null)}
        title="Chọn phân loại sản phẩm"
        description={pickerItem?.product.name}
        footer={
          <>
            <Button variant="outline" onClick={() => setPickerItem(null)}>
              Hủy
            </Button>
            <Button
              variant="primary"
              disabled={!selectedVariantId || busyId === pickerItem?.product.id}
              onClick={() => {
                if (pickerItem && selectedVariantId) {
                  void executeMove(pickerItem, selectedVariantId);
                }
              }}
            >
              {busyId === pickerItem?.product.id ? 'Đang chuyển…' : 'Xác nhận chuyển vào giỏ'}
            </Button>
          </>
        }
      >
        {pickerItem ? (
          <div className="flex flex-col gap-2.5" role="radiogroup" aria-label="Chọn biến thể">
            {pickerItem.product.variants.map((variant) => {
              const checked = selectedVariantId === variant.id;
              return (
                <label
                  key={variant.id}
                  className={`flex items-center justify-between gap-3 rounded-[10px] border p-3 transition-colors ${
                    !variant.inStock
                      ? 'cursor-not-allowed border-border bg-sand/40 opacity-60'
                      : checked
                        ? 'cursor-pointer border-forest bg-sage-50/70'
                        : 'cursor-pointer border-border hover:border-border-strong'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <input
                      type="radio"
                      name="wishlist-variant"
                      value={variant.id}
                      checked={checked}
                      disabled={!variant.inStock}
                      onChange={() => setSelectedVariantId(variant.id)}
                      className="accent-forest"
                    />
                    <div className="min-w-0">
                      <p className="m-0 font-medium text-sm text-forest-deep">{variant.label}</p>
                      <p className="m-0 text-xs text-text-muted">
                        SKU: {variant.sku} ·{' '}
                        {variant.inStock ? `Còn ${variant.availableStock}` : 'Hết hàng'}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="m-0 font-semibold text-sm text-forest-deep">
                      {formatVnd(variant.effectivePrice)}
                    </p>
                    {variant.effectivePrice < variant.price ? (
                      <p className="m-0 text-xs text-text-muted line-through">
                        {formatVnd(variant.price)}
                      </p>
                    ) : null}
                  </div>
                </label>
              );
            })}
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
