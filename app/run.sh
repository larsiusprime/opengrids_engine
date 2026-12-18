#!/usr/bin/env bash
# Builds OAK Shield from this checkout and opens it (Linux and macOS).
#   ./run.sh             build, then open the app window
#   ./run.sh --browser   build, then open it in a browser instead
# Any options are passed on to the app (python -m oakshield --help lists them).
# It brings the Python and web dependencies up to date, builds the page into src/oakshield/web, then starts the app.
# It runs no tests: the checks are in AGENTS.md. On Windows, use run.bat.
set -euo pipefail
cd "$(dirname "$0")"

need() { command -v "$1" >/dev/null 2>&1 || { echo "$1 is needed: $2" >&2; exit 1; }; }
need uv https://docs.astral.sh/uv/
need npm https://nodejs.org/

echo "Python dependencies..."
uv sync

# npm ci only when package-lock.json changed since the last install (a copy of it is kept in node_modules).
if ! cmp -s web/package-lock.json web/node_modules/.oakshield-lock.json; then
  echo "Web dependencies..."
  (cd web && npm ci && cp package-lock.json node_modules/.oakshield-lock.json)
fi

echo "Building the page..."
(cd web && npm run build)

echo "Starting OAK Shield..."
exec uv run python -X utf8 -m oakshield "$@"
