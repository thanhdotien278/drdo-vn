import { withMongoTransaction } from '../../db/withMongoTransaction.js';
import type { ClientSession } from 'mongoose';
import { z } from 'zod';
import { env } from '../../config/env.js';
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

export interface AdminShopSettingsDto extends ShopSettingsDto {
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

export interface NotificationRuntimeConfig {
  vietqr: {
    bankCode: string;
    accountNumber: string;
    accountName: string;
  };
  telegram: {
    enabled: boolean;
    botToken: string;
    chatId: string;
  };
  orderEmail: {
    enabled: boolean;
    fromName: string;
    fromEmail: string;
    from: string;
  };
}

function maskSecret(secret: string | null | undefined): string {
  const trimmed = (secret ?? '').trim();
  if (!trimmed) return '';
  if (trimmed.length <= 8) return '••••';
  return `••••${trimmed.slice(-4)}`;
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
    telegram: z
      .object({
        enabled: z.boolean().optional(),
        botToken: z.string().trim().max(256).optional(),
        clearBotToken: z.boolean().optional(),
        chatId: z.string().trim().max(120).optional(),
      })
      .optional(),
    orderEmail: z
      .object({
        enabled: z.boolean().optional(),
        fromName: z
          .string()
          .trim()
          .max(120)
          .refine((val) => !/[\r\n<>]/.test(val), {
            message: 'Tên người gửi không được chứa ký tự xuống dòng hoặc < >',
          })
          .optional(),
        fromEmail: z
          .union([
            z.literal(''),
            z.string().trim().email('Email người gửi không hợp lệ').max(160),
          ])
          .optional(),
      })
      .optional(),
  })
  .refine(
    (data) =>
      data.vietqr !== undefined ||
      data.shipping !== undefined ||
      data.telegram !== undefined ||
      data.orderEmail !== undefined,
    {
      message: 'Vui lòng cung cấp ít nhất một cấu hình cần cập nhật',
    },
  );

type SiteSettingLean = {
  vietqrBankCode?: string | null;
  vietqrAccountNumber?: string | null;
  vietqrAccountName?: string | null;
  defaultShippingFee?: number | null;
  freeShippingThreshold?: number | null;
  telegramEnabled?: boolean | null;
  telegramBotToken?: string | null;
  telegramChatId?: string | null;
  orderEmailEnabled?: boolean | null;
  orderEmailFromName?: string | null;
  orderEmailFromEmail?: string | null;
  updatedAt?: Date | null;
} | null;

function toSettingsDto(doc: SiteSettingLean): ShopSettingsDto {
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

function toAdminSettingsDto(doc: SiteSettingLean): AdminShopSettingsDto {
  const base = toSettingsDto(doc);
  const token = (doc?.telegramBotToken ?? '').trim();
  return {
    ...base,
    telegram: {
      enabled: doc?.telegramEnabled ?? true,
      chatId: doc?.telegramChatId ?? '',
      botTokenConfigured: token.length > 0,
      botTokenMasked: maskSecret(token),
    },
    orderEmail: {
      enabled: doc?.orderEmailEnabled ?? true,
      fromName: doc?.orderEmailFromName ?? '',
      fromEmail: doc?.orderEmailFromEmail ?? '',
    },
  };
}

function toAuditValue(dto: AdminShopSettingsDto): Record<string, unknown> {
  return {
    vietqr: dto.vietqr,
    shipping: dto.shipping,
    telegram: {
      enabled: dto.telegram.enabled,
      chatId: dto.telegram.chatId,
      botTokenConfigured: dto.telegram.botTokenConfigured,
      botTokenMasked: dto.telegram.botTokenMasked,
    },
    orderEmail: dto.orderEmail,
  };
}

export async function getShopSettings(session: ClientSession | null = null): Promise<ShopSettingsDto> {
  const doc = await SiteSettingModel.findOne({ key: 'default' }).session(session).lean();
  return toSettingsDto(doc);
}

export async function getAdminShopSettings(): Promise<AdminShopSettingsDto> {
  const doc = await SiteSettingModel.findOne({ key: 'default' }).lean();
  return toAdminSettingsDto(doc);
}

function resolveFromHeader(fromName: string, fromEmail: string, fallbackMailFrom: string): string {
  if (fromEmail) {
    return fromName ? `${fromName} <${fromEmail}>` : fromEmail;
  }
  if (fromName) {
    const match = fallbackMailFrom.match(/<([^>]+)>/);
    const fallbackAddr = (match ? match[1] : fallbackMailFrom).trim();
    if (fallbackAddr.includes('@')) {
      return `${fromName} <${fallbackAddr}>`;
    }
  }
  return fallbackMailFrom;
}

/**
 * Internal server-only config resolver for notifications:
 * prioritizes Admin Settings in MongoDB and falls back to env variables.
 */
export async function getNotificationRuntimeConfig(): Promise<NotificationRuntimeConfig> {
  const doc = await SiteSettingModel.findOne({ key: 'default' }).lean();
  const dbToken = (doc?.telegramBotToken ?? '').trim();
  const dbChatId = (doc?.telegramChatId ?? '').trim();
  const fromName = (doc?.orderEmailFromName ?? '').trim();
  const fromEmail = (doc?.orderEmailFromEmail ?? '').trim();

  return {
    vietqr: {
      bankCode: doc?.vietqrBankCode ?? '',
      accountNumber: doc?.vietqrAccountNumber ?? '',
      accountName: doc?.vietqrAccountName ?? '',
    },
    telegram: {
      enabled: doc?.telegramEnabled ?? true,
      botToken: dbToken || env.telegramBotToken.trim(),
      chatId: dbChatId || env.telegramChatId.trim(),
    },
    orderEmail: {
      enabled: doc?.orderEmailEnabled ?? true,
      fromName,
      fromEmail,
      from: resolveFromHeader(fromName, fromEmail, env.mailFrom),
    },
  };
}

export async function updateShopSettings(
  body: unknown,
  actor: AuditActorInput,
): Promise<AdminShopSettingsDto> {
  const data = parseInput(updateSettingsSchema, body, 'Cấu hình cửa hàng không hợp lệ');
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
  if (data.telegram?.enabled !== undefined) {
    $set.telegramEnabled = data.telegram.enabled;
  }
  if (data.telegram?.chatId !== undefined) {
    $set.telegramChatId = data.telegram.chatId;
  }
  if (data.telegram?.clearBotToken === true) {
    $set.telegramBotToken = '';
  } else if (data.telegram?.botToken !== undefined && data.telegram.botToken !== '') {
    $set.telegramBotToken = data.telegram.botToken;
  }
  if (data.orderEmail?.enabled !== undefined) {
    $set.orderEmailEnabled = data.orderEmail.enabled;
  }
  if (data.orderEmail?.fromName !== undefined) {
    $set.orderEmailFromName = data.orderEmail.fromName;
  }
  if (data.orderEmail?.fromEmail !== undefined) {
    $set.orderEmailFromEmail = data.orderEmail.fromEmail;
  }

  return withMongoTransaction(async (session) => {
    const existing = await SiteSettingModel.findOne({ key: 'default' }).session(session).lean();
    const previous = toAdminSettingsDto(existing);

    const updated = await SiteSettingModel.findOneAndUpdate(
      { key: 'default' },
      {
        $set,
        $setOnInsert: { key: 'default' },
      },
      { upsert: true, new: true, session },
    ).lean();

    const next = toAdminSettingsDto(updated);

    await recordAudit({
      actor,
      action: 'settings.update',
      entityType: 'site_setting',
      entityId: 'default',
      previousValue: toAuditValue(previous),
      nextValue: toAuditValue(next),
    }, session);

    return next;
  });
}
