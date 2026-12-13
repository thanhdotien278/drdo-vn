import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { once } from 'node:events';
import { after, before, test } from 'node:test';
import jwt from 'jsonwebtoken';
import mongoose, { Types } from 'mongoose';
import { createApp } from '../app.js';
import { env } from '../config/env.js';
import { BrandModel } from '../models/Brand.js';
import { CategoryModel } from '../models/Category.js';
import { ProductModel } from '../models/Product.js';
import { ReviewModel } from '../models/Review.js';
import { UserModel } from '../models/User.js';
import { signAccessToken } from './auth/jwt.js';

let server: Server;
let base: string;
const ids = Array.from({ length: 4 }, () => new Types.ObjectId());
const [a, b, employee, admin] = ids.map(id => signAccessToken(String(id)));
const shipping = {
  fullName: 'An Nguyen', phone: '0900000001', line1: '10 Hue', ward: 'A', district: 'B', province: 'HN',
};
let item: { productId: string; variantId: string; qty: number };

before(async () => {
  await mongoose.connect(process.env.MONGODB_TEST_URI ?? 'mongodb://127.0.0.1:27017', {
    dbName: 'drdo_test_security_' + new Types.ObjectId(),
  });
  await Promise.all(Object.values(mongoose.models).map(model => model.init()));
  await UserModel.create((['customer', 'customer', 'employee', 'admin'] as const).map((role, i) => ({
    _id: ids[i], roles: [role], fullName: role, email: i + '@test.dev', passwordHash: 'test',
  })));
  const product = await ProductModel.create({
    name: 'Serum', slug: 'serum', sku: 'S', price: 100000, stockOnHand: 10,
    brand: (await BrandModel.create({ name: 'Brand', slug: 'brand' })).id,
    category: (await CategoryModel.create({ name: 'Category', slug: 'category' })).id,
  });
  item = { productId: product.id, variantId: String(product.variants[0]._id), qty: 1 };
  server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  base = 'http://127.0.0.1:' + address.port + '/api';
});

after(async () => {
  server?.close();
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

async function api<T = unknown>(token: string, method: string, path: string, status: number, body?: unknown) {
  const res = await fetch(base + path, {
    method, body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
  });
  const json = await res.json() as { data: T; error: { code: string } };
  assert.equal(res.status, status, method + ' ' + path + ' ' + JSON.stringify(json.error));
  return json;
}

test('SEC-02 B cannot list, edit, promote or delete addresses of A', async () => {
  await api(a, 'POST', '/addresses', 201, shipping);
  const { data } = await api<{ id: string }>(a, 'POST', '/addresses', 201, { ...shipping, line1: '12 Hue' });
  const path = '/addresses/' + data.id;
  const original = await api(a, 'GET', '/addresses', 200);
  assert.deepEqual((await api(b, 'GET', '/addresses', 200)).data, []);
  await api(b, 'PATCH', path, 404, { line1: 'Other' });
  await api(b, 'PATCH', path + '/default', 404);
  await api(b, 'DELETE', path, 404);
  assert.deepEqual(await api(a, 'GET', '/addresses', 200), original);
});

test('SEC-02 B cannot remove wishlist, cart or review entries of A', async () => {
  const { productId } = item;
  await api(a, 'POST', '/wishlist/items', 200, { productId });
  const wishlist = await api(a, 'GET', '/wishlist', 200);
  const cart = await api<{ items: { id: string }[] }>(a, 'POST', '/cart/items', 201, item);
  const review = await ReviewModel.create({ userId: ids[0], productId, rating: 5 });
  await api(b, 'DELETE', '/wishlist/items/' + productId, 404);
  await api(b, 'DELETE', '/cart/items/' + cart.data.items[0].id, 404);
  await api(b, 'DELETE', '/reviews/' + review.id, 404);
  assert.deepEqual(await api(a, 'GET', '/wishlist', 200), wishlist);
  assert.deepEqual(await api(a, 'GET', '/cart', 200), cart);
  assert.ok(await ReviewModel.exists({ _id: review.id, userId: ids[0] }));
});

async function order() {
  await api(a, 'POST', '/cart/items', 201, item);
  const { data } = await api<{ orderNo: string }>(a, 'POST', '/orders', 201, { shipping, paymentMethod: 'cod' });
  return data.orderNo;
}

test('SEC-02 order access and cancellation require owner or matching shipping phone', async () => {
  const orderNo = await order();
  const path = '/orders/' + orderNo;
  assert.deepEqual((await api(b, 'GET', '/orders', 200)).data, []);
  await api(b, 'GET', path, 404);
  await api(b, 'POST', path + '/cancel', 404, {});
  for (const route of ['/orders/lookup', '/orders/lookup/cancel']) {
    await api('', 'POST', route, 404, { orderNo, shippingPhone: '0900000002' });
  }
  assert.equal((await api<{ orderStatus: string }>(a, 'GET', path, 200)).data.orderStatus, 'pending');
  await api('', 'POST', '/orders/lookup', 200, { orderNo, shippingPhone: shipping.phone });
  await api(a, 'POST', path + '/cancel', 200, {});
});

test('SEC-02 exact role matrix for guest, customer, employee and admin', async () => {
  for (const [allowed, paths] of [
    [a, ['/cart', '/addresses', '/wishlist']],
    [employee, ['/employee/orders', '/employee/reviews']],
    [admin, ['/admin/orders', '/admin/reviews', '/admin/products', '/admin/customers']],
  ] as const) {
    for (const path of paths) {
      for (const token of ['', a, employee, admin]) {
        await api(token, 'GET', path, !token ? 401 : token === allowed ? 200 : 403);
      }
    }
  }
});

test('SEC-02 only admin can reverse paid to unpaid', async () => {
  const detail = '/orders/' + await order();
  const path = detail + '/payment';
  await api(employee, 'PATCH', '/employee' + path, 200, { paymentStatus: 'paid' });
  await api(employee, 'PATCH', '/employee' + path, 403, { paymentStatus: 'unpaid', reason: 'Duplicate receipt' });
  const current = await api<{ paymentStatus: string }>(employee, 'GET', '/employee' + detail, 200);
  assert.equal(current.data.paymentStatus, 'paid');
  const res = await api<{ paymentStatus: string }>(admin, 'PATCH', '/admin' + path, 200, { paymentStatus: 'unpaid', reason: 'Duplicate receipt' });
  assert.equal(res.data.paymentStatus, 'unpaid');
});

test('SEC-02 expired, incorrectly signed and blocked sessions', async () => {
  const payload = { sub: String(ids[1]) };
  for (const token of [jwt.sign(payload, env.jwtSecret, { expiresIn: -60 }), jwt.sign(payload, 'wrong-key')]) {
    assert.equal((await api(token, 'GET', '/cart', 401)).error.code, 'INVALID_TOKEN');
  }
  await api(b, 'GET', '/cart', 200);
  await UserModel.updateOne({ _id: ids[1] }, { status: 'blocked' });
  assert.equal((await api(b, 'GET', '/cart', 401)).error.code, 'ACCOUNT_BLOCKED');
});

test('SEC-02 CORS grants only configured origins', async () => {
  const allowed = env.corsOrigin.split(',')[0].trim();
  for (const origin of [allowed, 'https://outside.invalid']) {
    const res = await fetch(base + '/cart', { method: 'OPTIONS', headers: { Origin: origin } });
    assert.equal(res.headers.get('access-control-allow-origin'), origin === allowed ? allowed : null);
  }
});

test('UI-05 guest refresh is empty, an invalid cookie still fails', async () => {
  const url = base + '/auth/refresh';
  assert.equal((await fetch(url, { method: 'POST' })).status, 204);
  assert.equal((await fetch(url, { method: 'POST', headers: { Cookie: 'drdo_refresh_token=invalid' } })).status, 401);
});

test('SEC-02 auth limiter rejects request 21', async () => {
  process.env.ENABLE_RATE_LIMIT_IN_TEST = 'true';
  for (let i = 0; i < 20; i++) await api('', 'POST', '/auth/login', 400, {});
  assert.equal((await api('', 'POST', '/auth/login', 429, {})).error.code, 'RATE_LIMITED');
});
