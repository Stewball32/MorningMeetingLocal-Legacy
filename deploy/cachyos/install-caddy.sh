#!/bin/bash
# Puts Caddy on port 80 in front of Morning Meeting, for the address in sveltekit/.env
# (PUBLIC_POCKETBASE_URL, e.g. http://a1.local): it fills in deploy/cachyos/Caddyfile, checks it,
# keeps a copy of the old /etc/caddy/Caddyfile, installs the new one and (re)starts Caddy.
# Only requests for that address are answered; anything else on the PC (e.g. a cloudflared tunnel)
# is left alone.
#   sudo bash deploy/cachyos/install-caddy.sh          install
#   bash deploy/cachyos/install-caddy.sh --print       only show the file it would install
set -euo pipefail

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# shellcheck source=deploy/cachyos/address.sh
source "$REPO/deploy/cachyos/address.sh"

PRINT=no
for arg in "$@"; do
	case "$arg" in
		--print) PRINT=yes ;;
		*) echo "Unknown option: $arg (the only option is --print)" >&2; exit 2 ;;
	esac
done

render() {
	local line
	while IFS= read -r line || [[ -n $line ]]; do
		printf '%s\n' "${line//@ADDRESS@/$ADDRESS}"
	done < "$REPO/deploy/cachyos/Caddyfile"
}

if [[ $PRINT == yes ]]; then
	render
	exit 0
fi

if [[ $EUID -ne 0 ]]; then
	echo "Run this with sudo: sudo bash deploy/cachyos/install-caddy.sh" >&2
	exit 1
fi
if ! command -v caddy >/dev/null 2>&1; then
	echo "Caddy isn't installed: sudo pacman -S caddy" >&2
	exit 1
fi

NEW="$(mktemp /etc/caddy/Caddyfile.new.XXXXXX 2>/dev/null || mktemp)"
trap 'rm -f "$NEW"' EXIT
render > "$NEW"
echo "Checking the new Caddy file for $ADDRESS ..."
caddy validate --config "$NEW" --adapter caddyfile

mkdir -p /etc/caddy
if [[ -f /etc/caddy/Caddyfile ]]; then
	if [[ ! -f /etc/caddy/Caddyfile.orig ]]; then
		cp -p /etc/caddy/Caddyfile /etc/caddy/Caddyfile.orig
		echo "Kept the old file as /etc/caddy/Caddyfile.orig"
	else
		cp -p /etc/caddy/Caddyfile "/etc/caddy/Caddyfile.$(date +%Y%m%d-%H%M%S)"
	fi
fi
install -m 0644 "$NEW" /etc/caddy/Caddyfile
systemctl enable --now caddy
systemctl reload caddy
sleep 1
systemctl --no-pager --lines=0 status caddy | grep -E 'Active:' || true
echo
echo "Done: Morning Meeting is at $ADDRESS (the iPads: $ADDRESS/pad, the dashboard: $ADDRESS/_/)."
