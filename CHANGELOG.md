# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.0] - 2026-12-12

### Added
- MVP monorepo (`@drdo/api` + `@drdo/web`) cho cửa hàng mỹ phẩm skincare (`catalog`, `cart`, `addresses`, `checkout`, `orders`, `inventory`, `wishlist`, `reviews`, `banners`, `loyalty`, `promotions/coupons`, `audit logs`).
- Wave 0 & Epic 1 Security/Auth: Access JWT (15m) + `HttpOnly` Refresh Token rotation (reuse detection, family revocation, và thu hồi tự động khi logout/đổi mật khẩu/khóa tài khoản), Forgot/Reset Password qua email, `helmet`, `trust proxy`, `express-rate-limit` (`429 RATE_LIMITED`), và CORS `credentials: true`.
- Epic 1 Design System & Admin Foundation: hệ thống thiết kế `Botanical Editorial` + bộ Primitives UI (`apps/web/src/components/ui/`), quản trị `/admin/settings` (VietQR + phí vận chuyển), quản trị khách hàng, nhân viên (RBAC nghiêm ngặt) và nhật ký kiểm toán (`/admin/audit-logs`).
- Epic 2 Catalog, Variants & SEO: quản trị Category/Brand kèm ràng buộc xóa `409 CATEGORY_IN_USE`/`BRAND_IN_USE`, `StorageService` kiểm tra magic bytes & nén `.webp` (`sharp`), sản phẩm hỗ trợ biến thể 1 trục (`Product.variants[]`) và seed idempotent, tìm kiếm theo SKU biến thể & bộ lọc `skinTypes` kèm Filter Drawer mobile, trang chi tiết sản phẩm với bộ chọn biến thể 1 trục & thanh Sticky Mobile Add-to-Cart, cùng SEO cơ bản (`/robots.txt`, `/sitemap.xml`, Dynamic Meta/OG, và OG HTML injection cho bot Facebook/Zalo).
- OSS & CI: GitHub Actions CI workflow, Dependabot, community health files và giấy phép MIT.

### Changed
- Chuẩn hóa bộ tài liệu `docs/` theo Release 1 Production Commerce Ready specification.
- Khóa bộ nhận diện thương hiệu vào `Botanical Editorial` và lưu access token trong bộ nhớ thay vì `localStorage`.

### Removed
- Gỡ bỏ multi-theme switcher (`/admin/theme`, `ThemeContext`, `Minimal Apothecary`, `Botanical Emblem`).

## [0.1.0-initial] - 2026-09-24

### Added
- Clean MVP monorepo (`@drdo/api` + `@drdo/web`) implementing storefront catalog, persistent & guest cart, customer address book, manual-payment checkout, order workflow, inventory reservation/deduction, admin/employee dashboards, wishlist, moderated reviews, banners, loyalty ledger & tiers, promotions/coupons, and audit logging.
