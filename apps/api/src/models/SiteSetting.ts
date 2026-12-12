import { Schema, model, type HydratedDocument, type InferSchemaType } from 'mongoose';

export const DEFAULT_SHIPPING_FEE_VND = 30_000;

const siteSettingSchema = new Schema(
  {
    key: { type: String, required: true, unique: true, default: 'default' },
    vietqrBankCode: { type: String, default: '', trim: true, maxlength: 32 },
    vietqrAccountNumber: { type: String, default: '', trim: true, maxlength: 40 },
    vietqrAccountName: { type: String, default: '', trim: true, maxlength: 120 },
    defaultShippingFee: { type: Number, required: true, min: 0, default: DEFAULT_SHIPPING_FEE_VND },
    freeShippingThreshold: { type: Number, default: null, min: 0 },
    telegramEnabled: { type: Boolean, default: true },
    telegramBotToken: { type: String, default: '', trim: true, maxlength: 256 },
    telegramChatId: { type: String, default: '', trim: true, maxlength: 120 },
    orderEmailEnabled: { type: Boolean, default: true },
    orderEmailFromName: { type: String, default: '', trim: true, maxlength: 120 },
    orderEmailFromEmail: { type: String, default: '', trim: true, maxlength: 160 },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

export type SiteSetting = InferSchemaType<typeof siteSettingSchema>;
export type SiteSettingDocument = HydratedDocument<SiteSetting>;
export const SiteSettingModel = model('SiteSetting', siteSettingSchema);
