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

export interface AdminShopSettings extends ShopSettings {
  telegram: {
    enabled: boolean;
    chatId: string;
    botTokenConfigured: boolean;
    botTokenMasked: string;
  };
  orderEmail: {
    enabled: boolean;
    fromName: string;
    fromEmail: string;
  };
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
  telegram?: {
    enabled?: boolean;
    botToken?: string;
    clearBotToken?: boolean;
    chatId?: string;
  };
  orderEmail?: {
    enabled?: boolean;
    fromName?: string;
    fromEmail?: string;
  };
}

export function fetchPublicSettings(): Promise<{ data: ShopSettings }> {
  return apiGet<ShopSettings>('/settings/public');
}

export function fetchAdminSettings(): Promise<{ data: AdminShopSettings }> {
  return apiGet<AdminShopSettings>('/admin/settings');
}

export function updateAdminSettings(
  input: UpdateShopSettingsInput,
): Promise<{ data: AdminShopSettings }> {
  return apiRequest<AdminShopSettings>('PATCH', '/admin/settings', { body: input });
}
