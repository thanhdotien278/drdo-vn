import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import {
  applyThemeToDocument,
  DEFAULT_THEME_ID,
  isShopThemeId,
  readCachedTheme,
  THEME_STORAGE_KEY,
} from './themes';

const store = new Map<string, string>();
const dataset: Record<string, string | undefined> = {};

(globalThis as { window?: unknown }).window = {
  localStorage: {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  },
};

(globalThis as { document?: unknown }).document = {
  documentElement: {
    dataset,
  },
};

beforeEach(() => {
  store.clear();
  delete dataset.theme;
});

test('isShopThemeId validates known themes and readCachedTheme falls back safely', () => {
  assert.equal(isShopThemeId('botanical'), true);
  assert.equal(isShopThemeId('midnight-luxe'), true);
  assert.equal(isShopThemeId('neon-invalid'), false);
  assert.equal(isShopThemeId(null), false);

  assert.equal(readCachedTheme(), DEFAULT_THEME_ID);
  store.set(THEME_STORAGE_KEY, 'unknown-theme');
  assert.equal(readCachedTheme(), DEFAULT_THEME_ID);

  store.set(THEME_STORAGE_KEY, 'rose-clay');
  assert.equal(readCachedTheme(), 'rose-clay');
});

test('applyThemeToDocument updates dataset.theme and respects persistCache', () => {
  applyThemeToDocument('rose-clay');
  assert.equal(dataset.theme, 'rose-clay');
  assert.equal(store.get(THEME_STORAGE_KEY), 'rose-clay');

  applyThemeToDocument('midnight-luxe', { persistCache: false });
  assert.equal(dataset.theme, 'midnight-luxe');
  assert.equal(store.get(THEME_STORAGE_KEY), 'rose-clay');

  applyThemeToDocument('botanical');
  assert.equal(dataset.theme, undefined);
  assert.equal(store.get(THEME_STORAGE_KEY), 'botanical');
});
