import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';

process.env.NODE_ENV = 'test';
const TEST_MONGO_URI =
  process.env.MONGODB_TEST_URI_SETTINGS ?? 'mongodb://127.0.0.1:27017/drdo_vn_test_settings';

let server: Server;
let baseUrl: string;
const PASSWORD = 'Password123!';

let adminToken = '';
let employeeToken = '';
let customerToken = '';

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
  const { SiteSettingModel } = await import('../../models/SiteSetting.js');
  const { AuditLogModel } = await import('../../models/AuditLog.js');
  const { hashPassword } = await import('../auth/password.js');

  await connectDatabase(TEST_MONGO_URI);
  await Promise.all([
    UserModel.deleteMany({}),
    SiteSettingModel.deleteMany({}),
    AuditLogModel.deleteMany({}),
  ]);

  const passwordHash = await hashPassword(PASSWORD);
  await UserModel.create([
    { email: 'admin@settings.dev', passwordHash, fullName: 'Admin Theme', roles: ['admin'], status: 'active' },
    { email: 'staff@settings.dev', passwordHash, fullName: 'Staff Theme', roles: ['employee'], status: 'active' },
    { email: 'cust@settings.dev', passwordHash, fullName: 'Customer Theme', roles: ['customer'], status: 'active' },
  ]);

  const app = createApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });

  [adminToken, employeeToken, customerToken] = await Promise.all([
    login('admin@settings.dev'),
    login('staff@settings.dev'),
    login('cust@settings.dev'),
  ]);
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  const mongoose = await import('mongoose');
  await mongoose.default.disconnect();
});

test('GET /api/settings/theme defaults to botanical-editorial before any admin update', async () => {
  const res = await api('GET', '/api/settings/theme');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.data, { theme: 'botanical-editorial', updatedAt: null });
});

test('PATCH /api/admin/settings/theme enforces admin role and validates theme id', async () => {
  const unauth = await api('PATCH', '/api/admin/settings/theme', { body: { theme: 'minimal-apothecary' } });
  assert.equal(unauth.status, 401);

  const custRes = await api('PATCH', '/api/admin/settings/theme', {
    token: customerToken,
    body: { theme: 'minimal-apothecary' },
  });
  assert.equal(custRes.status, 403);

  const empRes = await api('PATCH', '/api/admin/settings/theme', {
    token: employeeToken,
    body: { theme: 'minimal-apothecary' },
  });
  assert.equal(empRes.status, 403);

  const invalidRes = await api('PATCH', '/api/admin/settings/theme', {
    token: adminToken,
    body: { theme: 'neon-invalid' },
  });
  assert.equal(invalidRes.status, 400);
});

test('admin updates shop-wide theme, public endpoint reflects it, and audit log is recorded', async () => {
  const patchRes = await api('PATCH', '/api/admin/settings/theme', {
    token: adminToken,
    body: { theme: 'botanical-emblem' },
  });
  assert.equal(patchRes.status, 200);
  const updated = patchRes.body.data as { theme: string; updatedAt: string | null };
  assert.equal(updated.theme, 'botanical-emblem');
  assert.ok(typeof updated.updatedAt === 'string' && updated.updatedAt.length > 0);

  const publicRes = await api('GET', '/api/settings/theme');
  assert.equal(publicRes.status, 200);
  assert.equal((publicRes.body.data as { theme: string }).theme, 'botanical-emblem');

  const { AuditLogModel } = await import('../../models/AuditLog.js');
  const logs = await AuditLogModel.find({ action: 'settings.theme_update' }).lean();
  assert.equal(logs.length, 1);
  assert.equal(logs[0].entityType, 'site_setting');
  assert.deepEqual(logs[0].previousValue, { theme: 'botanical-editorial' });
  assert.deepEqual(logs[0].nextValue, { theme: 'botanical-emblem' });
});

test('GET /api/settings/theme normalizes legacy theme values safely to botanical-editorial', async () => {
  const { SiteSettingModel } = await import('../../models/SiteSetting.js');
  await SiteSettingModel.collection.updateOne(
    { key: 'default' },
    { $set: { theme: 'botanical' } },
    { upsert: true },
  );

  const res = await api('GET', '/api/settings/theme');
  assert.equal(res.status, 200);
  assert.equal((res.body.data as { theme: string }).theme, 'botanical-editorial');
});
