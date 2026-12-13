import assert from 'node:assert/strict';
import type { ClientSession, Types } from 'mongoose';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';

/**
 * Epic 3 integration checks — cart, addresses, checkout, customer orders,
 * and inventory reservation against a real MongoDB test database.
 * Requires MongoDB running (same as `npm run seed`); override with
 * MONGODB_TEST_URI.
 */

process.env.NODE_ENV = 'test';
const TEST_MONGO_URI = process.env.MONGODB_TEST_URI ?? 'mongodb://127.0.0.1:27017/drdo_vn_test';

let server: Server;
let baseUrl: string;

const PASSWORD = 'Password123!';

async function api(
  method: string,
  path: string,
  options: { token?: string; body?: unknown; key?: string } = {},
): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      Accept: 'application/json',
      ...(options.key ? { 'Idempotency-Key': options.key } : {}),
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

interface TestProduct {
  id: string;
  sku: string;
  price: number;
  stockOnHand: number;
}

const products: Record<string, TestProduct> = {};

const SHIPPING = {
  fullName: 'Nguyễn Thị Test',
  phone: '0912345678',
  line1: '12 Đường Test',
  ward: 'Phường Test',
  district: 'Quận Test',
  province: 'TP. Hồ Chí Minh',
};

async function addToCart(token: string, productId: string, qty: number) {
  return api('POST', '/api/cart/items', { token, body: { productId, qty } });
}

async function checkoutOrder(token: string, extra: Record<string, unknown> = {}) {
  return api('POST', '/api/orders', {
    token,
    body: { paymentMethod: 'cod', shipping: SHIPPING, ...extra },
  });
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
  const { AddressModel } = await import('../../models/Address.js');
  const { OrderModel } = await import('../../models/Order.js');
  const { OrderItemModel } = await import('../../models/OrderItem.js');
  const { OrderStatusEventModel } = await import('../../models/OrderStatusEvent.js');
  const { SiteSettingModel } = await import('../../models/SiteSetting.js');
  const { hashPassword } = await import('../auth/password.js');

  await connectDatabase(TEST_MONGO_URI);
  await Promise.all([
    UserModel.deleteMany({}),
    CartModel.deleteMany({}),
    CartItemModel.deleteMany({}),
    AddressModel.deleteMany({}),
    OrderModel.deleteMany({}),
    OrderItemModel.deleteMany({}),
    OrderStatusEventModel.deleteMany({}),
    ProductModel.deleteMany({}),
    BrandModel.deleteMany({}),
    CategoryModel.deleteMany({}),
    SiteSettingModel.deleteMany({}),
  ]);
  await CartItemModel.syncIndexes();

  const passwordHash = await hashPassword(PASSWORD);
  for (const email of ['cust-a@test.dev', 'cust-b@test.dev', 'cust-c@test.dev']) {
    await UserModel.create({
      email,
      passwordHash,
      fullName: `Test ${email}`,
      roles: ['customer'],
      status: 'active',
    });
  }
  await UserModel.create({
    email: 'staff@test.dev',
    passwordHash,
    fullName: 'Test Staff',
    roles: ['employee'],
    status: 'active',
  });
  await UserModel.create({
    email: 'admin@test.dev',
    passwordHash,
    fullName: 'Test Admin',
    roles: ['admin'],
    status: 'active',
  });

  const brand = await BrandModel.create({ name: 'Test Brand', slug: 'test-brand' });
  const category = await CategoryModel.create({ name: 'Test Category', slug: 'test-category' });

  const seeds: Array<[string, number, number, boolean]> = [
    // key, price, stockOnHand, isActive
    ['serum', 350_000, 10, true],
    ['toner', 220_000, 3, true],
    ['retired', 150_000, 5, false],
  ];
  for (const [key, price, stockOnHand, isActive] of seeds) {
    const product = await ProductModel.create({
      name: `Test ${key}`,
      slug: `test-${key}`,
      sku: `TST-${key.toUpperCase()}`,
      price,
      stockOnHand,
      category: category._id,
      brand: brand._id,
      isActive,
    });
    products[key] = {
      id: String(product._id),
      sku: product.sku,
      price,
      stockOnHand,
    };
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

// ---------- Auth/RBAC ----------

test('anonymous requests to cart/address/order APIs return 401', async () => {
  for (const [method, path] of [
    ['GET', '/api/cart'],
    ['POST', '/api/cart/items'],
    ['GET', '/api/addresses'],
    ['POST', '/api/addresses'],
    ['GET', '/api/orders'],
  ] as const) {
    const res = await api(method, path, method === 'GET' ? {} : { body: {} });
    assert.equal(res.status, 401, `${method} ${path} should reject anonymous requests`);
  }
});

test('employee and admin cannot use customer cart/address/order APIs (403)', async () => {
  for (const email of ['staff@test.dev', 'admin@test.dev']) {
    const token = await login(email);
    for (const [method, path] of [
      ['GET', '/api/cart'],
      ['POST', '/api/cart/items'],
      ['GET', '/api/addresses'],
      ['GET', '/api/orders'],
      ['POST', '/api/orders'],
    ] as const) {
      const res = await api(method, path, method === 'GET' ? { token } : { token, body: {} });
      assert.equal(res.status, 403, `${email} ${method} ${path} should be rejected`);
    }
  }
});

// ---------- Story 3.1/3.2: cart ----------

test('add to cart creates one persistent cart; same product merges quantity', async () => {
  const token = await login('cust-a@test.dev');

  const first = await addToCart(token, products.serum.id, 1);
  assert.equal(first.status, 201);
  let cart = first.body.data as { items: unknown[]; subtotal: number; itemCount: number };
  assert.equal(cart.items.length, 1);
  assert.equal(cart.subtotal, products.serum.price);
  assert.equal(cart.itemCount, 1);

  const merged = await addToCart(token, products.serum.id, 2);
  cart = merged.body.data as typeof cart;
  assert.equal(cart.items.length, 1, 'same product must merge instead of duplicating');
  assert.equal((cart.items[0] as { qty: number }).qty, 3);
  assert.equal(cart.subtotal, products.serum.price * 3);

  const persisted = await api('GET', '/api/cart', { token });
  assert.equal((persisted.body.data as typeof cart).itemCount, 3);
});

test('cart rejects inactive products and quantity above available stock', async () => {
  const token = await login('cust-a@test.dev');

  const inactive = await addToCart(token, products.retired.id, 1);
  assert.equal(inactive.status, 400);
  assert.equal(errorCode(inactive.body), 'PRODUCT_UNAVAILABLE');

  const overStock = await addToCart(token, products.toner.id, 99);
  assert.equal(overStock.status, 400);
  assert.equal(errorCode(overStock.body), 'INSUFFICIENT_STOCK');

  // Merged quantity above stock is also rejected.
  await addToCart(token, products.toner.id, 2);
  const overMerge = await addToCart(token, products.toner.id, 2);
  assert.equal(overMerge.status, 400);
  assert.equal(errorCode(overMerge.body), 'INSUFFICIENT_STOCK');
});

test('update quantity and remove item recalculate totals', async () => {
  const token = await login('cust-a@test.dev');
  const cart = (await api('GET', '/api/cart', { token })).body.data as {
    items: Array<{ id: string; qty: number }>;
  };
  const tonerItem = cart.items.find((item) => item.qty === 2)!;

  const updated = await api('PATCH', `/api/cart/items/${tonerItem.id}`, { token, body: { qty: 3 } });
  assert.equal(updated.status, 200);
  const updatedCart = updated.body.data as { subtotal: number; itemCount: number };
  assert.equal(updatedCart.subtotal, products.serum.price * 3 + products.toner.price * 3);

  const removed = await api('DELETE', `/api/cart/items/${tonerItem.id}`, { token });
  assert.equal(removed.status, 200);
  const afterCart = removed.body.data as { subtotal: number; items: unknown[] };
  assert.equal(afterCart.items.length, 1);
  assert.equal(afterCart.subtotal, products.serum.price * 3);
});

test('cart separates different variants of the same product, rejects inactive variant & variant stock overflow', async () => {
  const { ProductModel } = await import('../../models/Product.js');
  const { BrandModel } = await import('../../models/Brand.js');
  const { CategoryModel } = await import('../../models/Category.js');

  const brand = await BrandModel.findOne({ slug: 'test-brand' }).exec();
  const category = await CategoryModel.findOne({ slug: 'test-category' }).exec();
  const multi = await ProductModel.create({
    name: 'Multi Variant Cream',
    slug: 'multi-variant-cream',
    sku: 'MVC-30',
    price: 300_000,
    category: category!._id,
    brand: brand!._id,
    variants: [
      { sku: 'MVC-30', label: '30ml', price: 300_000, salePrice: 270_000, stockOnHand: 5, isActive: true, displayOrder: 0 },
      { sku: 'MVC-50', label: '50ml', price: 450_000, salePrice: null, stockOnHand: 2, isActive: true, displayOrder: 1 },
      { sku: 'MVC-100', label: '100ml', price: 800_000, salePrice: null, stockOnHand: 10, isActive: false, displayOrder: 2 },
    ],
  });

  const v30 = String(multi.variants[0]._id);
  const v50 = String(multi.variants[1]._id);
  const v100 = String(multi.variants[2]._id);

  const token = await login('cust-c@test.dev');
  const res1 = await api('POST', '/api/cart/items', {
    token,
    body: { productId: String(multi._id), variantId: v30, qty: 2 },
  });
  assert.equal(res1.status, 201);

  const res2 = await api('POST', '/api/cart/items', {
    token,
    body: { productId: String(multi._id), variantId: v50, qty: 1 },
  });
  assert.equal(res2.status, 201);

  const cart = res2.body.data as {
    items: Array<{ id: string; variantId: string; variantLabel: string; qty: number; unitPrice: number }>;
    itemCount: number;
    subtotal: number;
  };
  assert.equal(cart.items.length, 2, 'two variants of same product stay separate');
  assert.equal(cart.itemCount, 3);
  assert.equal(cart.subtotal, 270_000 * 2 + 450_000);
  assert.equal(cart.items[0].variantLabel, '30ml');
  assert.equal(cart.items[1].variantLabel, '50ml');

  // Adding same variant again merges qty
  const resMerge = await api('POST', '/api/cart/items', {
    token,
    body: { productId: String(multi._id), variantId: v30, qty: 1 },
  });
  assert.equal(resMerge.status, 201);
  assert.equal((resMerge.body.data as typeof cart).items.length, 2);
  assert.equal((resMerge.body.data as typeof cart).items[0].qty, 3);

  // Inactive variant rejected
  const resInactive = await api('POST', '/api/cart/items', {
    token,
    body: { productId: String(multi._id), variantId: v100, qty: 1 },
  });
  assert.equal(resInactive.status, 400);
  assert.equal(errorCode(resInactive.body), 'PRODUCT_UNAVAILABLE');

  // Exceeding variant stock rejected on POST and PATCH
  const resOver = await api('POST', '/api/cart/items', {
    token,
    body: { productId: String(multi._id), variantId: v50, qty: 2 },
  });
  assert.equal(resOver.status, 400);
  assert.equal(errorCode(resOver.body), 'INSUFFICIENT_STOCK');

  const v50Item = cart.items.find((item) => item.variantId === v50)!;
  const resPatchOver = await api('PATCH', `/api/cart/items/${v50Item.id}`, {
    token,
    body: { qty: 3 },
  });
  assert.equal(resPatchOver.status, 400);
  assert.equal(errorCode(resPatchOver.body), 'INSUFFICIENT_STOCK');

  // clampToStock clamps merged quantity to availableStock
  const resClamp = await api('POST', '/api/cart/items', {
    token,
    body: { productId: String(multi._id), variantId: v50, qty: 5, clampToStock: true },
  });
  assert.equal(resClamp.status, 201);
  const clampedItem = (resClamp.body.data as typeof cart).items.find((i) => i.variantId === v50)!;
  assert.equal(clampedItem.qty, 2);

  // Cleanup cart items for cust-c so later checkout tests aren't affected
  for (const item of cart.items) {
    await api('DELETE', `/api/cart/items/${item.id}`, { token });
  }
});

test('customer B cannot touch customer A cart items', async () => {
  const tokenA = await login('cust-a@test.dev');
  const tokenB = await login('cust-b@test.dev');
  const cart = (await api('GET', '/api/cart', { token: tokenA })).body.data as {
    items: Array<{ id: string }>;
  };
  const itemId = cart.items[0].id;

  assert.equal((await api('PATCH', `/api/cart/items/${itemId}`, { token: tokenB, body: { qty: 1 } })).status, 404);
  assert.equal((await api('DELETE', `/api/cart/items/${itemId}`, { token: tokenB })).status, 404);
});

// ---------- Story 3.3: addresses ----------

test('address CRUD: first address becomes default; only one default at a time', async () => {
  const token = await login('cust-a@test.dev');

  const first = await api('POST', '/api/addresses', {
    token,
    body: { ...SHIPPING, fullName: 'Địa chỉ một' },
  });
  assert.equal(first.status, 201);
  const firstAddress = first.body.data as { id: string; isDefault: boolean };
  assert.equal(firstAddress.isDefault, true);

  const second = await api('POST', '/api/addresses', {
    token,
    body: { ...SHIPPING, fullName: 'Địa chỉ hai' },
  });
  assert.equal(second.status, 201);
  const secondAddress = second.body.data as { id: string; isDefault: boolean };
  assert.equal(secondAddress.isDefault, false);

  // Creating an address with isDefault: true clears the previous default.
  const third = await api('POST', '/api/addresses', {
    token,
    body: { ...SHIPPING, fullName: 'Địa chỉ ba', isDefault: true },
  });
  assert.equal(third.status, 201);
  const thirdAddress = third.body.data as { id: string; isDefault: boolean };
  assert.equal(thirdAddress.isDefault, true);

  const listAfterThird = await api('GET', '/api/addresses', { token });
  const afterThird = listAfterThird.body.data as Array<{ id: string; isDefault: boolean }>;
  assert.equal(afterThird.filter((address) => address.isDefault).length, 1);
  assert.equal(afterThird.find((address) => address.isDefault)?.id, thirdAddress.id);

  // Updating a non-default address with isDefault: true promotes it.
  const promoteViaPatch = await api('PATCH', `/api/addresses/${firstAddress.id}`, {
    token,
    body: { isDefault: true },
  });
  assert.equal(promoteViaPatch.status, 200);
  assert.equal((promoteViaPatch.body.data as { isDefault: boolean }).isDefault, true);

  // Clean up third address so remaining assertions test firstAddress & secondAddress.
  await api('DELETE', `/api/addresses/${thirdAddress.id}`, { token });

  const setDefault = await api('PATCH', `/api/addresses/${secondAddress.id}/default`, { token });
  assert.equal(setDefault.status, 200);

  const list = await api('GET', '/api/addresses', { token });
  const addresses = list.body.data as Array<{ id: string; isDefault: boolean }>;
  assert.equal(addresses.filter((address) => address.isDefault).length, 1);
  assert.equal(addresses.find((address) => address.isDefault)?.id, secondAddress.id);

  const edited = await api('PATCH', `/api/addresses/${firstAddress.id}`, {
    token,
    body: { line1: '99 Đường Mới' },
  });
  assert.equal(edited.status, 200);
  assert.equal((edited.body.data as { line1: string }).line1, '99 Đường Mới');

  // Clearing isDefault on the current default promotes the remaining address so invariant holds.
  const clearDefault = await api('PATCH', `/api/addresses/${secondAddress.id}`, {
    token,
    body: { isDefault: false },
  });
  assert.equal(clearDefault.status, 200);
  assert.equal((clearDefault.body.data as { isDefault: boolean }).isDefault, false);

  const listAfterClear = await api('GET', '/api/addresses', { token });
  const afterClear = listAfterClear.body.data as Array<{ id: string; isDefault: boolean }>;
  assert.equal(afterClear.filter((address) => address.isDefault).length, 1);
  assert.equal(afterClear.find((address) => address.isDefault)?.id, firstAddress.id);

  // Deleting the current default promotes the remaining address to default.
  const del = await api('DELETE', `/api/addresses/${firstAddress.id}`, { token });
  assert.equal(del.status, 200);

  const listAfterDelete = await api('GET', '/api/addresses', { token });
  const remaining = listAfterDelete.body.data as Array<{ id: string; isDefault: boolean }>;
  assert.equal(remaining.length, 1);
  assert.equal(remaining[0].id, secondAddress.id);
  assert.equal(remaining[0].isDefault, true);

  // Sending isDefault: false on the sole remaining address keeps it as default.
  const soleUpdate = await api('PATCH', `/api/addresses/${secondAddress.id}`, {
    token,
    body: { isDefault: false },
  });
  assert.equal(soleUpdate.status, 200);
  assert.equal((soleUpdate.body.data as { isDefault: boolean }).isDefault, true);
});

test('customer B cannot read/update/delete customer A addresses', async () => {
  const tokenA = await login('cust-a@test.dev');
  const tokenB = await login('cust-b@test.dev');
  const empToken = await login('staff@test.dev');
  const list = await api('GET', '/api/addresses', { token: tokenA });
  const addressId = (list.body.data as Array<{ id: string }>)[0].id;

  assert.equal(
    (await api('PATCH', `/api/addresses/${addressId}`, { token: tokenB, body: { line1: 'x' } })).status,
    404,
  );
  assert.equal((await api('DELETE', `/api/addresses/${addressId}`, { token: tokenB })).status, 404);
  assert.equal(
    (await api('PATCH', `/api/addresses/${addressId}/default`, { token: tokenB })).status,
    404,
  );
  assert.equal((await api('GET', '/api/addresses', { token: empToken })).status, 403);
});

// ---------- Story 3.4/3.6: checkout + reservation ----------

test('checkout with an empty cart is rejected', async () => {
  const token = await login('cust-b@test.dev');
  const res = await checkoutOrder(token);
  assert.equal(res.status, 400);
  assert.equal(errorCode(res.body), 'CART_EMPTY');
});

test('checkout creates a pending/unpaid order, reserves stock, clears cart', async () => {
  const token = await login('cust-a@test.dev');
  const { ProductModel } = await import('../../models/Product.js');

  // Ignores client-supplied prices/totals entirely.
  const res = await checkoutOrder(token, {
    totals: { grandTotal: 1 },
    items: [{ productId: products.serum.id, qty: 1, unitPrice: 1 }],
    notesCustomer: 'Gọi trước khi giao',
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));

  const order = res.body.data as {
    orderNo: string;
    orderStatus: string;
    paymentStatus: string;
    paymentMethod: string;
    paidAt: string | null;
    items: Array<{ sku: string; unitPrice: number; qty: number; lineTotal: number; name: string }>;
    totals: {
      subtotal: number;
      discountAmount: number;
      couponRef: unknown;
      pointsRedeemed: number;
      pointsDiscountAmount: number;
      shippingFee: number;
      grandTotal: number;
    };
    shipping: Record<string, string>;
    timeline: Array<{ fromStatus: string | null; toStatus: string }>;
  };

  assert.match(order.orderNo, /^DRD-\d{8}-\d{4}$/);
  const vnToday = new Date()
    .toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' })
    .replace(/-/g, '');
  assert.equal(order.orderNo.slice(4, 12), vnToday, 'date part is the Vietnam calendar day');
  assert.equal(order.orderStatus, 'pending');
  assert.equal(order.paymentStatus, 'unpaid');
  assert.equal(order.paidAt, null);
  assert.equal(order.items.length, 1);
  assert.equal(order.items[0].sku, products.serum.sku);
  assert.equal(order.items[0].unitPrice, products.serum.price, 'order must use the server price');
  assert.equal(order.items[0].qty, 3);
  assert.equal(order.items[0].lineTotal, products.serum.price * 3);
  assert.equal(order.totals.subtotal, products.serum.price * 3);
  assert.equal(order.totals.shippingFee, 30_000);
  assert.equal(order.totals.grandTotal, products.serum.price * 3 + 30_000);
  assert.equal(order.totals.discountAmount, 0);
  assert.equal(order.totals.couponRef, null);
  assert.equal(order.shipping.fullName, SHIPPING.fullName);
  assert.equal(order.shipping.province, SHIPPING.province);
  assert.equal(order.timeline.length, 1);
  assert.deepEqual(order.timeline[0].fromStatus, null);
  assert.equal(order.timeline[0].toStatus, 'pending');

  const product = await ProductModel.findById(products.serum.id).exec();
  assert.equal(product!.stockReserved, 3, 'checkout reserves stock');
  assert.equal(product!.stockOnHand, products.serum.stockOnHand, 'stock on hand is untouched');
  assert.equal(product!.availableStock, products.serum.stockOnHand - 3);

  const cart = (await api('GET', '/api/cart', { token })).body.data as { items: unknown[] };
  assert.equal(cart.items.length, 0, 'cart clears after order creation');
});

test('checkout via a saved address snapshots shipping; later edits do not affect the order', async () => {
  const token = await login('cust-b@test.dev');
  await addToCart(token, products.toner.id, 1);

  const address = await api('POST', '/api/addresses', { token, body: SHIPPING });
  const addressId = (address.body.data as { id: string }).id;

  const res = await checkoutOrder(token, { addressId, contactEmail: 'cust-b@test.dev' });
  assert.equal(res.status, 201);
  const order = res.body.data as { orderNo: string; shipping: Record<string, string> };
  assert.equal(order.shipping.line1, SHIPPING.line1);

  // Edit + delete the address afterwards: the snapshot must not change.
  await api('PATCH', `/api/addresses/${addressId}`, { token, body: { line1: 'ĐỔI ĐỊA CHỈ' } });
  const detailAfterEdit = await api('GET', `/api/orders/${order.orderNo}`, { token });
  assert.equal(
    (detailAfterEdit.body.data as { shipping: Record<string, string> }).shipping.line1,
    SHIPPING.line1,
  );

  const deleted = await api('DELETE', `/api/addresses/${addressId}`, { token });
  assert.equal(deleted.status, 200);
  const detailAfterDelete = await api('GET', `/api/orders/${order.orderNo}`, { token });
  assert.equal(
    (detailAfterDelete.body.data as { shipping: Record<string, string> }).shipping.line1,
    SHIPPING.line1,
  );
});

test('checkout revalidates stock at order creation time', async () => {
  const token = await login('cust-b@test.dev');
  const { ProductModel } = await import('../../models/Product.js');

  // The cart accepts the item while stock is available…
  assert.equal((await addToCart(token, products.toner.id, 1)).status, 201);

  // …then another buyer reserves everything before this checkout completes.
  await ProductModel.updateOne(
    { _id: products.toner.id },
    {
      $set: {
        stockReserved: products.toner.stockOnHand,
        availableStock: 0,
        'variants.0.stockReserved': products.toner.stockOnHand,
        'variants.0.availableStock': 0,
      },
    },
  ).exec();

  const res = await checkoutOrder(token);
  assert.equal(res.status, 400);
  assert.equal(errorCode(res.body), 'INSUFFICIENT_STOCK');

  // The failed checkout must not clear the cart or leave an order behind.
  const cart = (await api('GET', '/api/cart', { token })).body.data as { items: unknown[] };
  assert.equal(cart.items.length, 1);

  await clearCustomerBCart();
});

async function clearCustomerBCart(): Promise<void> {
  const { CartItemModel } = await import('../../models/CartItem.js');
  const { CartModel } = await import('../../models/Cart.js');
  const { UserModel } = await import('../../models/User.js');
  const user = await UserModel.findOne({ email: 'cust-b@test.dev' }).exec();
  const cart = await CartModel.findOne({ userId: user!._id }).exec();
  if (cart) {
    await CartItemModel.deleteMany({ cartId: cart._id }).exec();
  }
}

// ---------- Story 3.5: customer orders ----------

test('order list shows only own orders, newest first; detail exposes everything', async () => {
  const tokenA = await login('cust-a@test.dev');
  const tokenB = await login('cust-b@test.dev');

  const listA = await api('GET', '/api/orders', { token: tokenA });
  const ordersA = listA.body.data as Array<{ orderNo: string; grandTotal: number; itemCount: number }>;
  assert.equal(ordersA.length, 1);
  assert.equal(ordersA[0].itemCount, 3);

  const listB = await api('GET', '/api/orders', { token: tokenB });
  const ordersB = listB.body.data as Array<{ orderNo: string; createdAt: string }>;
  assert.equal(ordersB.length, 1, 'the failed checkout left no order');

  // Customer B cannot read customer A's order.
  const foreign = await api('GET', `/api/orders/${ordersA[0].orderNo}`, { token: tokenB });
  assert.equal(foreign.status, 404);

  const detail = await api('GET', `/api/orders/${ordersA[0].orderNo}`, { token: tokenA });
  const order = detail.body.data as {
    items: unknown[];
    totals: { grandTotal: number };
    paymentMethod: string;
    paymentStatus: string;
    orderStatus: string;
    shipping: Record<string, string>;
    timeline: unknown[];
  };
  assert.equal(order.items.length, 1);
  assert.equal(order.paymentMethod, 'cod');
  assert.equal(order.paymentStatus, 'unpaid');
  assert.equal(order.orderStatus, 'pending');
  assert.equal(order.timeline.length, 1);
});

test('customers have no API to mutate order/payment status', async () => {
  const token = await login('cust-a@test.dev');
  const orders = (await api('GET', '/api/orders', { token })).body.data as Array<{ orderNo: string }>;
  const orderNo = orders[0].orderNo;
  for (const [method, path] of [
    ['PATCH', `/api/orders/${orderNo}/status`],
    ['PATCH', `/api/orders/${orderNo}/payment`],
    ['PATCH', `/api/orders/${orderNo}`],
    ['DELETE', `/api/orders/${orderNo}`],
  ] as const) {
    const res = await api(method, path, { token, body: {} });
    assert.equal(res.status, 404, `${method} ${path} must not exist for customers`);
  }
});

// ---------- Story 3.6: cancellation release ----------

test('pre-shipment cancellation releases the reservation exactly once', async () => {
  const token = await login('cust-a@test.dev');
  const { ProductModel } = await import('../../models/Product.js');
  const { OrderModel } = await import('../../models/Order.js');
  const { releaseOrderReservation } = await import('./inventory.js');

  await addToCart(token, products.serum.id, 2);
  const res = await checkoutOrder(token);
  assert.equal(res.status, 201);
  const orderId = (res.body.data as { id: string }).id;

  const before = await ProductModel.findById(products.serum.id).exec();
  assert.equal(before!.stockReserved, 3 + 2);

  assert.equal(await releaseOrderReservation(orderId), true);
  const after = await ProductModel.findById(products.serum.id).exec();
  assert.equal(after!.stockReserved, 3, 'reserved stock returns to the pool');
  assert.equal(after!.stockOnHand, products.serum.stockOnHand);

  const order = await OrderModel.findById(orderId).exec();
  assert.equal(order!.inventoryState, 'released');

  // Exactly-once: a second release is a no-op, not another stock increment.
  assert.equal(await releaseOrderReservation(orderId), false);
  const final = await ProductModel.findById(products.serum.id).exec();
  assert.equal(final!.stockReserved, 3);
});

// ---------- Checkout "save this address" opt-in ----------

test('checkout with saveAddress persists the address; first saved address is default', async () => {
  const token = await login('cust-c@test.dev');
  await addToCart(token, products.serum.id, 1);

  const res = await api('POST', '/api/orders', {
    token,
    body: { paymentMethod: 'cod', shipping: SHIPPING, saveAddress: true },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(
    (res.body.data as { addressSaved?: boolean }).addressSaved,
    true,
    'the opt-in address save is reported in the checkout response',
  );

  const list = await api('GET', '/api/addresses', { token });
  const addresses = list.body.data as Array<{ isDefault: boolean; line1: string; phone: string }>;
  assert.equal(addresses.length, 1);
  assert.equal(addresses[0].isDefault, true, 'first saved address becomes default');
  assert.equal(addresses[0].line1, SHIPPING.line1);
});

test('checkout without saveAddress does not write to the address book', async () => {
  const token = await login('cust-c@test.dev');
  await addToCart(token, products.serum.id, 1);

  const res = await api('POST', '/api/orders', {
    token,
    body: { paymentMethod: 'cod', shipping: { ...SHIPPING, line1: 'Không Lưu' } },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(
    (res.body.data as { addressSaved?: boolean }).addressSaved,
    false,
    'no opt-in means nothing was saved',
  );

  const list = await api('GET', '/api/addresses', { token });
  const addresses = list.body.data as Array<{ line1: string }>;
  assert.equal(addresses.length, 1, 'still only the previously saved address');
  assert.equal(addresses[0].line1, SHIPPING.line1);
});

test('profile name/phone updates never touch order shipping snapshots', async () => {
  const token = await login('cust-c@test.dev');
  const orders = (await api('GET', '/api/orders', { token })).body.data as Array<{
    orderNo: string;
  }>;
  const orderNo = orders[0].orderNo;

  const before = await api('GET', `/api/orders/${orderNo}`, { token });
  const beforeShipping = (before.body.data as { shipping: Record<string, string> }).shipping;

  const update = await api('PATCH', '/api/auth/me', {
    token,
    body: { fullName: 'Tên Mới Hoàn Toàn', phone: '0909000111' },
  });
  assert.equal(update.status, 200);

  const after = await api('GET', `/api/orders/${orderNo}`, { token });
  const afterShipping = (after.body.data as { shipping: Record<string, string> }).shipping;
  assert.deepEqual(afterShipping, beforeShipping);
  assert.equal(afterShipping.fullName, SHIPPING.fullName);
});

test('Story 3.3: Guest preview computes 7-field totals using SiteSetting shippingFee and threshold', async () => {
  const { ProductModel } = await import('../../models/Product.js');
  const { BrandModel } = await import('../../models/Brand.js');
  const { CategoryModel } = await import('../../models/Category.js');
  const { SiteSettingModel } = await import('../../models/SiteSetting.js');

  const [brand, category] = await Promise.all([
    BrandModel.findOne().exec(),
    CategoryModel.findOne().exec(),
  ]);
  const multiProduct = await ProductModel.create({
    name: 'Serum Đa Biến Thể',
    slug: 'serum-da-bien-the',
    sku: 'SERUM-MV-BASE',
    price: 200_000,
    stockOnHand: 10,
    category: category!._id,
    brand: brand!._id,
    variants: [
      {
        sku: 'SERUM-MV-30',
        label: '30ml',
        price: 200_000,
        salePrice: null,
        stockOnHand: 5,
        stockReserved: 0,
        isActive: true,
        displayOrder: 0,
      },
      {
        sku: 'SERUM-MV-50',
        label: '50ml',
        price: 350_000,
        salePrice: 300_000,
        stockOnHand: 2,
        stockReserved: 0,
        isActive: true,
        displayOrder: 1,
      },
    ],
  });

  const v1 = multiProduct.variants[0];
  const v2 = multiProduct.variants[1];

  await SiteSettingModel.findOneAndUpdate(
    { key: 'default' },
    { $set: { defaultShippingFee: 25_000, freeShippingThreshold: 500_000 } },
    { upsert: true },
  ).exec();

  // Dưới ngưỡng freeship (200_000 < 500_000) -> shippingFee = 25_000
  const underThreshold = await api('POST', '/api/orders/preview', {
    body: {
      items: [{ productId: String(multiProduct._id), variantId: String(v1._id), qty: 1 }],
    },
  });
  assert.equal(underThreshold.status, 200, JSON.stringify(underThreshold.body));
  const data1 = underThreshold.body.data as {
    itemCount: number;
    loyalty: unknown;
    totals: Record<string, unknown>;
  };
  assert.equal(data1.loyalty, null);
  assert.equal(data1.itemCount, 1);
  assert.deepEqual(
    Object.keys(data1.totals).sort(),
    [
      'couponRef',
      'discountAmount',
      'grandTotal',
      'pointsDiscountAmount',
      'pointsRedeemed',
      'shippingFee',
      'subtotal',
    ].sort(),
  );
  assert.equal(data1.totals.subtotal, 200_000);
  assert.equal(data1.totals.shippingFee, 25_000);
  assert.equal(data1.totals.grandTotal, 225_000);

  // Đạt ngưỡng freeship (300_000 * 2 = 600_000 >= 500_000) -> shippingFee = 0
  const overThreshold = await api('POST', '/api/orders/preview', {
    body: {
      items: [{ productId: String(multiProduct._id), variantId: String(v2._id), qty: 2 }],
    },
  });
  assert.equal(overThreshold.status, 200, JSON.stringify(overThreshold.body));
  const data2 = overThreshold.body.data as { totals: { subtotal: number; shippingFee: number; grandTotal: number } };
  assert.equal(data2.totals.subtotal, 600_000);
  assert.equal(data2.totals.shippingFee, 0);
  assert.equal(data2.totals.grandTotal, 600_000);
});

test('Story 3.3: Guest checkout creates order with userId=null, optional contactEmail, and reserves variant stock', async () => {
  const { ProductModel } = await import('../../models/Product.js');
  const { OrderModel } = await import('../../models/Order.js');
  const { OrderItemModel } = await import('../../models/OrderItem.js');

  const multiProduct = await ProductModel.findOne({ slug: 'serum-da-bien-the' }).exec();
  assert.ok(multiProduct);
  const v1 = multiProduct.variants[0];
  const v2 = multiProduct.variants[1];

  const res = await api('POST', '/api/orders', {
    body: {
      paymentMethod: 'bank_transfer',
      shipping: SHIPPING,
      items: [{ productId: String(multiProduct._id), variantId: String(v2._id), qty: 1 }],
    },
  });
  assert.equal(res.status, 201, JSON.stringify(res.body));

  const orderDto = res.body.data as {
    orderNo: string;
    orderStatus: string;
    paymentStatus: string;
    paymentMethod: string;
    shipping: { contactEmail: string };
    items: Array<{ variantId: string; variantLabel: string; sku: string; unitPrice: number; qty: number }>;
  };
  assert.match(orderDto.orderNo, /^DRD-\d{8}-\d{4}$/);
  assert.equal(orderDto.orderStatus, 'pending');
  assert.equal(orderDto.paymentStatus, 'unpaid');
  assert.equal(orderDto.paymentMethod, 'bank_transfer');
  assert.equal(orderDto.shipping.contactEmail, '');
  assert.equal(orderDto.items.length, 1);
  assert.equal(orderDto.items[0].variantId, String(v2._id));
  assert.equal(orderDto.items[0].variantLabel, '50ml');
  assert.equal(orderDto.items[0].sku, 'SERUM-MV-50');
  assert.equal(orderDto.items[0].unitPrice, 300_000);

  const dbOrder = await OrderModel.findOne({ orderNo: orderDto.orderNo }).exec();
  assert.ok(dbOrder);
  assert.equal(dbOrder.userId, null);
  assert.equal(dbOrder.inventoryState, 'reserved');

  const dbItem = await OrderItemModel.findOne({ orderId: dbOrder._id }).exec();
  assert.ok(dbItem);
  assert.equal(String(dbItem.variantId), String(v2._id));
  assert.equal(dbItem.variantLabelSnapshot, '50ml');

  const updatedProduct = await ProductModel.findById(multiProduct._id).exec();
  assert.ok(updatedProduct);
  const updatedV1 = updatedProduct.variants.find((v) => String(v._id) === String(v1._id))!;
  const updatedV2 = updatedProduct.variants.find((v) => String(v._id) === String(v2._id))!;
  assert.equal(updatedV1.stockReserved, 0);
  assert.equal(updatedV1.availableStock, 5);
  assert.equal(updatedV2.stockReserved, 1);
  assert.equal(updatedV2.availableStock, 1);
});

test('Story 3.3: Rejects momo_manual and invalid payment methods with 400', async () => {
  const { ProductModel } = await import('../../models/Product.js');
  const multiProduct = await ProductModel.findOne({ slug: 'serum-da-bien-the' }).exec();
  const v1 = multiProduct!.variants[0];

  const res = await api('POST', '/api/orders', {
    body: {
      paymentMethod: 'momo_manual',
      shipping: SHIPPING,
      items: [{ productId: String(multiProduct!._id), variantId: String(v1._id), qty: 1 }],
    },
  });
  assert.equal(res.status, 400, JSON.stringify(res.body));
});

test('Story 3.3: Staff (employee/admin) gets 403 on POST /api/orders/preview and POST /api/orders', async () => {
  const staffToken = await login('staff@test.dev');
  const previewRes = await api('POST', '/api/orders/preview', {
    token: staffToken,
    body: {},
  });
  assert.equal(previewRes.status, 403, JSON.stringify(previewRes.body));

  const orderRes = await api('POST', '/api/orders', {
    token: staffToken,
    body: { paymentMethod: 'cod', shipping: SHIPPING },
  });
  assert.equal(orderRes.status, 403, JSON.stringify(orderRes.body));
});

test('Story 3.3: Guest cannot pass addressId, saveAddress, or pointsToRedeem > 0', async () => {
  const { ProductModel } = await import('../../models/Product.js');
  const multiProduct = await ProductModel.findOne({ slug: 'serum-da-bien-the' }).exec();
  const v1 = multiProduct!.variants[0];
  const items = [{ productId: String(multiProduct!._id), variantId: String(v1._id), qty: 1 }];

  const withAddressId = await api('POST', '/api/orders', {
    body: { paymentMethod: 'cod', addressId: '507f1f77bcf86cd799439011', items },
  });
  assert.equal(withAddressId.status, 400);

  const withSaveAddress = await api('POST', '/api/orders', {
    body: { paymentMethod: 'cod', shipping: SHIPPING, saveAddress: true, items },
  });
  assert.equal(withSaveAddress.status, 400);

  const withPoints = await api('POST', '/api/orders', {
    body: { paymentMethod: 'cod', shipping: SHIPPING, pointsToRedeem: 100, items },
  });
  assert.equal(withPoints.status, 400);
});

test('Story 3.3: Variant stock reservation rolls back a successful first write when the second misses', async (t) => {
  const { ProductModel } = await import('../../models/Product.js');
  const multiProduct = await ProductModel.findOne({ slug: 'serum-da-bien-the' }).exec();
  const v1 = multiProduct!.variants[0]; // availableStock = 5, stockReserved = 0
  const v2 = multiProduct!.variants[1]; // availableStock = 1, stockReserved = 1

  const collection = ProductModel.collection;
  const update = collection.updateOne.bind(collection);
  let firstModified = 0;
  const writes = t.mock.method(collection, 'updateOne', async (...args: Parameters<typeof update>) => {
    if (firstModified) return { modifiedCount: 0 };
    const result = await update(...args);
    firstModified = result.modifiedCount;
    return result;
  });
  const res = await api('POST', '/api/orders', {
    body: {
      paymentMethod: 'cod',
      shipping: SHIPPING,
      items: [
        { productId: String(multiProduct!._id), variantId: String(v1._id), qty: 2 },
        { productId: String(multiProduct!._id), variantId: String(v2._id), qty: 1 },
      ],
    },
  });
  assert.equal(firstModified, 1);
  assert.equal(writes.mock.callCount(), 2);
  assert.equal(res.status, 400, JSON.stringify(res.body));
  assert.equal(errorCode(res.body), 'INSUFFICIENT_STOCK');

  const reloaded = await ProductModel.findById(multiProduct!._id).exec();
  const reloadedV1 = reloaded!.variants.find((v) => String(v._id) === String(v1._id))!;
  const reloadedV2 = reloaded!.variants.find((v) => String(v._id) === String(v2._id))!;
  assert.equal(reloadedV1.stockReserved, 0, 'line 1 reservation must be rolled back');
  assert.equal(reloadedV1.availableStock, 5);
  assert.equal(reloadedV2.stockReserved, 1);
  assert.equal(reloadedV2.availableStock, 1);
});

test('Story 3.3: POST /api/orders enforces rate limit (429 RATE_LIMITED)', async () => {
  process.env.ENABLE_RATE_LIMIT_IN_TEST = 'true';
  try {
    let hit429 = false;
    for (let i = 0; i < 20; i++) {
      const res = await api('POST', '/api/orders', { body: {} });
      if (res.status === 429) {
        assert.equal(errorCode(res.body), 'RATE_LIMITED');
        hit429 = true;
        break;
      }
    }
    assert.equal(hit429, true, 'expected 429 RATE_LIMITED after exceeding limit');
  } finally {
    delete process.env.ENABLE_RATE_LIMIT_IN_TEST;
  }
});

test('Story 3.4: Customer order list sorts newest first and detail exposes carrier/tracking/variantLabel while hiding notesInternal', async () => {
  const { UserModel } = await import('../../models/User.js');
  const { OrderModel } = await import('../../models/Order.js');
  const { ProductModel } = await import('../../models/Product.js');
  const { hashPassword } = await import('../auth/password.js');

  await UserModel.create({
    email: 'customer34@test.dev',
    passwordHash: await hashPassword(PASSWORD),
    fullName: 'Khách Story 3.4',
    phone: '0903434343',
    roles: ['customer'],
    status: 'active',
  });
  await UserModel.create({
    email: 'other34@test.dev',
    passwordHash: await hashPassword(PASSWORD),
    fullName: 'Khách Khác 3.4',
    phone: '0909999999',
    roles: ['customer'],
    status: 'active',
  });

  const token = await login('customer34@test.dev');
  const otherToken = await login('other34@test.dev');

  const multiProduct = await ProductModel.findOne({ slug: 'serum-da-bien-the' }).exec();
  assert.ok(multiProduct);
  const variant = multiProduct.variants[0];

  await api('POST', '/api/cart/items', {
    token,
    body: { productId: String(multiProduct._id), variantId: String(variant._id), qty: 1 },
  });
  const firstRes = await checkoutOrder(token, { paymentMethod: 'bank_transfer' });
  assert.equal(firstRes.status, 201, JSON.stringify(firstRes.body));
  const firstOrderNo = (firstRes.body.data as { orderNo: string }).orderNo;

  await api('POST', '/api/cart/items', {
    token,
    body: { productId: String(multiProduct._id), variantId: String(variant._id), qty: 1 },
  });
  const secondRes = await checkoutOrder(token, { paymentMethod: 'cod' });
  assert.equal(secondRes.status, 201, JSON.stringify(secondRes.body));
  const secondOrderNo = (secondRes.body.data as { orderNo: string }).orderNo;

  await OrderModel.updateOne(
    { orderNo: firstOrderNo },
    {
      $set: {
        carrierName: 'Giao Hàng Nhanh',
        trackingCode: 'GHN34TEST',
        notesInternal: 'Ghi chú nội bộ tuyệt mật',
      },
    },
  ).exec();

  const listRes = await api('GET', '/api/orders?page=1&limit=1', { token });
  assert.equal(listRes.status, 200);
  const listItems = listRes.body.data as Array<{ orderNo: string }>;
  const meta = listRes.body.meta as { page: number; limit: number; total: number; totalPages: number };
  assert.equal(listItems.length, 1);
  assert.equal(listItems[0].orderNo, secondOrderNo, 'newest order must come first');
  assert.equal(meta.total >= 2, true);
  assert.equal(meta.totalPages >= 2, true);

  const detailRes = await api('GET', `/api/orders/${firstOrderNo}`, { token });
  assert.equal(detailRes.status, 200);
  const detail = detailRes.body.data as {
    orderNo: string;
    carrierName: string;
    trackingCode: string;
    items: Array<{ variantLabel: string; sku: string }>;
    totals: Record<string, unknown>;
    timeline: Array<{ toStatus: string }>;
    notesInternal?: unknown;
  };
  assert.equal(detail.orderNo, firstOrderNo);
  assert.equal(detail.carrierName, 'Giao Hàng Nhanh');
  assert.equal(detail.trackingCode, 'GHN34TEST');
  assert.equal(detail.items[0].variantLabel, variant.label);
  assert.equal(detail.items[0].sku, variant.sku);
  assert.ok('grandTotal' in detail.totals);
  assert.ok('subtotal' in detail.totals);
  assert.ok('shippingFee' in detail.totals);
  assert.equal(detail.timeline.length >= 1, true);
  assert.equal('notesInternal' in detail, false, 'notesInternal must never leak to customer');

  const otherDetailRes = await api('GET', `/api/orders/${firstOrderNo}`, { token: otherToken });
  assert.equal(otherDetailRes.status, 404);

  const unauthDetailRes = await api('GET', `/api/orders/${firstOrderNo}`);
  assert.equal(unauthDetailRes.status, 401);
});

// Batch 2B — independent inventory and customers for each race.
async function stockFixture(sku: string, stockOnHand = 10) {
  const { ProductModel } = await import('../../models/Product.js');
  const { category, brand } = await ProductModel.findById(products.serum.id).orFail();
  return ProductModel.create({
    name: sku, sku, slug: sku.toLowerCase(), price: 100_000, stockOnHand, category, brand,
  });
}

async function customerFixture() {
  const { Types } = await import('mongoose');
  return {
    id: String(new Types.ObjectId()), email: 'race@test.dev', fullName: 'Test', phone: '',
    roles: ['customer' as const], status: 'active' as const,
  };
}

test('20 checkouts for the last unit commit one reservation and one order', async () => {
  const { OrderModel } = await import('../../models/Order.js');
  const product = await stockFixture('LAST', 1);
  const before = await OrderModel.countDocuments();
  const body = { paymentMethod: 'cod', shipping: SHIPPING, items: [{ productId: product.id, qty: 1 }] };
  const results = await Promise.all(Array.from({ length: 20 }, () => api('POST', '/api/orders', { body })));
  assert.equal(results.filter(r => r.status === 201).length, 1);
  assert.equal(results.filter(r => errorCode(r.body) === 'INSUFFICIENT_STOCK').length, 19);
  assert.equal(await OrderModel.countDocuments(), before + 1);
  const after = await product.$model().findById(product._id).orFail();
  assert.equal(after.availableStock, 0);
  assert.equal(after.stockReserved, 1);
});

test('Idempotency-Key replays a single guest order and rejects a different payload', async () => {
  const { OrderModel } = await import('../../models/Order.js');
  const product = await stockFixture('REPLAY');
  const before = await OrderModel.countDocuments();
  const body = { paymentMethod: 'cod', shipping: SHIPPING, items: [{ productId: product.id, qty: 1 }] };
  const key = 'guest-replay';
  const submit = () => api('POST', '/api/orders', { body, key });
  const results = await Promise.all([submit(), submit()]);
  results.push(await submit());
  assert.deepEqual(results.map(r => r.status), [201, 201, 201]);
  assert.equal(new Set(results.map(r => (r.body.data as { id: string }).id)).size, 1);
  assert.equal(await OrderModel.countDocuments(), before + 1);
  assert.equal((await product.$model().findById(product._id).orFail()).stockReserved, 1);
  assert.equal((await api('POST', '/api/orders', { key, body: { ...body, notesCustomer: 'other' } })).status, 409);
});

test('simultaneous customer submits replay before validating the cleared cart', async () => {
  const { addCartItem, getCart } = await import('../cart/cart.service.js');
  const { checkout } = await import('./order.service.js');
  const { OrderModel } = await import('../../models/Order.js');
  const user = await customerFixture();
  const product = await stockFixture('CUSTOMER-REPLAY');
  await addCartItem(user.id, { productId: product.id, qty: 1 });
  const submit = () => checkout(user, { shipping: SHIPPING, paymentMethod: 'cod' }, 'customer-replay');
  const orders = await Promise.all([submit(), submit()]);
  assert.equal(orders[0].id, orders[1].id);
  assert.equal(await OrderModel.countDocuments({ userId: user.id }), 1);
  assert.equal((await getCart(user.id)).itemCount, 0);
  assert.equal((await product.$model().findById(product._id).orFail()).stockReserved, 1);
});

test('concurrent cart adds preserve quantity, enforce 999 and price only available lines', async () => {
  const { addCartItem, getCart } = await import('../cart/cart.service.js');
  const { checkout } = await import('./order.service.js');
  const { id } = await customerFixture();
  const product = await stockFixture('MERGE', 2000);
  const productId = product.id;
  await Promise.all(Array.from({ length: 25 }, () => addCartItem(id, { productId, qty: 1 })));
  assert.equal((await getCart(id)).itemCount, 25);
  await addCartItem(id, { productId, qty: 974 });
  await assert.rejects(addCartItem(id, { productId, qty: 1, clampToStock: true }), /999/);
  assert.equal((await getCart(id)).itemCount, 999);
  await assert.rejects(checkout(null, {
    paymentMethod: 'cod', shipping: SHIPPING,
    items: [{ productId, qty: 500 }, { productId, variantId: String(product.variants[0]._id), qty: 500 }],
  }), /999/);

  const other = await stockFixture('HIDDEN');
  await Promise.all(Array.from({ length: 6 }, () =>
    addCartItem(id, { productId: other.id, qty: 2, clampToStock: true }),
  ));
  assert.equal((await getCart(id)).items.find(item => item.product?.id === other.id)?.qty, 10);
  other.isActive = false;
  await other.save();
  product.price = 150_000;
  await product.save();
  const cart = await getCart(id);
  const line = cart.items.find(item => item.product?.id === productId)!;
  assert.equal(line.priceChanged, true);
  assert.equal(line.unitPriceSnapshot, 100_000);
  assert.equal(line.unitPrice, 150_000);
  assert.equal(cart.subtotal, 999 * 150_000);
  product.stockOnHand = 998;
  await product.save();
  const short = await getCart(id);
  assert.equal(short.subtotal, 0);
  assert.equal(short.items.find(item => item.product?.id === productId)?.product?.purchasable, true);
});

test('checkout retry preserves concurrent B and extra units of A, replay leaves cart intact', async (t) => {
  const { addCartItem, getCart } = await import('../cart/cart.service.js');
  const { checkout } = await import('./order.service.js');
  const { CartItemModel } = await import('../../models/CartItem.js');
  const user = await customerFixture();
  const a = await stockFixture('CART-A');
  const b = await stockFixture('CART-B');
  await addCartItem(user.id, { productId: a.id, qty: 2 });
  const remove = CartItemModel.collection.deleteOne.bind(CartItemModel.collection);
  t.mock.method(CartItemModel.collection, 'deleteOne', async (...args: Parameters<typeof remove>) => {
    await addCartItem(user.id, { productId: b.id, qty: 1 });
    await addCartItem(user.id, { productId: a.id, qty: 3 });
    return remove(...args);
  }, { times: 1 });
  const submit = () => checkout(user, { paymentMethod: 'cod', shipping: SHIPPING }, 'retry');
  const order = await submit();
  assert.deepEqual(order.items.map(i => [i.productId, i.qty]), [[a.id, 2]]);
  assert.equal((await submit()).id, order.id);
  const cart = await getCart(user.id);
  assert.deepEqual(cart.items.map(i => [i.product?.id, i.qty]), [[a.id, 3], [b.id, 1]]);
});

test('shipment exception on line two rolls back line one, marker, status and event', async (t) => {
  const { ProductModel } = await import('../../models/Product.js');
  const { OrderModel } = await import('../../models/Order.js');
  const { OrderStatusEventModel } = await import('../../models/OrderStatusEvent.js');
  const { checkout } = await import('./order.service.js');
  const { transitionOrderStatus } = await import('./orderManagement.service.js');
  const a = await stockFixture('SHIP-A');
  const b = await stockFixture('SHIP-B');
  const order = await checkout(null, {
    paymentMethod: 'cod', shipping: SHIPPING, items: [a, b].map(p => ({ productId: p.id, qty: 2 })),
  });
  const move = (status: string) => transitionOrderStatus(order.orderNo, { status }, { userId: a.id, role: 'admin' });
  await move('processing');
  const update = ProductModel.collection.updateOne.bind(ProductModel.collection);
  let modified = 0;
  const writes = t.mock.method(ProductModel.collection, 'updateOne', async (...args: Parameters<typeof update>) => {
    if (modified) throw new Error('ship line 2');
    const result = await update(...args);
    modified = result.modifiedCount;
    return result;
  });
  await assert.rejects(move('shipped'), /ship line 2/);
  writes.mock.restore();
  assert.equal(modified, 1);
  for (const p of [a, b]) {
    const current = await ProductModel.findById(p._id).orFail();
    assert.deepEqual([current.stockOnHand, current.stockReserved, current.soldCount], [10, 2, 0]);
    assert.equal(current.variants[0].stockReserved, 2);
  }
  const current = await OrderModel.findById(order.id).orFail();
  assert.deepEqual([current.orderStatus, current.inventoryState], ['processing', 'reserved']);
  assert.equal(await OrderStatusEventModel.countDocuments({ orderId: order.id, toStatus: 'shipped' }), 0);
  await OrderModel.updateOne({ _id: order.id }, { inventoryState: 'released' });
  await assert.rejects(move('shipped'), { code: 'INVENTORY_CONFLICT' });
  await assert.rejects(move('delivered'), { code: 'INVALID_STATUS_TRANSITION' });
});

test('cancelling an inactive variant preserves active totals and cannot release twice', async () => {
  const { ProductModel } = await import('../../models/Product.js');
  const { checkout, cancelLookupOrder } = await import('./order.service.js');
  const { releaseStock } = await import('./inventory.js');
  const product = await stockFixture('OLD');
  const variantId = product.variants[0]._id;
  const order = await checkout(null, {
    paymentMethod: 'cod', shipping: SHIPPING, items: [{ productId: product.id, qty: 2 }],
  });
  const edited = await ProductModel.findById(product._id).orFail();
  edited.variants[0].isActive = false;
  edited.variants.push({ sku: 'NEW', label: 'New', stockOnHand: 4, price: 200_000 });
  await edited.save();
  await cancelLookupOrder({ orderNo: order.orderNo, shippingPhone: SHIPPING.phone });
  await assert.rejects(releaseStock(product._id, 2, variantId), { code: 'INVENTORY_CONFLICT' });
  const current = await ProductModel.findById(product._id).orFail();
  assert.deepEqual([current.stockOnHand, current.stockReserved, current.availableStock], [4, 0, 4]);
  assert.equal(current.variants[0].stockReserved, 0);
});

test('uncommitted pending order is invisible to cancellation and OrderItem failure leaves no reservation', async (t) => {
  const { OrderModel } = await import('../../models/Order.js');
  const { OrderItemModel } = await import('../../models/OrderItem.js');
  const { checkout, cancelLookupOrder } = await import('./order.service.js');
  const product = await stockFixture('PENDING');
  const before = await OrderModel.countDocuments();
  t.mock.method(OrderItemModel, 'insertMany', async (
    [line]: { orderId: Types.ObjectId }[], { session }: { session: ClientSession },
  ) => {
    const pending = await OrderModel.findById(line.orderId).session(session).orFail();
    assert.equal(pending.orderStatus, 'pending');
    await assert.rejects(cancelLookupOrder({
      orderNo: pending.orderNo, shippingPhone: SHIPPING.phone,
    }), { code: 'NOT_FOUND' });
    throw new Error('insert items');
  });
  await assert.rejects(checkout(null, {
    paymentMethod: 'cod', shipping: SHIPPING, items: [{ productId: product.id, qty: 1 }],
  }), /insert items/);
  assert.equal(await OrderModel.countDocuments(), before);
  assert.equal(await OrderItemModel.countDocuments({ productId: product.id }), 0);
  const current = await product.$model().findById(product._id).orFail();
  assert.deepEqual([current.stockReserved, current.availableStock], [0, 10]);
});

test('checkout and cancellation roll back coupon, ledger, events, stock and cart on write failures', async (t) => {
  const { OrderModel } = await import('../../models/Order.js');
  const { OrderItemModel } = await import('../../models/OrderItem.js');
  const { OrderStatusEventModel } = await import('../../models/OrderStatusEvent.js');
  const { LoyaltyLedgerEntryModel } = await import('../../models/LoyaltyLedgerEntry.js');
  const { CouponModel } = await import('../../models/Coupon.js');
  const { CouponCustomerUsageModel } = await import('../../models/CouponCustomerUsage.js');
  const { CouponRedemptionModel } = await import('../../models/CouponRedemption.js');
  const { PromotionModel } = await import('../../models/Promotion.js');
  const { checkout, cancelCustomerOrder } = await import('./order.service.js');
  const { transitionOrderStatus } = await import('./orderManagement.service.js');
  const { appendEntry, aggregatePoints } = await import('../loyalty/loyalty.service.js');
  const { addCartItem, getCart } = await import('../cart/cart.service.js');
  const user = await customerFixture();
  const product = await stockFixture('FAULT');
  const promotion = await PromotionModel.create({
    name: 'Fault', discountType: 'fixed_amount', discountValue: 1000,
  });
  const coupon = await CouponModel.create({ code: user.id, promotionId: promotion._id, usageLimitTotal: 1 });
  const couponId = coupon._id;
  await appendEntry({ userId: user.id, kind: 'adjustment', delta: 500 });
  await addCartItem(user.id, { productId: product.id, qty: 1 });
  const submit = () => checkout(user, {
    paymentMethod: 'cod', shipping: SHIPPING, pointsToRedeem: 100, couponCode: coupon.code,
  });
  const events = await OrderStatusEventModel.countDocuments();
  const fail = () => { throw new Error('injected write'); };
  for (const collection of [
    OrderStatusEventModel.collection, LoyaltyLedgerEntryModel.collection, CouponRedemptionModel.collection,
  ]) {
    const fault = t.mock.method(collection, 'insertOne', fail);
    await assert.rejects(submit(), /injected write/);
    fault.mock.restore();
    assert.equal(await OrderModel.countDocuments({ userId: user.id }), 0);
    assert.equal(await OrderItemModel.countDocuments({ productId: product.id }), 0);
    assert.equal(await OrderStatusEventModel.countDocuments(), events);
    assert.equal(await CouponRedemptionModel.countDocuments({ couponId }), 0);
    assert.equal(await CouponCustomerUsageModel.countDocuments({ couponId }), 0);
    assert.equal((await CouponModel.findById(couponId).orFail()).appliedCount ?? 0, 0);
    assert.equal((await aggregatePoints(user.id)).balance, 500);
    assert.equal((await product.$model().findById(product._id).orFail()).stockReserved, 0);
    assert.equal((await getCart(user.id)).itemCount, 1);
  }
  const order = await submit();
  await assert.rejects(submit(), { code: 'COUPON_USAGE_LIMIT_REACHED' });
  await assert.rejects(checkout(user, {
    paymentMethod: 'cod', shipping: SHIPPING, pointsToRedeem: 500,
  }), { code: 'INSUFFICIENT_POINTS' });
  const staff = { userId: product.id, role: 'admin' as const };
  const move = (status: string) => transitionOrderStatus(order.orderNo, { status }, staff);
  for (const cancel of [() => cancelCustomerOrder(user, order.orderNo, {}), () => move('cancelled')]) {
    const fault = t.mock.method(LoyaltyLedgerEntryModel.collection, 'insertOne', fail);
    await assert.rejects(cancel(), /injected write/);
    fault.mock.restore();
    const current = await OrderModel.findById(order.id).orFail();
    assert.deepEqual([current.orderStatus, current.inventoryState], ['pending', 'reserved']);
    assert.equal((await CouponModel.findById(couponId).orFail()).appliedCount, 1);
    assert.equal((await CouponRedemptionModel.findOne({ couponId }).orFail()).status, 'applied');
    assert.equal((await aggregatePoints(user.id)).balance, 400);
    assert.equal((await product.$model().findById(product._id).orFail()).stockReserved, 1);
    assert.equal(await OrderStatusEventModel.countDocuments({ orderId: order.id }), 1);
  }
  await move('processing');
  await move('shipped');
  const fault = t.mock.method(LoyaltyLedgerEntryModel.collection, 'insertOne', fail);
  await assert.rejects(move('delivered'), /injected write/);
  fault.mock.restore();
  assert.equal((await OrderModel.findById(order.id).orFail()).orderStatus, 'shipped');
  assert.equal(await OrderStatusEventModel.countDocuments({ orderId: order.id, toStatus: 'delivered' }), 0);
  await move('delivered');
  assert.equal(await LoyaltyLedgerEntryModel.countDocuments({ orderId: order.id, kind: 'accrual' }), 1);
});
