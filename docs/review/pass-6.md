# Pass 6 — Review Frontend Admin, Employee Portal & UI Kit

- **Ngày thực hiện**: 13/12/2026
- **Phương pháp**: Review mã tĩnh (đọc trực tiếp toàn bộ 17 trang `apps/web/src/pages/admin/*`, 3 trang `apps/web/src/pages/Employee*.tsx`, 3 component dùng chung `apps/web/src/components/staff/*`, toàn bộ UI Kit `apps/web/src/components/ui/*`, đối chiếu với API client `apps/web/src/api/*`, `App.tsx`, `Layout.tsx`, `styles/sections.css` và các service/DTO backend tương ứng).
- **Trạng thái**: Hoàn tất (0 `P0`, 4 `P1`, 8 `P2`).

---

## [P1] `Drawer` cướp focus về nút đóng (`×`) sau mỗi lần gõ phím / cập nhật state

- **Vị trí**: `apps/web/src/components/ui/Drawer.tsx:15-50` (caller bị ảnh hưởng trực tiếp: `apps/web/src/pages/ProductListPage.tsx:431-436`, `apps/web/src/components/Layout.tsx:347`)
- **Vấn đề**: `useEffect` quản lý focus trap trong `Drawer.tsx:50` đưa trực tiếp `onClose` vào dependency array (`[open, onClose]`), khác với `Dialog.tsx:25-26, 61` (đã dùng `onCloseRef`). Khi component cha truyền inline arrow function `onClose={() => setFiltersOpen(false)}`, mỗi lần component cha re-render đều tạo reference `onClose` mới làm `useEffect` chạy lại: cleanup gọi `previousFocus?.focus?.()` rồi thân effect gọi `getFocusable()?.[0]?.focus()`, kéo focus về nút đóng `×` ở đầu ngăn kéo.
- **Kịch bản tái hiện**:
  1. Mở `/products` ở viewport mobile và bấm nút "Bộ lọc" để mở `Drawer` (`ProductListPage.tsx:431-465`).
  2. Focus vào ô nhập "Giá tối thiểu" hoặc "Giá tối đa" trong `FilterFields` và gõ 1 chữ số (ví dụ `1`).
  3. `setDraftFilters(...)` làm `ProductListPage` re-render -> tạo `onClose` mới -> `Drawer` chạy lại `useEffect` -> con trỏ lập tức bị đẩy khỏi ô nhập liệu lên nút đóng `×`.
- **Tác động**: Người dùng trên mobile không thể gõ liên tục giá lọc (phải click lại ô input sau từng ký tự) và bị nhảy focus/cuộn lên đầu ngăn kéo mỗi khi tick checkbox bộ lọc.
- **Hướng sửa tối thiểu**: Lưu `onClose` qua `useRef` (`onCloseRef.current = onClose`) giống `Dialog.tsx:25-26`, gọi `onCloseRef.current()` trong `handleKeyDown` và rút dependency array về `[open]`.

---

## [P1] `AdminProductFormPage` xóa sạch dữ liệu chưa lưu khi thao tác ảnh và không reset form khi chuyển từ sửa sang tạo mới

- **Vị trí**: `apps/web/src/pages/admin/AdminProductFormPage.tsx:319-338`, `apps/web/src/pages/admin/AdminProductFormPage.tsx:455-461`, `apps/web/src/pages/admin/AdminProductFormPage.tsx:807`
- **Vấn đề**:
  1. `<ProductImages product={product.data} onChanged={product.reload} />` (dòng 807) gọi `product.reload()` mỗi khi tải lên, thay thế hoặc xóa ảnh. `product.reload()` đưa `product.status` về `'loading'` (tạm unmount cả form và `ProductImages` do early return ở dòng 455), sau đó nhận object `product.data` mới khiến `useEffect([product.data])` (dòng 334–338) chạy `setForm(toFormState(product.data))`, ghi đè toàn bộ thay đổi chưa lưu trong form.
  2. Trong cùng `useEffect` (dòng 334–338), nếu điều hướng từ `/admin/products/:id/edit` sang `/admin/products/new` mà component không unmount (cả 2 route cùng mount `<AdminProductFormPage />` tại `App.tsx:101-102`), `product.data` chuyển thành `null` nên `if (product.data)` bỏ qua, giữ nguyên toàn bộ dữ liệu sản phẩm cũ (kèm `variant.id`) và `formError`/`variantError` trên form tạo mới.
- **Kịch bản tái hiện**:
  1. Mở `/admin/products/:id/edit`, sửa mô tả, giá bán và thêm 1 biến thể mới (chưa bấm "Lưu thay đổi").
  2. Cuộn xuống mục "Ảnh sản phẩm" và tải thêm 1 ảnh mới (hoặc xóa/thay thế 1 ảnh).
  3. Sau khi upload xong, toàn bộ trang nháy trạng thái "Đang tải sản phẩm…" và mọi chỉnh sửa trong form ở bước 1 bị xóa sạch, quay về dữ liệu cũ từ server.
- **Tác động**: Mất công sức nhập liệu của quản trị viên trên màn hình CRUD quan trọng nhất; nguy cơ giữ nhầm state sản phẩm cũ khi chuyển giữa edit/new hoặc giữa 2 sản phẩm.
- **Hướng sửa tối thiểu**:
  - Cho `ProductImages` nhận callback cập nhật riêng danh sách ảnh (từ response trả về của `uploadAdminProductImages` / `replaceAdminProductImage` / `deleteAdminProductImage`) hoặc chỉ đồng bộ `setForm(toFormState(product.data))` khi `product.data.id` thay đổi (hoặc ngay sau khi submit form thành công), tránh ghi đè form khi chỉ thay đổi ảnh.
  - Thêm nhánh reset `setForm(createEmptyForm())`, `setFormError(null)`, `setVariantError(null)` khi `!id` (hoặc gắn `key={id ?? 'new'}`).

---

## [P1] `Dialog` thiếu giới hạn chiều cao và cuộn dọc, gây cắt mất nội dung và nút đóng trên màn hình nhỏ

- **Vị trí**: `apps/web/src/components/ui/Dialog.tsx:66-79` (ảnh hưởng trực tiếp `apps/web/src/pages/admin/AdminCouponsPage.tsx:460-518`)
- **Vấn đề**: Backdrop của `Dialog` dùng `fixed inset-0 z-50 flex items-center justify-center bg-forest-deep/45 p-4` (không có `overflow-y-auto`) và panel `role="dialog"` dùng `w-full ${maxWidthClassName} ... p-6` (không có `max-h-[90vh] flex flex-col` hay vùng cuộn cho `children`). Trong khi `AdminPromotionsPage.tsx:470` tự bọc `max-h-[68vh] overflow-y-auto`, dialog "Lượt dùng mã" ở `AdminCouponsPage.tsx:460-518` render bảng 10 dòng kèm `<Pagination>` trực tiếp bên trong `Dialog` mà không có container cuộn.
- **Kịch bản tái hiện**:
  1. Vào `/admin/coupons`, bấm "Lượt dùng" của một mã đã có từ 6–10 lượt sử dụng trên màn hình laptop (720p/768p) hoặc mobile.
  2. Chiều cao dialog vượt quá chiều cao viewport; do flex `items-center` không có overflow, cả phần đầu (tiêu đề + nút đóng `×`) lẫn phần chân (phân trang + nút "Đóng") bị tràn ra ngoài màn hình và không thể cuộn tới.
- **Tác động**: Không thể xem hết danh sách lượt dùng mã, không bấm được nút phân trang hoặc nút đóng bằng chuột/chạm (chỉ thoát được bằng phím Escape hoặc click vùng backdrop còn hở).
- **Hướng sửa tối thiểu**: Giới hạn chiều cao panel trong `Dialog.tsx:78` bằng `max-h-[90vh] flex flex-col` và cho phần thân `{children}` (`Dialog.tsx:102`) có `min-h-0 flex-1 overflow-y-auto`.

---

## [P1] Xóa hoặc đổi trạng thái bản ghi cuối cùng ở trang `page > 1` làm kẹt ở trạng thái rỗng không có phân trang để quay lại

- **Vị trí**:
  - `apps/web/src/pages/admin/AdminProductsPage.tsx:141-229`
  - `apps/web/src/pages/admin/AdminCouponsPage.tsx:239-314`
  - `apps/web/src/pages/admin/AdminPromotionsPage.tsx:376-455`
  - `apps/web/src/pages/admin/AdminBannersPage.tsx:307-396`
  - `apps/web/src/pages/admin/AdminCustomersPage.tsx:173-243`
- **Vấn đề**: Backend `buildPageMeta` (`apps/api/src/utils/pagination.ts:29-38`) khi truy vấn `page = 2` nhưng tổng số bản ghi còn lại chỉ đủ 1 trang (`total = 12, limit = 12`) sẽ trả về `items: []` với `meta: { page: 2, totalPages: 1 }`. Khác với `StaffReviewsPage.tsx:60-64` (có `useEffect` tự lùi `page` về `Math.max(1, totalPages)`), cả 5 trang quản trị trên đều rẽ sang `<StateBlock title="Không có / Chưa có ..." />` khi `items.length === 0` và ẩn hoàn toàn `<Pagination>`.
- **Kịch bản tái hiện**:
  1. Ở `/admin/products` (hoặc `/admin/coupons`, `/admin/promotions`, `/admin/banners` hoặc `/admin/customers` lọc `status=active`), chuyển sang trang 2 khi trang 2 chỉ còn đúng 1 bản ghi.
  2. Xóa bản ghi đó (hoặc tắt/khóa bản ghi khi đang lọc theo `active`).
  3. Danh sách tải lại với `page = 2` -> API trả mảng rỗng -> giao diện hiển thị "Không có sản phẩm / Chưa có mã..." và biến mất thanh phân trang.
- **Tác động**: Quản trị viên bị kẹt trên trang rỗng và hiểu nhầm dữ liệu đã mất hết; phải đổi bộ lọc qua lại hoặc tải lại toàn bộ trang mới quay về được trang 1.
- **Hướng sửa tối thiểu**: Bổ sung `useEffect` tự điều chỉnh `page` khi `status === 'success' && data.items.length === 0 && page > 1` -> `setPage(Math.max(1, data.meta.totalPages))` (tương tự `StaffReviewsPage.tsx:60-64`).

---

## [P2] Lỗi xóa sản phẩm trên `AdminProductsPage` bị che phía sau modal xác nhận

- **Vị trí**: `apps/web/src/pages/admin/AdminProductsPage.tsx:67-80`, `apps/web/src/pages/admin/AdminProductsPage.tsx:123-130`, `apps/web/src/pages/admin/AdminProductsPage.tsx:232-267`
- **Vấn đề**: Khi `deleteAdminProduct` trả lỗi trong `confirmDelete()`, khối `catch` gọi `setActionError(...)` nhưng không đóng `Dialog` (`deleteTarget` vẫn khác `null`), không gọi `showToast`, và nội dung `<Dialog>` (dòng 264–266) không render `actionError`. Thông báo lỗi chỉ nằm ở dòng 123 bên dưới lớp phủ backdrop `z-50`.
- **Kịch bản tái hiện**:
  1. Mở `/admin/products`, bấm "Xóa" một sản phẩm rồi bấm "Xóa sản phẩm" trong dialog trong điều kiện lỗi mạng hoặc sản phẩm vừa bị xóa ở tab khác (409 `PRODUCT_DELETED`).
  2. Nút chuyển "Đang xóa…" rồi quay lại "Xóa sản phẩm", dialog vẫn mở nguyên nhưng không hiện bất kỳ thông báo lỗi nào bên trong dialog.
- **Tác động**: Người dùng tưởng nút xóa bị treo/không phản hồi và bấm lặp lại nhiều lần.
- **Hướng sửa tối thiểu**: Tách state `deleteError` (hoặc hiển thị `actionError`) trực tiếp bên trong `Dialog` xác nhận xóa (tương tự `AdminTaxonomyPage.tsx:411-415`) và reset lỗi khi đóng/mở dialog.

---

## [P2] `AdminBannersPage` giữ nguyên giá trị file input DOM khi chuyển banner và không đóng form nếu banner đang sửa bị xóa

- **Vị trí**: `apps/web/src/pages/admin/AdminBannersPage.tsx:115-129`, `apps/web/src/pages/admin/AdminBannersPage.tsx:201-252`, `apps/web/src/pages/admin/AdminBannersPage.tsx:413-421`
- **Vấn đề**:
  1. `<Input id="banner-image" type="file" />` (dòng 246–252) là uncontrolled DOM input nằm trong form không có `key` và không reset `input.value = ''`. Khi `formOpen` đang `true`, bấm trực tiếp "Sửa" banner khác hoặc "Thêm banner" chỉ gọi `setImage(null)` mà không xóa file đang hiển thị trong input DOM.
  2. Khi đang mở form sửa Banner A mà bấm "Xóa" Banner A ở bảng phía dưới (dòng 415–420), `editing` không được đóng/reset (khác với `AdminTaxonomyPage.tsx:208-210`).
- **Kịch bản tái hiện**:
  1. Bấm "Sửa" Banner A, chọn file `hero.jpg` (chưa bấm lưu).
  2. Bấm "Thêm banner" (khi form vẫn đang mở): input file vẫn hiển thị `hero.jpg`, nhưng state `image` đã là `null`. Bấm "Lưu banner" -> báo lỗi `"Vui lòng chọn ảnh banner"`; nếu mở file picker chọn lại đúng `hero.jpg`, sự kiện `onChange` không chạy vì giá trị DOM không đổi.
  3. Hoặc đang sửa Banner A rồi bấm xóa Banner A -> bấm "Lưu banner" nhận lỗi 409 `BANNER_DELETED`.
- **Tác động**: Gây hiểu nhầm đã chọn ảnh và không thể chọn lại đúng tệp ảnh vừa chọn; có thể submit chỉnh sửa lên banner đã xóa.
- **Hướng sửa tối thiểu**: Gắn `key={editing?.id ?? 'create'}` lên `<form>` (hoặc giữ `ref` để gán `fileInputRef.current.value = ''` trong `openCreate`/`openEdit`), và đóng form (`if (editing?.id === id) { setFormOpen(false); setEditing(null); }`) sau khi xóa thành công.

---

## [P2] `AdminPromotionsPage` hiển thị cả sản phẩm, danh mục và thương hiệu đã xóa mềm trong bộ chọn phạm vi

- **Vị trí**: `apps/web/src/pages/admin/AdminPromotionsPage.tsx:51-61`, `apps/web/src/pages/admin/AdminPromotionsPage.tsx:172-181`, `apps/web/src/pages/admin/AdminPromotionsPage.tsx:625-770` (đối chiếu `apps/api/src/modules/admin/products.service.ts:143-152`, `apps/api/src/modules/admin/taxonomy.service.ts:124-132`)
- **Vấn đề**: `fetchAllAdminProducts` gọi `fetchAdminProducts({ page, limit: 48 })` (mặc định `status: 'all'`, phía API `products.service.ts:143-152` không lọc `isDeleted: false`), đồng thời `fetchAdminCategories()` và `fetchAdminBrands()` (`taxonomy.service.ts:125,130`) cũng trả cả bản ghi `isDeleted: true`. `AdminPromotionsPage` render thẳng toàn bộ danh sách này thành checkbox mà không lọc `!item.isDeleted` hay gắn nhãn phân biệt.
- **Kịch bản tái hiện**:
  1. Xóa mềm một sản phẩm, danh mục hoặc thương hiệu.
  2. Vào `/admin/promotions` -> bấm "Thêm chương trình".
  3. Các sản phẩm (kèm SKU hậu tố `--del-<timestamp>`), danh mục và thương hiệu đã xóa vẫn xuất hiện như các tùy chọn bình thường trong phần "Danh mục / Thương hiệu / Sản phẩm áp dụng".
- **Tác động**: Quản trị viên dễ chọn nhầm mục đã xóa vào phạm vi chương trình khuyến mãi mới khiến mã không áp dụng được cho sản phẩm đang bán.
- **Hướng sửa tối thiểu**: Lọc `.filter((item) => !item.isDeleted)` trước khi hiển thị danh sách chọn (các ID đã xóa nhưng đang được khuyến mãi cũ tham chiếu vẫn được giữ nguyên qua cơ chế `missingProductIds` / `missingCategoryIds` / `missingBrandIds` sẵn có ở dòng 197–210).

---

## [P2] Ảnh riêng của biến thể bị hiển thị sai thành "Dùng ảnh chính" sau khi ảnh sản phẩm bị xóa hoặc thay thế

- **Vị trí**: `apps/web/src/pages/admin/AdminProductFormPage.tsx:695-707` (đối chiếu `apps/api/src/modules/admin/products.service.ts:582-585`, `610-615`)
- **Vấn đề**: Khi một biến thể gán `variant.imageUrl` vào ảnh X, nếu quản trị viên xóa hoặc thay thế ảnh X (backend tạo tên file `.webp` mới và xóa file cũ nhưng không cập nhật `variants[*].imageUrl`), thì `variant.imageUrl` không còn nằm trong mảng `uploadedImages`. `<Select value={variant.imageUrl}>` ở dòng 696–707 không có `<option>` khớp nên trình duyệt hiển thị sai nhãn option đầu tiên `"— Dùng ảnh chính sản phẩm —"` (`value=""`), trong khi state React vẫn giữ URL ảnh đã xóa.
- **Kịch bản tái hiện**:
  1. Gán "Ảnh #2" làm ảnh riêng cho Biến thể #1 và lưu sản phẩm.
  2. Xóa hoặc thay thế "Ảnh #2" trong mục "Ảnh sản phẩm".
  3. Quan sát dropdown ảnh của Biến thể #1: giao diện hiện `"— Dùng ảnh chính sản phẩm —"`, nhưng nếu bấm "Lưu thay đổi" mà không đổi dropdown sang mục khác rồi chọn lại, URL 404 cũ vẫn được gửi lên và lưu giữ trong DB.
- **Tác động**: Biến thể hiển thị ảnh lỗi (404) trên storefront trong khi giao diện Admin lại báo đang dùng ảnh chính.
- **Hướng sửa tối thiểu**: Thêm `<option>` fallback khi `variant.imageUrl` không nằm trong `uploadedImages` (tương tự cách xử lý danh mục/thương hiệu ngừng dùng ở dòng 540–544) để quản trị viên nhận biết và chọn lại, hoặc đồng bộ xóa/cập nhật `variants[*].imageUrl` khi xóa/thay ảnh ở backend.

---

## [P2] `Dialog` chụp danh sách focusable 1 lần duy nhất khi mở và không lọc `:not(:disabled)`, gây hỏng Tab focus trap

- **Vị trí**: `apps/web/src/components/ui/Dialog.tsx:31-54`
- **Vấn đề**: `Dialog.tsx:32-34` query `panel.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')` đúng 1 lần khi `open` chuyển sang `true` và không loại `:not(:disabled)` (khác với `Drawer.tsx:19-32`). Khi nội dung bên trong dialog thay đổi sau khi mở, `first`/`last` bị lệch khỏi DOM thực tế.
- **Kịch bản tái hiện**:
  1. Mở dialog "Lượt dùng mã" (`AdminCouponsPage.tsx:460-518`): lúc mới mở chỉ đang loading nên `focusable` chỉ có nút `×` và nút "Đóng"; sau khi dữ liệu tải xong và render nút phân trang, nhấn `Tab`/`Shift+Tab` không vòng qua đúng phần tử đầu/cuối.
  2. Hoặc trong dialog tạo khuyến mãi (`AdminPromotionsPage.tsx:514-524`), chuyển loại giảm giá ẩn/hiện ô `#promo-max` hoặc trong lúc submit các nút bị `disabled`, `Tab` trap vẫn tham chiếu phần tử cũ/đã vô hiệu hóa.
- **Tác động**: Hỏng điều hướng bàn phím (accessibility) trong các dialog có nội dung bất đồng bộ hoặc trường động.
- **Hướng sửa tối thiểu**: Chuyển sang hàm `getFocusable()` lọc `:not(:disabled)` và gọi lại bên trong `handleKeyDown` mỗi khi nhấn `Tab` (giống `Drawer.tsx:19-32`).

---

## [P2] Sidebar cố định của `AdminLayout` thiếu `max-height` và cuộn độc lập trên desktop, làm khuất các mục menu cuối

- **Vị trí**: `apps/web/src/pages/admin/AdminLayout.tsx:25-28` (đối chiếu `apps/web/src/styles/sections.css:3364-3375`)
- **Vấn đề**: Trên desktop (`lg:`), `<nav>` dùng `lg:sticky lg:top-[88px] lg:flex-col` nhưng không có `lg:max-h-[calc(100vh-104px)] lg:overflow-y-auto`. Tổng chiều cao sidebar gồm `AdminBrandLockup` (~140px) + 14 `NavLink` (~588px) + padding (~24px) ≈ 752px; cộng thêm `top: 88px` thì đáy menu ở ~840px.
- **Kịch bản tái hiện**:
  1. Mở bất kỳ trang Admin nào có nội dung dài (ví dụ `/admin/products` hoặc `/admin/products/:id/edit`) trên màn hình laptop phổ biến (1366×768, 1280×720 hoặc MacBook 13" có viewport height ~650–780px).
  2. Các mục cuối cùng của sidebar (`Cài đặt`, `Nhật ký kiểm toán`, `Nhân sự`) nằm dưới mép dưới viewport và không thể cuộn riêng trong sidebar để bấm nếu chưa cuộn hết xuống tận cuối trang chính.
- **Tác động**: Cản trở thao tác chuyển nhanh sang các trang quản trị cuối danh sách trên màn hình laptop.
- **Hướng sửa tối thiểu**: Thêm `lg:max-h-[calc(100vh-104px)] lg:overflow-y-auto` vào `<nav>` ở `AdminLayout.tsx:26`.

---

## [P2] [ĐÃ SỬA · 13/12/2026] Các bảng trên `AdminDashboardPage` không có wrapper cuộn ngang, gây tràn layout trên mobile

> **Trạng thái xử lý**: **DONE** (UI-02, xem `docs/review/sprint-status.md`). Đã bọc cả 3 `<table className="admin-table">` trong `AdminDashboardPage.tsx` bằng `<div className="w-full overflow-x-auto">` và xác minh `overflowPx = 0` trên Mobile `390×844` bằng Playwright.

- **Vị trí**: `apps/web/src/pages/admin/AdminDashboardPage.tsx:74-93`, `101-126`, `135-156` (đối chiếu `apps/web/src/styles/sections.css:1956-1962`, `2903-2911`)
- **Vấn đề**: Trong khi tất cả các trang Admin khác dùng UI Kit `<Table>` (có sẵn `<div className="w-full overflow-x-auto">` tại `Table.tsx:5`), `AdminDashboardPage` render trực tiếp 3 `<table className="admin-table">` bên trong `<section className="checkout-panel">` không có `overflow-x: auto`.
- **Kịch bản tái hiện**:
  1. Mở `/admin` trên màn hình mobile (360–390px) khi có dữ liệu trong mục "Biến thể sắp hết hàng" (5 cột: Sản phẩm, Biến thể, SKU, Tồn khả dụng, Ngưỡng) hoặc "Sản phẩm sắp hết hàng" (4 cột).
  2. Bảng tràn vượt khỏi khung `.checkout-panel` hoặc đẩy toàn bộ trang sinh thanh cuộn ngang.
- **Tác động**: Vỡ bố cục bảng và khó đọc dữ liệu cảnh báo tồn kho trên thiết bị di động.
- **Hướng sửa tối thiểu**: Bọc các bảng trên `AdminDashboardPage` bằng `<div className="overflow-x-auto">` hoặc chuyển sang dùng UI Kit `<Table>`.

---

## [P2] Rò rỉ thông báo lỗi khi đóng dialog và thiếu khóa chống double-submit / race condition ở một số thao tác nhanh

- **Vị trí**:
  - Lỗi rò rỉ khi đóng dialog: `apps/web/src/pages/admin/AdminCustomersPage.tsx:155, 248-250, 283`; `apps/web/src/pages/admin/AdminCustomerDetailPage.tsx:63, 181, 376, 408`; `apps/web/src/pages/admin/AdminTaxonomyPage.tsx:196-200, 214-216`
  - Thiếu khóa thao tác đồng thời: `apps/web/src/pages/admin/AdminProductsPage.tsx:57-65, 199-209`; `apps/web/src/pages/admin/AdminBannersPage.tsx:131-139, 366-376`; `apps/web/src/pages/admin/AdminStaffPage.tsx:95-103, 251-261`; `apps/web/src/components/staff/StaffReviewsPage.tsx:50, 66-82, 208-241`
- **Vấn đề**:
  1. Ở `AdminCustomersPage` và `AdminCustomerDetailPage`, `actionError` dùng chung cho cả dialog khóa/mở khóa và banner lỗi trên trang chính (`actionError && !targetCustomer` / `actionError && !statusDialogOpen`). Khi API trong dialog lỗi rồi người dùng bấm "Hủy" hoặc Escape, `actionError` không bị xóa nên nhảy ra hiện thành lỗi của trang chính (ở trang chi tiết khách hàng, lỗi khóa tài khoản hiện ngay phía trên khu vực Điểm thưởng). Tương tự ở `AdminTaxonomyPage.tsx:214-216`, lỗi xóa (`CATEGORY_IN_USE`) bị ghi vào cả `error` của form thêm/sửa nhưng `closeDeleteDialog()` không xóa `error`.
  2. Các nút bật/tắt trạng thái trên `AdminProductsPage` (`Ngừng bán`/`Bán lại`), `AdminBannersPage` (`Ẩn`/`Hiển thị`) và dropdown đổi vai trò trên `AdminStaffPage` không có trạng thái `disabled` khi request đang chạy. Trên `StaffReviewsPage`, state đơn `busyId` chỉ disable đúng dòng đang khớp `busyId === review.id`: nếu staff bấm duyệt Review A rồi bấm tiếp Review B khi A chưa xong, `busyId` bị ghi đè sang B và khi A hoàn tất trước (`finally { setBusyId(null) }`), các nút của Review B bị mở khóa sớm khi request của B vẫn đang chạy.
- **Kịch bản tái hiện**:
  1. Tại `/admin/customers/:id`, mở dialog "Khóa tài khoản", tạo lỗi mạng khi xác nhận -> bấm "Hủy" -> banner lỗi xuất hiện trên trang chi tiết phía trên mục Điểm thưởng.
  2. Tại `/admin/products` hoặc `/admin/banners`, click đúp nhanh vào nút "Ngừng bán" / "Ẩn" -> gửi 2 request `PATCH` trùng lặp với cùng payload.
  3. Tại `/employee/reviews` hoặc `/admin/reviews`, bấm "Duyệt" dòng 1 rồi bấm ngay "Duyệt" dòng 2 trên mạng chậm -> khi dòng 1 xong trước, dòng 2 bị mở khóa sớm dù chưa có phản hồi.
- **Tác động**: Hiển thị thông báo lỗi sai ngữ cảnh sau khi đóng dialog; phát sinh request trùng lặp hoặc thao tác chồng chéo khi mạng chậm.
- **Hướng sửa tối thiểu**:
  - Tách riêng `dialogError` (hoặc `setActionError(null)` khi đóng dialog) ở `AdminCustomersPage`, `AdminCustomerDetailPage` và bỏ `setError(message)` trong `handleConfirmDelete` của `AdminTaxonomyPage`.
  - Theo dõi trạng thái bận bằng `Set<string>` (hoặc disable toàn bộ control tương ứng khi `busyId !== null`) cho các nút toggle/đổi vai trò/duyệt đánh giá.

---

## Các hạng mục đã đối chiếu ổn

| Hạng mục | Bằng chứng mã nguồn | Kết quả đối chiếu |
| --- | --- | --- |
| Phân quyền & điều hướng Admin vs Employee | `apps/web/src/App.tsx:67-117`, `apps/web/src/components/Layout.tsx:161-173`, `apps/web/src/pages/Employee*.tsx`, `apps/web/src/pages/admin/AdminOrdersPage.tsx`, `AdminOrderDetailPage.tsx`, `AdminReviewsPage.tsx`, `apps/api/src/modules/orders/orderManagement.routes.ts:19`, `orderManagement.service.ts:313-316` | Route guard tách riêng `roles={['employee']}` và `roles={['admin']}`; `listPath` và API prefix (`/employee/*` vs `/admin/*`) khớp vai trò; `allowPaymentRevert` chỉ bật ở Admin và backend chặn 403 nếu `actor.role !== 'admin'`. |
| Lọc đơn hàng & state machine cập nhật đơn | `apps/web/src/components/staff/StaffOrdersPage.tsx:72-101`, `StaffOrderDetailPage.tsx:21-35, 81-98, 395-408, 464-477` | Đổi mọi bộ lọc/tìm kiếm đều reset `page` về 1; chặn `fromDate > toDate`; chỉ hiển thị chuyển trạng thái hợp lệ và `order.reload()` đồng bộ lại toàn bộ trạng thái, vận đơn, thanh toán, timeline sau mỗi thao tác. |
| Cài đặt cửa hàng (VietQR, Ship, Telegram, Email) | `apps/web/src/pages/admin/AdminSettingsPage.tsx:62-141, 269-308`, `apps/api/src/modules/settings/settings.service.ts:60-112, 271-275` | Validate số nguyên phí vận chuyển/ngưỡng freeship và định dạng email khớp Zod schema backend; tách rõ `clearBotToken` vs thay token mới; cập nhật lại form từ dữ liệu server trả về sau khi lưu. |
| Nhật ký kiểm toán (Audit Logs) | `apps/web/src/pages/admin/AdminAuditLogsPage.tsx:63-78, 114-128, 198-318`, `apps/api/src/modules/admin/auditLogs.service.ts:16-55` | Áp dụng/xóa lọc đều reset `page` về 1; xử lý an toàn `actor` rỗng/null, `previousValue`/`nextValue` null hoặc object, lỗi 400 khi nhập `actorId` không hợp lệ vẫn giữ form lọc để sửa. |
| Chuyển đổi ngày giờ `datetime-local` & số ở Promotion/Coupon/Loyalty | `apps/web/src/pages/admin/AdminPromotionsPage.tsx:63-78, 251-288`, `AdminCouponsPage.tsx:80, 148-154`, `AdminLoyaltyTiersPage.tsx:62-84` | `toLocalInput`/`toIso` chuyển đổi nhất quán theo múi giờ local <-> ISO UTC; input giới hạn/freeship trống chuyển thành `null` (không biến thành `0`/`NaN`) khớp schema backend. |
| Rò rỉ `URL.createObjectURL` & khóa scroll `body` | Tìm toàn bộ `apps/web/src` (0 kết quả `createObjectURL`), `Dialog.tsx`, `Drawer.tsx` | Không sử dụng `URL.createObjectURL` nên không rò rỉ bộ nhớ blob; `Dialog`/`Drawer` không sửa `document.body.style.overflow` nên không có lỗi kẹt khóa scroll khi unmount hay mở chồng modal. |
| UI Kit cơ bản (`Button`, `Input`, `Select`, `Badge`, `Table`, `Toast`) | `apps/web/src/components/ui/Button.tsx:52`, `Input.tsx:10-54`, `Select.tsx:17-69`, `Badge.tsx:18-30`, `Table.tsx:3-9`, `Toast.tsx:23-66`, `apps/web/src/main.tsx:19` | `Button` mặc định `type="button"` tránh submit nhầm form; `Button`/`Input`/`Select` đều `forwardRef` và truyền đủ props/a11y; `<Table>` có wrapper `overflow-x-auto`; `Toast` đặt sau `{children}` ở root với `pointer-events-none` trên container và `pointer-events-auto` trên từng item nên không chặn click bên dưới và hiển thị trên modal *(ghi chú nhỏ: `setTimeout` ở `Toast.tsx:33-35` chưa lưu ID để `clearTimeout` khi đóng thủ công/unmount nhưng không gây lỗi hành vi)*. |
| Active link & responsive mobile của `AdminLayout` | `apps/web/src/pages/admin/AdminLayout.tsx:4-49` | `end: true` chỉ gắn cho `/admin`, giúp `/admin/products`, `/admin/orders`, `/admin/customers` giữ đúng active state ở các trang chi tiết; dưới `lg` sidebar chuyển thành thanh cuộn ngang `flex-row overflow-x-auto` không che nội dung. |

---

## Giới hạn kiểm chứng

- Pass 6 được thực hiện bằng **review mã nguồn tĩnh** trên workspace hiện tại, không chạy trình duyệt thực tế, không khởi chạy dev server/database và không thực thi test suite tự động.
- Các nhận định về tràn chiều cao/chiều ngang viewport (`Dialog`, `AdminLayout`, `AdminDashboardPage`) được xác minh từ class Tailwind, CSS trong `apps/web/src/styles/sections.css` và cấu trúc DOM thực tế; chưa đo pixel trực tiếp trên từng thiết bị thật.
