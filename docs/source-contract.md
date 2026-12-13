# DrDo.vn Source Contract (Release 1)

Tài liệu này là chỉ mục nguồn phát triển chuẩn cho đợt tái cấu trúc **Release 1 (Production Commerce Ready)**. Mọi thay đổi code trong `apps/` phải tuân thủ các tài liệu chuẩn dưới đây.

## Thứ tự Ưu tiên Tài liệu Nguồn

| Ưu tiên | Đường dẫn | Vai trò |
| --- | --- | --- |
| 1 | `docs/prd.md` | Quy chuẩn sản phẩm cao nhất (Single Source of Truth) |
| 2 | `docs/requirements.md` | Đặc tả yêu cầu chức năng (`FR-01` → `FR-19`) & phi chức năng |
| 3 | `docs/descriptions.md` | Tóm lược dự án & hành trình người dùng |
| 4 | `docs/epics.md` | Kế hoạch tái cấu trúc & triển khai theo Waves (Wave 0 → Wave 5) |
| 5 | `docs/erd.md` | Mô hình dữ liệu & ràng buộc enum |
| 6 | `docs/api-spec.md` | Hợp đồng REST API & ma trận RBAC |
| 7 | `docs/admin-dashboard-mvp.md` | Phạm vi vận hành Admin & Employee |
| 8 | `docs/qa-feature-regression.md` | Checklist nghiệm thu & hồi quy Release 1 |

## Ràng buộc Bất biến của Release 1 (Hard Constraints)

- **Nhận diện thương hiệu duy nhất:** `Botanical Editorial` trên Tailwind CSS + Radix/shadcn-style primitives. Không còn `/admin/theme`, `Minimal Apothecary` hay `Botanical Emblem`.
- **Biến thể 1 trục:** Mọi `Product` có tối thiểu 1 phần tử trong `variants[]`; tồn kho, giá và SKU nằm ở cấp Variant.
- **Guest Checkout & Lookup:** `Order.userId` optional (`null` cho Guest); hỗ trợ tra cứu công khai `/orders/lookup` bằng `orderNo + shippingPhone` và khách tự hủy đơn khi `pending`.
- **Thanh toán:** Chỉ hỗ trợ `cod` và `bank_transfer` (VietQR động đọc từ `SiteSetting`). Không có `momo_manual` và chưa tích hợp webhook/cổng thanh toán tự động ở R1.
- **Phân quyền Thanh toán:** `employee` chỉ được xác nhận `unpaid -> paid`; chỉ `admin` được đảo ngược `paid -> unpaid`. Mọi thay đổi đều ghi `AuditLog`.
- **Loyalty & Reviews:** Điểm Loyalty chỉ tích 1 lần khi đơn đạt **`delivered`**; hủy đơn trước `shipped` tự động hoàn `pointsRedeemed` qua `LoyaltyLedger`. Chỉ khách có đơn **`delivered`** mới được viết Review.
- **Auth & Bảo mật:** Access JWT ngắn hạn + Refresh Token trong `HttpOnly` cookie (rotation & revoke), Forgot/Reset Password qua Email, `helmet` và rate limiting.
- **Media & Toàn vẹn DB:** Ảnh upload lưu đĩa cục bộ (`/uploads/products`, `/uploads/banners`) qua `StorageService`, tự động nén `.webp`. Dùng **MongoDB multi-document transactions** (Replica Set: MongoDB Atlas trên production, single-node `rs0` cho dev/test/CI) kết hợp conditional atomic updates, atomic claim và `Idempotency-Key`.
- **Exact Roles:** `admin` không mặc nhiên mang role `employee`; backend RBAC là nguồn chân lý duy nhất.
