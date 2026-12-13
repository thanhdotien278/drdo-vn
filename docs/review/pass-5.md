# Pass 5 — Review Frontend Storefront & CSS

- **Ngày thực hiện**: 13/12/2026
- **Phương pháp**: Review mã tĩnh (read-only, không chỉnh sửa mã nguồn)
- **Phạm vi đã đọc toàn bộ**:
  - Trang storefront & auth (`apps/web/src/pages/`): `HomePage.tsx`, `ProductListPage.tsx`, `ProductDetailPage.tsx`, `CartPage.tsx`, `CheckoutPage.tsx`, `OrderLookupPage.tsx`, `OrdersPage.tsx`, `OrderDetailPage.tsx`, `AccountPage.tsx`, `AddressesPage.tsx`, `LoyaltyPage.tsx`, `WishlistPage.tsx`, `LoginPage.tsx`, `RegisterPage.tsx`, `ForgotPasswordPage.tsx`, `ResetPasswordPage.tsx`, `NotFoundPage.tsx`, `PlaceholderPage.tsx`
  - Components storefront (`apps/web/src/components/`): `Layout.tsx`, `AccountLayout.tsx`, `accountNav.tsx`, `AddressForm.tsx`, `BannerStrip.tsx`, `BrandLogo.tsx`, `CartDrawer.tsx`, `PageContainer.tsx`, `Pagination.tsx`, `ProductCard.tsx`, `ProductReviews.tsx`, `StateBlock.tsx`, `VietQrPaymentBox.tsx`, `WishlistButton.tsx`
  - CSS: `apps/web/src/styles/index.css`, `apps/web/src/styles/sections.css`
  - Đối chiếu bổ sung: `App.tsx`, `main.tsx`, `components/RequireAuth.tsx`, `components/ui/*`, `auth/AuthContext.tsx`, `cart/CartContext.tsx`, `cart/guestCart.ts`, `wishlist/WishlistContext.tsx`, `hooks/useAsync.ts`, `hooks/useDocumentMeta.ts`, `api/*`, `utils/*`, và schema API tương ứng ở `apps/api/src/modules/{catalog,orders,addresses}`.
- **Tổng quan kết quả**: Phát hiện **16 lỗi đã xác minh** (`2 P0`, `7 P1`, `7 P2`).

---

## [P0] Giỏ hàng hiển thị trống sau khi đăng nhập / đăng ký do stale closure `refresh` trong `CartContext.mergeGuestCart`

- **Vị trí**: `apps/web/src/cart/CartContext.tsx:47-79`, `apps/web/src/pages/LoginPage.tsx:23-26`, `apps/web/src/pages/RegisterPage.tsx:29-35`
- **Vấn đề**:
  - Trước khi đăng nhập/đăng ký, `isCustomer === false`, nên hàm `mergeGuestCart` truyền xuống `LoginPage`/`RegisterPage` giữ closure của `refresh` phiên bản cũ (trong đó `if (!isCustomer) { setCartState(guestCart()); return; }`).
  - Ngay sau `await login(...)` hoặc `await register(...)`, `LoginPage`/`RegisterPage` gọi trực tiếp `await mergeGuestCart()` từ closure cũ đó. Hàm này gán `mergeRef.current = mergeEntries(...).then(() => staleRefresh())`.
  - Trong lúc `mergeEntries` đang chạy bất đồng bộ (và xoá `localStorage` sau khi đẩy lên server), `AuthProvider` cập nhật `user` khiến `CartProvider` re-render (`isCustomer = true`) và chạy `useEffect` (`CartContext.tsx:70-79`). `useEffect` gọi `mergeGuestCart()` phiên bản mới, nhưng gặp `mergeRef.current ??= ...` nên **tái sử dụng lại chính promise cũ** đang gắn `staleRefresh()`.
  - Khi promise hoàn tất, `staleRefresh()` vẫn thấy `isCustomer === false`, đọc `guestCart()` (lúc này đã bị xoá rỗng khỏi `localStorage`) và gọi `setCartState(emptyGuestCart)` thay vì `fetchCart()`.
- **Kịch bản tái hiện**:
  1. Ở trạng thái khách vãng lai, thêm 1–2 sản phẩm vào giỏ hàng.
  2. Vào `/login` đăng nhập tài khoản `customer` (hoặc đăng ký tài khoản mới tại `/register`).
  3. Sau khi chuyển hướng về `/` hoặc `/checkout`, badge giỏ hàng trên Header hiển thị `0` và mở `CartDrawer` / `/cart` báo *"Giỏ hàng đang trống"* dù sản phẩm đã được lưu trong DB trên server. Chỉ sau khi reload cứng (F5) giỏ hàng mới hiện lại.
- **Tác động**: Hỏng trực tiếp luồng chuyển đổi giỏ hàng Guest → Customer; khách hàng tưởng mất sạch sản phẩm trong giỏ (kể cả giỏ đã lưu trước đó của tài khoản), có thể thêm trùng hoặc bỏ mua.
- **Hướng sửa tối thiểu**:
  - Trong `CartContext.tsx`, đọc trạng thái auth hiện tại qua `getAuthToken()` (hoặc `useRef` cập nhật `isCustomerRef.current = isCustomer` đồng bộ trong render) hoặc bỏ việc gọi `mergeGuestCart()` thủ công từ `LoginPage`/`RegisterPage` nếu `CartProvider` tự đồng bộ; tối thiểu nhất là dùng `refreshRef` trỏ tới `fetchCart()` khi `getAuthToken()` tồn tại (hoặc truyền cờ `forceServer` vào `refresh()` sau khi merge).

---

## [P0] Nhấn Enter trong ô mã giảm giá hoặc điểm thưởng trên `CheckoutPage` đặt đơn hàng thật ngay lập tức

- **Vị trí**: `apps/web/src/pages/CheckoutPage.tsx:187-200`, `apps/web/src/pages/CheckoutPage.tsx:337`, `apps/web/src/pages/CheckoutPage.tsx:507-513`, `apps/web/src/pages/CheckoutPage.tsx:562-570`, `apps/web/src/pages/CheckoutPage.tsx:693-699`
- **Vấn đề**:
  - Toàn bộ trang thanh toán nằm trong một `<form className="checkout-layout" onSubmit={handleSubmit}>` duy nhất (`CheckoutPage.tsx:337`).
  - Hai ô `<input id="coupon-code">` và `<input id="points-to-redeem">` không chặn phím `Enter` (`onKeyDown`), còn nút *"Áp dụng mã"* và *"Áp dụng điểm"* đều là `type="button"`. Nút `type="submit"` duy nhất của form là nút *"Đặt hàng"* (`CheckoutPage.tsx:693`).
  - Ngoài ra, đầu hàm `handleSubmit` (`CheckoutPage.tsx:187`) không có guard chống gửi trùng (`if (submitting || applyingCoupon || applyingPoints) return;` / `useRef` lock) nếu người dùng nhấn Enter/submit liên tiếp trước khi React kịp commit state `submitting = true`.
- **Kịch bản tái hiện**:
  1. Khách hàng đã có địa chỉ mặc định vào `/checkout` (`effectiveMode === 'saved'`, không còn trường `required` nào bị trống).
  2. Gõ mã giảm giá (ví dụ `DRDO10`) vào ô `#coupon-code` hoặc số điểm vào `#points-to-redeem`, rồi theo thói quen nhấn phím **Enter** để áp dụng.
  3. Trình duyệt kích hoạt implicit form submit → gọi thẳng `createOrder(...)` và tạo đơn hàng thật ngay lập tức mà khách chưa kịp xem mức giảm, chọn phương thức thanh toán, hay xác nhận tổng tiền.
- **Tác động**: Tạo đơn hàng ngoài ý muốn (trừ tồn kho, trừ điểm thưởng, ghi nhận lượt dùng coupon), gây trải nghiệm nghiêm trọng và phát sinh đơn hủy.
- **Hướng sửa tối thiểu**:
  - Bắt `onKeyDown` cho phím `'Enter'` trên `#coupon-code` (`e.preventDefault(); handleApplyCoupon();`) và `#points-to-redeem` (`e.preventDefault(); handleApplyPoints();`).
  - Thêm `submittingRef` (hoặc kiểm tra `if (submittingRef.current || submitting || applyingCoupon || applyingPoints) return;`) ở đầu `handleSubmit`.

---

## [P1] [ĐÃ SỬA · 13/12/2026] Toàn bộ icon trong `UserMenu` (Header) và `AccountSidebar` mất kích thước CSS, phình to phá vỡ giao diện

> **Trạng thái xử lý**: **DONE** (UI-01, xem `docs/review/sprint-status.md`). Đã đặt mặc định `width={16} height={16}` + `h-4 w-4 shrink-0` trong `accountNav.tsx` và truyền `className="h-4 w-4 shrink-0"` ở `Layout.tsx` & `AccountLayout.tsx`; đã kiểm chứng bằng unit test và Playwright Desktop/Mobile.

- **Vị trí**: `apps/web/src/components/accountNav.tsx:5-91`, `apps/web/src/components/Layout.tsx:241-252`, `apps/web/src/components/AccountLayout.tsx:21-47`, `apps/web/src/styles/sections.css:1200-1205`, `apps/web/src/styles/sections.css:1266-1270`
- **Vấn đề**:
  - Tất cả 6 icon SVG trong `accountNav.tsx` (`ProfileIcon`, `OrdersIcon`, `HeartIcon`, `AddressIcon`, `LoyaltyIcon`, `LogoutIcon`) đều khai báo `<svg viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>` mà **không có `width`, `height` hay `className` mặc định**.
  - Trước đây kích thước icon được áp từ `.user-menu__item svg { width: 16px; height: 16px; }` (`sections.css:1200`) và `.account-nav__link svg { width: 18px; height: 18px; }` (`sections.css:1266`). Khi `Layout.tsx` và `AccountLayout.tsx` chuyển sang dùng class Tailwind, hai class CSS cũ bị gỡ bỏ nhưng không truyền kích thước vào `<item.Icon />` (`Layout.tsx:249`), `<Icon />` (`AccountLayout.tsx:34`), `<LogoutIcon />` (`AccountLayout.tsx:44`).
  - Preflight của Tailwind v4 không gán `width`/`height` mặc định cho `svg` (chỉ đặt `display: block`), khiến mỗi SVG bên trong flex item giãn theo kích thước fallback của replaced element (hàng trăm px) hoặc chiếm gần trọn chiều rộng container.
- **Kịch bản tái hiện**:
  1. Đăng nhập tài khoản `customer`.
  2. Bấm mở menu tài khoản ở góc phải Header, hoặc truy cập bất kỳ trang tài khoản nào (`/account`, `/orders`, `/wishlist`, `/addresses`, `/loyalty`).
  3. Quan sát 5 mục menu + nút *"Đăng xuất"*: các icon SVG bị phóng đại bất thường, đẩy chữ lệch/tràn và làm giãn chiều cao menu/sidebar.
- **Tác động**: Vỡ hoàn toàn giao diện menu tài khoản trên Header và thanh điều hướng tài khoản trên cả desktop lẫn mobile.
- **Hướng sửa tối thiểu**:
  - Truyền `className="h-4 w-4 shrink-0 text-sage"` (hoặc `h-[18px] w-[18px] shrink-0`) tại `Layout.tsx:249` và `AccountLayout.tsx:34,44`, hoặc đặt `width={18} height={18}` mặc định ngay trong từng icon ở `accountNav.tsx` (cho phép ghi đè qua `{...props}`).

---

## [P1] [ĐÃ SỬA MỘT PHẦN · 13/12/2026] Tổng tiền và trạng thái giỏ hàng trên `CheckoutPage` bị cũ (stale) khi chỉnh giỏ hàng bằng `CartDrawer`

> **Trạng thái xử lý**: **PARTIAL** (xem UI-04 trong `docs/review/sprint-status.md`). Phần chữ ký giỏ hàng của `isCustomer` trong `previewKey` và điều kiện `emptyCart` cho giỏ Customer rỗng đã được sửa; phần reset `previewOverride` khi giỏ thay đổi sau khi áp coupon/điểm vẫn còn **OPEN** cho session sau.

- **Vị trí**: `apps/web/src/pages/CheckoutPage.tsx:55-78`, `apps/web/src/pages/CheckoutPage.tsx:105-109`, `apps/web/src/pages/CheckoutPage.tsx:329`, `apps/web/src/components/CartDrawer.tsx:28-54`
- **Vấn đề**:
  - Trên `/checkout`, Header vẫn hiển thị nút giỏ hàng mở `CartDrawer`, cho phép tăng/giảm số lượng hoặc xoá sản phẩm trực tiếp.
  - **Với khách đã đăng nhập (`isCustomer`)**: `previewKey` chỉ phụ thuộc `customer:${user?.id}` (`CheckoutPage.tsx:57-58`), không phụ thuộc nội dung `cart?.items`. Khi chỉnh số lượng hoặc xoá món trong `CartDrawer`, danh sách sản phẩm ở cột phải (`CheckoutPage.tsx:615`) cập nhật ngay, nhưng `preview` không chạy lại → tổng tiền, phí ship, điểm thưởng tối đa giữ nguyên số cũ. Thậm chí nếu xoá hết sản phẩm cuối cùng, `emptyCart` (`CheckoutPage.tsx:105-109`) chỉ kiểm tra `preview.error.code === 'CART_EMPTY'` cho customer nên trang vẫn giữ form thanh toán rỗng món với nút *"Đặt hàng"* còn bật.
  - **Với khách vãng lai hoặc khách đã áp coupon/điểm**: `effectivePreview = previewOverride ?? preview.data` (`CheckoutPage.tsx:329`), trong khi `previewOverride` (`CheckoutPage.tsx:78`) không bao giờ được reset khi `previewKey` (danh sách/số lượng món trong giỏ) thay đổi → dù `preview.data` có tải lại, UI vẫn hiển thị `previewOverride` cũ.
- **Kịch bản tái hiện**:
  1. Vào `/checkout` với 1 sản phẩm giá 300.000 ₫ (tùy chọn: áp thêm mã giảm giá).
  2. Bấm icon giỏ hàng trên Header mở `CartDrawer`, tăng số lượng lên 3 (hoặc xoá hẳn sản phẩm) rồi đóng drawer.
  3. Danh sách món trong bảng tóm tắt đổi thành `× 3` (hoặc trống), nhưng phần *"Tạm tính" / "Tổng cộng"* vẫn hiển thị số tiền của 1 sản phẩm ban đầu.
- **Tác động**: Hiển thị sai số tiền phải trả ngay trước bước đặt hàng; gây hiểu nhầm hoặc lỗi khi bấm *"Đặt hàng"*.
- **Hướng sửa tối thiểu**:
  - Đưa chữ ký giỏ hàng (`cart?.items.map(i => \`\${i.id}:\${i.qty}\`).join(',')`) vào `previewKey` cho cả customer và guest, kiểm tra `(cart?.items.length ?? 0) === 0` trong `emptyCart`, và thêm `useEffect` reset `previewOverride` (hoặc chạy lại `previewOrder` kèm `appliedCoupon`/`appliedPoints`) mỗi khi chữ ký giỏ hàng thay đổi.

---

## [P1] Layout mobile của `.cart-item` bị chồng lấn nặng: ảnh tràn cột và `.qty-stepper` đè lên thành tiền

- **Vị trí**: `apps/web/src/styles/sections.css:1879-1950`, `apps/web/src/styles/sections.css:2642-2649`, `apps/web/src/pages/CartPage.tsx:38-108`
- **Vấn đề**:
  - Desktop định nghĩa `.cart-item` gồm 5 cột (`84px 1fr auto auto auto`, `gap: 16px`) tương ứng 5 phần tử con trong `CartPage.tsx:38-108`: `.cart-item__media` (`width: 84px`), `.cart-item__info`, `.qty-stepper` (`32 + 44 + 32 + 2 = 110px`), `.cart-item__total`, và nút `.cart-item__remove`.
  - Ở breakpoint `@media (max-width: 768px)` (`sections.css:2642-2645`), `.cart-item` đổi thành `grid-template-columns: 64px 1fr; grid-template-rows: auto auto auto;`, nhưng:
    1. Không thu nhỏ `.cart-item__media` từ `84px` xuống `64px` → ảnh tràn `20px` qua cột 1 (đè vào chữ `.cart-item__info` `4px`).
    2. Không có rule đặt `grid-column` cho `.qty-stepper`, `.cart-item__total`, `.cart-item__remove` → ở hàng 2, `.qty-stepper` rộng `110px` rơi vào cột 1 rộng `64px`, tràn `46px` sang phải và **đè trực tiếp ~30px lên số tiền `.cart-item__total`** ở cột 2.
- **Kịch bản tái hiện**:
  1. Thêm ít nhất 1 sản phẩm vào giỏ, mở `/cart` trên màn hình mobile (`<= 768px`, ví dụ 375×812).
  2. Quan sát từng thẻ `.cart-item`: ảnh tràn lấn vào phần tên/SKU, còn bộ nút `− 1 +` đè che chữ số thành tiền bên cạnh.
- **Tác động**: Hỏng trải nghiệm giỏ hàng trên toàn bộ thiết bị di động, khó đọc giá và dễ bấm nhầm nút `+` khi thao tác.
- **Hướng sửa tối thiểu**:
  - Trong `@media (max-width: 768px)` tại `sections.css:2642`: thêm `.cart-item__media { width: 64px; }` và phân bổ lại vị trí hàng 2–3 (ví dụ đặt `.qty-stepper { grid-column: 1 / -1; justify-self: start; }` hoặc gom hàng hành động bằng `grid-template-columns: 64px 1fr` kết hợp `grid-column: 2` cho `.qty-stepper` / `.cart-item__total` / `.cart-item__remove`, hoặc đổi `.cart-item` sang `auto 1fr` cho hàng dưới).

---

## [P1] Ô nhập số lượng trên `ProductDetailPage` và `CartPage` không xóa được số; `CartPage` gọi API mỗi phím gõ và không chặn vượt tồn kho

- **Vị trí**: `apps/web/src/pages/ProductDetailPage.tsx:274-287`, `apps/web/src/pages/CartPage.tsx:74-87`
- **Vấn đề**:
  - Cả hai trang bind trực tiếp `value={qty}` / `value={item.qty}` và trong `onChange` đều bỏ qua mọi giá trị không thoả `next >= 1` (`Number('') === 0`). Do đó, khi người dùng bôi đen hoặc nhấn Backspace để xoá số `1` nhằm gõ số mới (ví dụ `5`), React không cập nhật state và input lập tức bật lại về `1`.
  - Riêng trên `CartPage.tsx:80-85`:
    1. Gọi `onUpdate(item.id, qty)` (gửi `PATCH /cart/items/:id` và khóa input bằng `disabled={pending}`) ngay trên từng ký tự gõ → muốn nhập `12`, vừa gõ `1` đã gửi API và vô hiệu hóa input khiến ký tự `2` bị nuốt.
    2. Không clamp `qty` theo `maxQty` (khác với `ProductDetailPage.tsx:283`) → nhập số lớn hơn tồn kho gửi thẳng request lỗi lên server rồi hiện thông báo lỗi và gọi `refresh()`.
- **Kịch bản tái hiện**:
  1. Mở chi tiết sản phẩm còn 20 hộp (hoặc `/cart`), click vào ô số lượng đang có giá trị `1`.
  2. Nhấn Backspace để xoá số `1` → số `1` không xoá được; gõ `5` sẽ ra `15` (hoặc `51`).
  3. Trên `/cart`, thử gõ `12` khi số lượng đang là `2`: ngay khi gõ `1` input bị khóa để gọi API cập nhật về `1`.
- **Tác động**: Gây ức chế và hỏng tương tác nhập số lượng bằng bàn phím trên cả trang sản phẩm lẫn giỏ hàng.
- **Hướng sửa tối thiểu**:
  - Giữ state chuỗi tạm (`draftQty`) cho input số lượng; chỉ parse, clamp vào `[1, maxQty]`, và commit (`setQty` / `onUpdate`) khi `onBlur` hoặc nhấn `Enter` (đồng bộ lại `draftQty` khi `qty`/`item.qty` thay đổi từ nút `−`/`+`).

---

## [P1] Header `sticky` che khuất phần đầu của `.cart-summary` khi cuộn trên `CartPage` và `CheckoutPage`

- **Vị trí**: `apps/web/src/styles/sections.css:1964-1967`, `apps/web/src/components/Layout.tsx:303-304`, `apps/web/src/pages/CartPage.tsx:195`, `apps/web/src/pages/CheckoutPage.tsx:612`
- **Vấn đề**:
  - Header ở `Layout.tsx:303-304` dùng `sticky top-0 z-20` với `min-h-[72px]`.
  - Trong khi `.filters` (`sections.css:1318`) và `.account-nav` (`sections.css:1242`) đều đặt `top: calc(var(--header-height) + 16px)` (`88px`), thì `.cart-summary` (`sections.css:1964-1967`) lại đặt `position: sticky; top: 24px;`.
- **Kịch bản tái hiện**:
  1. Mở `/checkout` hoặc `/cart` trên desktop (`> 768px`) có đủ nội dung để cuộn xuống (ví dụ form nhập địa chỉ mới + coupon + điểm thưởng).
  2. Cuộn trang xuống: hộp tóm tắt `.cart-summary` dính ở `top: 24px`, bị Header (`72px`, `z-20`) đè che mất `48px` phía trên (che tiêu đề *"Đơn hàng"* / *"Tạm tính"* và phần đầu sản phẩm đầu tiên).
- **Tác động**: Khuất nội dung tóm tắt đơn hàng trong suốt quá trình điền thông tin thanh toán trên desktop.
- **Hướng sửa tối thiểu**:
  - Đổi `top: 24px;` tại `sections.css:1966` thành `top: calc(var(--header-height) + 16px);`.

---

## [P1] Lưới `.product-grid` bị tràn ngang/cắt nút trên `WishlistPage` và bị bó hẹp ở mục "Sản phẩm liên quan" trên `ProductDetailPage`

- **Vị trí**: `apps/web/src/pages/WishlistPage.tsx:110`, `apps/web/src/pages/WishlistPage.tsx:180-198`, `apps/web/src/pages/ProductDetailPage.tsx:346-350`, `apps/web/src/styles/sections.css:48`, `apps/web/src/styles/sections.css:411-415`, `apps/web/src/styles/sections.css:1755-1759`, `apps/web/src/styles/sections.css:2519-2521`, `apps/web/src/styles/sections.css:2713-2718`
- **Vấn đề**:
  1. **`WishlistPage` tràn ngang / cắt nút**:
     - `WishlistPage` nằm trong `AccountLayout` (sidebar `lg:w-60` = `240px` + `gap-6` = `24px`), nên ở viewport `1025px`–`1200px` vùng nội dung chỉ còn `713px`–`888px`, nhưng `.product-grid` vẫn chia **4 cột** (`repeat(4, 1fr); gap: 22px;` → chỉ `161px`/thẻ ở `1025px`).
     - Ngoài ra `.product-grid` thiếu breakpoint ở `768px` (từ `481px` đến `1024px` đều giữ **3 cột** → ở `640px` mỗi thẻ chỉ rộng ~`188px`).
     - Trong mỗi thẻ wishlist (`WishlistPage.tsx:180-198`), thanh nút dùng `sm:flex-row` chứa 2 nút `.button` có `white-space: nowrap` (*"Chuyển vào giỏ"* + *"Xóa"*, tổng chiều rộng tối thiểu ~`205px`–`215px`). Khi chiều rộng thẻ nhỏ hơn ~`210px` (khoảng `640px`–`768px` và `1025px`–`1220px`), grid bị ép vượt chiều rộng cột cha gây tràn ngang toàn trang hoặc cắt mất nút *"Xóa"* bởi `.product-card { overflow: hidden }`.
  2. **`ProductDetailPage` mục "Sản phẩm liên quan" bị bó 780px**:
     - `ProductDetailPage.tsx:347-349` bọc `<ProductGrid products={related.data} />` bên trong `<DetailBlock>`, vốn có `.detail-block { max-width: 780px; }` (`sections.css:1758`). Trên desktop 1280px, cả lưới 4 cột bị nén trong `780px` (~`178px`/thẻ) và để trống ~`500px` bên phải.
- **Kịch bản tái hiện**:
  1. Lưu ≥ 4 sản phẩm vào yêu thích, mở `/wishlist` ở chiều rộng `1080px` hoặc `660px` → lưới bị tràn ngang / nút *"Xóa"* bị ép sát hoặc cắt ngoài khung thẻ.
  2. Mở chi tiết một sản phẩm có sản phẩm liên quan trên màn hình `1280px`, cuộn xuống mục *"Sản phẩm liên quan"* → 4 thẻ bị dồn chật trong nửa trái `780px`.
- **Tác động**: Vỡ bố cục responsive trên laptop cỡ nhỏ/tablet và làm mục sản phẩm liên quan chật hẹp, khó đọc giá biến thể.
- **Hướng sửa tối thiểu**:
  - Thêm biến thể lưới riêng cho wishlist (ví dụ 3 cột desktop, 2 cột tablet/mobile, hoặc bỏ `sm:flex-row` khi thẻ hẹp) và bổ sung `@media (max-width: 768px) { .product-grid { grid-template-columns: repeat(2, 1fr); } }`.
  - Tách mục *"Sản phẩm liên quan"* trên `ProductDetailPage` ra khỏi `max-width: 780px` (ví dụ thêm modifier `.detail-block--wide { max-width: none; }`).

---

## [P1] Tham số URL không hợp lệ làm `ProductListPage` kẹt ở màn hình lỗi 400 và hiển thị sai "Đang tải…"

- **Vị trí**: `apps/web/src/pages/ProductListPage.tsx:224-240`, `apps/web/src/pages/ProductListPage.tsx:278-291`, `apps/web/src/pages/ProductListPage.tsx:471-475`, `apps/web/src/pages/ProductListPage.tsx:508-515`
- **Vấn đề**:
  - `ProductListPage` ép kiểu trực tiếp `page = Number(searchParams.get('page') ?? '1')`, `minPrice ? Number(minPrice) : undefined`, `maxPrice ? Number(maxPrice) : undefined`, cùng `sort` và `availability` không kiểm tra hợp lệ trước khi gọi `fetchProducts(...)`.
  - Nếu URL có giá trị hỏng (ví dụ `/products?page=abc`, `/products?page=0`, `/products?minPrice=abc`, `/products?sort=invalid`), frontend gửi `page=NaN` / `minPrice=NaN` lên `/api/products`. Backend (`apps/api/src/modules/catalog/product.query.ts:17-27`) trả `400 Tham số truy vấn không hợp lệ`.
  - `StateBlock` lỗi (`ProductListPage.tsx:508-515`) chỉ có nút *"Thử lại"* gọi `products.reload()` (gửi lại đúng tham số hỏng nên lỗi mãi), không có nút đặt lại URL/bộ lọc.
  - Đồng thời, `ProductListPage.tsx:471-475` kiểm tra `{products.data ? ... : <p className="muted">Đang tải…</p>}` mà không kiểm tra `products.status`, nên khi `status === 'error'` (và `products.data === null`), trang vẫn hiển thị vĩnh viễn chữ *"Đang tải…"* ngay dưới tiêu đề `<h1>`.
- **Kịch bản tái hiện**:
  1. Truy cập `/products?page=abc` hoặc `/products?minPrice=abc` (hoặc mô phỏng API `/api/products` lỗi ngay lần tải đầu).
  2. Trang hiển thị lỗi 400, bấm *"Thử lại"* vẫn lỗi vĩnh viễn; bên trên vẫn kẹt dòng *"Đang tải…"*.
- **Tác động**: Liên kết chia sẻ/bookmark bị lệch tham số khiến người dùng không xem được danh sách sản phẩm dù nhấn *"Thử lại"*; hiển thị trạng thái mâu thuẫn khi lỗi mạng.
- **Hướng sửa tối thiểu**:
  - Sanitize tham số đọc từ URL: `page` mặc định `1` nếu `!Number.isInteger(n) || n < 1`; `minPrice`/`maxPrice` bỏ qua nếu `!Number.isFinite(n) || n < 0`; kiểm tra `sort`/`availability` nằm trong danh sách hợp lệ trước khi gọi API.
  - Chỉ hiển thị *"Đang tải…"* ở `ProductListPage.tsx:474` khi `products.status === 'loading'`.

---

## [P2] `LoginPage` không chặn URL protocol-relative (`?from=//...`), gây `SecurityError` và báo đăng nhập thất bại dù đã đăng nhập

- **Vị trí**: `apps/web/src/pages/LoginPage.tsx:27-29`
- **Vấn đề**:
  - `LoginPage.tsx:29` kiểm tra điều hướng sau đăng nhập bằng `from && from.startsWith('/') ? from : home`, thiếu điều kiện `!from.startsWith('//')` (khác với `BannerStrip.tsx:59` đã chặn đúng).
  - Nếu query có `?from=//example.com`, `await login(...)` chạy thành công (đã lưu access token và cập nhật `user`), sau đó `navigate('//example.com', { replace: true })` gọi `history.replaceState` với URL khác origin → trình duyệt ném `DOMException: SecurityError`, rơi vào nhánh `catch` (`LoginPage.tsx:30-35`) và báo lỗi *"Không thể đăng nhập. Vui lòng thử lại."* dù phiên đăng nhập đã có hiệu lực.
- **Kịch bản tái hiện**:
  1. Mở `/login?from=//example.com`.
  2. Nhập email và mật khẩu hợp lệ rồi bấm *"Đăng nhập"*.
  3. Header lập tức hiện tên tài khoản đã đăng nhập, nhưng form vẫn ở `/login` và báo lỗi *"Không thể đăng nhập. Vui lòng thử lại."*.
- **Tác động**: Gây trạng thái UI mâu thuẫn (đã login nhưng báo thất bại) và thiếu phòng thủ open-redirect trên tham số `from`.
- **Hướng sửa tối thiểu**:
  - Đổi điều kiện tại `LoginPage.tsx:29` thành `from && from.startsWith('/') && !from.startsWith('//') ? from : home`.

---

## [P2] Nút "Tiến hành thanh toán" trên `CartPage` không có trạng thái hiển thị disabled khi giỏ có sản phẩm lỗi

- **Vị trí**: `apps/web/src/pages/CartPage.tsx:210-219`, `apps/web/src/styles/sections.css:89-94`
- **Vấn đề**:
  - Khi `hasUnavailable === true` (sản phẩm hết hàng, ngừng kinh doanh hoặc vượt tồn kho), `CartPage.tsx:210-219` render `<Link className="button button--primary button--lg button--full" to="/checkout" aria-disabled={hasUnavailable} ...>`.
  - Vì `<Link>` render thẻ `<a>`, selector `.button:disabled` (`sections.css:89`) không áp dụng và không có rule `.button[aria-disabled='true']` (khác với `CartDrawer.tsx:205-209` đã đổi màu xám và `cursor-not-allowed`).
  - Nút vẫn có màu xanh đậm, con trỏ pointer, hiệu ứng hover như đang hoạt động nhưng click chuột trái không có phản hồi; ngoài ra Ctrl/Cmd+Click vẫn mở `/checkout` bình thường.
- **Kịch bản tái hiện**:
  1. Có sản phẩm trong giỏ bị giảm tồn kho xuống thấp hơn `qty` (hoặc hết hàng), mở `/cart`.
  2. Nút *"Tiến hành thanh toán"* vẫn sáng như bình thường nhưng bấm vào im lặng không chuyển trang.
- **Tác động**: Gây nhầm lẫn trạng thái thao tác cho khách hàng trên trang giỏ hàng.
- **Hướng sửa tối thiểu**:
  - Bổ sung selector `.button[aria-disabled='true']` vào `sections.css:89` (hoặc render `<button type="button" disabled>` khi `hasUnavailable === true`).

---

## [P2] `CheckoutPage`: `contactEmail` bị trống khi reload trang và nút "Bỏ dùng điểm" xoá input trước khi API thành công

- **Vị trí**: `apps/web/src/pages/CheckoutPage.tsx:93`, `apps/web/src/pages/CheckoutPage.tsx:192-198`, `apps/web/src/pages/CheckoutPage.tsx:588-591`
- **Vấn đề**:
  1. `const [contactEmail, setContactEmail] = useState(user?.email ?? '');` (`CheckoutPage.tsx:93`) chỉ chạy lúc mount. Khi khách đã đăng nhập reload trực tiếp `/checkout`, lúc mount `authStatus === 'loading'` và `user === null`, nên `contactEmail` khởi tạo là `''` và không có `useEffect` đồng bộ lại khi `user` tải xong (khác với `AccountPage.tsx:58-61`). Ô *"Email liên hệ"* bị bỏ trống dù tài khoản có email.
  2. Nút *"Bỏ dùng điểm"* (`CheckoutPage.tsx:588-591`) gọi `setPointsInput('')` trước khi `applyPoints(0)` hoàn tất. Nếu `applyPoints(0)` thất bại (lỗi mạng/5xx), ô input đã trống trong khi `appliedPoints` vẫn giữ giá trị cũ; khi bấm *"Đặt hàng"*, `handleSubmit` (`CheckoutPage.tsx:192-194`) fallback sang `appliedPoints` và vẫn trừ điểm (ngược lại nút *"Gỡ mã"* ở `CheckoutPage.tsx:530-536` đã xử lý đúng bằng cách chỉ xoá input khi request thành công).
- **Kịch bản tái hiện**:
  1. Đăng nhập customer có hàng trong giỏ, mở `/checkout` và bấm F5 reload → ô *"Email liên hệ"* trống.
  2. Áp dụng 100 điểm, sau đó ngắt mạng và bấm *"Bỏ dùng điểm"* → input bị xoá trắng dù tổng tiền vẫn trừ điểm và submit vẫn gửi `pointsToRedeem: 100`.
- **Tác động**: Khiến khách phải nhập lại email không cần thiết hoặc bị trừ điểm thưởng ngoài ý muốn khi mạng chập chờn.
- **Hướng sửa tối thiểu**:
  - Thêm `useEffect` đồng bộ `user?.email` vào `contactEmail` khi người dùng chưa chỉnh sửa.
  - Cho `applyPoints` trả `Promise<boolean>` tương tự `applyCoupon`, và chỉ gọi `setPointsInput('')` sau khi `applyPoints(0)` trả `true`.

---

## [P2] `WishlistButton` làm mất query bộ lọc khi chuyển hướng đăng nhập và nuốt lỗi API im lặng

- **Vị trí**: `apps/web/src/components/WishlistButton.tsx:24-35`
- **Vấn đề**:
  1. Khi khách vãng lai bấm tim, dòng 26 điều hướng tới `/login?from=${encodeURIComponent(location.pathname)}`, bỏ sót `location.search` (khác với `RequireAuth.tsx:29`). Sau khi đăng nhập, khách mất toàn bộ từ khoá tìm kiếm, danh mục, sắp xếp và số trang đang xem.
  2. Khi gọi `addWishlistItem`/`removeWishlistItem` thất bại, dòng 33 dùng `.catch(() => {})` nuốt lỗi hoàn toàn — không hiện toast hay thông báo lỗi nào.
- **Kịch bản tái hiện**:
  1. Ở trạng thái chưa đăng nhập, vào `/products?category=serum&sort=price_asc&page=2` và bấm nút yêu thích trên một sản phẩm → đăng nhập xong bị đưa về `/products` mất hết bộ lọc.
  2. Ở trạng thái đã đăng nhập, tắt mạng rồi bấm tim trên thẻ sản phẩm → không có bất kỳ phản hồi lỗi nào.
- **Tác động**: Gián đoạn luồng duyệt sản phẩm và thiếu phản hồi khi thao tác thất bại.
- **Hướng sửa tối thiểu**:
  - Truyền `${location.pathname}${location.search}` vào `from`, và gọi `useToast().showToast(...)` trong nhánh `.catch(...)`.

---

## [P2] `ProductDetailPage` bỏ qua ảnh `isPrimary` / `defaultVariant.imageUrl` khi mở trang và thiếu fallback khi ảnh trống hoặc lỗi

- **Vị trí**: `apps/web/src/pages/ProductDetailPage.tsx:29-31`, `apps/web/src/pages/ProductDetailPage.tsx:48-49`, `apps/web/src/pages/ProductDetailPage.tsx:97-113`, `apps/web/src/pages/ProductDetailPage.tsx:167-169`
- **Vấn đề**:
  - `activeImage` khởi tạo cứng bằng `0` (`data.images[0]`), trong khi `ProductCard` (`ProductCard.tsx:7`) và `useDocumentMeta` (`ProductDetailPage.tsx:48-49`) chọn ảnh có `isPrimary === true`. Ngoài ra, nếu biến thể mặc định `defaultVariant` (ví dụ biến thể đầu hết hàng nên tự chọn biến thể thứ 2) có `imageUrl` riêng, ảnh đó không được hiển thị cho tới khi người dùng bấm chọn lại biến thể.
  - Ở `ProductDetailPage.tsx:167-169`, khi `mainImageSrc` rỗng chỉ render khối nền trơn, và thẻ `<img src={mainImageSrc}>` không có `onError` fallback khi URL ảnh bị lỗi 404.
- **Kịch bản tái hiện**:
  1. Mở sản phẩm có ảnh `isPrimary` nằm ở vị trí khác `0`, hoặc có biến thể mặc định gắn `imageUrl` riêng → ảnh chính trên trang chi tiết không khớp thẻ sản phẩm/biến thể đang chọn.
  2. Mở sản phẩm có URL ảnh bị hỏng → khung chính hiển thị icon ảnh vỡ của trình duyệt.
- **Tác động**: Gây lệch ảnh giữa danh sách/biến thể và trang chi tiết, lộ ảnh vỡ khi media lỗi.
- **Hướng sửa tối thiểu**:
  - Khởi tạo ảnh mặc định ưu tiên `defaultVariant?.imageUrl` → chỉ số ảnh `isPrimary` → `0`; thêm state `imageError` (`onError`) để rơi về `.product-card__media-placeholder`.

---

## [P2] `Layout`: ô tìm kiếm Header không đồng bộ URL `q` + trùng `id="site-search"`, và form đăng ký nhận tin Footer không hoạt động

- **Vị trí**: `apps/web/src/components/Layout.tsx:17-30`, `apps/web/src/components/Layout.tsx:47`, `apps/web/src/components/Layout.tsx:339`, `apps/web/src/components/Layout.tsx:349`, `apps/web/src/components/Layout.tsx:466-482`
- **Vấn đề**:
  1. `SearchForm` khởi tạo `useState(searchParams.get('q') ?? '')` một lần duy nhất và không có `useEffect` đồng bộ theo `searchParams.get('q')`: khi người dùng tìm hoặc xoá bộ lọc ở `ProductListPage`, ô tìm kiếm trên Header vẫn giữ chuỗi cũ. Ngoài ra, khi mở mobile drawer (`Layout.tsx:349`), cả `SearchForm` desktop (ẩn bằng `hidden md:block`) lẫn `SearchForm` trong drawer cùng render `<input id="site-search">` → trùng `id` trong DOM.
  2. Form *"Đăng ký nhận tin"* ở Footer (`Layout.tsx:466-482`) chỉ có `onSubmit={(event) => event.preventDefault()}` — bấm *"Đăng ký"* không gửi dữ liệu, không xoá input và không hiển thị bất kỳ thông báo phản hồi nào.
- **Kịch bản tái hiện**:
  1. Gõ `"serum"` trên Header search → sang `/products?q=serum`, sau đó bấm *"Xoá bộ lọc"* trên `ProductListPage` → ô tìm kiếm ở Header vẫn còn nguyên chữ `"serum"`.
  2. Nhập email vào ô *"Đăng ký nhận tin"* ở Footer và bấm *"Đăng ký"* → không có phản hồi nào.
- **Tác động**: Trạng thái thanh tìm kiếm thiếu đồng bộ, vi phạm duy nhất `id` cho label/input trên mobile, và tạo cảm giác form Footer bị hỏng.
- **Hướng sửa tối thiểu**:
  - Dùng `useId()` cho `SearchForm` thay vì `id="site-search"` cứng, và thêm `useEffect(() => setKeyword(searchParams.get('q') ?? ''), [searchParams])`.
  - Với form Footer: nối endpoint thật nếu có hoặc hiển thị thông báo xác nhận/tạm ẩn form nếu chưa triển khai tính năng newsletter.

---

## [P2] `Dialog` thiếu `max-h` và cuộn dọc nội bộ, có thể cắt mất nút hành động trên màn hình mobile thấp

- **Vị trí**: `apps/web/src/components/ui/Dialog.tsx:66-79`, `apps/web/src/pages/WishlistPage.tsx:205-277`
- **Vấn đề**:
  - Khung hộp thoại trong `Dialog.tsx:78` dùng `w-full ${maxWidthClassName} rounded-[14px] border border-border bg-surface p-6 shadow-md` nhưng **không đặt `max-h-[90vh] overflow-y-auto`** (và wrapper `fixed inset-0` cũng không có `overflow-y-auto`).
  - Khi nội dung dài (ví dụ `WishlistPage` mở hộp thoại chọn biến thể cho sản phẩm có 6+ phân loại, hoặc hộp thoại hủy đơn trên mobile khi bàn phím ảo bật lên), hộp thoại vượt chiều cao màn hình và phần `footer` (nút *"Xác nhận"*) bị cắt ngoài viewport, không thể cuộn tới.
- **Kịch bản tái hiện**:
  1. Trên viewport di động chiều cao thấp (ví dụ `375×667`), mở `Dialog` chọn biến thể ở `/wishlist` cho sản phẩm có nhiều biến thể.
  2. Phần trên và phần nút *"Xác nhận chuyển vào giỏ"* ở dưới cùng bị tràn khỏi màn hình mà không cuộn được.
- **Tác động**: Người dùng mobile có thể không bấm được nút xác nhận trong hộp thoại.
- **Hướng sửa tối thiểu**:
  - Thêm `max-h-[calc(100vh-2rem)] flex flex-col` lên panel `Dialog.tsx:78` và `overflow-y-auto` lên vùng thân `children` (`Dialog.tsx:102`).

---

## Các hạng mục đã đối chiếu ổn

| Hạng mục | Kết quả | Bằng chứng kiểm tra |
|---|---|---|
| Phân lớp CSS Tailwind v4 (`@layer`) | Ổn, không có unlayered reset ghi đè utility classes `p-*`/`m-*`/`text-*`/`bg-*` | `apps/web/src/styles/index.css:1-2, 61-172`, `apps/web/src/styles/sections.css:1, 3421` |
| Khai báo biến CSS | Ổn; toàn bộ biến dùng ở storefront đều khai báo trong `@theme`/`:root` (2 biến chưa khai báo `--color-surface-alt`, `--color-ink-muted` chỉ nằm ở `.status--guest` cho staff và có hex fallback) | `apps/web/src/styles/index.css:4-59`, `apps/web/src/styles/sections.css:2786-2789` |
| HTML hợp lệ trên `ProductCard` & `WishlistButton` | Ổn; `<WishlistButton>` đặt ngang hàng `<Link>` trong `<article>`, không lồng `<button>` trong `<a>` | `apps/web/src/components/ProductCard.tsx:17-69` |
| Reset `page=1` khi đổi filter & không lặp URL sync trên `ProductListPage` | Ổn; `updateParams` mặc định `resetPage = true` xoá `page`, chỉ giữ `resetPage = false` ở `Pagination` | `apps/web/src/pages/ProductListPage.tsx:305-318, 529-535` |
| Reset state khi đổi `:slug` trên `ProductDetailPage` & `ProductReviews` | Ổn; `useEffect([slug])` reset ảnh/biến thể/số lượng/thông báo và `useAsync` chuyển `loading` làm unmount/remount `ProductReviews` | `apps/web/src/pages/ProductDetailPage.tsx:36-42, 65-71, 344` |
| `VietQrPaymentBox` (thiếu cấu hình NH, lỗi ảnh QR, điều kiện hiển thị) | Ổn; xử lý đủ loading/error/chưa cấu hình NH, `onError` fallback thông tin sao chép, chỉ hiển thị khi `bank_transfer` + `unpaid` + chưa hủy + `grandTotal > 0` | `apps/web/src/components/VietQrPaymentBox.tsx:34-105`, `apps/web/src/pages/OrderDetailPage.tsx:211-216`, `apps/web/src/pages/OrderLookupPage.tsx:287-292` |
| Cập nhật UI sau hủy đơn (`OrderDetailPage`, `OrderLookupPage`) | Ổn; cập nhật ngay qua `order.reload()` / `setOrder(res.data)` và ẩn nút hủy + VietQR | `apps/web/src/pages/OrderDetailPage.tsx:52-71`, `apps/web/src/pages/OrderLookupPage.tsx:67-93` |
| Thứ tự z-index giữa Header / Sticky Cart Bar / Drawer / Dialog / Toast | Ổn; `header` (`z-20`) < `UserMenu` (`z-30`) < `.sticky-cart-bar` (`z-40`) < `Drawer`/`Dialog`/`ToastProvider` (`z-50`, Toast render sau trong DOM) | `apps/web/src/components/Layout.tsx:236, 303`, `apps/web/src/styles/sections.css:2429`, `apps/web/src/components/ui/{Drawer,Dialog,Toast}.tsx`, `apps/web/src/main.tsx:19-27` |
| `BannerStrip` bảo mật link & `prefers-reduced-motion` | Ổn; chặn `javascript:`/`data:`/`//`, dừng autoplay khi hover/focus-visible/touch hoặc `prefers-reduced-motion` | `apps/web/src/components/BannerStrip.tsx:58-78, 97-115` |
| `AccountPage` (hồ sơ & đổi mật khẩu) & `LoyaltyPage` | Ổn; `PersonalInfoSection` đồng bộ `user` bằng `useEffect` + kiểm tra `isValidVnPhone`; `SecuritySection` cập nhật token và map lỗi 401; bảng `LoyaltyPage` có `overflow-x-auto` qua `Table` | `apps/web/src/pages/AccountPage.tsx:58-76, 273-288`, `apps/web/src/pages/LoyaltyPage.tsx:130`, `apps/web/src/components/ui/Table.tsx:5` |
| Tồn tại ảnh tĩnh của `HomePage` & `BrandLogo` | Ổn; toàn bộ 9 file `/images/*.webp` và các file logo trong `/brand/` đều có mặt trong `apps/web/public/` | `apps/web/public/images/*`, `apps/web/public/brand/*` |

---

## Giới hạn kiểm chứng

- Đánh giá thực hiện hoàn toàn bằng **đọc và phân tích mã nguồn tĩnh**; chưa chạy trình duyệt thực tế (Playwright/Chrome DevTools) để đo pixel tính toán thực tế hoặc kiểm tra visual regression với dữ liệu live.
- Chưa chạy test suite (`vitest`/`tsx`) hay build (`vite build`) trong phiên read-only này.
- Các trang quản trị (`apps/web/src/pages/admin/*`), nhân viên (`Employee*`, `components/staff/*`) và logic backend sâu nằm ngoài phạm vi chính của Pass 5 (chỉ đối chiếu schema/DTO API khi cần xác minh lỗi frontend).
