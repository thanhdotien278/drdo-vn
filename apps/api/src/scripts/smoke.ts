import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import mongoose from 'mongoose';

process.env.NODE_ENV = 'test';
process.env.ENABLE_RATE_LIMIT_IN_TEST = 'true';
process.env.MONGODB_URI =
  process.env.MONGODB_SMOKE_URI ?? 'mongodb://127.0.0.1:27017/drdo_smoke';

const { createApp } = await import('../app.js');
const { connectDatabase, disconnectDatabase } = await import('../db/connect.js');
const { seedRegistry } = await import('../seed/registry.js');
const { SEED_USERS } = await import('../seed/users.seed.js');
const { PasswordResetTokenModel } = await import('../models/PasswordResetToken.js');
const { CouponRedemptionModel } = await import('../models/CouponRedemption.js');
const { ProductModel } = await import('../models/Product.js');
const { ReviewModel } = await import('../models/Review.js');
const { UserModel } = await import('../models/User.js');
const { hashPassword } = await import('../modules/auth/password.js');

let server: Server;
let baseUrl: string;

async function req(
  method: string,
  path: string,
  opts: { token?: string; cookie?: string; body?: unknown } = {},
): Promise<{ status: number; body: Record<string, unknown>; setCookies: string[]; text: string }> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.cookie) headers.Cookie = opts.cookie;

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  let body: Record<string, unknown> = {};
  try {
    body = JSON.parse(text) as Record<string, unknown>;
  } catch {
    // non-JSON response (e.g. XML/text)
  }
  const setCookies =
    typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  return { status: res.status, body, setCookies, text };
}

function extractRefreshCookie(setCookies: string[]): string {
  const match = setCookies.find((c) => c.startsWith('drdo_refresh_token='));
  assert.ok(match, 'expected drdo_refresh_token Set-Cookie');
  assert.ok(match.includes('HttpOnly'), 'refresh cookie must be HttpOnly');
  return match.split(';')[0]!;
}

async function login(email: string, password: string) {
  const res = await req('POST', '/api/auth/login', { body: { email, password } });
  assert.equal(res.status, 200, `login failed for ${email}: ${res.text}`);
  const data = res.body.data as { token: string; user: { id: string; roles: string[] } };
  return {
    token: data.token,
    user: data.user,
    cookie: extractRefreshCookie(res.setCookies),
  };
}

async function runSmoke(): Promise<void> {
  await connectDatabase();
  if (mongoose.connection.db) {
    await mongoose.connection.db.dropDatabase();
  }

  for (const [, run] of Object.entries(seedRegistry)) {
    await run();
  }

  const app = createApp();
  server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const { port } = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Health & SEO
    const health = await req('GET', '/health');
    assert.equal(health.status, 200);
    const sitemap = await req('GET', '/sitemap.xml');
    assert.equal(sitemap.status, 200);
    assert.ok(sitemap.text.includes('<urlset'));
    const robots = await req('GET', '/robots.txt');
    assert.equal(robots.status, 200);
    assert.ok(robots.text.includes('Sitemap:'));
    console.log('[smoke] 1. Health & SEO OK');

    // 2. Auth HttpOnly cookie rotation & reuse detection
    const customerCreds = SEED_USERS.find((u) => u.email === 'customer@drdo.vn')!;
    const employeeCreds = SEED_USERS.find((u) => u.email === 'employee@drdo.vn')!;
    const adminCreds = SEED_USERS.find((u) => u.email === 'admin@drdo.vn')!;

    const custAuth = await login(customerCreds.email, customerCreds.password);
    const rotated = await req('POST', '/api/auth/refresh', { cookie: custAuth.cookie });
    assert.equal(rotated.status, 200, `refresh failed: ${rotated.text}`);
    const newCookie = extractRefreshCookie(rotated.setCookies);
    assert.notEqual(newCookie, custAuth.cookie);

    const reused = await req('POST', '/api/auth/refresh', { cookie: custAuth.cookie });
    assert.equal(reused.status, 401);
    assert.equal((reused.body.error as { code?: string })?.code, 'REFRESH_TOKEN_REUSED');
    console.log('[smoke] 2. Auth HttpOnly cookie rotation & reuse detection OK');

    // 3. Forgot / Reset Password
    const resetEmail = 'smoke-reset@drdo.vn';
    const resetUser = await UserModel.create({
      email: resetEmail,
      passwordHash: await hashPassword('OldPass123!'),
      fullName: 'Smoke Reset User',
      phone: '0901112223',
      roles: ['customer'],
      status: 'active',
    });
    const forgot = await req('POST', '/api/auth/forgot-password', { body: { email: resetEmail } });
    assert.equal(forgot.status, 200);

    const rawResetToken = 'smoke-reset-token-123456';
    await PasswordResetTokenModel.deleteMany({ userId: resetUser._id }).exec();
    await PasswordResetTokenModel.create({
      userId: resetUser._id,
      tokenHash: crypto.createHash('sha256').update(rawResetToken).digest('hex'),
      expiresAt: new Date(Date.now() + 15 * 60 * 1000),
    });
    const resetRes = await req('POST', '/api/auth/reset-password', {
      body: { token: rawResetToken, newPassword: 'NewPass123!' },
    });
    assert.equal(resetRes.status, 200, `reset-password failed: ${resetRes.text}`);
    const resetLogin = await login(resetEmail, 'NewPass123!');
    assert.ok(resetLogin.token);
    console.log('[smoke] 3. Forgot / Reset Password OK');

    // 4. Exact RBAC
    const empAuth = await login(employeeCreds.email, employeeCreds.password);
    const admAuth = await login(adminCreds.email, adminCreds.password);

    assert.equal((await req('GET', '/api/employee/orders', { token: custAuth.token })).status, 403);
    assert.equal((await req('GET', '/api/admin/settings', { token: custAuth.token })).status, 403);
    assert.equal((await req('GET', '/api/admin/settings', { token: empAuth.token })).status, 403);
    assert.equal((await req('GET', '/api/employee/orders', { token: admAuth.token })).status, 403);
    assert.equal((await req('GET', '/api/employee/orders', { token: empAuth.token })).status, 200);
    assert.equal((await req('GET', '/api/admin/settings', { token: admAuth.token })).status, 200);
    console.log('[smoke] 4. Exact RBAC OK');

    // 5. Variant stock reserve/release + Guest Checkout + /orders/lookup + self-cancel
    const prodList = await req('GET', '/api/products?limit=5');
    assert.equal(prodList.status, 200);
    const listItems = prodList.body.data as Array<{ slug: string }>;
    assert.ok(listItems.length > 0, 'expected seeded products');
    interface SmokeProductDetail {
      id: string;
      variants: Array<{
        id: string;
        sku: string;
        stockOnHand: number;
        stockReserved: number;
        availableStock: number;
        isActive: boolean;
      }>;
    }
    let targetProduct: SmokeProductDetail | null = null;
    for (const item of listItems) {
      const detail = await req('GET', `/api/products/${item.slug}`);
      if (detail.status === 200) {
        const candidate = detail.body.data as SmokeProductDetail;
        if (candidate.variants?.some((v) => v.isActive && v.availableStock >= 3)) {
          targetProduct = candidate;
          break;
        }
      }
    }
    assert.ok(targetProduct, 'expected seeded product with active variant stock >= 3');
    const targetVariant = targetProduct.variants.find((v) => v.isActive && v.availableStock >= 3)!;
    const initialProdDoc = await ProductModel.findById(targetProduct.id).lean().exec();
    const initialVarDoc = initialProdDoc!.variants.find((v) => v._id.toString() === targetVariant.id)!;

    const guestPhone = '0912345678';
    const guestOrderRes = await req('POST', '/api/orders', {
      body: {
        items: [{ productId: targetProduct.id, variantId: targetVariant.id, qty: 1 }],
        shipping: {
          fullName: 'Khách Smoke',
          phone: guestPhone,
          province: 'TP. Hồ Chí Minh',
          district: 'Quận 1',
          ward: 'Phường Bến Nghé',
          line1: '123 Lê Lợi',
        },
        paymentMethod: 'bank_transfer',
      },
    });
    assert.equal(guestOrderRes.status, 201, `guest checkout failed: ${guestOrderRes.text}`);
    const guestOrder = guestOrderRes.body.data as { orderNo: string; orderStatus: string };
    assert.equal(guestOrder.orderStatus, 'pending');

    const afterReserve = await ProductModel.findById(targetProduct.id).lean().exec();
    const reservedVar = afterReserve!.variants.find((v) => v._id.toString() === targetVariant.id)!;
    assert.equal(reservedVar.stockReserved, initialVarDoc.stockReserved + 1);

    const lookupRes = await req('POST', '/api/orders/lookup', {
      body: { orderNo: guestOrder.orderNo, shippingPhone: guestPhone },
    });
    assert.equal(lookupRes.status, 200);
    assert.equal((lookupRes.body.data as Record<string, unknown>).notesInternal, undefined);

    const guestCancel = await req('POST', '/api/orders/lookup/cancel', {
      body: { orderNo: guestOrder.orderNo, shippingPhone: guestPhone, reason: 'Đổi ý smoke' },
    });
    assert.equal(guestCancel.status, 200);
    assert.equal((guestCancel.body.data as { orderStatus: string }).orderStatus, 'cancelled');

    const afterRelease = await ProductModel.findById(targetProduct.id).lean().exec();
    const releasedVar = afterRelease!.variants.find((v) => v._id.toString() === targetVariant.id)!;
    assert.equal(releasedVar.stockReserved, initialVarDoc.stockReserved);
    console.log('[smoke] 5. Variant stock reserve/release, Guest Checkout, Lookup & Self-cancel OK');

    // 6. Customer Checkout with Coupon + Loyalty Redeem + Cancel (nhả coupon + hoàn điểm)
    const adjustRes = await req('POST', `/api/admin/customers/${custAuth.user.id}/loyalty/adjustments`, {
      token: admAuth.token,
      body: { points: 500, reason: 'Smoke test bonus' },
    });
    assert.equal(adjustRes.status, 201, `loyalty adjust failed: ${adjustRes.text}`);

    const loyaltyBefore = (await req('GET', '/api/loyalty', { token: custAuth.token })).body.data as {
      balance: number;
    };

    const addCart1 = await req('POST', '/api/cart/items', {
      token: custAuth.token,
      body: { productId: targetProduct.id, variantId: targetVariant.id, qty: 1 },
    });
    assert.ok(addCart1.status === 200 || addCart1.status === 201, `add cart1 failed: ${addCart1.text}`);

    const custOrder1 = await req('POST', '/api/orders', {
      token: custAuth.token,
      body: {
        shipping: {
          fullName: 'Khách hàng DrDo',
          phone: '0900000003',
          province: 'Hà Nội',
          district: 'Quận Hoàn Kiếm',
          ward: 'Phường Hàng Bài',
          line1: '10 Tràng Tiền',
        },
        paymentMethod: 'cod',
        couponCode: 'DRDO10',
        pointsToRedeem: 100,
      },
    });
    assert.equal(custOrder1.status, 201, `customer checkout failed: ${custOrder1.text}`);
    const custOrder1Data = custOrder1.body.data as { id: string; orderNo: string };

    const custCancel = await req('POST', `/api/orders/${custOrder1Data.orderNo}/cancel`, {
      token: custAuth.token,
      body: { reason: 'Hủy để kiểm tra hoàn điểm & nhả coupon' },
    });
    assert.equal(custCancel.status, 200);

    const redemption = await CouponRedemptionModel.findOne({ orderId: custOrder1Data.id }).lean().exec();
    assert.equal(redemption?.status, 'released');

    const loyaltyAfterCancel = (await req('GET', '/api/loyalty', { token: custAuth.token })).body.data as {
      balance: number;
    };
    assert.equal(loyaltyAfterCancel.balance, loyaltyBefore.balance);
    console.log('[smoke] 6. Customer Checkout (Coupon + Points) & Cancel refund/release OK');

    // 7. Lifecycle pending -> processing -> shipped (deduct) -> delivered (Loyalty 1x) + RBAC paid->unpaid + Review
    const addCart2 = await req('POST', '/api/cart/items', {
      token: custAuth.token,
      body: { productId: targetProduct.id, variantId: targetVariant.id, qty: 1 },
    });
    assert.ok(addCart2.status === 200 || addCart2.status === 201, `add cart2 failed: ${addCart2.text}`);

    const custOrder2 = await req('POST', '/api/orders', {
      token: custAuth.token,
      body: {
        shipping: {
          fullName: 'Khách hàng DrDo',
          phone: '0900000003',
          province: 'Hà Nội',
          district: 'Quận Hoàn Kiếm',
          ward: 'Phường Hàng Bài',
          line1: '10 Tràng Tiền',
        },
        paymentMethod: 'bank_transfer',
      },
    });
    assert.equal(custOrder2.status, 201);
    const order2No = (custOrder2.body.data as { orderNo: string }).orderNo;

    assert.equal(
      (await req('PATCH', `/api/employee/orders/${order2No}/status`, {
        token: empAuth.token,
        body: { status: 'processing' },
      })).status,
      200,
    );
    assert.equal(
      (await req('PATCH', `/api/employee/orders/${order2No}/status`, {
        token: empAuth.token,
        body: { status: 'shipped', carrierName: 'GHN', trackingCode: 'GHN-SMOKE-01' },
      })).status,
      200,
    );

    const afterDeduct = await ProductModel.findById(targetProduct.id).lean().exec();
    const deductedVar = afterDeduct!.variants.find((v) => v._id.toString() === targetVariant.id)!;
    assert.equal(deductedVar.stockOnHand, initialVarDoc.stockOnHand - 1);

    // Payment RBAC: Employee unpaid -> paid (200), paid -> unpaid (403); Admin paid -> unpaid (200)
    assert.equal(
      (await req('PATCH', `/api/employee/orders/${order2No}/payment`, {
        token: empAuth.token,
        body: { paymentStatus: 'paid' },
      })).status,
      200,
    );
    assert.equal(
      (await req('PATCH', `/api/employee/orders/${order2No}/payment`, {
        token: empAuth.token,
        body: { paymentStatus: 'unpaid', reason: 'Employee cannot revert' },
      })).status,
      403,
    );
    assert.equal(
      (await req('PATCH', `/api/admin/orders/${order2No}/payment`, {
        token: admAuth.token,
        body: { paymentStatus: 'unpaid', reason: 'Admin revert smoke' },
      })).status,
      200,
    );

    // Delivered -> Loyalty accrued once (and NOT accrued at shipped/paid)
    const balanceAtShippedPaid = ((await req('GET', '/api/loyalty', { token: custAuth.token })).body.data as {
      balance: number;
    }).balance;
    assert.equal(balanceAtShippedPaid, loyaltyAfterCancel.balance, 'loyalty must not accrue before delivered');

    assert.equal(
      (await req('PATCH', `/api/employee/orders/${order2No}/status`, {
        token: empAuth.token,
        body: { status: 'delivered' },
      })).status,
      200,
    );
    const balancePostDelivered = ((await req('GET', '/api/loyalty', { token: custAuth.token })).body.data as {
      balance: number;
    }).balance;
    assert.ok(balancePostDelivered > balanceAtShippedPaid, 'expected loyalty points accrued on delivered');

    // Review at delivered (clear any seeded review on this product first to avoid 409)
    await ReviewModel.deleteMany({ userId: custAuth.user.id, productId: targetProduct.id }).exec();
    const reviewCreate = await req('POST', `/api/products/${targetProduct.id}/reviews`, {
      token: custAuth.token,
      body: { rating: 5, comment: 'Sản phẩm rất tốt cho da nhạy cảm!' },
    });
    assert.equal(reviewCreate.status, 201, `review create failed: ${reviewCreate.text}`);
    const { id: reviewId, revision } = reviewCreate.body.data as { id: string; revision: number };
    const moderateRes = await req('PATCH', `/api/employee/reviews/${reviewId}/status`, {
      token: empAuth.token,
      body: { status: 'approved', revision },
    });
    assert.equal(moderateRes.status, 200);
    console.log('[smoke] 7. Order Lifecycle, Deduct, Payment RBAC, Loyalty & Review OK');

    // 8. Rate Limit 429
    let hit429 = false;
    for (let i = 0; i < 35; i += 1) {
      const r = await req('POST', '/api/orders/lookup', {
        body: { orderNo: 'DRD-NONE-000', shippingPhone: '0900000000' },
      });
      if (r.status === 429) {
        assert.equal((r.body.error as { code?: string })?.code, 'RATE_LIMITED');
        hit429 = true;
        break;
      }
    }
    assert.equal(hit429, true, 'expected 429 RATE_LIMITED on order lookup');
    console.log('[smoke] 8. Rate Limit 429 OK');

    console.log('[smoke] ALL CHECKS PASSED');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await disconnectDatabase();
  }
}

runSmoke().catch((error: unknown) => {
  console.error('[smoke] FAILED:', error);
  process.exit(1);
});
