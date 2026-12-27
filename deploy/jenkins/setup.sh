#!/usr/bin/env bash
# Setup of Jenkins (Android builds, over-the-air updates) in its own folder, as root, from any checkout.
# Usage: JENKINS_HOST=jenkins.greenleaves.ga [PUBLISH=1] bash deploy/jenkins/setup.sh
# Without PUBLISH=1 Jenkins only listens on 127.0.0.1:8080 (SSH tunnel). Run again with PUBLISH=1 once the
# domain points to this server: nginx + TLS. Idempotent: existing keys and passwords are kept.
# Secrets are generated here, stay in /etc/trees (root + uid 1000 only) and are never committed.
set -euo pipefail

APP_DIR="${APP_DIR:-/var/www/trees}"
JENKINS_HOST="${JENKINS_HOST:?JENKINS_HOST requis (ex. jenkins.greenleaves.ga)}"
APP_URL="${APP_URL:-https://greenleaves.ga}"
JENKINS_DIR="${JENKINS_DIR:-/var/www/jenkins}"
PUBLISH="${PUBLISH:-0}"
cd "$(dirname "$0")/../.."
if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sh
fi

secret() { openssl rand -base64 48 | tr -dc 'A-Za-z0-9' | head -c "$1"; }
mkdir -p /etc/trees/android /etc/trees/updates /var/www/trees-apk /var/www/trees-updates
chmod 700 /etc/trees/updates
chown 1000:1000 /var/www/trees-apk /var/www/trees-updates

# Key of the public app's gateway; empty until that app is installed (run this script again then).
api_key=$(grep -E '^API_KEY=' "$APP_DIR/.env" 2>/dev/null | cut -d= -f2- || true)
if [ ! -f /etc/trees/jenkins.env ]; then
  (umask 077 && {
    echo "JENKINS_HOST=$JENKINS_HOST"
    echo "JENKINS_ADMIN_PASSWORD=$(secret 24)"
    echo "EXPO_PUBLIC_API_URL=$APP_URL"
    echo "EXPO_PUBLIC_API_KEY=$api_key"
    echo "ANDROID_KEY_ALIAS=foresterie"
    echo "ANDROID_KEYSTORE_PASSWORD=$(secret 32)"
  } > /etc/trees/jenkins.env)
  chmod 600 /etc/trees/jenkins.env
  echo "jenkins.env créé (mot de passe admin et clé de signature dans /etc/trees/jenkins.env)"
elif [ -n "$api_key" ]; then
  sed -i "s|^EXPO_PUBLIC_API_KEY=.*|EXPO_PUBLIC_API_KEY=$api_key|" /etc/trees/jenkins.env
fi
[ -n "$api_key" ] || echo "!! Application publique absente : clé de passerelle vide, relancer ce script après son installation"

if [ ! -f /etc/trees/updates/private-key.pem ]; then
  (umask 077 && openssl req -x509 -newkey rsa:2048 -nodes -days 3650 -sha256 \
    -keyout /etc/trees/updates/private-key.pem -out /etc/trees/updates/certificate.pem \
    -subj "/CN=Foresterie Numerique OTA/O=Green Leaves/C=GA" \
    -addext "keyUsage=critical,digitalSignature" -addext "extendedKeyUsage=critical,codeSigning" 2>/dev/null)
  echo "Clé des mises à jour créée : /etc/trees/updates/private-key.pem — À SAUVEGARDER hors du serveur"
  echo "Copier /etc/trees/updates/certificate.pem dans mobile/certs/ et changer runtimeVersion (nouvel APK)"
fi

if [ ! -f /etc/trees/android/release.keystore ]; then
  pass=$(grep -E '^ANDROID_KEYSTORE_PASSWORD=' /etc/trees/jenkins.env | cut -d= -f2-)
  docker run --rm -v /etc/trees/android:/out eclipse-temurin:17-jdk keytool -genkeypair -v \
    -keystore /out/release.keystore -alias foresterie -keyalg RSA -keysize 4096 -validity 10000 \
    -storepass "$pass" -keypass "$pass" \
    -dname "CN=Foresterie Numerique, O=Green Leaves, L=Libreville, C=GA" > /dev/null
  chown 1000:1000 /etc/trees/android/release.keystore
  chmod 400 /etc/trees/android/release.keystore
  echo "Clé de signature créée : /etc/trees/android/release.keystore — À SAUVEGARDER hors du serveur"
fi

if [ "$PUBLISH" = 1 ]; then
echo "== nginx : $JENKINS_HOST et téléchargement de l'APK"
sed "s/__DOMAIN__/$JENKINS_HOST/g" deploy/jenkins/nginx-jenkins.conf > /etc/nginx/sites-available/trees-jenkins.conf
ln -sf /etc/nginx/sites-available/trees-jenkins.conf /etc/nginx/sites-enabled/trees-jenkins.conf
cp deploy/nginx/trees-apk.snippet /etc/nginx/snippets/trees-apk.conf
[ ! -f /etc/nginx/sites-available/trees.conf ] || grep -q "snippets/trees-apk.conf" /etc/nginx/sites-available/trees.conf \
  || sed -i "0,/location \/ {/s//include snippets\/trees-apk.conf;\n\n    location \/ {/" /etc/nginx/sites-available/trees.conf
nginx -t && systemctl reload nginx
if ! certbot certificates 2>/dev/null | grep -q "Domains: $JENKINS_HOST"; then
  certbot --nginx --non-interactive --agree-tos --redirect --register-unsafely-without-email -d "$JENKINS_HOST" \
    || echo "!! Certificat non obtenu pour $JENKINS_HOST (DNS ?) — relancer ce script plus tard"
fi
fi

echo "== Jenkins ($JENKINS_DIR)"
mkdir -p "$JENKINS_DIR"
cp deploy/jenkins/{Dockerfile,casc.yaml,docker-compose.yml,plugins.txt} "$JENKINS_DIR/"
docker compose -p jenkins -f "$JENKINS_DIR/docker-compose.yml" up -d --build
echo "Jenkins : https://$JENKINS_HOST ou tunnel SSH vers 127.0.0.1:8080 (utilisateur admin, mot de passe dans /etc/trees/jenkins.env)"
