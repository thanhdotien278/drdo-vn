import { Link } from 'react-router-dom';
import { useTheme } from '../theme/ThemeContext';
import { getShopThemeMeta } from '../theme/themes';

interface BrandLogoProps {
  surface?: 'light' | 'dark';
  size?: 'header' | 'footer';
}

export function BrandLogo({ surface = 'light', size = 'header' }: BrandLogoProps) {
  const { activeTheme } = useTheme();
  const meta = getShopThemeMeta(activeTheme);
  const src = surface === 'dark' ? meta.logoDark : meta.logoLight;

  return (
    <Link className="logo" to="/" aria-label="DRDO.vn — trang chủ">
      <img
        className={`logo__img logo__img--${size}`}
        src={src}
        alt={`DRDO.vn — ${meta.name}`}
        width={2172}
        height={724}
      />
    </Link>
  );
}

export function AdminBrandLockup() {
  const { activeTheme } = useTheme();
  const meta = getShopThemeMeta(activeTheme);

  return (
    <div className="admin-brand-lockup" aria-label={`Thương hiệu đang áp dụng: ${meta.name}`}>
      <img className="admin-brand-lockup__halo" src="/brand/ui-kit/logo-halo.svg" alt="" aria-hidden="true" />
      <img className="admin-brand-lockup__mark" src={meta.logoMark} alt="" aria-hidden="true" />
      <span className="admin-brand-lockup__domain">DRDO.VN</span>
      <img
        className="admin-brand-lockup__divider"
        src="/brand/ui-kit/botanical-divider.svg"
        alt=""
        aria-hidden="true"
      />
      <span className="admin-brand-lockup__theme">{meta.code}</span>
    </div>
  );
}
