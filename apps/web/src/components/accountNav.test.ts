import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ACCOUNT_NAV_ITEMS, LogoutIcon } from './accountNav';
import { shouldSkipOrderPreview } from '../pages/CheckoutPage';

test('account navigation icons default to explicit 16x16 size with shrink-0', () => {
  const icons = [...ACCOUNT_NAV_ITEMS.map((item) => item.Icon), LogoutIcon];
  for (const Icon of icons) {
    const element = Icon({});
    assert.equal(element.type, 'svg');
    assert.equal(element.props.width, 16);
    assert.equal(element.props.height, 16);
    assert.match(String(element.props.className), /\bh-4\b/);
    assert.match(String(element.props.className), /\bw-4\b/);
    assert.match(String(element.props.className), /\bshrink-0\b/);
  }
});

test('account navigation icons keep caller size classes without duplicating h-4/w-4', () => {
  const element = LogoutIcon({ className: 'h-5 w-5 text-danger' });
  assert.equal(element.props.className, 'h-5 w-5 text-danger');
});

test('shouldSkipOrderPreview skips customer preview when cart is missing or empty', () => {
  const base = {
    authStatus: 'authenticated',
    cartStatus: 'ready',
    isStaffBlocked: false,
    isGuest: false,
    isCustomer: true,
    guestItemCount: 0,
  };

  assert.equal(shouldSkipOrderPreview({ ...base, cart: null }), true);
  assert.equal(shouldSkipOrderPreview({ ...base, cart: { items: [] } }), true);
  assert.equal(shouldSkipOrderPreview({ ...base, cart: { items: [{ id: '1' }] } }), false);
  assert.equal(
    shouldSkipOrderPreview({ ...base, cartStatus: 'loading', cart: { items: [{ id: '1' }] } }),
    true,
  );
  assert.equal(
    shouldSkipOrderPreview({
      ...base,
      isCustomer: false,
      isGuest: true,
      guestItemCount: 0,
      cart: null,
    }),
    true,
  );
  assert.equal(
    shouldSkipOrderPreview({
      ...base,
      isCustomer: false,
      isGuest: true,
      guestItemCount: 2,
      cart: null,
    }),
    false,
  );
});
