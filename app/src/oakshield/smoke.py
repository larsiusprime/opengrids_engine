"""End-to-end smoke test, run by CI on each platform with the bundled Python (SPEC D9).

Usage: python -m oakshield.smoke [--port N]

1. Engine: build the engine's synthetic county (``opengrids.demo``), check it, build a grid for one parcel and
   write it to Parquet. This proves the bundle's numpy, pandas, scikit-learn and pyarrow load and work.
2. App: start the app service without a window, check the page's script is served as JavaScript, create a
   project, read it back and delete it.

Offline: nothing is downloaded. Uses a throwaway OAKSHIELD_HOME unless one is set.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path


def engine(out: Path) -> None:
    import pandas as pd
    from opengrids import CompGridEngine
    from opengrids.demo import make_demo

    t0 = time.time()
    dataset, universe = make_demo(n_parcels=1500)
    engine = CompGridEngine(dataset, config={"grid": {"size": 4}})
    report = engine.check()
    grid = engine.grid(universe["key"].iloc[42])
    frame = grid.to_frame()
    comps = len(grid.to_dict()["comps"])
    if comps < 1:
        raise SystemExit("ENGINE: the grid has no comps")
    json.dumps(grid.to_dict())  # the app sends it as JSON
    # Parquet through pyarrow, as projects read and write it; text columns too (pandas 3's str dtype).
    path = out / "grid.parquet"
    frame.reset_index().astype(str).to_parquet(path)
    if len(pd.read_parquet(path)) != len(frame):
        raise SystemExit("ENGINE: the grid didn't survive Parquet")
    print(f"ENGINE OK: {comps} comps in {time.time() - t0:.1f}s; check: {str(report).splitlines()[0]}", flush=True)


def _call(base: str, method: str, path: str, body: dict | None = None) -> dict:
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(base + path, data=data, method=method, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=60) as resp:
        text = resp.read().decode("utf-8")
    return json.loads(text) if text else {}


def _check_ui(base: str) -> None:
    """The page loads and its module script is served as JavaScript (a blank window otherwise)."""
    with urllib.request.urlopen(base + "/", timeout=30) as resp:
        html = resp.read().decode("utf-8")
    match = re.search(r'<script type="module"[^>]*src="([^"]+)"', html)
    if not match:
        raise SystemExit("The page has no module script: was the UI built into the wheel?")
    with urllib.request.urlopen(base + match.group(1), timeout=30) as resp:
        content_type = resp.headers.get("Content-Type", "")
    if "javascript" not in content_type:
        raise SystemExit(f"UI script served as {content_type!r}; browsers will refuse it")
    print(f"UI OK: {match.group(1)} served as {content_type}", flush=True)


def app(port: int) -> None:
    base = f"http://127.0.0.1:{port}"
    server = subprocess.Popen([sys.executable, "-X", "utf8", "-m", "oakshield", "--no-window", "--port", str(port)])
    try:
        for _ in range(240):
            try:
                v = _call(base, "GET", "/api/version")
                break
            except OSError:
                if server.poll() is not None:
                    raise SystemExit(f"App server exited with {server.returncode}") from None
                time.sleep(0.5)
        else:
            raise SystemExit("App server did not start")
        _check_ui(base)
        pid = _call(base, "POST", "/api/projects", {"name": "Smoke test – José’s grids"})["id"]
        got = _call(base, "GET", f"/api/projects/{pid}")
        if got["name"] != "Smoke test – José’s grids":
            raise SystemExit(f"The project came back as {got['name']!r}")
        _call(base, "DELETE", f"/api/projects/{pid}")
        print(f"APP OK: OAK Shield {v['version']}, engine {v['engine']}; a project made and deleted", flush=True)
    finally:
        server.terminate()
        server.wait(timeout=30)


def main() -> None:
    parser = argparse.ArgumentParser(prog="oakshield.smoke")
    parser.add_argument("--port", type=int, default=8799)
    args = parser.parse_args()
    os.environ.setdefault("OAKSHIELD_HOME", tempfile.mkdtemp(prefix="oakshield-smoke-"))
    # joblib/loky otherwise shells out to wmic (gone from new Windows) to count cores.
    os.environ.setdefault("LOKY_MAX_CPU_COUNT", str(max(1, (os.cpu_count() or 2) - 1)))
    t0 = time.time()
    engine(Path(tempfile.mkdtemp(prefix="oakshield-smoke-engine-")))
    app(args.port)
    print(f"SMOKE OK in {time.time() - t0:.0f}s", flush=True)


if __name__ == "__main__":
    from oakshield.net import use_system_certificates

    use_system_certificates()
    main()
