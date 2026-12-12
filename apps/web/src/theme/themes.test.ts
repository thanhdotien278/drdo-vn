import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import {
  applyThemeToDocument,
  DEFAULT_THEME_ID,
  getShopThemeMeta,
  isShopThemeId,
  readCachedTheme,
  THEME_STORAGE_KEY,
} from './themes';

const store = new Map<string, string>();
const dataset: Record<string, string | undefined> = {};
const faviconLink = { rel: 'icon', type: 'image/png', href: '' };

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
  querySelector: (selector: string) => (selector === 'link[rel="icon"]' ? faviconLink : null),
};

beforeEach(() => {
  store.clear();
  delete dataset.theme;
  faviconLink.href = '';
});

test('isShopThemeId validates 3 logo themes and readCachedTheme falls back safely on legacy values', () => {
  assert.equal(isShopThemeId('botanical-editorial'), true);
  assert.equal(isShopThemeId('minimal-apothecary'), true);
  assert.equal(isShopThemeId('botanical-emblem'), true);
  assert.equal(isShopThemeId('rose-clay'), false);
  assert.equal(isShopThemeId('botanical'), false);
  assert.equal(isShopThemeId(null), false);

  assert.equal(readCachedTheme(), DEFAULT_THEME_ID);
  store.set(THEME_STORAGE_KEY, 'rose-clay');
  assert.equal(readCachedTheme(), DEFAULT_THEME_ID);

  store.set(THEME_STORAGE_KEY, 'minimal-apothecary');
  assert.equal(readCachedTheme(), 'minimal-apothecary');
});

test('applyThemeToDocument updates dataset.theme, favicon href, and respects persistCache', () => {
  applyThemeToDocument('minimal-apothecary');
  assert.equal(dataset.theme, 'minimal-apothecary');
  assert.equal(store.get(THEME_STORAGE_KEY), 'minimal-apothecary');
  assert.equal(faviconLink.href, getShopThemeMeta('minimal-apothecary').logoMark);

  applyThemeToDocument('botanical-emblem', { persistCache: false });
  assert.equal(dataset.theme, 'botanical-emblem');
  assert.equal(store.get(THEME_STORAGE_KEY), 'minimal-apothecary');
  assert.equal(faviconLink.href, getShopThemeMeta('botanical-emblem').logoMark);

  applyThemeToDocument('botanical-editorial');
  assert.equal(dataset.theme, undefined);
  assert.equal(store.get(THEME_STORAGE_KEY), 'botanical-editorial');
  assert.equal(faviconLink.href, getShopThemeMeta('botanical-editorial').logoMark);
});
