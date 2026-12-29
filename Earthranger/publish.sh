#!/usr/bin/env bash
# Opens EarthRanger to the internet (nginx + HTTPS) and starts the nightly backup, as root, after setup.sh.
# Safe to run again.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
[ "$(id -u)" = 0 ] || { echo "À lancer en root : sudo bash $0"; exit 1; }
[ -f .env ] || { echo "Lancer d'abord setup.sh"; exit 1; }
. ./.env

curl -fsS -o /dev/null "http://localhost:$LOCAL_PORT/api/v1.0/status" \
  || { echo "EarthRanger ne répond pas sur le port $LOCAL_PORT : relancer setup.sh"; exit 1; }

site=/etc/nginx/sites-available/earthranger.conf
# certbot writes the HTTPS part in this file: do not overwrite it
if [ ! -f "$site" ]; then
  sed "s/__DOMAIN__/$FQDN/g; s/__PORT__/$LOCAL_PORT/g" deploy/nginx-earthranger.conf > "$site"
fi
ln -sf "$site" /etc/nginx/sites-enabled/earthranger.conf
nginx -t || { rm /etc/nginx/sites-enabled/earthranger.conf; echo "Configuration nginx refusée : site retiré"; exit 1; }
systemctl reload nginx
if ! grep -q ssl_certificate "$site"; then
  certbot --nginx --non-interactive --agree-tos --redirect --register-unsafely-without-email -d "$FQDN"
fi

sed "s|__DIR__|$PWD|g" deploy/earthranger-backup.service > /etc/systemd/system/earthranger-backup.service
cp deploy/earthranger-backup.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable --now earthranger-backup.timer
systemctl start earthranger-backup.service

curl -fsS -o /dev/null "https://$FQDN/api/v1.0/status" && echo "En ligne : https://$FQDN"
ls -lh /var/backups/earthranger
