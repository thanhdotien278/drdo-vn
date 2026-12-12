#!/usr/bin/env bash
set -euo pipefail

# DrDo.vn — Backup MongoDB Atlas & /uploads
# Usage: MONGODB_URI="mongodb+srv://..." UPLOADS_DIR="./apps/api/uploads" BACKUP_ROOT="/var/backups/drdovn" ./scripts/backup.sh

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

MONGODB_URI="${MONGODB_URI:?MONGODB_URI is required}"
UPLOADS_DIR="${UPLOADS_DIR:-${REPO_ROOT}/apps/api/uploads}"
BACKUP_ROOT="${BACKUP_ROOT:-/var/backups/drdovn}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"

TIMESTAMP="$(date -u +%Y%m%d-%H%M%S)"
BACKUP_DIR="${BACKUP_ROOT}/${TIMESTAMP}"

command -v mongodump >/dev/null 2>&1 || { echo "[backup] error: mongodump is not installed" >&2; exit 1; }
command -v tar >/dev/null 2>&1 || { echo "[backup] error: tar is not installed" >&2; exit 1; }

mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

echo "[backup] dumping MongoDB to ${BACKUP_DIR}/mongodb.archive.gz"
mongodump --uri="${MONGODB_URI}" --archive="${BACKUP_DIR}/mongodb.archive.gz" --gzip --quiet

mkdir -p "${UPLOADS_DIR}/products" "${UPLOADS_DIR}/banners"
echo "[backup] archiving uploads from ${UPLOADS_DIR}"
tar -czf "${BACKUP_DIR}/uploads.tar.gz" -C "${UPLOADS_DIR}" products banners

if command -v sha256sum >/dev/null 2>&1; then
  (cd "${BACKUP_DIR}" && sha256sum mongodb.archive.gz uploads.tar.gz > SHA256SUMS)
elif command -v shasum >/dev/null 2>&1; then
  (cd "${BACKUP_DIR}" && shasum -a 256 mongodb.archive.gz uploads.tar.gz > SHA256SUMS)
fi

if [[ "${RETENTION_DAYS}" =~ ^[0-9]+$ ]] && [[ "${RETENTION_DAYS}" -gt 0 ]]; then
  find "${BACKUP_ROOT}" -mindepth 1 -maxdepth 1 -type d -mtime +"${RETENTION_DAYS}" -exec rm -rf {} + 2>/dev/null || true
fi

echo "[backup] completed: ${BACKUP_DIR}"
