import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { Link, NavLink, Outlet, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useCart } from '../cart/CartContext';
import type { AuthUser } from '../types/auth';
import { ACCOUNT_NAV_ITEMS, type AccountNavIcon } from './accountNav';
import { BrandLogo } from './BrandLogo';
import { CartDrawer } from './CartDrawer';
import { Button, Drawer, buttonClasses } from './ui';

function SearchForm({ onSubmitted }: { onSubmitted?: () => void }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [keyword, setKeyword] = useState(searchParams.get('q') ?? '');

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams();
    if (keyword.trim()) {
      params.set('q', keyword.trim());
    }
    navigate({ pathname: '/products', search: params.toString() });
    onSubmitted?.();
  }

  return (
    <form className="relative flex items-center" role="search" onSubmit={handleSubmit}>
      <label className="visually-hidden" htmlFor="site-search">
        Tìm kiếm sản phẩm
      </label>
      <svg
        className="pointer-events-none absolute left-3 h-4 w-4 text-sage"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
      >
        <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="1.6" />
        <path d="m20 20-3.2-3.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
      <input
        id="site-search"
        type="search"
        placeholder="Tìm toner, serum, kem dưỡng…"
        value={keyword}
        onChange={(event) => setKeyword(event.target.value)}
        className="h-9 w-full min-w-[180px] sm:w-56 rounded-[999px] border border-border bg-surface pl-9 pr-3.5 text-sm text-forest-deep placeholder:text-text-muted/80 focus:border-forest transition-colors"
      />
    </form>
  );
}

function CartLink() {
  const { user, status } = useAuth();
  const { itemCount, openDrawer } = useCart();

  if (status === 'loading' || (user && !user.roles.includes('customer'))) {
    return null;
  }

  return (
    <button
      type="button"
      onClick={openDrawer}
      className="relative inline-flex h-10 w-10 items-center justify-center rounded-full border border-border bg-surface text-forest-deep hover:border-forest hover:bg-sage-50 transition-colors"
      aria-label={itemCount > 0 ? `Giỏ hàng, ${itemCount} sản phẩm` : 'Giỏ hàng'}
    >
      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M4 5h1.8l2.3 10.4a1.6 1.6 0 0 0 1.6 1.3h6.7a1.6 1.6 0 0 0 1.6-1.3L19.5 8H7"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="10.4" cy="20" r="1.4" fill="currentColor" />
        <circle cx="16.9" cy="20" r="1.4" fill="currentColor" />
      </svg>
      {itemCount > 0 ? (
        <span className="absolute -right-1 -top-1 inline-flex min-w-[18px] items-center justify-center rounded-full bg-forest px-1 text-[11px] font-semibold leading-[18px] text-ivory">
          {itemCount}
        </span>
      ) : null}
    </button>
  );
}

function userInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
  return `${first}${last}`.toUpperCase();
}

function UserAvatar({ name, avatarUrl }: { name: string; avatarUrl?: string }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const initials = userInitials(name);

  return (
    <span
      className="inline-flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-sage-50 text-xs font-semibold text-forest-dark"
      aria-hidden="true"
    >
      {avatarUrl && failedUrl !== avatarUrl ? (
        <img
          src={avatarUrl}
          alt=""
          className="h-full w-full object-cover"
          onError={() => setFailedUrl(avatarUrl)}
        />
      ) : initials ? (
        initials
      ) : (
        <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="8.5" r="3.5" stroke="currentColor" strokeWidth="1.5" />
          <path
            d="M5.5 19.5c1-3.2 3.4-4.8 6.5-4.8s5.5 1.6 6.5 4.8"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      )}
    </span>
  );
}

function UserMenu({ user }: { user: AuthUser }) {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function handlePointerDown(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const items: { to: string; label: string; Icon?: AccountNavIcon }[] = [];
  if (user.roles.includes('customer')) {
    items.push(...ACCOUNT_NAV_ITEMS);
  }
  if (user.roles.includes('employee')) {
    items.push(
      { to: '/employee/orders', label: 'Quản lý đơn' },
      { to: '/employee/reviews', label: 'Kiểm duyệt' },
    );
  }
  if (user.roles.includes('admin')) {
    items.push({ to: '/admin', label: 'Quản trị' });
  }

  function openMenu(focusFirstItem = false) {
    setOpen(true);
    if (focusFirstItem) {
      requestAnimationFrame(() => {
        rootRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
      });
    }
  }

  function handleTriggerKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      openMenu(true);
    }
  }

  function handleMenuKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const menuItems = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'),
    );
    const index = menuItems.indexOf(document.activeElement as HTMLElement);
    const next =
      event.key === 'ArrowDown'
        ? (index + 1) % menuItems.length
        : (index - 1 + menuItems.length) % menuItems.length;
    menuItems[next]?.focus();
  }

  function handleLogout() {
    setOpen(false);
    void logout().then(() => navigate('/'));
  }

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        ref={triggerRef}
        className="inline-flex items-center gap-2 rounded-[999px] border border-border bg-surface py-1 pl-1.5 pr-3 text-sm font-medium text-forest-deep hover:border-forest transition-colors"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls="user-menu-dropdown"
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={handleTriggerKeyDown}
      >
        <UserAvatar name={user.fullName} avatarUrl={user.avatarUrl} />
        <span className="hidden sm:inline max-w-[140px] truncate">{user.fullName}</span>
        <svg className="h-4 w-4 text-text-muted" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="m6.5 9.5 5.5 5.5 5.5-5.5"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      {open ? (
        <div
          className="absolute right-0 mt-2 w-56 rounded-[14px] border border-border bg-surface p-1.5 shadow-md z-30"
          id="user-menu-dropdown"
          role="menu"
          onKeyDown={handleMenuKeyDown}
        >
          {items.map((item) => (
            <Link
              key={item.to}
              role="menuitem"
              className="flex items-center gap-2.5 rounded-[8px] px-3 py-2 text-sm text-forest-deep hover:bg-sage-50 transition-colors"
              to={item.to}
              onClick={() => setOpen(false)}
            >
              {item.Icon ? <item.Icon className="h-4 w-4 shrink-0" /> : null}
              {item.label}
            </Link>
          ))}
          <hr className="my-1.5 border-border" role="separator" />
          <button
            type="button"
            role="menuitem"
            className="flex w-full items-center gap-2.5 rounded-[8px] px-3 py-2 text-left text-sm font-medium text-danger hover:bg-danger/10 transition-colors"
            onClick={handleLogout}
          >
            Đăng xuất
          </button>
        </div>
      ) : null}
    </div>
  );
}

function AuthActions() {
  const { user, status } = useAuth();

  if (status === 'loading') {
    return null;
  }

  if (!user) {
    return (
      <Link className={buttonClasses({ variant: 'primary', size: 'sm' })} to="/login">
        Đăng nhập
      </Link>
    );
  }

  return <UserMenu user={user} />;
}

export function Layout() {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    [
      'text-sm font-medium transition-colors py-1 border-b-2',
      isActive
        ? 'border-forest text-forest'
        : 'border-transparent text-forest-deep hover:text-forest',
    ].join(' ');

  return (
    <div className="flex min-h-screen flex-col bg-ivory text-text">
      <a className="skip-link" href="#main-content">
        Bỏ qua tới nội dung chính
      </a>

      <header className="sticky top-0 z-20 border-b border-border bg-ivory">
        <div className="mx-auto flex min-h-[72px] w-full max-w-[var(--page-max-width)] items-center justify-between gap-3 px-4 md:px-5 lg:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-border bg-surface text-forest-deep md:hidden"
              aria-label="Mở menu điều hướng"
              onClick={() => setMobileNavOpen(true)}
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </button>
            <BrandLogo size="header" />
          </div>

          <nav className="hidden md:flex items-center gap-6" aria-label="Điều hướng chính">
            <NavLink to="/" end className={navLinkClass}>
              Trang chủ
            </NavLink>
            <NavLink to="/products" className={navLinkClass}>
              Sản phẩm
            </NavLink>
            <NavLink to="/orders/lookup" className={navLinkClass}>
              Tra cứu đơn hàng
            </NavLink>
            <Link
              to="/#commitment"
              className="text-sm font-medium text-forest-deep hover:text-forest transition-colors py-1 border-b-2 border-transparent"
            >
              Về DRDO
            </Link>
          </nav>

          <div className="flex items-center gap-2.5 sm:gap-3">
            <div className="hidden md:block">
              <SearchForm />
            </div>
            <CartLink />
            <AuthActions />
          </div>
        </div>
      </header>

      <Drawer open={mobileNavOpen} onClose={() => setMobileNavOpen(false)} title="Menu" side="left">
        <div className="flex flex-col gap-5">
          <SearchForm onSubmitted={() => setMobileNavOpen(false)} />
          <nav className="flex flex-col gap-2" aria-label="Điều hướng di động">
            <NavLink
              to="/"
              end
              onClick={() => setMobileNavOpen(false)}
              className={({ isActive }) =>
                `rounded-[8px] px-3 py-2 text-sm font-medium ${isActive ? 'bg-sage-50 text-forest-dark' : 'text-forest-deep hover:bg-sand/50'}`
              }
            >
              Trang chủ
            </NavLink>
            <NavLink
              to="/products"
              onClick={() => setMobileNavOpen(false)}
              className={({ isActive }) =>
                `rounded-[8px] px-3 py-2 text-sm font-medium ${isActive ? 'bg-sage-50 text-forest-dark' : 'text-forest-deep hover:bg-sand/50'}`
              }
            >
              Sản phẩm
            </NavLink>
            <NavLink
              to="/orders/lookup"
              onClick={() => setMobileNavOpen(false)}
              className={({ isActive }) =>
                `rounded-[8px] px-3 py-2 text-sm font-medium ${isActive ? 'bg-sage-50 text-forest-dark' : 'text-forest-deep hover:bg-sand/50'}`
              }
            >
              Tra cứu đơn hàng
            </NavLink>
            <Link
              to="/#commitment"
              onClick={() => setMobileNavOpen(false)}
              className="rounded-[8px] px-3 py-2 text-sm font-medium text-forest-deep hover:bg-sand/50"
            >
              Về DRDO
            </Link>
          </nav>
        </div>
      </Drawer>

      <main id="main-content" className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-border bg-cream pt-14 pb-8 text-sm text-forest-deep">
        <div className="mx-auto grid w-full max-w-[var(--page-max-width)] grid-cols-1 gap-8 px-4 sm:grid-cols-2 lg:grid-cols-5 md:px-5 lg:px-6">
          <div className="flex flex-col gap-3">
            <BrandLogo surface="light" size="footer" />
            <p className="text-sm text-text-muted m-0">
              Làn da khỏe đẹp hơn.
              <br />
              Một thế giới xanh hơn.
            </p>
          </div>

          <nav className="flex flex-col gap-2" aria-label="Về DRDO">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-text-muted m-0 mb-1">
              Về DRDO
            </p>
            <Link className="text-forest-deep hover:text-forest" to="/">Giới thiệu</Link>
            <Link className="text-forest-deep hover:text-forest" to="/#commitment">Giá trị cốt lõi</Link>
            <Link className="text-forest-deep hover:text-forest" to="/#ingredients">Thành phần thiên nhiên</Link>
            <Link className="text-forest-deep hover:text-forest" to="/products">Tin tức</Link>
          </nav>

          <nav className="flex flex-col gap-2" aria-label="Hỗ trợ khách hàng">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-text-muted m-0 mb-1">
              Hỗ trợ khách hàng
            </p>
            <Link className="text-forest-deep hover:text-forest" to="/orders/lookup">Tra cứu đơn hàng</Link>
            <Link className="text-forest-deep hover:text-forest" to="/products">Hướng dẫn mua hàng</Link>
            <Link className="text-forest-deep hover:text-forest" to="/products">Chính sách đổi trả</Link>
            <Link className="text-forest-deep hover:text-forest" to="/products">Câu hỏi thường gặp</Link>
            <Link className="text-forest-deep hover:text-forest" to="/products">Liên hệ</Link>
          </nav>

          <div className="flex flex-col gap-2">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-text-muted m-0 mb-1">
              Kết nối với chúng tôi
            </p>
            <p className="text-text-muted m-0">Hotline: 1900 1234</p>
            <p className="text-text-muted m-0">cskh@drdo.vn</p>
            <div className="mt-1 flex items-center gap-2.5" aria-label="Mạng xã hội">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border bg-surface text-sage" aria-hidden="true">
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none">
                  <path
                    d="M13.5 21v-7h2.4l.4-3h-2.8V9.1c0-.9.3-1.5 1.6-1.5H17V5c-.3 0-1.3-.1-2.4-.1-2.4 0-4 1.4-4 4V11H8v3h2.6v7h2.9Z"
                    fill="currentColor"
                  />
                </svg>
              </span>
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border bg-surface text-sage" aria-hidden="true">
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none">
                  <rect x="4" y="4" width="16" height="16" rx="5" stroke="currentColor" strokeWidth="1.6" />
                  <circle cx="12" cy="12" r="3.6" stroke="currentColor" strokeWidth="1.6" />
                  <circle cx="17" cy="7" r="1.1" fill="currentColor" />
                </svg>
              </span>
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border bg-surface text-sage" aria-hidden="true">
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none">
                  <path
                    d="M20 6.5c-.6.3-1.3.5-2 .6.7-.5 1.3-1.2 1.5-2-.7.4-1.5.7-2.3.9a3.6 3.6 0 0 0-6.2 3.3A10.3 10.3 0 0 1 4 6.1a3.6 3.6 0 0 0 1.1 4.8c-.6 0-1.1-.2-1.6-.4v.1c0 1.7 1.2 3.2 3 3.5-.6.2-1.2.2-1.8.1a3.6 3.6 0 0 0 3.4 2.5A7.3 7.3 0 0 1 3 18.2a10.3 10.3 0 0 0 15.7-8.6v-.5c.7-.5 1.2-1.2 1.3-2Z"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-text-muted m-0 mb-1">
              Đăng ký nhận tin
            </p>
            <p className="text-text-muted m-0">Nhận thông tin ưu đãi và bí quyết chăm sóc da từ DRDO.</p>
            <form
              className="mt-1 flex flex-col gap-2 sm:flex-row"
              onSubmit={(event) => event.preventDefault()}
            >
              <label className="visually-hidden" htmlFor="newsletter-email">
                Địa chỉ email
              </label>
              <input
                id="newsletter-email"
                type="email"
                placeholder="Nhập email của bạn"
                className="h-10 min-w-0 flex-1 rounded-[999px] border border-border-strong bg-surface px-3.5 text-sm text-forest-deep placeholder:text-text-muted/80 focus:border-forest"
              />
              <Button type="submit" size="sm" className="shrink-0">
                Đăng ký
              </Button>
            </form>
          </div>
        </div>

        <div className="mx-auto mt-10 flex w-full max-w-[var(--page-max-width)] flex-wrap items-center justify-between gap-4 border-t border-border px-4 pt-6 text-xs text-text-muted md:px-5 lg:px-6">
          <p className="m-0">© 2024 DRDO. Tất cả quyền được bảo lưu.</p>
          <div className="flex flex-wrap gap-5">
            <Link className="hover:text-forest" to="/">Điều khoản sử dụng</Link>
            <Link className="hover:text-forest" to="/">Chính sách bảo mật</Link>
            <Link className="hover:text-forest" to="/">Sitemap</Link>
          </div>
        </div>
      </footer>
      <CartDrawer />
    </div>
  );
}
