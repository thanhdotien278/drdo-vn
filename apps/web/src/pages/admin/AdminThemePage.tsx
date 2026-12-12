import { useEffect, useState } from 'react';
import { ApiRequestError } from '../../api/client';
import { useTheme } from '../../theme/ThemeContext';
import { getShopThemeMeta, SHOP_THEMES, type ShopThemeId } from '../../theme/themes';

export function AdminThemePage() {
  const { savedTheme, previewTheme, updatedAt, loading, setPreviewTheme, saveTheme } = useTheme();
  const [savingId, setSavingId] = useState<ShopThemeId | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      setPreviewTheme(null);
    };
  }, [setPreviewTheme]);

  async function handleApply(themeId: ShopThemeId) {
    setSavingId(themeId);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      await saveTheme(themeId);
      const meta = getShopThemeMeta(themeId);
      setStatusMessage(`Đã áp dụng ${meta.code} (${meta.name}) cho toàn shop.`);
    } catch (error) {
      setErrorMessage(error instanceof ApiRequestError ? error.message : 'Lưu giao diện thất bại.');
    } finally {
      setSavingId(null);
    }
  }

  const savedMeta = getShopThemeMeta(savedTheme);
  const previewMeta = previewTheme ? getShopThemeMeta(previewTheme) : null;

  return (
    <div className="page admin-page">
      <div className="admin-page__header">
        <h1>Giao diện &amp; Logo toàn shop</h1>
      </div>

      <p className="muted">
        Đang áp dụng: <strong>{savedMeta.code} · {savedMeta.name}</strong>
        {updatedAt ? ` · Cập nhật lần cuối: ${new Date(updatedAt).toLocaleString('vi-VN')}` : ''}
        {loading ? ' · Đang đồng bộ…' : ''}
      </p>

      {previewMeta ? (
        <div className="theme-preview-banner" role="status">
          <span>
            Đang xem trước <strong>{previewMeta.code} · {previewMeta.name}</strong> (logo, favicon và bảng màu chưa lưu cho khách hàng).
          </span>
          <div className="theme-preview-banner__actions">
            <button
              type="button"
              className="button button--outline"
              onClick={() => setPreviewTheme(null)}
              disabled={savingId !== null}
            >
              Hủy xem trước
            </button>
            <button
              type="button"
              className="button button--primary"
              onClick={() => void handleApply(previewMeta.id)}
              disabled={savingId !== null}
            >
              {savingId === previewMeta.id ? 'Đang lưu…' : 'Lưu giao diện này'}
            </button>
          </div>
        </div>
      ) : null}

      {statusMessage ? (
        <p className="success-text" role="status">
          {statusMessage}
        </p>
      ) : null}

      {errorMessage ? (
        <p className="error-text" role="alert">
          {errorMessage}
        </p>
      ) : null}

      <div className="theme-grid">
        {SHOP_THEMES.map((item) => {
          const isSaved = savedTheme === item.id;
          const isPreviewing = previewTheme === item.id;
          return (
            <article
              key={item.id}
              className={`theme-card${isSaved || isPreviewing ? ' theme-card--active' : ''}`}
            >
              <div className="theme-card__head">
                <div>
                  <span className="theme-card__code">{item.code}</span>
                  <h2>{item.name}</h2>
                </div>
                {isSaved ? (
                  <span className="status status--processing">Đang áp dụng</span>
                ) : isPreviewing ? (
                  <span className="status status--pending">Đang xem trước</span>
                ) : (
                  <span className="theme-card__badge">{item.badge}</span>
                )}
              </div>

              <div className="theme-card__preview">
                <div className="theme-card__preview-light">
                  <img src={item.logoLight} alt={`${item.name} nền sáng`} />
                </div>
                <div className="theme-card__preview-row">
                  <div className="theme-card__preview-dark">
                    <img src={item.logoDark} alt={`${item.name} nền tối`} />
                  </div>
                  <div className="theme-card__preview-mark" title="Favicon &amp; biểu tượng">
                    <img src={item.logoMark} alt={`Biểu tượng ${item.name}`} />
                  </div>
                </div>
              </div>

              <div className="theme-swatches" aria-label={`Bảng màu ${item.name}`}>
                {item.swatches.map((hex) => (
                  <span
                    key={hex}
                    className="theme-swatch"
                    style={{ backgroundColor: hex }}
                    title={hex}
                  />
                ))}
              </div>

              <p className="theme-card__desc">{item.description}</p>

              <div className="theme-card__actions">
                <button
                  type="button"
                  className="button button--outline"
                  onClick={() => setPreviewTheme(isPreviewing ? null : item.id)}
                  disabled={savingId !== null}
                >
                  {isPreviewing ? 'Tắt xem trước' : 'Xem trước'}
                </button>
                <button
                  type="button"
                  className="button button--primary"
                  onClick={() => void handleApply(item.id)}
                  disabled={savingId !== null || (isSaved && previewTheme === null)}
                >
                  {savingId === item.id
                    ? 'Đang lưu…'
                    : isSaved
                      ? 'Đang dùng'
                      : 'Áp dụng cho toàn shop'}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
