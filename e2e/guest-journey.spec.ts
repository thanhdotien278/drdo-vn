import { expect, test } from '@playwright/test';
import { attachErrorListeners, checkBasicAccessibility } from './helpers';

test.describe('Journey 1: Guest Storefront, Cart Drawer, VietQR Checkout & Lookup Cancel', () => {
  test('Guest searches, filters skinTypes, selects variant, checks out VietQR, looks up & cancels', async ({
    page,
    isMobile,
  }) => {
    const errors = attachErrorListeners(page);

    await page.goto('/products');
    await expect(page.getByPlaceholder('Tìm tên, mô tả, SKU...')).toBeVisible();
    await checkBasicAccessibility(page);

    // Search + filter by skinTypes
    await page.getByPlaceholder('Tìm tên, mô tả, SKU...').fill('Serum');
    await page.getByPlaceholder('Tìm tên, mô tả, SKU...').press('Enter');

    if (isMobile) {
      const filterBtn = page.getByRole('button', { name: /Bộ lọc/i });
      if (await filterBtn.isVisible()) {
        await filterBtn.click();
      }
    }
    const skinChip = page.locator('button:visible', { hasText: /Da dầu/i }).first();
    await expect(skinChip).toBeVisible();
    await skinChip.click();
    if (isMobile) {
      const applyBtn = page.getByRole('button', { name: /Áp dụng/i });
      if (await applyBtn.isVisible()) {
        await applyBtn.click();
      }
    }

    // Open first product detail
    const firstProductLink = page.locator('a[href^="/products/"]').first();
    await expect(firstProductLink).toBeVisible();
    await firstProductLink.click();
    await expect(page).toHaveURL(/\/products\/.+/);

    // Select an active in-stock variant if multiple variant buttons exist
    const variantButtons = page.locator('button.variant-option[aria-pressed]:not(.variant-option--out)');
    if ((await variantButtons.count()) > 1) {
      await variantButtons.nth(1).click();
    }

    // Add to cart -> opens Cart Drawer
    await page.getByRole('button', { name: /Thêm vào giỏ/i }).first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Tiến hành thanh toán' })).toBeVisible();
    await page.getByRole('link', { name: 'Tiến hành thanh toán' }).click();

    await expect(page).toHaveURL(/\/checkout/);
    await expect(page.locator('#ship-name')).toBeVisible();
    await checkBasicAccessibility(page);

    // Fill guest shipping form
    const guestPhone = '0918889999';
    await page.locator('#ship-name').fill('Khách E2E');
    await page.locator('#ship-phone').fill(guestPhone);
    await page.locator('#ship-line1').fill('45 Nguyễn Huệ');
    await page.locator('#ship-ward').fill('Phường Bến Nghé');
    await page.locator('#ship-district').fill('Quận 1');
    await page.locator('#ship-province').fill('TP. Hồ Chí Minh');

    await page.locator('input[name="paymentMethod"]').nth(1).check();
    await page.getByRole('button', { name: 'Đặt hàng' }).click();

    // Redirected to /orders/lookup with orderNo
    await expect(page).toHaveURL(/\/orders\/lookup/);
    const heading = await page.locator('h1').textContent();
    const match = heading?.match(/DRD-[A-Z0-9-]+/);
    expect(match, `Expected orderNo in heading: ${heading}`).not.toBeNull();
    const orderNo = match![0];

    // Verify manual lookup & VietQR section on /orders/lookup
    await page.getByRole('button', { name: 'Tra cứu đơn khác' }).click();
    await page.getByLabel('Mã đơn hàng').fill(orderNo);
    await page.getByLabel('Số điện thoại giao hàng').fill(guestPhone);
    await page.getByRole('button', { name: 'Tra cứu đơn hàng' }).click();
    await expect(page.locator('h1')).toContainText(orderNo);
    await expect(page.locator('#vietqr-heading')).toBeVisible();

    // Guest self-cancel pending order
    await page.getByRole('button', { name: 'Hủy đơn hàng' }).click();
    const modal = page.getByRole('dialog');
    await expect(modal).toBeVisible();
    await modal.locator('textarea, input').first().fill('Đổi ý E2E test');
    await modal.getByRole('button', { name: /Xác nhận hủy/i }).click();
    await expect(page.locator('body')).toContainText(/Đã hủy/i);

    errors.assertNoErrors();
  });
});
