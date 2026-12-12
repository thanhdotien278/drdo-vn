import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import express from 'express';

process.env.NODE_ENV = 'test';
const TEST_MONGO_URI =
  process.env.MONGODB_TEST_URI_WAVE0 ?? 'mongodb://127.0.0.1:27017/drdo_vn_test_wave0';

let server: Server;
let baseUrl: string;
let adminToken = '';
let targetCustomerId = '';
let targetStaffId = '';

const PASSWORD = 'Password123!';

interface HttpRes {
  status: number;
  body: Record<string, unknown>;
  headers: Headers;
  cookies: string[];
}

async function api(
  method: string,
  path: string,
  options: { token?: string; cookie?: string; body?: unknown } = {},
): Promise<HttpRes> {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      Accept: 'application/json',
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options.cookie ? { Cookie: options.cookie } : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  const cookies =
    typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
  return { status: response.status, body, headers: response.headers, cookies };
}

function extractRefreshCookie(setCookies: string[]): string {
  const match = setCookies.find((item) => item.startsWith('drdo_refresh_token='));
  assert.ok(match, `Expected drdo_refresh_token in Set-Cookie, got: ${JSON.stringify(setCookies)}`);
  assert.match(match, /HttpOnly/i);
  return match.split(';')[0];
}

function errorCode(body: Record<string, unknown>): string | undefined {
  return (body.error as { code?: string } | undefined)?.code;
}

before(async () => {
  const { connectDatabase } = await import('../../db/connect.js');
  const { createApp } = await import('../../app.js');
  const { UserModel } = await import('../../models/User.js');
  const { RefreshSessionModel } = await import('../../models/RefreshSession.js');
  const { PasswordResetTokenModel } = await import('../../models/PasswordResetToken.js');
  const { hashPassword } = await import('./password.js');

  await connectDatabase(TEST_MONGO_URI);
  await Promise.all([
    UserModel.deleteMany({}).exec(),
    RefreshSessionModel.deleteMany({}).exec(),
    PasswordResetTokenModel.deleteMany({}).exec(),
  ]);

  await UserModel.create({
    email: 'wave0@test.dev',
    passwordHash: await hashPassword(PASSWORD),
    fullName: 'Wave 0 Tester',
    roles: ['customer'],
    status: 'active',
  });

  const passwordHash = await hashPassword(PASSWORD);
  await UserModel.create({
    email: 'wave0-admin@test.dev',
    passwordHash,
    fullName: 'Wave 0 Admin',
    roles: ['admin'],
    status: 'active',
  });
  const cust = await UserModel.create({
    email: 'wave0-cust@test.dev',
    passwordHash,
    fullName: 'Wave 0 Cust',
    roles: ['customer'],
    status: 'active',
  });
  const staff = await UserModel.create({
    email: 'wave0-staff@test.dev',
    passwordHash,
    fullName: 'Wave 0 Staff',
    roles: ['employee'],
    status: 'active',
  });
  targetCustomerId = String(cust._id);
  targetStaffId = String(staff._id);

  server = createApp().listen(0);
  const { port } = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${port}`;

  const adminLogin = await api('POST', '/api/auth/login', {
    body: { email: 'wave0-admin@test.dev', password: PASSWORD },
  });
  adminToken = (adminLogin.body.data as { token: string }).token;
});

after(async () => {
  const { disconnectDatabase } = await import('../../db/connect.js');
  server.close();
  await disconnectDatabase();
});

test('helmet sets security headers on API responses', async () => {
  const res = await api('GET', '/health');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
});

test('refresh token rotates on /auth/refresh and reuse revokes the session family', async () => {
  const loginRes = await api('POST', '/api/auth/login', {
    body: { email: 'wave0@test.dev', password: PASSWORD },
  });
  assert.equal(loginRes.status, 200);
  const cookie1 = extractRefreshCookie(loginRes.cookies);

  const refresh1 = await api('POST', '/api/auth/refresh', { cookie: cookie1 });
  assert.equal(refresh1.status, 200);
  const cookie2 = extractRefreshCookie(refresh1.cookies);
  assert.notEqual(cookie1, cookie2);

  // Replaying cookie1 must fail with REFRESH_TOKEN_REUSED, clear cookie, and revoke cookie2's family.
  const replay = await api('POST', '/api/auth/refresh', { cookie: cookie1 });
  assert.equal(replay.status, 401);
  assert.equal(errorCode(replay.body), 'REFRESH_TOKEN_REUSED');
  assert.ok(
    replay.cookies.some((c) => c.startsWith('drdo_refresh_token=;')),
    `Expected cleared drdo_refresh_token cookie on 401, got: ${JSON.stringify(replay.cookies)}`,
  );

  const afterReuse = await api('POST', '/api/auth/refresh', { cookie: cookie2 });
  assert.equal(afterReuse.status, 401);
});

test('logout revokes the refresh session cookie', async () => {
  const loginRes = await api('POST', '/api/auth/login', {
    body: { email: 'wave0@test.dev', password: PASSWORD },
  });
  const cookie = extractRefreshCookie(loginRes.cookies);

  const logoutRes = await api('POST', '/api/auth/logout', { cookie });
  assert.equal(logoutRes.status, 200);

  const refreshAfterLogout = await api('POST', '/api/auth/refresh', { cookie });
  assert.equal(refreshAfterLogout.status, 401);
});

test('forgot-password issues single-use token, resets password, and revokes existing sessions', async () => {
  const { clearSentEmails, getSentEmails } = await import('../../utils/mailer.js');
  clearSentEmails();

  const loginRes = await api('POST', '/api/auth/login', {
    body: { email: 'wave0@test.dev', password: PASSWORD },
  });
  const oldCookie = extractRefreshCookie(loginRes.cookies);

  // Unknown email still returns 200 without sending mail.
  const unknownRes = await api('POST', '/api/auth/forgot-password', {
    body: { email: 'missing@test.dev' },
  });
  assert.equal(unknownRes.status, 200);
  assert.equal(getSentEmails().length, 0);

  const forgotRes = await api('POST', '/api/auth/forgot-password', {
    body: { email: 'wave0@test.dev' },
  });
  assert.equal(forgotRes.status, 200);
  const emails = getSentEmails();
  assert.equal(emails.length, 1);

  const tokenMatch = emails[0].text.match(/token=([a-f0-9]+)/);
  assert.ok(tokenMatch, 'Reset email should contain raw reset token');
  const resetToken = tokenMatch[1];

  const newPassword = 'NewPassword123!';
  const resetRes = await api('POST', '/api/auth/reset-password', {
    body: { token: resetToken, newPassword },
  });
  assert.equal(resetRes.status, 200);

  // Single-use check.
  const secondReset = await api('POST', '/api/auth/reset-password', {
    body: { token: resetToken, newPassword },
  });
  assert.equal(secondReset.status, 400);
  assert.equal(errorCode(secondReset.body), 'INVALID_RESET_TOKEN');

  // Old refresh session must be revoked.
  const refreshOld = await api('POST', '/api/auth/refresh', { cookie: oldCookie });
  assert.equal(refreshOld.status, 401);

  // New password logs in successfully.
  const loginNew = await api('POST', '/api/auth/login', {
    body: { email: 'wave0@test.dev', password: newPassword },
  });
  assert.equal(loginNew.status, 200);
});

test('createRateLimiter enforces max requests and returns 429 RATE_LIMITED', async () => {
  const { createRateLimiter } = await import('../../middleware/rateLimit.js');
  const miniApp = express();
  miniApp.use(
    '/limited',
    createRateLimiter({
      windowMs: 60_000,
      max: 2,
      message: 'Quá giới hạn',
      skipInTest: false,
    }),
    (_req, res) => {
      res.json({ ok: true });
    },
  );

  const miniServer = miniApp.listen(0);
  try {
    const { port } = miniServer.address() as AddressInfo;
    const url = `http://127.0.0.1:${port}/limited`;
    assert.equal((await fetch(url)).status, 200);
    assert.equal((await fetch(url)).status, 200);
    const blocked = await fetch(url);
    assert.equal(blocked.status, 429);
    const body = (await blocked.json()) as { error?: { code?: string } };
    assert.equal(body.error?.code, 'RATE_LIMITED');
  } finally {
    miniServer.close();
  }
});

test('concurrent /auth/refresh with the same cookie allows at most one success', async () => {
  const loginRes = await api('POST', '/api/auth/login', {
    body: { email: 'wave0-admin@test.dev', password: PASSWORD },
  });
  const cookie = extractRefreshCookie(loginRes.cookies);

  const [r1, r2] = await Promise.all([
    api('POST', '/api/auth/refresh', { cookie }),
    api('POST', '/api/auth/refresh', { cookie }),
  ]);

  const statuses = [r1.status, r2.status].sort((a, b) => a - b);
  assert.deepEqual(statuses, [200, 401]);
});

test('blocking customer or deactivating staff revokes their refresh sessions', async () => {
  const custLogin = await api('POST', '/api/auth/login', {
    body: { email: 'wave0-cust@test.dev', password: PASSWORD },
  });
  const custCookie = extractRefreshCookie(custLogin.cookies);

  const staffLogin = await api('POST', '/api/auth/login', {
    body: { email: 'wave0-staff@test.dev', password: PASSWORD },
  });
  const staffCookie = extractRefreshCookie(staffLogin.cookies);

  const blockRes = await api('PATCH', `/api/admin/customers/${targetCustomerId}/status`, {
    token: adminToken,
    body: { status: 'blocked' },
  });
  assert.equal(blockRes.status, 200);

  const deactivateRes = await api('PATCH', `/api/admin/staff/${targetStaffId}/status`, {
    token: adminToken,
    body: { status: 'inactive' },
  });
  assert.equal(deactivateRes.status, 200);

  assert.equal((await api('POST', '/api/auth/refresh', { cookie: custCookie })).status, 401);
  assert.equal((await api('POST', '/api/auth/refresh', { cookie: staffCookie })).status, 401);
});

test('PATCH /auth/password revokes old refresh cookies and issues a working new session', async () => {
  const loginRes = await api('POST', '/api/auth/login', {
    body: { email: 'wave0-admin@test.dev', password: PASSWORD },
  });
  const oldToken = (loginRes.body.data as { token: string }).token;
  const oldCookie = extractRefreshCookie(loginRes.cookies);

  const nextPassword = 'AdminNewPassword123!';
  const changeRes = await api('PATCH', '/api/auth/password', {
    token: oldToken,
    body: { currentPassword: PASSWORD, newPassword: nextPassword },
  });
  assert.equal(changeRes.status, 200);
  const newToken = (changeRes.body.data as { token?: string }).token;
  assert.ok(newToken, 'PATCH /auth/password should return a fresh access token');
  const newCookie = extractRefreshCookie(changeRes.cookies);
  assert.notEqual(newCookie, oldCookie);

  assert.equal((await api('POST', '/api/auth/refresh', { cookie: oldCookie })).status, 401);
  assert.equal((await api('POST', '/api/auth/refresh', { cookie: newCookie })).status, 200);
});

test('forgot-password returns 503 EMAIL_SERVICE_UNAVAILABLE and cleans up token when email fails', async () => {
  const { env } = await import('../../config/env.js');
  const { PasswordResetTokenModel } = await import('../../models/PasswordResetToken.js');
  const { UserModel } = await import('../../models/User.js');

  const mutableEnv = env as { nodeEnv: string; resendApiKey: string };
  const origNodeEnv = mutableEnv.nodeEnv;
  const origApiKey = mutableEnv.resendApiKey;
  const origFetch = globalThis.fetch;

  const user = await UserModel.findOne({ email: 'wave0@test.dev' }).exec();
  assert.ok(user);
  await PasswordResetTokenModel.deleteMany({ userId: user._id }).exec();

  try {
    // 1) Missing RESEND_API_KEY in production -> 503 EMAIL_SERVICE_UNAVAILABLE
    mutableEnv.nodeEnv = 'production';
    mutableEnv.resendApiKey = '';
    const unconfigured = await api('POST', '/api/auth/forgot-password', {
      body: { email: 'wave0@test.dev' },
    });
    assert.equal(unconfigured.status, 503);
    assert.equal(errorCode(unconfigured.body), 'EMAIL_SERVICE_UNAVAILABLE');
    assert.equal(
      await PasswordResetTokenModel.countDocuments({ userId: user._id, usedAt: null }).exec(),
      0,
    );

    // 2) Resend API failure -> 503 and cleans up the newly created token
    mutableEnv.resendApiKey = 're_test_key';
    globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      if (String(input).startsWith('https://api.resend.com/')) {
        return new Response('upstream error', { status: 500 });
      }
      return origFetch(input, init);
    }) as typeof fetch;

    const failedDelivery = await api('POST', '/api/auth/forgot-password', {
      body: { email: 'wave0@test.dev' },
    });
    assert.equal(failedDelivery.status, 503);
    assert.equal(errorCode(failedDelivery.body), 'EMAIL_SERVICE_UNAVAILABLE');
    assert.equal(
      await PasswordResetTokenModel.countDocuments({ userId: user._id, usedAt: null }).exec(),
      0,
      'undelivered reset token should be cleaned up on sendEmail failure',
    );
  } finally {
    mutableEnv.nodeEnv = origNodeEnv;
    mutableEnv.resendApiKey = origApiKey;
    globalThis.fetch = origFetch;
  }
});
