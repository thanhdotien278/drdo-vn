# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- Access JWT (15m) + `HttpOnly` Refresh Token rotation with reuse detection, family revocation, and automatic revocation on logout, password change, or account blocking.
- Email-based Forgot Password and single-use Reset Password flows (`POST /api/auth/forgot-password`, `POST /api/auth/reset-password`, `/forgot-password`, `/reset-password`).
- Security middleware: `helmet`, `trust proxy`, `express-rate-limit` (`429 RATE_LIMITED`), and `credentials: true` CORS configuration.
- `/admin/settings` (`GET/PATCH /api/admin/settings`, `GET /api/settings/public`) for VietQR bank details and default shipping fee / free-shipping threshold configuration.
- Automatic WebP image conversion and resizing (`sharp`) in `StorageService` for product and banner uploads.
- GitHub Actions CI workflow, Dependabot, community health files, and MIT license.

### Changed
- Rewrote `docs/` (`prd.md`, `requirements.md`, `descriptions.md`, `epics.md`, `erd.md`, `api-spec.md`, `admin-dashboard-mvp.md`, `qa-feature-regression.md`, `source-contract.md`) as the Release 1 Production Commerce Ready specification.
- Locked storefront brand identity to `Botanical Editorial` and removed the multi-theme switcher (`/admin/theme`).
- Moved frontend access token storage from `localStorage` to in-memory with deduplicated refresh on reload.

### Removed
- Multi-theme switcher (`ThemeContext`, `AdminThemePage`, `Minimal Apothecary`, and `Botanical Emblem` theme overrides).

## [0.1.0] - 2026-09-24

### Added
- Clean MVP monorepo (`@drdo/api` + `@drdo/web`) implementing storefront catalog, persistent & guest cart, customer address book, manual-payment checkout, order workflow, inventory reservation/deduction, admin/employee dashboards, wishlist, moderated reviews, banners, loyalty ledger & tiers, promotions/coupons, and audit logging.
