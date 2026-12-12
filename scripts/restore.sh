#!/usr/bin/env bash
set -euo pipefail

# DrDo.vn — Restore MongoDB Atlas & /uploads
# Usage: MONGODB_URI="mongodb+srv://..." UPLOADS_DIR="./apps/api/uploads" ./scripts/restore.sh /var/backups/drdovn/20261212-020000

if [[ $# -lt 1 ]]; then
  echo "Usage: $0 <backup_dir>" >&2
  exit 1
fi

BACKUP_DIR="$1"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

MONGODB_URI="${MONGODB_URI:?MONGODB_URI is required}"
UPLOADS_DIR="${UPLOADS_DIR:-${REPO_ROOT}/apps/api/uploads}"
HEALTHCHECK_URL="${HEALTHCHECK_URL:-}"
SOURCE_DB="${SOURCE_DB:-}"
TARGET_DB="${TARGET_DB:-}"

command -v mongorestore >/dev/null 2>&1 || { echo "[restore] error: mongorestore is not installed" >&2; exit 1; }
command -v tar >/dev/null 2>&1 || { echo "[restore] error: tar is not installed" >&2; exit 1; }

[[ -f "${BACKUP_DIR}/mongodb.archive.gz" ]] || { echo "[restore] missing mongodb.archive.gz in ${BACKUP_DIR}" >&2; exit 1; }
[[ -f "${BACKUP_DIR}/uploads.tar.gz" ]] || { echo "[restore] missing uploads.tar.gz in ${BACKUP_DIR}" >&2; exit 1; }

if [[ -f "${BACKUP_DIR}/SHA256SUMS" ]]; then
  echo "[restore] verifying checksums..."
  if command -v sha256sum >/dev/null 2>&1; then
    (cd "${BACKUP_DIR}" && sha256sum -c SHA256SUMS)
  elif command -v shasum >/dev/null 2>&1; then
    (cd "${BACKUP_DIR}" && shasum -a 256 -c SHA256SUMS)
  fi
fi

echo "[restore] restoring MongoDB from ${BACKUP_DIR}/mongodb.archive.gz"
MONGORESTORE_ARGS=(--uri="${MONGODB_URI}" --archive="${BACKUP_DIR}/mongodb.archive.gz" --gzip --drop --quiet)
if [[ -n "${SOURCE_DB}" && -n "${TARGET_DB}" ]]; then
  echo "[restore] remapping namespace ${SOURCE_DB}.* -> ${TARGET_DB}.*"
  MONGORESTORE_ARGS+=(--nsFrom="${SOURCE_DB}.*" --nsTo="${TARGET_DB}.*")
fi
mongorestore "${MONGORESTORE_ARGS[@]}"

echo "[restore] restoring uploads into ${UPLOADS_DIR}"
mkdir -p "${UPLOADS_DIR}"
tar -xzf "${BACKUP_DIR}/uploads.tar.gz" -C "${UPLOADS_DIR}"

if [[ -n "${HEALTHCHECK_URL}" ]]; then
  echo "[restore] checking health endpoint: ${HEALTHCHECK_URL}"
  curl -fsS "${HEALTHCHECK_URL}" >/dev/null
  echo "[restore] healthcheck OK"
fi

echo "[restore] completed from ${BACKUP_DIR}"
