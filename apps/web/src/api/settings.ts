import { apiGet, apiRequest } from './client';
import type { ShopThemeId } from '../theme/themes';

export interface ShopThemeSetting {
  theme: ShopThemeId;
  updatedAt: string | null;
}

export function fetchShopTheme(): Promise<{ data: ShopThemeSetting }> {
  return apiGet<ShopThemeSetting>('/settings/theme');
}

export function updateShopTheme(theme: ShopThemeId): Promise<{ data: ShopThemeSetting }> {
  return apiRequest<ShopThemeSetting>('PATCH', '/admin/settings/theme', {
    body: { theme },
  });
}
