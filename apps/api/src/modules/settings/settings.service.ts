import { z } from 'zod';
import { DEFAULT_SHIPPING_FEE_VND, SiteSettingModel } from '../../models/SiteSetting.js';
import { parseInput } from '../../utils/validate.js';
import { recordAudit, type AuditActorInput } from '../audit/audit.service.js';

export interface ShopSettingsDto {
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

const updateSettingsSchema = z
  .object({
    vietqr: z
      .object({
        bankCode: z.string().trim().max(32).optional(),
        accountNumber: z.string().trim().max(40).optional(),
        accountName: z.string().trim().max(120).optional(),
      })
      .optional(),
    shipping: z
      .object({
        defaultFee: z.coerce.number().int().min(0).max(5_000_000).optional(),
        freeShippingThreshold: z.union([z.coerce.number().int().min(0).max(100_000_000), z.null()]).optional(),
      })
      .optional(),
  })
  .refine((data) => data.vietqr !== undefined || data.shipping !== undefined, {
    message: 'Vui lòng cung cấp ít nhất một cấu hình cần cập nhật',
  });

function toSettingsDto(doc: {
  vietqrBankCode?: string | null;
  vietqrAccountNumber?: string | null;
  vietqrAccountName?: string | null;
  defaultShippingFee?: number | null;
  freeShippingThreshold?: number | null;
  updatedAt?: Date | null;
} | null): ShopSettingsDto {
  return {
    vietqr: {
      bankCode: doc?.vietqrBankCode ?? '',
      accountNumber: doc?.vietqrAccountNumber ?? '',
      accountName: doc?.vietqrAccountName ?? '',
    },
    shipping: {
      defaultFee:
        typeof doc?.defaultShippingFee === 'number' && doc.defaultShippingFee >= 0
          ? doc.defaultShippingFee
          : DEFAULT_SHIPPING_FEE_VND,
      freeShippingThreshold:
        typeof doc?.freeShippingThreshold === 'number' && doc.freeShippingThreshold >= 0
          ? doc.freeShippingThreshold
          : null,
    },
    updatedAt: doc?.updatedAt ? doc.updatedAt.toISOString() : null,
  };
}

export async function getShopSettings(): Promise<ShopSettingsDto> {
  const doc = await SiteSettingModel.findOne({ key: 'default' }).lean();
  return toSettingsDto(doc);
}

export async function updateShopSettings(
  body: unknown,
  actor: AuditActorInput,
): Promise<ShopSettingsDto> {
  const data = parseInput(updateSettingsSchema, body, 'Cấu hình cửa hàng không hợp lệ');
  const existing = await SiteSettingModel.findOne({ key: 'default' }).lean();
  const previous = toSettingsDto(existing);

  const $set: Record<string, unknown> = {
    updatedBy: actor.userId ?? null,
  };

  if (data.vietqr?.bankCode !== undefined) {
    $set.vietqrBankCode = data.vietqr.bankCode;
  }
  if (data.vietqr?.accountNumber !== undefined) {
    $set.vietqrAccountNumber = data.vietqr.accountNumber;
  }
  if (data.vietqr?.accountName !== undefined) {
    $set.vietqrAccountName = data.vietqr.accountName;
  }
  if (data.shipping?.defaultFee !== undefined) {
    $set.defaultShippingFee = data.shipping.defaultFee;
  }
  if (data.shipping?.freeShippingThreshold !== undefined) {
    $set.freeShippingThreshold = data.shipping.freeShippingThreshold;
  }

  const updated = await SiteSettingModel.findOneAndUpdate(
    { key: 'default' },
    {
      $set,
      $setOnInsert: { key: 'default' },
    },
    { upsert: true, new: true },
  ).lean();

  const next = toSettingsDto(updated);

  await recordAudit({
    actor,
    action: 'settings.update',
    entityType: 'site_setting',
    entityId: 'default',
    previousValue: { vietqr: previous.vietqr, shipping: previous.shipping },
    nextValue: { vietqr: next.vietqr, shipping: next.shipping },
  });

  return next;
}
