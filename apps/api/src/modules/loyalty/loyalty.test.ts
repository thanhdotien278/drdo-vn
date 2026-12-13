import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';

/**
 * Epic 8 integration checks — loyalty accrual at shipped, redemption rules,
 * tier free shipping, and admin tier-config/manual adjustments against a
 * real MongoDB test database (same pattern as modules/orders/checkout.test.ts).
 * Requires MongoDB running; override with MONGODB_TEST_URI_LOYALTY.
 */

process.env.NODE_ENV = 'test';
const TEST_MONGO_URI =
  process.env.MONGODB_TEST_URI_LOYALTY ?? 'mongodb://127.0.0.1:27017/drdo_vn_test_loyalty';

let server: Server;
let baseUrl: string;

const PASSWORD = 'Password123!';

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

function errorCode(body: Record<string, unknown>): string | undefined {
  return (body.error as { code?: string } | undefined)?.code;
}

async function login(email: string): Promise<string> {
  const res = await api('POST', '/api/auth/login', { body: { email, password: PASSWORD } });
  assert.equal(res.status, 200, `login ${email} failed: ${JSON.stringify(res.body)}`);
  return (res.body.data as { token: string }).token;
}

const SHIPPING = {
  fullName: 'Nguyễn Loyalty',
  phone: '0912345678',
  line1: '12 Đường Test',
  ward: 'Phường Test',
  district: 'Quận Test',
  province: 'TP. Hồ Chí Minh',
};

const products: Record<string, { id: string; price: number }> = {};

async function addToCart(token: string, productId: string, qty: number) {
  return api('POST', '/api/cart/items', { token, body: { productId, qty } });
}

async function checkoutOrder(token: string, extra: Record<string, unknown> = {}) {
  return api('POST', '/api/orders', {
    token,
    body: { paymentMethod: 'cod', shipping: SHIPPING, ...extra },
  });
}

async function shipOrder(token: string, orderNo: string) {
  const toProcessing = await api('PATCH', `/api/employee/orders/${orderNo}/status`, {
    token,
    body: { status: 'processing' },
  });
  assert.equal(toProcessing.status, 200, JSON.stringify(toProcessing.body));
  return api('PATCH', `/api/employee/orders/${orderNo}/status`, {
    token,
    body: { status: 'shipped' },
  });
}

async function deliverOrder(token: string, orderNo: string) {
  const shipped = await shipOrder(token, orderNo);
  assert.equal(shipped.status, 200, JSON.stringify(shipped.body));
  return api('PATCH', `/api/employee/orders/${orderNo}/status`, {
    token,
    body: { status: 'delivered' },
  });
}

async function adjustPoints(adminToken: string, customerId: string, points: number, reason: string) {
  return api('POST', `/api/admin/customers/${customerId}/loyalty/adjustments`, {
    token: adminToken,
    body: { points, reason },
  });
}

async function userId(email: string): Promise<string> {
  const { UserModel } = await import('../../models/User.js');
  const user = await UserModel.findOne({ email }).exec();
  assert.ok(user, `missing test user ${email}`);
  return String(user._id);
}

async function ledgerFor(email: string) {
  const { LoyaltyLedgerEntryModel } = await import('../../models/LoyaltyLedgerEntry.js');
  const id = await userId(email);
  return LoyaltyLedgerEntryModel.find({ userId: id }).sort({ createdAt: 1 }).exec();
}

const CUSTOMERS = [
  'loyal-race@test.dev',
  'loyal-rank@test.dev',
  'loyal-accrue@test.dev',
  'loyal-multiplier@test.dev',
  'loyal-upgrade@test.dev',
  'loyal-redeem@test.dev',
  'loyal-invalid@test.dev',
  'loyal-cap@test.dev',
  'loyal-poor@test.dev',
  'loyal-gold@test.dev',
  'loyal-preview@test.dev',
  'loyal-platinum@test.dev',
  'loyal-cancel@test.dev',
  'loyal-adjust@test.dev',
];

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
  const { LoyaltyLedgerEntryModel } = await import('../../models/LoyaltyLedgerEntry.js');
  const { LoyaltyAccountModel } = await import('../../models/LoyaltyAccount.js');
  const { MembershipTierModel } = await import('../../models/MembershipTier.js');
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
    ProductModel.deleteMany({}),
    BrandModel.deleteMany({}),
    CategoryModel.deleteMany({}),
    LoyaltyLedgerEntryModel.deleteMany({}),
    LoyaltyAccountModel.deleteMany({}),
    MembershipTierModel.deleteMany({}),
    AuditLogModel.deleteMany({}),
    SiteSettingModel.deleteMany({}),
  ]);
  await LoyaltyLedgerEntryModel.syncIndexes();
  await LoyaltyAccountModel.syncIndexes();
  await MembershipTierModel.syncIndexes();

  const passwordHash = await hashPassword(PASSWORD);
  for (const email of CUSTOMERS) {
    await UserModel.create({
      email,
      passwordHash,
      fullName: `Test ${email}`,
      roles: ['customer'],
      status: 'active',
    });
  }
  await UserModel.create({
    email: 'loyal-employee@test.dev',
    passwordHash,
    fullName: 'Test Employee',
    roles: ['employee'],
    status: 'active',
  });
  await UserModel.create({
    email: 'loyal-admin@test.dev',
    passwordHash,
    fullName: 'Test Admin',
    roles: ['admin'],
    status: 'active',
  });

  // Seeded tiers per spec: BRONZE 0/1.0/null; SILVER 2000/1.1/500000;
  // GOLD 5000/1.25/300000; PLATINUM 15000/1.5/0.
  for (const [code, minLifetimePoints, earnMultiplier, freeShippingThreshold] of [
    ['BRONZE', 0, 1, null],
    ['SILVER', 2000, 1.1, 500_000],
    ['GOLD', 5000, 1.25, 300_000],
    ['PLATINUM', 15_000, 1.5, 0],
  ] as const) {
    await MembershipTierModel.create({
      code,
      name: code,
      minLifetimePoints,
      earnMultiplier,
      freeShippingThreshold,
      isActive: true,
    });
  }

  const brand = await BrandModel.create({ name: 'Loyalty Brand', slug: 'loyalty-brand' });
  const category = await CategoryModel.create({ name: 'Loyalty Cat', slug: 'loyalty-cat' });
  const seeds: Array<[string, number]> = [
    ['big', 2_120_000],
    ['tiny', 500],
    ['mil', 1_000_000],
    ['mid', 300_000],
    ['gold-order', 350_000],
    ['upgrade', 500_000],
  ];
  for (const [key, price] of seeds) {
    const product = await ProductModel.create({
      name: `Loyalty ${key}`,
      slug: `loyalty-${key}`,
      sku: `LOY-${key.toUpperCase()}`,
      price,
      stockOnHand: 50,
      category: category._id,
      brand: brand._id,
      isActive: true,
    });
    products[key] = { id: String(product._id), price };
  }

  server = createApp().listen(0);
  const { port } = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${port}`;
});

after(async () => {
  const { disconnectDatabase } = await import('../../db/connect.js');
  server.close();
  await disconnectDatabase();
});

// ---------- Accrual ----------

test('accrual at delivered only: shipped/paid do not accrue; delivered earns 2,120 pts once', async () => {
  const { LoyaltyLedgerEntryModel } = await import('../../models/LoyaltyLedgerEntry.js');
  const { OrderModel } = await import('../../models/Order.js');
  const { accrueForOrder } = await import('./loyalty.service.js');
  const token = await login('loyal-accrue@test.dev');
  const employee = await login('loyal-employee@test.dev');

  assert.equal((await addToCart(token, products.big.id, 1)).status, 201);
  const res = await checkoutOrder(token);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const order = res.body.data as { id: string; orderNo: string; totals: { grandTotal: number } };
  assert.equal(order.totals.grandTotal, 2_150_000);

  // Paid + shipped must NOT accrue points yet.
  const paid = await api('PATCH', `/api/employee/orders/${order.orderNo}/payment`, {
    token: employee,
    body: { paymentStatus: 'paid' },
  });
  assert.equal(paid.status, 200, JSON.stringify(paid.body));
  const shipped = await shipOrder(employee, order.orderNo);
  assert.equal(shipped.status, 200, JSON.stringify(shipped.body));
  assert.equal(
    (await LoyaltyLedgerEntryModel.find({ orderNo: order.orderNo, kind: 'accrual' }).exec()).length,
    0,
    'shipped/paid must not accrue points',
  );

  // Delivered accrues once.
  const delivered = await api('PATCH', `/api/employee/orders/${order.orderNo}/status`, {
    token: employee,
    body: { status: 'delivered' },
  });
  assert.equal(delivered.status, 200, JSON.stringify(delivered.body));

  const entries = await LoyaltyLedgerEntryModel.find({ orderNo: order.orderNo }).exec();
  const accruals = entries.filter((entry) => entry.kind === 'accrual');
  assert.equal(accruals.length, 1, 'exactly one accrual entry');
  assert.equal(accruals[0].delta, 2120);
  assert.equal(accruals[0].balanceAfter, 2120);
  assert.ok(accruals[0].actor?.userId, 'accrual records the delivering actor');

  const summary = await api('GET', '/api/loyalty', { token });
  assert.equal((summary.body.data as { balance: number }).balance, 2120);
  assert.equal((summary.body.data as { lifetimeEarned: number }).lifetimeEarned, 2120);
  assert.equal((summary.body.data as { tierCode: string }).tierCode, 'SILVER');

  // Duplicate deliver replay: a second accrual attempt is a silent no-op.
  const doc = await OrderModel.findOne({ orderNo: order.orderNo }).exec();
  await accrueForOrder(doc!);
  const after = await LoyaltyLedgerEntryModel.find({
    orderNo: order.orderNo,
    kind: 'accrual',
  }).exec();
  assert.equal(after.length, 1, 'replay adds nothing');
});

test('zero accrual: earnBase < 1000 still writes a delta=0 accrual marker at delivered', async () => {
  const { LoyaltyLedgerEntryModel } = await import('../../models/LoyaltyLedgerEntry.js');
  const token = await login('loyal-accrue@test.dev');
  const employee = await login('loyal-employee@test.dev');

  assert.equal((await addToCart(token, products.tiny.id, 1)).status, 201);
  const res = await checkoutOrder(token);
  assert.equal(res.status, 201);
  const orderNo = (res.body.data as { orderNo: string }).orderNo;

  assert.equal((await deliverOrder(employee, orderNo)).status, 200);
  const accrual = await LoyaltyLedgerEntryModel.findOne({
    orderNo,
    kind: 'accrual',
  }).exec();
  assert.ok(accrual, 'accrual marker row exists even when nothing is earned');
  assert.equal(accrual.delta, 0);
});

test('guest order at delivered never accrues points', async () => {
  const { LoyaltyLedgerEntryModel } = await import('../../models/LoyaltyLedgerEntry.js');
  const employee = await login('loyal-employee@test.dev');
  const res = await api('POST', '/api/orders', {
    body: {
      paymentMethod: 'cod',
      shipping: SHIPPING,
      items: [{ productId: products.mil.id, qty: 1 }],
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const orderNo = (res.body.data as { orderNo: string }).orderNo;
  assert.equal((await deliverOrder(employee, orderNo)).status, 200);
  const entries = await LoyaltyLedgerEntryModel.find({ orderNo }).exec();
  assert.equal(entries.length, 0, 'guest orders must not write any loyalty ledger entry');
});

test('tier multiplier: Silver customer earns 1.1x (base 1000 → 1100 pts)', async () => {
  const token = await login('loyal-multiplier@test.dev');
  const employee = await login('loyal-employee@test.dev');
  const admin = await login('loyal-admin@test.dev');

  // Push lifetime past the SILVER floor via a manual adjustment.
  const customerId = await userId('loyal-multiplier@test.dev');
  assert.equal((await adjustPoints(admin, customerId, 2500, 'Bonus')).status, 201);

  assert.equal((await addToCart(token, products.mil.id, 1)).status, 201);
  const res = await checkoutOrder(token);
  assert.equal(res.status, 201);
  const orderNo = (res.body.data as { orderNo: string }).orderNo;
  assert.equal((await deliverOrder(employee, orderNo)).status, 200);

  const entries = await ledgerFor('loyal-multiplier@test.dev');
  const accrual = entries.find((entry) => entry.kind === 'accrual');
  assert.equal(accrual?.delta, 1100);
});

test('tier upgrade: crossing a floor writes a tier_change entry and raises tierCode', async () => {
  const { LoyaltyAccountModel } = await import('../../models/LoyaltyAccount.js');
  const token = await login('loyal-upgrade@test.dev');
  const employee = await login('loyal-employee@test.dev');
  const admin = await login('loyal-admin@test.dev');

  const customerId = await userId('loyal-upgrade@test.dev');
  assert.equal((await adjustPoints(admin, customerId, 1900, 'Bonus')).status, 201);
  let account = await LoyaltyAccountModel.findOne({ userId: customerId }).exec();
  assert.equal(account?.tierCode ?? 'BRONZE', 'BRONZE');

  // 500,000đ earnBase → +500 pts → lifetime 2400 ≥ 2000 → SILVER.
  assert.equal((await addToCart(token, products.upgrade.id, 1)).status, 201);
  const res = await checkoutOrder(token);
  assert.equal(res.status, 201);
  const orderNo = (res.body.data as { orderNo: string }).orderNo;
  assert.equal((await deliverOrder(employee, orderNo)).status, 200);

  account = await LoyaltyAccountModel.findOne({ userId: customerId }).exec();
  assert.equal(account?.tierCode, 'SILVER');
  const entries = await ledgerFor('loyal-upgrade@test.dev');
  const tierChange = entries.find((entry) => entry.kind === 'tier_change');
  assert.ok(tierChange, 'tier_change ledger entry exists');
  assert.equal(tierChange.delta, 0);
});

// ---------- Redemption ----------

test('redeem ok: 500 pts against balance 800 discounts 5,000đ and writes the ledger entry', async () => {
  const token = await login('loyal-redeem@test.dev');
  const admin = await login('loyal-admin@test.dev');
  const customerId = await userId('loyal-redeem@test.dev');
  assert.equal((await adjustPoints(admin, customerId, 800, 'Welcome bonus')).status, 201);

  assert.equal((await addToCart(token, products.mid.id, 1)).status, 201);
  const res = await checkoutOrder(token, { pointsToRedeem: 500 });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const order = res.body.data as {
    orderNo: string;
    totals: { pointsRedeemed: number; pointsDiscountAmount: number; grandTotal: number };
  };
  assert.equal(order.totals.pointsRedeemed, 500);
  assert.equal(order.totals.pointsDiscountAmount, 5000);
  assert.equal(order.totals.grandTotal, 300_000 - 5000 + 30_000);

  const entries = await ledgerFor('loyal-redeem@test.dev');
  const redemption = entries.find((entry) => entry.kind === 'redemption');
  assert.ok(redemption, 'redemption ledger entry written at order creation');
  assert.equal(redemption.delta, -500);
  assert.equal(redemption.balanceAfter, 300);
  assert.equal(redemption.orderNo, order.orderNo);
});

test('redemption rejects non-multiples of 100 with INVALID_POINTS_AMOUNT', async () => {
  const token = await login('loyal-invalid@test.dev');
  assert.equal((await addToCart(token, products.mid.id, 1)).status, 201);
  const res = await checkoutOrder(token, { pointsToRedeem: 150 });
  assert.equal(res.status, 400);
  assert.equal(errorCode(res.body), 'INVALID_POINTS_AMOUNT');
});

test('redemption cap: 7,000 pts exceeds 20% of a 300,000đ subtotal → POINTS_CAP_EXCEEDED', async () => {
  const token = await login('loyal-cap@test.dev');
  const admin = await login('loyal-admin@test.dev');
  const customerId = await userId('loyal-cap@test.dev');
  assert.equal((await adjustPoints(admin, customerId, 10_000, 'Bonus')).status, 201);

  assert.equal((await addToCart(token, products.mid.id, 1)).status, 201);
  const res = await checkoutOrder(token, { pointsToRedeem: 7000 });
  assert.equal(res.status, 400);
  assert.equal(errorCode(res.body), 'POINTS_CAP_EXCEEDED');
});

test('redemption beyond balance → INSUFFICIENT_POINTS and leaves no ledger entry', async () => {
  const token = await login('loyal-poor@test.dev');
  const admin = await login('loyal-admin@test.dev');
  const customerId = await userId('loyal-poor@test.dev');
  assert.equal((await adjustPoints(admin, customerId, 300, 'Bonus')).status, 201);

  assert.equal((await addToCart(token, products.mid.id, 1)).status, 201);
  const res = await checkoutOrder(token, { pointsToRedeem: 500 });
  assert.equal(res.status, 400);
  assert.equal(errorCode(res.body), 'INSUFFICIENT_POINTS');

  const entries = await ledgerFor('loyal-poor@test.dev');
  assert.equal(
    entries.filter((entry) => entry.kind === 'redemption').length,
    0,
    'a rejected redemption must not append to the ledger',
  );
});

// ---------- Tier free shipping ----------

test('free shipping: Gold tier threshold met pre-redemption → fee 0 even with points', async () => {
  const token = await login('loyal-gold@test.dev');
  const admin = await login('loyal-admin@test.dev');
  const customerId = await userId('loyal-gold@test.dev');
  assert.equal((await adjustPoints(admin, customerId, 5000, 'Bonus')).status, 201);

  const preview = await api('POST', '/api/orders/preview', {
    token,
    body: { pointsToRedeem: 1000 },
  });
  // Cart is still empty — preview must fail before we add items.
  assert.equal(preview.status, 400);

  assert.equal((await addToCart(token, products['gold-order'].id, 1)).status, 201);
  const res = await checkoutOrder(token, { pointsToRedeem: 1000 });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const order = res.body.data as {
    membershipTierCode: string | null;
    totals: {
      subtotal: number;
      pointsDiscountAmount: number;
      shippingFee: number;
      grandTotal: number;
    };
  };
  assert.equal(order.totals.subtotal, 350_000);
  assert.equal(order.totals.shippingFee, 0, '350,000 ≥ 300,000 threshold → free shipping');
  assert.equal(order.totals.pointsDiscountAmount, 10_000);
  assert.equal(order.totals.grandTotal, 340_000);
  assert.equal(order.membershipTierCode, 'GOLD');
});

// ---------- Admin adjustments ----------

test('admin adjustment writes a ledger entry and a loyalty.points_adjustment audit', async () => {
  const { AuditLogModel } = await import('../../models/AuditLog.js');
  const admin = await login('loyal-admin@test.dev');
  const customerId = await userId('loyal-adjust@test.dev');

  // Self-contained: fund the account first so the -200 lands on 500.
  assert.equal((await adjustPoints(admin, customerId, 500, 'Nạp điểm')).status, 201);
  const res = await adjustPoints(admin, customerId, -200, 'Điều chỉnh thủ công');
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const entry = res.body.data as { kind: string; delta: number; balanceAfter: number };
  assert.equal(entry.kind, 'adjustment');
  assert.equal(entry.delta, -200);
  assert.equal(entry.balanceAfter, 300);

  const audit = await AuditLogModel.findOne({ action: 'loyalty.points_adjustment' })
    .sort({ createdAt: -1 })
    .exec();
  assert.ok(audit, 'audit record exists');
  assert.equal((audit.nextValue as { delta: number }).delta, -200);

  const summary = await api('GET', `/api/admin/customers/${customerId}/loyalty`, {
    token: admin,
  });
  assert.equal(summary.status, 200);
  assert.equal((summary.body.data as { summary: { balance: number } }).summary.balance, 300);
});

test('adjustment without a reason → 400; employee attempting it → 403', async () => {
  const admin = await login('loyal-admin@test.dev');
  const employee = await login('loyal-employee@test.dev');
  const customerId = await userId('loyal-accrue@test.dev');

  const missingReason = await api('POST', `/api/admin/customers/${customerId}/loyalty/adjustments`, {
    token: admin,
    body: { points: -200 },
  });
  assert.equal(missingReason.status, 400);

  const denied = await adjustPoints(employee, customerId, -200, 'Employee attempt');
  assert.equal(denied.status, 403);
  assert.equal(errorCode(denied.body), 'FORBIDDEN');
});

test('negative adjustment beyond balance → INSUFFICIENT_POINTS and writes nothing', async () => {
  const admin = await login('loyal-admin@test.dev');
  const customerId = await userId('loyal-adjust@test.dev'); // balance 300

  const res = await adjustPoints(admin, customerId, -500, 'Clawback too big');
  assert.equal(res.status, 400);
  assert.equal(errorCode(res.body), 'INSUFFICIENT_POINTS');

  const entries = await ledgerFor('loyal-adjust@test.dev');
  assert.equal(
    entries.filter((entry) => entry.kind === 'adjustment').length,
    2,
    'the rejected adjustment must not append to the ledger',
  );
});

// ---------- Preview / history / tiers endpoints ----------

test('preview returns server totals plus the loyalty block; BRONZE null threshold charges 30,000đ', async () => {
  const token = await login('loyal-preview@test.dev');
  assert.equal((await addToCart(token, products.mid.id, 1)).status, 201);

  const res = await api('POST', '/api/orders/preview', { token, body: { pointsToRedeem: 0 } });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const data = res.body.data as {
    itemCount: number;
    totals: { subtotal: number; shippingFee: number; grandTotal: number; pointsRedeemed: number };
    loyalty: {
      balance: number;
      tierCode: string;
      freeShippingThreshold: number | null;
      freeShippingApplied: boolean;
      maxRedeemablePoints: number;
      pointsToRedeem: number;
    };
  };
  assert.equal(data.totals.subtotal, 300_000);
  assert.equal(data.totals.shippingFee, 30_000, 'null threshold = no free-shipping benefit');
  assert.equal(data.totals.grandTotal, 330_000);
  assert.equal(data.totals.pointsRedeemed, 0);
  assert.equal(data.loyalty.tierCode, 'BRONZE');
  assert.equal(data.loyalty.balance, 0);
  assert.equal(data.loyalty.freeShippingApplied, false);
  assert.equal(data.loyalty.maxRedeemablePoints, 0);
  assert.equal(data.loyalty.pointsToRedeem, 0);
});

test('GET /loyalty/history returns the paginated ledger; employees are rejected 403', async () => {
  const token = await login('loyal-accrue@test.dev');
  const employee = await login('loyal-employee@test.dev');

  const res = await api('GET', '/api/loyalty/history?page=1&limit=5', { token });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const items = res.body.data as Array<{ kind: string; delta: number; balanceAfter: number }>;
  const meta = res.body.meta as { page: number; limit: number; total: number };
  assert.equal(meta.page, 1);
  assert.equal(meta.limit, 5);
  assert.ok(meta.total >= 2, 'accrual + tier_change entries exist for this customer');
  assert.ok(items.length >= 1 && items.length <= 5);
  assert.ok(
    items.every((entry) => typeof entry.delta === 'number' && typeof entry.balanceAfter === 'number'),
  );

  assert.equal((await api('GET', '/api/loyalty', { token: employee })).status, 403);
  assert.equal((await api('GET', '/api/loyalty/history', { token: employee })).status, 403);
});

test('GET/PATCH /admin/loyalty/tiers lists tiers, writes AuditLog, and enforces admin RBAC', async () => {
  const { AuditLogModel } = await import('../../models/AuditLog.js');
  const admin = await login('loyal-admin@test.dev');
  const employee = await login('loyal-employee@test.dev');

  assert.equal((await api('GET', '/api/admin/loyalty/tiers', { token: employee })).status, 403);

  const list = await api('GET', '/api/admin/loyalty/tiers', { token: admin });
  assert.equal(list.status, 200, JSON.stringify(list.body));
  const tiers = list.body.data as Array<{
    id: string;
    code: string;
    minLifetimePoints: number;
    earnMultiplier: number;
    displayOrder: number;
  }>;
  assert.deepEqual(
    tiers.map((tier) => tier.code),
    ['BRONZE', 'SILVER', 'GOLD', 'PLATINUM'],
  );

  const silver = tiers.find((tier) => tier.code === 'SILVER')!;
  const employeePatch = await api('PATCH', `/api/admin/loyalty/tiers/${silver.id}`, {
    token: employee,
    body: { name: 'Blocked' },
  });
  assert.equal(employeePatch.status, 403);

  const patched = await api('PATCH', `/api/admin/loyalty/tiers/${silver.id}`, {
    token: admin,
    body: { name: 'Bạc mới', earnMultiplier: 1.2 },
  });
  assert.equal(patched.status, 200, JSON.stringify(patched.body));
  const updated = patched.body.data as { name: string; earnMultiplier: number; displayOrder: number };
  assert.equal(updated.name, 'Bạc mới');
  assert.equal(updated.earnMultiplier, 1.2);
  assert.equal(updated.displayOrder, silver.displayOrder, 'displayOrder round-trips');

  const audit = await AuditLogModel.findOne({ action: 'loyalty.tier_update' })
    .sort({ createdAt: -1 })
    .exec();
  assert.ok(audit, 'tier update writes an AuditLog record');
  assert.equal((audit.nextValue as { name: string }).name, 'Bạc mới');

  // Restore so later runs and sibling tests see the seeded values.
  const restored = await api('PATCH', `/api/admin/loyalty/tiers/${silver.id}`, {
    token: admin,
    body: { name: 'SILVER', earnMultiplier: 1.1 },
  });
  assert.equal(restored.status, 200);
});

// ---------- Remaining matrix behaviors ----------

test('PLATINUM threshold=0 means free shipping on every order', async () => {
  const token = await login('loyal-platinum@test.dev');
  const admin = await login('loyal-admin@test.dev');
  const customerId = await userId('loyal-platinum@test.dev');
  assert.equal((await adjustPoints(admin, customerId, 15_000, 'VIP bonus')).status, 201);

  assert.equal((await addToCart(token, products.tiny.id, 1)).status, 201);
  const res = await checkoutOrder(token);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const order = res.body.data as {
    membershipTierCode: string | null;
    totals: { shippingFee: number; grandTotal: number };
  };
  assert.equal(order.membershipTierCode, 'PLATINUM');
  assert.equal(order.totals.shippingFee, 0, 'threshold 0 = always free, even on a 500đ order');
  assert.equal(order.totals.grandTotal, 500);
});

test('Story 5.4: staff & customer pre-shipment cancel refunds redeemed points once without raising lifetimeEarned', async () => {
  const { LoyaltyLedgerEntryModel } = await import('../../models/LoyaltyLedgerEntry.js');
  const { OrderModel } = await import('../../models/Order.js');
  const { refundPointsForOrder } = await import('./loyalty.service.js');

  const token = await login('loyal-cancel@test.dev');
  const employee = await login('loyal-employee@test.dev');
  const admin = await login('loyal-admin@test.dev');
  const customerId = await userId('loyal-cancel@test.dev');
  assert.equal((await adjustPoints(admin, customerId, 600, 'Bonus')).status, 201);

  const beforeSummary = (await api('GET', '/api/loyalty', { token })).body.data as {
    balance: number;
    lifetimeEarned: number;
  };
  assert.equal(beforeSummary.balance, 600);
  const initialLifetime = beforeSummary.lifetimeEarned;

  // 1) Staff cancels a processing order with pointsRedeemed = 500
  assert.equal((await addToCart(token, products.mid.id, 1)).status, 201);
  const res1 = await checkoutOrder(token, { pointsToRedeem: 500 });
  assert.equal(res1.status, 201, JSON.stringify(res1.body));
  const order1No = (res1.body.data as { orderNo: string }).orderNo;

  const toProcessing = await api('PATCH', `/api/employee/orders/${order1No}/status`, {
    token: employee,
    body: { status: 'processing' },
  });
  assert.equal(toProcessing.status, 200, JSON.stringify(toProcessing.body));

  const cancelledByStaff = await api('PATCH', `/api/employee/orders/${order1No}/status`, {
    token: employee,
    body: { status: 'cancelled' },
  });
  assert.equal(cancelledByStaff.status, 200, JSON.stringify(cancelledByStaff.body));

  // Replaying refundPointsForOrder on the same order must be a silent no-op.
  const order1Doc = await OrderModel.findOne({ orderNo: order1No }).exec();
  assert.ok(order1Doc);
  await refundPointsForOrder(order1Doc);

  const afterStaffCancel = (await api('GET', '/api/loyalty', { token })).body.data as {
    balance: number;
    lifetimeEarned: number;
  };
  assert.equal(afterStaffCancel.balance, 600, 'staff cancel refunds all 500 redeemed points');
  assert.equal(
    afterStaffCancel.lifetimeEarned,
    initialLifetime,
    'refund must not increase lifetimeEarned',
  );
  const order1RefundCount = await LoyaltyLedgerEntryModel.countDocuments({
    orderId: order1Doc._id,
    kind: 'refund',
  }).exec();
  assert.equal(order1RefundCount, 1, 'idempotent: exactly 1 refund entry per order');

  // 2) Customer self-cancels a pending order with pointsRedeemed = 400
  assert.equal((await addToCart(token, products.mid.id, 1)).status, 201);
  const res2 = await checkoutOrder(token, { pointsToRedeem: 400 });
  assert.equal(res2.status, 201, JSON.stringify(res2.body));
  const order2No = (res2.body.data as { orderNo: string }).orderNo;

  const selfCancelled = await api('POST', `/api/orders/${order2No}/cancel`, {
    token,
    body: { reason: 'Đổi ý' },
  });
  assert.equal(selfCancelled.status, 200, JSON.stringify(selfCancelled.body));

  const afterSelfCancel = (await api('GET', '/api/loyalty', { token })).body.data as {
    balance: number;
    lifetimeEarned: number;
  };
  assert.equal(afterSelfCancel.balance, 600, 'customer self-cancel refunds all 400 redeemed points');
  assert.equal(afterSelfCancel.lifetimeEarned, initialLifetime);

  // 3) Cancelled order with pointsRedeemed = 0 creates no refund entry
  assert.equal((await addToCart(token, products.mid.id, 1)).status, 201);
  const res3 = await checkoutOrder(token, { pointsToRedeem: 0 });
  assert.equal(res3.status, 201, JSON.stringify(res3.body));
  const order3No = (res3.body.data as { orderNo: string }).orderNo;
  const order3Id = (res3.body.data as { id: string }).id;

  const cancelZero = await api('POST', `/api/orders/${order3No}/cancel`, {
    token,
    body: { reason: 'Không dùng điểm' },
  });
  assert.equal(cancelZero.status, 200);
  const zeroRefundCount = await LoyaltyLedgerEntryModel.countDocuments({
    orderId: order3Id,
    kind: 'refund',
  }).exec();
  assert.equal(zeroRefundCount, 0, 'order with 0 pointsRedeemed must not write a refund row');

  // 4) Shipped order cannot be cancelled and never writes a refund entry
  assert.equal((await addToCart(token, products.mid.id, 1)).status, 201);
  const res4 = await checkoutOrder(token, { pointsToRedeem: 200 });
  assert.equal(res4.status, 201, JSON.stringify(res4.body));
  const order4No = (res4.body.data as { orderNo: string }).orderNo;
  const order4Id = (res4.body.data as { id: string }).id;

  assert.equal(
    (await api('PATCH', `/api/employee/orders/${order4No}/status`, {
      token: employee,
      body: { status: 'processing' },
    })).status,
    200,
  );
  assert.equal(
    (await api('PATCH', `/api/employee/orders/${order4No}/status`, {
      token: employee,
      body: { status: 'shipped', carrierName: 'GHN', trackingCode: 'GHN-54-SHIPPED' },
    })).status,
    200,
  );
  const cancelShippedStaff = await api('PATCH', `/api/employee/orders/${order4No}/status`, {
    token: employee,
    body: { status: 'cancelled' },
  });
  assert.equal(cancelShippedStaff.status, 400);
  const cancelShippedCust = await api('POST', `/api/orders/${order4No}/cancel`, {
    token,
    body: { reason: 'Muộn' },
  });
  assert.equal(cancelShippedCust.status, 400);
  const shippedRefundCount = await LoyaltyLedgerEntryModel.countDocuments({
    orderId: order4Id,
    kind: 'refund',
  }).exec();
  assert.equal(shippedRefundCount, 0, 'shipped order cannot be cancelled or refunded');
});

test('Story 5.4: guest sending pointsToRedeem > 0 at preview or checkout gets 400', async () => {
  const previewRes = await api('POST', '/api/orders/preview', {
    body: {
      items: [{ productId: products.mid.id, qty: 1 }],
      pointsToRedeem: 100,
    },
  });
  assert.equal(previewRes.status, 400, JSON.stringify(previewRes.body));

  const checkoutRes = await api('POST', '/api/orders', {
    body: {
      paymentMethod: 'cod',
      items: [{ productId: products.mid.id, qty: 1 }],
      shipping: {
        fullName: 'Guest Test',
        phone: '0901234567',
        line1: '12 Nguyễn Huệ',
        ward: 'Bến Nghé',
        district: 'Quận 1',
        province: 'TP. Hồ Chí Minh',
      },
      pointsToRedeem: 100,
    },
  });
  assert.equal(checkoutRes.status, 400, JSON.stringify(checkoutRes.body));
});

test('effective free shipping picks lowest threshold between SiteSetting and tier on discountedSubtotal', async () => {
  const { resolveEffectiveShipping } = await import('./loyalty.service.js');
  const { SiteSettingModel } = await import('../../models/SiteSetting.js');
  const token = await login('loyal-preview@test.dev');

  // Unit check: store 200k vs GOLD 300k → picks store 200k.
  const storeWins = resolveEffectiveShipping({
    discountedSubtotal: 250_000,
    defaultShippingFee: 25_000,
    siteFreeShippingThreshold: 200_000,
    tier: { freeShippingThreshold: 300_000 } as never,
  });
  assert.equal(storeWins.shippingFee, 0);
  assert.equal(storeWins.effectiveThreshold, 200_000);
  assert.equal(storeWins.freeShippingSource, 'store');

  // Unit check: store 500k vs GOLD 300k → picks tier 300k.
  const tierWins = resolveEffectiveShipping({
    discountedSubtotal: 350_000,
    defaultShippingFee: 25_000,
    siteFreeShippingThreshold: 500_000,
    tier: { freeShippingThreshold: 300_000 } as never,
  });
  assert.equal(tierWins.shippingFee, 0);
  assert.equal(tierWins.effectiveThreshold, 300_000);
  assert.equal(tierWins.freeShippingSource, 'tier');

  // Integration check via preview: SiteSetting threshold 250k applies to BRONZE (null).
  await SiteSettingModel.updateOne(
    {},
    { $set: { defaultShippingFee: 25_000, freeShippingThreshold: 250_000 } },
    { upsert: true },
  ).exec();

  const preview = await api('POST', '/api/orders/preview', { token, body: { pointsToRedeem: 0 } });
  assert.equal(preview.status, 200, JSON.stringify(preview.body));
  const data = preview.body.data as {
    totals: { shippingFee: number };
    loyalty: { freeShippingThreshold: number | null; freeShippingApplied: boolean; freeShippingSource: string | null };
  };
  assert.equal(data.totals.shippingFee, 0);
  assert.equal(data.loyalty.freeShippingThreshold, 250_000);
  assert.equal(data.loyalty.freeShippingApplied, true);
  assert.equal(data.loyalty.freeShippingSource, 'store');

  await SiteSettingModel.deleteMany({}).exec();
});

test('aggregatePoints excludes kind=refund from lifetimeEarned', async () => {
  const { LoyaltyLedgerEntryModel } = await import('../../models/LoyaltyLedgerEntry.js');
  const { aggregatePoints } = await import('./loyalty.service.js');
  const id = await userId('loyal-poor@test.dev');
  const before = await aggregatePoints(id);

  // Simulate a Story 5.4 refund row directly in collection to verify exclusion.
  await LoyaltyLedgerEntryModel.collection.insertOne({
    userId: (await import('mongoose')).Types.ObjectId.createFromHexString(id),
    kind: 'refund',
    delta: 400,
    balanceAfter: before.balance + 400,
    orderNo: 'ORD-REFUND-TEST',
    reason: 'Hoàn điểm test',
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  const after = await aggregatePoints(id);
  assert.equal(after.balance, before.balance + 400);
  assert.equal(after.lifetimeEarned, before.lifetimeEarned, 'refund must not inflate lifetimeEarned');
});

test('two concurrent checkouts cannot spend the same 500 points twice', async () => {
  const email = 'loyal-race@test.dev';
  const token = await login(email);
  const admin = await login('loyal-admin@test.dev');
  assert.equal((await adjustPoints(admin, await userId(email), 500, 'Bonus')).status, 201);
  assert.equal((await addToCart(token, products.mid.id, 1)).status, 201);
  const results = await Promise.all([1, 2].map(() => checkoutOrder(token, { pointsToRedeem: 500 })));
  assert.deepEqual(results.map(r => r.status).sort(), [201, 400]);
  assert.equal(errorCode(results.find(r => r.status === 400)!.body), 'INSUFFICIENT_POINTS');
  const entries = await ledgerFor(email);
  assert.deepEqual(entries.map(e => e.balanceAfter), [500, 0]);
  assert.equal(entries.reduce((sum, e) => sum + e.delta, 0), 0);
});

test('concurrent adjustments promote through SILVER to GOLD without a stale downgrade', async () => {
  const email = 'loyal-rank@test.dev';
  const id = await userId(email);
  const admin = await login('loyal-admin@test.dev');
  const results = await Promise.all([2000, 3000].map(n => adjustPoints(admin, id, n, 'Bonus')));
  assert.deepEqual(results.map(r => r.status), [201, 201]);
  const { getAccount } = await import('./loyalty.service.js');
  assert.equal((await getAccount(id))?.tierCode, 'GOLD');
  const changes = (await ledgerFor(email)).filter(e => e.kind === 'tier_change');
  assert.equal(changes.length, 2);
  assert.match(changes[1].reason, /SILVER → GOLD/);
});

test('fractional multipliers round correctly', async () => {
  const { awardedPoints } = await import('./loyalty.service.js');
  assert.equal(awardedPoints(100, 1.15), 115);
  assert.equal(awardedPoints(101, 1.15), 116);
});

test('duplicate tier floors are rejected', async () => {
  const { MembershipTierModel } = await import('../../models/MembershipTier.js');
  const silver = await MembershipTierModel.findOne({ code: 'SILVER' }).orFail();
  const res = await api('PATCH', '/api/admin/loyalty/tiers/' + silver.id, {
    token: await login('loyal-admin@test.dev'), body: { minLifetimePoints: 5000 },
  });
  assert.equal(res.status, 409);
  assert.equal(errorCode(res.body), 'TIER_THRESHOLD_TAKEN');
});

test('replaying a redemption for the same order cannot debit a funded account twice', async () => {
  const { Types } = await import('mongoose');
  const { aggregatePoints, appendEntry, redeemPoints } = await import('./loyalty.service.js');
  const userId = new Types.ObjectId();
  await appendEntry({ userId, kind: 'adjustment', delta: 500 });
  const input = { userId, orderId: new Types.ObjectId(), orderNo: 'REPLAY', points: 100 };
  await redeemPoints(input);
  await assert.rejects(redeemPoints(input), { code: 11000 });
  assert.equal((await aggregatePoints(userId)).balance, 400);
});
