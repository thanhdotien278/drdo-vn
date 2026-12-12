# DrDo.vn Release 1 Feature Regression Checklist

Sử dụng danh sách kiểm tra này để nghiệm thu **Release 1 (Production Commerce Ready)** theo `docs/prd.md`, `docs/requirements.md`, `docs/erd.md` và `docs/api-spec.md`.

## Quy ước Kiểm thử

- Giá trị kết quả: `Pass`, `Fail`, `Partial`, `Missing`, `Blocked`.
- API local mặc định: `http://localhost:4005`; Web local mặc định: `http://localhost:5173`.
- Chạy `npm run seed`, `npm run typecheck`, `npm run lint`, `npm run build`, `npm run test` và `npm run smoke` (Wave 5) để xác minh trước khi nghiệm thu thủ công.

---

## Kiểm tra Nền tảng (Baseline Checks)

| Khu vực | Hạng mục | Kỳ vọng | Kết quả | Ghi chú |
| --- | --- | --- | --- | --- |
| Build & Lint | `npm run build`, `npm run lint`, `npm run typecheck` | Hoàn thành không lỗi |  |  |
| API Health & SEO | `/health`, `/sitemap.xml`, `/robots.txt` | Trả về `200` với nội dung hợp lệ |  |  |
| Mobile & A11y | Storefront trên mobile, điều hướng bàn phím, contrast | Sử dụng mượt, focus rõ, label đầy đủ |  |  |
| Brand & UI | Nhận diện `Botanical Editorial`, Tailwind CSS | Đồng nhất 1 theme, không còn `/admin/theme` hay `global.css` cũ |  |  |
| Bảo mật API | `helmet` headers, CORS whitelist, Rate Limit (`429`) | Header bảo mật đầy đủ, vượt ngưỡng auth/checkout/lookup trả `429` |  |  |
| Seed & Smoke | `npm run seed` (idempotent) & `npm run smoke` | Chạy 2 lần đồng nhất, mọi kiểm tra pass |  |  |

## 1. Authentication, Session & RBAC

| Hạng mục | Kỳ vọng | Kết quả | Ghi chú |
| --- | --- | --- | --- |
| Register / Login | Trả Access Token ngắn hạn & set `HttpOnly` refresh cookie |  |  |
| Refresh Rotation | `POST /auth/refresh` cấp token mới; dùng lại token cũ trả `401 REFRESH_TOKEN_REUSED` và thu hồi chuỗi phiên |  |  |
| Logout & Đổi mật khẩu | Thu hồi RefreshSession và xóa cookie |  |  |
| Quên / Đặt lại mật khẩu | `POST /auth/forgot-password` gửi mail; `POST /auth/reset-password` dùng 1 lần, thu hồi phiên cũ |  |  |
| Block User | User bị khóa bị thu hồi ngay RefreshSession và nhận `401`/`403` |  |  |
| Exact RBAC | Customer nhận `403` trên `/employee/*` & `/admin/*`; Employee nhận `403` trên `/admin/*` |  |  |

## 2. Catalog, Biến thể 1 trục & Bộ lọc Skincare

| Hạng mục | Kỳ vọng | Kết quả | Ghi chú |
| --- | --- | --- | --- |
| Biến thể 1 trục | Sản phẩm có `variants[]`; ẩn bộ chọn nếu chỉ có 1 variant mặc định |  |  |
| Tìm kiếm & Lọc | Tìm theo tên/SKU variant; lọc theo category, brand, `skinTypes`, giá, còn hàng |  |  |
| Chi tiết & OG Tags | Hiển thị giá/tồn kho theo variant; bot chia sẻ link nhận đúng OG meta |  |  |

## 3. Cart, Guest Checkout & Tra cứu Đơn

| Hạng mục | Kỳ vọng | Kết quả | Ghi chú |
| --- | --- | --- | --- |
| Guest Cart Merge | Thêm variant khi chưa login (`localStorage`), đăng nhập tự gộp vào server cart |  |  |
| Variant Cart Validation | Không cho thêm variant ngưng bán hoặc vượt `availableStock` của variant |  |  |
| Guest Checkout | Đặt hàng không cần đăng nhập (`userId = null`), snapshot đúng `variantId` & `skuSnapshot` |  |  |
| Customer Checkout | Dùng sổ địa chỉ (không `postalCode`) hoặc lưu địa chỉ mới tại checkout |  |  |
| Thanh toán VietQR | Chỉ có `cod` và `bank_transfer`; đơn `bank_transfer` sinh mã VietQR động đúng `grandTotal` & `orderNo` |  |  |
| Tra cứu công khai | `/orders/lookup` khớp `orderNo + shippingPhone` hiển thị đơn, vận đơn, VietQR; ẩn `notesInternal` |  |  |

## 4. Vòng đời Đơn, Vận đơn, Tự hủy & Phân quyền Thanh toán

| Hạng mục | Kỳ vọng | Kết quả | Ghi chú |
| --- | --- | --- | --- |
| Khách tự hủy `pending` | Guest (`orderNo + phone`) & Customer tự hủy được khi `pending`; bị chặn khi `processing`/`shipped` |  |  |
| Tồn kho Variant | Checkout dự trữ `stockReserved`, `shipped` trừ `stockOnHand`, hủy nhả `stockReserved` đúng `variantId` |  |  |
| Vận đơn | Employee/Admin nhập `carrierName` + `trackingCode` khi chuyển `shipped`; khách thấy trên chi tiết đơn |  |  |
| Quyền Thanh toán | Employee chuyển được `unpaid -> paid`, bị chặn `403` khi chuyển `paid -> unpaid`; Admin làm được cả hai |  |  |

## 5. Loyalty, Reviews, Wishlist, Banners & Promotions

| Hạng mục | Kỳ vọng | Kết quả | Ghi chú |
| --- | --- | --- | --- |
| Loyalty Accrual | Chỉ cộng điểm 1 lần khi đơn đạt **`delivered`** (không cộng ở `shipped`/`paid`) |  |  |
| Hoàn điểm khi hủy | Hủy đơn trước `shipped` tự động hoàn `pointsRedeemed` vào `LoyaltyLedger` |  |  |
| Freeship Tiers | Chọn ngưỡng có lợi hơn giữa `SiteSetting` và hạng thành viên (trên `subtotal - discountAmount`) |  |  |
| Review Purchase Gate | Chỉ Customer có đơn **`delivered`** chứa sản phẩm mới viết được review; qua kiểm duyệt mới public |  |  |
| Coupon & Guest | Coupon công khai áp dụng được cho Guest; coupon giới hạn tier/per-customer bị từ chối rõ cho Guest |  |  |

## 6. Admin Settings, Upload WebP & Thông báo

| Hạng mục | Kỳ vọng | Kết quả | Ghi chú |
| --- | --- | --- | --- |
| `/admin/settings` | Admin cấu hình VietQR, phí ship mặc định, ngưỡng freeship; có ghi `AuditLog` |  |  |
| Dashboard & Lọc đơn | Cảnh báo low-stock cấp **Variant/SKU**; lọc đơn theo `orderNo`, SĐT, ngày, trạng thái |  |  |
| Nén ảnh WebP | Ảnh sản phẩm (`/uploads/products`) và banner (`/uploads/banners`) lưu định dạng `.webp` |  |  |
| Thông báo Async | Tạo đơn mới / khách tự hủy gửi Telegram alert; gửi Email xác nhận khi có `contactEmail`; lỗi gửi không làm fail đơn |  |  |
