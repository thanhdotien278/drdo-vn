# Hướng dẫn Triển khai Production (DrDo.vn)

Tài liệu chuẩn hóa hạ tầng production cho DrDo.vn trên **DigitalOcean Droplet + Nginx + Certbot + PM2 + MongoDB Atlas**, đáp ứng Story `6.5` (`NFR-05`).

---

## 1. Kiến trúc triển khai

- **Frontend (`apps/web/dist`)**: Static bundle build bằng Vite, phục vụ trực tiếp qua Nginx tại `/var/www/drdovn/apps/web/dist`.
- **Backend (`apps/api/dist/server.js`)**: Express API chạy dưới PM2 (`ecosystem.config.cjs`), lắng nghe nội bộ `127.0.0.1:4005`, hỗ trợ graceful shutdown (`SIGTERM`/`SIGINT`) khi `pm2 reload`.
- **Database**: MongoDB Atlas (`MONGODB_URI` dạng `mongodb+srv://...`, chạy Replica Set hỗ trợ multi-document transaction).
- **Uploads cục bộ**: Ảnh WebP lưu tại `/var/www/drdovn/apps/api/uploads/{products,banners}`, Nginx phục vụ trực tiếp với header cache dài hạn.

---

## 2. Danh mục Biến môi trường Production (`apps/api/.env`)

| Biến | Bắt buộc | Giá trị / Quy chuẩn Production | Ghi chú |
| --- | --- | --- | --- |
| `NODE_ENV` | Có | `production` | Bật cookie secure, log an toàn và guard `JWT_SECRET` |
| `PORT` | Có | `4005` | Port nội bộ cho Nginx reverse proxy |
| `MONGODB_URI` | Có | `mongodb+srv://<user>:<pass>@<cluster>/drdo?retryWrites=true&w=majority` | MongoDB Atlas URI |
| `CORS_ORIGIN` | Có | `https://drdo.vn` | Whitelist origin (phân tách dấu phẩy nếu nhiều domain) |
| `APP_URL` | Có | `https://drdo.vn` | Dùng cho link email đặt lại mật khẩu và SEO canonical/OG |
| `JWT_SECRET` | Có | Chuỗi ngẫu nhiên `>= 32` ký tự (`openssl rand -hex 32`) | **Fail-fast**: server từ chối khởi động nếu thiếu, ngắn hơn 32 ký tự hoặc trùng secret dev |
| `JWT_EXPIRES_IN` | Có | `15m` | TTL của Access JWT |
| `REFRESH_TOKEN_TTL_DAYS` | Có | `30` | TTL của Refresh Cookie HttpOnly |
| `PASSWORD_RESET_TTL_MINUTES` | Có | `20` | TTL token quên mật khẩu |
| `COOKIE_SECURE` | Có | `true` | Bắt buộc HTTPS cookie |
| `RESEND_API_KEY` | Có | `re_...` | API key gửi email giao dịch (hoặc cấu hình SMTP tương đương) |
| `MAIL_FROM` | Có | `DrDo.vn <no-reply@drdo.vn>` | Địa chỉ người gửi đã xác minh domain |
| `TELEGRAM_BOT_TOKEN` | Tùy chọn | Token từ `@BotFather` | Cảnh báo đơn hàng mới / hủy đơn |
| `TELEGRAM_CHAT_ID` | Tùy chọn | Chat ID nhóm vận hành | Có thể cấu hình bổ sung qua trang Admin Settings |

---

## 3. Cấu hình Nginx, HTTPS (Certbot) & PM2

### 3.1 Build & Khởi chạy PM2

```bash
cd /var/www/drdovn
npm ci
npm run build
pm2 start ecosystem.config.cjs --env production
pm2 save
pm2 startup
```

Khi cập nhật code mới (zero/minimal downtime reload):

```bash
git pull origin main
npm ci
npm run build
pm2 reload ecosystem.config.cjs --env production
```

`apps/api/src/server.ts` phát tín hiệu `ready` khi HTTP server sẵn sàng và đóng HTTP server + `disconnectDatabase()` khi nhận `SIGTERM`/`SIGINT` (`wait_ready: true`, `kill_timeout: 5000`).

### 3.2 Nginx & Certbot

File cấu hình mẫu đặt tại [`deploy/nginx/drdo.vn.conf`](../deploy/nginx/drdo.vn.conf):
- Chuyển hướng HTTP (80) → HTTPS (443) và giữ `/.well-known/acme-challenge/` cho Certbot.
- Reverse proxy `/api/` và `/health` tới `http://127.0.0.1:4005`.
- Proxy `/robots.txt` và `/sitemap.xml` tới Express `seoRouter`.
- Định tuyến bot mạng xã hội (`facebookexternalhit|facebot|zalo|twitterbot|linkedinbot|slackbot|telegrambot|whatsapp|discordbot`) trên `/products/:slug` về API để trả thẻ Open Graph động; người dùng thường nhận SPA `index.html`.
- Phục vụ `/uploads/**` trực tiếp từ `/var/www/drdovn/apps/api/uploads/` với `Cache-Control: public, immutable`.

```bash
# 1. Cấp chứng chỉ TLS lần đầu trước khi bật config SSL của Nginx
sudo systemctl stop nginx || true
sudo certbot certonly --standalone -d drdo.vn -d www.drdo.vn

# 2. Kích hoạt cấu hình Nginx production và kiểm tra
sudo cp deploy/nginx/drdo.vn.conf /etc/nginx/sites-available/drdo.vn
sudo ln -sf /etc/nginx/sites-available/drdo.vn /etc/nginx/sites-enabled/drdo.vn
sudo nginx -t && sudo systemctl start nginx && sudo systemctl reload nginx
```

---

## 4. Hardening & Log Safety (`NFR-05`)

- **Fail-fast `JWT_SECRET`**: `apps/api/src/config/env.ts` ném lỗi ngay khi `NODE_ENV=production` mà `JWT_SECRET` rỗng, `< 32` ký tự hoặc bằng giá trị dev mặc định.
- **Log Sanitizer**: `apps/api/src/utils/logSanitizer.ts` tự động ẩn `MONGODB_URI` credentials, `Bearer` token, `JWT`, `bot<id>:<token>`, `password`/`secret`/`token` trong JSON/query, cũng như email và số điện thoại khách hàng trước khi ghi log ở `errorHandler.ts`, `mailer.ts`, `order.service.ts` và `server.ts`.
- **HTTP Access Log**: Ở `NODE_ENV=production`, `app.ts` chỉ log `:method`, `req.path` (loại bỏ query string), `:status`, `:res[content-length]`, `:response-time` và bỏ qua `/health`.

---

## 5. Checklist Go-Live

- [ ] Trước khi khởi động bản mới trên DB đã có dữ liệu, chạy `MONGODB_URI="<atlas_uri>" npm run check:indexes` (chỉ đọc, `autoIndex: false`) và đảm bảo trả `PASS (0 conflicts)` cho 5 unique index mới (`Address.one_default_per_user`, `LoyaltyLedgerEntry.redemption_per_order`, `MembershipTier.minLifetimePoints`, `Order.idempotencyKey`, `CouponCustomerUsage.coupon_user`).
- [ ] `NODE_ENV=production`, `JWT_SECRET` mạnh (`>= 32` ký tự), `COOKIE_SECURE=true`.
- [ ] `CORS_ORIGIN` và `APP_URL` trỏ đúng `https://drdo.vn` (`APP_URL` quyết định origin của `/robots.txt`, `/sitemap.xml` và thẻ canonical/OG).
- [ ] `MONGODB_URI` trỏ MongoDB Atlas production (Replica Set) + IP Droplet đã whitelist trên Atlas Network Access.
- [ ] `RESEND_API_KEY` & `MAIL_FROM` đã xác minh DNS (SPF/DKIM).
- [ ] Nginx cấu hình HTTPS Certbot hợp lệ, `sudo nginx -t && sudo systemctl reload nginx` PASS; xác minh `GET https://drdo.vn/health`, `/robots.txt`, `/sitemap.xml` trả đúng domain `https://drdo.vn` và thử tải lên lô 3 ảnh sản phẩm (`> 10 MiB` tổng dung lượng) tại `/admin/products` để kiểm chứng mức `client_max_body_size 32m`.
- [ ] `pm2 start ecosystem.config.cjs --env production` online, `pm2 reload` hoạt động không lỗi.
