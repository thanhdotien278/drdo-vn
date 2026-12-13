# Pass 7 — Kiểm tra giao diện thực tế (Runtime UI Audit)

Ngày 13/12/2026 · COMPLETE · Kiểm thử runtime bằng Playwright (Chromium / Chrome channel) trên `apps/web` (`http://localhost:5184`) kết nối `apps/api` (`http://localhost:4016`, DB riêng `drdo_e2e` đã chạy `npm run seed`). Không chỉnh sửa mã nguồn ứng dụng.

## 1. Phạm vi và cấu hình kiểm thử

- **Viewport**: Desktop (`1440×900`) và Mobile (`390×844`).
- **Số route đã quét**: 44 route × 2 viewport = **88 lượt kiểm tra**:
  - **Guest (12 route)**: `/`, `/products`, `/products/:slug`, `/cart`, `/checkout`, `/orders/lookup`, `/login`, `/register`, `/forgot-password`, `/reset-password`, `/reset-password?token=...`, `/khong-ton-tai-404`.
  - **Customer (11 route)**: `/`, `/products`, `/products/:slug`, `/account`, `/orders`, `/orders/:orderNo`, `/addresses`, `/loyalty`, `/wishlist`, `/cart`, `/checkout`.
  - **Employee (3 route)**: `/employee/orders`, `/employee/orders/:orderNo`, `/employee/reviews`.
  - **Admin (18 route)**: `/admin`, `/admin/products`, `/admin/products/new`, `/admin/products/:id/edit`, `/admin/categories`, `/admin/brands`, `/admin/orders`, `/admin/orders/:orderNo`, `/admin/reviews`, `/admin/banners`, `/admin/customers`, `/admin/customers/:id`, `/admin/loyalty`, `/admin/promotions`, `/admin/coupons`, `/admin/settings`, `/admin/audit-logs`, `/admin/staff`.
- **Flow tương tác thực tế đã chạy**: lọc & tìm kiếm sản phẩm, thêm vào giỏ hàng, mở `CartDrawer` và tăng số lượng, điền form & gửi đơn hàng (bao gồm chuyển khoản `bank_transfer` → trang xác nhận `/orders/lookup`), mở user dropdown và sidebar tài khoản Customer, mở modal kiểm duyệt Employee, mở toàn bộ `<Dialog>` modal trong Admin trên cả Desktop và Mobile.

## 2. Tóm tắt theo tiêu chí kiểm tra tự động

| Tiêu chí | Kết quả tổng quan | Chi tiết ngắn |
| --- | --- | --- |
| Console errors / Uncaught page errors | **0** uncaught `pageerror`; **có** `console.error` từ HTTP `400`/`401` | Customer `/checkout` giỏ trống sinh 2 lỗi HTTP `400`; mọi route Guest sinh 1 lỗi `401` khi gọi `/api/auth/refresh`. |
| Network 4xx / 5xx / Pending treo | **0** lỗi `5xx`, **0** request pending treo; **có** `400` và `401` | `POST /api/orders/preview` trả `400` (`CART_EMPTY`) 2 lần ở Customer `/checkout` giỏ trống; `POST /api/auth/refresh` trả `401` trên 12/12 route Guest. |
| Tràn ngang (`scrollWidth > innerWidth`) | **1/88** lượt bị tràn ngang | Admin Mobile (`390×844`) tại `/admin`: `scrollWidth = 426px` (`+36px`) do `table.admin-table` thiếu bọc cuộn ngang. |
| Ảnh vỡ (`complete && naturalWidth === 0`) | **0** ảnh vỡ (sau khi cuộn toàn trang) | 100% ảnh (57 ảnh trên `/`, `/products`, `/products/:slug`, `/admin/products`, `/admin/banners` và ảnh trên `/orders/lookup`) tải thành công, 0 lỗi HTTP 404 ảnh. |
| Nút / form bị che khuất hoặc không click được | **Có** trên Mobile `/products/:slug` | `.sticky-cart-bar` cố định đáy (`height: 70px`, `z-index: 40`) che hoàn toàn 3 link footer khi cuộn cuối trang, che khuất nút/input số lượng khi cuộn qua đáy viewport, và đè lên đáy `#user-menu-dropdown` (`z-30`). |
| Hiển thị icon & bố cục thực tế | **Lỗi nghiêm trọng** ở điều hướng Customer | 6 icon SVG tài khoản không khai báo kích thước: phình to `69–132px` trong User Dropdown (Desktop & Mobile) và Account Sidebar (Desktop), hoặc co về `0×0px` (biến mất) trên Account Sidebar Mobile. |

---

## 3. Danh sách lỗi phát hiện chi tiết

### [P1] [ĐÃ SỬA · 13/12/2026] Icon SVG điều hướng tài khoản không có kích thước, làm vỡ User Dropdown (Desktop & Mobile) và Account Sidebar (Desktop & Mobile)

> **Trạng thái xử lý**: **DONE** (UI-01, xem `docs/review/sprint-status.md`). Đã đặt mặc định `width={16} height={16}` + `h-4 w-4 shrink-0` trong `accountNav.tsx` và truyền tường minh `className="h-4 w-4 shrink-0"` ở `Layout.tsx` & `AccountLayout.tsx`. Đã xác minh bằng unit test (`accountNav.test.ts`) và Playwright Desktop/Mobile (`16×16px`, dropdown cao `243px`).

- **Ảnh bằng chứng**:
  - `verify-evidence/ui-audit/customer-desktop-header-dropdown-oversized-svg.png`
  - `verify-evidence/ui-audit/customer-mobile-header-dropdown-oversized-svg.png`
  - `verify-evidence/ui-audit/customer-desktop-account-sidebar-svg.png`
  - `verify-evidence/ui-audit/customer-mobile-account-sidebar-svg.png`
- **Vị trí mã nguồn**:
  - `apps/web/src/components/accountNav.tsx:5-91` (`ProfileIcon`, `OrdersIcon`, `HeartIcon`, `AddressIcon`, `LoyaltyIcon`, `LogoutIcon`)
  - `apps/web/src/components/Layout.tsx:249` (`{item.Icon ? <item.Icon /> : null}`)
  - `apps/web/src/components/AccountLayout.tsx:34,44` (`<Icon />`, `<LogoutIcon />`)
- **Mô tả lỗi đo được khi chạy thực tế**:
  - Các component `<svg viewBox="0 0 24 24">` trong `accountNav.tsx` không đặt thuộc tính `width`/`height`, đồng thời `Layout.tsx` và `AccountLayout.tsx` không truyền class kích thước (như `h-4 w-4 shrink-0`).
  - **User Dropdown (`#user-menu-dropdown`) trên Desktop (`1440×900`) và Mobile (`390×844`)**: 5 icon phình to thành `120×120` (Hồ sơ), `110×110` (Đơn hàng), `132×132` (Yêu thích), `109×109` (Địa chỉ), `111×111` (Hạng thành viên), kéo tổng chiều cao dropdown lên `726px` (`top: 63px → bottom: 789px`). Trên Mobile tại `/products/:slug`, đáy dropdown chạm/bị cắt bởi `.sticky-cart-bar` (`top: 774px`, `z-index: 40 > z-30`).
  - **Account Sidebar (`nav[aria-label="Tài khoản"]`) trên cả 6 route Customer (`/account`, `/orders`, `/orders/:orderNo`, `/addresses`, `/loyalty`, `/wishlist`)**:
    - Trên **Desktop (`1440×900`)**: 6 icon (kể cả `LogoutIcon`) phình to thành `97×97`, `71×71`, `122×122`, `69×69`, `75×75`, `116×116` px.
    - Trên **Mobile (`390×844`)**: trong thanh tab ngang `flex-row overflow-x-auto`, cả 6 icon SVG bị co về `0×0` px (biến mất hoàn toàn), để lại khoảng trống thừa bên trái nhãn chữ.
- **Hướng khắc phục gợi ý**: Đặt mặc định `width="18" height="18"` hoặc `className="h-4 w-4 shrink-0"` cho toàn bộ icon trong `accountNav.tsx` (hoặc tại `Layout.tsx:249` và `AccountLayout.tsx:34,44`).

---

### [P2] [ĐÃ SỬA · 13/12/2026] Trang `/admin` (Admin Dashboard) bị tràn ngang `+36px` trên Mobile (`390×844`)

> **Trạng thái xử lý**: **DONE** (UI-02, xem `docs/review/sprint-status.md`). Đã bọc cả 3 bảng `<table className="admin-table">` trong `AdminDashboardPage.tsx` bằng `<div className="w-full overflow-x-auto">`. Đã xác minh Playwright Mobile `390×844`: `scrollWidth = 390px` (`overflow = 0px`).

- **Ảnh bằng chứng**:
  - `verify-evidence/ui-audit/admin-mobile-dashboard-table-overflow.png`
- **Vị trí mã nguồn**:
  - `apps/web/src/pages/admin/AdminDashboardPage.tsx:101-126` (bảng "Biến thể sắp hết hàng")
  - `apps/web/src/pages/admin/AdminDashboardPage.tsx:135-156` (bảng "Sản phẩm sắp hết hàng")
- **Mô tả lỗi đo được khi chạy thực tế**:
  - Trên Mobile `390×844`, `document.documentElement.scrollWidth = 426px` (`overflow = +36px`).
  - Bảng `<table className="admin-table">` 5 cột trong mục **"Biến thể sắp hết hàng"** (`width: 387px`, `right: 426px`) không có container `overflow-x-auto` bọc ngoài nên tràn khỏi khung card `.checkout-panel` và cắt mất một nửa cột cuối `"NGƯỠNG"`.
  - Ghi chú: Các trang bảng Admin khác (`/admin/products`, `/admin/audit-logs`, `/admin/coupons`, `/admin/customers`…) không bị tràn ngang toàn trang vì đã có container cuộn ngang hoặc chuyển sang giao diện thẻ trên mobile (`/admin/orders`).
- **Hướng khắc phục gợi ý**: Bọc cả 2 bảng `table.admin-table` trong `AdminDashboardPage.tsx` bằng container cuộn ngang (`<div className="overflow-x-auto">` hoặc component `<Table>` dùng chung).

---

### [P2] [ĐÃ SỬA · 13/12/2026] Thanh `.sticky-cart-bar` trên Mobile `/products/:slug` che khuất liên kết footer và điều khiển sản phẩm

> **Trạng thái xử lý**: **DONE** (UI-03, xem `docs/review/sprint-status.md`). Đã gắn `IntersectionObserver` trong `ProductDetailPage.tsx` (chỉ hiện thanh sticky sau khi cụm mua hàng chính đi qua mép trên viewport và tự ẩn khi `<footer>` vào viewport) và hạ `z-index` của `.sticky-cart-bar` từ `40` xuống `15` trong `sections.css`. Đã xác minh Playwright Mobile `390×844`: ẩn ở đầu trang & cuối trang, `0` link footer bị che.

- **Ảnh bằng chứng**:
  - `verify-evidence/ui-audit/mobile-product-detail-sticky-bar-overlap.png`
  - `verify-evidence/ui-audit/customer-mobile-header-dropdown-oversized-svg.png`
- **Vị trí mã nguồn**:
  - `apps/web/src/pages/ProductDetailPage.tsx:352-366`
  - `apps/web/src/styles/sections.css:2419-2438` (`.product-detail { padding-bottom: 92px; }` và `.sticky-cart-bar { position: fixed; bottom: 0; z-index: 40; }`)
  - `apps/web/src/components/Layout.tsx:236` (`#user-menu-dropdown` dùng `z-30`)
- **Mô tả lỗi đo được khi chạy thực tế**:
  - `.product-detail` có `padding-bottom: 92px`, nhưng khoảng đệm này nằm **trước** thẻ `<footer>` toàn cục; trong khi `body` và `main` đều có `paddingBottom: 0px`.
  - Khi cuộn xuống đáy trang `/products/:slug` trên Mobile `390×844`, thanh `.sticky-cart-bar` (`height: 70px`, `top: 774px → bottom: 844px`) che khuất hoàn toàn 3 liên kết cuối trang (`Điều khoản sử dụng`, `Chính sách bảo mật`, `Sitemap`) và phần lớn dòng bản quyền (`elementFromPoint` trả về `.sticky-cart-bar__price`, `.sticky-cart-bar`, `.sticky-cart-bar__cta` — không click được).
  - Do `.sticky-cart-bar` luôn hiển thị cố định (không ẩn khi cụm CTA chính đang trong viewport), người dùng cuộn cụm chọn số lượng / nút `"Thêm vào giỏ hàng"` sát mép dưới cũng bị thanh này đè lên.
  - Ngoài ra, `.sticky-cart-bar` có `z-index: 40` cao hơn `#user-menu-dropdown` (`z-30`), nên khi menu tài khoản dài (do lỗi P1) hoặc trên màn hình thấp, thanh mua nhanh sẽ nằm đè lên menu header.
- **Hướng khắc phục gợi ý**: Chỉ hiện `.sticky-cart-bar` khi nút `"Thêm vào giỏ hàng"` chính đi ra khỏi viewport (IntersectionObserver), hạ `z-index` xuống thấp hơn header/dropdown (hoặc nâng `#user-menu-dropdown` lên `z-50`), và thêm khoảng đệm đáy ở cấp `footer`/trang khi sticky bar hiển thị.

---

### [P2] [ĐÃ SỬA · 13/12/2026] Customer truy cập `/checkout` khi giỏ trống gửi 2 request `POST /api/orders/preview` lỗi HTTP `400`

> **Trạng thái xử lý**: **DONE** (UI-04, xem `docs/review/sprint-status.md`). Đã thêm guard `shouldSkipOrderPreview` (chặn gọi `previewOrder()` khi `cart === null || cart.items.length === 0`), đưa chữ ký giỏ hàng vào `previewKey`, và cập nhật `emptyCart` trong `CheckoutPage.tsx`. Đã xác minh bằng unit test (`accountNav.test.ts`) và Playwright Desktop/Mobile: `0` request lỗi `400`, `0` console error khi giỏ trống; `200 OK` khi giỏ có sản phẩm.

- **Ảnh bằng chứng**:
  - `verify-evidence/ui-audit/customer-desktop-checkout-empty-400.png`
- **Vị trí mã nguồn**:
  - `apps/web/src/pages/CheckoutPage.tsx:61-72`
- **Mô tả lỗi đo được khi chạy thực tế**:
  - Ở nhánh Guest (`CheckoutPage.tsx:66-68`), ứng dụng chặn gọi API bằng `if (guestItemsPayload.length === 0) return null;`.
  - Ở nhánh Customer (`CheckoutPage.tsx:71`), ứng dụng gọi thẳng `previewOrder()` mà không kiểm tra `(cart?.items ?? []).length === 0`.
  - Kết quả trên cả Desktop (`1440×900`) và Mobile (`390×844`): phát sinh **2 request liên tiếp** `POST /api/orders/preview` (body `{}`) trả về HTTP `400 Bad Request` (`{"error":{"code":"CART_EMPTY","message":"Giỏ hàng đang trống"}}`) kèm **2 `console.error`** (`Failed to load resource: the server responded with a status of 400 (Bad Request)`). Giao diện vẫn hiển thị fallback `"Giỏ hàng đang trống"`, nhưng gây lỗi mạng và console không cần thiết.
- **Hướng khắc phục gợi ý**: Bổ sung điều kiện tương tự nhánh Guest: nếu `(cart?.items ?? []).length === 0` thì trả `null` ngay trong `useAsync` và tính `emptyCart` trực tiếp từ `cart?.items.length === 0` thay vì chờ lỗi `CART_EMPTY` từ server.

---

### [P3] [CHƯA SỬA — OPEN] Mọi route Guest đều phát sinh `POST /api/auth/refresh` trả HTTP `401` kèm console error

- **Ảnh bằng chứng**: Không có ảnh lỗi hiển thị (lỗi thuần network/console trên toàn bộ 12/12 route Guest ở cả Desktop và Mobile).
- **Vị trí mã nguồn**:
  - `apps/web/src/auth/AuthContext.tsx:24,47` (`refreshAuthSession()`)
- **Mô tả lỗi đo được khi chạy thực tế**:
  - Khi người dùng chưa đăng nhập tải trang lần đầu (hoặc chuyển sang trang mới), `AuthContext` gọi `POST /api/auth/refresh` không kèm refresh cookie hợp lệ → server trả HTTP `401 Unauthorized` (`{"error":{"code":"INVALID_REFRESH_TOKEN","message":"Phiên đăng nhập không hợp lệ"}}`) và trình duyệt in `Failed to load resource: the server responded with a status of 401 (Unauthorized)` vào Console trên mọi route Guest (12/12 route × 2 viewport).
  - Đây là hành vi kiểm tra phiên có chủ đích (file `e2e/helpers.ts:9` chủ động bỏ qua status `401`), không làm hỏng UI, nhưng khiến console và network tab luôn báo đỏ với khách vãng lai.
- **Hướng khắc phục gợi ý**: Nếu muốn giữ console sạch cho Guest, có thể trả `200 { authenticated: false }` từ một endpoint session check hoặc đặt cờ cookie không nhạy cảm (`has_session=1`) phía client/server để chỉ gọi `/api/auth/refresh` khi từng có phiên đăng nhập.

---

## 4. Kết quả kiểm thử các Flow tương tác và Modal

| Flow / Modal | Desktop (`1440×900`) | Mobile (`390×844`) | Ghi chú thực tế |
| --- | --- | --- | --- |
| Guest: Lọc & sắp xếp `/products` (`?sort=price_asc`, tìm `"Cocoon"`) | PASS | PASS | Danh sách cập nhật chính xác (127 → 12 liên kết sản phẩm), không lỗi console/overflow. |
| Guest: Thêm giỏ trên `/products/serum-cocoon-bi-dao-giam-mun` & mở `CartDrawer` | PASS | PASS | Drawer mở tự động (`384×900` desktop), tăng số lượng hoạt động, nút `"Tiến hành thanh toán"` click được, không bị cắt/overflow. |
| Guest: Đặt hàng `/checkout` (`bank_transfer`) → `/orders/lookup` | PASS | PASS | Tạo đơn `DRD-20261213-0022` thành công, chuyển hướng sang `/orders/lookup` hiển thị `"Đặt hàng thành công · DRD-20261213-0022"`, 0 ảnh vỡ, 0 lỗi API. |
| Customer: Mở User Dropdown & truy cập `/account`..`/wishlist` | **FAIL (P1)** | **FAIL (P1)** | Icon SVG phình to `69–132px` (Desktop/Dropdown) hoặc biến mất `0×0px` (Sidebar Mobile). |
| Customer: Mở form thêm địa chỉ tại `/addresses` | PASS (form) | PASS (form) | Form/nút bấm hoạt động bình thường (riêng sidebar trên trang bị lỗi P1). |
| Customer: Vào `/checkout` khi giỏ trống | **FAIL (P2)** | **FAIL (P2)** | Gửi 2 request `POST /api/orders/preview` lỗi `400` kèm 2 `console.error`. |
| Employee: `/employee/orders`, `/employee/reviews` & modal `"Từ chối đánh giá"` | PASS | PASS | Modal mở gọn trong viewport (`512×308` Desktop, `358×328` Mobile), không tràn ngang, không lỗi API. |
| Admin: Modal `"Thêm chương trình khuyến mãi"` (`/admin/promotions`) | PASS | PASS | Modal dài (`768×779` Desktop, `358×765` Mobile) nằm trọn trong viewport, cuộn nội bộ tốt, nút không bị che/cắt. |
| Admin: Modal `"Thêm mã giảm giá"` (`/admin/coupons`) | PASS | PASS | Mở và hiển thị gọn (`512×460` Desktop, `358×566` Mobile), không lỗi. |
| Admin: Modal xóa tại `/admin/products`, `/admin/categories`, `/admin/banners` | PASS | PASS | Dialog xác nhận hiển thị đúng giữa màn hình trên cả 2 viewport. |
| Admin: Modal trạng thái `/admin/customers` & hoàn tác thanh toán `/admin/orders/:orderNo` | PASS | PASS | Dialog mở bình thường, đầy đủ nút hành động, không lỗi console/network. |
| Admin: Trang tổng quan `/admin` | PASS | **FAIL (P2)** | Mobile `390×844` tràn ngang `+36px` do bảng "Biến thể sắp hết hàng". |

## 5. Giới hạn kiểm chứng

- Chưa kiểm thử submit thực tế các thao tác phá hủy dữ liệu (xóa sản phẩm/danh mục/banner, khóa tài khoản) ngoài việc mở/kiểm tra dialog và hủy để giữ nguyên trạng thái dữ liệu kiểm thử.
- Trang `/admin/staff` chỉ có tài khoản seed hiện tại (không hiển thị nút khóa cho chính admin đang đăng nhập) nên chưa kích hoạt dialog khóa nhân viên trên màn hình này.
- Kiểm tra ảnh vỡ trên các trang danh sách dài sử dụng cơ chế cuộn toàn trang để kích hoạt `loading="lazy"`; không có ảnh nào báo `naturalWidth === 0` hoặc HTTP 404 sau khi cuộn.
