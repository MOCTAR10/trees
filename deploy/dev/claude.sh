#!/usr/bin/env bash
# Claude Code on the development server, as root: bash deploy/dev/claude.sh
# Account « claude »: no root, no Docker group, owner of the development copy only.
# SSH_KEY="ssh-ed25519 …" opens the account to that key. Safe to run again.
set -euo pipefail

APP_DIR="${APP_DIR:-/var/www/trees-dev}"
HERE="$(cd "$(dirname "$0")" && pwd)"
# 1000 is taken: it owns the published APK and the phone updates.
ID=2000
HOME_DIR=/home/claude

getent passwd claude >/dev/null || useradd --create-home --shell /bin/bash --uid "$ID" claude
install -d -o claude -g claude -m 700 "$HOME_DIR/.ssh"
install -d -o claude -g claude "$HOME_DIR/shots"
if [ -n "${SSH_KEY:-}" ]; then
  touch "$HOME_DIR/.ssh/authorized_keys"
  grep -qxF "$SSH_KEY" "$HOME_DIR/.ssh/authorized_keys" || echo "$SSH_KEY" >> "$HOME_DIR/.ssh/authorized_keys"
  chown claude:claude "$HOME_DIR/.ssh/authorized_keys"
  chmod 600 "$HOME_DIR/.ssh/authorized_keys"
fi

command -v tmux >/dev/null || apt-get install -y -qq tmux
install -m 755 -o root -g root "$HERE/trees-dev" /usr/local/bin/trees-dev
echo 'claude ALL=(root) NOPASSWD: /usr/local/bin/trees-dev' > /etc/sudoers.d/claude-dev
chmod 440 /etc/sudoers.d/claude-dev
visudo -cf /etc/sudoers.d/claude-dev >/dev/null

# The .env stays with root: Docker reads it, the account does not need it.
chown -R claude:claude "$APP_DIR"
chown root:root "$APP_DIR/.env"
chmod 600 "$APP_DIR/.env"
git config --system --get-all safe.directory | grep -qxF "$APP_DIR" || git config --system --add safe.directory "$APP_DIR"

if ! docker inspect trees_dev_browser >/dev/null 2>&1; then
  docker run -d --name trees_dev_browser --restart unless-stopped --network host --ipc host \
    -v "$HOME_DIR/shots:/shots" -w /shots mcr.microsoft.com/playwright:v1.66.1-noble sleep infinity >/dev/null
fi

sudo -iu claude bash -s <<'USER'
set -euo pipefail
[ -x ~/.local/bin/claude ] || curl -fsSL https://claude.ai/install.sh | bash
grep -q '.local/bin' ~/.profile || echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.profile
grep -q '^alias trees-dev=' ~/.bashrc || echo 'alias trees-dev="sudo trees-dev"' >> ~/.bashrc
[ -f ~/.ssh/github ] || ssh-keygen -q -t ed25519 -N '' -C claude-trees-dev -f ~/.ssh/github
[ -f ~/.ssh/config ] || printf 'Host github.com\n  IdentityFile ~/.ssh/github\n  IdentitiesOnly yes\n' > ~/.ssh/config
ssh-keygen -F github.com >/dev/null || ssh-keyscan -t ed25519 github.com 2>/dev/null >> ~/.ssh/known_hosts
USER
cat > /usr/local/bin/foresterie <<'RUN'
#!/usr/bin/env bash
# Opens the Claude Code session, or comes back to it when it is already running.
exec tmux new-session -A -s foresterie -c /var/www/trees-dev "$HOME/.local/bin/claude"
RUN
chmod 755 /usr/local/bin/foresterie
echo "Clé à ajouter sur GitHub (dépôt → Settings → Deploy keys, avec « Allow write access ») :"
cat "$HOME_DIR/.ssh/github.pub"
