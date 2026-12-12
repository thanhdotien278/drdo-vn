import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

export const SHOP_THEME_IDS = [
  'botanical',
  'rose-clay',
  'ocean-mineral',
  'warm-amber',
  'midnight-luxe',
] as const;

export type ShopThemeId = (typeof SHOP_THEME_IDS)[number];

export const DEFAULT_SHOP_THEME: ShopThemeId = 'botanical';

const siteSettingSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, default: 'default' },
    theme: {
      type: String,
      enum: SHOP_THEME_IDS,
      required: true,
      default: DEFAULT_SHOP_THEME,
    },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

export type SiteSetting = InferSchemaType<typeof siteSettingSchema>;
export type SiteSettingDocument = HydratedDocument<SiteSetting>;
export const SiteSettingModel = model('SiteSetting', siteSettingSchema);
