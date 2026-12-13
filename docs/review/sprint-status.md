# Sprint Status — Master Backlog Xử Lý Lỗi Review (`docs/review/`)

Cập nhật lần cuối: 13/12/2026

Tài liệu này là **nguồn theo dõi duy nhất** cho toàn bộ 7 báo cáo review (`pass-1.md` → `pass-7-ui-runtime.md`). Mọi phiên sửa lỗi tiếp theo phải đọc file này trước, **không làm lại các mục `DONE`** và cập nhật trạng thái ngay sau khi hoàn tất & kiểm chứng.

---

## 1. Tổng quan tiến độ

- **Tổng số finding sau khi gộp trùng**: **70 finding** (**25 `DONE`**, **45 `OPEN`**) + **2 hạng mục kiểm chứng cuối** (`SEC-02`, `UI-06`).
- **Đã hoàn tất**: `UI-01` → `UI-04` (commit `d56486f`, Pass 7 Runtime UI), 7 mục Batch 1, 5 mục Batch 2A và 9 mục Batch 2B (mục 5).

| Batch | Phạm vi | Số mục | Trạng thái | Điều kiện tiên quyết |
| --- | --- | ---: | --- | --- |
| Đã hoàn thành | Pass 7 (`UI-01` → `UI-04`) | 4 | **DONE** | — |
| **Batch 1** | FE ↔ BE P0/P1 sống còn (Pass 4 + P0/P1 Pass 5) | 7 | **DONE (13/12/2026)** | — |
| **Batch 2A** | Backend Loyalty & Coupon Concurrency (Pass 2) | 5 | **DONE (13/12/2026)** | MongoDB Replica Set `rs0` (dev/test/CI) |
| **Batch 2B** | Backend Checkout, Inventory & Cart Concurrency (Pass 2) | 9 | **DONE (13/12/2026)** | Đã chốt **Phương án A** (MongoDB Transaction + `rs0`) |
| **Batch 3** | Backend Modules phụ, Dữ liệu & Nginx (Pass 3 + Pass 1) | 19 | **OPEN** | Đã chốt **Phương án A** (MongoDB Transaction + `rs0`) |
| **Batch 4A** | Frontend UI Kit & Storefront còn lại (Pass 4 P2 + Pass 5 + Pass 6 UI Kit) | 17 | **OPEN** | Sau Batch 1 |
| **Batch 4B** | Frontend Admin & Employee Portal (Pass 6) | 8 | **OPEN** | Sau Batch 4A (tận dụng `Dialog`/`useAsync`) |
| **Batch 5** | Kiểm thử bảo mật động + Re-run Pass 7 E2E + `UI-05` (tùy chọn) | 3 | **OPEN** | Sau Batch 1–4 |

---

## 2. Quyết định kiến trúc cho Batch 2 & Batch 3

- **Trạng thái quyết định**: **APPROVED — Phương án A** (chốt ngày 13/12/2026; thay thế quy ước không dùng transaction của `ADR-0011` cũ).
- **Quyết định áp dụng**:
  - [x] **Phương án A (Đã chốt)**: Sử dụng **MongoDB multi-document transaction** cho checkout, hủy đơn, xuất kho, loyalty, coupon, review/audit và quản trị staff/taxonomy/address trên **MongoDB Replica Set** (MongoDB Atlas trên production; single-node replica set `rs0` trên dev/test/CI), kết hợp **conditional atomic updates / atomic claim** trên cùng tài nguyên cạnh tranh (số dư loyalty, bộ đếm coupon, `inventoryState`), `Idempotency-Key` cho checkout và retry cho `TransientTransactionError` / `WriteConflict`.
  - [ ] ~~Phương án B (Giữ nguyên ADR-0011 / Standalone-compatible)~~ — *Không chọn*.
- **Hạ tầng Batch 2A — DONE (13/12/2026)**. `.github/workflows/ci.yml` khởi động `mongo:7 --replSet rs0` bằng Docker, chạy `rs.initiate()` và chờ PRIMARY trước test, seed, smoke và E2E. `apps/api/.env.example` dùng `?replicaSet=rs0`. Helper `apps/api/src/db/withMongoTransaction.ts` dùng `session.withTransaction`, retry toàn giao dịch với `TransientTransactionError` hoặc `WriteConflict` (112), chỉ retry commit với `UnknownTransactionCommitResult`.
- **Tài liệu đã đồng bộ**: `docs/source-contract.md`, `docs/prd.md`, `docs/requirements.md`, `docs/epics.md`, `docs/erd.md`, `docs/deploy-production.md`, `README.md`.

---

## 3. Bảng gộp các lỗi trùng lặp giữa các Pass

| ID chuẩn | Các báo cáo trùng nhau | Ghi chú gộp |
| --- | --- | --- |
| `UI-01` | `pass-5.md` (P1) + `pass-7-ui-runtime.md` (P1) | Đã xử lý xong (**DONE**). |
| `UI-02` | `pass-6.md` (P2) + `pass-7-ui-runtime.md` (P2) | Đã xử lý xong (**DONE**). |
| `UI-04` / `FE-11` | `pass-7-ui-runtime.md` (P2) + `pass-5.md` (P1) | `UI-04` (**DONE**) đã xử lý preview 400 khi giỏ trống & `previewKey` của customer; `FE-11` (**DONE**, 13/12/2026) đã xử lý phần còn lại là reset `previewOverride` khi giỏ đổi sau khi áp coupon/điểm. |
| `FE-01` | `pass-4.md` (P0) + `pass-5.md` (P0) | Cùng lỗi stale closure `refresh` trong `CartContext.mergeGuestCart`. |
| `FE-07` | `pass-4.md` (P2) + `pass-5.md` (P2) | Cùng lỗi `LoginPage` không chặn `?from=//...`. |
| `FE-22` | `pass-5.md` (P2) + `pass-6.md` (P1) | Cùng lỗi `Dialog.tsx` thiếu `max-h` và cuộn dọc nội bộ (lấy mức cao nhất `P1`). |
| `FE-06` / `FE-24` | `pass-4.md` (P2) + `pass-6.md` (P1) | `FE-06` sửa gốc tại `useAsync.ts`; `FE-24` xử lý trọn vẹn `AdminProductFormPage` (không mất form khi sửa ảnh + reset khi chuyển edit → new). |

---

## 4. Các hạng mục đã hoàn thành (`DONE` — Không sửa lại trừ khi có hồi quy)

| ID | Mức độ | Hạng mục | Nguồn | Trạng thái | Tệp đã sửa & kiểm chứng |
| --- | --- | --- | --- | --- | --- |
| `UI-01` | P1 | Icon SVG trong `UserMenu` (Header) và `AccountSidebar` mất kích thước (`69–132px` Desktop, `0×0px` Mobile) | `pass-7`, `pass-5` | **DONE** (13/12/2026) | `apps/web/src/components/accountNav.tsx`, `Layout.tsx`, `AccountLayout.tsx`, `accountNav.test.ts` · Xác minh `16×16px` Desktop & Mobile qua Playwright (`d56486f`). |
| `UI-02` | P2 | Trang `/admin` (`AdminDashboardPage`) tràn ngang `+36px` trên Mobile do 3 bảng `table.admin-table` thiếu `overflow-x-auto` | `pass-7`, `pass-6` | **DONE** (13/12/2026) | `apps/web/src/pages/admin/AdminDashboardPage.tsx` · Xác minh `overflowPx = 0` (`390/390`) qua Playwright (`d56486f`). |
| `UI-03` | P2 | `.sticky-cart-bar` trên Mobile `/products/:slug` che 3 link footer, đè CTA/số lượng và đè `#user-menu-dropdown` | `pass-7` | **DONE** (13/12/2026) | `apps/web/src/pages/ProductDetailPage.tsx`, `apps/web/src/styles/sections.css` · Xác minh `0` link footer bị che qua Playwright (`d56486f`). |
| `UI-04` | P2 | Customer truy cập `/checkout` khi giỏ trống gọi 2 request `POST /api/orders/preview` lỗi `400` (`CART_EMPTY`) | `pass-7`, `pass-5` (1 phần) | **DONE** (13/12/2026) | `apps/web/src/pages/CheckoutPage.tsx`, `accountNav.test.ts` · Xác minh `0` lỗi `400` khi giỏ trống & `200 OK` khi có hàng (`d56486f`). |

---

## 5. Backlog theo từng Batch thực hiện

### Batch 1 — Lỗi P0/P1 sống còn FE ↔ BE (Pass 4 + P0/P1 Pass 5)

| ID | Mức độ | Hạng mục | Nguồn | Trạng thái | Tệp đã sửa & kiểm chứng |
| --- | --- | --- | --- | --- | --- |
| `FE-01` | P0 | Giỏ hàng hiển thị trống ngay sau khi login/register do stale closure `refresh` trong `CartContext.mergeGuestCart` | `pass-4`, `pass-5` | **DONE (13/12/2026)** | `cart/CartContext.tsx`, `api/cart.ts`, `pages/LoginPage.tsx`, `pages/RegisterPage.tsx` · `session.test.ts` kiểm tra cả hai luồng gộp một lần rồi GET giỏ server. |
| `FE-10` | P0 | Nhấn `Enter` trong ô coupon/điểm thưởng trên `CheckoutPage` đặt đơn thật ngay lập tức + thiếu lock chống double-submit | `pass-5` | **DONE (13/12/2026)** | `pages/CheckoutPage.tsx` · `session.test.ts` kiểm tra Enter ở cả hai ô chỉ áp ưu đãi và hai lần submit đồng bộ chỉ tạo một đơn. |
| `FE-02` | P1 | Race condition giữa `refreshSessionRequest` và `login()`/`register()`/`logout()` (cần `authEpoch`) | `pass-4` | **DONE (13/12/2026)** | `auth/AuthContext.tsx`, `api/client.ts` · `session.test.ts` xác minh refresh cũ không ghi đè token/user sau login, register hoặc logout. |
| `FE-03` | P1 | `PATCH /auth/password` nằm trong `SKIP_REFRESH_PATHS` làm báo sai `"Mật khẩu hiện tại không đúng"` sau 15 phút | `pass-4` | **DONE (13/12/2026)** | `api/client.ts`, `pages/AccountPage.tsx`, `apps/api/src/modules/auth/{auth.service,auth.test}.ts` · `auth.test.ts` xác minh 400 INVALID_CURRENT_PASSWORD và 401 INVALID_TOKEN. `client.test.ts` kiểm tra chỉ retry lỗi token. |
| `FE-04` | P1 | Rò rỉ/lệch state giữa 2 tài khoản & khi logout (`CartContext`, `WishlistContext`, `ProductReviews`) + staff vào `/cart` bị `403` | `pass-4` | **DONE (13/12/2026)** | `wishlist/WishlistContext.tsx`, `cart/CartContext.tsx`, `components/ProductReviews.tsx`, `pages/CartPage.tsx` · `session.test.ts` kiểm tra phản hồi muộn khi đổi tài khoản/logout và chặn admin, employee. |
| `FE-11` | P1 | Phần còn lại của `CheckoutPage` stale preview: reset `previewOverride` (hoặc reload preview kèm coupon/điểm) khi giỏ đổi từ `CartDrawer` | `pass-5` (còn lại sau `UI-04`) | **DONE (13/12/2026)** | `pages/CheckoutPage.tsx` · `session.test.ts` xác minh đổi số lượng xóa ưu đãi và hiển thị tổng từ preview mới. |
| `FE-05` | P2 | `apiRequest`/`refreshSessionRequest` đăng xuất nhầm khi lỗi mạng/5xx và gọi thừa `/auth/refresh` khi nhiều request 401 lệch nhịp | `pass-4` | **DONE (13/12/2026)** | `api/client.ts` · `client.test.ts` kiểm tra giữ phiên khi offline/503, mất phiên khi refresh trả 401/403 và chỉ refresh một lần khi upload nhận 401 muộn. |

**Kiểm chứng Batch 1 ngày 13/12/2026** — PASS `npm run typecheck`, `npm run lint`, `npm run test` (221/221 API, 29/29 web), `npm run build`. Đường dẫn FE tính từ `apps/web/src/`. Hai tệp test mới là `cart/session.test.ts` và `api/client.test.ts`. Đã thêm `react-test-renderer` và kiểu TypeScript vào `apps/web/package.json`, `package-lock.json` để kiểm thử React với HTTP giả lập. Kiểm thử trình duyệt thuộc `UI-06`.

### Batch 2A — Backend Loyalty & Coupon Concurrency (Pass 2)

| ID | Mức độ | Hạng mục | Nguồn | Trạng thái | Thay đổi và kiểm chứng |
| --- | --- | --- | --- | --- | --- |
| `BE-01` | P0 | Hai checkout có thể tiêu cùng số dư điểm loyalty gây âm điểm (+ thiếu unique protection cho redemption) | `pass-2` (`F01`) | **DONE (13/12/2026)** | `loyalty.service.ts`, `LoyaltyAccount.ts`, `LoyaltyLedgerEntry.ts`, `audit.service.ts` · Ghi `ledgerRevision` trước khi tính số dư trong transaction. Unique partial `(orderId, kind)` cho redemption. Hai checkout tranh 500 điểm, một thành công, số dư 0. Phát lại cùng đơn bị chặn. |
| `BE-02` | P1 | Coupon có thể vượt `usageLimitTotal` và `usageLimitPerCustomer` khi nhiều checkout chạy đồng thời | `pass-2` (`F04`) | **DONE (13/12/2026)** | `promotion.service.ts`, `Coupon.ts`, `CouponCustomerUsage.ts`, `CouponRedemption.ts`, `order.service.ts` · Khởi tạo từ các lượt `applied` cũ, cập nhật hai bộ đếm cùng redemption trong transaction. Mỗi giới hạn cho đúng 1/20 checkout thành công. Release lặp chỉ hoàn một lượt, lỗi ghi và rollback không làm lệch bộ đếm. |
| `BE-03` | P2 | Coupon kết hợp loyalty có thể tiêu điểm vô ích (vượt số tiền còn lại sau khi áp coupon) | `pass-2` (`F09`) | **DONE (13/12/2026)** | `loyalty.service.ts`, `orderTotals.ts`, `order.service.ts` · Preview và checkout giới hạn theo giá trị nhỏ hơn giữa 20% tiền hàng và phần còn lại sau coupon. Coupon 100% cho đổi tối đa 0 điểm, yêu cầu đổi bị từ chối, giữ nguyên số dư. |
| `BE-04` | P2 | Cập nhật tier đồng thời có thể làm sai/tụt hạng (+ chính sách tier `inactive` & trùng `minLifetimePoints`) | `pass-2` (`F10`) | **DONE (13/12/2026)** | `loyalty.service.ts`, `MembershipTier.ts`, `order.service.ts` · Nâng hạng cùng transaction ghi điểm. Hai điều chỉnh đồng thời đạt GOLD. Hạng inactive giữ ngưỡng, không cấp ưu đãi. Trùng ngưỡng trả 409. |
| `BE-05` | P2 | Sai số floating-point khi tính hệ số điểm thưởng (`Math.floor(100 * 1.15) === 114`) | `pass-2` (`F11`) | **DONE (13/12/2026)** | `loyalty.service.ts` · Làm tròn tích đến 4 chữ số thập phân trước khi lấy phần nguyên. Kiểm tra 100 × 1.15 = 115 và 101 × 1.15 → 116. |

**Kiểm chứng Batch 2A ngày 13/12/2026** — PASS `npm run typecheck`, `npm run lint`, `npm run test -w @drdo/api` (232/232, MongoDB 7.0.50, replica set đơn nút riêng). Bằng chứng trong `withMongoTransaction.test.ts`, `loyalty.test.ts`, `promotions.test.ts`, `orderTotals.test.ts` và `orderLookupCancel.test.ts`. Đã chạy thử bước khởi động MongoDB của CI bằng Docker local và xác nhận PRIMARY. Chưa chạy GitHub Actions hoặc E2E. Khi triển khai, kiểm tra dữ liệu trùng trước khi tạo unique index mới.

### Batch 2B — Backend Checkout, Inventory & Cart Concurrency (Pass 2)

| ID | Mức độ | Hạng mục | Nguồn | Trạng thái | Vị trí chính |
| --- | --- | --- | --- | --- | --- |
| `BE-06` | P0 | Hủy đơn khi checkout chưa hoàn tất có thể hoàn kho hai lần (`stockReserved < 0`, `availableStock` tăng ảo) | `pass-2` (`F02`) | **DONE (13/12/2026)** | `orders/order.service.ts`, `orders/orderNo.ts`, `orders/inventory.ts`, `cart/cart.service.ts`, `settings/settings.service.ts`, `promotions/promotion.service.ts`, `loyalty/loyalty.service.ts` · 20 checkout tranh 1 sản phẩm tạo 1 đơn, còn 0 khả dụng. Hủy trước commit trả 404. Hoàn quá lượng đã giữ bị chặn. Khi giỏ vừa được dọn, yêu cầu đến muộn vẫn nhận lỗi hết lượt coupon hoặc thiếu điểm nếu ưu đãi đã dùng hết. |
| `BE-07` | P0 | Lỗi giữa quá trình xuất kho có thể khiến đơn `shipped`/`delivered` nhưng tồn kho chưa trừ đủ | `pass-2` (`F03`) | **DONE (13/12/2026)** | `orders/inventory.ts`, `orders/orderManagement.service.ts` · Lỗi xuất dòng 2 hoàn tác dòng 1, giữ `processing` và `reserved`. Từ chối xuất khi không claim được kho. |
| `BE-08` | P1 | Rollback checkout chỉ mang tính best-effort (nuốt lỗi `.catch(() => undefined)`, thiếu crash recovery) + sửa test rollback giả ở `checkout.test.ts:982` | `pass-2` (`F05`) | **DONE (13/12/2026)** | `orders/order.service.ts`, `orders/checkout.test.ts`, `loyalty/loyalty.service.ts` · Xác nhận dòng 1 ghi thành công trước khi dòng 2 thất bại. Lỗi OrderItem, sự kiện, coupon hoặc điểm không để lại đơn hay giữ kho. |
| `BE-09` | P1 | Checkout đồng thời tạo đơn trùng (thiếu `Idempotency-Key`) và `deleteMany({ cartId })` làm mất sản phẩm khách vừa thêm | `pass-2` (`F06`) | **DONE (13/12/2026)** | `models/Order.ts`, `orders/order.routes.ts`, `orders/order.service.ts`, `cart/cart.service.ts`, web `api/client.ts`, `api/orders.ts`, `pages/CheckoutPage.tsx`, `cart/session.test.ts` · Guest và customer gửi trùng nhận cùng đơn. Giữ B và phần A thêm trong lúc checkout. Web dùng lại key sau 503. |
| `BE-10` | P1 | Hủy đơn hoặc giao thành công nhưng thiếu hoàn điểm, cộng điểm hoặc hoàn coupon nếu bước giữa thất bại | `pass-2` (`F07`) | **DONE (13/12/2026)** | `orders/orderManagement.service.ts`, `orders/order.service.ts`, `orders/inventory.ts`, `promotions/promotion.service.ts`, `loyalty/loyalty.service.ts` · Lỗi hoàn điểm khi khách hoặc nhân viên hủy giữ nguyên kho, coupon và trạng thái. Lỗi tích điểm giữ `shipped`, thử lại tích đúng một lần. Thông báo sau commit. |
| `BE-11` | P1 | Gộp giỏ đồng thời từ nhiều tab làm mất số lượng hoặc lỗi `E11000` | `pass-2` (`F08`) | **DONE (13/12/2026)** | `cart/cart.service.ts` · 25 request đồng thời gộp thành 25 sản phẩm, không lỗi `E11000`. Kiểm tra cả `clampToStock`. |
| `BE-12` | P2 | Tổng tiền giỏ hàng dùng `unitPriceSnapshot` và cộng cả item không còn mua được, lệch với checkout | `pass-2` (`F12`) | **DONE (13/12/2026)** | `cart/cart.dto.ts`, `cart/cart.service.ts` · Tính theo giá mới 150.000đ, trả `unitPriceSnapshot` và `priceChanged`, loại dòng ngừng bán khỏi tổng. |
| `BE-13` | P2 | Giới hạn `999` sản phẩm bị vượt qua sau khi cộng gộp (cart & guest checkout nhiều dòng trùng) | `pass-2` (`F13`) | **DONE (13/12/2026)** | `cart/cart.service.ts`, `orders/order.service.ts` · Giỏ chấp nhận 999, từ chối thêm 1. Guest gửi 500 + 500 cùng biến thể bị chặn. |
| `BE-14` | P2 | Tổng tồn kho sản phẩm có thể sai khi biến thể đang giữ kho bị vô hiệu hóa | `pass-2` (`F14`) | **DONE (13/12/2026)** | `models/Product.ts`, `orders/inventory.ts` · Hủy đơn của biến thể bị tắt trả lượng giữ về 0, tổng `stockOnHand/stockReserved/availableStock` của biến thể hoạt động vẫn là 4/0/4. |

**Kiểm chứng Batch 2B ngày 13/12/2026** — PASS `npm run typecheck`, `npm run lint`, `npm run test` (241/241 API, 30/30 web), `npm run build`. MongoDB 8.0.10, replica set đơn nút `rs0` riêng, đặt cả `MONGODB_TEST_URI` và các biến theo bộ test. Chạy thêm `promotions.test.ts` 3 lần, mỗi lần 22/22 PASS. Bằng chứng trong `apps/api/src/modules/orders/checkout.test.ts` và `apps/web/src/cart/session.test.ts`. Đường dẫn API tính từ `apps/api/src/modules/`, riêng `models/` từ `apps/api/src/`. Đường dẫn web từ `apps/web/src/`. Chưa chạy E2E hoặc GitHub Actions. Khi triển khai cần unique sparse index `Order.idempotencyKey`.

### Batch 3 — Backend Modules phụ, Dữ liệu & Deploy (Pass 3 + Pass 1)

| ID | Mức độ | Hạng mục | Nguồn | Trạng thái | Vị trí chính |
| --- | --- | --- | --- | --- | --- |
| `BE-15` | P1 | Hai admin có thể vô hiệu hóa/hạ quyền lẫn nhau và khóa toàn bộ quyền quản trị | `pass-3` | **OPEN** | `apps/api/src/modules/admin/staff.service.ts` |
| `BE-16` | P1 | Thay danh sách biến thể làm mất lượng hàng đang giữ (`stockReserved`) hoặc đổi ID biến thể đang có đơn | `pass-3` | **OPEN** | `apps/api/src/modules/admin/products.service.ts`, `models/Product.ts` |
| `BE-17` | P1 | Hai biến thể có thể trùng ID và bị cộng lặp `stockReserved` | `pass-3` | **OPEN** | `apps/api/src/modules/admin/products.service.ts`, `models/Product.ts` |
| `BE-18` | P1 | Duyệt và sửa review đồng thời có thể công khai nội dung chưa được duyệt | `pass-3` | **OPEN** | `apps/api/src/modules/reviews/reviewModeration.service.ts`, `review.service.ts`, `models/Review.ts` |
| `BE-19` | P1 | Lỗi ghi `AuditLog` để lại thay đổi đã lưu và chặn cập nhật rating sản phẩm | `pass-3` | **OPEN** | `apps/api/src/modules/audit/audit.service.ts`, `reviewModeration.service.ts`, `settings.service.ts` |
| `BE-20` | P1 | Hai lần tính điểm đánh giá đồng thời có thể ghi đè kết quả mới hơn | `pass-3` | **OPEN** | `apps/api/src/modules/reviews/review.service.ts`, `reviewModeration.service.ts` |
| `BE-21` | P2 | Chọn lại địa chỉ mặc định làm mất cờ `isDefault` | `pass-3` | **OPEN** | `apps/api/src/modules/addresses/address.service.ts` |
| `BE-22` | P2 | Đổi địa chỉ mặc định đồng thời có thể tạo 2 địa chỉ mặc định | `pass-3` | **OPEN** | `apps/api/src/modules/addresses/address.service.ts`, `models/Address.ts` |
| `BE-23` | P2 | Xóa ngưỡng freeship (`freeShippingThreshold: null`) lại lưu thành `0` | `pass-3` | **OPEN** | `apps/api/src/modules/settings/settings.service.ts` |
| `BE-24` | P2 | Cập nhật SKU cấp sản phẩm cho phép trùng SKU giữa các biến thể cùng sản phẩm | `pass-3` | **OPEN** | `apps/api/src/modules/admin/products.service.ts` |
| `BE-25` | P2 | Gửi lại tổng `stockOnHand` khi sửa sản phẩm nhiều biến thể làm tăng tồn kho ảo | `pass-3` | **OPEN** | `apps/api/src/modules/admin/products.service.ts` |
| `BE-26` | P2 | Có thể xóa mềm danh mục/thương hiệu vừa được gán cho sản phẩm đồng thời | `pass-3` | **OPEN** | `apps/api/src/modules/admin/taxonomy.service.ts`, `products.service.ts` |
| `BE-27` | P2 | Bộ lọc `maxPrice` và `inStock=true` khớp hai biến thể khác nhau | `pass-3` | **OPEN** | `apps/api/src/modules/catalog/catalog.service.ts` |
| `BE-28` | P2 | Giá trị `skinTypes=constructor` gây `TypeError` (tra cứu prototype object) | `pass-3` | **OPEN** | `apps/api/src/modules/catalog/catalog.service.ts` |
| `BE-29` | P2 | Slug `featured` bị route `/products/featured` chiếm mất | `pass-3` | **OPEN** | `apps/api/src/modules/admin/products.service.ts`, `modules/catalog/catalog.routes.ts` |
| `BE-30` | P2 | Chuyển một mục yêu thích hai lần đồng thời có thể tăng giỏ hàng 2 đơn vị | `pass-3` | **OPEN** | `apps/api/src/modules/wishlist/wishlist.service.ts` |
| `BE-31` | P2 | Thay ảnh banner xóa file cũ trước khi xác nhận lưu URL mới vào DB | `pass-3` | **OPEN** | `apps/api/src/modules/banners/banner.service.ts` |
| `BE-32` | P2 | URL trong `sitemap.xml` và `robots.txt` phụ thuộc `X-Forwarded-Host` chưa xác thực | `pass-3` | **OPEN** | `apps/api/src/modules/seo/seo.routes.ts` |
| `SEC-01` | P2 | Nginx giới hạn `10 MiB` chặn lô ảnh sản phẩm nằm trong giới hạn API (`6 × 5 MiB`) | `pass-1` | **OPEN** | `deploy/nginx/drdo.vn.conf` |

### Batch 4A — Frontend UI Kit & Storefront còn lại (Pass 4 P2 + Pass 5 + Pass 6 UI Kit)

| ID | Mức độ | Hạng mục | Nguồn | Trạng thái | Vị trí chính |
| --- | --- | --- | --- | --- | --- |
| `FE-22` | P1 | `Dialog` thiếu `max-h` và vùng cuộn dọc nội bộ, cắt mất tiêu đề/nút hành động trên màn hình nhỏ | `pass-6`, `pass-5` | **OPEN** | `apps/web/src/components/ui/Dialog.tsx` |
| `FE-23` | P1 | `Drawer` cướp focus về nút đóng `×` sau mỗi lần gõ phím / re-render (dùng `onCloseRef`) | `pass-6` | **OPEN** | `apps/web/src/components/ui/Drawer.tsx` |
| `FE-12` | P1 | Layout mobile của `.cart-item` bị chồng lấn nặng (ảnh tràn cột, `.qty-stepper` đè thành tiền) | `pass-5` | **OPEN** | `apps/web/src/styles/sections.css`, `apps/web/src/pages/CartPage.tsx` |
| `FE-13` | P1 | Ô nhập số lượng trên `ProductDetailPage`/`CartPage` không xóa được số; `CartPage` gọi API mỗi phím & không clamp `maxQty` | `pass-5` | **OPEN** | `apps/web/src/pages/ProductDetailPage.tsx`, `CartPage.tsx` |
| `FE-14` | P1 | Header `sticky` che mất phần đầu `.cart-summary` (`top: 24px` → `calc(var(--header-height) + 16px)`) | `pass-5` | **OPEN** | `apps/web/src/styles/sections.css` |
| `FE-15` | P1 | `.product-grid` tràn ngang/cắt nút trên `WishlistPage` và bị bó `780px` ở "Sản phẩm liên quan" trên `ProductDetailPage` | `pass-5` | **OPEN** | `apps/web/src/pages/WishlistPage.tsx`, `ProductDetailPage.tsx`, `sections.css` |
| `FE-16` | P1 | Tham số URL không hợp lệ làm `ProductListPage` kẹt lỗi 400 và hiển thị sai `"Đang tải…"` | `pass-5` | **OPEN** | `apps/web/src/pages/ProductListPage.tsx` |
| `FE-06` | P2 | `useAsync` không xóa `data` cũ khi `deps` đổi hoặc lỗi (giữ metadata sản phẩm trước trên trang 404) | `pass-4` | **OPEN** | `apps/web/src/hooks/useAsync.ts`, `ProductDetailPage.tsx` |
| `FE-07` | P2 | `LoginPage` chỉ check `from.startsWith('/')`, không chặn protocol-relative URL `?from=//...` gây `SecurityError` | `pass-4`, `pass-5` | **OPEN** | `apps/web/src/pages/LoginPage.tsx` |
| `FE-08` | P2 | Lệch luật validate số điện thoại giữa FE (`validation.ts`, `RegisterPage`, `AddressForm`, `CheckoutPage`) và BE (`registerSchema`) | `pass-4` | **OPEN** | `apps/web/src/utils/validation.ts`, `RegisterPage.tsx`, `AddressForm.tsx`, `CheckoutPage.tsx`, `apps/api/src/modules/auth/auth.service.ts` |
| `FE-09` | P2 | Xử lý thiếu biên ở `vietqr.ts` (dấu `-`/space, `Infinity`), `labels.ts` (`Invalid Date`), `format.ts` (`NaN`) và kiểu `role` của `setAdminStaffRole` | `pass-4` | **OPEN** | `apps/web/src/utils/vietqr.ts`, `labels.ts`, `format.ts`, `api/admin.ts` |
| `FE-17` | P2 | Nút `"Tiến hành thanh toán"` trên `CartPage` thiếu trạng thái hiển thị disabled (`[aria-disabled='true']`) khi có SP lỗi | `pass-5` | **OPEN** | `apps/web/src/pages/CartPage.tsx`, `sections.css` |
| `FE-18` | P2 | `CheckoutPage`: `contactEmail` bị trống khi reload trang & nút `"Bỏ dùng điểm"` xóa input trước khi API thành công | `pass-5` | **OPEN** | `apps/web/src/pages/CheckoutPage.tsx` |
| `FE-19` | P2 | `WishlistButton` mất query bộ lọc khi redirect `/login` và nuốt lỗi API im lặng | `pass-5` | **OPEN** | `apps/web/src/components/WishlistButton.tsx` |
| `FE-20` | P2 | `ProductDetailPage` bỏ qua ảnh `isPrimary`/`defaultVariant.imageUrl` khi mở trang và thiếu fallback `onError` | `pass-5` | **OPEN** | `apps/web/src/pages/ProductDetailPage.tsx` |
| `FE-21` | P2 | `Layout`: ô tìm kiếm Header không đồng bộ URL `q` + trùng `id="site-search"`, form nhận tin Footer không phản hồi | `pass-5` | **OPEN** | `apps/web/src/components/Layout.tsx` |
| `FE-30` | P2 | `Dialog` chụp danh sách focusable 1 lần lúc mở và không lọc `:not(:disabled)`, gây hỏng Tab focus trap | `pass-6` | **OPEN** | `apps/web/src/components/ui/Dialog.tsx` |

### Batch 4B — Frontend Admin & Employee Portal (Pass 6)

| ID | Mức độ | Hạng mục | Nguồn | Trạng thái | Vị trí chính |
| --- | --- | --- | --- | --- | --- |
| `FE-24` | P1 | `AdminProductFormPage` xóa sạch dữ liệu chưa lưu khi thao tác ảnh & không reset form khi chuyển edit → new | `pass-6`, `pass-4` | **OPEN** | `apps/web/src/pages/admin/AdminProductFormPage.tsx` |
| `FE-25` | P1 | Xóa/đổi trạng thái bản ghi cuối ở `page > 1` làm kẹt trang rỗng mất phân trang trên 5 trang Admin | `pass-6` | **OPEN** | `AdminProductsPage.tsx`, `AdminCouponsPage.tsx`, `AdminPromotionsPage.tsx`, `AdminBannersPage.tsx`, `AdminCustomersPage.tsx` |
| `FE-26` | P2 | Lỗi xóa sản phẩm trên `AdminProductsPage` bị che phía sau modal xác nhận | `pass-6` | **OPEN** | `apps/web/src/pages/admin/AdminProductsPage.tsx` |
| `FE-27` | P2 | `AdminBannersPage` giữ nguyên file input DOM khi chuyển banner & không đóng form nếu banner đang sửa bị xóa | `pass-6` | **OPEN** | `apps/web/src/pages/admin/AdminBannersPage.tsx` |
| `FE-28` | P2 | `AdminPromotionsPage` hiển thị cả sản phẩm/danh mục/thương hiệu đã xóa mềm trong bộ chọn phạm vi | `pass-6` | **OPEN** | `apps/web/src/pages/admin/AdminPromotionsPage.tsx` |
| `FE-29` | P2 | Ảnh riêng của biến thể hiển thị sai thành `"Dùng ảnh chính"` sau khi ảnh bị xóa/thay thế | `pass-6` | **OPEN** | `apps/web/src/pages/admin/AdminProductFormPage.tsx` |
| `FE-31` | P2 | Sidebar cố định của `AdminLayout` thiếu `max-height` và cuộn độc lập trên desktop, che mất mục cuối | `pass-6` | **OPEN** | `apps/web/src/pages/admin/AdminLayout.tsx` |
| `FE-32` | P2 | Rò rỉ `actionError` khi đóng dialog (`AdminCustomers`, `AdminCustomerDetail`, `AdminTaxonomy`) & thiếu khóa chống double-submit (`AdminProducts`, `AdminBanners`, `AdminStaff`, `StaffReviews`) | `pass-6` | **OPEN** | `AdminCustomersPage.tsx`, `AdminCustomerDetailPage.tsx`, `AdminTaxonomyPage.tsx`, `AdminProductsPage.tsx`, `AdminBannersPage.tsx`, `AdminStaffPage.tsx`, `StaffReviewsPage.tsx` |

### Batch 5 — Kiểm chứng tổng thể & Đóng đuôi (Pass 1 Dynamic + Pass 7 Re-run)

| ID | Mức độ | Hạng mục | Nguồn | Trạng thái | Vị trí / Mục tiêu |
| --- | --- | --- | --- | --- | --- |
| `SEC-02` | P1 (Verify) | Bổ sung integration test bảo mật động còn thiếu của Pass 1: IDOR chéo 2 tài khoản customer (đơn hàng, địa chỉ, wishlist, review), ma trận 4 vai trò (`guest/customer/employee/admin`), CORS, JWT hết hạn, HTTP `429` | `pass-1` (`PARTIAL`) | **OPEN** | `apps/api/src/` test suite |
| `UI-06` | P1 (Verify) | Chạy lại Runtime UI Audit bằng Playwright (Desktop `1440×900` & Mobile `390×844`) + `npm run test:e2e` cho toàn bộ sửa đổi Batch 1 & Batch 4 (login merge giỏ, mobile `/cart`, `/wishlist` `1080px`/`660px`, mobile filter `Drawer`, `Dialog` dài) | `pass-7` | **OPEN** | `e2e/`, `verify-evidence/ui-audit/` |
| `UI-05` | P3 (Tùy chọn) | Guest tải trang gọi `POST /api/auth/refresh` trả HTTP `401` kèm `console.error` trên mọi route Guest | `pass-7` | **OPEN** | `apps/web/src/auth/AuthContext.tsx`, `apps/api/src/modules/auth/` |

---

## 6. Quy tắc thực thi cho các phiên Codex tiếp theo

1. **Mỗi Batch chạy 1 session mới**, chỉ sửa đúng danh sách ID được giao trong Batch đó.
2. **Không sửa lại `UI-01` → `UI-04`** (và mọi mục đã chuyển sang `DONE`) trừ khi phát hiện hồi quy mới.
3. **Bắt buộc có test chứng minh** cho mỗi bug đã sửa và chạy đủ lệnh kiểm chứng của workspace tương ứng (`npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`, hoặc `npm run test:e2e`).
4. **Cập nhật file này ngay cuối mỗi session**: đổi `OPEN` → `DONE (DD/MM/YYYY)` kèm danh sách file đã sửa, commit/bằng chứng test và ghi chú phần còn lại nếu là `PARTIAL`.
