# Sprint Status — Theo dõi xử lý lỗi từ các báo cáo Review (`docs/review/`)

Cập nhật lần cuối: 13/12/2026

Tài liệu này theo dõi trạng thái xử lý các lỗi đã ghi nhận trong `docs/review/pass-*.md` để các session sau không làm trùng lại phần đã hoàn tất.

## Tổng quan phiên xử lý 13/12/2026 (Pass 7 UI Runtime — P1 + 3 P2)

| ID | Mức độ | Hạng mục | Báo cáo liên quan | Trạng thái | Tệp đã sửa & kiểm chứng |
| --- | --- | --- | --- | --- | --- |
| UI-01 | P1 | Icon SVG trong `UserMenu` (Header) và `AccountSidebar` mất kích thước (`69–132px` trên Desktop/Dropdown, `0×0px` trên Mobile Sidebar) | `pass-7-ui-runtime.md`, `pass-5.md` | **DONE** (13/12/2026) | `apps/web/src/components/accountNav.tsx`, `Layout.tsx`, `AccountLayout.tsx`, `accountNav.test.ts` · Đã xác minh `16×16px` ở cả Desktop (`1440×900`) & Mobile (`390×844`) qua Playwright. |
| UI-02 | P2 | Trang `/admin` (`AdminDashboardPage`) tràn ngang `+36px` trên Mobile (`390×844`) do 3 bảng `table.admin-table` thiếu wrapper cuộn ngang | `pass-7-ui-runtime.md`, `pass-6.md` | **DONE** (13/12/2026) | `apps/web/src/pages/admin/AdminDashboardPage.tsx` (bọc 3 bảng trong `<div className="w-full overflow-x-auto">`) · Đã xác minh `overflowPx = 0` (`390/390`) qua Playwright. |
| UI-03 | P2 | `.sticky-cart-bar` trên Mobile `/products/:slug` che 3 link footer, đè cụm CTA/số lượng và đè `#user-menu-dropdown` (`z-40 > z-30`) | `pass-7-ui-runtime.md` | **DONE** (13/12/2026) | `apps/web/src/pages/ProductDetailPage.tsx` (`IntersectionObserver` chỉ hiện sau khi cuộn qua cụm mua chính và ẩn khi `<footer>` vào viewport), `apps/web/src/styles/sections.css` (`z-index: 15`) · Đã xác minh 0 link footer bị che qua Playwright. |
| UI-04 | P2 | Customer truy cập `/checkout` khi giỏ trống gọi 2 request `POST /api/orders/preview` lỗi HTTP `400` (`CART_EMPTY`) | `pass-7-ui-runtime.md`, một phần `pass-5.md` | **DONE** (13/12/2026) | `apps/web/src/pages/CheckoutPage.tsx` (`shouldSkipOrderPreview`, đưa chữ ký giỏ customer vào `previewKey`, bổ sung check `emptyCart`), `apps/web/src/components/accountNav.test.ts` · Đã xác minh `0` request `preview` lỗi `400` khi giỏ trống và `200 OK` khi có sản phẩm. |
| UI-05 | P3 | Guest tải trang gọi `POST /api/auth/refresh` trả HTTP `401` kèm console error | `pass-7-ui-runtime.md` | **OPEN** | Chưa xử lý (ngoài phạm vi session 13/12/2026). |

## Lưu ý cho các session tiếp theo

- **Không sửa lại 4 mục `DONE` (UI-01 → UI-04)** trừ khi phát sinh hồi quy mới.
- Với lỗi `[P1] Tổng tiền và trạng thái giỏ hàng trên CheckoutPage bị cũ (stale)` trong `pass-5.md`: phần chữ ký giỏ hàng của `isCustomer` trong `previewKey` và kiểm tra `emptyCart` đã được xử lý trong **UI-04**; phần còn lại chưa xử lý là reset `previewOverride` khi `previewKey` thay đổi (khi đã áp coupon/điểm rồi chỉnh giỏ trong `CartDrawer`).
- Các lỗi khác thuộc `pass-1.md` → `pass-6.md` chưa liệt kê ở bảng trên vẫn ở trạng thái **OPEN**.
