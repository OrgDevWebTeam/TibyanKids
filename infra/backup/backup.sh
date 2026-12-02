#!/usr/bin/env bash
set -euo pipefail
: "${BACKUP_URI:?Set BACKUP_URI to the MongoDB connection string}"
OUT_DIR="${BACKUP_DIR:-./backups}"
UPLOADS="${UPLOAD_DIR:-./apps/api/uploads}"
STAMP="$(date +%Y%m%d-%H%M%S)"
mkdir -p "$OUT_DIR"

# 1. Database
docker run --rm --network host mongo:8 \
  mongodump --uri="$BACKUP_URI" --archive --gzip > "$OUT_DIR/db-$STAMP.archive.gz"

# 2. Uploaded files
[ -d "$UPLOADS" ] && tar -czf "$OUT_DIR/uploads-$STAMP.tar.gz" -C "$UPLOADS" .

echo "Backup done: $OUT_DIR/db-$STAMP.archive.gz"

# Keep the 14 newest of each kind
ls -1t "$OUT_DIR"/db-*.archive.gz | tail -n +15 | xargs -r rm --
ls -1t "$OUT_DIR"/uploads-*.tar.gz 2>/dev/null | tail -n +15 | xargs -r rm --
