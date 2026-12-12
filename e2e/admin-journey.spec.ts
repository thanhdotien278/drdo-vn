import { expect, test } from '@playwright/test';
import { attachErrorListeners, checkBasicAccessibility, loginViaUi } from './helpers';

test.describe('Journey 4: Admin Settings, Products/WebP, Revert Payment, Dashboard & AuditLog', () => {
  test('Admin checks Dashboard, saves /admin/settings, inspects products, reverts payment & views AuditLog', async ({
    page,
  }) => {
    const errors = attachErrorListeners(page);

    // Create a fresh order & mark it paid via employee API so admin can revert paid -> unpaid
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
          fullName: 'Khách Admin E2E',
          phone: '0915554443',
          line1: '12 Pasteur',
          ward: 'Phường Nguyễn Thái Bình',
          district: 'Quận 1',
          province: 'TP. Hồ Chí Minh',
        },
        paymentMethod: 'bank_transfer',
      },
    });
    expect(orderRes.status()).toBe(201);
    const orderNo = ((await orderRes.json()).data as { orderNo: string }).orderNo;

    const empLogin = await page.request.post('/api/auth/login', {
      data: { email: 'employee@drdo.vn', password: 'Employee123!' },
    });
    const empToken = ((await empLogin.json()).data as { token: string }).token;
    await page.request.patch(`/api/employee/orders/${orderNo}/payment`, {
      headers: { Authorization: `Bearer ${empToken}` },
      data: { paymentStatus: 'paid' },
    });

    // 1. Login as Admin & verify Dashboard + low-stock variant alert
    await loginViaUi(page, 'admin@drdo.vn', 'Admin123!');
    await page.goto('/admin');
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('#low-stock-variants-heading')).toBeVisible();
    await checkBasicAccessibility(page);

    // 2. /admin/settings -> save configuration
    await page.goto('/admin/settings');
    await expect(page.locator('h1')).toContainText('Cài đặt cửa hàng');
    await page.getByRole('button', { name: 'Lưu cấu hình' }).click();
    await expect(page.locator('body')).toContainText(/Đã lưu|thành công/i);

    // 3. /admin/products -> verify product list & create product with variant + WebP image upload
    await page.goto('/admin/products');
    await expect(page.locator('h1')).toBeVisible();
    await checkBasicAccessibility(page);

    await page.goto('/admin/products/new');
    await expect(page.locator('#p-name')).toBeVisible();
    const uniqueSuffix = Date.now().toString().slice(-6);
    await page.locator('#p-name').fill(`Kem Dưỡng E2E ${uniqueSuffix}`);
    await page.locator('#p-category').selectOption({ index: 1 });
    await page.locator('#p-brand').selectOption({ index: 1 });
    const row0 = page.getByTestId('variant-row-0');
    await row0.getByLabel('Tên phân loại (vd: 30ml, 50ml)').fill('50ml');
    await row0.getByLabel('SKU biến thể').fill(`E2E-SKU-${uniqueSuffix}`);
    await row0.locator('input[type="number"]').nth(0).fill('250000');
    await row0.locator('input[type="number"]').nth(2).fill('15');
    await page.getByRole('button', { name: 'Tạo sản phẩm' }).click();
    await expect(page.locator('#product-images-upload')).toBeVisible();

    // Minimal valid 1x1 PNG buffer -> uploaded & compressed to .webp
    const tinyPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64',
    );
    await page.locator('#product-images-upload').setInputFiles({
      name: 'test-swatch.png',
      mimeType: 'image/png',
      buffer: tinyPng,
    });
    await expect(page.locator('img[src$=".webp"]')).toBeVisible();

    // 4. /admin/orders/:orderNo -> revert paid -> unpaid with reason
    await page.goto(`/admin/orders/${orderNo}`);
    await expect(page.locator('h1')).toContainText(orderNo);
    const revertBtn = page.getByRole('button', { name: 'Đặt lại chưa thanh toán' });
    await expect(revertBtn).toBeVisible();
    await revertBtn.click();
    const revertModal = page.getByRole('dialog');
    await expect(revertModal).toBeVisible();
    await revertModal.locator('textarea, input').first().fill('Kiểm tra hoàn tác E2E');
    await revertModal.getByRole('button', { name: 'Xác nhận hoàn tác' }).click();
    await expect(page.locator('body')).toContainText(/Chưa thanh toán/i);

    // 5. /admin/audit-logs -> verify AuditLog renders recorded payment/settings entry
    await page.goto('/admin/audit-logs');
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('body')).toContainText(orderNo);
    await checkBasicAccessibility(page);

    errors.assertNoErrors();
  });
});
