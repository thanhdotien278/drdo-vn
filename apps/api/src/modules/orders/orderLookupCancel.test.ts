import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';

process.env.NODE_ENV = 'test';
const TEST_MONGO_URI =
  process.env.MONGODB_TEST_URI_LOOKUP ?? 'mongodb://127.0.0.1:27017/drdo_vn_test_lookup';

let server: Server;
let baseUrl: string;
const PASSWORD = 'Password123!';

let productId = '';
let variantId = '';

const GUEST_SHIPPING = {
  fullName: 'Khách Vãng Lai',
  phone: '0909111222',
  line1: '100 Nguyễn Huệ',
  ward: 'Bến Nghé',
  district: 'Quận 1',
  province: 'TP. Hồ Chí Minh',
};

async function api(
  method: string,
  path: string,
  options: { token?: string; body?: unknown } = {},
): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      Accept: 'application/json',
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: response.status, body };
}

async function login(email: string): Promise<string> {
  const res = await api('POST', '/api/auth/login', { body: { email, password: PASSWORD } });
  assert.equal(res.status, 200);
  return (res.body.data as { token: string }).token;
}

before(async () => {
  const { connectDatabase } = await import('../../db/connect.js');
  const { createApp } = await import('../../app.js');
  const { UserModel } = await import('../../models/User.js');
  const { BrandModel } = await import('../../models/Brand.js');
  const { CategoryModel } = await import('../../models/Category.js');
  const { ProductModel } = await import('../../models/Product.js');
  const { CartModel } = await import('../../models/Cart.js');
  const { CartItemModel } = await import('../../models/CartItem.js');
  const { OrderModel } = await import('../../models/Order.js');
  const { OrderItemModel } = await import('../../models/OrderItem.js');
  const { OrderStatusEventModel } = await import('../../models/OrderStatusEvent.js');
  const { CouponRedemptionModel } = await import('../../models/CouponRedemption.js');
  const { AuditLogModel } = await import('../../models/AuditLog.js');
  const { SiteSettingModel } = await import('../../models/SiteSetting.js');
  const { hashPassword } = await import('../auth/password.js');

  await connectDatabase(TEST_MONGO_URI);
  await Promise.all([
    UserModel.deleteMany({}),
    CartModel.deleteMany({}),
    CartItemModel.deleteMany({}),
    OrderModel.deleteMany({}),
    OrderItemModel.deleteMany({}),
    OrderStatusEventModel.deleteMany({}),
    CouponRedemptionModel.deleteMany({}),
    AuditLogModel.deleteMany({}),
    ProductModel.deleteMany({}),
    BrandModel.deleteMany({}),
    CategoryModel.deleteMany({}),
    SiteSettingModel.deleteMany({}),
  ]);

  const passwordHash = await hashPassword(PASSWORD);
  await UserModel.create([
    {
      email: 'lookup-cust-a@test.dev',
      passwordHash,
      fullName: 'Khách A',
      roles: ['customer'],
      status: 'active',
    },
    {
      email: 'lookup-cust-b@test.dev',
      passwordHash,
      fullName: 'Khách B',
      roles: ['customer'],
      status: 'active',
    },
  ]);

  const brand = await BrandModel.create({ name: 'Lookup Brand', slug: 'lookup-brand' });
  const category = await CategoryModel.create({ name: 'Lookup Cat', slug: 'lookup-cat' });

  const product = await ProductModel.create({
    name: 'Serum Cấp Ẩm B5',
    slug: 'serum-cap-am-b5',
    sku: 'SERUM-B5',
    price: 320_000,
    stockOnHand: 10,
    stockReserved: 0,
    category: category._id,
    brand: brand._id,
    isActive: true,
    variants: [
      {
        sku: 'SERUM-B5-30ML',
        label: '30ml',
        price: 320_000,
        stockOnHand: 10,
        stockReserved: 0,
        isActive: true,
        displayOrder: 0,
      },
    ],
  });

  productId = String(product._id);
  variantId = String(product.variants[0]._id);

  const app = createApp();
  server = app.listen(0);
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const address = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  const { disconnectDatabase } = await import('../../db/connect.js');
  server?.close();
  server?.closeAllConnections?.();
  await disconnectDatabase();
});

test('AC-1: POST /api/orders/lookup returns order details without notesInternal and returns generic 404 on mismatch', async () => {
  const checkoutRes = await api('POST', '/api/orders', {
    body: {
      paymentMethod: 'bank_transfer',
      shipping: GUEST_SHIPPING,
      items: [{ productId, variantId, qty: 2 }],
    },
  });
  assert.equal(checkoutRes.status, 201);
  const created = checkoutRes.body.data as { orderNo: string };

  const { OrderModel } = await import('../../models/Order.js');
  await OrderModel.updateOne(
    { orderNo: created.orderNo },
    {
      $set: {
        notesInternal: 'Ghi chú nội bộ bí mật',
        carrierName: 'Giao Hàng Nhanh',
        trackingCode: 'GHN123456',
      },
    },
  ).exec();

  const lookupRes = await api('POST', '/api/orders/lookup', {
    body: { orderNo: created.orderNo.toLowerCase(), shippingPhone: ` ${GUEST_SHIPPING.phone} ` },
  });
  assert.equal(lookupRes.status, 200);
  const detail = lookupRes.body.data as Record<string, unknown> & {
    orderNo: string;
    orderStatus: string;
    paymentStatus: string;
    carrierName: string;
    trackingCode: string;
    items: unknown[];
    totals: Record<string, unknown>;
    timeline: unknown[];
  };
  assert.equal(detail.orderNo, created.orderNo);
  assert.equal(detail.orderStatus, 'pending');
  assert.equal(detail.paymentStatus, 'unpaid');
  assert.equal(detail.carrierName, 'Giao Hàng Nhanh');
  assert.equal(detail.trackingCode, 'GHN123456');
  assert.equal(detail.items.length, 1);
  assert.equal(typeof detail.totals.grandTotal, 'number');
  assert.equal(detail.timeline.length >= 1, true);
  assert.equal('notesInternal' in detail, false, 'notesInternal must never leak');

  const wrongPhoneRes = await api('POST', '/api/orders/lookup', {
    body: { orderNo: created.orderNo, shippingPhone: '0999888777' },
  });
  const wrongOrderRes = await api('POST', '/api/orders/lookup', {
    body: { orderNo: 'DRD-20990101-9999', shippingPhone: GUEST_SHIPPING.phone },
  });
  assert.equal(wrongPhoneRes.status, 404);
  assert.equal(wrongOrderRes.status, 404);
  assert.deepEqual(wrongPhoneRes.body, wrongOrderRes.body);
});

test('AC-2: Guest self-cancels pending order via /orders/lookup/cancel, releasing variant stock & coupon idempotently', async () => {
  const { ProductModel } = await import('../../models/Product.js');
  const { OrderModel } = await import('../../models/Order.js');
  const { OrderStatusEventModel } = await import('../../models/OrderStatusEvent.js');

  const beforeProduct = await ProductModel.findById(productId).exec();
  assert.ok(beforeProduct);
  const initialReserved = beforeProduct.variants[0].stockReserved;
  const initialAvailable = beforeProduct.variants[0].availableStock;

  const checkoutRes = await api('POST', '/api/orders', {
    body: {
      paymentMethod: 'cod',
      shipping: GUEST_SHIPPING,
      items: [{ productId, variantId, qty: 2 }],
    },
  });
  assert.equal(checkoutRes.status, 201);
  const created = checkoutRes.body.data as { id: string; orderNo: string };

  const cancelRes = await api('POST', '/api/orders/lookup/cancel', {
    body: {
      orderNo: created.orderNo,
      shippingPhone: GUEST_SHIPPING.phone,
      reason: 'Đặt nhầm sản phẩm',
    },
  });
  assert.equal(cancelRes.status, 200);
  const cancelled = cancelRes.body.data as {
    orderStatus: string;
    timeline: { toStatus: string; reason: string }[];
  };
  assert.equal(cancelled.orderStatus, 'cancelled');
  assert.equal(cancelled.timeline.at(-1)?.toStatus, 'cancelled');
  assert.equal(cancelled.timeline.at(-1)?.reason, 'Đặt nhầm sản phẩm');

  const afterOrder = await OrderModel.findById(created.id).exec();
  assert.equal(afterOrder?.inventoryState, 'released');

  const afterProduct = await ProductModel.findById(productId).exec();
  assert.equal(afterProduct?.variants[0].stockReserved, initialReserved);
  assert.equal(afterProduct?.variants[0].availableStock, initialAvailable);

  const events = await OrderStatusEventModel.find({ orderId: created.id, toStatus: 'cancelled' }).exec();
  assert.equal(events.length, 1);
  assert.equal(events[0].fromStatus, 'pending');
  assert.equal(events[0].changedBy, null);

  // AC-3: Calling cancel again on already cancelled order returns 400 and does not double-release stock
  const secondCancel = await api('POST', '/api/orders/lookup/cancel', {
    body: { orderNo: created.orderNo, shippingPhone: GUEST_SHIPPING.phone },
  });
  assert.equal(secondCancel.status, 400);
  const afterSecondProduct = await ProductModel.findById(productId).exec();
  assert.equal(afterSecondProduct?.variants[0].stockReserved, initialReserved);
  assert.equal(afterSecondProduct?.variants[0].availableStock, initialAvailable);
});

test('AC-2 & AC-3: Customer self-cancels own pending order, cannot cancel other customer order or non-pending orders', async () => {
  const tokenA = await login('lookup-cust-a@test.dev');
  const tokenB = await login('lookup-cust-b@test.dev');

  await api('POST', '/api/cart/items', { token: tokenA, body: { productId, variantId, qty: 1 } });
  const orderRes1 = await api('POST', '/api/orders', {
    token: tokenA,
    body: { paymentMethod: 'cod', shipping: GUEST_SHIPPING },
  });
  assert.equal(orderRes1.status, 201);
  const order1 = orderRes1.body.data as { id: string; orderNo: string };

  // Customer B cannot cancel Customer A's order
  const crossCancel = await api('POST', `/api/orders/${order1.orderNo}/cancel`, {
    token: tokenB,
    body: {},
  });
  assert.equal(crossCancel.status, 404);

  // Customer A cancels own pending order (also releases CouponRedemption)
  const { CouponRedemptionModel } = await import('../../models/CouponRedemption.js');
  const { UserModel } = await import('../../models/User.js');
  const custA = await UserModel.findOne({ email: 'lookup-cust-a@test.dev' }).exec();
  assert.ok(custA);
  const { CouponModel } = await import('../../models/Coupon.js');
  const coupon = await CouponModel.create({ code: 'LEGACY-' + order1.id, promotionId: order1.id });
  await CouponRedemptionModel.create({
    couponId: coupon._id,
    promotionId: order1.id,
    orderId: order1.id,
    orderNo: order1.orderNo,
    userId: custA._id,
    code: 'TEST10',
    discountAmount: 10_000,
    status: 'applied',
  });

  const cancelRes = await api('POST', `/api/orders/${order1.orderNo}/cancel`, {
    token: tokenA,
    body: { reason: 'Đổi ý' },
  });
  assert.equal(cancelRes.status, 200);
  assert.equal((cancelRes.body.data as { orderStatus: string }).orderStatus, 'cancelled');
  const redemption = await CouponRedemptionModel.findOne({ orderId: order1.id }).exec();
  assert.equal(redemption?.status, 'released');
  assert.equal((await CouponModel.findById(coupon._id))?.appliedCount, 0);

  // Non-pending statuses (processing, shipped, delivered) are rejected with 400
  const { OrderModel } = await import('../../models/Order.js');
  for (const status of ['processing', 'shipped', 'delivered'] as const) {
    await api('POST', '/api/cart/items', { token: tokenA, body: { productId, variantId, qty: 1 } });
    const orderRes = await api('POST', '/api/orders', {
      token: tokenA,
      body: { paymentMethod: 'cod', shipping: GUEST_SHIPPING },
    });
    assert.equal(orderRes.status, 201);
    const created = orderRes.body.data as { id: string; orderNo: string };
    await OrderModel.updateOne({ _id: created.id }, { $set: { orderStatus: status } }).exec();

    const blockedCustomer = await api('POST', `/api/orders/${created.orderNo}/cancel`, {
      token: tokenA,
      body: {},
    });
    assert.equal(blockedCustomer.status, 400);

    const blockedGuest = await api('POST', '/api/orders/lookup/cancel', {
      body: { orderNo: created.orderNo, shippingPhone: GUEST_SHIPPING.phone },
    });
    assert.equal(blockedGuest.status, 400);
  }
});

test('AC-1: POST /api/orders/lookup enforces 429 RATE_LIMITED when rate limiting is enabled', async () => {
  const prev = process.env.ENABLE_RATE_LIMIT_IN_TEST;
  process.env.ENABLE_RATE_LIMIT_IN_TEST = 'true';
  try {
    let lastStatus = 0;
    let lastBody: Record<string, unknown> = {};
    for (let i = 0; i < 35; i++) {
      const res = await api('POST', '/api/orders/lookup', {
        body: { orderNo: 'DRD-20990101-0001', shippingPhone: '0909111222' },
      });
      lastStatus = res.status;
      lastBody = res.body;
      if (lastStatus === 429) break;
    }
    assert.equal(lastStatus, 429);
    assert.equal((lastBody.error as { code?: string } | undefined)?.code, 'RATE_LIMITED');
  } finally {
    if (prev === undefined) {
      delete process.env.ENABLE_RATE_LIMIT_IN_TEST;
    } else {
      process.env.ENABLE_RATE_LIMIT_IN_TEST = prev;
    }
  }
});
