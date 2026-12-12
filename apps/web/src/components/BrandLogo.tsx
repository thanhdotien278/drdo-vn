import { Link } from 'react-router-dom';

interface BrandLogoProps {
  surface?: 'light' | 'dark';
  size?: 'header' | 'footer';
}

const BRAND_LOGO_LIGHT = '/brand/proposals/01-botanical-editorial/logo.png';
const BRAND_LOGO_DARK = '/brand/proposals/01-botanical-editorial/logo-dark.png';
const BRAND_LOGO_MARK = '/brand/proposals/01-botanical-editorial/logo-mark.png';

export function BrandLogo({ surface = 'light', size = 'header' }: BrandLogoProps) {
  const src = surface === 'dark' ? BRAND_LOGO_DARK : BRAND_LOGO_LIGHT;

  return (
    <Link className="logo" to="/" aria-label="DRDO.vn — trang chủ">
      <img
        className={`logo__img logo__img--${size}`}
        src={src}
        alt="DRDO.vn — Botanical Editorial"
        width={2172}
        height={724}
      />
    </Link>
  );
}

export function AdminBrandLockup() {
  return (
    <div className="admin-brand-lockup" aria-label="DRDO.vn — Botanical Editorial">
      <img className="admin-brand-lockup__halo" src="/brand/ui-kit/logo-halo.svg" alt="" aria-hidden="true" />
      <img className="admin-brand-lockup__mark" src={BRAND_LOGO_MARK} alt="" aria-hidden="true" />
      <span className="admin-brand-lockup__domain">DRDO.VN</span>
      <img
        className="admin-brand-lockup__divider"
        src="/brand/ui-kit/botanical-divider.svg"
        alt=""
        aria-hidden="true"
      />
      <span className="admin-brand-lockup__theme">Botanical Editorial</span>
    </div>
  );
}
