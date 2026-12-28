#!/bin/sh
set -eu
cd "$(dirname "$0")"
exec docker run --rm --name termoficare-publisher --platform linux/arm64 \
  --security-opt seccomp=unconfined --user "$(id -u):$(id -g)" \
  -v "$PWD/publisher:/repo" -w /repo \
  -v "$PWD/pending:/pending" -v "$PWD/deno-cache:/deno-dir" -e DENO_DIR=/deno-dir \
  -e HOME=/tmp --env-file "$PWD/token.env" -e SCRAPER_NAME="$1" \
  -e GIT_CONFIG_COUNT=1 -e GIT_CONFIG_KEY_0=credential.https://github.com.helper \
  -e 'GIT_CONFIG_VALUE_0=!gh auth git-credential' \
  termoficare-scraper deno task scrape /pending
