import { expect, test } from '@playwright/test';
import { attachErrorListeners, checkBasicAccessibility, loginViaUi } from './helpers';

test.describe('Journey 3: Employee Order Workflow, Payment Unpaid->Paid, Review Moderation & RBAC', () => {
  test('Employee filters orders, ships with tracking, marks paid, checks reviews & is blocked from admin', async ({
    page,
  }) => {
    const errors = attachErrorListeners(page);

    // Create a fresh guest order via API so the test is idempotent across viewports
    const prodRes = await page.request.get('/api/products?limit=3');
    const prodList = (await prodRes.json()).data as Array<{ slug: string }>;
    const detailRes = await page.request.get(`/api/products/${prodList[0]!.slug}`);
    const prodDetail = (await detailRes.json()).data as {
      id: string;
      variants: Array<{ id: string; isActive: boolean; availableStock: number }>;
    };
    const variant = prodDetail.variants.find((v) => v.isActive && v.availableStock >= 1)!;

    const orderRes = await page.request.post('/api/orders', {
      data: {
        items: [{ productId: prodDetail.id, variantId: variant.id, qty: 1 }],
        shipping: {
          fullName: 'Khách Employee E2E',
          phone: '0917776665',
          line1: '88 Hai Bà Trưng',
          ward: 'Phường Bến Nghé',
          district: 'Quận 1',
          province: 'TP. Hồ Chí Minh',
        },
        paymentMethod: 'bank_transfer',
      },
    });
    expect(orderRes.status()).toBe(201);
    const orderNo = ((await orderRes.json()).data as { orderNo: string }).orderNo;

    // 1. Login as employee
    await loginViaUi(page, 'employee@drdo.vn', 'Employee123!');
    await expect(page).toHaveURL(/\/employee\/orders/);
    await checkBasicAccessibility(page);

    // 2. Blocked from /admin/settings (RBAC)
    await page.goto('/admin/settings');
    await expect(page.locator('body')).toContainText('Không có quyền truy cập');

    // 3. Filter orders & open the created order
    await page.goto('/employee/orders');
    await expect(page.locator('h1')).toBeVisible();
    const searchInput = page.locator('input[type="search"], input[placeholder*="Tìm"]').first();
    if (await searchInput.isVisible()) {
      await searchInput.fill(orderNo);
    }
    await page.goto(`/employee/orders/${orderNo}`);
    await expect(page.locator('h1')).toContainText(orderNo);

    // 4. Transition pending -> processing -> shipped (carrierName + trackingCode)
    await page.getByRole('button', { name: 'Xác nhận xử lý' }).click();
    await expect(page.locator('body')).toContainText(/Đang xử lý/i);

    await page.getByRole('button', { name: /Giao hàng|Chuyển sang đang giao/i }).first().click();
    const shipModal = page.getByRole('dialog');
    await expect(shipModal).toBeVisible();
    const inputs = shipModal.locator('input');
    await inputs.nth(0).fill('GHN');
    await inputs.nth(1).fill(`GHN-${orderNo}`);
    await shipModal.getByRole('button', { name: 'Xác nhận giao hàng' }).click();
    await expect(page.locator('body')).toContainText(`GHN-${orderNo}`);

    // 5. Mark unpaid -> paid (accept confirm), and verify employee has NO paid->unpaid revert button
    page.once('dialog', (dialog) => dialog.accept());
    await page.getByRole('button', { name: 'Xác nhận đã thanh toán' }).click();
    await expect(page.locator('body')).toContainText(/Đã thanh toán/i);
    await expect(page.getByRole('button', { name: 'Đặt lại chưa thanh toán' })).toHaveCount(0);

    // 6. Visit employee reviews moderation page and approve a pending review
    await page.goto('/employee/reviews');
    await expect(page.locator('h1')).toBeVisible();
    await checkBasicAccessibility(page);
    const approveBtn = page.getByRole('button', { name: 'Duyệt' }).first();
    if (await approveBtn.isVisible()) {
      await approveBtn.click();
      await expect(page.locator('body')).toContainText(/Đã duyệt/i);
    }

    errors.assertNoErrors();
  });
});
