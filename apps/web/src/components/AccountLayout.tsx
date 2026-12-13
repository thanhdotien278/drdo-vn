import type { ReactNode } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { ACCOUNT_NAV_ITEMS, LogoutIcon } from './accountNav';
import { PageContainer } from './PageContainer';

/** Shared customer-account navigation — sidebar on desktop, scrollable row on mobile. */
export function AccountSidebar() {
  const { logout } = useAuth();
  const navigate = useNavigate();

  function handleLogout() {
    void logout().then(() => navigate('/'));
  }

  return (
    <nav
      className="flex w-full shrink-0 flex-row gap-1.5 overflow-x-auto rounded-[14px] border border-border bg-surface p-2.5 lg:w-60 lg:flex-col"
      aria-label="Tài khoản"
    >
      {ACCOUNT_NAV_ITEMS.map(({ to, label, Icon }) => (
        <NavLink
          key={to}
          to={to}
          className={({ isActive }) =>
            [
              'flex items-center gap-2.5 whitespace-nowrap rounded-[8px] px-3 py-2 text-sm font-medium transition-colors',
              isActive
                ? 'bg-sage-50 text-forest-dark'
                : 'text-forest-deep hover:bg-sand/50',
            ].join(' ')
          }
        >
          <Icon className="h-4 w-4 shrink-0" />
          <span>{label}</span>
        </NavLink>
      ))}
      <hr className="hidden lg:block my-1.5 border-border" role="separator" />
      <button
        type="button"
        className="flex items-center gap-2.5 whitespace-nowrap rounded-[8px] px-3 py-2 text-left text-sm font-medium text-danger hover:bg-danger/10 transition-colors"
        onClick={handleLogout}
      >
        <LogoutIcon className="h-4 w-4 shrink-0" />
        <span>Đăng xuất</span>
      </button>
    </nav>
  );
}

export function AccountContent({ children }: { children: ReactNode }) {
  return <div className="min-w-0 flex-1">{children}</div>;
}

export function AccountLayout() {
  return (
    <PageContainer className="py-8 flex flex-col gap-6 lg:flex-row lg:items-start">
      <AccountSidebar />
      <AccountContent>
        <Outlet />
      </AccountContent>
    </PageContainer>
  );
}
