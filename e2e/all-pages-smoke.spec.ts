import { expect, test, type Page } from '@playwright/test';
import { attachErrorListeners, loginViaUi } from './helpers';

interface SeedIds {
  productId: string;
  productSlug: string;
  customerOrderNo: string;
  anyOrderNo: string;
  customerId: string;
}

interface VisitOptions {
  expectNotFound?: boolean;
  expectForbidden?: boolean;
  expectedPathPrefix?: string;
}

const BRAND_ASSETS = [
  '/brand/proposals/01-botanical-editorial/logo.png',
  '/brand/proposals/01-botanical-editorial/logo-dark.png',
  '/brand/proposals/01-botanical-editorial/logo-mark.png',
  '/brand/ui-kit/logo-halo.svg',
  '/brand/ui-kit/sidebar-silk.webp',
];

async function fetchSeedIds(page: Page): Promise<SeedIds> {
  const prodRes = await page.request.get('/api/products?limit=1');
  expect(prodRes.ok()).toBe(true);
  const products = ((await prodRes.json()).data as Array<{ id: string; slug: string }>) ?? [];
  expect(products.length).toBeGreaterThan(0);

  const custLogin = await page.request.post('/api/auth/login', {
    data: { email: 'customer@drdo.vn', password: 'Customer123!' },
  });
  expect(custLogin.ok()).toBe(true);
  const custToken = ((await custLogin.json()).data as { token: string }).token;
  const custOrdersRes = await page.request.get('/api/orders?page=1&limit=1', {
    headers: { Authorization: `Bearer ${custToken}` },
  });
  expect(custOrdersRes.ok()).toBe(true);
  const custOrders = ((await custOrdersRes.json()).data as Array<{ orderNo: string }>) ?? [];
  expect(custOrders.length).toBeGreaterThan(0);

  const adminLogin = await page.request.post('/api/auth/login', {
    data: { email: 'admin@drdo.vn', password: 'Admin123!' },
  });
  expect(adminLogin.ok()).toBe(true);
  const adminToken = ((await adminLogin.json()).data as { token: string }).token;

  const [adminOrdersRes, adminCustomersRes] = await Promise.all([
    page.request.get('/api/admin/orders?page=1&limit=1', {
      headers: { Authorization: `Bearer ${adminToken}` },
    }),
    page.request.get('/api/admin/customers?page=1&limit=1', {
      headers: { Authorization: `Bearer ${adminToken}` },
    }),
  ]);
  expect(adminOrdersRes.ok()).toBe(true);
  expect(adminCustomersRes.ok()).toBe(true);

  const adminOrders = ((await adminOrdersRes.json()).data as Array<{ orderNo: string }>) ?? [];
  const adminCustomers = ((await adminCustomersRes.json()).data as Array<{ id: string }>) ?? [];
  expect(adminOrders.length).toBeGreaterThan(0);
  expect(adminCustomers.length).toBeGreaterThan(0);

  await page.context().clearCookies();

  return {
    productId: products[0]!.id,
    productSlug: products[0]!.slug,
    customerOrderNo: custOrders[0]!.orderNo,
    anyOrderNo: adminOrders[0]!.orderNo,
    customerId: adminCustomers[0]!.id,
  };
}

async function clearSession(page: Page): Promise<void> {
  await page.context().clearCookies();
  await page.evaluate(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
}

async function visitAndVerify(
  page: Page,
  url: string,
  failedResponses: string[],
  options: VisitOptions = {},
): Promise<void> {
  const beforeCount = failedResponses.length;
  await page.goto(url, { waitUntil: 'networkidle' });

  const main = page.locator('#main-content');
  await expect(main).toBeVisible();

  await expect
    .poll(
      async () => {
        const text = await main.innerText();
        return !text.includes('Đang tải…') && text.trim().length > 0;
      },
      { timeout: 10_000, message: `Timed out waiting for ${url} to finish loading` },
    )
    .toBe(true);

  if (options.expectedPathPrefix) {
    expect(new URL(page.url()).pathname.startsWith(options.expectedPathPrefix)).toBe(true);
  }

  const bodyText = await main.innerText();
  if (options.expectNotFound) {
    expect(bodyText).toContain('Không tìm thấy trang');
  } else {
    expect(bodyText, `Unexpected 404 on ${url}`).not.toContain('Không tìm thấy trang');
  }

  if (options.expectForbidden) {
    expect(bodyText).toContain('Không có quyền truy cập');
  } else {
    expect(bodyText, `Unexpected 403 on ${url}`).not.toContain('Không có quyền truy cập');
  }

  await expect
    .poll(
      async () => {
        return page.evaluate(() => {
          const problems: string[] = [];
          for (const img of document.querySelectorAll('img')) {
            const rect = img.getBoundingClientRect();
            if (rect.width === 0 || rect.height === 0) continue;
            const src = img.getAttribute('src') ?? '';
            if (src.includes('design-system') || src.includes('mockup')) {
              problems.push(`Legacy brand path on image: ${src}`);
            }
            if (img.loading === 'lazy' && !img.complete) continue;
            if (!img.complete || img.naturalWidth === 0) {
              problems.push(`Broken image (${src})`);
            }
          }
          return problems;
        });
      },
      { timeout: 10_000, message: `Image issues on ${url}` },
    )
    .toEqual([]);
  expect(failedResponses.slice(beforeCount), `HTTP >= 400 on ${url}`).toEqual([]);
}

test.describe('All Pages & Brand Assets Smoke Across All User Roles', () => {
  test('Brand assets, SEO endpoints, and every route for Guest, Blocked, Customer, Employee, and Admin', async ({
    page,
    isMobile,
  }) => {
    const errors = attachErrorListeners(page, { allowStatuses: [403] });
    const failedResponses: string[] = [];
    let allow403Once = false;

    page.on('response', (res) => {
      if (res.status() >= 400) {
        if (allow403Once && res.status() === 403 && res.url().includes('/api/auth/login')) {
          return;
        }
        failedResponses.push(`${res.status()} ${res.url()}`);
      }
    });

    // 1. Verify brand assets under apps/web/public/brand and SEO routes
    for (const asset of [...BRAND_ASSETS, '/robots.txt', '/sitemap.xml']) {
      const res = await page.request.get(asset);
      expect(res.status(), `Expected 200 for ${asset}`).toBe(200);
    }

    const ids = await fetchSeedIds(page);

    // 2. Guest routes + header/footer brand logos + RBAC redirects
    const guestRoutes = [
      '/',
      '/products',
      `/products/${ids.productSlug}`,
      '/cart',
      '/checkout',
      '/orders/lookup',
      '/login',
      '/register',
      '/forgot-password',
      '/reset-password?token=invalid-smoke-token',
    ];
    for (const route of guestRoutes) {
      await visitAndVerify(page, route, failedResponses);
    }

    await visitAndVerify(page, '/duong-dan-khong-ton-tai', failedResponses, {
      expectNotFound: true,
    });

    // Verify header & footer brand logos and favicon on home page
    await visitAndVerify(page, '/', failedResponses);
    const brandCheck = await page.evaluate(() => {
      const favicon = document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.getAttribute('href') ?? '';
      const logos = Array.from(document.querySelectorAll<HTMLImageElement>('img.logo__img')).map((img) => ({
        src: img.getAttribute('src') ?? '',
        loaded: img.complete && img.naturalWidth > 0,
      }));
      return { favicon, logos };
    });
    expect(brandCheck.favicon).toBe('/brand/proposals/01-botanical-editorial/logo-mark.png');
    expect(brandCheck.logos.length).toBe(2);
    for (const logo of brandCheck.logos) {
      expect(logo.src).toContain('/brand/proposals/01-botanical-editorial/logo');
      expect(logo.loaded).toBe(true);
    }

    for (const protectedRoute of ['/account', '/employee/orders', '/admin']) {
      await visitAndVerify(page, protectedRoute, failedResponses, {
        expectedPathPrefix: '/login',
      });
    }

    // 3. Blocked user login attempt
    await clearSession(page);
    allow403Once = true;
    await page.goto('/login', { waitUntil: 'domcontentloaded' });
    await page.locator('#login-email').fill('blocked@drdo.vn');
    await page.locator('#login-password').fill('Blocked123!');
    await page.getByRole('button', { name: 'Đăng nhập' }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
    allow403Once = false;

    // 4. Customer routes + RBAC forbidden pages
    await clearSession(page);
    await loginViaUi(page, 'customer@drdo.vn', 'Customer123!');
    const customerRoutes = [
      '/',
      '/products',
      `/products/${ids.productSlug}`,
      '/cart',
      '/checkout',
      '/orders/lookup',
      '/account',
      '/orders',
      `/orders/${ids.customerOrderNo}`,
      '/addresses',
      '/loyalty',
      '/wishlist',
    ];
    for (const route of customerRoutes) {
      await visitAndVerify(page, route, failedResponses);
    }
    for (const forbiddenRoute of ['/employee/orders', '/admin']) {
      await visitAndVerify(page, forbiddenRoute, failedResponses, { expectForbidden: true });
    }

    // 5. Employee routes + RBAC forbidden pages
    await clearSession(page);
    await loginViaUi(page, 'employee@drdo.vn', 'Employee123!');
    for (const route of ['/', '/employee/orders', `/employee/orders/${ids.anyOrderNo}`, '/employee/reviews']) {
      await visitAndVerify(page, route, failedResponses);
    }
    for (const forbiddenRoute of ['/account', '/admin']) {
      await visitAndVerify(page, forbiddenRoute, failedResponses, { expectForbidden: true });
    }

    // 6. Admin routes + AdminBrandLockup check + RBAC forbidden pages
    await clearSession(page);
    await loginViaUi(page, 'admin@drdo.vn', 'Admin123!');
    const adminRoutes = [
      '/',
      '/admin',
      '/admin/products',
      '/admin/products/new',
      `/admin/products/${ids.productId}/edit`,
      '/admin/categories',
      '/admin/brands',
      '/admin/orders',
      `/admin/orders/${ids.anyOrderNo}`,
      '/admin/reviews',
      '/admin/banners',
      '/admin/customers',
      `/admin/customers/${ids.customerId}`,
      '/admin/loyalty',
      '/admin/promotions',
      '/admin/coupons',
      '/admin/settings',
      '/admin/audit-logs',
      '/admin/staff',
    ];
    for (const route of adminRoutes) {
      await visitAndVerify(page, route, failedResponses);
    }

    if (!isMobile) {
      await page.goto('/admin', { waitUntil: 'networkidle' });
      const lockup = page.locator('.admin-brand-lockup');
      await expect(lockup).toBeVisible();
      await expect(lockup).not.toContainText(/Botanical Editorial/i);
      await expect(page.locator('#main-content')).not.toContainText(/Botanical Editorial/i);
      const lockupLoaded = await lockup.evaluate((el) =>
        Array.from(el.querySelectorAll('img')).every((img) => img.complete && img.naturalWidth > 0),
      );
      expect(lockupLoaded).toBe(true);
    }

    for (const forbiddenRoute of ['/account', '/employee/orders']) {
      await visitAndVerify(page, forbiddenRoute, failedResponses, { expectForbidden: true });
    }

    expect(failedResponses).toEqual([]);
    errors.assertNoErrors();
  });
});
