import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { createElement as h, type ReactElement } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { ToastProvider } from '../../components/ui';
import { AdminBannersPage } from './AdminBannersPage';
import { AdminLayout } from './AdminLayout';
import { AdminProductFormPage } from './AdminProductFormPage';
import { AdminProductsPage } from './AdminProductsPage';
import { AdminPromotionsPage } from './AdminPromotionsPage';

const originalFetch = globalThis.fetch;
Object.assign(globalThis, {
  window: { location: { origin: 'http://localhost' } },
  document: { addEventListener() {}, removeEventListener() {} },
});
let tree: ReactTestRenderer;
afterEach(() => {
  act(() => tree?.unmount());
  globalThis.fetch = originalFetch;
});

async function mount(element: ReactElement) {
  const router = createMemoryRouter([
    { path: '/:id/edit', element },
    { path: '/new', element },
  ], { initialEntries: ['/a/edit'] });
  await act(async () => {
    tree = create(h(ToastProvider, null, h(RouterProvider, { router })));
  });
  return router;
}

function button(label: string, index = 0) {
  const match = tree.root.findAllByType('button').filter((b) => b.children.join('') === label)[index];
  assert.ok(match, label);
  return match;
}

async function click(label: string) {
  await act(async () => { button(label).props.onClick(); });
}

const product = { id: 'a', name: 'Serum', sku: 'A', isActive: true, effectivePrice: 100 };
const list = (data: unknown[]) => Response.json({ data, meta: { page: 1, totalPages: 1 } });

test('FE-24/29: deleting an image preserves the draft and flags the old URL, new clears it', async () => {
  const item = {
    ...product, benefits: [], skinTypes: [], images: [{ url: '/old.webp' }, { url: '/keep.webp' }],
    variants: [{ label: 'Mini', sku: 'M', imageUrl: '/old.webp', price: 100, salePrice: null }],
  };
  globalThis.fetch = async (url, init) => {
    if (init?.method === 'DELETE') return Response.json({ data: { ...item, images: item.images.slice(1) } });
    return String(url).endsWith('/products/a') ? Response.json({ data: item }) : list([]);
  };
  const router = await mount(h(AdminProductFormPage));
  const name = () => tree.root.findByProps({ id: 'p-name' });
  assert.equal(name().props.value, 'Serum');
  act(() => name().props.onChange({ target: { value: 'Draft' } }));
  await click('Xóa');
  await click('Xóa ảnh');
  assert.equal(name().props.value, 'Draft');
  const fallback = tree.root.findAllByType('option').find((o) => o.props.value === '/old.webp');
  assert.match(fallback?.children.join('') ?? '', /Ảnh không còn/);
  await act(async () => { await router.navigate('/new'); });
  assert.equal(name().props.value, '');
});

test('FE-25: empty second page returns to the last available page', async () => {
  const pages: number[] = [];
  globalThis.fetch = async (url) => {
    const page = Number(new URL(String(url)).searchParams.get('page'));
    pages.push(page);
    return Response.json({ data: page === 1 ? [product] : [],
      meta: { page, totalPages: pages.length === 1 ? 2 : 1, hasNextPage: page === 1 } });
  };
  await mount(h(AdminProductsPage));
  await click('Sau');
  assert.deepEqual(pages, [1, 2, 1]);
  assert.ok(button('Ngừng bán'));
});

test('FE-26: failed deletion stays in the dialog and clears on reopen', async () => {
  globalThis.fetch = async (_, init) => init?.method === 'DELETE'
    ? Response.json({ error: { message: 'Conflict' } }, { status: 409 }) : list([product]);
  await mount(h(AdminProductsPage));
  await click('Xóa');
  await click('Xóa sản phẩm');
  const dialog = () => tree.root.findByProps({ role: 'dialog' });
  assert.equal(dialog().findByProps({ role: 'alert' }).children.join(''), 'Conflict');
  await click('Hủy');
  await click('Xóa');
  assert.equal(tree.root.findAllByProps({ role: 'alert' }).length, 0);
});

test('FE-27: switching banner resets file input and deleting the edited banner closes the form', async () => {
  globalThis.fetch = async () => list([{ id: 'a', title: 'Hero', displayOrder: 1 }]);
  await mount(h(AdminBannersPage));
  await click('Sửa');
  const file = () => tree.root.findByProps({ id: 'banner-image' });
  const old = file();
  await click('Thêm banner');
  assert.notEqual(file(), old);
  await click('Sửa');
  await click('Xóa');
  await click('Xóa banner');
  assert.equal(tree.root.findAllByProps({ id: 'banner-image' }).length, 0);
});

test('FE-28: deleted scope entries appear only as referenced IDs', async () => {
  globalThis.fetch = async (url) => {
    const kind = new URL(String(url)).pathname.split('/').pop();
    if (kind === 'promotions') return list([{ id: 'promo', name: 'Sale', tierCodes: [],
      categoryIds: ['categories-old'], brandIds: ['brands-old'], productIds: ['products-old'],
      discountType: 'percentage', discountValue: 10, minOrderTotal: 0 }]);
    if (!['categories', 'brands', 'products'].includes(kind!)) return list([]);
    return list([product, { ...product, id: kind + '-old', name: 'Deleted', isDeleted: true }]);
  };
  await mount(h(AdminPromotionsPage));
  await click('Thêm chương trình');
  const content = () => JSON.stringify(tree.toJSON());
  assert.doesNotMatch(content(), /Deleted|-old/);
  assert.equal(content().match(/Serum/g)?.length, 3);
  await click('Hủy');
  await click('Sửa');
  assert.doesNotMatch(content(), /Deleted/);
  for (const kind of ['categories', 'brands', 'products']) assert.ok(content().includes(kind + '-old'));
});

test('FE-31: admin navigation limits desktop height and scrolls', async () => {
  await mount(h(AdminLayout));
  const classes = tree.root.findByType('nav').props.className;
  assert.ok(classes.includes('lg:max-h-[calc(100vh-104px)]'));
  assert.ok(classes.includes('lg:overflow-y-auto'));
});

test('FE-32: duplicate toggles are ignored and finishing one row leaves the other locked', async () => {
  const finish: Array<() => void> = [];
  globalThis.fetch = async (_, init) => init?.method === 'PATCH'
    ? new Promise((resolve) => finish.push(() => resolve(Response.json({ data: {} }))))
    : list([product, { ...product, id: 'b' }]);
  await mount(h(AdminProductsPage));
  const toggle = (index: number) => button('Ngừng bán', index).props;
  act(() => {
    toggle(0).onClick();
    toggle(0).onClick();
    toggle(1).onClick();
  });
  assert.equal(finish.length, 2);
  await act(async () => { finish[0](); });
  assert.equal(toggle(0).disabled, false);
  assert.equal(toggle(1).disabled, true);
  await act(async () => { finish[1](); });
  assert.equal(toggle(1).disabled, false);
});
