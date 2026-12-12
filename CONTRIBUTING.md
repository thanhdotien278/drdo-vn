# Contributing to DrDo.vn

Thank you for considering contributing to DrDo.vn! We welcome bug reports, documentation improvements, and pull requests that align with our [Roadmap](ROADMAP.md) and product specifications in `docs/`.

## Code of Conduct

This project adheres to the [Code of Conduct](CODE_OF_CONDUCT.md). By participating, you are expected to uphold this code.

## Local Development Setup

### Prerequisites

- **Node.js >= 20**
- **MongoDB** (local `mongod` on `127.0.0.1:27017` or Docker `mongo:7`)

### Setup

```bash
git clone https://github.com/thanhdotien278/drdo-vn.git
cd drdo-vn
npm install
cp apps/api/.env.example apps/api/.env
npm run seed
npm run dev
```

- API runs on `http://localhost:4005` (`GET /health`)
- Web runs on `http://localhost:5173` (proxies `/api` and `/uploads` to `:4005`)

## Pull Request Workflow

1. Fork the repository and create a feature branch from `main` (e.g., `feat/variant-selector` or `fix/refresh-cookie`).
2. Keep changes focused and minimal; avoid unrelated edits.
3. Add or update automated tests for any new behavior or bug fix.
4. Ensure all local checks pass before opening a pull request:
   ```bash
   npm run typecheck
   npm run lint
   npm run test
   npm run build
   ```
5. Fill out the [Pull Request Template](.github/PULL_REQUEST_TEMPLATE.md) clearly and reference any related issue.

## Commit Style

We follow Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`, `refactor:`, `test:`).

## Reporting Bugs & Suggesting Features

- For bugs or feature ideas, please use our [Issue Templates](https://github.com/thanhdotien278/drdo-vn/issues/new/choose).
- For security vulnerabilities, please follow [SECURITY.md](SECURITY.md) instead of opening a public issue.
