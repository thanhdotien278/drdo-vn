import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { createElement as h, type ReactElement } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { MemoryRouter } from 'react-router-dom';
import { clearAuthToken, getAuthToken } from '../api/client';
import { AuthProvider, useAuth } from '../auth/AuthContext';
import { ProductReviews } from '../components/ProductReviews';
import { CartPage } from '../pages/CartPage';
import { CheckoutPage } from '../pages/CheckoutPage';
import { LoginPage } from '../pages/LoginPage';
import { RegisterPage } from '../pages/RegisterPage';
import { formatVnd } from '../utils/format';
import { WishlistProvider, useWishlist } from '../wishlist/WishlistContext';
import { CartProvider, useCart } from './CartContext';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: ReactTestRenderer;
let auth: ReturnType<typeof useAuth>;
let cart: ReturnType<typeof useCart>;
let wishlist: ReturnType<typeof useWishlist>;
const ok = (data: unknown) => Response.json({ data });
const session = (id: string, role = 'customer') => ok({ token: id, user: { id, roles: [role] } });
const serverCart = (qty: number) => ({ itemCount: qty, items: [{ id: 'p', qty, lineTotal: qty * 1000 }] });
const credentials = { email: 'a@example.com', password: 'password' };
const event = { preventDefault() {} };

function Probe() {
  auth = useAuth();
  cart = useCart();
  wishlist = useWishlist();
  return null;
}

async function mount(page: ReactElement | null, respond: (path: string, body: string) => Response | Promise<Response>) {
  let guest = JSON.stringify([{ product: { id: 'p', variantId: 'p', effectivePrice: 1000 }, qty: 1 }]);
  const localStorage = {
    getItem: () => guest,
    removeItem: () => { guest = ''; },
    setItem: (_key: string, value: string) => { guest = value; },
  };
  Object.assign(globalThis, { window: { location: { origin: 'http://localhost' }, localStorage } });
  globalThis.fetch = async (url, init) => respond(String(url).split('/api')[1], String(init?.body));
  await act(async () => {
    const content = h(WishlistProvider, null, h(Probe), page);
    const tree = h(MemoryRouter, null, h(AuthProvider, null, h(CartProvider, null, content)));
    // Match createRoot batching so login can finish before the provider effect runs.
    const options = { unstable_isConcurrent: true, createNodeMock: () => null };
    root = create(tree, options);
  });
}

afterEach(() => {
  act(() => root.unmount());
  clearAuthToken();
});

for (const Page of [LoginPage, RegisterPage]) {
  test('FE-01 ' + Page.name + ' merges once then displays the server cart', async () => {
    const requests: string[] = [];
    let merged!: () => void;
    const pending = new Promise<Response>((resolve) => { merged = () => resolve(ok(serverCart(4))); });
    await mount(h(Page), (path) => {
      if (path === '/auth/refresh') return new Response(null, { status: 401 });
      if (path.startsWith('/auth/')) return session('a');
      if (path === '/wishlist') return ok([]);
      requests.push(path);
      return path === '/cart/items' ? pending : ok(serverCart(4));
    });
    await act(async () => { void root.root.findByType('form').props.onSubmit(event); });
    await act(async () => merged());
    assert.deepEqual(requests, ['/cart/items', '/cart']);
    assert.equal(cart.itemCount, 4);
  });
}

for (const action of ['login', 'register', 'logout'] as const) {
  test('FE-02 stale startup refresh after ' + action, async () => {
    let finish!: (response: Response) => void;
    const pending = new Promise<Response>((resolve) => { finish = resolve; });
    await mount(null, (path) => path === '/auth/refresh' ? pending :
      path.startsWith('/auth/') ? session('b') : path === '/cart' ? ok(serverCart(2)) : ok([]));
    await act(async () => { await auth[action]({ ...credentials, fullName: 'B' }); });
    await act(async () => { finish(action === 'login' ? new Response(null, { status: 401 }) : session('a')); });
    const expected = action === 'logout' ? null : 'b';
    assert.equal(auth.user?.id ?? null, expected);
    assert.equal(getAuthToken(), expected);
    assert.equal(auth.status, 'ready');
  });
}

test('FE-04 delayed cart, wishlist and private review cannot overwrite another customer', async () => {
  const pending: (() => void)[] = [];
  await mount(h(ProductReviews, { productId: 'p' }), (path) => {
    if (path === '/auth/refresh') return session('a');
    if (path === '/auth/login') return session('b');
    if (path === '/auth/logout' || path === '/cart/items' || path.includes('?')) return ok([]);
    const id = getAuthToken();
    const data = path === '/cart' ? serverCart(id === 'a' ? 1 : 2) :
      path === '/wishlist' ? [{ product: { id } }] : { review: { comment: 'private-' + id, rating: 4 } };
    return id === 'a' ? new Promise<Response>((resolve) => pending.push(() => resolve(ok(data)))) : ok(data);
  });
  assert.equal(pending.length, 3);
  await act(async () => { await auth.login(credentials); });
  await act(async () => pending.forEach((finish) => finish()));
  assert.equal(cart.itemCount, 2);
  assert.ok(wishlist.has('b'));
  assert.match(JSON.stringify(root.toJSON()), /private-b/);
  await act(async () => auth.logout());
  assert.equal(wishlist.count, 0);
  assert.equal(cart.itemCount, 0);
  assert.doesNotMatch(JSON.stringify(root.toJSON()), /private-b/);
});

test('FE-04 logout ignores late customer loads and mutation callbacks', async () => {
  const pending: (() => void)[] = [];
  await mount(null, (path) => {
    if (path === '/auth/refresh') return session('a');
    if (path === '/cart/items' || path === '/auth/logout') return ok([]);
    const data = path === '/cart' ? serverCart(3) : [{ product: { id: 'a' } }];
    return new Promise<Response>((resolve) => pending.push(() => resolve(ok(data))));
  });
  assert.equal(pending.length, 2);
  const { setCart } = cart;
  const { setItems } = wishlist;
  await act(async () => auth.logout());
  await act(async () => {
    pending.forEach((finish) => finish());
    setCart({ ...cart.cart!, itemCount: 3 });
    setItems([]);
  });
  assert.equal(cart.itemCount, 0);
  assert.equal(wishlist.items, null);
});

for (const role of ['admin', 'employee']) {
  test('FE-04 no guest cart or controls for ' + role, async () => {
    await mount(h(CartPage), () => session('s', role));
    assert.equal(cart.cart, null);
    assert.match(JSON.stringify(root.toJSON()), /Không có quyền truy cập/);
  });
}

async function checkout() {
  const orders: string[] = [];
  const previews: string[] = [];
  await mount(h(CheckoutPage), (path, body) => {
    if (path === '/auth/refresh') return session('a');
    if (path === '/cart') return ok(serverCart(1));
    if (path === '/orders') {
      orders.push(body);
      return ok({ orderNo: 'one' });
    }
    if (path === '/orders/preview') {
      previews.push(body);
      const { couponCode, pointsToRedeem } = JSON.parse(body);
      return ok({
        totals: { grandTotal: couponCode ? 900 : 1000, couponRef: couponCode && { code: couponCode } },
        loyalty: { balance: 500, maxRedeemablePoints: 500, pointsToRedeem },
      });
    }
    return ok([]);
  });
  return { orders, previews };
}

test('FE-10 Enter applies only the selected discount and synchronous submits create one order', async () => {
  const { previews, orders } = await checkout();
  for (const [id, value] of [['coupon-code', 'SAVE'], ['points-to-redeem', '100']]) {
    const input = root.root.findByProps({ id });
    act(() => input.props.onChange({ target: { value } }));
    let prevented = false;
    await act(async () => input.props.onKeyDown({ key: 'Enter', preventDefault: () => { prevented = true; } }));
    assert.ok(prevented);
    assert.ok(previews.at(-1)?.includes(value));
  }
  assert.equal(orders.length, 0);
  const submit = root.root.findByType('form').props.onSubmit;
  await act(async () => { await Promise.all([submit(event), submit(event)]); });
  assert.equal(orders.length, 1);
});

test('FE-11 drawer quantity change replaces the discounted preview', async () => {
  const { previews } = await checkout();
  act(() => root.root.findByProps({ id: 'coupon-code' }).props.onChange({ target: { value: 'SAVE' } }));
  await act(async () => root.root.findAllByType('button').find((b) => b.children.includes('Áp dụng mã'))!.props.onClick());
  const total = () => root.root.findAllByType('dd').at(-1)?.children[0];
  assert.equal(total(), formatVnd(900));
  await act(async () => cart.setCart({ ...cart.cart!, items: [{ ...cart.cart!.items[0], qty: 2 }] }));
  assert.equal(total(), formatVnd(1000));
  assert.deepEqual(JSON.parse(previews.at(-1)!), {});
  assert.equal(root.root.findByProps({ id: 'coupon-code' }).props.value, '');
});

test('BE-09 checkout retries reuse the request key until the cart changes', async (t) => {
  await checkout();
  const keys: (string | null)[] = [];
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  globalThis.fetch = async (url, init) => {
    if (!String(url).endsWith('/orders')) return original(url, init);
    keys.push(new Headers(init?.headers).get('Idempotency-Key'));
    return new Response(null, { status: 503 });
  };
  const submit = () => act(async () => root.root.findByType('form').props.onSubmit(event));
  await submit();
  await submit();
  assert.ok(keys[0]);
  assert.equal(keys[1], keys[0]);
  await act(async () => cart.setCart({ ...cart.cart!, items: [{ ...cart.cart!.items[0], qty: 2 }] }));
  await submit();
  assert.ok(keys[2]);
  assert.notEqual(keys[2], keys[0]);
});
