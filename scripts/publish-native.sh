#!/bin/sh
set -eu
cd "$(dirname "$0")"
export PATH="$PWD:$PATH" DENO_DIR="$PWD/deno-cache" SCRAPER_NAME="$1"
export GH_TOKEN="$(sed -n 's/^GH_TOKEN=//p' token.env)"
export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=credential.https://github.com.helper
export GIT_CONFIG_VALUE_0='!gh auth git-credential'
cd publisher
exec deno task scrape ../pending
