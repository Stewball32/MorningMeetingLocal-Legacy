#!/bin/bash
# Installs Morning Meeting's two systemd *user* services (PocketBase and the web app) for this
# checkout, and starts them, for the address in sveltekit/.env (PUBLIC_POCKETBASE_URL).
# Run it as yourself (not with sudo), from anywhere:
#   bash deploy/cachyos/install-services.sh            install and start
#   bash deploy/cachyos/install-services.sh --print    only show the two files it would install
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
SERVICES=(morning-meeting-pocketbase morning-meeting-web)

# shellcheck source=deploy/cachyos/address.sh
source "$REPO/deploy/cachyos/address.sh"

unit_text() { sed "s#@REPO@#${REPO}#g; s#@ADDRESS@#${ADDRESS}#g" "$REPO/deploy/cachyos/$1.service"; }

if [[ "${1:-}" == "--print" ]]; then
	for name in "${SERVICES[@]}"; do
		echo "=== $UNIT_DIR/$name.service"
		unit_text "$name"
	done
	exit 0
fi

if [[ $EUID -eq 0 ]]; then
	echo "Run this as yourself, without sudo (the services are your user's)." >&2
	exit 1
fi
if [[ ! -x "$REPO/pocketbase/pocketbase" ]]; then
	echo "PocketBase isn't in $REPO/pocketbase yet: run 'bash setup.sh' in $REPO first." >&2
	exit 1
fi
if [[ ! -f "$REPO/sveltekit/build/index.js" ]]; then
	echo "The app isn't built yet: in $REPO/sveltekit run 'pnpm build' first." >&2
	exit 1
fi

mkdir -p "$UNIT_DIR"
for name in "${SERVICES[@]}"; do
	unit_text "$name" > "$UNIT_DIR/$name.service"
	echo "Installed $UNIT_DIR/$name.service"
done
systemctl --user daemon-reload
systemctl --user enable "${SERVICES[@]}"
systemctl --user restart "${SERVICES[@]}"
sleep 3
systemctl --user --no-pager status "${SERVICES[@]}" | grep -E '●|Active:' || true

if ! loginctl show-user "$USER" --property=Linger 2>/dev/null | grep -q 'Linger=yes'; then
	echo
	echo "One more step, so they start at boot without anyone logging in:"
	echo "  sudo loginctl enable-linger $USER"
fi
