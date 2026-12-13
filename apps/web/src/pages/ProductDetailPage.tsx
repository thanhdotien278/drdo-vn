import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { fetchProductBySlug, fetchRelatedProducts } from '../api/catalog';
import { addCartItem } from '../api/cart';
import { ApiRequestError } from '../api/client';
import { useCart } from '../cart/CartContext';
import { PageContainer } from '../components/PageContainer';
import { ProductGrid } from '../components/ProductCard';
import { ProductReviews } from '../components/ProductReviews';
import { StateBlock } from '../components/StateBlock';
import { WishlistButton } from '../components/WishlistButton';
import { useAsync } from '../hooks/useAsync';
import { useDocumentMeta } from '../hooks/useDocumentMeta';
import type { ProductDetail, ProductListItem, ProductVariant } from '../types/catalog';
import { formatRating, formatVnd } from '../utils/format';

function DetailBlock({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="detail-block">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

export function ProductDetailPage() {
  const { slug = '' } = useParams();
  const { setCart, openDrawer } = useCart();
  const [activeImage, setActiveImage] = useState(0);
  const [overrideImageUrl, setOverrideImageUrl] = useState<string | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [adding, setAdding] = useState(false);
  const [cartMessage, setCartMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [showStickyBar, setShowStickyBar] = useState(false);
  const buyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setActiveImage(0);
    setOverrideImageUrl(null);
    setSelectedVariantId(null);
    setQty(1);
    setCartMessage(null);
  }, [slug]);

  const product = useAsync<ProductDetail>(async () => (await fetchProductBySlug(slug)).data, [slug]);
  const related = useAsync<ProductListItem[]>(async () => (await fetchRelatedProducts(slug)).data, [slug]);

  const productData = product.data;

  useEffect(() => {
    const buyEl = buyRef.current;
    if (!buyEl || typeof IntersectionObserver === 'undefined') {
      setShowStickyBar(false);
      return;
    }
    const footerEl = document.querySelector('footer');
    let buyPassed = false;
    let footerVisible = false;
    const sync = () => setShowStickyBar(buyPassed && !footerVisible);
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.target === buyEl) {
          buyPassed = !entry.isIntersecting && entry.boundingClientRect.top < 0;
        }
        if (entry.target === footerEl) footerVisible = entry.isIntersecting;
      }
      sync();
    });
    observer.observe(buyEl);
    if (footerEl) observer.observe(footerEl);
    return () => observer.disconnect();
  }, [productData?.id]);
  const primaryImage =
    productData?.images?.find((img) => img.isPrimary)?.url ?? productData?.images?.[0]?.url;
  useDocumentMeta({
    title: productData
      ? `${productData.name} — DRDO`
      : product.status === 'error'
        ? 'Không tìm thấy sản phẩm — DRDO'
        : 'Chi tiết sản phẩm — DRDO',
    description:
      productData?.shortDescription?.trim() ||
      productData?.description?.trim()?.slice(0, 200) ||
      (productData ? `${productData.name} chính hãng tại DRDO.` : undefined),
    image: primaryImage,
    canonicalPath: productData ? `/products/${productData.slug}` : `/products/${slug}`,
    type: productData ? 'product' : 'website',
  });

  if (product.status === 'loading') {
    return (
      <PageContainer className="page">
        <p className="muted">Đang tải sản phẩm…</p>
      </PageContainer>
    );
  }

  if (product.status === 'error') {
    const notFound = product.error instanceof ApiRequestError && product.error.status === 404;
    return (
      <PageContainer className="page">
        <StateBlock
          title={notFound ? 'Không tìm thấy sản phẩm' : 'Không tải được sản phẩm'}
          description={
            notFound
              ? 'Sản phẩm có thể đã ngừng kinh doanh hoặc đường dẫn không đúng.'
              : product.error?.message
          }
          actionLabel={notFound ? undefined : 'Thử lại'}
          onAction={notFound ? undefined : product.reload}
        />
      </PageContainer>
    );
  }

  const data = product.data;
  if (!data) {
    return null;
  }

  const variants = data.variants ?? [];
  const defaultVariant = variants.find((variant) => variant.inStock) ?? variants[0] ?? null;
  const selectedVariant: ProductVariant | null =
    (selectedVariantId ? variants.find((variant) => variant.id === selectedVariantId) : null) ??
    defaultVariant;

  const displaySku = selectedVariant ? selectedVariant.sku : data.sku;
  const displayPrice = selectedVariant ? selectedVariant.price : data.price;
  const displayEffectivePrice = selectedVariant ? selectedVariant.effectivePrice : data.effectivePrice;
  const displayDiscountPercent = selectedVariant
    ? selectedVariant.discountPercent
    : data.discountPercent;
  const displayStock = selectedVariant ? selectedVariant.availableStock : data.availableStock;
  const displayInStock = selectedVariant ? selectedVariant.inStock : data.inStock;

  const galleryImage = data.images[activeImage] ?? data.images[0];
  const mainImageSrc = overrideImageUrl || galleryImage?.url || '';
  const mainImageAlt = galleryImage?.alt || data.name;

  const handleSelectVariant = (variant: ProductVariant) => {
    setSelectedVariantId(variant.id);
    setCartMessage(null);
    setQty((prev) => Math.max(1, Math.min(prev, Math.max(1, variant.availableStock))));
    if (variant.imageUrl) {
      const matchIndex = data.images.findIndex((item) => item.url === variant.imageUrl);
      if (matchIndex >= 0) {
        setActiveImage(matchIndex);
        setOverrideImageUrl(null);
      } else {
        setOverrideImageUrl(variant.imageUrl);
      }
    } else {
      setOverrideImageUrl(null);
    }
  };

  const handleAddToCart = () => {
    if (!displayInStock || adding) return;
    setCartMessage(null);
    setAdding(true);
    addCartItem(data, qty, selectedVariant ?? undefined)
      .then(({ data: cart }) => {
        setCart(cart);
        openDrawer();
        setCartMessage({ kind: 'ok', text: 'Đã thêm vào giỏ hàng.' });
      })
      .catch((err: unknown) => {
        setCartMessage({
          kind: 'error',
          text: err instanceof ApiRequestError ? err.message : 'Không thêm được vào giỏ hàng.',
        });
      })
      .finally(() => setAdding(false));
  };

  return (
    <PageContainer as="article" className="page product-detail">
      <nav className="breadcrumb" aria-label="Đường dẫn">
        <Link to="/">Trang chủ</Link>
        <span aria-hidden="true">/</span>
        <Link to="/products">Sản phẩm</Link>
        {data.category ? (
          <>
            <span aria-hidden="true">/</span>
            <Link to={`/products?category=${data.category.slug}`}>{data.category.name}</Link>
          </>
        ) : null}
      </nav>

      <div className="product-detail__top">
        <div className="gallery">
          <div className="gallery__main">
            {mainImageSrc ? <img src={mainImageSrc} alt={mainImageAlt} /> : null}
          </div>
          {data.images.length > 1 ? (
            <div className="gallery__thumbs">
              {data.images.map((item, index) => (
                <button
                  key={item.url}
                  type="button"
                  className={
                    !overrideImageUrl && index === activeImage
                      ? 'gallery__thumb gallery__thumb--active'
                      : 'gallery__thumb'
                  }
                  onClick={() => {
                    setOverrideImageUrl(null);
                    setActiveImage(index);
                  }}
                  aria-label={`Xem ảnh ${index + 1} của ${data.name}`}
                >
                  <img src={item.url} alt="" />
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="product-summary">
          <p className="product-summary__brand">{data.brand?.name}</p>
          <h1>{data.name}</h1>
          <p className="product-summary__meta">
            <span>SKU: {displaySku}</span>
            {data.volume ? <span>Dung tích: {data.volume}</span> : null}
            {data.ratingCount > 0 ? (
              <span>
                ★ {formatRating(data.ratingAverage)} · {data.ratingCount} đánh giá
              </span>
            ) : null}
          </p>

          <p className="product-summary__price">
            <span className="price price--current price--lg">{formatVnd(displayEffectivePrice)}</span>
            {displayEffectivePrice < displayPrice ? (
              <>
                <span className="price price--original">{formatVnd(displayPrice)}</span>
                <span className="badge badge--sale">-{displayDiscountPercent}%</span>
              </>
            ) : null}
          </p>

          <p className={displayInStock ? 'stock stock--in' : 'stock stock--out'}>
            {displayInStock ? `Còn hàng (${displayStock} sản phẩm)` : 'Tạm hết hàng'}
          </p>

          {variants.length >= 2 ? (
            <div className="variant-selector" role="group" aria-label="Chọn phân loại">
              <p className="variant-selector__label">
                Phân loại: <strong>{selectedVariant?.label}</strong>
              </p>
              <div className="variant-selector__options">
                {variants.map((variant) => {
                  const isSelected = selectedVariant?.id === variant.id;
                  return (
                    <button
                      key={variant.id}
                      type="button"
                      className={[
                        'variant-option',
                        isSelected ? 'variant-option--active' : '',
                        !variant.inStock ? 'variant-option--out' : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      aria-pressed={isSelected}
                      onClick={() => handleSelectVariant(variant)}
                    >
                      <span>{variant.label}</span>
                      {!variant.inStock ? <span className="variant-option__tag">Hết hàng</span> : null}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {data.shortDescription ? <p className="product-summary__lead">{data.shortDescription}</p> : null}

          {data.skinTypes.length > 0 ? (
            <ul className="chip-list" aria-label="Loại da phù hợp">
              {data.skinTypes.map((type) => (
                <li key={type} className="chip">
                  {type}
                </li>
              ))}
            </ul>
          ) : null}

          <div className="product-summary__buy" ref={buyRef}>
            <div className="qty-stepper" aria-label="Số lượng">
              <button
                type="button"
                disabled={!displayInStock || qty <= 1}
                onClick={() => setQty((value) => Math.max(1, value - 1))}
                aria-label="Giảm số lượng"
              >
                −
              </button>
              <input
                type="number"
                min={1}
                max={Math.max(1, displayStock)}
                disabled={!displayInStock}
                value={qty}
                onChange={(event) => {
                  const next = Math.floor(Number(event.target.value));
                  if (Number.isFinite(next) && next >= 1) {
                    setQty(Math.min(next, Math.max(1, displayStock)));
                  }
                }}
                aria-label="Số lượng sản phẩm"
              />
              <button
                type="button"
                disabled={!displayInStock || qty >= displayStock}
                onClick={() => setQty((value) => value + 1)}
                aria-label="Tăng số lượng"
              >
                +
              </button>
            </div>
            <button
              type="button"
              className="button button--primary button--lg"
              disabled={!displayInStock || adding}
              onClick={handleAddToCart}
            >
              {!displayInStock ? 'Hết hàng' : adding ? 'Đang thêm…' : 'Thêm vào giỏ hàng'}
            </button>
            <WishlistButton productId={data.id} />
          </div>
          {cartMessage ? (
            <p className={cartMessage.kind === 'error' ? 'error-text' : 'muted'} role="status">
              {cartMessage.text}{' '}
              {cartMessage.kind === 'ok' ? <Link to="/cart">Xem giỏ hàng →</Link> : null}
            </p>
          ) : null}
        </div>
      </div>

      {data.benefits.length > 0 ? (
        <DetailBlock title="Công dụng chính">
          <ul className="bullet-list">
            {data.benefits.map((benefit) => (
              <li key={benefit}>{benefit}</li>
            ))}
          </ul>
        </DetailBlock>
      ) : null}

      {data.description ? (
        <DetailBlock title="Mô tả sản phẩm">
          <p>{data.description}</p>
        </DetailBlock>
      ) : null}

      {data.ingredients ? (
        <DetailBlock title="Thành phần">
          <p>{data.ingredients}</p>
        </DetailBlock>
      ) : null}

      {data.usageInstructions ? (
        <DetailBlock title="Hướng dẫn sử dụng">
          <p>{data.usageInstructions}</p>
        </DetailBlock>
      ) : null}

      <ProductReviews productId={data.id} onRatingChange={product.silentReload} />

      {related.data && related.data.length > 0 ? (
        <DetailBlock title="Sản phẩm liên quan">
          <ProductGrid products={related.data} />
        </DetailBlock>
      ) : null}

      {showStickyBar ? (
        <div className="sticky-cart-bar" aria-label="Thêm nhanh vào giỏ hàng">
          <div className="sticky-cart-bar__info">
            <span className="sticky-cart-bar__price">{formatVnd(displayEffectivePrice)}</span>
            {selectedVariant && variants.length >= 2 ? (
              <span className="sticky-cart-bar__variant">{selectedVariant.label}</span>
            ) : null}
          </div>
          <button
            type="button"
            className="button button--primary sticky-cart-bar__cta"
            disabled={!displayInStock || adding}
            onClick={handleAddToCart}
          >
            {!displayInStock ? 'Hết hàng' : adding ? 'Đang thêm…' : 'Thêm vào giỏ'}
          </button>
        </div>
      ) : null}
    </PageContainer>
  );
}
