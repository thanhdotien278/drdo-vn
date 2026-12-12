import { useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchAdminDashboard } from '../../api/admin';
import { ApiRequestError } from '../../api/client';
import { StateBlock } from '../../components/StateBlock';
import { useAsync } from '../../hooks/useAsync';
import { useTheme } from '../../theme/ThemeContext';
import { getShopThemeMeta, SHOP_THEMES, type ShopThemeId } from '../../theme/themes';
import type { AdminDashboard } from '../../types/admin';
import { formatVnd } from '../../utils/format';
import { ORDER_STATUS_LABELS } from '../../utils/labels';

export function AdminDashboardPage() {
  const dashboard = useAsync<AdminDashboard>(async () => (await fetchAdminDashboard()).data, []);
  const { savedTheme, saveTheme } = useTheme();
  const [savingThemeId, setSavingThemeId] = useState<ShopThemeId | null>(null);
  const [themeFeedback, setThemeFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const activeThemeMeta = getShopThemeMeta(savedTheme);

  async function handleQuickThemeChange(themeId: ShopThemeId) {
    if (themeId === savedTheme || savingThemeId !== null) return;
    setSavingThemeId(themeId);
    setThemeFeedback(null);
    try {
      await saveTheme(themeId);
      setThemeFeedback({
        kind: 'success',
        text: `Đã chuyển giao diện toàn shop sang "${getShopThemeMeta(themeId).name}".`,
      });
    } catch (error) {
      setThemeFeedback({
        kind: 'error',
        text: error instanceof ApiRequestError ? error.message : 'Lưu giao diện thất bại.',
      });
    } finally {
      setSavingThemeId(null);
    }
  }

  if (dashboard.status === 'loading') {
    return (
      <div className="page">
        <StateBlock title="Đang tải tổng quan…" />
      </div>
    );
  }

  if (dashboard.status === 'error' || !dashboard.data) {
    return (
      <div className="page">
        <StateBlock
          title="Không tải được tổng quan"
          description={dashboard.error?.message}
          actionLabel="Thử lại"
          onAction={dashboard.reload}
        />
      </div>
    );
  }

  const data = dashboard.data;

  return (
    <div className="page admin-dashboard">
      <h1>Tổng quan</h1>

      <div className="metric-grid">
        <div className="metric-card">
          <p className="metric-card__label">Đơn hôm nay</p>
          <p className="metric-card__value">{data.orders.today}</p>
        </div>
        <div className="metric-card">
          <p className="metric-card__label">Đơn tuần này</p>
          <p className="metric-card__value">{data.orders.thisWeek}</p>
        </div>
        <div className="metric-card">
          <p className="metric-card__label">Doanh thu hôm nay</p>
          <p className="metric-card__value">{formatVnd(data.revenue.today)}</p>
        </div>
        <div className="metric-card">
          <p className="metric-card__label">Doanh thu tuần này</p>
          <p className="metric-card__value">{formatVnd(data.revenue.thisWeek)}</p>
        </div>
      </div>

      <section className="checkout-panel" aria-labelledby="theme-heading">
        <div className="theme-summary-card">
          <div className="theme-summary-card__left">
            <h2 id="theme-heading">Giao diện toàn shop (theo 3 phương án Logo)</h2>
            <div className="theme-summary-card__info">
              <img
                className="theme-summary-card__logo"
                src={activeThemeMeta.logoLight}
                alt={activeThemeMeta.name}
              />
              <div className="theme-swatches" aria-hidden="true">
                {activeThemeMeta.swatches.map((hex) => (
                  <span
                    key={hex}
                    className="theme-swatch"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
              <span>
                Đang áp dụng: <strong>{activeThemeMeta.code} · {activeThemeMeta.name}</strong>
              </span>
            </div>
          </div>
          <Link className="button button--outline" to="/admin/theme">
            Xem trước &amp; tùy chỉnh
          </Link>
        </div>

        <div className="theme-quick-switch" role="group" aria-label="Chọn nhanh phương án Logo toàn shop">
          {SHOP_THEMES.map((item) => {
            const active = item.id === savedTheme;
            const busy = savingThemeId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`theme-quick-pill${active ? ' theme-quick-pill--active' : ''}`}
                disabled={savingThemeId !== null || active}
                onClick={() => void handleQuickThemeChange(item.id)}
              >
                <img src={item.logoMark} alt="" aria-hidden="true" />
                <span>
                  {item.code}: {item.name}
                  {busy ? ' (đang lưu…)' : active ? ' ✓' : ''}
                </span>
              </button>
            );
          })}
        </div>

        {themeFeedback ? (
          <p
            className={themeFeedback.kind === 'error' ? 'error-text' : 'success-text'}
            role={themeFeedback.kind === 'error' ? 'alert' : 'status'}
          >
            {themeFeedback.text}
          </p>
        ) : null}
      </section>

      <section className="checkout-panel" aria-labelledby="status-heading">
        <h2 id="status-heading">Đơn hàng theo trạng thái</h2>
        <table className="admin-table">
          <thead>
            <tr>
              <th>Trạng thái</th>
              <th>Số đơn</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(data.orders.byStatus).map(([status, count]) => (
              <tr key={status}>
                <td>
                  <span className={`status status--${status}`}>
                    {ORDER_STATUS_LABELS[status as keyof typeof ORDER_STATUS_LABELS]}
                  </span>
                </td>
                <td>{count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="checkout-panel" aria-labelledby="low-stock-heading">
        <h2 id="low-stock-heading">Sản phẩm sắp hết hàng</h2>
        {data.lowStockProducts.length === 0 ? (
          <p className="muted">Không có sản phẩm nào dưới ngưỡng tồn kho.</p>
        ) : (
          <table className="admin-table">
            <thead>
              <tr>
                <th>Sản phẩm</th>
                <th>SKU</th>
                <th>Còn lại</th>
                <th>Ngưỡng</th>
              </tr>
            </thead>
            <tbody>
              {data.lowStockProducts.map((product) => (
                <tr key={product.id}>
                  <td>
                    <Link to={`/admin/products/${product.id}/edit`}>{product.name}</Link>
                  </td>
                  <td>{product.sku}</td>
                  <td>{product.availableStock}</td>
                  <td>{product.lowStockThreshold}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
