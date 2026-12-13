import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildVietQrUrl } from './vietqr.js';

test('buildVietQrUrl builds dynamic Napas VietQR image URL', () => {
  const url = buildVietQrUrl({
    bankCode: 'VCB',
    accountNumber: '0123456789',
    accountName: 'NGUYEN VAN A',
    amount: 350000,
    orderNo: 'DRD-20261212-0001',
  });

  assert.ok(url);
  const parsed = new URL(url);
  assert.equal(parsed.origin, 'https://img.vietqr.io');
  assert.equal(parsed.pathname, '/image/VCB-0123456789-compact2.png');
  assert.equal(parsed.searchParams.get('amount'), '350000');
  assert.equal(parsed.searchParams.get('addInfo'), 'DRD-20261212-0001');
  assert.equal(parsed.searchParams.get('accountName'), 'NGUYEN VAN A');
});

test('buildVietQrUrl returns null when bankCode or accountNumber is missing', () => {
  assert.equal(
    buildVietQrUrl({
      bankCode: '   ',
      accountNumber: '0123456789',
      amount: 100000,
      orderNo: 'DRD-20261212-0001',
    }),
    null,
  );
  assert.equal(
    buildVietQrUrl({
      bankCode: 'MB',
      accountNumber: '',
      amount: 100000,
      orderNo: 'DRD-20261212-0001',
    }),
    null,
  );
});

test('buildVietQrUrl rounds amount and omits accountName when blank', () => {
  const url = buildVietQrUrl({
    bankCode: 'ACB',
    accountNumber: '99887766',
    accountName: '   ',
    amount: 199999.6,
    orderNo: 'DRD-20261212-0002',
    template: 'compact',
  });

  assert.ok(url);
  const parsed = new URL(url);
  assert.equal(parsed.pathname, '/image/ACB-99887766-compact.png');
  assert.equal(parsed.searchParams.get('amount'), '200000');
  assert.equal(parsed.searchParams.get('addInfo'), 'DRD-20261212-0002');
  assert.equal(parsed.searchParams.has('accountName'), false);
});

test('buildVietQrUrl omits amount when <= 0', () => {
  const url = buildVietQrUrl({
    bankCode: 'VCB',
    accountNumber: '0123456789',
    amount: 0,
    orderNo: 'DRD-20261212-0003',
  });
  assert.ok(url);
  const parsed = new URL(url);
  assert.equal(parsed.searchParams.has('amount'), false);
  assert.equal(parsed.searchParams.get('addInfo'), 'DRD-20261212-0003');
});

test('VietQR removes separators and omits non-finite amounts', () => {
  const params = { bankCode: 'V-C B', accountNumber: '01-23 45', amount: Infinity, orderNo: '' };
  assert.equal(buildVietQrUrl(params), 'https://img.vietqr.io/image/VCB-012345-compact2.png');
  assert.equal(buildVietQrUrl({ ...params, accountNumber: '- -' }), null);
});
