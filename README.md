# DrDo.vn — Vietnamese Skincare E-Commerce

[![CI](https://github.com/thanhdotien278/drdo-vn/actions/workflows/ci.yml/badge.svg)](https://github.com/thanhdotien278/drdo-vn/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

DrDo.vn is a Vietnamese skincare & beauty e-commerce monorepo (`apps/api` + `apps/web`) featuring a public storefront, customer & guest commerce workflows, manual payment reconciliation (COD & bank transfer), and an Admin/Employee operations dashboard.

Authoritative product and technical specifications live in [`docs/`](docs/source-contract.md).

---

## Architecture

```text
apps/
  api/   Express + TypeScript + MongoDB (Mongoose) + Zod REST API (port 4005)
  web/   React 18 + Vite + TypeScript + React Router 6 SPA (port 5173, proxies /api & /uploads)
docs/    Release 1 PRD, requirements, epics, ERD, API contract, and QA checklist
```

### Key Capabilities (Current Mainline + Wave 0)

- **Auth & Security:** Short-lived Access JWT (in-memory on web) + `HttpOnly` Refresh Token rotation with reuse detection, email Forgot/Reset Password, `helmet`, `express-rate-limit`, and backend-enforced exact RBAC (`customer`, `employee`, `admin`).
- **Storefront & Commerce:** Catalog browsing, search/filter/sort, persistent & guest cart (`localStorage` merge on login), customer address book (without postal code), checkout with immutable snapshots, order history/timeline, wishlist, moderated reviews, scheduled banners, loyalty ledger & 4 membership tiers, and promotions/coupons.
- **Operations & Media:** Admin dashboard, `/admin/settings` (VietQR bank info & default shipping fee / free-shipping threshold), staff & customer management, audit logs, and local `/uploads` storage with automatic `.webp` compression (`sharp`).
- **Brand Identity:** `Botanical Editorial`.

---

## Quick Start

### Prerequisites

- **Node.js >= 20**
- **MongoDB Replica Set** (MongoDB Atlas, local `mongod --replSet rs0`, or Docker single-node replica set for multi-document transactions: `docker run -d --name drdo-mongo -p 27017:27017 mongo:7 mongod --replSet rs0 --bind_ip_all` followed by `docker exec drdo-mongo mongosh --eval "rs.initiate()"`)

### Install & Run

```bash
npm install
cp apps/api/.env.example apps/api/.env
npm run seed
npm run dev
```

- Web: `http://localhost:5173`
- API: `http://localhost:4005` (`GET /health`)

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Run `@drdo/api` and `@drdo/web` concurrently |
| `npm run typecheck` | Run `tsc --noEmit` across all workspaces |
| `npm run lint` | Run ESLint across all workspaces |
| `npm run test` | Run API & web test suites (API integration tests require MongoDB) |
| `npm run build` | Build `@drdo/api` and `@drdo/web` for production |
| `npm run seed` | Seed sample Vietnamese skincare catalog, orders, and dev accounts |

---

## Environment Variables (`apps/api/.env`)

| Variable | Default | Description |
| --- | --- | --- |
| `NODE_ENV` | `development` | Runtime environment (`development`, `test`, `production`) |
| `PORT` | `4005` | API server port |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/drdo` | MongoDB connection string (use Replica Set `rs0` / `?directConnection=true` locally or Atlas `mongodb+srv://...` for transactions) |
| `CORS_ORIGIN` | `http://localhost:5173` | Comma-separated allowed origins (`credentials: true`) |
| `JWT_SECRET` | `drdo-dev-secret-change-me` | Signing secret for Access JWT (**must override in production**) |
| `JWT_EXPIRES_IN` | `15m` | Access JWT expiration |
| `REFRESH_TOKEN_TTL_DAYS` | `30` | Refresh session TTL in days |
| `PASSWORD_RESET_TTL_MINUTES` | `20` | Password reset token TTL in minutes |
| `COOKIE_SECURE` | `false` | Set `true` behind HTTPS in production |
| `APP_URL` | `http://localhost:5173` | Frontend base URL used in password reset links |
| `RESEND_API_KEY` | *(empty)* | Resend API key for email delivery (required in production) |
| `MAIL_FROM` | `DrDo.vn <no-reply@drdo.vn>` | Sender address for outbound emails |

---

## Local Dev Seed Accounts (Non-Production Only)

| Email | Password | Role | Status |
| --- | --- | --- | --- |
| `admin@drdo.vn` | `Admin123!` | `admin` | `active` |
| `employee@drdo.vn` | `Employee123!` | `employee` | `active` |
| `customer@drdo.vn` | `Customer123!` | `customer` | `active` |
| `blocked@drdo.vn` | `Blocked123!` | `customer` | `blocked` |

---

## Documentation & Community

- [Release 1 PRD](docs/prd.md) · [Requirements](docs/requirements.md) · [Epics & Waves](docs/epics.md) · [API Spec](docs/api-spec.md) · [ERD](docs/erd.md)
- [Roadmap](ROADMAP.md) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md) · [Security Policy](SECURITY.md) · [Code of Conduct](CODE_OF_CONDUCT.md) · [License (MIT)](LICENSE)
