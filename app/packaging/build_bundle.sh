#!/usr/bin/env bash
# Build the OAK Shield portable bundle for one platform. Runs on Linux. Copied from OAK box's
# (packaging/build_bundle.sh there); keep the two in step.
#
# Usage: app/packaging/build_bundle.sh <windows|linux>
#
# Output: app/dist/oakshield-<plat>/ plus a .zip (Windows) or .tar.gz (Linux)
#   python/         standalone CPython 3.11 (python-build-standalone)
#   site-packages   every dependency for that platform, from app/uv.lock, with the engine and the app as wheels
#   OAK Shield.exe  (Windows: packaging/launcher, built here with MinGW) / oakshield.sh (Linux) launcher
#   smoke.cmd|sh    end-to-end test (oakshield/smoke.py): a grid from the engine's demo county, then the app service
#
# No freezing: the interpreter and wheels are shipped as they are.
set -euo pipefail
cd "$(dirname "$0")/.."

PLATFORM=${1:?usage: build_bundle.sh <windows|linux>}
PBS="https://github.com/astral-sh/python-build-standalone/releases/download/20260718"
case "$PLATFORM" in
  windows)
    PY_ASSET="cpython-3.11.15%2B20260718-x86_64-pc-windows-msvc-install_only_stripped.tar.gz"
    UV_PLATFORM=x86_64-pc-windows-msvc
    NAME=oakshield-win64
    SITE=python/Lib/site-packages ;;
  linux)
    PY_ASSET="cpython-3.11.15%2B20260718-x86_64-unknown-linux-gnu-install_only_stripped.tar.gz"
    # manylinux_2_34 = glibc 2.34+: Ubuntu 22.04+, Debian 12+, RHEL/Rocky 9+, Fedora 35+.
    # (Qt's PySide6 wheels, for the native window, need 2.34.)
    UV_PLATFORM=x86_64-manylinux_2_34
    NAME=oakshield-linux-x86_64
    SITE=python/lib/python3.11/site-packages ;;
  *) echo "unknown platform: $PLATFORM" >&2; exit 2 ;;
esac

OUT=dist/$NAME
rm -rf "$OUT" "dist/$NAME.zip" "dist/$NAME.tar.gz"
mkdir -p "$OUT" build

[ -f "build/cpython-$PLATFORM.tar.gz" ] || curl -sSfL "$PBS/$PY_ASSET" -o "build/cpython-$PLATFORM.tar.gz"
tar -xzf "build/cpython-$PLATFORM.tar.gz" -C "$OUT"   # unpacks to $OUT/python

# The engine is this repository's root (a path dependency in pyproject.toml): built here as a wheel, as it is now.
rm -rf build/wheels && uv build -q --wheel --out-dir build/wheels ..

# The UI is built once (it's platform-independent) into src/oakshield/web, then shipped inside the oakshield wheel.
(cd web && npm ci --silent && npm run -s build)
uv build -q --wheel --out-dir build/wheels .

# Exact dependency set from the lockfile; the engine (`-e ../`) comes from its wheel above.
uv export --frozen --no-dev --no-emit-project --format requirements.txt | grep -v '^-e ' > build/requirements.txt
uv pip install -q \
  --python-platform "$UV_PLATFORM" --python-version 3.11 \
  --no-deps \
  --target "$OUT/$SITE" \
  -r build/requirements.txt build/wheels/opengrids_engine-*.whl build/wheels/oakshield-*.whl

# Linux: keep only the parts of Qt the window loads (about 270 MB less).
[ "$PLATFORM" = linux ] && python3 packaging/prune_qt.py "$OUT/$SITE"

# What the bundle never runs: libraries' test suites, headers, static libraries, stubs, pip and setuptools,
# Python's Tk, IDLE and ensurepip (packaging/strip_bundle.py says what it keeps and why).
python3 packaging/strip_bundle.py "$OUT" "$PLATFORM"

# The licences: the app's (MIT) and the engine's (Apache-2.0).
cp ../LICENSE "$OUT/LICENSE-opengrids.txt"
cp LICENSE "$OUT/LICENSE.txt"

if [ "$PLATFORM" = windows ]; then
  # OAK Shield.exe: starts python\pythonw.exe -X utf8 -m oakshield beside it, with OAK Shield's icon and version (the
  # Start menu's and the desktop's shortcut, and the portable bundle's double-click). Built with MinGW
  # (gcc-mingw-w64-x86-64); needs nothing but Windows' own libraries.
  VERSION=$(grep -m1 '^version = ' pyproject.toml | cut -d'"' -f2)
  NUMS=$(echo "$VERSION" | sed -E 's/[^0-9.].*//; s/\./,/g'),0
  NUMS=$(echo "$NUMS" | cut -d, -f1-4)
  x86_64-w64-mingw32-windres "-DVERSION=$NUMS" "-DVERSION_STR=\\\"$VERSION\\\"" \
    packaging/launcher/launcher.rc -O coff -o dist/launcher.res
  x86_64-w64-mingw32-gcc -O2 -Wall -Wextra -Werror -municode -mwindows -s \
    -o "$OUT/OAK Shield.exe" packaging/launcher/launcher.c dist/launcher.res
  rm -f dist/launcher.res
  cat > "$OUT/smoke.cmd" <<'CMD'
@echo off
rem End-to-end test: a grid from the engine's demo county, then the app service.
"%~dp0python\python.exe" -X utf8 -m oakshield.smoke || exit /b 1
CMD
  (cd dist && zip -qr "$NAME.zip" "$NAME")
  du -sh "$OUT" "dist/$NAME.zip"
else
  cat > "$OUT/oakshield.sh" <<'SH'
#!/bin/sh
# Start OAK Shield: a native Qt window, or a browser window if Qt can't open one here
# (it needs the desktop's usual display libraries, e.g. libEGL and libxcb-cursor on X11).
HERE=$(cd "$(dirname "$0")" && pwd)
exec "$HERE/python/bin/python3" -X utf8 -m oakshield "$@"
SH
  cat > "$OUT/smoke.sh" <<'SH'
#!/bin/sh
# End-to-end test: a grid from the engine's demo county, then the app service.
HERE=$(cd "$(dirname "$0")" && pwd)
exec "$HERE/python/bin/python3" -X utf8 -m oakshield.smoke
SH
  chmod +x "$OUT/oakshield.sh" "$OUT/smoke.sh"
  tar -czf "dist/$NAME.tar.gz" -C dist "$NAME"
  du -sh "$OUT" "dist/$NAME.tar.gz"
fi
