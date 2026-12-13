---
stepsCompleted: ['step-01-validate-prerequisites', 'step-02-design-epics', 'step-03-create-stories']
inputDocuments:
  - 'docs/prd.md'
  - 'docs/requirements.md'
  - 'docs/descriptions.md'
  - 'docs/source-contract.md'
  - 'docs/erd.md'
  - 'docs/api-spec.md'
  - 'docs/admin-dashboard-mvp.md'
  - 'docs/qa-feature-regression.md'
  - 'apps/web/src/styles/index.css'
---

# DrDo.vn (Release 1) — Epic Breakdown

## Tổng quan (Overview)

Tài liệu này trình bày bản phân rã Epics và User Stories chuẩn BMad cho **DrDo.vn — Release 1 (Production Commerce Ready)**, chuyển hóa toàn bộ yêu cầu từ PRD (`docs/prd.md`, `docs/requirements.md`, `docs/descriptions.md`), Hợp đồng Kiến trúc/Dữ liệu/API (`docs/erd.md`, `docs/api-spec.md`, `docs/admin-dashboard-mvp.md`, `docs/qa-feature-regression.md`, `docs/source-contract.md`) và Design System (`apps/web/src/styles/index.css`, `apps/web/public/brand/`) thành các câu chuyện người dùng có tiêu chí nghiệm thu kiểm chứng được.

*(Ghi chú phạm vi: `docs/payment-design.md` thuộc Phase 2 / Release 2 — nằm ngoài phạm vi Release 1.)*

---

## Danh mục Yêu cầu (Requirements Inventory)

### Yêu cầu Chức năng (Functional Requirements)

- **FR-01 — Xác thực, Phiên đăng nhập & Quên mật khẩu:**
  - `FR-01.1`: `POST /auth/register` tạo tài khoản luôn mang role `customer`; bỏ qua mọi giá trị `roles`/`status` từ client.
  - `FR-01.2`: `POST /auth/login` xác thực mọi role (`customer`, `employee`, `admin`), trả Access Token (JWT ngắn hạn) và set Refresh Token trong `HttpOnly; SameSite` cookie (`drdo_refresh_token`, `path=/api/auth`), lưu `tokenHash` trong `RefreshSession`.
  - `FR-01.3`: `POST /auth/refresh` xoay vòng Refresh Token (token rotation) và cấp Access Token mới; phát hiện tái sử dụng token cũ sẽ thu hồi toàn chuỗi phiên và trả `401 REFRESH_TOKEN_REUSED`.
  - `FR-01.4`: `POST /auth/logout` thu hồi `RefreshSession` hiện tại và xóa cookie.
  - `FR-01.5`: Người dùng đăng nhập xem hồ sơ (`GET /auth/me`), sửa thông tin cơ bản (`PATCH /auth/me`) và đổi mật khẩu (`PATCH /auth/password`, thu hồi các `RefreshSession` cũ).
  - `FR-01.6`: `POST /auth/forgot-password` sinh token ngẫu nhiên lưu hash trong `PasswordResetToken` (dùng 1 lần, hết hạn 15–30 phút), gửi email và luôn trả `200` trung lập; `POST /auth/reset-password` cập nhật mật khẩu mới, đánh dấu token đã dùng và thu hồi toàn bộ phiên đăng nhập cũ (lỗi `400 INVALID_RESET_TOKEN`).
  - `FR-01.7`: Tài khoản `blocked` hoặc `inactive` bị từ chối đăng nhập (`403 ACCOUNT_BLOCKED` / `ACCOUNT_INACTIVE`), bị thu hồi ngay mọi `RefreshSession` và bị từ chối trên mọi API bảo vệ.

- **FR-02 — Phân quyền Exact RBAC & Bảo vệ API:**
  - `FR-02.1`: Backend RBAC là nguồn chân lý duy nhất; kiểm tra role ở frontend chỉ phục vụ UX.
  - `FR-02.2`: Roles là **exact** (`customer`, `employee`, `admin`); `admin` không tự động mang role `employee`; handler vận hành dùng chung mount tách biệt dưới `/api/employee/*` và `/api/admin/*`.
  - `FR-02.3`: Request ẩn danh vào API bảo vệ trả `401`; sai role trả `403 FORBIDDEN`.
  - `FR-02.4`: Chỉ `admin` được đảo ngược thanh toán `paid -> unpaid`; `employee` gọi sẽ nhận `403 FORBIDDEN`.
  - `FR-02.5`: Áp dụng `helmet` (`crossOriginResourcePolicy: cross-origin`), CORS whitelist (`credentials: true`) và rate limiting trả `429 RATE_LIMITED` cho `/auth/*`, `POST /orders` và `POST /orders/lookup`.

- **FR-03 — Catalog Sản phẩm, Biến thể 1 trục & SEO cơ bản:**
  - `FR-03.1`: Mỗi `Product` có mảng `variants[]` (tối thiểu 1 phần tử). Mỗi `variant` có `_id`, `sku` (unique uppercase), `label`, `price`, `salePrice`, `effectivePrice`, `stockOnHand`, `stockReserved`, `availableStock`, `lowStockThreshold`, `imageUrl?`, `isActive`, `displayOrder`.
  - `FR-03.2`: API công khai (`GET /products`, `GET /products/featured`, `GET /products/:slug`, `GET /products/:slug/related`) chỉ trả sản phẩm `isActive=true`, `isDeleted=false` và có ít nhất 1 variant `isActive=true`.
  - `FR-03.3`: `GET /products` phân trang (`page >= 1`, `limit` 1–48, mặc định 12), tìm kiếm từ khóa (`name`, `shortDescription`, `slug`, `variants.sku`), lọc theo `category`, `brand`, `skinTypes` (comma-separated), `minPrice`/`maxPrice`, `availability` (`all | in_stock | out_of_stock`) và sắp xếp (`newest | price_asc | price_desc | popular`).
  - `FR-03.4`: Trang chi tiết hiển thị đầy đủ ảnh, mô tả, `ingredients`, `benefits[]`, `usageInstructions`, `skinTypes[]`, rating/review `approved` và bộ chọn Variant (ẩn bộ chọn nếu chỉ có 1 variant mặc định).
  - `FR-03.5`: Variant hết hàng (`availableStock <= 0`) hoặc `isActive=false` bị khóa chọn mua và checkout.
  - `FR-03.6`: Dynamic `<title>`/meta description/OpenGraph trên web, phục vụ `GET /robots.txt`, `GET /sitemap.xml` động và middleware inject thẻ OG nhẹ cho bot Facebook/Zalo trên route `/products/:slug`.

- **FR-04 — Danh mục (Category) & Thương hiệu (Brand):**
  - `FR-04.1`: Khách hàng xem được danh sách Category và Brand đang hoạt động (`GET /categories`, `GET /brands`).
  - `FR-04.2`: Admin tạo, sửa, bật/tắt và soft delete Category/Brand.
  - `FR-04.3`: Chặn xóa Category/Brand nếu còn sản phẩm chưa xóa tham chiếu tới (`409 CATEGORY_IN_USE` / `BRAND_IN_USE`).

- **FR-05 — Giỏ hàng (Guest Cart & Persistent Cart):**
  - `FR-05.1`: Guest Cart (`localStorage`) lưu `(productId, variantId, qty)`; khi đăng nhập thành công, frontend tự động gộp vào Persistent Cart trên server trong giới hạn `availableStock` của từng variant.
  - `FR-05.2`: Customer có 1 Persistent Cart gắn với tài khoản; thêm trùng `(productId, variantId)` cộng dồn số lượng và cập nhật `unitPriceSnapshot`.
  - `FR-05.3`: Từ chối sản phẩm/variant ngưng bán hoặc số lượng vượt `availableStock`.
  - `FR-05.4`: Tổng tiền giỏ hàng được tính lại tức thì sau mọi thao tác thêm/sửa/xóa.

- **FR-06 — Checkout, Guest Checkout & Tra cứu đơn công khai:**
  - `FR-06.1`: `POST /orders/preview` và `POST /orders` hỗ trợ cả Customer lẫn Guest (`Order.userId = null`).
  - `FR-06.2`: Thông tin giao hàng bắt buộc gồm `shippingFullName`, `shippingPhone`, `shippingLine1`, `shippingLine2?`, `shippingWard`, `shippingDistrict`, `shippingProvince` (**không có `postalCode`**); `contactEmail` tùy chọn với Guest.
  - `FR-06.3`: Customer chọn được địa chỉ từ sổ địa chỉ đã lưu hoặc nhập mới kèm tùy chọn `saveAddress` ngay lúc checkout.
  - `FR-06.4`: Đơn mới nhận mã `orderNo` định dạng `DRD-YYYYMMDD-NNNN`, `orderStatus = pending`, `paymentStatus = unpaid`, snapshot bất biến thông tin giao hàng và từng `OrderItem` (`productId`, `variantId`, `nameSnapshot`, `variantLabelSnapshot`, `skuSnapshot`, `imageUrlSnapshot`, `unitPrice`, `qty`, `lineTotal`).
  - `FR-06.5`: Xóa sạch giỏ hàng (Persistent Cart hoặc Guest Cart) sau khi tạo đơn thành công.
  - `FR-06.6`: Trang & API `POST /orders/lookup` cho phép tra cứu công khai bằng cặp chính xác `orderNo + shippingPhone` (rate-limited), trả về trạng thái đơn/thanh toán, VietQR (nếu `bank_transfer` & `unpaid`), mã vận đơn, `items[]`, `totals`, `timeline[]` (ẩn `notesInternal`).

- **FR-07 — Vòng đời Đơn hàng, Vận đơn & Khách tự hủy:**
  - `FR-07.1`: Trạng thái hợp lệ: `pending -> processing | cancelled`, `processing -> shipped | cancelled`, `shipped -> delivered`; `delivered` và `cancelled` là trạng thái cuối; chặn chuyển ngược và chặn hủy sau `shipped`.
  - `FR-07.2`: Khi chuyển `processing -> shipped`, nhân viên/admin có thể nhập `carrierName` và `trackingCode` hiển thị cho khách hàng.
  - `FR-07.3`: Khách hàng được tự hủy đơn khi `orderStatus = pending`: Customer qua `POST /orders/:orderNo/cancel`, Guest qua `POST /orders/lookup/cancel` kèm `orderNo + shippingPhone`.
  - `FR-07.4`: Mọi thay đổi trạng thái ghi `OrderStatusEvent` (`fromStatus`, `toStatus`, `changedBy` hoặc `guest`, `reason`, `createdAt`).

- **FR-08 — Tồn kho theo Variant:**
  - `FR-08.1`: Checkout dự trữ `stockReserved` trên đúng `variantId` (`inventoryState = reserved`).
  - `FR-08.2`: Chuyển `shipped` trừ `stockOnHand`, giải phóng `stockReserved` trên từng `variantId` (`inventoryState = deducted`) và tăng `Product.soldCount`.
  - `FR-08.3`: Hủy đơn trước `shipped` (khách hoặc staff) giải phóng `stockReserved` trên từng `variantId` (`inventoryState = released`).
  - `FR-08.4`: Mọi cập nhật tồn kho dùng conditional atomic update trên `inventoryState` đảm bảo idempotent.

- **FR-09 — Tài khoản Khách hàng:**
  - `FR-09.1`: Customer xem, chỉnh sửa hồ sơ cá nhân và đổi mật khẩu.
  - `FR-09.2`: Customer quản lý sổ địa chỉ giao hàng riêng (CRUD + đặt mặc định, không `postalCode`); sửa/xóa không ảnh hưởng snapshot đơn cũ.
  - `FR-09.3`: Customer xem lịch sử đơn (mới nhất trước) và chi tiết đơn gồm timeline, vận đơn, items snapshot, khối 7 trường `totals`, VietQR (nếu `bank_transfer` chưa trả) và nút tự hủy khi `pending`.

- **FR-10 — Bàn làm việc Employee:**
  - `FR-10.1`: Employee xem danh sách đơn, tìm theo `orderNo`/`shippingPhone`, lọc theo `orderStatus`/`paymentStatus`/khoảng ngày, xử lý trạng thái và nhập `carrierName`/`trackingCode`.
  - `FR-10.2`: Employee chỉ được xác nhận thanh toán `unpaid -> paid`; gửi `paid -> unpaid` trả `403 FORBIDDEN`.
  - `FR-10.3`: Employee kiểm duyệt Review (`approved`/`rejected`/xóa) và xem read-only thông tin coupon trong ngữ cảnh đơn.
  - `FR-10.4`: Employee bị chặn (`403`) khỏi toàn bộ route `/admin/*`.

- **FR-11 — Dashboard Admin & Cấu hình cửa hàng (`/admin/settings`):**
  - `FR-11.1`: Thay `/admin/theme` bằng `/admin/settings` (Admin-only) lưu `SiteSetting` gồm VietQR (`vietqrBankCode`, `vietqrAccountNumber`, `vietqrAccountName`), `defaultShippingFee` và `freeShippingThreshold` chung; công khai dữ liệu an toàn qua `GET /settings/public`.
  - `FR-11.2`: Dashboard Admin hiển thị tổng đơn & doanh thu hôm nay/tuần này (`SUM(totals.grandTotal)` của đơn `paymentStatus = paid` và `orderStatus != cancelled` theo `paidAt`), đếm đơn theo trạng thái và danh sách `lowStockVariants[]` (`availableStock <= lowStockThreshold`).
  - `FR-11.3`: Bộ lọc đơn `/admin/orders` hỗ trợ tìm theo `orderNo`, `shippingPhone`, `orderStatus`, `paymentStatus`, khoảng ngày (`fromDate`, `toDate`).

- **FR-12 — Quản trị Catalog, Biến thể & Hình ảnh WebP:**
  - `FR-12.1`: Admin CRUD, bật/tắt, soft delete Product và quản lý mảng `variants[]` inline (kiểm tra SKU unique toàn cục).
  - `FR-12.2`: Upload 1–6 ảnh sản phẩm (`/uploads/products`) và ảnh banner (`/uploads/banners`) qua `StorageService`, tự động resize/nén `.webp`, DB chỉ lưu URL/path metadata; hỗ trợ thay thế và xóa từng ảnh.

- **FR-13 — Quản trị Đơn hàng & Thanh toán thủ công:**
  - `FR-13.1`: Release 1 chỉ hỗ trợ `cod` và `bank_transfer` (loại bỏ `momo_manual`); đơn `bank_transfer` sinh mã VietQR chuẩn Napas động từ `SiteSetting` + `grandTotal` + `orderNo`.
  - `FR-13.2`: `unpaid -> paid` (Employee hoặc Admin) thiết lập `paidAt` và ghi `AuditLog`.
  - `FR-13.3`: `paid -> unpaid` (**chỉ Admin**) xóa `paidAt`, yêu cầu lý do/ghi chú và ghi `AuditLog`.

- **FR-14 — Quản trị Khách hàng:**
  - `FR-14.1`: Admin xem danh sách khách hàng, tìm theo tên, email, SĐT; xem hồ sơ và lịch sử đơn.
  - `FR-14.2`: Admin khóa/mở khóa (`active` ↔ `blocked`) tài khoản khách hàng; khi khóa thu hồi ngay mọi `RefreshSession` và ghi `AuditLog`.

- **FR-15 — Quản trị Nhân sự (Staff):**
  - `FR-15.1`: Admin xem danh sách nhân sự, tạo tài khoản `admin`/`employee`, đổi role, bật/tắt.
  - `FR-15.2`: Cấm Admin tự vô hiệu hóa hoặc tự đổi role chính mình; mọi thay đổi ghi `AuditLog`.

- **FR-16 — Khuyến mãi & Mã giảm giá:**
  - `FR-16.1`: Admin-only CRUD/bật-tắt/soft-delete Promotion & Coupon; Employee chỉ xem read-only trong ngữ cảnh đơn.
  - `FR-16.2`: Promotion hỗ trợ `percentage` (kèm `maxDiscountAmount`) hoặc `fixed_amount`, `[startAt, endAt]`, `minOrderTotal`, phạm vi `productIds`/`categoryIds`/`brandIds` và `tierCodes`.
  - `FR-16.3`: Coupon unique (case-insensitive), `usageLimitTotal`, `usageLimitPerCustomer`, tối đa 1 mã/đơn, thang 9 mã lỗi chi tiết ở server (`COUPON_NOT_FOUND`, `COUPON_INACTIVE`, `COUPON_NOT_STARTED`, `COUPON_EXPIRED`, `COUPON_TIER_INELIGIBLE`, `COUPON_MIN_ORDER_NOT_MET`, `COUPON_NOT_APPLICABLE`, `COUPON_USAGE_LIMIT_REACHED`, `COUPON_CUSTOMER_LIMIT_REACHED`); Guest dùng được mã công khai nhưng bị từ chối rõ nếu giới hạn `tierCodes` hoặc `usageLimitPerCustomer`.
  - `FR-16.4`: Lưu cố định khối 7 trường `totals` (`subtotal`, `discountAmount`, `couponRef`, `pointsRedeemed`, `pointsDiscountAmount`, `shippingFee`, `grandTotal`) tính tại server (`grandTotal >= 0`); hủy đơn trước `shipped` nhả `CouponRedemption` (`applied -> released`).

- **FR-17 — Wishlist, Reviews & Banners:**
  - `FR-17.1`: Wishlist bền vững theo Customer ở cấp `Product`, hiển thị giá/tồn kho thực tế, ẩn sản phẩm inactive mà không xóa dòng, hỗ trợ chuyển nhanh vào giỏ hàng (`{ variantId? }`).
  - `FR-17.2`: Reviews chỉ mở cho Customer có đơn **`delivered`** chứa sản phẩm (1 review/SP/khách, 1–5 sao + nội dung tùy chọn); tạo mới và chỉnh sửa đều vào `pending`, chỉ công khai và tổng hợp vào `ratingAverage`/`ratingCount` sau khi Employee/Admin duyệt `approved`.
  - `FR-17.3`: Admin quản lý Banners (ảnh WebP `/uploads/banners`, tiêu đề, link, `displayOrder`, `[startAt, endAt]`, bật/tắt, soft delete); storefront chỉ hiển thị banner hợp lệ trong khung giờ hiện tại.

- **FR-18 — Loyalty & 4 Hạng thành viên:**
  - `FR-18.1`: Số dư và tổng điểm tích lũy trọn đời luôn suy xuất từ append-only `LoyaltyLedger` (không lưu bộ đếm rời).
  - `FR-18.2`: Tích điểm 1 lần duy nhất khi đơn đạt **`delivered`** (bảo vệ bởi unique partial index `(orderId, type='accrual')`); công thức `earnBase = max(0, grandTotal - shippingFee)`, `basePoints = floor(earnBase / 1000)`, `awarded = floor(basePoints * tierEarnMultiplier)`.
  - `FR-18.3`: Đổi điểm tại Checkout (`10đ/điểm`, bội số `100`, không vượt số dư và tối đa `20%` subtotal; từ chối thẳng nếu vượt), trừ điểm khi tạo đơn.
  - `FR-18.4`: Hủy đơn trước `shipped` có `pointsRedeemed > 0` tự động ghi bút toán hoàn điểm (`type = 'refund'`) vào `LoyaltyLedger` (idempotent 1 lần/đơn).
  - `FR-18.5`: 4 hạng thành viên: Đồng (0 / 1.0x), Bạc (2.000 / 1.1x / freeship >= 500.000đ), Vàng (5.000 / 1.25x / freeship >= 300.000đ), Bạch Kim (15.000 / 1.5x / luôn freeship); ưu tiên ngưỡng freeship có lợi nhất giữa `SiteSetting` và hạng (tính trên `subtotal - discountAmount`).
  - `FR-18.6`: Chỉ Admin được điều chỉnh điểm thủ công kèm lý do bắt buộc và `AuditLog`.

- **FR-19 — Thông báo Vận hành & Audit Logging:**
  - `FR-19.1`: Telegram Bot nội bộ gửi thông báo bất đồng bộ khi có đơn hàng mới hoặc khách tự hủy đơn `pending`.
  - `FR-19.2`: Email xác nhận đơn gửi bất đồng bộ khi tạo đơn có `contactEmail` (kèm thông tin VietQR nếu `bank_transfer`).
  - `FR-19.3`: Lỗi gửi Telegram/Email xác nhận đơn được log an toàn nhưng không làm thất bại checkout/hủy đơn (riêng email đặt lại mật khẩu trả lỗi rõ nếu lỗi cấu hình).
  - `FR-19.4`: Mọi thao tác ghi của Employee/Admin đều ghi `AuditLog` bất biến (`actorId`, `actorRole`, `actorLabel`, `action`, `entityType`, `entityId`, `previousValue`, `nextValue`, `note`, `createdAt`).

### Yêu cầu Phi chức năng (Non-Functional Requirements)

- **NFR-01 — Bảo mật Xác thực & Mật khẩu:** Mật khẩu băm `bcryptjs`; Access JWT ngắn hạn + Refresh Token hash trong DB (`HttpOnly; SameSite` cookie) hỗ trợ rotation & reuse revocation; token đặt lại mật khẩu lưu hash, dùng 1 lần, hết hạn 15–30 phút.
- **NFR-02 — Bảo vệ Lớp API:** Bật `helmet` (`crossOriginResourcePolicy: cross-origin`), CORS whitelist (`credentials: true`) và rate limiting trả `429 RATE_LIMITED` theo chuẩn lỗi `{ error: { code, message, details? } }` cho `/auth/*`, `POST /orders`, `POST /orders/lookup`.
- **NFR-03 — Toàn vẹn Dữ liệu & Idempotency:** MongoDB multi-document transactions trên Replica Set (MongoDB Atlas trên production, single-node `rs0` trên dev/test/CI) kết hợp conditional atomic updates, atomic claim và `Idempotency-Key` cho checkout, tồn kho Variant (`inventoryState`), `CouponRedemption`, hoàn/đổi/tích điểm Loyalty và `AuditLog`/Review.
- **NFR-04 — Hiệu năng & Tối ưu Tài nguyên:** Mọi endpoint danh sách phân trang (`page >= 1`, `limit` 1–48, mặc định 12); ảnh upload tự động resize/nén `.webp`; loại bỏ `global.css` 61KB để tối ưu bundle frontend.
- **NFR-05 — Khả năng Vận hành, Observability & Backup:** Log lỗi không rò rỉ secrets/PII; thông báo Telegram/Email xác nhận đơn chạy async best-effort; tài liệu hóa & kiểm chứng deploy (DigitalOcean Droplet + Nginx + PM2 + MongoDB Atlas) kèm quy trình backup/restore định kỳ cho MongoDB và `/uploads`.
- **NFR-06 — Chất lượng & Kiểm chứng Hồi quy:** `npm run seed` idempotent; pass 100% `npm run typecheck`, `npm run lint`, `npm run build`, `npm run test`, `npm run smoke` và E2E Playwright phủ 4 hành trình (Guest, Customer, Employee, Admin) trên mobile & desktop.

### Yêu cầu Kiến trúc & Kỹ thuật Bổ sung (Additional Requirements)

- **Chiến lược Brownfield Refactor:** Tái cấu trúc & nâng cấp có chọn lọc trên nền `apps/api` (`Node.js + Express + TypeScript + MongoDB/Mongoose + Zod`) và `apps/web` (`React 18 + Vite 6 + TypeScript + React Router 6`) hiện có (không khởi tạo từ greenfield starter template).
- **Loại bỏ Legacy Artifacts:** Gỡ hoàn toàn `/admin/theme`, `GET /settings/theme`, `ThemeContext` đa theme, 2 theme thử nghiệm (`Minimal Apothecary`, `Botanical Emblem`), `global.css` 61KB và phương thức thanh toán `momo_manual`.
- **Hợp đồng Schema MongoDB (`docs/erd.md`):** Bổ sung `REFRESH_SESSIONS`, `PASSWORD_RESET_TOKENS`, `SITE_SETTINGS`; nhúng `variants[]` trong `PRODUCTS`; bổ sung `variantId` vào `CART_ITEMS`, `variantId`/`variantLabelSnapshot`/`skuSnapshot` vào `ORDER_ITEMS`, `carrierName`/`trackingCode` & `userId` nullable vào `ORDERS`; bỏ `postalCode` khỏi `ADDRESSES`/`ORDERS`; không có collection rời `PAYMENTS`, `ROLES`, `ROLE_PERMISSIONS`.
- **Quy ước REST API (`docs/api-spec.md`):** Route nghiệp vụ dưới `/api`; `/health`, `/sitemap.xml`, `/robots.txt`, `/uploads/**` ngoài `/api`; response chuẩn `{ data }` / `{ data, meta }` và lỗi `{ error: { code, message, details? } }` (`SCREAMING_SNAKE_CASE`).
- **Media Storage Abstraction:** Lưu cục bộ `/uploads/products` & `/uploads/banners` sau `StorageService` interface để sẵn sàng chuyển sang Cloudflare R2/S3 ở Release 2.
- **Seed & Domain Data:** Seed idempotent đủ 6 danh mục skincare tiếng Việt (Serum, Kem Dưỡng, Toner, Sữa Rửa Mặt, Mặt Nạ, Kem Chống Nắng), sản phẩm 1 & nhiều variant, variant sắp hết hàng, đơn Guest/Customer và coupon mẫu; tiền tệ `VND` số nguyên tính tại server.
- **Hạ tầng Triển khai:** DigitalOcean Droplet + Nginx (HTTPS/Certbot) + PM2 + MongoDB Atlas.

### Yêu cầu Thiết kế UX (UX Design Requirements)

- **UX-DR1 — Design Tokens `Botanical Editorial`:** Cấu hình đầy đủ 16 color tokens trong `apps/web/src/styles/index.css` (`#2F5D33` forest, `#234D2A` forest-dark, `#17261A` forest-deep, `#718A62` sage, `#94A984` sage-light, `#EDF1E4` sage-50, `#FAF9F4` ivory, `#F7F5EE` cream, `#ECE8DC` sand, `#DED9C9` sand-dark, `#FFFFFF` surface, `#E3DFD2` border, `#5E6B58` text-muted, `#D9A428` gold, `#B4552D` sale).
- **UX-DR2 — Typography & Type Scale tiếng Việt:** Font **Playfair Display** (Vietnamese subset) cho H1/H2/logo/editorial và **Inter** (Vietnamese subset) cho UI/nav/buttons/filters/prices; scale chuẩn (hero `clamp(2.4rem, 4.5vw, 3.4rem)`, H2 `clamp(1.7rem, 3vw, 2.3rem)`, body `16px/1.6`, eyebrow `11–12px` uppercase `letter-spacing: 0.16em`).
- **UX-DR3 — Shape, Elevation & Motion Guardrails:** Radii (`8px`, `14px`, `20px`, pill `999px`), shadows tiết chế (`--shadow-sm`, `--shadow-md` hover-only), cấm glassmorphism/neon/gradient gắt, motion `150–250ms ease` tôn trọng `prefers-reduced-motion`, icon SVG botanical nét mảnh.
- **UX-DR4 — Bộ Accessible UI Primitives (Radix/shadcn-style):** Xây dựng bộ component tái sử dụng trên Tailwind + Radix/shadcn-style (`Button` primary forest pill & outline 1px forest, `Input/Form`, `Select`, `Dialog`, `Drawer`, `Badge`, `Toast`, `Table`), xóa bỏ `global.css` 61KB.
- **UX-DR5 — Header & Section Rhythm:** Sticky header nền `--color-ivory` (~72px, hairline bottom border, logo serif + leaf mark, nav sans underline active, CTA xanh rừng); nhịp nền xen kẽ `--color-ivory` / `--color-cream` / `--color-sage-50` với padding dọc `72–96px`.
- **UX-DR6 — Product Card Standard:** Card nền trắng/off-white, viền `1px --color-border`, radius `14px`, ảnh `aspect-ratio: 4/5`, badge góc trên trái, sao `--color-gold`, giá `--color-forest` đậm, hover tinh tế (đậm viền + translate nhẹ).
- **UX-DR7 — Mobile-First Discovery & Filter Drawer:** Drawer bộ lọc gọn trên mobile cho danh mục, thương hiệu, loại da (`skinTypes` dễ chạm), khoảng giá, tình trạng còn hàng và sắp xếp; ảnh chỉ dùng local asset, không hotlink stock.
- **UX-DR8 — Product Detail Variant Selector & Sticky Mobile CTA:** Bộ chọn Variant cập nhật giá/tồn kho động (ẩn hoàn toàn khi chỉ có 1 variant mặc định, khóa variant hết hàng), sticky Add-to-Cart cho thao tác một tay trên mobile, trình bày rõ thành phần/công dụng/hướng dẫn sử dụng/review đã duyệt.
- **UX-DR9 — Cart Drawer & Guest/Customer Checkout UX:** Cart Drawer trượt mượt cập nhật số lượng và tổng tiền tức thì; Checkout gọn cho Guest & Customer (địa chỉ VN không `postalCode`, tùy chọn lưu địa chỉ, áp coupon & đổi điểm báo lỗi rõ).
- **UX-DR10 — VietQR Dynamic Payment & Order Lookup UX:** Màn hình xác nhận đơn `bank_transfer` và `/orders/lookup` hiển thị mã VietQR chuẩn Napas dễ quét kèm nút sao chép nhanh STK/số tiền/nội dung `orderNo`, timeline, vận đơn và nút tự hủy khi `pending`.
- **UX-DR11 — Operational Employee & Admin Workspace UX:** Bảng dữ liệu mật độ hợp lý tối ưu tốc độ thao tác, form sản phẩm quản lý `variants[]` inline + upload 1–6 ảnh WebP, dialog nhập `carrierName`/`trackingCode` khi chuyển `shipped`, ẩn/khóa nút đảo `paid -> unpaid` với Employee, xử lý đủ loading/empty/`401`/`403`/lỗi API.
- **UX-DR12 — Accessibility Compliance (WCAG AA):** Tương phản chữ `>= 4.5:1`, `:focus-visible` ring màu forest, semantic landmarks, skip link, điều hướng bàn phím đầy đủ, `<label>` cho mọi control và `alt` text cho toàn bộ hình ảnh.

### Bản đồ Phủ Yêu cầu (FR Coverage Map)

| FR | Epic phụ trách | Phạm vi chính |
| --- | --- | --- |
| `FR-01` | Epic 1 | Đăng ký/đăng nhập, Access JWT + `HttpOnly` Refresh Cookie rotation/revoke, Quên/Đặt lại mật khẩu Email, chặn user `blocked`/`inactive` |
| `FR-02` | Epic 1 | Exact RBAC (`customer`/`employee`/`admin`), tách `/api/employee/*` & `/api/admin/*`, `helmet`, CORS whitelist, rate limiting `429` |
| `FR-03` | Epic 2 | Schema `Product.variants[]`, tìm kiếm/lọc `skinTypes`/giá/còn hàng/sort, chi tiết & ẩn selector 1 variant, SEO meta/OG/`sitemap.xml` |
| `FR-04` | Epic 2 | Public `GET /categories`, `GET /brands`; Admin CRUD, soft delete, chặn xóa khi còn sản phẩm (`409`) |
| `FR-05` | Epic 3 | Guest Cart (`localStorage`) auto-merge khi login, Persistent Cart theo `(productId, variantId)`, kiểm tra `availableStock` |
| `FR-06` | Epic 3 | `POST /orders/preview` & `POST /orders` cho Guest (`userId = null`) + Customer, địa chỉ VN không `postalCode`, `/orders/lookup` công khai |
| `FR-07` | Epic 3, Epic 4 | Khách tự hủy `pending` (Epic 3); Staff xử lý `pending -> processing -> shipped -> delivered` kèm `carrierName`/`trackingCode` & `OrderStatusEvent` (Epic 4) |
| `FR-08` | Epic 3, Epic 4 | Dự trữ `stockReserved` khi checkout & nhả khi hủy (Epic 3); trừ `stockOnHand` khi `shipped` & tăng `soldCount` (Epic 4) qua conditional atomic update |
| `FR-09` | Epic 1, Epic 3 | Hồ sơ & đổi mật khẩu (Epic 1); sổ địa chỉ CRUD & lịch sử/chi tiết đơn hàng Customer (Epic 3) |
| `FR-10` | Epic 4, Epic 6 | Employee xử lý đơn, xác nhận `unpaid -> paid`, bị chặn `/admin/*` (Epic 4); Employee kiểm duyệt Review (Epic 6) |
| `FR-11` | Epic 1, Epic 4 | `/admin/settings` & `GET /settings/public` thay `/admin/theme` (Epic 1); Dashboard doanh thu `paidAt`, `lowStockVariants[]`, lọc đơn `/admin/orders` (Epic 4) |
| `FR-12` | Epic 2 | Admin CRUD Product + bảng `variants[]` inline, upload 1–6 ảnh `/uploads/products` nén `.webp` qua `StorageService` |
| `FR-13` | Epic 3, Epic 4 | Thanh toán `cod` & `bank_transfer` VietQR động bỏ `momo_manual` (Epic 3); Employee `unpaid -> paid`, chỉ Admin đảo `paid -> unpaid` (Epic 4) |
| `FR-14` | Epic 1 | Admin quản lý danh sách khách hàng, lịch sử đơn, khóa/mở khóa (`active` ↔ `blocked`) thu hồi ngay `RefreshSession` |
| `FR-15` | Epic 1 | Admin quản lý nhân sự (`admin`/`employee`), đổi role, bật/tắt, cấm tự khóa/đổi role chính mình |
| `FR-16` | Epic 5 | Admin CRUD Promotion/Coupon (Employee read-only), 9 mã lỗi server, Guest dùng mã công khai, khối 7 trường `totals`, nhả `CouponRedemption` khi hủy |
| `FR-17` | Epic 6 | Wishlist bền vững, Reviews chỉ cho đơn `delivered` qua kiểm duyệt, Banners theo lịch `[startAt, endAt]` nén `.webp` |
| `FR-18` | Epic 5 | Append-only `LoyaltyLedger`, tích điểm 1 lần tại `delivered`, đổi điểm tại checkout, tự hoàn điểm khi hủy trước `shipped`, 4 hạng & freeship tối ưu, Admin chỉnh điểm |
| `FR-19` | Epic 1, Epic 4 | `AuditLog` nền tảng cho mọi thao tác ghi staff (Epic 1); Telegram Bot alert & Email xác nhận đơn async best-effort (Epic 4) |

---

## Danh sách Epics (Epic List)

### Epic 1: Nền tảng Bảo mật, Xác thực, Phân quyền & Thiết lập Cửa hàng `Botanical Editorial`
Khách hàng, nhân viên và quản trị viên đăng ký/đăng nhập/khôi phục mật khẩu an toàn (Access JWT + `HttpOnly` Refresh Cookie, `helmet`, rate limiting), quản lý hồ sơ/khách hàng/nhân sự theo Exact RBAC có `AuditLog`; Admin cấu hình tài khoản VietQR & phí ship tại `/admin/settings` trên nền giao diện thống nhất `Botanical Editorial` (gỡ bỏ `/admin/theme` & `global.css` 61KB).
**FRs covered:** `FR-01`, `FR-02`, `FR-09` (hồ sơ/mật khẩu), `FR-11` (`/admin/settings`), `FR-14`, `FR-15`, `FR-19` (`AuditLog` nền tảng).
**NFRs / UX-DRs:** `NFR-01`, `NFR-02`, `NFR-04`, `UX-DR1`–`UX-DR5`, `UX-DR12`.

### Epic 2: Khám phá Sản phẩm Skincare, Biến thể 1 trục, Quản trị Catalog & SEO
Khách hàng tìm kiếm, lọc theo loại da (`skinTypes`), xem chi tiết và chọn dung tích/phân loại (`variants[]`) mượt mà trên mobile, chia sẻ link chuẩn SEO/OG (`sitemap.xml`, `robots.txt`, bot OG tags); Admin quản lý danh mục, thương hiệu, sản phẩm kèm bảng `variants[]` inline và upload 1–6 ảnh tự động nén `.webp`.
**FRs covered:** `FR-03`, `FR-04`, `FR-12`.
**NFRs / UX-DRs:** `NFR-04`, `UX-DR6`, `UX-DR7`, `UX-DR8`, `UX-DR11` (catalog).

### Epic 3: Giỏ hàng, Thanh toán Guest/Customer, VietQR động & Tra cứu Đơn công khai
Cả Guest lẫn Customer thêm biến thể vào Cart Drawer (tự merge khi đăng nhập), quản lý sổ địa chỉ VN (không `postalCode`), đặt hàng COD hoặc quét mã VietQR động (loại bỏ `momo_manual`), tra cứu đơn tại `/orders/lookup` và tự hủy khi đơn còn `pending` với tồn kho cấp Variant luôn đồng bộ.
**FRs covered:** `FR-05`, `FR-06`, `FR-07` (tự hủy `pending`), `FR-08` (reserve/release), `FR-09` (sổ địa chỉ & lịch sử đơn), `FR-13` (COD + VietQR).
**NFRs / UX-DRs:** `NFR-03`, `UX-DR9`, `UX-DR10`.

### Epic 4: Vận hành Đơn hàng, Vận đơn, Đối soát Thanh toán & Thông báo Tức thì
Employee và Admin lọc/xử lý trọn vòng đời đơn (`pending -> processing -> shipped` kèm `carrierName`/`trackingCode` `-> delivered` hoặc hủy trước `shipped`), đối soát thanh toán đúng phân quyền (`paid -> unpaid` chỉ Admin), theo dõi Dashboard doanh thu (`paidAt`) & cảnh báo `lowStockVariants[]`, và nhận thông báo async qua Telegram Bot & Email xác nhận đơn.
**FRs covered:** `FR-07` (staff workflow & vận đơn), `FR-08` (deduct tại `shipped`), `FR-10` (orders), `FR-11` (dashboard & lọc đơn), `FR-13` (đối soát/đảo thanh toán), `FR-19` (Telegram, Email, Audit Log).
**NFRs / UX-DRs:** `NFR-03`, `NFR-05`, `UX-DR11`.

### Epic 5: Khuyến mãi, Mã giảm giá, Loyalty & 4 Hạng thành viên
Khách hàng áp mã giảm giá (kể cả Guest với mã công khai), hưởng ngưỡng freeship tốt nhất theo hạng thành viên, đổi điểm khi thanh toán, tự động nhận hoàn điểm khi hủy trước `shipped` và tích điểm 1 lần duy nhất khi đơn `delivered`; Admin toàn quyền quản trị Promotions, Coupons, 4 Hạng thành viên và điều chỉnh điểm thủ công có kiểm toán.
**FRs covered:** `FR-16`, `FR-18`.
**NFRs / UX-DRs:** `NFR-03`, `UX-DR9`, `UX-DR11`.

### Epic 6: Gắn kết Khách hàng (Wishlist, Reviews `delivered`, Banners) & Kiểm chứng Go-Live
Khách hàng lưu Wishlist bền vững, viết đánh giá xác thực sau khi nhận hàng (`delivered`) qua hàng đợi kiểm duyệt của Employee/Admin, xem Banner theo lịch; đồng thời toàn hệ thống vượt qua kiểm chứng hồi quy tự động (API tests, `npm run smoke`, E2E Playwright 4 hành trình mobile/desktop) và sẵn sàng vận hành production trên Droplet + MongoDB Atlas kèm quy trình backup/restore.
**FRs covered:** `FR-10` (review moderation), `FR-17`.
**NFRs / UX-DRs:** `NFR-05`, `NFR-06`, `UX-DR5`, `UX-DR6`, `UX-DR8`, `UX-DR11`, `UX-DR12`.


---

## Epic 1: Nền tảng Bảo mật, Xác thực, Phân quyền & Thiết lập Cửa hàng `Botanical Editorial`

Khách hàng, nhân viên và quản trị viên đăng ký/đăng nhập/khôi phục mật khẩu an toàn (Access JWT + `HttpOnly` Refresh Cookie, `helmet`, rate limiting), quản lý hồ sơ/khách hàng/nhân sự theo Exact RBAC có `AuditLog`; Admin cấu hình tài khoản VietQR & phí ship tại `/admin/settings` trên nền giao diện thống nhất `Botanical Editorial` (gỡ bỏ `/admin/theme` & `global.css` 61KB).

### Story 1.1: Thiết lập Hệ thống Giao diện `Botanical Editorial` & Gỡ bỏ Theme Cũ

As a người dùng truy cập DrDo.vn (Guest, Customer, Employee, Admin),
I want trải nghiệm giao diện nhất quán theo nhận diện `Botanical Editorial` đạt chuẩn tiếp cận WCAG AA,
So that mọi thao tác mua sắm và vận hành đều rõ ràng, hiện đại và đồng nhất thương hiệu.

**Acceptance Criteria:**

**Given** dự án `apps/web` đang sử dụng `global.css` 61KB và cơ chế đa theme (`/admin/theme`, `Minimal Apothecary`, `Botanical Emblem`)
**When** cài đặt Tailwind CSS, nạp 16 design tokens trong `apps/web/src/styles/index.css` (`#2F5D33`, `#FAF9F4`, `#718A62`, `#D9A428`, `#B4552D`...), font Playfair Display + Inter (Vietnamese subset) và xây dựng bộ Accessible UI Primitives (Radix/shadcn-style: `Button` primary pill & outline, `Input/Form`, `Select`, `Dialog`, `Drawer`, `Badge`, `Toast`, `Table`)
**Then** toàn bộ layout gốc hiển thị đúng màu sắc, type scale, radii (`8px`/`14px`/`20px`/`999px`), shadows tiết chế và nhịp nền xen kẽ (`ivory`/`cream`/`sage-50`), không có glassmorphism hay neon (`UX-DR1`–`UX-DR4`, `UX-DR5`)
**And** `global.css` 61KB, route `/admin/theme`, `GET /settings/theme`, `ThemeContext` đa theme cùng toàn bộ asset của `Minimal Apothecary` và `Botanical Emblem` được gỡ bỏ hoàn toàn (`NFR-04`).

**Given** người dùng điều hướng bằng bàn phím hoặc trình đọc màn hình trên storefront và layout quản trị
**When** nhấn `Tab` qua các thành phần tương tác trên header sticky (~72px) và nội dung trang
**Then** có skip-to-content link, semantic landmarks (`header`, `nav`, `main`, `footer`), `:focus-visible` ring màu forest rõ ràng, mọi input có `<label>`, mọi ảnh có `alt` và độ tương phản văn bản đạt `>= 4.5:1` (`UX-DR12`)
**And** hiệu ứng chuyển động (`150–250ms ease`) tôn trọng `prefers-reduced-motion` (`UX-DR3`).

### Story 1.2: Nâng cấp Xác thực Phiên (Access JWT + `HttpOnly` Refresh Cookie Rotation) & Lớp Bảo vệ API

As a người dùng DrDo.vn (Customer, Employee, Admin),
I want đăng ký, đăng nhập và duy trì phiên làm việc an toàn với tự động xoay vòng token và bảo vệ chống lạm dụng API,
So that tài khoản và hệ thống không bị đánh cắp phiên hoặc tấn công brute-force.

**Acceptance Criteria:**

**Given** một khách mới gửi `POST /api/auth/register` kèm `{ email, password (8–128), fullName, phone? }` và cố tình đính kèm `roles: ['admin']` hoặc `status: 'active'`
**When** hệ thống xử lý đăng ký
**Then** tài khoản luôn được tạo với `roles: ['customer']`, mật khẩu băm bằng `bcryptjs`, tạo bản ghi `RefreshSession` lưu `tokenHash` + `familyId` trong MongoDB, set cookie `drdo_refresh_token` (`HttpOnly; SameSite; path=/api/auth`) và trả `201 { data: { token, user } }` (`FR-01.1`, `NFR-01`).

**Given** người dùng hợp lệ (Customer, Employee hoặc Admin) gửi `POST /api/auth/login`
**When** thông tin đăng nhập chính xác và tài khoản `status = 'active'`
**Then** trả Access Token ngắn hạn + set `HttpOnly` refresh cookie và lưu `RefreshSession` (`FR-01.2`)
**And** nếu tài khoản ở trạng thái `blocked` hoặc `inactive`, trả `403 ACCOUNT_BLOCKED` hoặc `403 ACCOUNT_INACTIVE` và không cấp phiên (`FR-01.7`).

**Given** phiên đang có cookie `drdo_refresh_token` hợp lệ
**When** client gọi `POST /api/auth/refresh`
**Then** hệ thống xoay vòng (rotation) tạo `RefreshSession` mới cùng `familyId`, đánh dấu phiên cũ `revokedAt` + `replacedByHash`, trả Access Token mới kèm cookie mới (`FR-01.3`)
**And** nếu một token đã bị xoay vòng bị tái sử dụng, hệ thống thu hồi toàn bộ chuỗi `RefreshSession` cùng `familyId`, xóa cookie và trả `401 REFRESH_TOKEN_REUSED` (`FR-01.3`).

**Given** client gọi `POST /api/auth/logout` hoặc gặp `401` do Access Token hết hạn trên `apps/web`
**When** logout hoặc interceptor frontend xử lý `401`
**Then** `POST /api/auth/logout` thu hồi `RefreshSession` hiện tại, xóa cookie và trả `{ data: { ok: true } }` (`FR-01.4`)
**And** API client trên web tự động gọi `/api/auth/refresh` một lần minh bạch trước khi chuyển về màn hình `LoginPage` (`Botanical Editorial`).

**Given** request gọi vào các route API bảo vệ hoặc vượt ngưỡng tần suất
**When** request ẩn danh, sai exact role (`admin` không mặc nhiên là `employee`) hoặc vượt rate limit trên `/api/auth/*` (và sẵn middleware áp dụng cho `POST /api/orders`, `POST /api/orders/lookup`)
**Then** ẩn danh nhận `401`, sai role nhận `403 FORBIDDEN`, vượt ngưỡng nhận `429 RATE_LIMITED` đúng chuẩn `{ error: { code, message, details? } }` (`FR-02.1`–`FR-02.3`, `FR-02.5`)
**And** mọi response mang security headers từ `helmet` (`crossOriginResourcePolicy: cross-origin`) và tuân thủ CORS whitelist (`credentials: true`) (`NFR-02`).

### Story 1.3: Hồ sơ Cá nhân, Đổi mật khẩu & Quên/Đặt lại Mật khẩu qua Email

As a người dùng đã đăng ký tài khoản,
I want xem/sửa thông tin cơ bản, đổi mật khẩu hoặc đặt lại mật khẩu qua liên kết Email khi quên,
So that tôi luôn duy trì được quyền kiểm soát tài khoản an toàn.

**Acceptance Criteria:**

**Given** người dùng đã đăng nhập với Access Token hợp lệ
**When** gọi `GET /api/auth/me` hoặc `PATCH /api/auth/me` (`{ fullName?, phone? }`)
**Then** trả và cập nhật đúng thông tin hồ sơ của chính người dùng đó mà không cho phép thay đổi `roles` hoặc `status` (`FR-01.5`, `FR-09.1`).

**Given** người dùng đã đăng nhập gọi `PATCH /api/auth/password` với `{ currentPassword, newPassword }`
**When** `currentPassword` khớp và `newPassword` hợp lệ (8–128 ký tự)
**Then** cập nhật `passwordHash` mới và thu hồi toàn bộ `RefreshSession` cũ của người dùng đó (`FR-01.5`).

**Given** người dùng nhập email tại màn hình `/forgot-password` và gửi `POST /api/auth/forgot-password`
**When** email tồn tại trong hệ thống
**Then** sinh token ngẫu nhiên, lưu bản băm trong `PasswordResetToken` (dùng 1 lần, `expiresAt` sau 15–30 phút), gửi email kèm link `/reset-password?token=...` và trả `200 { data: { ok: true } }` (`FR-01.6`)
**And** nếu email không tồn tại, vẫn trả `200 { data: { ok: true } }` với thông điệp trung lập để tránh lộ danh sách email; riêng trường hợp dịch vụ email lỗi cấu hình, trả lỗi rõ ràng (`FR-19.3`).

**Given** người dùng mở `/reset-password?token=...` và gửi `POST /api/auth/reset-password` với `{ token, newPassword }`
**When** token hợp lệ, chưa dùng (`usedAt = null`) và chưa hết hạn
**Then** cập nhật mật khẩu mới, đánh dấu `usedAt`, thu hồi toàn bộ `RefreshSession` của user và hiển thị thông báo thành công để đăng nhập lại (`FR-01.6`)
**And** nếu token sai, đã dùng hoặc hết hạn, trả `400 INVALID_RESET_TOKEN`.

### Story 1.4: Cấu hình Cửa hàng (`/admin/settings`) & Nền tảng Kiểm toán (`AuditLog`)

As an Admin,
I want cấu hình thông tin ngân hàng VietQR, phí ship mặc định và ngưỡng freeship chung tại `/admin/settings` kèm nhật ký kiểm toán bất biến cho mọi thao tác quản trị,
So that storefront/checkout dùng cấu hình chuẩn xác và mọi thay đổi của nhân sự đều truy vết được.

**Acceptance Criteria:**

**Given** Admin đăng nhập và truy cập `/admin/settings` (`GET/PATCH /api/admin/settings`)
**When** Admin cập nhật `{ vietqrBankCode, vietqrAccountNumber, vietqrAccountName, defaultShippingFee, freeShippingThreshold (VND hoặc null) }`
**Then** dữ liệu được kiểm định bằng Zod, lưu vào collection `SITE_SETTINGS`, đồng thời ghi bản ghi bất biến vào `AUDIT_LOGS` chứa đầy đủ `actorId`, `actorRole`, `actorLabel`, `action`, `entityType`, `entityId`, `previousValue`, `nextValue`, `note`, `createdAt` (`FR-11.1`, `FR-19.4`).

**Given** bất kỳ khách hàng hoặc storefront nào gọi `GET /api/settings/public`
**When** endpoint được gọi (kể cả không đăng nhập)
**Then** trả `{ data: { vietqr: { bankCode, accountNumber, accountName }, shipping: { defaultFee, freeShippingThreshold }, updatedAt } }` mà không lộ thông tin nội bộ (`FR-11.1`).

**Given** Employee hoặc Customer cố gọi `/api/admin/settings` hoặc `/api/admin/audit-logs`
**When** request gửi kèm token của Employee hoặc Customer
**Then** backend trả `403 FORBIDDEN` (`FR-02.2`, `FR-02.3`).

**Given** Admin mở trang Nhật ký Kiểm toán (`AdminAuditLogsPage` / `GET /api/admin/audit-logs`)
**When** lọc theo `entityType`, `action`, `actor` và phân trang
**Then** hiển thị danh sách bản ghi kiểm toán mới nhất trước, có `previousValue`/`nextValue`, chỉ đọc (không có API sửa hoặc xóa `AuditLog`) (`FR-19.4`).

### Story 1.5: Quản trị Tài khoản Khách hàng & Thu hồi Phiên tức thì

As an Admin,
I want tìm kiếm khách hàng, xem hồ sơ/lịch sử đơn và khóa hoặc mở khóa tài khoản khách hàng,
So that tôi xử lý kịp thời tài khoản gian lận và thu hồi quyền truy cập ngay lập tức.

**Acceptance Criteria:**

**Given** Admin mở màn hình Quản lý Khách hàng (`AdminCustomersPage` / `GET /api/admin/customers`)
**When** tìm kiếm theo tên, email hoặc số điện thoại và phân trang
**Then** trả danh sách tài khoản role `customer` kèm trạng thái (`active`/`blocked`), số đơn và cho phép mở chi tiết hồ sơ + lịch sử đơn (`GET /api/admin/customers/:id`) (`FR-14.1`).

**Given** một khách hàng đang đăng nhập và có `RefreshSession` hoạt động
**When** Admin gọi `PATCH /api/admin/customers/:id/status` để chuyển sang `blocked` (kèm ghi chú)
**Then** trạng thái khách chuyển thành `blocked`, toàn bộ `RefreshSession` của khách bị thu hồi ngay lập tức, ghi `AuditLog` (`FR-14.2`, `FR-19.4`)
**And** mọi request kế tiếp bằng Access Token hoặc Refresh Token của khách hàng đó đều bị từ chối (`401`/`403 ACCOUNT_BLOCKED`) (`FR-01.7`).

**Given** khách hàng đang ở trạng thái `blocked`
**When** Admin chuyển lại sang `active`
**Then** ghi `AuditLog` và khách hàng có thể đăng nhập lại bình thường (`FR-14.2`).

### Story 1.6: Quản trị Nhân sự (`admin` / `employee`) với Ràng buộc Chống Tự Khóa

As an Admin,
I want tạo tài khoản nhân sự, thay đổi vai trò `admin`/`employee` và bật/tắt trạng thái hoạt động an toàn,
So that phân quyền vận hành rõ ràng và quản trị viên không thể vô tình tự khóa tài khoản của chính mình.

**Acceptance Criteria:**

**Given** Admin mở màn hình Quản lý Nhân sự (`AdminStaffPage` / `GET /api/admin/staff`)
**When** Admin tạo mới nhân sự (`POST /api/admin/staff`) với `{ email, password, fullName, phone?, role: 'admin' | 'employee' }`
**Then** tài khoản được tạo với đúng exact role được chọn, mật khẩu băm `bcryptjs` và ghi `AuditLog` (`FR-15.1`, `FR-19.4`).

**Given** Admin cập nhật nhân sự khác (`PATCH /api/admin/staff/:id`) để đổi role (`admin` ↔ `employee`) hoặc vô hiệu hóa (`inactive`)
**When** lưu thay đổi
**Then** cập nhật thành công, nếu chuyển sang `inactive` thì thu hồi ngay mọi `RefreshSession` của nhân sự đó và ghi `AuditLog` (`FR-15.1`, `FR-01.7`).

**Given** Admin đang đăng nhập bằng tài khoản `A`
**When** Admin cố gọi `PATCH /api/admin/staff/:A` để tự đổi role hoặc tự vô hiệu hóa tài khoản `A`
**Then** backend từ chối với mã `400` và thông báo rõ không được tự khóa hoặc tự đổi quyền chính mình; UI cũng vô hiệu hóa nút thao tác tương ứng trên dòng của chính Admin đang đăng nhập (`FR-15.2`).


---

## Epic 2: Khám phá Sản phẩm Skincare, Biến thể 1 trục, Quản trị Catalog & SEO

Khách hàng tìm kiếm, lọc theo loại da (`skinTypes`), xem chi tiết và chọn dung tích/phân loại (`variants[]`) mượt mà trên mobile, chia sẻ link chuẩn SEO/OG (`sitemap.xml`, `robots.txt`, bot OG tags); Admin quản lý danh mục, thương hiệu, sản phẩm kèm bảng `variants[]` inline và upload 1–6 ảnh tự động nén `.webp`.

### Story 2.1: Quản trị Danh mục (Category) & Thương hiệu (Brand) với Ràng buộc Tham chiếu

As an Admin (và khách hàng duyệt danh mục),
I want tạo, chỉnh sửa, bật/tắt và xóa mềm Danh mục và Thương hiệu skincare với cơ chế chặn xóa khi còn sản phẩm tham chiếu,
So that cấu trúc phân loại cửa hàng luôn đồng bộ và không làm mất liên kết dữ liệu sản phẩm.

**Acceptance Criteria:**

**Given** bất kỳ người dùng nào truy cập storefront
**When** gọi `GET /api/categories` hoặc `GET /api/brands`
**Then** chỉ trả các bản ghi có `isActive = true` và `isDeleted = false`, sắp xếp theo `displayOrder` (`FR-04.1`).

**Given** Admin đăng nhập và truy cập quản trị Danh mục/Thương hiệu (`/api/admin/categories*`, `/api/admin/brands*`)
**When** Admin tạo mới (unique `slug`, `name` cho Brand), chỉnh sửa, bật/tắt hoặc xóa mềm một Category/Brand không còn sản phẩm tham chiếu
**Then** thao tác thành công, cập nhật DB và ghi `AuditLog` (`FR-04.2`, `FR-19.4`, `UX-DR11`).

**Given** một Category hoặc Brand vẫn còn ít nhất 1 `Product` chưa xóa (`isDeleted = false`) tham chiếu tới
**When** Admin gửi yêu cầu xóa Category/Brand đó
**Then** backend từ chối và trả `409 CATEGORY_IN_USE` hoặc `409 BRAND_IN_USE` với thông điệp tiếng Việt rõ ràng trên UI (`FR-04.3`).

### Story 2.2: Chuẩn hóa `StorageService` Nén Ảnh `.webp` & Quản trị Sản phẩm kèm Biến thể 1 trục (`variants[]`)

As an Admin,
I want quản lý sản phẩm mỹ phẩm kèm bảng biến thể 1 trục (`variants[]`) inline và tải lên 1–6 ảnh sản phẩm tự động nén sang `.webp`,
So that giá, SKU và tồn kho được kiểm soát chính xác ở cấp biến thể còn ảnh tải lên luôn tối ưu dung lượng.

**Acceptance Criteria:**

**Given** schema `PRODUCTS` được nâng cấp theo `docs/erd.md`
**When** Admin tạo hoặc cập nhật sản phẩm qua `/api/admin/products*` và `AdminProductFormPage` (`Botanical Editorial`)
**Then** sản phẩm bắt buộc có ít nhất 1 phần tử trong `variants[]`; mỗi variant có `_id`, `sku` (unique toàn cục, tự động chuẩn hóa uppercase), `label` (vd: `30ml`, `50ml`), `price`, `salePrice`, `effectivePrice`, `stockOnHand`, `stockReserved`, `availableStock`, `lowStockThreshold`, `imageUrl?`, `isActive`, `displayOrder` (`FR-03.1`, `FR-12.1`)
**And** form sản phẩm cho phép thêm, sửa, ẩn/bật hoặc xóa dòng variant inline, báo lỗi rõ nếu trùng `sku` hoặc xóa hết variant cuối cùng (`UX-DR11`) và ghi `AuditLog` cho mọi thao tác ghi (`FR-19.4`).

**Given** Admin tải lên 1–6 ảnh cho sản phẩm (hoặc thay thế/xóa từng ảnh) thông qua `StorageService`
**When** upload ảnh định dạng ảnh hợp lệ
**Then** `StorageService` tự động resize hợp lý và nén sang định dạng `.webp` lưu tại `/uploads/products` (phục vụ ngoài prefix `/api` qua `GET /uploads/**`), DB chỉ lưu URL/path metadata và giữ nguyên interface `StorageService` để Release 2 dễ chuyển sang R2/S3 (`FR-12.2`, `NFR-04`)
**And** vượt quá 6 ảnh hoặc sai định dạng file bị từ chối rõ ràng với mã lỗi `400`.

**Given** nhà phát triển chạy `npm run seed` hai lần liên tiếp trên môi trường local
**When** script seed hoàn tất
**Then** dữ liệu hoàn toàn idempotent, phủ đủ 6 danh mục skincare tiếng Việt (Serum, Kem Dưỡng, Toner, Sữa Rửa Mặt, Mặt Nạ, Kem Chống Nắng), gồm sản phẩm 1 variant, sản phẩm nhiều variant dung tích và variant có `availableStock <= lowStockThreshold` (`NFR-06`).

### Story 2.3: Khám phá Storefront, Tìm kiếm & Bộ lọc Skincare Mobile-First (`skinTypes`, Giá, Còn hàng)

As a Guest hoặc Customer,
I want duyệt trang chủ và danh sách sản phẩm phân trang, tìm kiếm theo tên/mô tả/SKU biến thể và lọc theo danh mục, thương hiệu, loại da (`skinTypes`), khoảng giá, tình trạng còn hàng và sắp xếp,
So that tôi dễ dàng tìm đúng sản phẩm skincare phù hợp với nhu cầu và loại da trên cả mobile lẫn desktop.

**Acceptance Criteria:**

**Given** storefront gọi `GET /api/products` với các tham số `page`, `limit`, `q`, `category`, `brand`, `skinTypes` (comma-separated), `minPrice`, `maxPrice`, `availability` (`all | in_stock | out_of_stock`), `sort` (`newest | price_asc | price_desc | popular`)
**When** backend truy vấn danh sách sản phẩm
**Then** chỉ trả sản phẩm `isActive = true`, `isDeleted = false` và có tối thiểu 1 variant `isActive = true`, phân trang đúng chuẩn `{ data, meta: { page, limit, total, totalPages, hasNextPage, hasPrevPage } }` (`page >= 1`, `limit` 1–48, mặc định 12) (`FR-03.2`, `FR-03.3`, `NFR-04`)
**And** `q` khớp cả `name`, `shortDescription`, `slug` và `variants.sku`; giá hiển thị và trạng thái còn hàng tính từ các variant đang active (`FR-03.3`).

**Given** khách hàng mở `HomePage` (`GET /api/products/featured` trả `bestSellers`, `newArrivals`, `onSale`) và `ProductListPage` trên mobile và desktop
**When** duyệt sản phẩm và tương tác với bộ lọc
**Then** Product Card tuân thủ `UX-DR6` (nền trắng/off-white, viền `1px --color-border`, bo góc `14px`, ảnh `aspect-ratio: 4/5` local asset không hotlink, badge góc trên trái, sao `--color-gold`, giá đậm `--color-forest`, hover nhẹ)
**And** trên mobile, bộ lọc (gồm chip chọn `skinTypes` dễ chạm, danh mục, thương hiệu, giá, còn hàng, sắp xếp) mở mượt trong Filter Drawer (`UX-DR7`) với đủ trạng thái loading/empty.

### Story 2.4: Trang Chi tiết Sản phẩm Skincare & Bộ chọn Biến thể 1 trục

As a Guest hoặc Customer,
I want xem đầy đủ thông tin mỹ phẩm (ảnh, thành phần, công dụng, hướng dẫn sử dụng, loại da, đánh giá đã duyệt) và chọn phân loại/dung tích với giá và tồn kho cập nhật tức thì,
So that tôi hiểu rõ sản phẩm và chọn đúng biến thể còn hàng trước khi mua.

**Acceptance Criteria:**

**Given** khách mở `/products/:slug` (`GET /api/products/:slug` và `GET /api/products/:slug/related` trả tối đa 4 sản phẩm liên quan)
**When** sản phẩm hợp lệ (`isActive = true`, `isDeleted = false`, có >= 1 active variant)
**Then** trang chi tiết hiển thị bộ ảnh sản phẩm, `shortDescription`, `description`, `ingredients`, `benefits[]`, `usageInstructions`, `skinTypes[]`, `ratingAverage`/`ratingCount` và khu vực đánh giá `approved` (`FR-03.4`, `UX-DR8`)
**And** nếu sản phẩm ngưng bán, đã xóa hoặc không có variant active, trả `404` và hiển thị trạng thái không tìm thấy rõ ràng (`FR-03.2`).

**Given** sản phẩm có từ 2 variant active trở lên
**When** khách bấm chọn từng variant trong bộ chọn phân loại/dung tích
**Then** giá (`price`, `salePrice`, `effectivePrice`), SKU, ảnh biến thể (nếu có) và trạng thái tồn kho cập nhật tức thì (`FR-03.4`, `UX-DR8`)
**And** các variant có `availableStock <= 0` hoặc `isActive = false` hiển thị rõ trạng thái hết hàng và bị khóa không cho thêm vào giỏ/checkout (`FR-03.5`).

**Given** sản phẩm chỉ có đúng 1 variant mặc định đang active
**When** trang chi tiết hiển thị
**Then** ẩn hoàn toàn khối chọn Variant trên giao diện và tự động gắn `variantId` mặc định cho thao tác thêm giỏ hàng (`FR-03.4`, `UX-DR8`)
**And** trên mobile hiển thị thanh sticky Add-to-Cart ở cạnh dưới để thao tác thuận tiện bằng một tay (`UX-DR8`).

### Story 2.5: SEO Cơ bản (`sitemap.xml`, `robots.txt`, Dynamic Meta/OG & Bot OG Injection)

As a chủ cửa hàng và khách hàng chia sẻ liên kết sản phẩm trên Facebook/Zalo,
I want công cụ tìm kiếm lập chỉ mục đầy đủ sản phẩm/danh mục đang bán và link chia sẻ hiển thị đúng ảnh, tên và giá sản phẩm,
So that tăng khả năng khám phá tự nhiên và độ tin cậy khi chia sẻ trên mạng xã hội.

**Acceptance Criteria:**

**Given** công cụ tìm kiếm hoặc người dùng gọi `GET /robots.txt` và `GET /sitemap.xml` (nằm ngoài prefix `/api`)
**When** request hoàn tất
**Then** cả hai trả `200` với content-type hợp lệ (`text/plain`, `application/xml`), trong đó `sitemap.xml` sinh động danh sách URL trang chủ, các danh mục active và các sản phẩm `isActive = true && isDeleted = false` (`FR-03.6`).

**Given** người dùng duyệt các trang trên `apps/web` (Home, Product List, Product Detail)
**When** chuyển tuyến đến `/products/:slug`
**Then** `<title>`, `meta[name="description"]`, `og:title`, `og:description`, `og:image` được cập nhật động khớp với sản phẩm hiện tại (`FR-03.6`).

**Given** bot crawler của Facebook (`facebookexternalhit`) hoặc Zalo (`Zalo`) gửi `GET /products/:slug`
**When** middleware phía server nhận diện user-agent bot
**Then** trả về HTML có sẵn đầy đủ thẻ OpenGraph (`og:title`, `og:description`, `og:image`, `og:url`, giá sản phẩm) khớp với sản phẩm active thay vì vỏ SPA rỗng (`FR-03.6`).


---

## Epic 3: Giỏ hàng, Thanh toán Guest/Customer, VietQR động & Tra cứu Đơn công khai

Cả Guest lẫn Customer thêm biến thể vào Cart Drawer (tự merge khi đăng nhập), quản lý sổ địa chỉ VN (không `postalCode`), đặt hàng COD hoặc quét mã VietQR động (loại bỏ `momo_manual`), tra cứu đơn tại `/orders/lookup` và tự hủy khi đơn còn `pending` với tồn kho cấp Variant luôn đồng bộ.

### Story 3.1: Giỏ hàng Biến thể (`Guest Cart` tự gộp & `Persistent Cart`) cùng Cart Drawer

As a Guest hoặc Customer,
I want thêm, chỉnh số lượng và xóa từng phân loại/biến thể sản phẩm ngay trong Cart Drawer, đồng thời tự động gộp giỏ vãng lai vào tài khoản khi đăng nhập,
So that tôi quản lý sản phẩm muốn mua mượt mà mà không bị mất giỏ hàng.

**Acceptance Criteria:**

**Given** khách vãng lai (chưa đăng nhập) chọn một variant còn hàng trên storefront
**When** thêm vào giỏ, tăng/giảm số lượng hoặc xóa dòng trong `CartDrawer` (`Botanical Editorial`)
**Then** giỏ hàng được lưu vào `localStorage` theo cặp `(productId, variantId, qty)`, tự động cộng dồn khi thêm trùng biến thể và tính lại tổng tiền tức thì (`FR-05.1`, `FR-05.4`, `UX-DR9`).

**Given** khách vãng lai có sẵn sản phẩm trong `localStorage` và thực hiện đăng nhập thành công bằng tài khoản `customer`
**When** quá trình đăng nhập hoàn tất
**Then** frontend tự động gộp từng `(productId, variantId, qty)` vào Persistent Cart trên server (`POST /api/cart/items`) trong giới hạn `availableStock` của từng variant và dọn `localStorage` (`FR-05.1`).

**Given** Customer đã đăng nhập thao tác trên Persistent Cart (`GET /api/cart`, `POST /api/cart/items`, `PATCH /api/cart/items/:id`, `DELETE /api/cart/items/:id`)
**When** thêm trùng `(productId, variantId)` hoặc cố thêm sản phẩm/variant ngưng bán hoặc vượt `availableStock`
**Then** thêm trùng sẽ cộng dồn `qty` và cập nhật `unitPriceSnapshot` theo `effectivePrice` mới nhất (`FR-05.2`)
**And** sản phẩm/variant ngưng bán hoặc vượt `availableStock` bị từ chối với thông báo lỗi rõ ràng (`FR-05.3`); Employee/Admin gọi `/api/cart*` nhận `403 FORBIDDEN`.

### Story 3.2: Sổ Địa chỉ Giao hàng Việt Nam cho Khách hàng (Không `postalCode`)

As a Customer,
I want quản lý sổ địa chỉ giao hàng Việt Nam (tạo, sửa, xóa, đặt mặc định) trong tài khoản,
So that tôi chọn nhanh địa chỉ khi đặt hàng mà không ảnh hưởng dữ liệu của các đơn đã đặt trước đó.

**Acceptance Criteria:**

**Given** Customer đăng nhập và mở mục Sổ địa chỉ trong `AccountLayout` (`GET/POST/PATCH/DELETE /api/addresses*`, `PATCH /api/addresses/:id/default`)
**When** tạo hoặc chỉnh sửa địa chỉ với `{ fullName, phone, line1, line2?, ward, district, province, isDefault? }`
**Then** hệ thống lưu đúng cấu trúc địa chỉ Việt Nam (**không yêu cầu hay lưu `postalCode`**) và khi đặt 1 địa chỉ làm mặc định thì các địa chỉ khác của user tự bỏ cờ `isDefault` (`FR-09.2`, `FR-06.2`).

**Given** Customer sửa hoặc xóa một địa chỉ đã từng dùng cho đơn hàng cũ
**When** xem lại chi tiết đơn hàng cũ
**Then** thông tin giao hàng snapshot trên đơn hàng cũ giữ nguyên bất biến (`FR-09.2`)
**And** Customer không thể đọc/sửa/xóa địa chỉ của người dùng khác (`403`/`404`).

### Story 3.3: Đặt hàng Guest & Customer (`POST /orders/preview`, `POST /orders`) & Dự trữ Tồn kho Variant

As a Guest hoặc Customer,
I want xem trước tổng tiền chuẩn xác ở server và đặt hàng (không cần tạo tài khoản với Guest) theo phương thức COD hoặc chuyển khoản ngân hàng,
So that tôi hoàn tất mua hàng nhanh chóng với giá, phí ship và tồn kho biến thể được bảo toàn.

**Acceptance Criteria:**

**Given** Guest (gửi `items: [{ productId, variantId, qty }]`) hoặc Customer (dùng Persistent Cart) gọi `POST /api/orders/preview`
**When** server tính toán tổng tiền
**Then** trả về khối 7 trường `totals` (`subtotal`, `discountAmount`, `couponRef`, `pointsRedeemed`, `pointsDiscountAmount`, `shippingFee`, `grandTotal`) bằng `VND` số nguyên tính hoàn toàn tại server, trong đó `shippingFee` áp dụng `defaultShippingFee` và `freeShippingThreshold` đọc từ `SiteSetting` (`FR-06.1`, `FR-11.1`).

**Given** Guest hoặc Customer gửi `POST /api/orders` (có áp dụng rate limit `429 RATE_LIMITED`) với `paymentMethod` thuộc `'cod' | 'bank_transfer'` và đầy đủ thông tin giao hàng không có `postalCode` (`contactEmail` tùy chọn với Guest)
**When** mọi variant trong đơn đang active và đủ `availableStock`
**Then** hệ thống thực hiện conditional atomic update cộng `stockReserved` trên đúng từng `variantId` (nếu một dòng thiếu hàng thì thực hiện compensation hoàn trả các dòng đã dự trữ trước đó — `NFR-03`) (`FR-08.1`, `FR-08.4`)
**And** tạo `Order` với `orderNo` định dạng `DRD-YYYYMMDD-NNNN`, `userId = null` (nếu Guest) hoặc `userId` của Customer, `orderStatus = 'pending'`, `paymentStatus = 'unpaid'`, `inventoryState = 'reserved'`, lưu snapshot bất biến thông tin giao hàng và từng `OrderItem` (`productId`, `variantId`, `nameSnapshot`, `variantLabelSnapshot`, `skuSnapshot`, `imageUrlSnapshot`, `unitPrice`, `qty`, `lineTotal`), tạo `OrderStatusEvent` khởi tạo, lưu địa chỉ vào sổ nếu Customer bật `saveAddress = true`, và dọn sạch giỏ hàng (`FR-06.1`–`FR-06.5`, `UX-DR9`).

**Given** bất kỳ client nào gửi `paymentMethod: 'momo_manual'` hoặc phương thức ngoài `'cod' | 'bank_transfer'`
**When** gọi `POST /api/orders`
**Then** hệ thống từ chối với lỗi validation `400` và không còn tồn tại lựa chọn `momo_manual` trong schema, seed hay giao diện (`FR-13.1`).

### Story 3.4: Thanh toán VietQR động (Napas) & Lịch sử / Chi tiết Đơn hàng Khách hàng

As a Guest hoặc Customer,
I want thấy ngay mã VietQR động kèm nút sao chép nhanh khi đặt hàng chuyển khoản ngân hàng, và xem lịch sử cùng chi tiết đơn hàng của mình nếu đã đăng nhập,
So that tôi chuyển khoản đúng số tiền/nội dung không sai sót và theo dõi rõ tiến trình giao hàng.

**Acceptance Criteria:**

**Given** đơn hàng vừa tạo (hoặc đang xem ở chi tiết đơn) có `paymentMethod = 'bank_transfer'` và `paymentStatus = 'unpaid'`
**When** màn hình xác nhận đơn hoặc chi tiết đơn hiển thị
**Then** tự động render mã **VietQR chuẩn Napas** sinh động từ `GET /api/settings/public` (`bankCode`, `accountNumber`, `accountName`), số tiền `totals.grandTotal` và nội dung chuyển khoản chính xác là `orderNo` (`DRD-YYYYMMDD-NNNN`) (`FR-13.1`, `UX-DR10`)
**And** cung cấp nút sao chép nhanh 1 chạm cho Số tài khoản, Số tiền và Nội dung chuyển khoản kèm thông báo Toast xác nhận (`UX-DR10`).

**Given** Customer đăng nhập và mở danh sách đơn (`GET /api/orders`) hoặc chi tiết đơn (`GET /api/orders/:orderNo`)
**When** tải dữ liệu
**Then** danh sách đơn sắp xếp mới nhất trước có phân trang; chi tiết đơn hiển thị đầy đủ trạng thái, timeline `OrderStatusEvent`, mã vận đơn (`carrierName`, `trackingCode` khi có), `items[]` snapshot kèm tên biến thể & SKU, khối 7 trường `totals`, VietQR (nếu chưa thanh toán) và ẩn `notesInternal` (`FR-09.3`)
**And** Customer không thể xem chi tiết đơn thuộc người dùng khác (`403`/`404`).

### Story 3.5: Tra cứu Đơn hàng Công khai (`/orders/lookup`) & Khách Tự hủy Đơn khi `pending`

As a Guest hoặc Customer,
I want tra cứu đơn hàng công khai bằng mã đơn + số điện thoại giao hàng và tự hủy đơn khi đơn vẫn đang ở trạng thái `pending`,
So that tôi chủ động kiểm tra trạng thái/vận đơn/VietQR hoặc hủy đơn kịp thời mà tồn kho biến thể được nhả về ngay lập tức.

**Acceptance Criteria:**

**Given** người dùng mở trang `/orders/lookup` và gửi `POST /api/orders/lookup` kèm `{ orderNo, shippingPhone }` (có áp dụng rate limit `429 RATE_LIMITED`)
**When** cặp `orderNo + shippingPhone` khớp chính xác một đơn hàng trong DB
**Then** trả và hiển thị đầy đủ thông tin phía khách: `orderStatus`, `paymentStatus`, VietQR (nếu `bank_transfer` & `unpaid`), `carrierName`/`trackingCode`, `items[]` snapshot, khối 7 trường `totals`, `timeline[]` và tuyệt đối ẩn `notesInternal` (`FR-06.6`, `UX-DR10`)
**And** nếu sai mã đơn hoặc sai SĐT, trả lỗi `404` chung chung không tiết lộ mã đơn có tồn tại hay không (`FR-06.6`).

**Given** đơn hàng đang ở trạng thái `orderStatus === 'pending'`
**When** Customer gọi `POST /api/orders/:orderNo/cancel` (cho đơn của mình) hoặc Guest gọi `POST /api/orders/lookup/cancel` kèm `{ orderNo, shippingPhone, reason? }`
**Then** hệ thống chuyển `orderStatus -> 'cancelled'`, thực hiện conditional atomic update trên `inventoryState: 'reserved' -> 'released'` để nhả đúng `stockReserved` về từng `variantId` (idempotent 1 lần duy nhất) và ghi `OrderStatusEvent` (`fromStatus: 'pending'`, `toStatus: 'cancelled'`, `changedBy` hoặc `'guest'`, `reason`) (`FR-07.3`, `FR-07.4`, `FR-08.3`, `FR-08.4`, `NFR-03`).

**Given** đơn hàng đang ở trạng thái `processing`, `shipped`, `delivered` hoặc đã `cancelled`
**When** Customer hoặc Guest gửi yêu cầu tự hủy đơn
**Then** backend từ chối với mã `400` và thông báo rõ chỉ được tự hủy khi đơn còn chờ xác nhận (`pending`); UI ẩn hoặc vô hiệu hóa nút hủy tương ứng (`FR-07.3`).


---

## Epic 4: Vận hành Đơn hàng, Vận đơn, Đối soát Thanh toán & Thông báo Tức thì

Employee và Admin lọc/xử lý trọn vòng đời đơn (`pending -> processing -> shipped` kèm `carrierName`/`trackingCode` `-> delivered` hoặc hủy trước `shipped`), đối soát thanh toán đúng phân quyền (`paid -> unpaid` chỉ Admin), theo dõi Dashboard doanh thu (`paidAt`) & cảnh báo `lowStockVariants[]`, và nhận thông báo async qua Telegram Bot & Email xác nhận đơn.

### Story 4.1: Bàn làm việc Đơn hàng Employee/Admin & Tìm kiếm/Lọc Nâng cao

As an Employee hoặc Admin,
I want xem danh sách đơn hàng, tìm kiếm theo mã đơn/SĐT và lọc theo trạng thái đơn, trạng thái thanh toán và khoảng ngày trong giao diện gọn rõ,
So that tôi nhanh chóng lọc đúng nhóm đơn cần đóng gói, giao vận hoặc đối soát.

**Acceptance Criteria:**

**Given** Employee gọi `GET /api/employee/orders` hoặc Admin gọi `GET /api/admin/orders` kèm query `page`, `limit`, `q` (`orderNo`, `shippingPhone`), `status`, `paymentStatus`, `fromDate`, `toDate`
**When** truy vấn danh sách đơn hàng
**Then** trả danh sách phân trang mới nhất trước khớp đủ tiêu chí lọc, dùng chung handler nghiệp vụ nhưng mount tách biệt theo exact role (`employee` gọi `/api/admin/*` nhận `403 FORBIDDEN`; `admin` gọi `/api/employee/*` nhận `403 FORBIDDEN`) (`FR-10.1`, `FR-10.4`, `FR-11.3`, `FR-02.2`).

**Given** Employee hoặc Admin mở chi tiết đơn (`GET /api/employee/orders/:orderNo` hoặc `GET /api/admin/orders/:orderNo`) trên `EmployeeOrderDetailPage` / `AdminOrderDetailPage` (`Botanical Editorial`)
**When** trang tải xong
**Then** hiển thị đầy đủ thông tin khách/Guest, `items[]` (tên biến thể, SKU, số lượng, giá), khối 7 trường `totals`, thông tin `couponRef` dạng read-only (với Employee), `notesCustomer`, `notesInternal`, vận đơn và lịch sử `OrderStatusEvent`, cùng đủ trạng thái loading/empty/`401`/`403`/lỗi API (`FR-10.1`, `FR-10.3`, `UX-DR11`).

### Story 4.2: Xử lý Vòng đời Đơn hàng, Nhập Vận đơn (`carrierName`, `trackingCode`) & Trừ Kho Variant tại `shipped`

As an Employee hoặc Admin,
I want chuyển trạng thái đơn hàng theo quy trình chuẩn, nhập đơn vị vận chuyển và mã vận đơn khi giao hàng (`shipped`) hoặc hủy đơn trước khi giao,
So that khách hàng theo dõi được vận đơn và tồn kho thực (`stockOnHand`) cấp biến thể luôn khớp tuyệt đối.

**Acceptance Criteria:**

**Given** đơn hàng đang ở trạng thái hợp lệ trong luồng `pending -> processing | cancelled`, `processing -> shipped | cancelled`, `shipped -> delivered`
**When** Employee (`PATCH /api/employee/orders/:orderNo/status`) hoặc Admin (`PATCH /api/admin/orders/:orderNo/status`) gửi `{ status, reason? | note?, carrierName?, trackingCode? }`
**Then** hệ thống cập nhật trạng thái đơn, ghi bản ghi `OrderStatusEvent` và `AuditLog` (`FR-07.1`, `FR-07.4`, `FR-19.4`)
**And** mọi chuyển trạng thái không hợp lệ (chuyển ngược, thay đổi từ trạng thái cuối `delivered`/`cancelled`, hoặc hủy sau `shipped`) bị từ chối với mã `400` (`FR-07.1`).

**Given** đơn hàng chuyển từ `processing -> shipped` (có thể kèm `carrierName` và `trackingCode` từ dialog vận đơn trên UI)
**When** cập nhật được thực thi
**Then** hệ thống lưu `carrierName`, `trackingCode` lên `Order` (hiển thị ngay cho Customer và `/orders/lookup`) và thực hiện conditional atomic update `inventoryState: 'reserved' -> 'deducted'` để trừ `stockOnHand`, giải phóng `stockReserved` trên từng `variantId` và cộng `Product.soldCount` đúng 1 lần duy nhất (`FR-07.2`, `FR-08.2`, `FR-08.4`, `NFR-03`, `UX-DR11`).

**Given** nhân sự hủy đơn khi đang `pending` hoặc `processing`
**When** trạng thái chuyển sang `cancelled`
**Then** thực hiện conditional atomic update `inventoryState: 'reserved' -> 'released'` để nhả `stockReserved` trên từng `variantId` đúng 1 lần duy nhất (`FR-08.3`, `FR-08.4`, `NFR-03`).

### Story 4.3: Đối soát Thanh toán Thủ công theo Exact RBAC (`paid -> unpaid` chỉ Admin) & Dashboard Admin

As an Employee hoặc Admin,
I want xác nhận thanh toán đơn hàng đúng thẩm quyền (chỉ Admin được đảo ngược `paid -> unpaid`), và với vai trò Admin tôi muốn theo dõi Dashboard doanh thu thực thu (`paidAt`) cùng danh sách biến thể sắp hết hàng,
So that đối soát tài chính không bị lạm quyền và Admin chủ động nhập kho kịp thời.

**Acceptance Criteria:**

**Given** đơn hàng đang ở `paymentStatus = 'unpaid'`
**When** Employee gọi `PATCH /api/employee/orders/:orderNo/payment` hoặc Admin gọi `PATCH /api/admin/orders/:orderNo/payment` với `{ paymentStatus: 'paid', note? }`
**Then** cập nhật `paymentStatus = 'paid'`, thiết lập `paidAt` theo thời điểm xác nhận và ghi `AuditLog` (`FR-10.2`, `FR-13.2`, `FR-19.4`).

**Given** đơn hàng đang ở `paymentStatus = 'paid'`
**When** Employee gửi yêu cầu chuyển `paid -> unpaid` qua `PATCH /api/employee/orders/:orderNo/payment`
**Then** backend chặn và trả `403 FORBIDDEN`; giao diện Employee cũng không hiển thị nút đảo ngược `paid -> unpaid` (`FR-02.4`, `FR-10.2`, `UX-DR11`).

**Given** đơn hàng đang ở `paymentStatus = 'paid'`
**When** Admin gửi `PATCH /api/admin/orders/:orderNo/payment` với `{ paymentStatus: 'unpaid', reason }`
**Then** chuyển về `unpaid`, xóa `paidAt`, yêu cầu lý do/ghi chú và ghi `AuditLog` đầy đủ `previousValue`/`nextValue` (`FR-13.3`, `FR-19.4`).

**Given** Admin mở Dashboard (`GET /api/admin/dashboard` & `AdminDashboardPage`)
**When** dữ liệu được tổng hợp
**Then** hiển thị tổng đơn & doanh thu hôm nay và tuần này tính bằng `SUM(totals.grandTotal)` của các đơn `paymentStatus = 'paid'` và `orderStatus != 'cancelled'` theo `paidAt`, đếm số đơn theo từng `orderStatus`, và liệt kê `lowStockVariants[]` (các variant đang active có `availableStock <= lowStockThreshold`) kèm tên sản phẩm, `variantLabel`, `sku` và tồn khả dụng (`FR-11.2`, `UX-DR11`).

### Story 4.4: Thông báo Vận hành Async Best-Effort (Telegram Bot & Email Xác nhận Đơn)

As a chủ cửa hàng và khách đặt hàng,
I want nhận cảnh báo tức thì qua Telegram Bot khi có đơn mới hoặc khách tự hủy đơn `pending`, và gửi Email xác nhận đơn cho khách có `contactEmail` mà không bao giờ làm gián đoạn luồng đặt/hủy đơn,
So that đội vận hành phản ứng kịp thời và khách hàng có thông tin đối chiếu đơn rõ ràng.

**Acceptance Criteria:**

**Given** hệ thống tạo đơn mới thành công qua `POST /api/orders` (Guest hoặc Customer)
**When** sự kiện tạo đơn hoàn tất
**Then** module `apps/api/src/modules/notifications/*` gửi bất đồng bộ thông báo tới **Telegram Bot** nội bộ gồm `orderNo`, `totals.grandTotal`, `paymentMethod`, `shippingPhone` (`FR-19.1`)
**And** nếu đơn có `contactEmail`, gửi bất đồng bộ **Email xác nhận đơn** kèm `orderNo`, danh sách sản phẩm/biến thể, `totals.grandTotal` và hướng dẫn/thông tin VietQR khi `paymentMethod = 'bank_transfer'` (`FR-19.2`).

**Given** khách hàng (Customer hoặc Guest) tự hủy đơn `pending` thành công
**When** thao tác hủy hoàn tất
**Then** hệ thống gửi bất đồng bộ cảnh báo **Telegram Bot** nội bộ gồm `orderNo`, `shippingPhone` và lý do hủy (nếu có) (`FR-19.1`).

**Given** dịch vụ Telegram API hoặc nhà cung cấp SMTP/Resend bị timeout, sai cấu hình hoặc mất kết nối khi gửi thông báo đơn hàng
**When** xảy ra lỗi gửi bất đồng bộ
**Then** lỗi được bắt và ghi log an toàn không làm lộ token/secrets hay PII nhạy cảm, đồng thời request `POST /api/orders` và API hủy đơn vẫn trả thành công như bình thường (`FR-19.3`, `NFR-05`).


---

## Epic 5: Khuyến mãi, Mã giảm giá, Loyalty & 4 Hạng thành viên

Khách hàng áp mã giảm giá (kể cả Guest với mã công khai), hưởng ngưỡng freeship tốt nhất theo hạng thành viên, đổi điểm khi thanh toán, tự động nhận hoàn điểm khi hủy trước `shipped` và tích điểm 1 lần duy nhất khi đơn `delivered`; Admin toàn quyền quản trị Promotions, Coupons, 4 Hạng thành viên và điều chỉnh điểm thủ công có kiểm toán.

### Story 5.1: Quản trị Khuyến mãi & Mã giảm giá (Admin Promotions & Coupons)

As an Admin,
I want tạo, chỉnh sửa, bật/tắt và xóa mềm các chương trình Khuyến mãi (`percentage`/`fixed_amount`, thời gian, phạm vi sản phẩm/danh mục/thương hiệu, hạng thành viên) cùng mã Coupon giới hạn lượt dùng,
So that cửa hàng chủ động vận hành chiến dịch ưu đãi mà vẫn kiểm soát chặt ngân sách và phân quyền.

**Acceptance Criteria:**

**Given** Admin đăng nhập và truy cập quản trị Promotions (`/api/admin/promotions*`, `AdminPromotionsPage`)
**When** Admin tạo/sửa/bật-tắt/xóa mềm chương trình khuyến mãi với `discountType` (`'percentage'` kèm `maxDiscountAmount` hoặc `'fixed_amount'`), `discountValue`, khung thời gian `[startAt, endAt]`, `minOrderTotal`, phạm vi `productIds`/`categoryIds`/`brandIds` và `tierCodes`
**Then** dữ liệu được kiểm định bằng Zod, lưu vào `PROMOTIONS` và ghi `AuditLog` (`FR-16.1`, `FR-16.2`, `FR-19.4`, `UX-DR11`).

**Given** Admin đăng nhập và truy cập quản trị Coupons (`/api/admin/coupons*`, `AdminCouponsPage`)
**When** Admin tạo/sửa/bật-tắt/xóa mềm mã Coupon gắn với 1 `promotionId`, có `code` (unique case-insensitive), `usageLimitTotal` và `usageLimitPerCustomer`
**Then** trùng mã (không phân biệt hoa thường) bị từ chối với lỗi `409`; mọi thay đổi lưu vào `COUPONS` và ghi `AuditLog` (`FR-16.1`, `FR-16.3`, `FR-19.4`).

**Given** Employee hoặc Customer cố gọi bất kỳ route nào dưới `/api/admin/promotions*` hoặc `/api/admin/coupons*`
**When** request gửi tới backend
**Then** trả `403 FORBIDDEN` (`FR-16.1`, `FR-02.3`).

### Story 5.2: Áp dụng Coupon tại Preview/Checkout (Tương thích Guest & Variant) & Nhả Coupon khi Hủy Đơn

As a Guest hoặc Customer,
I want nhập tối đa 1 mã giảm giá khi đặt hàng để thấy mức giảm chính xác hoặc thông báo lỗi cụ thể, và lượt dùng coupon được nhả lại tự động khi đơn bị hủy trước khi giao,
So that việc áp dụng khuyến mãi luôn minh bạch, chính xác theo biến thể và không mất lượt oan.

**Acceptance Criteria:**

**Given** Guest hoặc Customer gửi `couponCode` trong `POST /api/orders/preview` hoặc `POST /api/orders`
**When** server kiểm định điều kiện mã giảm giá
**Then** chỉ cho phép tối đa 1 coupon/đơn (không cộng dồn) và kiểm tra đúng thứ tự 9 mã lỗi chuẩn: `COUPON_NOT_FOUND` → `COUPON_INACTIVE` → `COUPON_NOT_STARTED` → `COUPON_EXPIRED` → `COUPON_TIER_INELIGIBLE` → `COUPON_MIN_ORDER_NOT_MET` → `COUPON_NOT_APPLICABLE` → `COUPON_USAGE_LIMIT_REACHED` → `COUPON_CUSTOMER_LIMIT_REACHED` (`FR-16.3`, `UX-DR9`)
**And** Guest áp dụng được coupon công khai, nhưng nếu coupon có ràng buộc `tierCodes` hoặc `usageLimitPerCustomer` thì bị từ chối rõ ràng với mã lỗi tương ứng (`FR-16.3`).

**Given** coupon hợp lệ và chương trình khuyến mãi có phạm vi `productIds`/`categoryIds`/`brandIds`
**When** tính toán giảm giá cho đơn hàng gồm nhiều dòng `variant`
**Then** **discount base** chỉ tính trên tổng các dòng khớp phạm vi, áp dụng trần `maxDiscountAmount` (nếu `percentage`), ghi nhận `discountAmount` và `couponRef` vào khối 7 trường `totals` (`grandTotal >= 0`), đồng thời tạo bản ghi `COUPON_REDEMPTIONS` với `status = 'applied'` (unique theo `orderId`) khi tạo đơn (`FR-16.2`, `FR-16.4`, `NFR-03`).

**Given** một đơn hàng có áp dụng coupon bị hủy trước `shipped` (do Customer tự hủy `pending`, Guest tự hủy `pending` hoặc Staff hủy `pending`/`processing`)
**When** thao tác hủy hoàn tất
**Then** bản ghi `COUPON_REDEMPTIONS` của đơn chuyển từ `applied -> released` và ghi `releasedAt` (idempotent 1 lần/đơn), trả lại lượt sử dụng cho tổng lượt và lượt mỗi khách (`FR-16.4`, `NFR-03`).

### Story 5.3: Sổ cái Loyalty Append-Only, 4 Hạng thành viên & Tích điểm 1 lần tại `delivered`

As a Customer (và Admin quản trị Loyalty),
I want xem số dư điểm, hạng thành viên (Đồng/Bạc/Vàng/Bạch Kim), tiến độ lên hạng, hưởng ngưỡng freeship tốt nhất và tự động nhận điểm thưởng khi đơn giao thành công (`delivered`),
So that quyền lợi khách hàng thân thiết minh bạch, không bị gian lận trên đơn COD và luôn truy vết được qua sổ cái.

**Acceptance Criteria:**

**Given** hệ thống khởi tạo 4 hạng thành viên trong `MEMBERSHIP_TIERS` (Đồng: 0 / `1.0x`, Bạc: 2.000 / `1.1x` / freeship `>= 500.000đ`, Vàng: 5.000 / `1.25x` / freeship `>= 300.000đ`, Bạch Kim: 15.000 / `1.5x` / luôn freeship)
**When** Customer gọi `GET /api/loyalty`
**Then** số dư hiện tại, tổng điểm tích lũy trọn đời và hạng thành viên (chỉ nâng hạng theo tổng điểm tích lũy trọn đời) được suy xuất hoàn toàn từ append-only `LOYALTY_LEDGER`, trả kèm tiến độ lên hạng tiếp theo và lịch sử bút toán (`FR-18.1`, `FR-18.5`).

**Given** đơn hàng của một Customer chuyển trạng thái `shipped -> delivered`
**When** trạng thái `delivered` được lưu
**Then** hệ thống tự động ghi đúng 1 bút toán `type = 'accrual'` vào `LOYALTY_LEDGER` (bảo vệ bằng unique partial index trên `(orderId, type='accrual')` để không bao giờ cộng đúp — `NFR-03`) với công thức `earnBase = max(0, grandTotal - shippingFee)`, `basePoints = floor(earnBase / 1000)`, `awarded = floor(basePoints * tierEarnMultiplier)` theo hạng tại thời điểm giao (`FR-18.2`)
**And** đơn ở trạng thái `pending`, `processing`, `shipped`, `cancelled`, đơn vừa `paid` chưa `delivered` hoặc đơn Guest (`userId = null`) tuyệt đối không tích điểm (`FR-18.2`).

**Given** Customer tính phí ship tại `POST /api/orders/preview` và `POST /api/orders`
**When** cả `SiteSetting.freeShippingThreshold` chung và hạng thành viên đều có quy định freeship
**Then** hệ thống chọn ngưỡng có lợi nhất (nhỏ nhất, hoặc luôn miễn phí với Bạch Kim) và đánh giá trên `subtotal - discountAmount` (trước khi trừ điểm) (`FR-18.5`).

**Given** Admin mở `/api/admin/loyalty*` (`AdminLoyaltyPage`)
**When** Admin cấu hình hạng hoặc thực hiện điều chỉnh điểm thủ công (`type = 'adjustment'`) cho 1 Customer
**Then** bắt buộc nhập lý do (thiếu lý do trả `400`), ghi bút toán vào `LOYALTY_LEDGER` và ghi `AuditLog`; Employee/Customer gọi route này nhận `403 FORBIDDEN` (`FR-18.6`, `FR-19.4`, `UX-DR11`).

### Story 5.4: Đổi điểm Loyalty tại Checkout & Tự động Hoàn điểm khi Hủy trước `shipped`

As a Customer,
I want dùng điểm Loyalty để giảm giá khi đặt hàng và được tự động hoàn lại toàn bộ điểm đã tiêu nếu đơn bị hủy trước khi giao,
So that tôi sử dụng điểm thưởng dễ dàng mà không sợ mất điểm khi đơn bị hủy.

**Acceptance Criteria:**

**Given** Customer gửi `pointsToRedeem` (> 0) trong `POST /api/orders/preview` hoặc `POST /api/orders`
**When** `pointsToRedeem` là bội số của `100`, không vượt số dư hiện có trong `LOYALTY_LEDGER` và giá trị quy đổi (`pointsToRedeem * 10` VND) không vượt `20%` của `subtotal`
**Then** hệ thống tính `pointsDiscountAmount = pointsToRedeem * 10`, cập nhật đầy đủ khối 7 trường `totals` (`grandTotal >= 0`), và khi tạo đơn sẽ ghi ngay bút toán `type = 'redemption'` vào `LOYALTY_LEDGER` (`FR-18.3`, `FR-16.4`, `UX-DR9`).

**Given** Customer gửi `pointsToRedeem` không phải bội số của `100`, vượt số dư điểm hiện có, hoặc vượt mức trần `20%` của `subtotal` (hoặc Guest cố gửi `pointsToRedeem > 0`)
**When** server kiểm định yêu cầu
**Then** hệ thống từ chối thẳng với mã `400` kèm thông báo lỗi cụ thể, tuyệt đối không âm thầm tự giảm số điểm về ngưỡng trần (`FR-18.3`).

**Given** một đơn hàng có `totals.pointsRedeemed > 0` bị hủy khi đang ở trạng thái `pending` hoặc `processing` (do Customer tự hủy `pending` hoặc Employee/Admin hủy `pending`/`processing`)
**When** thao tác hủy hoàn tất
**Then** hệ thống tự động ghi đúng 1 bút toán hoàn điểm (`type = 'refund'`, số điểm `+pointsRedeemed`) vào `LOYALTY_LEDGER` (đảm bảo idempotent 1 lần/đơn — không hoàn đúp khi gọi lại) (`FR-18.4`, `NFR-03`).


---

## Epic 6: Gắn kết Khách hàng (Wishlist, Reviews `delivered`, Banners) & Kiểm chứng Go-Live

Khách hàng lưu Wishlist bền vững, viết đánh giá xác thực sau khi nhận hàng (`delivered`) qua hàng đợi kiểm duyệt của Employee/Admin, xem Banner theo lịch; đồng thời toàn hệ thống vượt qua kiểm chứng hồi quy tự động (API tests, `npm run smoke`, E2E Playwright 4 hành trình mobile/desktop) và sẵn sàng vận hành production trên Droplet + MongoDB Atlas kèm quy trình backup/restore.

### Story 6.1: Danh sách Yêu thích Bền vững (`Wishlist`) & Chuyển nhanh sang Giỏ hàng

As a Customer,
I want lưu sản phẩm vào Wishlist bền vững, xem giá/trạng thái còn hàng thực tế và chuyển nhanh vào giỏ hàng theo biến thể,
So that tôi dễ dàng theo dõi và quay lại mua những sản phẩm skincare quan tâm.

**Acceptance Criteria:**

**Given** Customer đăng nhập thao tác trên Wishlist (`GET /api/wishlist`, `POST /api/wishlist/items`, `DELETE /api/wishlist/items/:productId`)
**When** thêm hoặc xóa sản phẩm ở cấp `Product`
**Then** bản ghi được lưu bền vững trong `WISHLIST_ITEMS` theo từng Customer (không tạo dòng trùng), hiển thị giá và trạng thái còn hàng thực tế từ các variant đang active theo chuẩn Product Card (`FR-17.1`, `UX-DR6`)
**And** sản phẩm bị chuyển sang `isActive = false` hoặc `isDeleted = true` sẽ bị ẩn khỏi danh sách hiển thị nhưng không xóa bản ghi `WISHLIST_ITEMS` trong DB (`FR-17.1`).

**Given** Customer bấm "Chuyển vào giỏ" từ Wishlist (`POST /api/wishlist/items/:productId/move-to-cart` kèm `{ variantId? }`)
**When** sản phẩm có 1 variant mặc định còn hàng (hoặc khách chọn 1 variant còn hàng trong modal chọn biến thể)
**Then** sản phẩm được thêm vào Persistent Cart theo đúng `(productId, variantId)` trong giới hạn `availableStock` và phản hồi rõ ràng trên `CartDrawer` (`FR-17.1`, `UX-DR9`).

### Story 6.2: Đánh giá Sản phẩm Xác thực theo Đơn `delivered` & Kiểm duyệt Review (Employee/Admin)

As a Customer đã nhận hàng (`delivered`) và nhân sự vận hành (Employee/Admin),
I want khách chỉ viết được đánh giá cho sản phẩm đã giao thành công và mọi đánh giá đi qua hàng đợi kiểm duyệt trước khi công khai,
So that điểm xếp hạng sản phẩm trung thực, tin cậy và không bị spam.

**Acceptance Criteria:**

**Given** Customer đăng nhập gọi `GET /api/products/:productId/reviews/me` hoặc `POST /api/products/:productId/reviews` (1–5 sao + nội dung tùy chọn)
**When** Customer có ít nhất 1 đơn hàng **`orderStatus = 'delivered'`** chứa `productId` đó và chưa từng đánh giá sản phẩm đó
**Then** `GET .../reviews/me` trả `eligible: true`, `POST` tạo review trong `REVIEWS` với trạng thái `status = 'pending'` (1 review/sản phẩm/khách) (`FR-17.2`, `UX-DR8`)
**And** nếu Customer chưa có đơn `delivered` chứa sản phẩm (kể cả đang `pending`/`processing`/`shipped`/`cancelled`) hoặc đã gửi review trước đó, backend từ chối với thông báo rõ ràng (`FR-17.2`).

**Given** Customer chỉnh sửa (`PATCH /api/reviews/:id`) hoặc xóa (`DELETE /api/reviews/:id`) review của chính mình
**When** review đang ở trạng thái `approved` được chỉnh sửa
**Then** review tự động chuyển về `status = 'pending'` để chờ duyệt lại và tính lại `Product.ratingAverage`/`ratingCount` chỉ từ các review `approved` còn lại (`FR-17.2`).

**Given** Employee (`/api/employee/reviews*`, `EmployeeReviewsPage`) hoặc Admin (`/api/admin/reviews*`, `AdminReviewsPage`) xử lý hàng đợi kiểm duyệt
**When** duyệt (`approved`), từ chối (`rejected`) hoặc xóa một review
**Then** trạng thái review cập nhật ngay, `GET /api/products/:productId/reviews` chỉ hiển thị review `approved`, `Product.ratingAverage` và `Product.ratingCount` được tính lại chính xác và mọi thao tác kiểm duyệt đều ghi `AuditLog` (`FR-10.3`, `FR-17.2`, `FR-19.4`, `UX-DR11`).

### Story 6.3: Quản trị & Hiển thị Banner Trang chủ theo Lịch (`[startAt, endAt]`) với Ảnh `.webp`

As an Admin (và khách ghé thăm trang chủ),
I want tạo và lên lịch hiển thị Banner trang chủ kèm ảnh tự động nén `.webp`,
So that chiến dịch nổi bật tự động bật/tắt đúng thời gian trên storefront mà không cần thao tác thủ công.

**Acceptance Criteria:**

**Given** Admin đăng nhập và thao tác trên `/api/admin/banners*` (`AdminBannersPage`)
**When** tạo/sửa/bật-tắt/xóa mềm Banner gồm ảnh tải lên qua `StorageService`, tiêu đề, liên kết, `displayOrder`, lịch `[startAt, endAt]`
**Then** ảnh tự động resize và nén `.webp` lưu tại `/uploads/banners`, DB lưu URL metadata trong `BANNERS` và mọi thao tác ghi đều tạo `AuditLog` (`FR-17.3`, `FR-12.2`, `FR-19.4`, `NFR-04`, `UX-DR11`)
**And** Employee hoặc Customer gọi `/api/admin/banners*` bị chặn với `403 FORBIDDEN`.

**Given** storefront gọi `GET /api/banners` để hiển thị trên `HomePage`
**When** tải danh sách banner công khai
**Then** chỉ trả các banner có `isActive = true`, `isDeleted = false` và thời điểm hiện tại nằm trong `[startAt, endAt]`, sắp theo `displayOrder`, hiển thị mượt trên Hero carousel chuẩn `Botanical Editorial` (`FR-17.3`, `UX-DR5`).

### Story 6.4: Bộ Kiểm thử Tự động, Khôi phục `npm run smoke` & E2E Playwright 4 Hành trình

As a đội ngũ phát triển và chủ sản phẩm,
I want toàn bộ luồng nghiệp vụ, bảo mật, phân quyền và giao diện mobile/desktop được xác minh tự động bằng API tests, `npm run smoke` và Playwright E2E theo `docs/qa-feature-regression.md`,
So that mọi lỗi hồi quy được phát hiện và khắc phục trước khi phát hành Release 1.

**Acceptance Criteria:**

**Given** toàn bộ tính năng của Epics 1–6 đã triển khai trên `apps/api` và `apps/web`
**When** chạy `npm run seed` (2 lần liên tiếp), `npm run typecheck`, `npm run lint`, `npm run build`, `npm run test` (hoặc `npx vitest run --reporter=verbose`) và `npm run smoke`
**Then** toàn bộ lệnh pass 100%, phủ đầy đủ kịch bản Release 1: Auth `HttpOnly` cookie rotation/reuse, Forgot/Reset Password, Rate Limit `429`, Variant stock reserve/deduct/release, Guest Checkout + `/orders/lookup`, khách tự hủy `pending` + nhả coupon + hoàn điểm, Loyalty tích 1 lần tại `delivered`, Review tại `delivered`, và Exact RBAC (`employee` bị chặn `paid -> unpaid` & `/admin/*`) (`NFR-06`).

**Given** bộ kịch bản E2E Playwright chạy trên trình duyệt thật ở cả viewport mobile và desktop
**When** thực thi trọn vẹn 4 hành trình chính: (1) Guest (tìm kiếm, lọc `skinTypes`, chọn variant, Cart Drawer, Guest Checkout VietQR, `/orders/lookup`, tự hủy `pending`); (2) Customer (đăng nhập gộp Guest Cart, dùng sổ địa chỉ/coupon/đổi điểm, nhận điểm & viết review sau khi đơn `delivered`); (3) Employee (lọc đơn, cập nhật trạng thái + nhập vận đơn, xác nhận `unpaid -> paid`, duyệt review, bị chặn đảo `paid -> unpaid`); (4) Admin (cấu hình `/admin/settings`, quản lý product/variant/WebP, đảo `paid -> unpaid`, kiểm tra Dashboard & `AuditLog`)
**Then** cả 4 hành trình pass không lỗi console, đạt kiểm tra accessibility cơ bản (`focus-visible`, labels, contrast, keyboard navigation) theo `docs/qa-feature-regression.md` (`NFR-06`, `UX-DR12`).

### Story 6.5: Checklist Triển khai Production (Droplet/Nginx/PM2/Atlas) & Quy trình Backup/Restore

As a chủ cửa hàng và kỹ sư vận hành,
I want có tài liệu & script triển khai production chuẩn cùng quy trình sao lưu/khôi phục đã kiểm chứng cho cả MongoDB Atlas và `/uploads`,
So that DrDo.vn sẵn sàng Go-Live ổn định, có HTTPS và phục hồi được dữ liệu khi xảy ra sự cố.

**Acceptance Criteria:**

**Given** hạ tầng mục tiêu là DigitalOcean Droplet + Nginx + PM2 + MongoDB Atlas
**When** chuẩn bị bộ cấu hình và checklist Go-Live
**Then** tài liệu hóa đầy đủ cấu hình Nginx (HTTPS qua Certbot, reverse proxy `/api`, phục vụ `/uploads/**`, `/sitemap.xml`, `/robots.txt`, chuyển hướng bot OG `/products/:slug`), cấu hình PM2 reload hạn chế downtime, danh mục biến môi trường production (JWT secrets, CORS whitelist, MongoDB Atlas URI, SMTP/Resend, Telegram Bot) và xác minh log lỗi server không rò rỉ secrets hay PII (`NFR-05`).

**Given** hệ thống lưu dữ liệu ở MongoDB Atlas và ảnh WebP cục bộ dưới `/uploads/products`, `/uploads/banners`
**When** thiết lập script & lịch trình sao lưu định kỳ và chạy diễn tập khôi phục thử trên môi trường staging/test
**Then** dữ liệu MongoDB và toàn bộ ảnh `/uploads` được khôi phục nguyên vẹn, `/health` trả `200` và ảnh sản phẩm/banner hiển thị bình thường sau khôi phục (`NFR-05`).