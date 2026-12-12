# DrDo.vn Roadmap (Release 1 & Release 2)

This roadmap tracks the structured rebuild and hardening of DrDo.vn from MVP baseline to Production Commerce Ready (**Release 1**), followed by **Release 2** expansions. For full specifications, see [`docs/epics.md`](docs/epics.md).

## Completed

- **MVP Baseline (`0.1.0`):** Storefront catalog, persistent & guest cart, customer addresses, manual-payment checkout, order workflow, inventory reservation/deduction, admin/employee dashboards, wishlist, moderated reviews, banners, loyalty ledger & tiers, promotions/coupons, and audit logs.
- **Wave 0 — Foundation, Security & Media Hardening:**
  - Unified product specifications (`docs/prd.md`, `docs/requirements.md`, `docs/epics.md`, `docs/erd.md`, `docs/api-spec.md`).
  - Access JWT (15m) + `HttpOnly` Refresh Token rotation with reuse detection and revocation.
  - Email-based Forgot/Reset Password flow.
  - `helmet`, strict CORS (`credentials: true`), `trust proxy`, and endpoint rate limiting.
  - Replaced multi-theme switcher with `/admin/settings` (VietQR bank config & shipping thresholds) and locked brand identity to `Botanical Editorial`.
  - Automatic `.webp` compression & resizing via `StorageService` (`sharp`).

## Near-Term (Release 1 — Next 1–3 Months)

- **Wave 1 — Single-Axis Product Variants & Skincare Filters:** `Product.variants[]` (size/option SKUs), `skinTypes[]` storefront filtering, variant-level cart/inventory & low-stock alerts.
- **Wave 2 — Guest Checkout, Dynamic VietQR & Order Lifecycle:** Guest checkout (`Order.userId` optional), public `/orders/lookup`, dynamic Napas VietQR generation, `carrierName`/`trackingCode`, customer self-cancel on `pending`, and Admin-only `paid -> unpaid` reversal.
- **Wave 3 — Loyalty, Reviews & Async Notifications:** Accrue loyalty points on `delivered`, automatic point refund on pre-shipment cancellation, `delivered` purchase gate for reviews, and best-effort Telegram/Email order notifications.
- **Wave 4 — Frontend Overhaul (`Botanical Editorial`):** Replace monolithic CSS with Tailwind CSS + accessible Radix/shadcn-style primitives, mobile-first Cart Drawer, and basic SEO (`sitemap.xml`, `robots.txt`, OpenGraph tags).
- **Wave 5 — E2E Verification & Go-Live Readiness:** Restore `npm run smoke`, Playwright E2E across all 4 roles, and Droplet/Atlas backup & deployment runbooks.

## Release 2 (3–6 Months)

- Automated bank transfer reconciliation via SePay/Casso webhooks and MoMo/VNPay IPN.
- Carrier API integrations (GHN/GHTK) and post-shipment returns/refunds.
- Revenue trend charts, CSV/Excel exports, and bulk admin operations.
- Multi-axis variants, review images, OAuth/SMS OTP login, and Next.js SSR/R2 CDN migration if needed.
