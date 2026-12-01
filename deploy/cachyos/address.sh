# Sourced by the install scripts: the classroom address, read from sveltekit/.env.
# PUBLIC_POCKETBASE_URL there is the one place the address is set (e.g. http://a1.local); the app is
# built with it, and the services and Caddy use the same address.
# Sets ADDRESS (e.g. http://a1.local) and HOSTNAME_ONLY (e.g. a1.local), or exits with a message.

ENV_FILE="${MM_ENV_FILE:-$REPO/sveltekit/.env}"
if [[ ! -f "$ENV_FILE" ]]; then
	echo "No $ENV_FILE yet. Set the address first, e.g. (in the checkout folder):" >&2
	echo "  echo 'PUBLIC_POCKETBASE_URL=http://a1.local' > sveltekit/.env" >&2
	exit 1
fi
ADDRESS="$(sed -n 's/^[[:space:]]*PUBLIC_POCKETBASE_URL[[:space:]]*=[[:space:]]*//p' "$ENV_FILE" | tail -n 1 | tr -d "\"'\r" | sed 's/[[:space:]]*$//; s#/*$##')"
if [[ ! "$ADDRESS" =~ ^http://([A-Za-z0-9][A-Za-z0-9.-]*)$ ]]; then
	echo "PUBLIC_POCKETBASE_URL in $ENV_FILE is '${ADDRESS}'." >&2
	echo "For the classroom server it must be http:// and the PC's name, with no port, e.g. http://a1.local" >&2
	exit 1
fi
HOSTNAME_ONLY="${BASH_REMATCH[1]}"
