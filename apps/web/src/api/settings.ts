import { apiGet, apiRequest } from './client';

export interface ShopSettings {
  vietqr: {
    bankCode: string;
    accountNumber: string;
    accountName: string;
  };
  shipping: {
    defaultFee: number;
    freeShippingThreshold: number | null;
  };
  updatedAt: string | null;
}

export interface UpdateShopSettingsInput {
  vietqr?: {
    bankCode?: string;
    accountNumber?: string;
    accountName?: string;
  };
  shipping?: {
    defaultFee?: number;
    freeShippingThreshold?: number | null;
  };
}

export function fetchPublicSettings(): Promise<{ data: ShopSettings }> {
  return apiGet<ShopSettings>('/settings/public');
}

export function fetchAdminSettings(): Promise<{ data: ShopSettings }> {
  return apiGet<ShopSettings>('/admin/settings');
}

export function updateAdminSettings(
  input: UpdateShopSettingsInput,
): Promise<{ data: ShopSettings }> {
  return apiRequest<ShopSettings>('PATCH', '/admin/settings', { body: input });
}
