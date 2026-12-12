# Admin & Employee Operations Dashboard (Release 1)

## 1. Mục tiêu

Tài liệu này xác định phạm vi vận hành thực tế cho **Admin & Employee Dashboard** trong **Release 1 (Production Commerce Ready)** của DrDo.vn, đồng bộ với `docs/prd.md` và `docs/requirements.md`.

---

## 2. Phạm vi Release 1

### Trong phạm vi (In Scope)
- **Admin Dashboard:** Tổng quan đơn hàng & doanh thu hôm nay/tuần này, đếm đơn theo trạng thái, cảnh báo sắp hết hàng theo **Variant/SKU**.
- **Cấu hình cửa hàng (`/admin/settings`):** Thay thế `/admin/theme`; cấu hình thông tin ngân hàng VietQR (`bankCode`, `accountNumber`, `accountName`), phí ship mặc định và ngưỡng freeship chung.
- **Quản lý Catalog & Biến thể:** CRUD Product kèm bảng `variants[]` inline, upload 1–6 ảnh nén WebP dưới `/uploads/products`, CRUD Category & Brand (chặn xóa khi còn sản phẩm).
- **Quản lý Đơn hàng & Vận đơn:** Tìm kiếm/lọc theo `orderNo`, `shippingPhone`, `orderStatus`, `paymentStatus`, khoảng ngày; nhập `carrierName` + `trackingCode` khi giao hàng (`shipped`).
- **Quản lý Thanh toán thủ công (COD + VietQR):** Employee chỉ được xác nhận `unpaid -> paid`; **chỉ Admin được đảo ngược `paid -> unpaid`**.
- **Quản lý Khuyến mãi, Coupon, Banner, Review & Loyalty:** Admin quản trị khuyến mãi/coupon/banner/hạng thành viên/điều chỉnh điểm; Employee kiểm duyệt Review và xem read-only coupon trong ngữ cảnh đơn.
- **Quản lý Khách hàng & Nhân sự:** Khóa/mở khóa khách hàng (thu hồi ngay refresh session); tạo/phân quyền/bật-tắt nhân sự (cấm tự khóa chính mình).
- **Audit Logging:** Ghi nhận bất biến mọi thao tác ghi của nhân sự.

### Ngoài phạm vi (Release 2)
- Biểu đồ doanh thu 7/30 ngày, báo cáo doanh thu theo `delivered`, xuất CSV/Excel, thao tác hàng loạt.
- Webhook thanh toán tự động, tích hợp GHN/GHTK, đổi trả/hoàn tiền sau `shipped`, cấu hình nhiều theme (`/admin/theme`).

---

## 3. Phân quyền & Bảo vệ Route

- **Exact Roles:** Backend là nguồn chân lý tuyệt đối; `/admin/*` chỉ cho `admin`, `/employee/*` chỉ cho `employee`. Request sai quyền nhận `403`, ẩn danh nhận `401`.
- **Employee:** Chỉ truy cập `/employee/orders*` (kèm `unpaid -> paid` và nhập vận đơn) và `/employee/reviews*`.
- **Admin:** Toàn quyền quản trị, bao gồm `/admin/settings` và quyền duy nhất đảo ngược `paid -> unpaid`.

---

## 4. Quy tắc Nghiệp vụ Trọng tâm

- **Doanh thu Dashboard:** `SUM(totals.grandTotal)` của các đơn `paymentStatus = paid` và `orderStatus != cancelled`, tính theo `paidAt`.
- **Low-stock:** Liệt kê các Variant đang active có `availableStock <= lowStockThreshold`.
- **Tồn kho & Vòng đời đơn:** Checkout dự trữ `stockReserved` trên `variantId`; chuyển `shipped` trừ `stockOnHand`; hủy trước `shipped` nhả tồn kho, nhả coupon và tự động hoàn `pointsRedeemed` vào `LoyaltyLedger`.
- **Tích điểm Loyalty:** Chỉ cộng 1 lần duy nhất khi đơn đạt **`delivered`**.
- **Media:** Ảnh sản phẩm và banner lưu cục bộ dưới `/uploads/products` và `/uploads/banners` qua `StorageService`, tự động nén sang `.webp`.
