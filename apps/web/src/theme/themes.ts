export const SHOP_THEME_IDS = [
  'botanical-editorial',
  'minimal-apothecary',
  'botanical-emblem',
] as const;

export type ShopThemeId = (typeof SHOP_THEME_IDS)[number];

export const DEFAULT_THEME_ID: ShopThemeId = 'botanical-editorial';
export const THEME_STORAGE_KEY = 'drdo.shopTheme';

export interface ShopThemeMeta {
  id: ShopThemeId;
  code: string;
  name: string;
  badge: string;
  description: string;
  footerDark: boolean;
  logoLight: string;
  logoDark: string;
  logoMark: string;
  swatches: [string, string, string, string];
}

export const SHOP_THEMES: readonly ShopThemeMeta[] = [
  {
    id: 'botanical-editorial',
    code: 'Phương án 01',
    name: 'Botanical Editorial',
    badge: 'Gợi ý chính',
    description:
      'Biên tập thảo mộc sang trọng — xanh rừng #2F5D33, nền ngà #FAF9F4, bo góc mềm 14px và chữ D ôm lá trà.',
    footerDark: false,
    logoLight: '/brand/proposals/01-botanical-editorial/logo.png',
    logoDark: '/brand/proposals/01-botanical-editorial/logo-dark.png',
    logoMark: '/brand/proposals/01-botanical-editorial/logo-mark.png',
    swatches: ['#2f5d33', '#718a62', '#faf9f4', '#d9a428'],
  },
  {
    id: 'minimal-apothecary',
    code: 'Phương án 02',
    name: 'Minimal Apothecary',
    badge: 'Tối giản hiện đại',
    description:
      'Dược mỹ phẩm tối giản — nền sương #F9FAF7, bo góc sắc gọn, đổ bóng phẳng nhẹ và ấn triện giọt tinh chất D-kép.',
    footerDark: false,
    logoLight: '/brand/proposals/02-minimal-apothecary/logo.png',
    logoDark: '/brand/proposals/02-minimal-apothecary/logo-dark.png',
    logoMark: '/brand/proposals/02-minimal-apothecary/logo-mark.png',
    swatches: ['#23472b', '#5d7953', '#f9faf7', '#d9a428'],
  },
  {
    id: 'botanical-emblem',
    code: 'Phương án 03',
    name: 'Botanical Emblem',
    badge: 'Ấn triện cao cấp',
    description:
      'Ấn triện thảo mộc quý phái — ngọc lục bảo #1B4324, vàng champagne #C99528, nền ngà ấm và footer lụa xanh rừng sâu.',
    footerDark: true,
    logoLight: '/brand/proposals/03-botanical-emblem/logo.png',
    logoDark: '/brand/proposals/03-botanical-emblem/logo-dark.png',
    logoMark: '/brand/proposals/03-botanical-emblem/logo-mark.png',
    swatches: ['#1b4324', '#17261a', '#faf7f0', '#c99528'],
  },
];

export function isShopThemeId(value: unknown): value is ShopThemeId {
  return typeof value === 'string' && (SHOP_THEME_IDS as readonly string[]).includes(value);
}

export function getShopThemeMeta(id: ShopThemeId): ShopThemeMeta {
  return SHOP_THEMES.find((item) => item.id === id) ?? SHOP_THEMES[0];
}

export function readCachedTheme(): ShopThemeId {
  try {
    if (typeof window === 'undefined') return DEFAULT_THEME_ID;
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isShopThemeId(raw) ? raw : DEFAULT_THEME_ID;
  } catch {
    return DEFAULT_THEME_ID;
  }
}

export function applyThemeToDocument(
  theme: ShopThemeId,
  options: { persistCache?: boolean } = {},
): void {
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    if (theme === DEFAULT_THEME_ID) {
      delete root.dataset.theme;
    } else {
      root.dataset.theme = theme;
    }

    if (typeof document.querySelector === 'function') {
      let favicon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
      if (!favicon && typeof document.createElement === 'function' && document.head) {
        favicon = document.createElement('link');
        favicon.rel = 'icon';
        favicon.type = 'image/png';
        document.head.appendChild(favicon);
      }
      if (favicon) {
        favicon.href = getShopThemeMeta(theme).logoMark;
      }
    }
  }

  if (options.persistCache !== false) {
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(THEME_STORAGE_KEY, theme);
      }
    } catch {
      // Ignore storage quota/privacy mode failures.
    }
  }
}
