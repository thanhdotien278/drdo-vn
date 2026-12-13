import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseProductParams } from './ProductListPage';

const parse = (query: string) => parseProductParams(new URLSearchParams(query));

test('invalid catalog params fall back without dropping valid filters', () => {
  for (const page of ['abc', '0', '-1', '1.5', 'Infinity', '9007199254740992']) {
    assert.equal(parse('page=' + page).page, 1);
  }
  assert.deepEqual(parse('sort=no&availability=yes&minPrice=-1&maxPrice=abc'), parse(''));
  assert.deepEqual(parse('minPrice=200&maxPrice=100'), parse(''));
  assert.deepEqual(parse('minPrice=Infinity&maxPrice=100'), parse('maxPrice=100'));
  assert.equal(parse('q=' + 'a'.repeat(121)).keyword.length, 120);
  assert.equal(parse('brand=' + 'a,'.repeat(21)).selectedBrands.length, 20);
});

test('valid catalog params preserve zero prices, sorting and availability', () => {
  assert.deepEqual(parse('page=3&sort=popular&availability=in_stock&minPrice=0&maxPrice=99&category=a,b'), {
    page: 3, sort: 'popular', availability: 'in_stock', minPrice: '0', maxPrice: '99',
    selectedCategories: ['a', 'b'], selectedBrands: [], selectedSkinTypes: [], keyword: '',
  });
});
