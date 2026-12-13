# DrDo.vn Requirements (Release 1 — Production Commerce Ready)

## 1. Tóm tắt Sản phẩm

**DrDo.vn** là nền tảng thương mại điện tử mỹ phẩm & skincare tiếng Việt hướng tới vận hành bán hàng thật (Release 1), tái cấu trúc có chọn lọc trên nền `apps/api` và `apps/web` hiện tại.

- **Mục tiêu chính:** Cho phép cả khách vãng lai (Guest) lẫn thành viên (Customer) khám phá sản phẩm skincare theo phân loại/dung tích và loại da, đặt hàng qua COD hoặc VietQR động, tra cứu và tự hủy đơn khi còn `pending`; đồng thời giúp Employee/Admin vận hành đơn hàng, tồn kho cấp Variant, khuyến mãi, Loyalty, đánh giá và cấu hình cửa hàng an toàn, có kiểm toán đầy đủ.
- **Định vị thương hiệu duy nhất:** `Botanical Editorial` (gỡ bỏ hoàn toàn `/admin/theme` và các theme khác).
- **Quy chiếu nguồn chân lý:** `docs/prd.md` là tài liệu chuẩn cao nhất; tài liệu này cụ thể hóa thành các yêu cầu chức năng `FR-01` → `FR-19` và phi chức năng.

---

## 2. Nhóm Người dùng & Phân quyền (Users & Roles)

- **Guest Shopper:** Khách chưa đăng nhập. Được duyệt storefront, dùng Guest Cart (`localStorage`), áp coupon công khai, đặt hàng Guest Checkout (`userId = null`), tra cứu đơn bằng `orderNo + shippingPhone` tại `/orders/lookup` và tự hủy đơn khi `orderStatus = pending`.
- **Customer:** Thành viên đăng nhập (`roles: ['customer']`). Có toàn bộ quyền của Guest cộng thêm: Persistent Cart (tự merge khi login), sổ địa chỉ, hồ sơ & đổi mật khẩu, lịch sử đơn, Wishlist, Loyalty & hạng thành viên, coupon giới hạn theo hạng/khách hàng và viết Review cho sản phẩm đã giao (`delivered`).
- **Employee:** Nhân viên vận hành (`roles: ['employee']`). Xử lý đơn hàng (`pending -> processing -> shipped -> delivered` hoặc hủy trước `shipped`), cập nhật mã vận đơn (`carrierName`, `trackingCode`), xác nhận thanh toán `unpaid -> paid`, kiểm duyệt Review và xem read-only coupon trong ngữ cảnh đơn. Không được đảo ngược `paid -> unpaid`, không được truy cập catalog, settings, customers, staff, dashboard hay điều chỉnh Loyalty.
- **Admin:** Quản trị viên (`roles: ['admin']`). Toàn quyền cấu hình `/admin/settings`, quản lý catalog & variants, danh mục/thương hiệu, banners, promotions/coupons, membership tiers & điều chỉnh điểm thủ công, khách hàng, nhân sự, xử lý đơn, **quyền duy nhất đảo ngược `paid -> unpaid`**, xem Dashboard và Audit Log.

---

## 3. Phạm vi Release 1 & Ngoài phạm vi

### Trong phạm vi Release 1 (In Scope)
- Storefront mobile-first (`Botanical Editorial`, Tailwind CSS + Radix/shadcn-style primitives), SEO cơ bản (dynamic meta/OG, `robots.txt`, `sitemap.xml`, OG tag injection cho bot).
- Biến thể 1 trục (`Product.variants[]`) và bộ lọc loại da (`skinTypes[]`).
- Access JWT + Refresh Token trong `HttpOnly` cookie (rotation & thu hồi), Quên mật khẩu qua Email, tự sửa hồ sơ & đổi mật khẩu, `helmet` + rate limiting.
- Guest Cart merge, Persistent Cart theo `(productId, variantId)`, Guest Checkout + Customer Checkout, sổ địa chỉ (không `postalCode`), `/orders/lookup`, khách tự hủy khi `pending`.
- Thanh toán `cod` + `bank_transfer` (VietQR động từ `/admin/settings`); đối soát thủ công (`paid -> unpaid` chỉ Admin).
- Phí ship & ngưỡng freeship cấu hình trong `/admin/settings`; mã vận đơn `carrierName` + `trackingCode`.
- Tồn kho cấp Variant, cảnh báo low-stock cấp Variant/SKU, lọc đơn nâng cao.
- Wishlist, Reviews (điều kiện `delivered`, moderation), Banners, Loyalty (tích điểm 1 lần khi `delivered`, tự động hoàn điểm khi hủy trước `shipped`, 4 hạng), Promotions/Coupons.
- Thông báo async best-effort: Telegram Bot alert (đơn mới, khách tự hủy) + Email xác nhận đơn.
- Upload ảnh `/uploads/products` (1–6 ảnh) và `/uploads/banners` lưu local disk sau `StorageService`, tự động nén WebP.
- Audit logging đầy đủ cho mọi thao tác ghi của staff.

### Ngoài phạm vi Release 1 (Out of Scope — Release 2)
- Biến thể đa trục (2+ thuộc tính), đa kho, lịch sử biến động tồn kho chi tiết.
- Webhook thanh toán tự động (SePay/Casso), cổng MoMo/VNPay IPN, phương thức `momo_manual`.
- Tích hợp API vận chuyển GHN/GHTK, yêu cầu đổi trả/hoàn tiền sau `shipped`.
- Ảnh đính kèm review, nâng/hạ hạng Loyalty theo chu kỳ năm.
- Đăng nhập Google OAuth, OTP SĐT, 2FA Admin.
- Biểu đồ doanh thu, báo cáo theo `delivered`, xuất CSV/Excel, thao tác hàng loạt, Zalo OA/SMS.
- Next.js SSR/Blog SEO chuyên sâu, Cloudflare R2/S3/CDN.

---

## 4. Yêu cầu Chức năng (Functional Requirements)

### FR-01 Xác thực, Phiên đăng nhập & Quên mật khẩu
- **FR-01.1:** `POST /auth/register` tạo tài khoản với role mặc định `customer`; bỏ qua mọi giá trị `roles`/`status` từ client.
- **FR-01.2:** `POST /auth/login` xác thực mọi role (`customer`, `employee`, `admin`), trả về Access Token (JWT ngắn hạn) và đặt Refresh Token trong `HttpOnly; SameSite` cookie; lưu bản băm (`tokenHash`) trong `RefreshSession`.
- **FR-01.3:** `POST /auth/refresh` xoay vòng Refresh Token (token rotation) và cấp Access Token mới; phát hiện tái sử dụng token cũ sẽ thu hồi chuỗi phiên.
- **FR-01.4:** `POST /auth/logout` thu hồi Refresh Token hiện tại và xóa cookie.
- **FR-01.5:** Người dùng đăng nhập xem được hồ sơ (`GET /auth/me`), sửa thông tin cơ bản (`PATCH /auth/me`) và đổi mật khẩu (`PATCH /auth/password`, thu hồi các `RefreshSession` cũ).
- **FR-01.6:** `POST /auth/forgot-password` gửi email chứa liên kết đặt lại mật khẩu (token ngẫu nhiên lưu dạng hash trong `PasswordResetToken`, dùng 1 lần, hết hạn 15–30 phút); `POST /auth/reset-password` cập nhật mật khẩu mới và thu hồi toàn bộ phiên đăng nhập cũ.
- **FR-01.7:** Tài khoản `blocked` hoặc `inactive` không thể đăng nhập, bị thu hồi refresh session và bị từ chối trên mọi API bảo vệ (`401`/`403`).

### FR-02 Phân quyền RBAC & Bảo vệ API
- **FR-02.1:** Backend là nguồn chân lý duy nhất về phân quyền; kiểm tra role ở frontend chỉ phục vụ UX.
- **FR-02.2:** Roles là **exact**: tài khoản `admin` không tự động mang role `employee`; các route vận hành dùng chung handler nhưng mount tách biệt dưới `/employee/*` và `/admin/*`.
- **FR-02.3:** Request ẩn danh vào API bảo vệ trả `401`; sai role trả `403 FORBIDDEN`.
- **FR-02.4:** Chỉ `admin` được gọi API đảo ngược thanh toán `paid -> unpaid`; `employee` gọi sẽ nhận `403`.
- **FR-02.5:** Áp dụng `helmet`, CORS whitelist và rate limiting cho `/auth/*`, `POST /orders` và `/orders/lookup`.

### FR-03 Danh mục Sản phẩm, Biến thể 1 trục & SEO cơ bản
- **FR-03.1:** Mỗi `Product` có mảng `variants[]` (tối thiểu 1 phần tử). Mỗi `variant` có `_id`, `sku` (unique uppercase), `label`, `price`, `salePrice`, `effectivePrice`, `stockOnHand`, `stockReserved`, `availableStock`, `lowStockThreshold`, `imageUrl?`, `isActive`, `displayOrder`.
- **FR-03.2:** Sản phẩm công khai (`GET /products`, `GET /products/featured`, `GET /products/:slug`, `GET /products/:slug/related`) chỉ hiển thị khi `isActive=true`, `isDeleted=false` và có ít nhất 1 variant `isActive=true`.
- **FR-03.3:** `GET /products` hỗ trợ phân trang (`page >= 1`, `limit` 1–48, mặc định 12), tìm kiếm từ khóa (`name`, `shortDescription`, `slug`, `variants.sku`), lọc theo `category`, `brand`, `skinTypes`, khoảng giá (`minPrice`, `maxPrice`), `availability` (`all | in_stock | out_of_stock`), và sắp xếp (`newest | price_asc | price_desc | popular`).
- **FR-03.4:** Trang chi tiết hiển thị đầy đủ thông tin mỹ phẩm (`ingredients`, `benefits[]`, `usageInstructions`, `skinTypes[]`), ảnh, đánh giá đã duyệt và bộ chọn Variant (ẩn bộ chọn nếu chỉ có 1 variant mặc định).
- **FR-03.5:** Variant hết hàng (`availableStock <= 0`) hoặc `isActive=false` không thể thêm vào giỏ hoặc checkout.
- **FR-03.6:** Cung cấp dynamic `<title>`/meta/OpenGraph trên web, `robots.txt`, `sitemap.xml` từ backend và middleware inject thẻ OG nhẹ cho bot Facebook/Zalo trên route `/products/:slug`.

### FR-04 Danh mục (Category) & Thương hiệu (Brand)
- **FR-04.1:** Khách hàng xem được danh sách Category và Brand đang hoạt động (`GET /categories`, `GET /brands`).
- **FR-04.2:** Admin tạo, sửa, bật/tắt và soft delete Category/Brand.
- **FR-04.3:** Chặn xóa Category/Brand nếu vẫn còn sản phẩm chưa xóa tham chiếu tới (trả `409 CATEGORY_IN_USE` / `BRAND_IN_USE`).

### FR-05 Giỏ hàng (Guest Cart & Persistent Cart)
- **FR-05.1:** Khách vãng lai dùng Guest Cart (`localStorage`) lưu `(productId, variantId, qty)`. Khi đăng nhập, hệ thống tự động gộp vào Persistent Cart trên server theo giới hạn tồn kho Variant.
- **FR-05.2:** Customer đăng nhập có một Persistent Cart duy nhất gắn với tài khoản; thêm trùng `(productId, variantId)` sẽ cộng dồn số lượng và cập nhật snapshot giá mới nhất của variant.
- **FR-05.3:** Giỏ hàng từ chối sản phẩm/variant ngưng bán hoặc số lượng vượt `availableStock` của variant.
- **FR-05.4:** Tổng tiền giỏ hàng được tính lại tức thì sau mọi thao tác thêm/sửa/xóa.

### FR-06 Thanh toán (Checkout), Guest Checkout & Tra cứu đơn công khai
- **FR-06.1:** Checkout (`POST /orders`) và xem trước tổng tiền (`POST /orders/preview`) hỗ trợ cả **Customer** lẫn **Guest** (`Order.userId = null`).
- **FR-06.2:** Bắt buộc cung cấp thông tin giao hàng gồm `shippingFullName`, `shippingPhone`, `shippingLine1`, `shippingLine2?`, `shippingWard`, `shippingDistrict`, `shippingProvince` (**không có `postalCode`**). `contactEmail` bắt buộc nếu có tài khoản hoặc tùy chọn với Guest.
- **FR-06.3:** Customer có thể chọn từ sổ địa chỉ đã lưu hoặc nhập mới kèm tùy chọn lưu vào sổ địa chỉ ngay khi checkout.
- **FR-06.4:** Mỗi đơn hàng được cấp mã `orderNo` theo định dạng `DRD-YYYYMMDD-NNNN`, khởi tạo `orderStatus = pending`, `paymentStatus = unpaid`, lưu snapshot bất biến thông tin giao hàng và từng `OrderItem` (`productId`, `variantId`, `nameSnapshot`, `variantLabelSnapshot`, `skuSnapshot`, `imageUrlSnapshot`, `unitPrice`, `qty`, `lineTotal`).
- **FR-06.5:** Giỏ hàng server (nếu đăng nhập) hoặc Guest Cart (ở client) được xóa sạch sau khi tạo đơn thành công.
- **FR-06.6:** Trang & API công khai `POST /orders/lookup` (hoặc query xác thực) cho phép tra cứu đơn bằng cặp chính xác `orderNo + shippingPhone`; trả về trạng thái đơn, trạng thái thanh toán, thông tin VietQR (nếu `bank_transfer` & `unpaid`), mã vận đơn, `items[]`, `totals` và `timeline[]` (ẩn `notesInternal`).

### FR-07 Vòng đời Đơn hàng, Vận đơn & Khách tự hủy
- **FR-07.1:** Trạng thái hợp lệ: `pending`, `processing`, `shipped`, `delivered`, `cancelled`. Chuyển đổi hợp lệ: `pending -> processing | cancelled`, `processing -> shipped | cancelled`, `shipped -> delivered`. `delivered` và `cancelled` là trạng thái cuối; mọi chuyển ngược hoặc hủy sau `shipped` đều bị từ chối.
- **FR-07.2:** Khi chuyển `processing -> shipped`, nhân viên/admin có thể nhập `carrierName` và `trackingCode` để hiển thị cho khách hàng.
- **FR-07.3:** Khách hàng được **tự hủy đơn khi `orderStatus = pending`**:
  - Customer hủy đơn của mình qua `POST /orders/:orderNo/cancel`.
  - Guest hủy đơn qua `POST /orders/lookup/cancel` kèm xác thực `orderNo + shippingPhone`.
- **FR-07.4:** Mọi thay đổi trạng thái đều ghi `OrderStatusEvent` (`fromStatus`, `toStatus`, `changedBy` hoặc `guest`, `reason`, `createdAt`).

### FR-08 Tồn kho theo Variant
- **FR-08.1:** Checkout dự trữ `stockReserved` trên đúng `variantId` (`inventoryState = reserved`).
- **FR-08.2:** Chuyển `shipped` trừ `stockOnHand` và giải phóng `stockReserved` trên từng `variantId` (`inventoryState = deducted`), đồng thời tăng `soldCount` ở Product.
- **FR-08.3:** Hủy đơn trước `shipped` (dù do khách hay staff thực hiện) giải phóng `stockReserved` trên từng `variantId` (`inventoryState = released`).
- **FR-08.4:** Mọi tác động tồn kho sử dụng conditional atomic update trên `inventoryState` để đảm bảo idempotent (không bao giờ trừ đúp hoặc nhả đúp).

### FR-09 Tài khoản Khách hàng
- **FR-09.1:** Customer xem và chỉnh sửa hồ sơ cá nhân, đổi mật khẩu.
- **FR-09.2:** Customer quản lý sổ địa chỉ giao hàng của riêng mình (CRUD + đặt mặc định, không có `postalCode`); sửa/xóa địa chỉ không ảnh hưởng snapshot của đơn hàng cũ.
- **FR-09.3:** Customer xem lịch sử đơn hàng (mới nhất trước) và chi tiết đơn gồm timeline, mã vận đơn, items snapshot, khối 7 trường `totals`, VietQR (nếu `bank_transfer` chưa trả), và nút tự hủy khi `pending`.

### FR-10 Bàn làm việc Employee
- **FR-10.1:** Employee xem danh sách đơn, tìm kiếm theo `orderNo`/`shippingPhone`, lọc theo `orderStatus`/`paymentStatus`/ngày, xem chi tiết đơn và xử lý luồng trạng thái + nhập `carrierName`/`trackingCode`.
- **FR-10.2:** Employee chỉ được xác nhận thanh toán **`unpaid -> paid`** (không được đảo ngược `paid -> unpaid`).
- **FR-10.3:** Employee duyệt, từ chối hoặc xóa Review trong hàng đợi kiểm duyệt, và xem read-only thông tin coupon trong ngữ cảnh đơn hàng.
- **FR-10.4:** Employee bị chặn (`403`) khỏi toàn bộ route `/admin/*` (dashboard, catalog, settings, customers, staff, banners, promotions/coupons, loyalty adjustment, audit log).

### FR-11 Dashboard Admin & Cấu hình cửa hàng (`/admin/settings`)
- **FR-11.1:** Thay `/admin/theme` bằng `/admin/settings` (Admin-only) lưu trong `SiteSetting` gồm: thông tin ngân hàng VietQR (`bankCode`/`bin`, `accountNumber`, `accountName`), `defaultShippingFee` (VND) và `freeShippingThreshold` chung (VND hoặc `null`).
- **FR-11.2:** Dashboard Admin hiển thị số đơn & doanh thu hôm nay/tuần này (tổng `totals.grandTotal` của đơn `paymentStatus = paid` và `orderStatus != cancelled`, tính theo `paidAt`), đếm đơn theo trạng thái, và danh sách **Variant/SKU sắp hết hàng** (`availableStock <= lowStockThreshold`).
- **FR-11.3:** Bộ lọc đơn ở `/admin/orders` hỗ trợ tìm theo `orderNo`, `shippingPhone`, `orderStatus`, `paymentStatus`, khoảng ngày.

### FR-12 Quản trị Catalog, Biến thể & Hình ảnh
- **FR-12.1:** Admin tạo, sửa, bật/tắt, soft delete Product và quản lý danh sách `variants[]` inline (thêm/sửa/ẩn/xóa variant không ràng buộc đơn đang mở hoặc kiểm tra SKU unique toàn cục).
- **FR-12.2:** Upload 1–6 ảnh/sản phẩm lưu tại `/uploads/products` qua `StorageService`; hệ thống tự động nén và chuyển đổi sang **WebP** tối ưu dung lượng, DB chỉ lưu URL/path metadata. Hỗ trợ thay thế và xóa từng ảnh.

### FR-13 Quản trị Đơn hàng & Thanh toán thủ công
- **FR-13.1:** Release 1 chỉ hỗ trợ `cod` và `bank_transfer` (VietQR động). Mọi đơn mới khởi tạo `paymentStatus = unpaid`.
- **FR-13.2:** `unpaid -> paid` (Admin hoặc Employee) thiết lập `paidAt` và ghi `AuditLog`.
- **FR-13.3:** `paid -> unpaid` (**chỉ Admin**) xóa `paidAt`, yêu cầu lý do/ghi chú và ghi `AuditLog`.

### FR-14 Quản trị Khách hàng
- **FR-14.1:** Admin xem danh sách khách hàng, tìm theo tên, email, SĐT; xem chi tiết hồ sơ và lịch sử đơn.
- **FR-14.2:** Admin khóa/mở khóa (`active` ↔ `blocked`) tài khoản khách hàng; khi khóa, thu hồi ngay mọi `RefreshSession` đang hoạt động và ghi `AuditLog`.

### FR-15 Quản trị Nhân sự (Staff)
- **FR-15.1:** Admin xem danh sách nhân sự, tạo tài khoản `admin` hoặc `employee`, đổi role, kích hoạt/vô hiệu hóa.
- **FR-15.2:** Admin không thể tự vô hiệu hóa hoặc tự đổi role của chính tài khoản đang đăng nhập. Mọi thay đổi đều ghi `AuditLog`.

### FR-16 Khuyến mãi & Mã giảm giá
- **FR-16.1:** Chỉ Admin được tạo/sửa/bật-tắt/soft-delete Promotion và Coupon; Employee chỉ xem read-only trong đơn hàng.
- **FR-16.2:** Promotion hỗ trợ `percentage` (kèm `maxDiscountAmount`) hoặc `fixed_amount`, giới hạn thời gian `[startAt, endAt]`, `minOrderTotal`, phạm vi `productIds`/`categoryIds`/`brandIds` (xác định **discount base** trên các dòng sản phẩm khớp phạm vi) và `tierCodes`.
- **FR-16.3:** Coupon có mã duy nhất (case-insensitive), `usageLimitTotal`, `usageLimitPerCustomer`. Mỗi đơn chỉ áp dụng tối đa 1 coupon, kiểm tra ở server theo thang lỗi chi tiết (`COUPON_NOT_FOUND` → `COUPON_INACTIVE` → `COUPON_NOT_STARTED` → `COUPON_EXPIRED` → `COUPON_TIER_INELIGIBLE` → `COUPON_MIN_ORDER_NOT_MET` → `COUPON_NOT_APPLICABLE` → `COUPON_USAGE_LIMIT_REACHED` → `COUPON_CUSTOMER_LIMIT_REACHED`).
- **FR-16.4:** Mọi đơn lưu cố định khối 7 trường `totals` (`subtotal`, `discountAmount`, `couponRef`, `pointsRedeemed`, `pointsDiscountAmount`, `shippingFee`, `grandTotal`) tính tại server, `grandTotal >= 0`. Hủy đơn trước `shipped` chuyển `CouponRedemption` từ `applied` sang `released`.

### FR-17 Wishlist, Reviews & Banners
- **FR-17.1:** Wishlist bền vững theo từng Customer ở cấp `Product`; hiển thị giá/tình trạng còn hàng hiện tại; ẩn sản phẩm inactive mà không xóa dòng; hỗ trợ chuyển nhanh vào giỏ hàng.
- **FR-17.2:** **Reviews:** Chỉ Customer đã có đơn **`delivered`** chứa sản phẩm mới được gửi 1 review (1–5 sao + bình luận tùy chọn). Review mới và review vừa chỉnh sửa đều có `status = pending`, chỉ công khai sau khi Employee/Admin duyệt `approved`. `ratingAverage` và `ratingCount` trên Product chỉ tổng hợp từ review `approved`.
- **FR-17.3:** Admin quản lý Banners (upload ảnh WebP dưới `/uploads/banners`, tiêu đề, link, `displayOrder`, `[startAt, endAt]`, bật/tắt, soft delete); storefront chỉ hiển thị banner hợp lệ trong khung giờ hiện tại.

### FR-18 Loyalty & Hạng thành viên
- **FR-18.1:** Số dư điểm và tổng điểm tích lũy trọn đời luôn suy xuất từ append-only `LoyaltyLedger`, không lưu biến đếm rời.
- **FR-18.2:** **Tích điểm khi `delivered`:** Điểm chỉ được cộng 1 lần duy nhất khi đơn đạt **`delivered`** (chống gian lận đơn COD), bảo vệ bằng unique partial index. Công thức: `earnBase = max(0, grandTotal - shippingFee)`, `basePoints = floor(earnBase / 1000)`, `awarded = floor(basePoints * tierEarnMultiplier)`.
- **FR-18.3:** **Đổi điểm tại Checkout:** Quy đổi `10đ/điểm`, bội số `100`, không vượt số dư và tối đa `20%` của `subtotal` (từ chối nếu vượt hạn mức). Điểm bị trừ khi tạo đơn.
- **FR-18.4:** **Tự động hoàn điểm khi hủy trước `shipped`:** Nếu đơn có `pointsRedeemed > 0` bị hủy khi còn `pending` hoặc `processing`, hệ thống tự động ghi bút toán hoàn điểm (`refund`) vào `LoyaltyLedger` (idempotent 1 lần/đơn).
- **FR-18.5:** 4 hạng thành viên (Đồng 0 / 1.0x, Bạc 2.000 / 1.1x / freeship 500k, Vàng 5.000 / 1.25x / freeship 300k, Bạch Kim 15.000 / 1.5x / luôn freeship). Ngưỡng freeship áp dụng mức có lợi nhất giữa cấu hình chung trong `SiteSetting` và hạng thành viên (tính trên `subtotal - discountAmount`, trước khi trừ điểm).
- **FR-18.6:** Chỉ Admin được điều chỉnh điểm thủ công kèm lý do bắt buộc và audit log.

### FR-19 Thông báo Vận hành & Audit Logging
- **FR-19.1:** **Telegram Bot nội bộ:** Gửi thông báo bất đồng bộ khi có đơn hàng mới (mã đơn, tổng tiền, phương thức, SĐT khách) hoặc khi khách tự hủy đơn `pending`.
- **FR-19.2:** **Email xác nhận đơn:** Gửi email bất đồng bộ khi tạo đơn có `contactEmail` (cả Guest lẫn Customer), kèm mã đơn và thông tin VietQR nếu chọn `bank_transfer`.
- **FR-19.3:** Lỗi gửi Telegram/Email xác nhận đơn được log nhưng không làm gián đoạn hay thất bại luồng checkout/hủy đơn.
- **FR-19.4:** **Audit Logging:** Mọi thao tác ghi của Employee/Admin trên hệ thống đều ghi bản ghi bất biến gồm `actor`, `action`, `entityType`, `entityId`, `previousValue`, `nextValue`, `note`, `createdAt`.

---

## 5. Tham chiếu Mô hình Dữ liệu (Data Model Reference)

Các entity chính trong MongoDB (`erd.md` sẽ được đồng bộ chi tiết ở Wave 0):
- `USERS`, `REFRESH_SESSIONS`, `PASSWORD_RESET_TOKENS`, `ADDRESSES`
- `BRANDS`, `CATEGORIES`, `PRODUCTS` (chứa mảng nhúng `variants[]`)
- `CARTS`, `CART_ITEMS` (gắn `productId` + `variantId`)
- `ORDERS` (`userId` optional, `carrierName`, `trackingCode`, khối 7 trường `totals`, `inventoryState`), `ORDER_ITEMS` (kèm `variantId`, `variantLabelSnapshot`, `skuSnapshot`), `ORDER_STATUS_EVENTS`, `ORDER_COUNTERS`
- `PROMOTIONS`, `COUPONS`, `COUPON_REDEMPTIONS`
- `MEMBERSHIP_TIERS`, `LOYALTY_ACCOUNTS`, `LOYALTY_LEDGER`
- `WISHLIST_ITEMS`, `REVIEWS`, `BANNERS`
- `SITE_SETTINGS` (VietQR bank info, `defaultShippingFee`, `freeShippingThreshold`), `AUDIT_LOGS`

*(Lưu ý: Không tồn tại bảng `PAYMENTS`, `ROLES`, `ROLE_PERMISSIONS` rời trong Release 1.)*

---

## 6. Yêu cầu Dữ liệu Sản phẩm (Product Data Requirements)

- Thông tin cấp Product: `name`, `slug`, `brand`, `category`, `shortDescription`, `description`, `ingredients`, `benefits[]`, `usageInstructions`, `skinTypes[]`, `images[]` (1–6 ảnh WebP), `ratingAverage`, `ratingCount`, `isActive`, `isDeleted`.
- Thông tin cấp Variant (`variants[]`): `sku`, `label` (vd: `30ml`, `50ml`), `price`, `salePrice`, `effectivePrice`, `stockOnHand`, `stockReserved`, `availableStock`, `lowStockThreshold`, `imageUrl?`, `isActive`, `displayOrder`.
- Dữ liệu seed mẫu hỗ trợ đầy đủ 6 danh mục skincare tiếng Việt (Serum, Kem Dưỡng, Toner, Sữa Rửa Mặt, Mặt Nạ, Kem Chống Nắng), sản phẩm có nhiều biến thể, biến thể sắp hết hàng, đơn Guest/Customer và mã coupon mẫu.

---

## 7. Yêu cầu UX & Phi chức năng (UX & Non-Functional Requirements)

### UX Requirements
- **Design System duy nhất:** `Botanical Editorial` xây dựng trên **Tailwind CSS + Design Tokens + Accessible Primitives (Radix/shadcn-style)**; loại bỏ file `global.css` 61KB.
- **Mobile-first Storefront:** Cart Drawer trượt mượt, chọn Variant trực quan, sticky Add-to-Cart trên trang chi tiết, lọc `skinTypes` dễ chạm, hiển thị mã VietQR kèm nút sao chép nhanh STK/số tiền/nội dung.
- **Operational Admin/Employee UI:** Bảng dữ liệu gọn, mật độ thông tin hợp lý, thao tác nhanh đơn hàng/biến thể/duyệt review, xử lý đầy đủ trạng thái loading, empty, unauthorized và lỗi API.
- **Accessibility:** Điều hướng bàn phím, focus visible, độ tương phản đạt chuẩn và nhãn `<label>` rõ ràng.

### Non-Functional Requirements
- **Bảo mật:** Mật khẩu băm `bcryptjs`, Access JWT ngắn hạn + Refresh Token `HttpOnly` cookie, Forgot Password token băm 1 lần, `helmet`, CORS whitelist, rate limiting cho auth, checkout và tra cứu đơn.
- **Tính toàn vẹn & Độ tin cậy:** MongoDB multi-document transactions trên Replica Set (MongoDB Atlas trên production, single-node `rs0` cho dev/test/CI) kết hợp conditional atomic updates, atomic claim và `Idempotency-Key` cho checkout, tồn kho Variant, coupon redemption, loyalty ledger và review/audit.
- **Hiệu năng:** Phân trang toàn bộ danh sách storefront và bảng admin; ảnh upload tự động nén WebP; bundle frontend tối ưu.
- **Vận hành & Backup:** Log lỗi server không rò rỉ secrets/PII; tài liệu hóa quy trình backup/restore định kỳ cho MongoDB Atlas và thư mục `/uploads`.

---

## 8. Stack, Hạ tầng & Bề mặt API Đề xuất

### Stack & Deployment
- **Frontend:** React 18 + Vite 6 + TypeScript + React Router 6 + Tailwind CSS + Radix/shadcn-style primitives.
- **Backend:** Node.js + Express + TypeScript + MongoDB + Mongoose + Zod.
- **Deployment:** DigitalOcean Droplet + Nginx + PM2 + MongoDB Atlas.

### Suggested API Surface (Baseline Release 1)
- **Auth:** `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me`, `PATCH /auth/me`, `PATCH /auth/password`, `POST /auth/forgot-password`, `POST /auth/reset-password`
- **Public Catalog & SEO:** `GET /products`, `GET /products/featured`, `GET /products/:slug`, `GET /products/:slug/related`, `GET /categories`, `GET /brands`, `GET /banners`, `GET /settings/public` (VietQR/shipping summary), `GET /sitemap.xml`
- **Cart & Addresses (Customer):** `GET /cart`, `POST /cart/items`, `PATCH /cart/items/:id`, `DELETE /cart/items/:id`, `GET /addresses`, `POST /addresses`, `PATCH /addresses/:id`, `DELETE /addresses/:id`, `PATCH /addresses/:id/default`
- **Orders & Lookup (Guest + Customer):** `POST /orders/preview`, `POST /orders`, `POST /orders/lookup`, `POST /orders/lookup/cancel`, `GET /orders`, `GET /orders/:orderNo`, `POST /orders/:orderNo/cancel`
- **Engagement & Loyalty (Customer):** `GET/POST/DELETE /wishlist*`, `GET/POST /products/:productId/reviews*`, `PATCH/DELETE /reviews/:id`, `GET /loyalty*`
- **Employee (`/employee/*`):** `GET /employee/orders`, `GET /employee/orders/:orderNo`, `PATCH /employee/orders/:orderNo/status` (kèm `carrierName`, `trackingCode`), `PATCH /employee/orders/:orderNo/payment` (`unpaid -> paid` only), `GET/PATCH/DELETE /employee/reviews*`
- **Admin (`/admin/*`):** `GET /admin/dashboard`, `GET/PATCH /admin/settings`, `GET /admin/audit-logs`, CRUD `/admin/products*` (kèm variants & images WebP), `/admin/categories*`, `/admin/brands*`, `/admin/banners*`, `/admin/orders*` (gồm `paid -> unpaid`), `/admin/reviews*`, `/admin/customers*`, `/admin/staff*`, `/admin/promotions*`, `/admin/coupons*`, `/admin/loyalty*`

---

## 9. Tiêu chí Nghiệm thu Release 1 (Acceptance Criteria)

- Cả Guest và Customer đều xem được biến thể, lọc `skinTypes`, thêm giỏ, đặt hàng (COD hoặc VietQR động), tra cứu đơn qua `/orders/lookup` và tự hủy khi đơn còn `pending`.
- Hủy đơn trước `shipped` nhả đúng tồn kho Variant, nhả coupon redemption và hoàn tự động `pointsRedeemed` vào `LoyaltyLedger`.
- Điểm Loyalty chỉ cộng 1 lần duy nhất khi đơn đạt `delivered`; Review chỉ mở cho khách có đơn `delivered` và qua kiểm duyệt.
- Employee chỉ chuyển được `unpaid -> paid`; chỉ Admin mới đảo được `paid -> unpaid`; mọi thao tác nhạy cảm ghi `AuditLog`.
- Auth dùng Access JWT + `HttpOnly` Refresh Cookie, hỗ trợ Quên mật khẩu Email, có `helmet` và rate limiting.
- Giao diện toàn site đồng nhất `Botanical Editorial` trên Tailwind CSS, không còn `/admin/theme`, `momo_manual` hay `global.css` 61KB.
- Bộ test API, `npm run smoke` và E2E Playwright cho 4 hành trình pass toàn bộ trên local và sẵn sàng deploy Droplet + Atlas.
