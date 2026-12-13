import { Schema, model } from 'mongoose';

const couponCustomerUsageSchema = new Schema({
  couponId: { type: Schema.Types.ObjectId, ref: 'Coupon', required: true },
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  appliedCount: { type: Number, required: true, min: 0 },
});

couponCustomerUsageSchema.index({ couponId: 1, userId: 1 }, { unique: true });

export const CouponCustomerUsageModel = model('CouponCustomerUsage', couponCustomerUsageSchema);
