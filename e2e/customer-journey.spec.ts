import { expect, test } from '@playwright/test';
import { attachErrorListeners, checkBasicAccessibility, loginViaUi } from './helpers';

test.describe('Journey 2: Customer Login Merge, Coupon, Points, Loyalty & Delivered Review', () => {
  test('Customer merges guest cart on login, uses address/coupon at checkout, checks loyalty & reviews', async ({
    page,
    request,
  }) => {
    const errors = attachErrorListeners(page, { allowStatuses: [] });

    // 0. Ensure customer@drdo.vn starts with an empty server cart (idempotent across runs)
    const loginRes = await request.post('/api/auth/login', {
      data: { email: 'customer@drdo.vn', password: 'Customer123!' },
    });
    if (loginRes.ok()) {
      const token = ((await loginRes.json()).data as { token: string }).token;
      const cartRes = await request.get('/api/cart', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (cartRes.ok()) {
        const items = ((await cartRes.json()).data as { items: Array<{ id: string }> }).items ?? [];
        for (const item of items) {
          await request.delete(`/api/cart/items/${item.id}`, {
            headers: { Authorization: `Bearer ${token}` },
          });
        }
      }
    }

    // 1. Add item as guest first
    const guestRefresh = page.waitForResponse((res) => res.url().endsWith('/api/auth/refresh'));
    await page.goto('/products');
    expect((await guestRefresh).status()).toBe(204);
    await page.locator('a[href^="/products/"]').first().click();
    await page.getByRole('button', { name: /Thêm vào giỏ/i }).first().click();
    await expect(page.getByRole('dialog')).toBeVisible();

    // 2. Login as seeded customer -> guest cart merges into server cart
    await loginViaUi(page, 'customer@drdo.vn', 'Customer123!');
    await expect(page).toHaveURL(/\/$/);

    await expect(page.getByRole('button', { name: 'Giỏ hàng, 1 sản phẩm' })).toBeVisible();

    // 3. Go to /checkout, verify saved address + apply coupon DRDO10 + redeem points + place order
    await page.goto('/checkout');
    await expect(page.locator('h1')).toContainText('Thanh toán');
    await checkBasicAccessibility(page);

    const shipName = page.locator('#ship-name');
    if (await shipName.isVisible()) {
      await shipName.fill('Khách hàng DrDo');
      await page.locator('#ship-phone').fill('0900000003');
      await page.locator('#ship-line1').fill('10 Tràng Tiền');
      await page.locator('#ship-ward').fill('Phường Hàng Bài');
      await page.locator('#ship-district').fill('Quận Hoàn Kiếm');
      await page.locator('#ship-province').fill('Hà Nội');
    }

    await page.locator('#coupon-code').fill('DRDO10');
    await page.getByRole('button', { name: 'Áp dụng mã' }).click();
    await expect(page.locator('body')).toContainText('DRDO10');

    const pointsInput = page.locator('#points-to-redeem');
    if ((await pointsInput.isVisible()) && (await pointsInput.isEnabled())) {
      await pointsInput.fill('100');
      await page.getByRole('button', { name: 'Áp dụng điểm' }).click();
    }

    await page.locator('input[name="paymentMethod"]').nth(0).check();
    await page.getByRole('button', { name: 'Đặt hàng' }).click();
    await expect(page).toHaveURL(/\/orders\/DRD-/);

    // 4. Check Loyalty & Orders pages
    await page.goto('/loyalty');
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('body')).toContainText(/điểm/i);
    await checkBasicAccessibility(page);

    // 5. Check delivered order DRD-SEED-005 and write review on delivered product
    await page.goto('/orders/DRD-SEED-005');
    await expect(page.locator('h1')).toContainText('DRD-SEED-005');

    // Navigate to product from DRD-SEED-005 (serum-the-ordinary-hyaluronic-acid-2-b5) and submit/update review
    await page.goto('/products/serum-the-ordinary-hyaluronic-acid-2-b5');
    await expect(page.locator('h1')).toBeVisible();
    const commentBox = page.locator('#review-comment');
    if (await commentBox.isVisible()) {
      await commentBox.fill('Serum cấp ẩm rất tốt cho da nhạy cảm E2E!');
      await page.getByRole('button', { name: /Gửi đánh giá|Cập nhật đánh giá/i }).click();
      await expect(page.locator('body')).toContainText(/Chờ duyệt/i);
    }

    errors.assertNoErrors();
  });
});
