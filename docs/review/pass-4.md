# Pass 4 — Review Contract & State Management (FE ↔ BE)

- **Ngày thực hiện**: 13/12/2026
- **Phương pháp**: Review mã tĩnh toàn bộ tầng API client, types, auth/cart/wishlist context, hooks, routing/guards và utils của `apps/web/src/`, đối chiếu trực tiếp với route, middleware, DTO và service của `apps/api/src/`.
- **Trạng thái**: Hoàn tất — ghi nhận **1 P0**, **3 P1**, **5 P2** (tổng **9 findings**).

---

## [P0] Giỏ hàng bị hiển thị trống ngay sau khi đăng nhập/đăng ký khi guest có sản phẩm trong giỏ

- **Vị trí**:
  - `apps/web/src/cart/CartContext.tsx:38, 47-79`
  - `apps/web/src/pages/LoginPage.tsx:10, 23-26`
  - `apps/web/src/pages/RegisterPage.tsx:10, 29-35`
  - `apps/web/src/cart/guestCart.ts:168-182`
- **Vấn đề**:
  - `LoginPage` và `RegisterPage` lấy `mergeGuestCart` từ `useCart()` tại thời điểm người dùng chưa đăng nhập (`isCustomer === false`). Hàm `mergeGuestCart` này đóng gói (closure) bản `refresh` cũ, trong đó `if (!isCustomer) { setCartState(guestCart()); return; }` (`CartContext.tsx:48-51`).
  - Khi `login()` / `register()` hoàn tất (`AuthContext.tsx:66-78`), `setAuthToken(data.token)` chạy đồng bộ rồi `setUser(data.user)` lên lịch re-render React. Ngay dòng tiếp theo (`LoginPage.tsx:25`, `RegisterPage.tsx:35`), handler gọi bản `mergeGuestCart` **cũ** — gán `mergeRef.current = Promise1` và gửi `POST /api/cart/items` (thành công vì `accessToken` đã được set).
  - Trong lúc HTTP `POST /api/cart/items` đang chạy (~20–200ms), React commit `setUser(data.user)` làm `CartProvider` re-render với `isCustomer = true` và kích hoạt `useEffect` (`CartContext.tsx:70-79`). `useEffect` gọi bản `mergeGuestCart` **mới**, nhưng vì `mergeRef.current` đang khác `null` (`mergeRef.current ??= ...`), nó bám luôn vào `Promise1` và **không** tạo lệnh gọi `fetchCart()`.
  - Khi `mergeEntries` hoàn tất, `localStorage['drdo.guestCart']` bị xóa sạch (`guestCart.ts:181`), sau đó `.then(() => refresh())` của `Promise1` chạy bản `refresh` **cũ** (`isCustomer === false`) → gọi `setCartState(guestCart())` trả về giỏ guest **rỗng** (`{ id: 'guest', items: [], itemCount: 0, subtotal: 0 }`) và không bao giờ gọi `GET /api/cart`.
- **Kịch bản tái hiện**:
  1. Ở trạng thái chưa đăng nhập, thêm ít nhất 1 sản phẩm vào giỏ hàng (lưu trong `localStorage['drdo.guestCart']`).
  2. Vào `/login` hoặc `/register`, đăng nhập/đăng ký bằng tài khoản `customer`.
  3. Quan sát badge giỏ hàng trên header hoặc mở `/cart` / `/checkout` ngay sau khi chuyển trang.
- **Tác động**:
  - Dù sản phẩm đã được merge thành công lên server (và kể cả tài khoản trước đó đã có sản phẩm trong giỏ server), UI hiển thị `0` sản phẩm và màn hình `/cart` báo `"Giỏ hàng đang trống"` cho tới khi người dùng tải lại toàn trang (F5) hoặc tự gọi `refresh`.
- **Hướng sửa tối thiểu**:
  - Trong `CartContext.tsx`, bỏ kiểm tra `isCustomer` từ closure cũ bên trong `mergeGuestCart`, hoặc dùng `refreshRef` luôn trỏ tới bản `refresh` mới nhất (hoặc gọi trực tiếp `fetchCart()` sau `mergeEntries` khi đã có token + quyền `customer`), đồng thời để `LoginPage` / `RegisterPage` chờ `mergeGuestCart` đã phản ánh trạng thái customer mới (hoặc để `useEffect` thực hiện `fetchCart()` sau khi `mergeRef.current` hoàn tất).

---

## [P1] Race condition giữa `refreshSessionRequest` và `login()` / `register()` / `logout()` làm mất phiên vừa đăng nhập hoặc khôi phục token sau đăng xuất

- **Vị trí**:
  - `apps/web/src/auth/AuthContext.tsx:45-88`
  - `apps/web/src/api/client.ts:7-8, 72-111`
  - `apps/web/src/App.tsx:118-119`
- **Vấn đề**:
  - Không có bộ đếm thế hệ phiên (`authEpoch`) để hủy bỏ kết quả của `refreshSessionRequest()` nếu một thao tác `login()`, `register()` hoặc `logout()` xảy ra trong khi `POST /api/auth/refresh` đang in-flight:
    1. **Startup refresh đè `login()` / `register()`**: `/login` và `/register` không bị chặn khi `auth.status === 'loading'` (`App.tsx:118-119`). Nếu người dùng mở `/login` khi `POST /api/auth/refresh` lúc mount còn đang chờ (mạng chậm) và submit đăng nhập xong trước, `login()` set `accessToken` và `user` mới (`AuthContext.tsx:68-69`). Sau đó request `/auth/refresh` lúc mount trả về 401 (vì lúc mở trang chưa có cookie) → `client.ts:87` gọi `clearAuthToken()` và `AuthContext.tsx:55-56` gọi `clearAuthToken(); setUser(null);`, xóa trắng phiên vừa đăng nhập.
    2. **401 refresh đè `logout()`**: Nếu một API đang retry 401 và gọi `refreshSessionRequest()`, trong lúc chờ response người dùng bấm "Đăng xuất" (`AuthContext.tsx:80-88` gọi `clearAuthToken(); setUser(null)`), sau đó `/auth/refresh` cũ trả về 200 → `client.ts:100` gọi `setAuthToken(nextToken)`, khôi phục `accessToken` trong memory dù `AuthContext.user` là `null`. Lúc này `api/cart.ts` kiểm tra `getAuthToken()` sẽ nghĩ người dùng còn đăng nhập và gửi request lên `/api/cart` thay vì dùng guest cart.
- **Kịch bản tái hiện**:
  1. Giả lập độ trễ mạng 2–3 giây cho `POST /api/auth/refresh`, mở `/login` trực tiếp (chưa có cookie), nhập thông tin và bấm "Đăng nhập" ngay.
  2. `POST /api/auth/login` hoàn tất trước → chuyển trang, 1–2 giây sau `POST /api/auth/refresh` lúc mount trả 401 → người dùng lập tức bị đăng xuất.
- **Tác động**:
  - Mất phiên đăng nhập bất ngờ ngay sau khi login/register trên mạng chậm, hoặc rò rỉ `accessToken` trong memory sau khi đã logout làm lệch trạng thái giữa `AuthContext` và `api/cart.ts`.
- **Hướng sửa tối thiểu**:
  - Thêm biến `authEpoch` (tăng lên mỗi khi `setAuthToken` từ login/register hoặc `clearAuthToken` từ logout được gọi). `refreshSessionRequest` chụp `const epoch = authEpoch` trước `fetch` và chỉ gọi `setAuthToken` / `clearAuthToken` nếu `epoch === authEpoch`; tương tự `AuthContext.tsx` chỉ áp dụng kết quả startup refresh nếu chưa có thao tác login/register/logout nào xảy ra trong lúc chờ.

---

## [P1] `PATCH /auth/password` nằm trong `SKIP_REFRESH_PATHS` khiến đổi mật khẩu báo sai `"Mật khẩu hiện tại không đúng"` sau khi JWT hết hạn (15 phút)

- **Vị trí**:
  - FE: `apps/web/src/api/client.ts:58-66, 138`, `apps/web/src/pages/AccountPage.tsx:273-288`
  - BE: `apps/api/src/config/env.ts:34`, `apps/api/src/middleware/requireAuth.ts:19`, `apps/api/src/modules/auth/auth.routes.ts:105-113`, `apps/api/src/modules/auth/auth.service.ts:304-306`
- **Vấn đề**:
  - `PATCH /api/auth/password` là endpoint cần xác thực (`requireAuth`), và access token hết hạn sau `15m` (`env.ts:34`) trong khi refresh cookie còn hạn `30` ngày (`env.ts:35`).
  - Do `auth.service.ts:305` trả `401 UNAUTHORIZED` cho trường hợp nhập sai `currentPassword` (trùng HTTP status `401` với `requireAuth.ts:19` trả `401 INVALID_TOKEN` khi JWT hết hạn), FE đưa `'/auth/password'` vào `SKIP_REFRESH_PATHS` (`client.ts:63`).
  - Khi người dùng đang ở trang `/account` quá 15 phút rồi đổi mật khẩu, `requireAuth` trả `401 INVALID_TOKEN`. `apiRequest` bỏ qua bước refresh token, ném `ApiRequestError(401, ...)`, và `AccountPage.tsx:285` kiểm tra `err.status === 401` rồi hiển thị thông báo sai `"Mật khẩu hiện tại không đúng"`.
- **Kịch bản tái hiện**:
  1. Đăng nhập customer, mở `/account`, chờ access token hết hạn (>15 phút, refresh cookie vẫn còn hạn).
  2. Nhập đúng mật khẩu hiện tại + mật khẩu mới rồi bấm "Đổi mật khẩu".
  3. BE `requireAuth` trả `401 INVALID_TOKEN`; FE không refresh token mà hiển thị `"Mật khẩu hiện tại không đúng"`.
- **Tác động**:
  - Người dùng hợp lệ không thể đổi mật khẩu sau 15 phút hoạt động và nhận thông báo lỗi gây hiểu nhầm rằng mật khẩu hiện tại bị sai.
- **Hướng sửa tối thiểu**:
  - Ở BE (`auth.service.ts:305`), trả mã lỗi riêng khi sai mật khẩu hiện tại (ví dụ `new ApiError(400, 'INVALID_CURRENT_PASSWORD', 'Mật khẩu hiện tại không đúng')` hoặc `401` với code `INVALID_CURRENT_PASSWORD`).
  - Ở FE (`client.ts:63`, `AccountPage.tsx:285`), bỏ `'/auth/password'` khỏi `SKIP_REFRESH_PATHS` (hoặc chỉ refresh khi mã lỗi 401 là `INVALID_TOKEN` / `UNAUTHORIZED` từ middleware), và map thông báo theo `err.code === 'INVALID_CURRENT_PASSWORD'`.

---

## [P1] Rò rỉ/lệch state giữa tài khoản và khi logout trong `CartContext`, `WishlistContext` và `api/cart.ts`

- **Vị trí**:
  - `apps/web/src/wishlist/WishlistContext.tsx:34-52`
  - `apps/web/src/cart/CartContext.tsx:47-79`
  - `apps/web/src/api/cart.ts:6-50`
  - `apps/web/src/components/ProductReviews.tsx:142-145`
  - `apps/web/src/App.tsx:50, 118-119`
- **Vấn đề**:
  1. **Thiếu `user?.id` trong dependency array**: `WishlistContext.tsx:52` (`[authStatus, isCustomer, refresh]`), `CartContext.tsx:79` (`[authStatus, isCustomer, mergeGuestCart]`) và `ProductReviews.tsx:144` (`[productId, isCustomer]`) chỉ theo dõi boolean `isCustomer`, không theo dõi `user?.id`. Vì `/login` và `/register` không chặn người dùng đang đăng nhập (`App.tsx:118-119`), khi chuyển trực tiếp từ Customer A sang Customer B, `isCustomer` giữ nguyên `true` nên `WishlistProvider` không fetch lại và tiếp tục giữ danh sách yêu thích của Customer A trên phiên của Customer B.
  2. **Không hủy response in-flight khi logout / mất phiên**: Cả `CartContext.tsx:47-58` và `WishlistContext.tsx:34-41` không có cờ `cancelled` hoặc request counter trong `refresh()` / `useEffect`. Nếu `fetchCart()` hoặc `fetchWishlist()` của Customer A đang chạy và người dùng bấm đăng xuất (hoặc `onAuthSessionLost` kích hoạt), `useEffect` reset state về `guestCart()` / `null`, nhưng khi promise cũ resolve sẽ gọi `setCartState(dataA)` / `setItemsState(dataA)`, ghi đè dữ liệu cá nhân của Customer A ngược lại vào phiên đã đăng xuất.
  3. **Bất nhất predicate giữa `CartContext` (`isCustomer`) và `api/cart.ts` (`getAuthToken()`) với tài khoản staff**: Với `admin`/`employee`, `CartContext.tsx:72-75` nạp `guestCart()` từ `localStorage` vào state `cart`. Tuy nhiên route `/cart` (`App.tsx:50`) không chặn staff; nếu trước đó có sản phẩm guest trong `localStorage`, staff vào `/cart` thấy danh sách đó nhưng khi bấm tăng/giảm/xóa thì `api/cart.ts:39, 46` thấy `getAuthToken() !== null` và gọi `PATCH`/`DELETE /api/cart/items/:id` lên BE → bị trả `403 FORBIDDEN` (`cart.routes.ts:13`).
- **Kịch bản tái hiện**:
  - **Case 1**: Đăng nhập Customer A (có sản phẩm yêu thích) → gõ trực tiếp `/login` và đăng nhập Customer B → mở `/wishlist` vẫn thấy danh sách yêu thích của Customer A.
  - **Case 2**: Giả lập `/api/wishlist` chậm 2 giây, đăng nhập Customer A rồi bấm "Đăng xuất" ngay trước khi response về → sau khi response về, state `WishlistContext` vẫn chứa dữ liệu của Customer A dù đã logout.
  - **Case 3**: Ở trạng thái guest thêm 1 SP vào giỏ → đăng nhập `admin` → mở `/cart` → bấm nút `Xoá` hoặc `+` → nhận lỗi 403 `Không có quyền truy cập`.
- **Tác động**:
  - Lộ/lẫn dữ liệu wishlist/cart giữa các tài khoản trên cùng trình duyệt và phát sinh lỗi 403 trên `/cart` cho tài khoản nhân sự.
- **Hướng sửa tối thiểu**:
  - Thêm `user?.id` vào deps của `WishlistContext.tsx:52`, `CartContext.tsx:79`, `ProductReviews.tsx:144` và dùng request sequence ref (`requestIdRef`) để bỏ qua kết quả của request cũ nếu phiên/user đã đổi.
  - Với staff (`user && !isCustomer`), `CartContext` đặt `cart = null` thay vì nạp `guestCart()`, và `CartPage` hiển thị trạng thái không có quyền giống `CheckoutPage.tsx:278-287`.

---

## [P2] `apiRequest` / `refreshSessionRequest` tự động đăng xuất khi gặp lỗi mạng/5xx và gọi thừa `/auth/refresh` khi nhiều request 401 lệch nhịp

- **Vị trí**:
  - `apps/web/src/api/client.ts:86-105, 137-145, 190-198`
- **Vấn đề**:
  1. **Đăng xuất nhầm khi lỗi mạng/5xx**: Khi `POST /api/auth/refresh` trả lỗi tạm thời không phải 401/403 (ví dụ Nginx 502/503/504, 500, hoặc rớt mạng ngắn), `refreshSessionRequest` vẫn gọi `clearAuthToken()` và trả `null` (`client.ts:86-89, 102-104`). Sau đó `apiRequest` (`client.ts:142-144`) và `apiUpload` (`client.ts:195-197`) gọi `notifySessionLost()`, khiến `AuthContext` set `user = null` và đá người dùng khỏi phiên đang làm việc dù refresh cookie vẫn hợp lệ.
  2. **Gọi lặp `/auth/refresh` cho request cùng token cũ**: `apiRequest` (`client.ts:137-145`) và `apiUpload` (`client.ts:190-198`) không lưu `sentToken = getAuthToken()`. Khi hai request A và B cùng gửi bằng `TOKEN_OLD` đã hết hạn: nếu A nhận 401 và refresh xong (`accessToken = TOKEN_NEW`, `refreshInFlight = null`) trước khi B nhận 401, B sẽ kích hoạt thêm một vòng `POST /api/auth/refresh` (rotate refresh token thừa lần 2) thay vì retry thẳng bằng `TOKEN_NEW`.
- **Kịch bản tái hiện**:
  1. Chờ access token hết hạn 15 phút; làm gián đoạn mạng tạm thời (hoặc backend trả 502) đúng lúc người dùng thao tác gọi API → `POST /api/auth/refresh` lỗi 502/network → toàn bộ UI bị đăng xuất về trạng thái anonymous.
  2. Trang gọi đồng thời nhiều API sau 15 phút (ví dụ `AdminPromotionsPage` gọi 5 endpoint song song) với độ trễ phản hồi khác nhau → request về sau kích hoạt thêm lượt `POST /api/auth/refresh`.
- **Tác động**:
  - Người dùng (đặc biệt admin đang nhập form dài) bị mất phiên đột ngột khi gặp lỗi mạng/502 thoáng qua, và tăng rủi ro đụng refresh token rotation khi nhiều request 401 lệch nhịp.
- **Hướng sửa tối thiểu**:
  - Trong `refreshSessionRequest`, chỉ `clearAuthToken()` và đánh dấu session lost khi `response.status === 401 || response.status === 403` (hoặc payload 200 không hợp lệ); với lỗi mạng/5xx, ném lỗi hoặc trả trạng thái lỗi tạm thời mà không gọi `notifySessionLost()`.
  - Lưu `const sentToken = getAuthToken()` trước `send(sentToken)`; khi nhận 401, nếu `getAuthToken()` hiện tại khác `null` và khác `sentToken` thì retry ngay với token mới mà không gọi lại `refreshSessionRequest()`.

---

## [P2] `useAsync` không xóa `data` cũ khi `deps` thay đổi hoặc gặp lỗi, gây lộ dữ liệu/metadata của bản ghi trước

- **Vị trí**:
  - `apps/web/src/hooks/useAsync.ts:30-57`
  - `apps/web/src/pages/ProductDetailPage.tsx:44-63`
  - `apps/web/src/pages/admin/AdminProductFormPage.tsx:329-338` & `apps/web/src/App.tsx:101-102`
- **Vấn đề**:
  - Khi `deps` đổi (không phải `silentReload`) hoặc khi `loader()` reject, `useAsync` chỉ cập nhật `status` và `error` (`useAsync.ts:34-51`) mà **không gọi `setData(null)`**.
  - Hệ quả xác minh được:
    1. Trên `ProductDetailPage.tsx:47-63`: nếu người dùng xem sản phẩm A (`/products/sp-a`) rồi điều hướng tới slug không tồn tại (`/products/sp-404`), `product.status` là `'error'` nhưng `product.data` vẫn là sản phẩm A. Do đó `productData ? ... : product.status === 'error' ? 'Không tìm thấy sản phẩm — DRDO' : ...` luôn rơi vào nhánh đầu, giữ nguyên `<title>`, `og:title`, `og:image`, `canonical` của sản phẩm A trên trang 404.
    2. Trên `AdminProductFormPage.tsx:329-338`: hai route `products/new` và `products/:id/edit` (`App.tsx:101-102`) dùng chung component instance `<AdminProductFormPage />`. Khi đi từ sửa sản phẩm sang thêm mới (`id` đổi sang `undefined`), `product.data` chưa bị reset về `null` ngay và `useEffect` (`AdminProductFormPage.tsx:334-338`) không có nhánh `else setForm(EMPTY_FORM)`, khiến form thêm mới bị giữ lại dữ liệu/SKU của sản phẩm vừa sửa.
- **Kịch bản tái hiện**:
  1. Mở một sản phẩm hợp lệ `/products/<slug-hop-le>`, sau đó điều hướng client-side sang `/products/khong-ton-tai` → trang hiện 404 nhưng `document.title` và meta `og:*` vẫn mang tên/ảnh/canonical của sản phẩm trước.
  2. Trong admin, mở `/admin/products/:id/edit`, sau đó điều hướng sang `/admin/products/new` → các ô nhập vẫn giữ dữ liệu sản phẩm cũ.
- **Tác động**:
  - Sai SEO/metadata trên trang chi tiết sản phẩm lỗi và nguy cơ admin vô tình ghi đè/tạo nhầm sản phẩm với dữ liệu còn sót của sản phẩm trước.
- **Hướng sửa tối thiểu**:
  - Trong `useAsync.ts`, gọi `setData(null)` khi `!isSilent` (lúc `deps` đổi hoặc lỗi xảy ra, hoặc tách rõ reset khi `deps` đổi so với `reload()`).
  - Trong `AdminProductFormPage.tsx`, thêm nhánh `else if (!id) setForm(EMPTY_FORM)` (hoặc gắn `key={id ?? 'new'}`).

---

## [P2] `LoginPage` chỉ kiểm tra `from.startsWith('/')`, không chặn protocol-relative URL (`//...`)

- **Vị trí**:
  - `apps/web/src/pages/LoginPage.tsx:27-29`
  - (Đối chiếu mẫu đúng đã có ở BE: `apps/api/src/modules/banners/banner.service.ts:33`)
- **Vấn đề**:
  - `LoginPage.tsx:29` dùng `navigate(from && from.startsWith('/') ? from : home, { replace: true })`.
  - Chuỗi bắt đầu bằng `//` (ví dụ `/login?from=//evil.com`) vẫn thỏa `from.startsWith('/')`. Trong `react-router-dom@6.28.1`, `navigate('//evil.com', { replace: true })` truyền `//evil.com` xuống `window.history.replaceState`, khiến trình duyệt ném `DOMException: SecurityError` (cross-origin URL) làm kẹt/lỗi điều hướng sau khi đăng nhập thành công.
- **Kịch bản tái hiện**:
  1. Truy cập `/login?from=//evil.com`.
  2. Đăng nhập thành công → `handleSubmit` gọi `navigate('//evil.com', { replace: true })` → ném `SecurityError`, bắt vào khối `catch` ở `LoginPage.tsx:30-35` và hiển thị `"Không thể đăng nhập. Vui lòng thử lại."` dù tài khoản đã đăng nhập thành công.
- **Tác động**:
  - Hỏng luồng điều hướng sau đăng nhập với tham số `from` dạng `//...` và báo lỗi sai cho người dùng.
- **Hướng sửa tối thiểu**:
  - Đổi điều kiện thành `from && from.startsWith('/') && !from.startsWith('//')`.

---

## [P2] Lệch luật validate số điện thoại giữa FE (`validation.ts`, `RegisterPage`, `AddressForm`, `CheckoutPage`) và BE Zod DTO

- **Vị trí**:
  - FE: `apps/web/src/utils/validation.ts:1-16`, `apps/web/src/pages/RegisterPage.tsx:83-90`, `apps/web/src/components/AddressForm.tsx:94`, `apps/web/src/pages/CheckoutPage.tsx:394-400`
  - BE: `apps/api/src/modules/auth/auth.service.ts:18, 31-38`, `apps/api/src/modules/addresses/address.service.ts:11`, `apps/api/src/modules/orders/order.service.ts:65, 106-110`
- **Vấn đề**:
  1. **Lệch giữa `POST /auth/register` và `PATCH /auth/me`**: BE `registerSchema` (`auth.service.ts:18`) chỉ dùng `z.string().trim().max(20).optional()` (chấp nhận mọi chuỗi như `"123"` hay `"abc"`), và `RegisterPage.tsx:83-90` không gọi `isValidVnPhone` hay đặt `maxLength={20}`. Trong khi đó `PATCH /auth/me` (`auth.service.ts:31-38`) và `AccountPage.tsx:73` lại ép đúng `VN_PHONE_PATTERN`. Người dùng đăng ký với SĐT bất kỳ (vd `"123"`) sẽ thành công, nhưng khi vào `/account` chỉ muốn sửa **Họ tên** thì bị chặn không lưu được vì SĐT sẵn có không đạt `isValidVnPhone`.
  2. **Lệch giới hạn độ dài giữa `isValidVnPhone` và BE `vnPhone`**: `apps/web/src/utils/validation.ts:10-16` không kiểm tra `trimmed.length <= 20`, còn BE `auth.service.ts:35` kiểm tra `.max(20)`. Chuỗi có nhiều dấu cách/gạch như `"(+84) 985 - 835 - 566"` (21 ký tự sau trim) qua được `isValidVnPhone()` ở FE nhưng bị BE từ chối với HTTP 400.
  3. **Bỏ sót `isValidVnPhone` ở form địa chỉ/checkout**: Dù docstring `validation.ts:2` ghi *"shared by profile/address forms"*, cả `AddressForm.tsx:94` và `CheckoutPage.tsx:394-400` đều không gọi `isValidVnPhone` và không đặt `minLength={8}` / `maxLength={20}` để khớp BE (`address.service.ts:11`, `order.service.ts:65`).
- **Kịch bản tái hiện**:
  1. Đăng ký tài khoản tại `/register` với `phone = "12345"` → thành công (201).
  2. Vào `/account`, đổi `Họ tên`, không sửa `Số điện thoại`, bấm "Lưu thay đổi" → bị báo lỗi `"Số điện thoại không hợp lệ"`.
- **Tác động**:
  - Dữ liệu SĐT không nhất quán giữa đăng ký / hồ sơ / địa chỉ / đơn hàng, gây kẹt khi người dùng cập nhật hồ sơ hoặc lỗi 400 bất ngờ khi gửi lên BE.
- **Hướng sửa tối thiểu**:
  - Thêm kiểm tra `trimmed.length <= 20` vào `isValidVnPhone` (`validation.ts:15`).
  - Dùng chung `vnPhone` ở `registerSchema` (`auth.service.ts:18`) và áp dụng `isValidVnPhone` + `maxLength={20}` tại `RegisterPage.tsx`, `AddressForm.tsx`, `CheckoutPage.tsx` (hoặc đồng bộ quy tắc ở cả FE & BE).

---

## [P2] Xử lý thiếu biên ở utils (`vietqr.ts`, `labels.ts`, `format.ts`) và lệch kiểu `role` của `setAdminStaffRole`

- **Vị trí**:
  - `apps/web/src/utils/vietqr.ts:14-39` & `apps/api/src/modules/settings/settings.service.ts:64-65`
  - `apps/web/src/utils/labels.ts:30-38`
  - `apps/web/src/utils/format.ts:7-13`
  - `apps/web/src/api/admin.ts:272-280` & `apps/api/src/modules/admin/staff.service.ts:18, 28-31`
- **Vấn đề**:
  1. **`vietqr.ts`**:
     - Đường dẫn `https://img.vietqr.io/image/${encodedBank}-${encodedAccount}-${template}.png` (`vietqr.ts:39`) dùng dấu `-` làm dấu phân cách path, nhưng `encodeURIComponent` **không** mã hóa dấu `-`, đồng thời cả FE (`vietqr.ts:15-16`, `AdminSettingsPage.tsx:109-112`) và BE (`settings.service.ts:64-65`) đều không lọc khoảng trắng hoặc dấu `-` trong `bankCode` / `accountNumber`. Nếu admin nhập số tài khoản dạng `"0123-456-789"` hoặc `"0123 456 789"`, URL sinh ra sai cú pháp của `img.vietqr.io` làm ảnh QR luôn lỗi tải.
     - Ngoài ra dòng 22 (`Math.max(0, Math.round(params.amount))`) thiếu guard `Number.isFinite(params.amount)`: với `Infinity`, `amount > 0` vẫn đúng và sinh `?amount=Infinity`.
  2. **`labels.ts` & `format.ts`**:
     - `formatDateTime(iso)` (`labels.ts:30-38`) không kiểm tra `Number.isNaN(date.getTime())` → trả thẳng `"Invalid Date"` nếu nhận chuỗi ngày không hợp lệ.
     - `formatVnd(amount)` và `formatRating(rating)` (`format.ts:7-13`) không kiểm tra `Number.isFinite` → trả `"NaN ₫"` / `"NaN"` nếu dữ liệu lỗi.
  3. **`setAdminStaffRole` contract type**:
     - `apps/web/src/api/admin.ts:272-280` nhận `role: UserRole` (`'customer' | 'employee' | 'admin'`), trong khi BE `staffRoleSchema` (`staff.service.ts:18, 28-31`) chỉ chấp nhận `'admin' | 'employee'` (trả 400 nếu gửi `'customer'`).
- **Kịch bản tái hiện**:
  1. Trong `/admin/settings`, nhập `accountNumber = "0123-456-789"` → lưu thành công (200) → mở trang đơn hàng chuyển khoản → `buildVietQrUrl` tạo `.../VCB-0123-456-789-compact2.png` → ảnh QR lỗi `onError`.
  2. Gọi `formatDateTime('')` → trả `"Invalid Date"`.
- **Tác động**:
  - Admin cấu hình số tài khoản có dấu gạch/khoảng trắng làm khách không quét được mã VietQR; UI có thể hiển thị `"Invalid Date"` / `"NaN"` nếu gặp dữ liệu xấu; type `setAdminStaffRole` lỏng hơn contract BE.
- **Hướng sửa tối thiểu**:
  - Trong `vietqr.ts`: chuẩn hóa `accountNumber = params.accountNumber.replace(/[\s-]/g, '')` (và tương tự cho `bankCode`), kiểm tra `Number.isFinite(params.amount)` trước khi gắn `amount`.
  - Trong `labels.ts` / `format.ts`: thêm guard `Number.isNaN(date.getTime())` (trả `'—'`) và `Number.isFinite` (fallback `0`).
  - Trong `apps/web/src/api/admin.ts:274`: thu hẹp kiểu `role: 'admin' | 'employee'` cho khớp `createAdminStaff` và BE `STAFF_ROLES`.

---

## Các hạng mục đã đối chiếu ổn

| Hạng mục | Bằng chứng FE ↔ BE | Kết quả |
| --- | --- | --- |
| Prefix `/api`, HTTP methods & routes cho toàn bộ 15 file `apps/web/src/api/*` | `apps/api/src/app.ts:67-95` đối chiếu toàn bộ `addresses.ts`, `admin.ts`, `auth.ts`, `banners.ts`, `cart.ts`, `catalog.ts`, `employee.ts`, `loyalty.ts`, `orders.ts`, `promotions.ts`, `reviews.ts`, `settings.ts`, `staffOrders.ts`, `wishlist.ts` | Khớp đường dẫn, HTTP method và mount prefix (`/api`, `/api/employee`, `/api/admin`) |
| Response DTO shapes & enums (`OrderStatus`, `PaymentStatus`, `PaymentMethod`, `InventoryState`, `ReviewStatus`, `LoyaltyEntryKind`, `DiscountType`, `UserRole`, `UserStatus`) | `apps/web/src/types/*.ts` và `apps/web/src/utils/labels.ts:4-28` ↔ `apps/api/src/models/*.ts` & `*.dto.ts` | Khớp 100% tên field, nullable, enum values và mapping nhãn tiếng Việt |
| Multipart `FormData` upload (ảnh sản phẩm & banner) | `apps/web/src/api/admin.ts:125-154` (`images`, `alt`, `image`), `apps/web/src/api/banners.ts:23-65` (`image`) ↔ `apps/api/src/modules/admin/uploads.middleware.ts:57-60`, `admin.routes.ts:110-133`, `banner.routes.ts:49-63` | Khớp field name, method (`POST`/`PATCH`), không tự đặt `Content-Type` để browser tự sinh boundary |
| Xử lý response không phải JSON (HTML 413/502/504) & 429 rate-limit & 204 | `apps/web/src/api/client.ts:147-161, 200-212` ↔ `apps/api/src/middleware/errorHandler.ts:5-24`, `rateLimit.ts:21-28` | `response.json().catch(() => null)` không crash khi gặp HTML; 429 dùng đúng `{ error: { code, message } }`; BE không có route nào trả 204 rỗng |
| Chống vòng lặp vô hạn 401 trên `/auth/login`, `/auth/register`, `/auth/refresh`, `/auth/logout` | `apps/web/src/api/client.ts:58-66, 72-111, 138` | `refreshSessionRequest` gọi trực tiếp `fetch` không qua `apiRequest`; các path auth công khai nằm trong `SKIP_REFRESH_PATHS`; mỗi request chỉ retry tối đa 1 lần |
| Guard `RequireAuth` / `RequireRole` & vòng lặp redirect | `apps/web/src/components/RequireAuth.tsx:21-57`, `apps/web/src/App.tsx:53-122` | Chờ `status === 'loading'` trước khi redirect; `/login` không bị bọc guard nên không redirect loop; sai role hiển thị trạng thái cấm truy cập tại chỗ; lưu `pathname + search` vào `?from=` |
| `useAsync` chống race condition khi `deps` đổi nhanh & setState sau unmount | `apps/web/src/hooks/useAsync.ts:30-56` | Dùng biến cục bộ `let active = true` và cleanup `active = false`, ngăn response cũ ghi đè response mới hoặc setState sau unmount |
| `clipboard.ts` & `useDocumentMeta.ts` | `apps/web/src/utils/clipboard.ts:1-27`, `apps/web/src/hooks/useDocumentMeta.ts:1-66` | `copyText` có fallback `execCommand('copy')` và dọn `textarea` trong `finally`; `useDocumentMeta` upsert đúng meta/canonical URL tuyệt đối |
| `orders/preview` & `orders` (guest vs customer) | `apps/web/src/api/orders.ts:11-52`, `apps/web/src/pages/CheckoutPage.tsx:201-221` ↔ `apps/api/src/modules/orders/order.routes.ts:33-96`, `order.service.ts:79-118, 546-656` | Khớp payload, `optionalAuth` + `requireGuestOrCustomer`, và cấu trúc `OrderPreview` / `OrderDetail` |

---

## Giới hạn kiểm chứng

- Đây là phiên **review mã tĩnh** (read-only), không khởi chạy API/MongoDB/trình duyệt hay thực thi bộ test E2E để đo thời điểm race condition thực tế.
- Các lỗi race condition (P0 ở `CartContext`, P1 ở `AuthContext`/`client.ts`, P1 ở `CartContext`/`WishlistContext`) được suy luận và xác minh bằng cách lần theo luồng thực thi đồng bộ/bất đồng bộ (microtask, React 18 batching, HTTP round-trip) trực tiếp trên mã nguồn hiện tại.
- Không review sâu giao diện/CSS hoặc các trang UI ngoài phạm vi hợp đồng API và quản lý state được yêu cầu (chỉ đọc bổ sung các page gọi trực tiếp vào API/Context/Utils để xác minh tác động thực tế).
