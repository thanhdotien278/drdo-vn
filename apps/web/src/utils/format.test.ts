import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatRating, formatVnd } from './format';
import { formatDateTime } from './labels';

test('invalid timestamps and non-finite numbers have display fallbacks', () => {
  assert.equal(formatDateTime('invalid'), '—');
  for (const value of [NaN, Infinity, -Infinity]) {
    assert.equal(formatVnd(value), formatVnd(0));
    assert.equal(formatRating(value), '0,0');
  }
});
