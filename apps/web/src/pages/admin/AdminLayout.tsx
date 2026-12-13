import { NavLink, Outlet } from 'react-router-dom';
import { AdminBrandLockup } from '../../components/BrandLogo';

const NAV_ITEMS = [
  { to: '/admin', label: 'Tổng quan', end: true },
  { to: '/admin/products', label: 'Sản phẩm' },
  { to: '/admin/categories', label: 'Danh mục' },
  { to: '/admin/brands', label: 'Thương hiệu' },
  { to: '/admin/orders', label: 'Đơn hàng' },
  { to: '/admin/customers', label: 'Khách hàng' },
  { to: '/admin/loyalty', label: 'Hạng thành viên' },
  { to: '/admin/promotions', label: 'Khuyến mãi' },
  { to: '/admin/coupons', label: 'Mã giảm giá' },
  { to: '/admin/reviews', label: 'Đánh giá' },
  { to: '/admin/banners', label: 'Banner' },
  { to: '/admin/settings', label: 'Cài đặt' },
  { to: '/admin/audit-logs', label: 'Nhật ký kiểm toán' },
  { to: '/admin/staff', label: 'Nhân sự' },
];

/** Epic 5 — admin shell. Backend RBAC is the security boundary; this is navigation only. */
export function AdminLayout() {
  return (
    <div className="mx-auto flex w-full max-w-[var(--page-max-width)] flex-col gap-6 px-4 py-6 lg:flex-row lg:items-start md:px-5 lg:px-6">
      <nav
        className="flex w-full shrink-0 flex-row gap-1.5 overflow-x-auto rounded-[14px] border border-border bg-surface p-3 lg:w-60 lg:flex-col lg:sticky lg:top-[88px] lg:max-h-[calc(100vh-104px)] lg:overflow-y-auto"
        aria-label="Quản trị"
      >
        <div className="hidden lg:block mb-2 pb-2 border-b border-border">
          <AdminBrandLockup />
        </div>
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              [
                'whitespace-nowrap rounded-[8px] px-3 py-2 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-forest text-ivory'
                  : 'text-forest-deep hover:bg-sage-50 hover:text-forest-dark',
              ].join(' ')
            }
          >
            {item.label}
          </NavLink>
        ))}
      </nav>
      <div className="min-w-0 flex-1">
        <Outlet />
      </div>
    </div>
  );
}
