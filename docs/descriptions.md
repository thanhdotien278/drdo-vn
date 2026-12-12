# DrDo.vn Project Description

## Mô tả một dòng (One-Line Description)

**DrDo.vn** là nền tảng thương mại điện tử mỹ phẩm & skincare tiếng Việt (Production Commerce Ready — Release 1), gồm storefront mobile-first cho khách vãng lai & thành viên, quy trình đặt hàng COD/VietQR động, tra cứu đơn công khai và bàn làm việc vận hành cho Employee/Admin.

---

## Chiến lược Tái cấu trúc (Trên nền `apps/` hiện tại)

- **Giữ lại & chuẩn hóa:** Phần lõi backend domain trên `apps/api` (Catalog, Cart, Orders, Inventory, Loyalty ledger, Promotions, Wishlist, Reviews, Banners, Audit Log) và mô hình **exact roles** (`customer`, `employee`, `admin`).
- **Nâng cấp mạnh cho Release 1:**
  - Mô hình **Biến thể 1 trục** (`variants[]`: dung tích/phân loại) và bộ lọc **`skinTypes[]`**.
  - **Guest Checkout** + tra cứu đơn công khai `/orders/lookup` + khách tự hủy đơn khi `pending`.
  - **Thanh toán COD + VietQR động** (đối soát thủ công; siết quyền đảo `paid -> unpaid` chỉ dành cho Admin).
  - **Đại tu toàn diện UX/UI `apps/web`** bằng Tailwind CSS + Design Tokens **`Botanical Editorial`** + Accessible Primitives (Radix/shadcn-style) kèm SEO/OpenGraph cơ bản.
  - **Bảo mật & Vận hành:** Access JWT + Refresh Token `HttpOnly` cookie, Quên mật khẩu Email, `helmet` + rate limiting, `/admin/settings` (VietQR + phí ship/freeship), nén WebP khi upload, và thông báo async Telegram Bot + Email xác nhận đơn.
  - **Siết chuẩn nghiệp vụ:** Tích điểm Loyalty & điều kiện viết Review chỉ mở khi đơn đạt **`delivered`**; tự động hoàn điểm đã tiêu khi hủy đơn trước `shipped`.
- **Loại bỏ khỏi codebase hiện tại:**
  - Bộ chuyển 3 theme (`/admin/theme`) cùng toàn bộ CSS/tài nguyên của `Minimal Apothecary` và `Botanical Emblem`.
  - File `global.css` nguyên khối (~61KB).
  - Phương thức thanh toán `momo_manual` (thay bằng quét VietQR trực tiếp từ app ngân hàng/MoMo).

---

## Hành trình Người dùng Chính (Primary User Journeys)

### 1. Guest Shopper (Khách vãng lai)
1. Mở storefront trên mobile/desktop, tìm kiếm và lọc sản phẩm theo danh mục, thương hiệu, loại da (`skinTypes`), giá, tình trạng còn hàng.
2. Xem chi tiết sản phẩm (ảnh, thành phần, công dụng, hướng dẫn sử dụng, đánh giá đã duyệt) và chọn phân loại/dung tích (`variant`).
3. Thêm vào Cart Drawer (`localStorage`), điều chỉnh số lượng.
4. Vào Checkout **không cần đăng nhập**, điền họ tên, SĐT, địa chỉ giao hàng (không có `postalCode`), email tùy chọn, áp mã giảm giá công khai (nếu có) và chọn `cod` hoặc `bank_transfer`.
5. Nhận mã đơn `DRD-YYYYMMDD-NNNN`; nếu chọn chuyển khoản, quét **mã VietQR động** hiển thị ngay trên màn hình.
6. Vào `/orders/lookup` nhập `orderNo + shippingPhone` để theo dõi trạng thái, mã vận đơn (`carrierName`, `trackingCode`) hoặc tự hủy đơn nếu đơn còn `pending`.

### 2. Customer (Thành viên)
1. Đăng nhập (Guest Cart tự động gộp vào Persistent Cart) hoặc đăng ký/khôi phục mật khẩu qua Email.
2. Lưu sản phẩm vào Wishlist, quản lý sổ địa chỉ giao hàng (hoặc lưu địa chỉ ngay lúc checkout), tự sửa hồ sơ/đổi mật khẩu.
3. Đặt hàng với ưu đãi hạng thành viên (freeship tốt hơn giữa ngưỡng chung và ngưỡng hạng), đổi điểm Loyalty (10đ/điểm, tối đa 20% subtotal) và dùng coupon theo hạng/cá nhân.
4. Tự hủy đơn khi đang `pending` (được tự động hoàn điểm đã tiêu).
5. Khi đơn đạt `delivered`, nhận điểm Loyalty vào sổ cái và mở quyền viết Review cho sản phẩm đã mua.

### 3. Employee (Nhân viên Vận hành)
1. Đăng nhập và lọc danh sách đơn hàng theo mã đơn, SĐT, ngày, trạng thái đơn, trạng thái thanh toán.
2. Xử lý chuyển trạng thái `pending -> processing -> shipped` (đính kèm `carrierName` + `trackingCode`) `-> delivered`, hoặc hủy trước `shipped`.
3. Xác nhận `unpaid -> paid` sau khi đối soát offline (không được phép đảo ngược `paid -> unpaid`).
4. Kiểm duyệt đánh giá sản phẩm (`pending -> approved | rejected`) hoặc xóa review vi phạm.

### 4. Admin (Quản trị viên)
1. Theo dõi Dashboard: đơn hàng & doanh thu hôm nay/tuần này (tính theo `paidAt`), đếm đơn theo trạng thái, cảnh báo **Variant/SKU sắp hết hàng**.
2. Cấu hình tài khoản ngân hàng VietQR, phí ship mặc định và ngưỡng freeship chung tại `/admin/settings`.
3. Quản lý toàn bộ Catalog (Products + `variants[]` + 1–6 ảnh WebP, Categories, Brands), Banners, Promotions/Coupons, Membership Tiers và điều chỉnh điểm Loyalty thủ công có lý do.
4. Quản lý Customers (khóa/mở khóa thu hồi ngay phiên đăng nhập), Staff (tạo/phân quyền/bật-tắt), xử lý ngoại lệ đảo ngược `paid -> unpaid` và tra cứu Audit Log.

---

## Bản đồ Tính năng Release 1 vs Release 2

| Khu vực | Release 1 (In Scope) | Release 2 (Out of Scope R1) |
| --- | --- | --- |
| **Storefront & SEO** | Home, List, Detail, lọc `skinTypes`, Cart Drawer, `Botanical Editorial` (Tailwind + Primitives), dynamic OG/meta, `sitemap.xml` | Next.js SSR, blog/nội dung SEO chuyên sâu |
| **Catalog & Kho** | Biến thể 1 trục (`variants[]`), ảnh local `/uploads` nén WebP, low-stock cấp Variant/SKU | Biến thể đa trục, đa kho, lịch sử biến động tồn kho |
| **Auth & Security** | Access JWT + `HttpOnly` Refresh Cookie, Forgot/Reset Password Email, `helmet`, rate limiting, exact RBAC | Google OAuth, OTP SĐT, 2FA Admin |
| **Cart & Checkout** | Guest Cart merge, Guest Checkout, sổ địa chỉ VN (không `postalCode`), `/orders/lookup`, khách tự hủy khi `pending` | Lưu nhiều giỏ hàng, mua lại 1 chạm |
| **Payments** | `cod` + `bank_transfer` (VietQR động), đối soát tay (`paid -> unpaid` chỉ Admin) | Webhook SePay/Casso, cổng MoMo/VNPay IPN |
| **Shipping & Returns** | Phí ship cấu hình + `carrierName`/`trackingCode` | API GHN/GHTK, đổi trả & hoàn tiền sau `shipped` |
| **Engagement & Loyalty** | Wishlist, Reviews (đơn `delivered`, duyệt), Banners, Loyalty (tích tại `delivered`, hoàn điểm khi hủy), Promotions/Coupons | Ảnh đính kèm review, nâng/hạ hạng theo chu kỳ |
| **Ops & Notifications** | `/admin/settings`, Telegram Bot alert (đơn mới/tự hủy), Email xác nhận đơn, Audit Log | Biểu đồ doanh thu, xuất CSV/Excel, Zalo OA/SMS |

---

## Ghi chú Miền Nghiệp vụ (Domain Notes)

- **Tiền tệ:** Việt Nam Đồng (`VND`), làm tròn số nguyên, mọi tổng tiền (`7-field totals block`) tính tại server.
- **Danh mục Skincare thuần Việt:** Serum, Kem Dưỡng, Toner, Sữa Rửa Mặt, Mặt Nạ, Kem Chống Nắng.
- **Dữ liệu mỹ phẩm:** Thành phần (`ingredients`), công dụng (`benefits[]`), hướng dẫn sử dụng (`usageInstructions`), loại da (`skinTypes[]`), phân loại/dung tích trên từng `variant.label`.
- **Địa chỉ Việt Nam:** Gồm `fullName`, `phone`, `line1`, `line2?`, `ward`, `district`, `province`; **không có `postalCode`**.

---

## Quyết định Kỹ thuật & Thứ tự Tài liệu Nguồn

- **Stack:** React 18 + Vite 6 + TypeScript + Tailwind CSS + Radix/shadcn-style primitives; Node.js + Express + TypeScript + MongoDB/Mongoose + Zod; REST API; DigitalOcean Droplet + Nginx/PM2 + MongoDB Atlas.
- **Thứ tự ưu tiên tài liệu nguồn:**
  1. `docs/prd.md` — Quy chuẩn sản phẩm cao nhất (Single Source of Truth).
  2. `docs/requirements.md` — Đặc tả yêu cầu chức năng & phi chức năng (`FR-01` → `FR-19`).
  3. `docs/descriptions.md` — Tóm lược dự án & hành trình người dùng.
  4. `docs/epics.md` — Kế hoạch tái cấu trúc & triển khai theo Waves (Wave 0 → Wave 5).
  5. Các tài liệu kỹ thuật (`docs/erd.md`, `docs/api-spec.md`, `docs/admin-dashboard-mvp.md`, `docs/qa-feature-regression.md`, `docs/source-contract.md`) được đồng bộ ở **Wave 0** theo 4 tài liệu chuẩn trên.
