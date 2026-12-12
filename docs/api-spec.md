# DrDo.vn API Specification v1 (Release 1)

> Hợp đồng API chuẩn cho **Release 1 (Production Commerce Ready)**, đồng bộ với `docs/prd.md` và `docs/requirements.md`. Tích hợp cổng thanh toán tự động (webhook/IPN) thuộc Release 2.

## Quy ước Chung (Conventions)

- Mọi route nghiệp vụ gắn dưới prefix `/api` (vd: `POST /api/auth/login`). `GET /health`, `GET /sitemap.xml`, `GET /robots.txt` và `GET /uploads/**` nằm ngoài `/api`.
- **Xác thực:** Sử dụng **Access Token** ngắn hạn trong header `Authorization: Bearer <jwt>` kết hợp **Refresh Token** trong `HttpOnly; SameSite` cookie (`drdo_refresh_token`, `path=/api/auth`) hỗ trợ rotation và thu hồi phía server.
- Request ẩn danh vào API bảo vệ trả `401` (`UNAUTHORIZED`, `INVALID_TOKEN`, `USER_NOT_FOUND`, `ACCOUNT_BLOCKED`, `ACCOUNT_INACTIVE`). User đã đăng nhập nhưng thiếu quyền trả `403 FORBIDDEN`.
- Trạng thái thanh toán: `unpaid`, `paid`. Phương thức thanh toán Release 1: `cod`, `bank_transfer` *(loại bỏ `momo_manual`)*.
- Trạng thái đơn hàng: `pending`, `processing`, `shipped`, `delivered`, `cancelled`. Chuyển đổi hợp lệ: `pending -> processing | cancelled`, `processing -> shipped | cancelled`, `shipped -> delivered`. `delivered` và `cancelled` là trạng thái cuối.
- Doanh thu tính theo `paidAt` của các đơn `paymentStatus = paid` và `orderStatus != cancelled`.
- Định dạng lỗi chuẩn: `{ error: { code, message, details? } }` với `code` dạng `SCREAMING_SNAKE_CASE`.
- Định dạng dữ liệu: danh sách trả `{ data }` hoặc `{ data, meta: { page, limit, total, totalPages, hasNextPage, hasPrevPage } }` (`page >= 1`, `limit` 1–48, mặc định 12). Tài nguyên đơn lẻ trả `{ data: ... }`.
- **Exact Roles:** `admin` không mặc nhiên mang role `employee`. Handler xử lý đơn hàng và kiểm duyệt review dùng chung nhưng mount tách biệt dưới `/api/employee/*` và `/api/admin/*`. Riêng đảo ngược thanh toán `paid -> unpaid` chỉ mở cho `admin`.
- **Rate Limiting & Helmet:** Bật `helmet` (`crossOriginResourcePolicy: cross-origin`), CORS whitelist (`credentials: true`), và rate limit trả `429 RATE_LIMITED` cho `/auth/*`, `POST /orders` và `POST /orders/lookup`.
- **Ảnh Upload:** Lưu cục bộ dưới `/uploads/products` và `/uploads/banners` qua `StorageService`, tự động nén/resize sang `.webp`.

---

## Ma trận Phân quyền (RBAC Matrix)

| Route / Action | Public / Guest | Customer | Employee | Admin |
| --- | --- | --- | --- | --- |
| `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout` | Yes | Yes | Yes | Yes |
| `POST /auth/forgot-password`, `POST /auth/reset-password` | Yes | Yes | Yes | Yes |
| `GET /auth/me`, `PATCH /auth/me`, `PATCH /auth/password` | No | Own | Own | Own |
| `GET /products*`, `GET /categories`, `GET /brands`, `GET /banners`, `GET /settings/public` | Yes | Yes | Yes | Yes |
| `GET/POST/PATCH/DELETE /cart*` | No | Own cart | No | No |
| `GET/POST/PATCH/DELETE /addresses*` | No | Own addresses | No | No |
| `POST /orders/preview`, `POST /orders` | Yes (Guest) | Yes (Own) | No | No |
| `POST /orders/lookup`, `POST /orders/lookup/cancel` | Yes (by `orderNo + phone`) | Yes | No | No |
| `GET /orders`, `GET /orders/:orderNo`, `POST /orders/:orderNo/cancel` | No | Own orders | No | No |
| `GET /wishlist*`, `POST /wishlist*`, `DELETE /wishlist*` | No | Own wishlist | No | No |
| `GET /products/:productId/reviews` | Yes | Yes | Yes | Yes |
| `POST /products/:productId/reviews`, `GET .../me`, `PATCH/DELETE /reviews/:id` | No | Own (`delivered` req) | No | No |
| `GET /loyalty*` | No | Own loyalty | No | No |
| `GET /employee/orders*`, `PATCH /employee/orders/:orderNo/status` | No | No | Yes | No |
| `PATCH /employee/orders/:orderNo/payment` (`unpaid -> paid` only) | No | No | Yes (`paid -> unpaid` = `403`) | No |
| `GET/PATCH/DELETE /employee/reviews*` | No | No | Yes | No |
| `GET /admin/dashboard`, `GET/PATCH /admin/settings`, `GET /admin/audit-logs` | No | No | No | Yes |
| `GET/POST/PATCH/DELETE /admin/products*`, `/admin/categories*`, `/admin/brands*`, `/admin/banners*` | No | No | No | Yes |
| `GET/PATCH /admin/orders*` (gồm `paid -> unpaid`) | No | No | No | Yes |
| `GET/PATCH/DELETE /admin/reviews*`, `/admin/customers*`, `/admin/staff*`, `/admin/promotions*`, `/admin/coupons*`, `/admin/loyalty*` | No | No | No | Yes |

---

## Chi tiết Endpoints

### Authentication & Session
- `POST /auth/register` — Đăng ký Customer `{ email, password (8-128), fullName, phone? }`. Set `HttpOnly` refresh cookie, trả `201 { data: { token, user } }`.
- `POST /auth/login` — Đăng nhập `{ email, password }`. Set `HttpOnly` refresh cookie, trả `{ data: { token, user } }`. Trả `403 ACCOUNT_BLOCKED` / `ACCOUNT_INACTIVE` nếu bị khóa/ngưng hoạt động.
- `POST /auth/refresh` — Đọc cookie `drdo_refresh_token`, thực hiện token rotation, trả `{ data: { token, user } }` kèm cookie mới. Reuse token cũ sẽ thu hồi toàn chuỗi phiên và trả `401 REFRESH_TOKEN_REUSED`.
- `POST /auth/logout` — Thu hồi refresh session hiện tại, xóa cookie, trả `{ data: { ok: true } }`.
- `GET /auth/me` — Trả `{ data: { user } }`.
- `PATCH /auth/me` — Cập nhật `{ fullName?, phone? }` cho chính user đang đăng nhập.
- `PATCH /auth/password` — Đổi mật khẩu `{ currentPassword, newPassword }` và thu hồi toàn bộ refresh sessions cũ.
- `POST /auth/forgot-password` — Gửi email đặt lại mật khẩu `{ email }`. Luôn trả `200 { data: { ok: true } }`.
- `POST /auth/reset-password` — Đặt lại mật khẩu `{ token, newPassword }`, thu hồi toàn bộ refresh sessions. Lỗi: `400 INVALID_RESET_TOKEN`.

### Settings (`/settings/public` & `/admin/settings`)
- `GET /settings/public` — Trả cấu hình công khai `{ vietqr: { bankCode, accountNumber, accountName }, shipping: { defaultFee, freeShippingThreshold }, updatedAt }`. *(Route `/settings/theme` cũ đã bị gỡ bỏ.)*
- `GET /admin/settings` — Admin đọc cấu hình cửa hàng hiện tại.
- `PATCH /admin/settings` — Admin cập nhật thông tin ngân hàng VietQR, phí ship mặc định, ngưỡng freeship chung; ghi `AuditLog`.

### Public Catalog & SEO
- `GET /products` — Danh sách sản phẩm phân trang. Query: `page`, `limit`, `q` (khớp `name`, `shortDescription`, `slug`, `variants.sku`), `category`, `brand`, `skinTypes` (comma-separated), `minPrice`, `maxPrice`, `availability` (`all | in_stock | out_of_stock`), `sort` (`newest | price_asc | price_desc | popular`).
- `GET /products/featured` — `{ data: { bestSellers, newArrivals, onSale } }`.
- `GET /products/:slug` — Chi tiết sản phẩm kèm mảng `variants[]` đang active.
- `GET /products/:slug/related` — Tối đa 4 sản phẩm liên quan.
- `GET /categories`, `GET /brands`, `GET /banners`, `GET /sitemap.xml`, `GET /robots.txt`.

### Cart & Customer Addresses
- `GET /cart`, `POST /cart/items` (`{ productId, variantId, qty? }`), `PATCH /cart/items/:id` (`{ qty }`), `DELETE /cart/items/:id` — Thao tác giỏ hàng Customer theo `(productId, variantId)`.
- `GET /addresses`, `POST /addresses`, `PATCH /addresses/:id`, `DELETE /addresses/:id`, `PATCH /addresses/:id/default` — Sổ địa chỉ Customer (không có `postalCode`).

### Orders, Guest Checkout & Lookup
- `POST /orders/preview` — Tính trước khối 7 trường `totals` ở server cho cả Customer và Guest (`{ items? (Guest), pointsToRedeem?, couponCode? }`).
- `POST /orders` — Tạo đơn cho Customer hoặc Guest (`{ paymentMethod: 'cod' | 'bank_transfer', addressId?, shipping?, items? (Guest), contactEmail?, notesCustomer?, pointsToRedeem?, couponCode?, saveAddress? }`). Trả `201 { data: OrderDetail }`.
- `POST /orders/lookup` — Tra cứu đơn công khai `{ orderNo, shippingPhone }` (rate-limited). Trả thông tin đơn phía khách (ẩn `notesInternal`).
- `POST /orders/lookup/cancel` — Guest tự hủy đơn `{ orderNo, shippingPhone, reason? }` khi `orderStatus === 'pending'`.
- `GET /orders`, `GET /orders/:orderNo` — Danh sách & chi tiết đơn của Customer.
- `POST /orders/:orderNo/cancel` — Customer tự hủy đơn của mình khi `orderStatus === 'pending'`.

### Wishlist, Reviews & Loyalty
- `GET /wishlist`, `POST /wishlist/items`, `DELETE /wishlist/items/:productId`, `POST /wishlist/items/:productId/move-to-cart` (hỗ trợ `{ variantId? }`).
- `GET /products/:productId/reviews` — Danh sách review `approved` công khai.
- `POST /products/:productId/reviews`, `GET /products/:productId/reviews/me` — Yêu cầu Customer có đơn **`delivered`** chứa `productId`.
- `PATCH /reviews/:id`, `DELETE /reviews/:id` — Sửa review đã duyệt sẽ quay về `pending`.
- `GET /loyalty` — Số dư, hạng, tiến độ lên hạng và lịch sử `LoyaltyLedger` của Customer.

### Employee & Admin Operations
- `GET /employee/orders`, `GET /admin/orders` — Hỗ trợ query `page`, `limit`, `q` (`orderNo`, `shippingPhone`), `status`, `paymentStatus`, `fromDate`, `toDate`.
- `PATCH /employee/orders/:orderNo/status`, `PATCH /admin/orders/:orderNo/status` — Body `{ status, reason? | note?, carrierName?, trackingCode? }`. Chuyển `delivered` kích hoạt tích điểm Loyalty 1 lần; hủy trước `shipped` nhả tồn kho Variant, nhả coupon và hoàn `pointsRedeemed`.
- `PATCH /employee/orders/:orderNo/payment` — Chỉ nhận `paymentStatus: 'paid'`; gửi `'unpaid'` trả `403 FORBIDDEN`.
- `PATCH /admin/orders/:orderNo/payment` — Cho phép cả `unpaid -> paid` và `paid -> unpaid` (xóa `paidAt`, ghi `AuditLog`).
- Các route quản trị `/admin/dashboard` (kèm `lowStockVariants[]`), `/admin/audit-logs`, `/admin/products*` (kèm `variants[]` và ảnh WebP), `/admin/categories*`, `/admin/brands*`, `/admin/banners*`, `/admin/reviews*`, `/employee/reviews*`, `/admin/customers*`, `/admin/staff*`, `/admin/promotions*`, `/admin/coupons*`, `/admin/loyalty*`.
