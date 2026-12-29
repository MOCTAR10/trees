#!/usr/bin/env bash
# Nightly backup of the database and the uploaded files, kept 14 days. Run by earthranger-backup.timer.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")/.."
BACKUP_DIR="${BACKUP_DIR:-/var/backups/earthranger}"
KEEP_DAYS="${KEEP_DAYS:-14}"

umask 077
mkdir -p "$BACKUP_DIR"
stamp=$(date -u +%Y%m%d-%H%M)
trap 'rm -f "$BACKUP_DIR"/*.part' EXIT
docker compose exec -T db pg_dump -U das -d das -Fc > "$BACKUP_DIR/das-$stamp.dump.part"
mv "$BACKUP_DIR/das-$stamp.dump.part" "$BACKUP_DIR/das-$stamp.dump"
docker compose exec -T api tar -C /var/lib/earthranger -czf - media > "$BACKUP_DIR/media-$stamp.tgz.part"
mv "$BACKUP_DIR/media-$stamp.tgz.part" "$BACKUP_DIR/media-$stamp.tgz"
find "$BACKUP_DIR" \( -name 'das-*.dump' -o -name 'media-*.tgz' \) -mtime +"$KEEP_DAYS" -delete
