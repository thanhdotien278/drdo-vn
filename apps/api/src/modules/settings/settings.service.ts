import { z } from 'zod';
import {
  DEFAULT_SHOP_THEME,
  SHOP_THEME_IDS,
  SiteSettingModel,
  type ShopThemeId,
} from '../../models/SiteSetting.js';
import { parseInput } from '../../utils/validate.js';
import { recordAudit, type AuditActorInput } from '../audit/audit.service.js';

export interface ShopThemeDto {
  theme: ShopThemeId;
  updatedAt: string | null;
}

const updateThemeSchema = z.object({
  theme: z.enum(SHOP_THEME_IDS),
});

export async function getShopTheme(): Promise<ShopThemeDto> {
  const doc = await SiteSettingModel.findOne({ key: 'default' }).lean();
  return {
    theme: (doc?.theme as ShopThemeId | undefined) ?? DEFAULT_SHOP_THEME,
    updatedAt: doc?.updatedAt ? doc.updatedAt.toISOString() : null,
  };
}

export async function updateShopTheme(
  body: unknown,
  actor: AuditActorInput,
): Promise<ShopThemeDto> {
  const { theme } = parseInput(updateThemeSchema, body, 'Giao diện không hợp lệ');
  const existing = await SiteSettingModel.findOne({ key: 'default' }).lean();
  const previousTheme = (existing?.theme as ShopThemeId | undefined) ?? DEFAULT_SHOP_THEME;

  const updated = await SiteSettingModel.findOneAndUpdate(
    { key: 'default' },
    {
      $set: {
        theme,
        updatedBy: actor.userId ?? null,
      },
      $setOnInsert: { key: 'default' },
    },
    { upsert: true, new: true },
  ).lean();

  await recordAudit({
    actor,
    action: 'settings.theme_update',
    entityType: 'site_setting',
    entityId: 'default',
    previousValue: { theme: previousTheme },
    nextValue: { theme },
  });

  return {
    theme: updated.theme as ShopThemeId,
    updatedAt: updated.updatedAt ? updated.updatedAt.toISOString() : null,
  };
}
