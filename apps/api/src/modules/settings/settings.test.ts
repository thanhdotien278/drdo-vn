import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';

process.env.NODE_ENV = 'test';
const TEST_MONGO_URI =
  process.env.MONGODB_TEST_URI_SETTINGS ?? 'mongodb://127.0.0.1:27017/drdo_vn_test_settings';

let server: Server;
let baseUrl: string;
let adminToken = '';
let employeeToken = '';
let customerToken = '';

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
    UserModel.deleteMany({}).exec(),
    SiteSettingModel.deleteMany({}).exec(),
    AuditLogModel.deleteMany({}).exec(),
  ]);

  const passwordHash = await hashPassword(PASSWORD);
  await UserModel.create([
    {
      email: 'admin-settings@test.dev',
      passwordHash,
      fullName: 'Admin Settings',
      roles: ['admin'],
      status: 'active',
    },
    {
      email: 'employee-settings@test.dev',
      passwordHash,
      fullName: 'Employee Settings',
      roles: ['employee'],
      status: 'active',
    },
    {
      email: 'customer-settings@test.dev',
      passwordHash,
      fullName: 'Customer Settings',
      roles: ['customer'],
      status: 'active',
    },
  ]);

  server = createApp().listen(0);
  const { port } = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${port}`;

  adminToken = await login('admin-settings@test.dev');
  employeeToken = await login('employee-settings@test.dev');
  customerToken = await login('customer-settings@test.dev');
});

after(async () => {
  const { disconnectDatabase } = await import('../../db/connect.js');
  server.close();
  await disconnectDatabase();
});

test('GET /api/settings/public returns safe defaults and legacy /settings/theme returns 404', async () => {
  const publicRes = await api('GET', '/api/settings/public');
  assert.equal(publicRes.status, 200);
  const data = publicRes.body.data as {
    vietqr: { bankCode: string; accountNumber: string; accountName: string };
    shipping: { defaultFee: number; freeShippingThreshold: number | null };
  };
  assert.deepEqual(data.vietqr, { bankCode: '', accountNumber: '', accountName: '' });
  assert.deepEqual(data.shipping, { defaultFee: 30_000, freeShippingThreshold: null });

  const legacy = await api('GET', '/api/settings/theme');
  assert.equal(legacy.status, 404);
});

test('GET and PATCH /api/admin/settings enforce admin RBAC, validate input, and write AuditLog', async () => {
  assert.equal((await api('GET', '/api/admin/settings')).status, 401);
  assert.equal((await api('GET', '/api/admin/settings', { token: customerToken })).status, 403);
  assert.equal((await api('GET', '/api/admin/settings', { token: employeeToken })).status, 403);
  assert.equal(
    (
      await api('PATCH', '/api/admin/settings', {
        token: employeeToken,
        body: { shipping: { defaultFee: 25_000 } },
      })
    ).status,
    403,
  );

  const invalid = await api('PATCH', '/api/admin/settings', {
    token: adminToken,
    body: { shipping: { defaultFee: -5000 } },
  });
  assert.equal(invalid.status, 400);

  const updated = await api('PATCH', '/api/admin/settings', {
    token: adminToken,
    body: {
      vietqr: {
        bankCode: 'VCB',
        accountNumber: '1234567890',
        accountName: 'CONG TY DRDO',
      },
      shipping: {
        defaultFee: 25_000,
        freeShippingThreshold: 400_000,
      },
    },
  });
  assert.equal(updated.status, 200);
  const data = updated.body.data as {
    vietqr: { bankCode: string; accountNumber: string; accountName: string };
    shipping: { defaultFee: number; freeShippingThreshold: number | null };
  };
  assert.deepEqual(data.vietqr, {
    bankCode: 'VCB',
    accountNumber: '1234567890',
    accountName: 'CONG TY DRDO',
  });
  assert.deepEqual(data.shipping, { defaultFee: 25_000, freeShippingThreshold: 400_000 });

  const publicAfter = await api('GET', '/api/settings/public');
  assert.equal(publicAfter.status, 200);
  assert.deepEqual(
    (publicAfter.body.data as { shipping: { defaultFee: number } }).shipping.defaultFee,
    25_000,
  );

  const { AuditLogModel } = await import('../../models/AuditLog.js');
  const log = await AuditLogModel.findOne({ action: 'settings.update' }).lean();
  assert.ok(log, 'AuditLog entry should be written for settings.update');
});

test('Story 4.4: Admin configures Telegram Bot & order email with masking, RBAC, public safety, and redacted AuditLog', async () => {
  const rawToken = '987654321:ABC-SECRET-TOKEN-XYZ9';

  // Employee & customer cannot read or update admin settings
  assert.equal((await api('GET', '/api/admin/settings', { token: employeeToken })).status, 403);
  assert.equal((await api('GET', '/api/admin/settings', { token: customerToken })).status, 403);
  assert.equal(
    (
      await api('PUT', '/api/admin/settings', {
        token: employeeToken,
        body: { telegram: { enabled: true, chatId: '-100111' } },
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await api('PUT', '/api/admin/settings', {
        token: customerToken,
        body: { orderEmail: { enabled: false } },
      })
    ).status,
    403,
  );

  // Admin updates Telegram Bot + Order Email via PUT
  const saved = await api('PUT', '/api/admin/settings', {
    token: adminToken,
    body: {
      telegram: {
        enabled: true,
        botToken: rawToken,
        chatId: '-100999888777',
      },
      orderEmail: {
        enabled: true,
        fromName: 'DrDo Skincare',
        fromEmail: 'orders@drdo.vn',
      },
    },
  });
  assert.equal(saved.status, 200);
  const savedText = JSON.stringify(saved.body);
  assert.equal(savedText.includes(rawToken), false, 'API response must never return raw botToken');

  const savedData = saved.body.data as {
    telegram: {
      enabled: boolean;
      chatId: string;
      botTokenConfigured: boolean;
      botTokenMasked: string;
    };
    orderEmail: {
      enabled: boolean;
      fromName: string;
      fromEmail: string;
    };
  };
  assert.equal(savedData.telegram.enabled, true);
  assert.equal(savedData.telegram.chatId, '-100999888777');
  assert.equal(savedData.telegram.botTokenConfigured, true);
  assert.equal(savedData.telegram.botTokenMasked, '••••XYZ9');
  assert.deepEqual(savedData.orderEmail, {
    enabled: true,
    fromName: 'DrDo Skincare',
    fromEmail: 'orders@drdo.vn',
  });

  // Updating other fields without botToken keeps existing token in DB
  const updatedOther = await api('PATCH', '/api/admin/settings', {
    token: adminToken,
    body: {
      orderEmail: {
        enabled: true,
        fromName: 'DrDo Official',
        fromEmail: 'orders@drdo.vn',
      },
    },
  });
  assert.equal(updatedOther.status, 200);
  const updatedOtherData = updatedOther.body.data as typeof savedData;
  assert.equal(updatedOtherData.telegram.botTokenConfigured, true);
  assert.equal(updatedOtherData.telegram.botTokenMasked, '••••XYZ9');

  // Public settings must NEVER expose telegram, botToken, chatId, or orderEmail
  const pubRes = await api('GET', '/api/settings/public');
  assert.equal(pubRes.status, 200);
  const pubData = pubRes.body.data as Record<string, unknown>;
  assert.equal('telegram' in pubData, false);
  assert.equal('orderEmail' in pubData, false);
  const pubText = JSON.stringify(pubData);
  assert.equal(pubText.includes(rawToken), false);
  assert.equal(pubText.includes('-100999888777'), false);

  // AuditLog must redact raw botToken
  const { AuditLogModel } = await import('../../models/AuditLog.js');
  const latestLog = await AuditLogModel.findOne({ action: 'settings.update' })
    .sort({ createdAt: -1 })
    .lean();
  assert.ok(latestLog);
  const logSerialized = JSON.stringify(latestLog);
  assert.equal(logSerialized.includes(rawToken), false, 'AuditLog must not store raw botToken');

  // fromName without fromEmail preserves fallback email address from env.mailFrom
  const nameOnlyRes = await api('PATCH', '/api/admin/settings', {
    token: adminToken,
    body: {
      orderEmail: {
        fromName: 'DrDo Custom Name',
        fromEmail: '',
      },
    },
  });
  assert.equal(nameOnlyRes.status, 200);
  const { getNotificationRuntimeConfig } = await import('./settings.service.js');
  const runtimeCfg1 = await getNotificationRuntimeConfig();
  assert.equal(runtimeCfg1.orderEmail.from, 'DrDo Custom Name <no-reply@drdo.vn>');

  // clearBotToken removes token from DB and falls back to env
  const clearedRes = await api('PATCH', '/api/admin/settings', {
    token: adminToken,
    body: {
      telegram: {
        clearBotToken: true,
        chatId: '',
      },
    },
  });
  assert.equal(clearedRes.status, 200);
  const clearedData = clearedRes.body.data as typeof savedData;
  assert.equal(clearedData.telegram.botTokenConfigured, false);
  assert.equal(clearedData.telegram.botTokenMasked, '');
  assert.equal(clearedData.telegram.chatId, '');
});
