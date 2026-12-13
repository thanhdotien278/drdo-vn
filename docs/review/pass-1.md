# Pass 1 — Kiểm tra API và cấu hình triển khai

Ngày 13/12/2026 · PARTIAL · Đọc mã và cấu hình tĩnh. Không chạy API, thay đổi dữ liệu hay kiểm tra máy chủ đang hoạt động. Báo cáo gồm một lỗi chức năng và các biện pháp phòng vệ đã đối chiếu. Không đánh giá khả năng khai thác.

## [P2] Nginx chặn lô ảnh nằm trong giới hạn của API

**Vị trí**  
`deploy/nginx/drdo.vn.conf:47`, `deploy/nginx/drdo.vn.conf:54–62`  
`apps/api/src/modules/admin/admin.routes.ts:110–117`  
`apps/api/src/modules/admin/uploads.middleware.ts:12–13,24,57`  
`apps/api/src/modules/admin/products.service.ts:522–542`

**Vấn đề**  
API giới hạn từng ảnh ở 5 MiB và tổng số ảnh của sản phẩm ở 6. Nginx áp dụng giới hạn 10 MiB cho toàn bộ body, gồm cả phần đóng gói multipart. Theo [tài liệu Nginx](https://nginx.org/en/docs/http/ngx_http_core_module.html#client_max_body_size), yêu cầu vượt mức sẽ nhận HTTP 413.

**Kịch bản kiểm tra trên môi trường thử nghiệm**  
1. Dùng cấu hình Nginx trong repo và tài khoản admin. Chọn sản phẩm chưa bị xóa và chưa có ảnh.
2. Chọn ba ảnh JPEG hợp lệ, mỗi ảnh 4 MiB.
3. Gửi cùng lúc trong trường `images` tới `POST /api/admin/products/:id/images` qua Nginx.

**Tác động**  
Riêng dữ liệu ảnh đã là 12 MiB. Với cấu hình này, Nginx trả 413 trước khi API xử lý nên cả ba ảnh đều không được lưu. Đây là kết luận từ cấu hình, chưa tái hiện trực tiếp.

**Hướng sửa tối thiểu**  
Nếu cần hỗ trợ đủ 6 ảnh mỗi lần, đặt giới hạn 32 MiB riêng cho đường dẫn thêm ảnh, giữ nguyên proxy và giới hạn từng tệp. Kiểm tra lại lô 3 × 4 MiB và 6 × 5 MiB.

## Các biện pháp đã đối chiếu

Các đường dẫn dưới đây tính từ `apps/api/src/`, trừ cấu hình PM2 và Nginx.

| Hạng mục | Bằng chứng |
| --- | --- |
| Đơn hàng và địa chỉ | `modules/orders/order.routes.ts:68–94` và `modules/addresses/address.routes.ts:16–50` yêu cầu customer và truyền danh tính từ phiên vào service. Hai luồng tra cứu và hủy công khai có limiter riêng cho nhóm này tại `modules/orders/order.routes.ts:53–64`. |
| Vai trò | `app.ts:80–94`, `modules/orders/orderManagement.routes.ts:19` và `modules/admin/admin.routes.ts:47` gắn middleware theo vai trò. Tạo đơn nhận guest hoặc tài khoản có vai trò customer tại `modules/orders/order.routes.ts:25–39`. |
| Đầu vào MongoDB | `modules/auth/auth.service.ts:14–24,174` kiểm tra kiểu chuỗi khi đăng nhập. `modules/admin/products.service.ts:137–158` và `modules/admin/customers.service.ts:38–50` dựng bộ lọc và escape ký tự đặc biệt trước khi tạo RegExp. |
| Lưu ảnh | `modules/admin/uploads.middleware.ts:15–31` lọc MIME. `utils/uploads.ts:53–56,66,106–126` dùng basename, xử lý ảnh bằng Sharp và ghi WebP. |
| JWT và cookie | `config/env.ts:15–18,37` kiểm tra secret khi chạy production. `modules/auth/jwt.ts:9–18` ký có hạn dùng và xác minh token. `middleware/requireAuth.ts:14–33` kiểm tra trạng thái tài khoản. `modules/auth/cookies.ts:6–11` đặt HttpOnly và SameSite=Lax. |
| CORS và giới hạn yêu cầu | `app.ts:28–39` dùng danh sách origin từ cấu hình. `modules/auth/auth.routes.ts:30–41,67–77` dùng chung limiter 20 lượt trong 15 phút tại `middleware/rateLimit.ts:32–36`. `ecosystem.config.cjs:7–14` khai báo một instance production. |
| Log và lỗi | `app.ts:41–54` ghi đường dẫn không kèm query trong Morgan production. `middleware/errorHandler.ts:15–23` trả thông báo chung cho lỗi ngoài ApiError. Với ApiError, phản hồi dùng message và details do nơi phát sinh cung cấp. |

## Giới hạn kiểm chứng

Chưa xác minh bộ lọc quyền sở hữu ở tầng dữ liệu cho đơn hàng và địa chỉ, điều kiện xác nhận chủ đơn ở luồng công khai, hoặc toàn bộ truy vấn và nội dung lỗi. Chưa kiểm thử chéo hai tài khoản, ma trận vai trò, CORS, JWT, HTTP 429 hay log thực tế. Không thể kết luận đã loại trừ IDOR, lọt quyền, NoSQL injection hoặc lộ dữ liệu từ các kiểm tra trên.
