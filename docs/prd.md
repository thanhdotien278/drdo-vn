---
title: DrDo.vn Release 1 PRD — Production Commerce Ready
status: active
created: 2026-07-09
updated: 2026-12-12
---

# DrDo.vn Release 1 PRD — Production Commerce Ready

> Tài liệu này là **Single Source of Truth** (mức ưu tiên #1) cho đợt tái cấu trúc và nâng cấp `drdovn` lên trạng thái **bán hàng thật tại Việt Nam (Release 1)** trên nền `apps/api` và `apps/web` hiện tại. Mọi tài liệu khác trong `docs/` phải đồng bộ theo tài liệu này.

---

## 1. Chiến lược & Phạm vi Release 1

### Chiến lược thực hiện
- **Refactor & nâng cấp có chọn lọc trên nền `apps/` hiện tại:** Giữ phần lõi nghiệp vụ đã ổn định ở `apps/api`, chuẩn hóa lại kiến trúc dữ liệu, bảo mật, thanh toán, vận hành và đại tu toàn diện UX/UI `apps/web` theo một nhận diện thương hiệu duy nhất.
- **Nhận diện thương hiệu duy nhất:** Chốt cứng **`Botanical Editorial`** (`#2F5D33` xanh rừng, `#FAF9F4` nền ngà, `#718A62` sage, `#D9A428` gold, bo góc mềm 14px). Loại bỏ hoàn toàn `/admin/theme` và các theme/asset thử nghiệm khác (`Minimal Apothecary`, `Botanical Emblem`).

### Trong phạm vi Release 1 (In Scope)
- **Public Storefront & SEO cơ bản:** Home, danh sách sản phẩm phân trang, tìm kiếm, lọc theo danh mục/thương hiệu/khoảng giá/tình trạng còn hàng/loại da (`skinTypes[]`), sắp xếp, chi tiết sản phẩm kèm bộ chọn biến thể, Cart Drawer, dynamic `<title>`/meta/OpenGraph, `robots.txt`, `sitemap.xml` và middleware inject thẻ OG nhẹ cho bot Facebook/Zalo.
- **Biến thể 1 trục (Product Variants):** Mỗi `Product` có tối thiểu 1 `variant` trong `variants[]` (phân loại/dung tích như `30ml`, `50ml`, `Combo`). Giá, SKU, tồn kho và cảnh báo sắp hết hàng quản lý ở cấp Variant; sản phẩm chỉ có 1 variant mặc định sẽ ẩn selector trên storefront.
- **Xác thực, Phiên đăng nhập & RBAC:** Access Token (JWT ngắn hạn) + Refresh Token trong `HttpOnly` cookie (rotation & thu hồi theo phiên), Quên mật khẩu / Đặt lại mật khẩu qua Email, tự sửa hồ sơ & đổi mật khẩu, `helmet`, CORS chặt, rate limiting cho `/auth/*`, `POST /orders` và `/orders/lookup`. Phân quyền exact roles (`customer`, `employee`, `admin`) thực thi tại backend.
- **Giỏ hàng & Guest Checkout:** Guest Cart (`localStorage`, tự gộp khi đăng nhập) và Persistent Cart gắn `(productId, variantId)`. Hỗ trợ **Guest Checkout** (`Order.userId = null`) và **Customer Checkout** (dùng sổ địa chỉ không có `postalCode` hoặc lưu địa chỉ mới ngay lúc đặt hàng). Trang tra cứu đơn công khai `/orders/lookup` theo `orderNo + shippingPhone`.
- **Thanh toán (`cod` và `bank_transfer` VietQR động):** Chỉ giữ `cod` và `bank_transfer` (loại bỏ `momo_manual`). Đơn `bank_transfer` tự sinh mã **VietQR chuẩn Napas** điền sẵn ngân hàng, STK, tên chủ TK từ `/admin/settings`, số tiền `grandTotal` và nội dung `DRD-YYYYMMDD-NNNN`. Đối soát thủ công ở Release 1; `employee` chỉ được xác nhận `unpaid -> paid`, **chỉ `admin` được đảo ngược `paid -> unpaid`**.
- **Vận chuyển & Vòng đời Đơn hàng:** Phí ship mặc định và ngưỡng freeship chung cấu hình trong `/admin/settings` (ưu tiên ngưỡng có lợi hơn giữa ngưỡng chung và ngưỡng hạng thành viên). Hỗ trợ nhập `carrierName` và `trackingCode` khi chuyển `processing -> shipped`. Khách hàng (cả Customer và Guest đã xác thực `orderNo + shippingPhone`) được **tự hủy đơn khi đang `pending`**.
- **Quản trị Admin & Bàn làm việc Employee:**
  - `/admin/settings` (Admin-only) cấu hình tài khoản VietQR, phí ship mặc định và ngưỡng freeship chung.
  - Dashboard Admin hiển thị đơn/doanh thu hôm nay & tuần này (tính `SUM(totals.grandTotal)` theo `paidAt` của đơn `paymentStatus = paid` và `orderStatus != cancelled`), đếm đơn theo trạng thái, cảnh báo sắp hết hàng theo cấp **Variant/SKU**.
  - Lọc/tìm kiếm đơn theo `orderNo`, `shippingPhone`, khoảng ngày, `orderStatus`, `paymentStatus`.
  - Quản trị sản phẩm (kèm bảng `variants[]` inline), danh mục, thương hiệu, khách hàng (chặn/mở khóa thu hồi ngay refresh session), nhân sự và Audit Log.
- **Hình ảnh `/uploads` tối ưu WebP:** Lưu đĩa cục bộ `/uploads/products` (1–6 ảnh/sản phẩm) và `/uploads/banners` phía sau `StorageService`, tự động nén/resize sang WebP khi upload.
- **Customer Engagement:** Wishlist bền vững (ẩn sản phẩm inactive nhưng giữ dòng), Reviews có kiểm duyệt (chỉ khách đã đăng nhập có đơn **`delivered`** chứa sản phẩm mới được viết; 1 review/sản phẩm/khách; rating ở cấp Product), và Banners theo lịch `[startAt, endAt]`.
- **Loyalty & 4 Hạng thành viên:** Đồng, Bạc, Vàng, Bạch Kim; tích điểm 1 lần duy nhất khi đơn đạt **`delivered`** (1 điểm / 1.000đ trên phần tiền hàng thực trả); đổi điểm 10đ/điểm, bội số 100, tối đa 20% subtotal; **tự động hoàn `pointsRedeemed` qua ledger khi hủy đơn trước `shipped`**; số dư suy xuất từ append-only ledger.
- **Promotions & Coupons:** Admin-only quản lý, Employee xem read-only trong ngữ cảnh đơn; 1 mã/đơn; khối 7 trường `totals` bất biến tính ở server; tương thích phạm vi Variant và chặn rõ mã giới hạn tier/per-customer với Guest.
- **Thông báo vận hành (Async, Best-effort):** Telegram Bot nội bộ báo ngay khi có đơn mới hoặc khách tự hủy đơn; Email gửi xác nhận đơn hàng (nếu có `contactEmail`) và link đặt lại mật khẩu.

---

## 2. User Personas

- **Guest Shopper:** Khách mua hàng vãng lai (thường vào từ mobile/mạng xã hội), muốn xem rõ phân loại/dung tích, chọn nhanh vào giỏ, đặt hàng không cần tạo tài khoản, quét VietQR ngay hoặc chọn COD, và tra cứu lại đơn bằng mã đơn + SĐT.
- **Customer (Thành viên):** Khách hàng đã đăng ký tài khoản, muốn lưu sổ địa chỉ, theo dõi đơn hàng, tích/tiêu điểm Loyalty, nhận ưu đãi theo hạng thành viên, lưu Wishlist và viết đánh giá sau khi nhận hàng.
- **Employee:** Nhân viên vận hành hằng ngày — xử lý đơn theo quy trình, nhập mã vận đơn khi giao hàng, xác nhận `unpaid -> paid` sau khi đối soát offline, và duyệt/ẩn review sản phẩm. Không có quyền chạm catalog, settings, khách hàng, nhân sự, khuyến mãi hay hoàn ngược thanh toán.
- **Admin:** Chủ shop / quản trị viên — toàn quyền cấu hình cửa hàng (`/admin/settings`), quản lý catalog & biến thể, khuyến mãi/coupon, loyalty, khách hàng, nhân sự, xử lý ngoại lệ thanh toán (`paid -> unpaid`), theo dõi dashboard và audit log.

---

## 3. Hành trình Người dùng Chính (Primary User Journeys)

### 3.1 Guest Purchase & Lookup Journey
1. Khách mở storefront trên mobile/desktop, duyệt hoặc tìm kiếm sản phẩm, lọc theo danh mục, thương hiệu, loại da (`skinTypes`), khoảng giá, tình trạng còn hàng.
2. Khách mở chi tiết sản phẩm, xem thành phần, công dụng, hướng dẫn sử dụng, đánh giá đã duyệt và chọn biến thể (dung tích/phân loại).
3. Khách thêm vào Cart Drawer (lưu `localStorage`), điều chỉnh số lượng.
4. Khách vào Checkout không cần đăng nhập, nhập họ tên, SĐT, địa chỉ giao hàng (không `postalCode`), email tùy chọn, chọn `cod` hoặc `bank_transfer`, có thể nhập coupon công khai.
5. Hệ thống kiểm tra tồn kho Variant, tính khối 7 trường `totals` ở server, tạo đơn `orderStatus = pending`, `paymentStatus = unpaid`, `userId = null`, dự trữ tồn kho Variant, bắn cảnh báo Telegram và gửi email xác nhận nếu có email.
6. Nếu chọn `bank_transfer`, màn hình hiển thị mã **VietQR động** kèm `orderNo` và `grandTotal`.
7. Khi cần theo dõi hoặc hủy đơn lúc còn `pending`, khách vào `/orders/lookup`, nhập `orderNo` + `shippingPhone` để xem chi tiết, mã vận đơn hoặc thực hiện hủy đơn.

### 3.2 Member Purchase Journey
1. Khách đăng nhập (Guest Cart tự động gộp vào Persistent Cart trên server).
2. Khách lưu sản phẩm vào Wishlist hoặc chuyển từ Wishlist sang Cart.
3. Ở Checkout, khách chọn địa chỉ đã lưu (hoặc nhập mới và tích chọn lưu vào sổ địa chỉ), áp dụng coupon (kể cả mã theo hạng thành viên) và đổi điểm Loyalty (nếu đủ điều kiện).
4. Sau khi đặt hàng, khách theo dõi đơn trong mục Tài khoản, có thể tự hủy khi đơn đang `pending` (được tự động hoàn điểm đã tiêu).
5. Khi đơn đạt `delivered`, hệ thống cộng điểm Loyalty vào ledger và mở quyền viết Review cho các sản phẩm trong đơn.

### 3.3 Employee Order & Moderation Journey
1. Nhân viên đăng nhập và mở danh sách đơn hàng, lọc theo `orderNo`, `shippingPhone`, ngày, `orderStatus`, `paymentStatus`.
2. Mở chi tiết đơn, xử lý chuyển trạng thái `pending -> processing -> shipped` (nhập `carrierName` + `trackingCode` khi giao) `-> delivered`, hoặc hủy đơn `pending/processing -> cancelled`.
3. Khi đối soát tiền chuyển khoản/COD thành công, nhân viên đánh dấu `unpaid -> paid` (kèm ghi chú). Nếu cần sửa nhầm từ `paid -> unpaid`, phải chuyển Admin xử lý.
4. Nhân viên vào hàng đợi kiểm duyệt Review để duyệt (`approved`), từ chối (`rejected`) hoặc xóa review vi phạm.

### 3.4 Admin Operations Journey
1. Admin đăng nhập, kiểm tra Dashboard (đơn/doanh thu hôm nay & tuần này theo `paidAt`, đếm đơn theo trạng thái, danh sách Variant/SKU sắp hết hàng).
2. Admin cấu hình tài khoản ngân hàng VietQR, phí ship mặc định và ngưỡng freeship chung tại `/admin/settings`.
3. Admin quản lý sản phẩm (1–6 ảnh WebP, bảng `variants[]`), danh mục, thương hiệu, banner trang chủ, chương trình khuyến mãi & coupon, và cấu hình 4 hạng Loyalty / điều chỉnh điểm thủ công có lý do.
4. Admin quản lý tài khoản khách hàng (khóa/mở khóa), tài khoản nhân sự, xử lý đảo ngược `paid -> unpaid` khi có sai sót, và tra cứu Audit Log.

---

## 4. Functional Requirements

### FR-01 Xác thực, Phiên đăng nhập & Bảo vệ API
- **FR-01.1:** Khách hàng đăng ký mới luôn nhận role `customer`; dữ liệu role/status do client gửi lên bị bỏ qua.
- **FR-01.2:** Đăng nhập trả về Access Token (JWT ngắn hạn) và thiết lập Refresh Token trong `HttpOnly; SameSite` cookie, đồng thời lưu hash phiên trong DB để hỗ trợ token rotation.
- **FR-01.3:** Hỗ trợ làm mới phiên (`POST /auth/refresh`) và đăng xuất thu hồi Refresh Token (`POST /auth/logout`).
- **FR-01.4:** Người dùng đăng nhập xem được hồ sơ (`GET /auth/me`), tự cập nhật thông tin cơ bản (`PATCH /auth/me`) và tự đổi mật khẩu (`PATCH /auth/password`, đồng thời thu hồi các refresh session cũ).
- **FR-01.5:** Hỗ trợ **Quên mật khẩu / Đặt lại mật khẩu qua Email** với token dùng 1 lần, lưu dạng hash trong DB, hết hạn sau 15–30 phút.
- **FR-01.6:** Tài khoản bị `blocked` hoặc `inactive` bị từ chối đăng nhập, bị thu hồi ngay các refresh session hiện có và nhận `401`/`403` trên API bảo vệ.
- **FR-01.7:** Backend RBAC là nguồn chân lý duy nhất với **exact roles** (`customer`, `employee`, `admin`); ẩn danh nhận `401`, sai role nhận `403`.
- **FR-01.8:** API áp dụng `helmet`, CORS theo whitelist và rate limiting cho `/auth/*`, `POST /orders` và `/orders/lookup`.

### FR-02 Storefront Catalog, Biến thể 1 trục & SEO cơ bản
- **FR-02.1:** Mỗi `Product` bắt buộc có ít nhất 1 `variant` trong `variants[]` (`sku`, `label`, `price`, `salePrice`, `effectivePrice`, `stockOnHand`, `stockReserved`, `availableStock`, `lowStockThreshold`, `imageUrl?`, `isActive`, `displayOrder`).
- **FR-02.2:** Danh sách sản phẩm (`GET /products`) phân trang (tối đa 48/trang, mặc định 12), chỉ trả về sản phẩm `isActive=true`, `isDeleted=false` và có ít nhất 1 variant hợp lệ.
- **FR-02.3:** Hỗ trợ tìm kiếm từ khóa (`name`, `shortDescription`, `slug`, `variants.sku`), lọc theo `category`, `brand`, `skinTypes`, khoảng giá (`minPrice`, `maxPrice`), tình trạng còn hàng (`availability`), và sắp xếp (`newest`, `price_asc`, `price_desc`, `popular`).
- **FR-02.4:** Trang chi tiết (`GET /products/:slug`) hiển thị đầy đủ ảnh, mô tả, thành phần, công dụng, hướng dẫn sử dụng, loại da phù hợp, rating đã duyệt và bộ chọn Variant (ẩn bộ chọn nếu chỉ có 1 variant mặc định).
- **FR-02.5:** Biến thể hết hàng (`availableStock <= 0`) hoặc `isActive=false` bị khóa chọn mua/checkout.
- **FR-02.6:** Storefront hỗ trợ dynamic `<title>` / meta description / OpenGraph, phục vụ `robots.txt`, `sitemap.xml` động và inject thẻ OG cho bot mạng xã hội trên route sản phẩm.

### FR-03 Giỏ hàng, Sổ địa chỉ, Guest Checkout & Tra cứu đơn
- **FR-03.1:** Khách vãng lai dùng Guest Cart (`localStorage`); khi đăng nhập thành công, frontend tự động gộp vào Persistent Cart trên server theo giới hạn tồn kho Variant.
- **FR-03.2:** Mỗi dòng giỏ hàng gắn theo `(productId, variantId)`, gộp số lượng khi thêm trùng biến thể, từ chối sản phẩm/biến thể ngưng bán hoặc vượt `availableStock`.
- **FR-03.3:** Khách hàng đăng nhập có sổ địa chỉ giao hàng riêng (CRUD + mặc định, **không có `postalCode`**) và có thể chọn lưu địa chỉ mới ngay tại Checkout.
- **FR-03.4:** Checkout hỗ trợ cả **Guest** (`userId = null`, không cần đăng nhập) và **Customer**. Bắt buộc có `shippingFullName`, `shippingPhone`, `shippingLine1`, `shippingWard`, `shippingDistrict`, `shippingProvince`; `contactEmail` tùy chọn với Guest.
- **FR-03.5:** Checkout tạo đơn với `orderStatus = pending`, `paymentStatus = unpaid`, `orderNo` định dạng `DRD-YYYYMMDD-NNNN`, snapshot bất biến thông tin giao hàng và từng `OrderItem` (gồm `variantId`, `variantLabelSnapshot`, `skuSnapshot`, `unitPrice`, `qty`, `lineTotal`), đồng thời dọn sạch giỏ hàng sau khi tạo đơn thành công.
- **FR-03.6:** Endpoint `POST /orders/preview` hoạt động cho cả Customer và Guest để tính trước chính xác khối 7 trường `totals` ở server.
- **FR-03.7:** Trang & API `/orders/lookup` cho phép tra cứu đơn công khai bằng cặp chính xác `orderNo` + `shippingPhone` (có rate limiting, ẩn `notesInternal`).

### FR-04 Vòng đời Đơn hàng, Tồn kho Variant, Vận đơn & Thanh toán
- **FR-04.1:** Trạng thái đơn hợp lệ: `pending -> processing -> shipped -> delivered`; cho phép hủy `pending | processing -> cancelled`; `delivered` và `cancelled` là trạng thái cuối; chặn hủy sau `shipped` ở Release 1.
- **FR-04.2:** **Tồn kho Variant:** Checkout dự trữ `stockReserved` trên đúng `variantId` (`inventoryState = reserved`); chuyển `shipped` trừ `stockOnHand` và giải phóng `stockReserved` (`inventoryState = deducted`); hủy trước `shipped` nhả `stockReserved` (`inventoryState = released`). Mọi cập nhật dùng conditional atomic update để đảm bảo idempotent (chỉ thực hiện đúng 1 lần).
- **FR-04.3:** Khi chuyển `processing -> shipped`, nhân viên/admin có thể đính kèm `carrierName` và `trackingCode` (hiển thị trên chi tiết đơn khách hàng và `/orders/lookup`).
- **FR-04.4:** **Khách tự hủy đơn khi `pending`:** Customer (đơn của mình) và Guest (đã xác thực `orderNo + shippingPhone`) có quyền hủy đơn khi `orderStatus = pending`. Hủy đơn đồng thời nhả tồn kho Variant, nhả `CouponRedemption`, hoàn `pointsRedeemed` vào ledger (nếu có), ghi `OrderStatusEvent` và bắn cảnh báo Telegram.
- **FR-04.5:** **Thanh toán Release 1:** Chỉ hỗ trợ `cod` và `bank_transfer`. Đơn `bank_transfer` tự động render mã **VietQR động** dựa trên cấu hình ngân hàng tại `/admin/settings`, `grandTotal` và `orderNo`.
- **FR-04.6:** **Phân quyền cập nhật thanh toán:**
  - `employee`: chỉ được chuyển `unpaid -> paid` (ghi `paidAt`, note và audit log). Yêu cầu chuyển `paid -> unpaid` từ `employee` trả về `403 FORBIDDEN`.
  - `admin`: được chuyển cả `unpaid -> paid` và `paid -> unpaid` (xóa `paidAt`, bắt buộc/khuyến nghị lý do, ghi audit log).

### FR-05 Vận hành Admin & Cấu hình cửa hàng
- **FR-05.1:** Thay `/admin/theme` bằng **`/admin/settings`** (Admin-only) để cấu hình: thông tin ngân hàng VietQR (mã ngân hàng/BIN, số tài khoản, tên chủ tài khoản), phí ship mặc định (VND) và ngưỡng freeship chung (VND, `null` nếu không áp dụng).
- **FR-05.2:** Dashboard Admin hiển thị tổng đơn và doanh thu hôm nay & tuần này (tổng `totals.grandTotal` của đơn `paymentStatus = paid` và `orderStatus != cancelled`, tính theo `paidAt`), số đơn theo trạng thái, và danh sách **Variant/SKU sắp hết hàng** (`availableStock <= lowStockThreshold`).
- **FR-05.3:** Danh sách đơn hàng Admin/Employee hỗ trợ tìm kiếm theo `orderNo`, `shippingPhone` và lọc theo `orderStatus`, `paymentStatus`, khoảng ngày.
- **FR-05.4:** Admin quản lý đầy đủ CRUD (soft delete) cho Products (kèm bảng `variants[]` inline), Categories, Brands (chặn xóa nếu còn sản phẩm tham chiếu).
- **FR-05.5:** Ảnh sản phẩm (`/uploads/products`, 1–6 ảnh) và banner (`/uploads/banners`) lưu đĩa cục bộ qua `StorageService`, tự động tối ưu/nén sang WebP khi upload; DB chỉ lưu URL/path metadata.
- **FR-05.6:** Admin quản lý Customers (xem danh sách, tìm kiếm, lịch sử đơn, block/unblock) và Staff (tạo mới, đổi role, bật/tắt; cấm tự khóa hoặc tự đổi role chính mình).

### FR-06 Audit Logging
- **FR-06.1:** Mọi thao tác ghi của Admin và Employee đều bắt buộc ghi `AuditLog` (`actorId`, `actorRole`, `action`, `entityType`, `entityId`, `previousValue`, `nextValue`, `note`, `createdAt`).
- **FR-06.2:** Phạm vi audit gồm: sản phẩm & biến thể, ảnh, danh mục, thương hiệu, trạng thái đơn, mã vận đơn, cập nhật & đảo ngược thanh toán, trạng thái khách hàng, role/trạng thái nhân sự, kiểm duyệt review, banner, khuyến mãi/coupon, điều chỉnh điểm loyalty thủ công và thay đổi `/admin/settings`.

### FR-07 Wishlist, Reviews & Banners
- **FR-07.1:** Customer có 1 Wishlist bền vững ở cấp `Product`; hỗ trợ thêm, xóa, xem giá & trạng thái còn hàng thực tế, chuyển nhanh vào giỏ (với sản phẩm 1 variant hoặc chọn variant); ẩn sản phẩm inactive/deleted mà không xóa bản ghi.
- **FR-07.2:** **Reviews:** Chỉ khách hàng đã đăng nhập có ít nhất 1 đơn **`delivered`** chứa sản phẩm mới được viết đánh giá (1 review/sản phẩm/khách, 1–5 sao + nội dung tùy chọn). Review mới và review vừa chỉnh sửa đều vào trạng thái `pending`, chỉ hiển thị công khai sau khi Employee/Admin duyệt `approved`. `ratingAverage` và `ratingCount` của sản phẩm chỉ tính từ review `approved`.
- **FR-07.3:** Admin quản lý Banners (ảnh WebP, tiêu đề, link, `displayOrder`, khoảng thời gian `[startAt, endAt]`, bật/tắt, soft delete); storefront chỉ hiển thị banner đang active trong khung thời gian hiện tại.

### FR-08 Loyalty & Hạng thành viên
- **FR-08.1:** Khách hàng thành viên có tài khoản Loyalty với số dư hiện tại, tổng điểm tích lũy trọn đời và hạng hiện tại, toàn bộ **suy xuất từ append-only `LoyaltyLedger`** (không lưu bộ đếm rời).
- **FR-08.2:** **Tích điểm tại `delivered`:** Điểm chỉ được cộng 1 lần duy nhất khi đơn đạt **`delivered`** (chống gian lận COD), bảo vệ bằng unique partial index trên `(orderId, type='accrual')`. Công thức: `earnBase = max(0, grandTotal - shippingFee)`, `basePoints = floor(earnBase / 1000)`, `awarded = floor(basePoints * tierEarnMultiplier)` theo hạng tại thời điểm giao.
- **FR-08.3:** **Đổi điểm tại Checkout:** Quy đổi `10đ/điểm`, bội số `100`, không vượt số dư hiện có và tối đa `20%` của `subtotal`; yêu cầu vượt ngưỡng bị từ chối thẳng (không tự động giảm). Điểm bị trừ ngay khi tạo đơn.
- **FR-08.4:** **Hoàn điểm tự động khi hủy trước `shipped`:** Nếu đơn có `pointsRedeemed > 0` bị hủy khi còn `pending` hoặc `processing` (do khách tự hủy hoặc nhân viên/admin hủy), hệ thống tự động ghi bút toán hoàn điểm (`type = 'refund'`) vào `LoyaltyLedger` (idempotent 1 lần/đơn).
- **FR-08.5:** **4 Hạng thành viên:** Đồng (0đ, 1.0x), Bạc (2.000 điểm, 1.1x, freeship >= 500.000đ), Vàng (5.000 điểm, 1.25x, freeship >= 300.000đ), Bạch Kim (15.000 điểm, 1.5x, luôn freeship). Hạng chỉ tăng theo tổng điểm tích lũy trọn đời; ngưỡng freeship áp dụng mức tốt nhất giữa cấu hình chung trong `/admin/settings` và hạng thành viên (đánh giá trên `subtotal - discountAmount`, trước khi trừ điểm).
- **FR-08.6:** Chỉ Admin có quyền điều chỉnh điểm thủ công kèm lý do bắt buộc và audit log.

### FR-09 Promotions & Coupons
- **FR-09.1:** Chỉ Admin được tạo/sửa/bật-tắt/soft-delete khuyến mãi và coupon; Employee chỉ xem read-only trong ngữ cảnh đơn hàng.
- **FR-09.2:** Mỗi đơn tối đa 1 coupon; không cộng dồn; kiểm tra hợp lệ ở server theo thứ tự lỗi rõ ràng (`COUPON_NOT_FOUND`, `COUPON_INACTIVE`, `COUPON_NOT_STARTED`, `COUPON_EXPIRED`, `COUPON_TIER_INELIGIBLE`, `COUPON_MIN_ORDER_NOT_MET`, `COUPON_NOT_APPLICABLE`, `COUPON_USAGE_LIMIT_REACHED`, `COUPON_CUSTOMER_LIMIT_REACHED`).
- **FR-09.3:** Guest Checkout vẫn áp dụng được coupon công khai, nhưng bị từ chối rõ nếu coupon giới hạn theo hạng thành viên (`tierCodes`) hoặc giới hạn lượt mỗi khách (`usageLimitPerCustomer`).
- **FR-09.4:** Mọi đơn hàng lưu cố định khối 7 trường `totals` (`subtotal`, `discountAmount`, `couponRef`, `pointsRedeemed`, `pointsDiscountAmount`, `shippingFee`, `grandTotal`) tính tại server, `grandTotal >= 0`, và nhả `CouponRedemption` (`applied -> released`) khi đơn bị hủy trước `shipped`.

### FR-10 Thông báo Vận hành
- **FR-10.1:** Khi có đơn hàng mới hoặc khi khách tự hủy đơn, hệ thống gửi **Telegram Bot alert** tới nhóm/kênh vận hành nội bộ.
- **FR-10.2:** Khi tạo đơn có `contactEmail` (cả Guest và Customer), hệ thống gửi **Email xác nhận đơn hàng** kèm mã đơn, tóm tắt sản phẩm, `grandTotal` và hướng dẫn VietQR (nếu chọn `bank_transfer`).
- **FR-10.3:** Toàn bộ việc gửi Telegram và Email xác nhận đơn chạy **async, best-effort** — lỗi kết nối bên thứ 3 được log lại nhưng tuyệt đối không làm thất bại luồng checkout hoặc hủy đơn. Riêng email đặt lại mật khẩu trả lỗi rõ nếu dịch vụ mail lỗi cấu hình.

---

## 5. Ngoài phạm vi Release 1 (Out of Scope — Release 2)

| Hạng mục | Đẩy sang Release 2 |
| --- | --- |
| **Danh mục & Kho** | Biến thể đa trục (ma trận 2+ thuộc tính), đa kho/chi nhánh, lịch sử biến động tồn kho chi tiết (`stock_movements`) |
| **Thanh toán** | Webhook tự động SePay / Casso, cổng MoMo / VNPay IPN, đối soát tự động |
| **Giao vận & Đổi trả** | Tích hợp API GHN / GHTK tính phí & tạo vận đơn tự động, yêu cầu trả hàng / hoàn tiền sau `shipped` |
| **Engagement & Auth** | Upload ảnh trong review, chu kỳ nâng/hạ hạng theo năm, đăng nhập Google OAuth / OTP SĐT, 2FA Admin |
| **Báo cáo & Kênh khác** | Biểu đồ doanh thu 7/30 ngày, báo cáo doanh thu theo `delivered`, xuất CSV/Excel, thao tác hàng loạt, Zalo OA / SMS |
| **Hạ tầng & SEO sâu** | Chuyển sang Next.js SSR / Blog SEO chuyên sâu, lưu ảnh trên Cloudflare R2 / S3 / CDN |

---

## 6. Quyết định Kỹ thuật đã chốt (Resolved Technical Decisions)

- **Stack:** Backend `Node.js + Express + TypeScript + MongoDB/Mongoose + Zod`; Frontend `React 18 + Vite 6 + TypeScript + React Router 6`.
- **UI Architecture:** Tailwind CSS + Design Tokens `Botanical Editorial` + Accessible Primitives (Radix/shadcn-style). Gỡ bỏ `global.css` 61KB và mọi code/asset liên quan đến `Minimal Apothecary` và `Botanical Emblem`.
- **Auth:** Access Token JWT ngắn hạn + Refresh Token trong `HttpOnly` cookie lưu hash session trong DB; Forgot/Reset Password qua Email; `helmet` + rate limiting.
- **Toàn vẹn dữ liệu:** Áp dụng **MongoDB multi-document transactions** trên MongoDB Replica Set (MongoDB Atlas trên production; single-node replica set `rs0` trên dev/test/CI) kết hợp conditional atomic updates, atomic claim và `Idempotency-Key`, đảm bảo nhất quán và idempotency cho checkout, tồn kho Variant, coupon, điểm Loyalty và `AuditLog`/Review.
- **Media Storage:** Local disk `/uploads/products` và `/uploads/banners` sau `StorageService` interface, nén/resize WebP khi upload; sẵn sàng chuyển R2/S3 ở Release 2.
- **Deployment:** DigitalOcean Droplet + Nginx + PM2 + MongoDB Atlas, kèm quy trình backup/restore định kỳ cho cả MongoDB và thư mục `/uploads`.

---

## 7. Yêu cầu UX, Phi chức năng & Kiểm chứng

- **UX Mobile-first:** Giao diện mua hàng ưu tiên thao tác một tay trên di động (Cart Drawer, bộ chọn Variant rõ ràng, sticky Add-to-Cart, QR VietQR dễ quét/copy STK & nội dung). Giao diện Employee/Admin dày đặc thông tin, rõ ràng, ưu tiên tốc độ xử lý.
- **Accessibility:** Hỗ trợ điều hướng bàn phím, focus ring rõ ràng, độ tương phản đạt chuẩn, label đầy đủ cho form.
- **Bảo mật & Hiệu năng:** Mọi endpoint danh sách đều phân trang/giới hạn; log lỗi server không làm lộ secrets hoặc thông tin nhạy cảm của khách.
- **Kiểm chứng:** Mọi thay đổi được kiểm tra bằng bộ test API, `npm run smoke` và E2E Playwright (4 hành trình: Guest, Customer, Employee, Admin trên mobile & desktop) theo regression checklist được cập nhật đồng bộ ở Wave 0.
