import assert from 'node:assert/strict';
import test from 'node:test';
import type { NextFunction, Request, Response } from 'express';
import { DEV_DEFAULT_JWT_SECRET, resolveJwtSecret } from '../config/env.js';
import { ApiError } from '../utils/apiError.js';
import { formatSafeError, redactSensitiveText } from '../utils/logSanitizer.js';
import { errorHandler } from './errorHandler.js';

function createMockResponse() {
  const state: { statusCode: number; body: unknown } = { statusCode: 200, body: null };
  const res = {
    status(code: number) {
      state.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      state.body = payload;
      return this;
    },
  } as unknown as Response;
  return { res, state };
}

test('resolveJwtSecret: fail-fast in production when missing, default, or too short', () => {
  assert.throws(() => resolveJwtSecret('production', undefined), /JWT_SECRET/);
  assert.throws(() => resolveJwtSecret('production', ''), /JWT_SECRET/);
  assert.throws(() => resolveJwtSecret('production', DEV_DEFAULT_JWT_SECRET), /JWT_SECRET/);
  assert.throws(() => resolveJwtSecret('production', 'short-secret'), /JWT_SECRET/);

  const strongSecret = '0123456789abcdef0123456789abcdef';
  assert.equal(resolveJwtSecret('production', strongSecret), strongSecret);
  assert.equal(resolveJwtSecret('development', undefined), DEV_DEFAULT_JWT_SECRET);
});

test('redactSensitiveText & formatSafeError: redact Mongo URI, JWT, Bearer, Telegram token, and PII', () => {
  const raw =
    'Mongo failed mongodb+srv://admin:superpass@cluster0.mongodb.net/drdo ' +
    'Authorization: Bearer my-secret-token ' +
    'jwt=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.signature_part ' +
    'https://api.telegram.org/bot123456:ABC-DEF_123/sendMessage ' +
    'email=khachhang@example.com phone=0912345678 ' +
    '{"password":"my-password-123"}';

  const sanitized = redactSensitiveText(raw);
  assert.equal(sanitized.includes('superpass'), false);
  assert.equal(sanitized.includes('my-secret-token'), false);
  assert.equal(sanitized.includes('signature_part'), false);
  assert.equal(sanitized.includes('ABC-DEF_123'), false);
  assert.equal(sanitized.includes('khachhang@example.com'), false);
  assert.equal(sanitized.includes('0912345678'), false);
  assert.equal(sanitized.includes('my-password-123'), false);

  const formatted = formatSafeError(new Error(raw));
  assert.match(formatted, /^Error: /);
  assert.equal(formatted.includes('superpass'), false);
  assert.equal(formatted.includes('khachhang@example.com'), false);

  // Edge cases: raw Telegram token without `bot` prefix & long numeric IDs containing 09...
  const edge = redactSensitiveText('token=123456789:AAH_abcdefghijklmnopqrstuvwxyz orderRef=990912345678');
  assert.equal(edge.includes('AAH_abcdefghijklmnopqrstuvwxyz'), false);
  assert.equal(edge.includes('990912345678'), true);
});

test('errorHandler: logs sanitized error for unexpected errors and returns 500', () => {
  const originalConsoleError = console.error;
  const logged: unknown[][] = [];
  console.error = (...args: unknown[]) => {
    logged.push(args);
  };

  try {
    const { res, state } = createMockResponse();
    const sensitiveErr = new Error(
      'connect mongodb+srv://dbuser:secretpw@atlas.example.net/drdo failed for 0987654321',
    );
    errorHandler(sensitiveErr, {} as Request, res, (() => undefined) as NextFunction);

    assert.equal(state.statusCode, 500);
    assert.deepEqual(state.body, {
      error: { code: 'INTERNAL_ERROR', message: 'Đã xảy ra lỗi hệ thống' },
    });
    assert.equal(logged.length, 1);
    const logLine = logged[0].map(String).join(' ');
    assert.equal(logLine.includes('secretpw'), false);
    assert.equal(logLine.includes('0987654321'), false);

    const { res: apiRes, state: apiState } = createMockResponse();
    errorHandler(new ApiError(400, 'BAD_INPUT', 'Dữ liệu không hợp lệ'), {} as Request, apiRes, (() => undefined) as NextFunction);
    assert.equal(apiState.statusCode, 400);
  } finally {
    console.error = originalConsoleError;
  }
});
