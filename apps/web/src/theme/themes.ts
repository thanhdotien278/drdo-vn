export const SHOP_THEME_IDS = [
  'botanical',
  'rose-clay',
  'ocean-mineral',
  'warm-amber',
  'midnight-luxe',
] as const;

export type ShopThemeId = (typeof SHOP_THEME_IDS)[number];

export const DEFAULT_THEME_ID: ShopThemeId = 'botanical';
export const THEME_STORAGE_KEY = 'drdo.shopTheme';

export interface ShopThemeMeta {
  id: ShopThemeId;
  name: string;
  description: string;
  isDark: boolean;
  swatches: [string, string, string, string];
}

export const SHOP_THEMES: readonly ShopThemeMeta[] = [
  {
    id: 'botanical',
    name: 'Rừng xanh Thảo mộc',
    description: 'Mặc định DrDo.vn — xanh rừng tự nhiên, nền ngà dịu và điểm nhấn vàng.',
    isDark: false,
    swatches: ['#2f5d33', '#718a62', '#faf9f4', '#d9a428'],
  },
  {
    id: 'rose-clay',
    name: 'Hoa hồng & Đất nung',
    description: 'Sắc hồng đất ấm áp kết hợp nền ngà phấn, phù hợp chiến dịch làm đẹp dịu nhẹ.',
    isDark: false,
    swatches: ['#883a4b', '#7a4b53', '#fcf8f7', '#c8943a'],
  },
  {
    id: 'ocean-mineral',
    name: 'Khoáng biển Dịu mát',
    description: 'Tông xanh khoáng biển thanh khiết trên nền sương sáng, mang lại cảm giác cấp ẩm.',
    isDark: false,
    swatches: ['#1c5a68', '#45717b', '#f5fafa', '#c99636'],
  },
  {
    id: 'warm-amber',
    name: 'Mật ong & Hổ phách',
    description: 'Sắc nâu hổ phách trầm ấm trên nền kem thảo dược, tôn nét tinh chất thiên nhiên.',
    isDark: false,
    swatches: ['#7a4b1e', '#7a603b', '#fcf9f2', '#c88e1e'],
  },
  {
    id: 'midnight-luxe',
    name: 'Đêm rừng Sang trọng',
    description: 'Giao diện tối cao cấp nền xanh rừng đêm, chữ ngà sáng và điểm nhấn sage vàng.',
    isDark: true,
    swatches: ['#8bc292', '#111a14', '#1a271e', '#e5b94c'],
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
