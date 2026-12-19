"""The app service: a local HTTP API for the UI, plus the built UI itself.

Binds to 127.0.0.1 only. The UI talks to it over JSON (docs/ARCHITECTURE.md). Types are pydantic models, exported
as OpenAPI for the TypeScript client.
"""

from __future__ import annotations

import mimetypes
import os
import threading
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import Field

from oakshield import __version__, applog, profiler
from oakshield.errors import NotFound, NotReady
from oakshield.models import BaseModel
from oakshield.routes import app_settings, data, grids, projects, protests, rules

WEB_DIST = Path(__file__).parent / "web"

# Python guesses content types from the Windows registry, where other software often
# maps .js to text/plain; browsers then refuse to run the UI's module scripts. Pin the
# types of everything the UI ships.
UI_TYPES = {
    ".js": "text/javascript",
    ".mjs": "text/javascript",
    ".css": "text/css",
    ".html": "text/html",
    ".json": "application/json",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".wasm": "application/wasm",
}


def pin_ui_content_types() -> None:
    for ext, content_type in UI_TYPES.items():
        mimetypes.add_type(content_type, ext)


class Versions(BaseModel):
    version: str
    engine: str = Field(description="The opengrids engine's version.")


class LogInfo(BaseModel):
    folder: str
    file: str


class ClickRequest(BaseModel):
    """One request a slow click made: when it went out (seconds after the click) and how long its answer took."""

    method: str
    path: str
    at: float
    took: float
    status: int


class SlowClick(BaseModel):
    """A click (or key) in the window that took a while to settle: what was clicked, on which page, from the click to
    the screen drawn with every answer it asked for; the requests it made, and the time the window itself was busy
    (scripts and drawing; None where the browser can't say)."""

    what: str
    page: str
    took: float
    requests: list[ClickRequest]
    busy: float | None
    neither: float | None  # seconds with no request out and the window not busy: waiting between them
    cut_short: bool = False  # another click came while it was still waiting for answers


def _engine_version() -> str:
    import opengrids

    return opengrids.__version__


def _warm_engine() -> None:
    import opengrids  # noqa: F401  (pandas and scikit-learn: a second or two)


@asynccontextmanager
async def _lifespan(_app: FastAPI) -> AsyncIterator[None]:
    # Importing the engine takes a moment; start it now so the first project opened doesn't wait.
    threading.Thread(target=_warm_engine, daemon=True).start()
    applog.logger().info("OAK Shield %s started (opengrids %s)", __version__, _engine_version())
    yield


# Seconds: a request taking longer is written to the log, with where its time went (profiler). OAKSHIELD_SLOW changes
# it, to see what quicker requests spend their time on.
SLOW = float(os.environ.get("OAKSHIELD_SLOW", "1.0"))


def create_app() -> FastAPI:
    pin_ui_content_types()
    # The API's own version, not the app's (that's /api/version): web/openapi.json is checked in, and shouldn't
    # change with every release.
    app = FastAPI(title="OAK Shield", version="1", lifespan=_lifespan)

    # What a route didn't catch itself: an earlier step to do first (409), or something not there (404), in the
    # same shape as an HTTPException's answer. Anything else is a bug: a 500, its traceback in the log.
    @app.exception_handler(NotReady)
    def not_ready(_request: Request, e: NotReady) -> JSONResponse:
        return JSONResponse({"detail": str(e)}, status_code=409)

    @app.exception_handler(NotFound)
    def not_found(_request: Request, e: NotFound) -> JSONResponse:
        return JSONResponse({"detail": f"Not found: {e}"}, status_code=404)

    # Anything else is a bug: its traceback goes to OAK Shield's log (applog), and the page gets a reference to it,
    # with what failed, to copy. Starlette still raises it afterwards, so a console shows it too.
    @app.exception_handler(Exception)
    def failed(request: Request, e: Exception) -> JSONResponse:
        return JSONResponse(
            {"detail": None, "failure": applog.failure(request.method, request.url.path, e)}, status_code=500
        )

    # Slow requests are written to the log, with how long they took, how many others were under way (they share the
    # computer), and where their time went (profiler): what a slow click spent its time on can be read there afterwards.
    under_way = {"n": 0}

    @app.middleware("http")
    async def timed(request: Request, call_next):  # noqa: ANN001, ANN202 - Starlette's own types
        api = request.url.path.startswith("/api/")
        start = time.perf_counter()
        under_way["n"] += 1
        others = under_way["n"] - 1
        key = profiler.start(request.scope) if api else None
        try:
            return await call_next(request)
        finally:
            under_way["n"] -= 1
            took = time.perf_counter() - start
            looks = profiler.finish(key) if key is not None else None
            if api and took >= SLOW:
                where = profiler.report(looks, took) if looks else ""
                applog.logger().info(
                    "slow: %s %s took %.1f s (%d other requests under way)%s",
                    request.method,
                    request.url.path,
                    took,
                    others,
                    "\n" + where if where else "",
                )

    @app.post("/api/log/slow-click")
    def slow_click(click: SlowClick) -> None:
        """The window's own record of a click that took a while to settle (web/src/lib/perf.ts), into the log."""
        lines = [
            f"slow click: {click.what!r} on {click.page} took {click.took:.1f} s to settle"
            + (" (another click came meanwhile)" if click.cut_short else "")
        ]
        spans = sorted((r.at, r.at + r.took) for r in click.requests)
        covered, end = 0.0, 0.0
        for a, b in spans:
            if b > end:
                covered += b - max(a, end)
                end = b
        busy = "" if click.busy is None else f", the window busy {click.busy:.1f} s"
        lines.append(
            f"  {len(click.requests)} requests, the service answering {covered:.1f} s of it{busy},"
            f" {click.neither if click.neither is not None else max(0.0, click.took - covered):.1f} s neither"
        )
        lines += [
            f"  +{r.at:5.1f} s  {r.took:5.1f} s  {r.method} {r.path} {r.status}"
            for r in sorted(click.requests, key=lambda r: r.at)
        ]
        applog.logger().info("\n".join(lines))

    @app.get("/api/log")
    def log_info() -> LogInfo:
        """Where OAK Shield's log is."""
        return LogInfo(folder=str(applog.log_dir()), file=str(applog.log_file()))

    @app.post("/api/log/open")
    def log_open() -> None:
        """Show the log's folder in the file manager."""
        applog.open_folder()

    @app.get("/api/version")
    def version() -> Versions:
        return Versions(version=__version__, engine=_engine_version())

    # FastAPI matches routes in the order they're registered: the SPA's catch-all comes after them all.
    app.include_router(app_settings.router)
    app.include_router(projects.router)
    app.include_router(data.router)
    app.include_router(grids.router)
    app.include_router(protests.router)
    app.include_router(rules.router)

    if WEB_DIST.exists():
        app.mount("/assets", StaticFiles(directory=WEB_DIST / "assets"), name="assets")

        @app.get("/{path:path}", include_in_schema=False)
        def spa(path: str) -> Any:
            candidate = WEB_DIST / path
            if path and candidate.is_file():
                return FileResponse(candidate)
            return FileResponse(WEB_DIST / "index.html")

    # Every route's work is known to be its request's, for a slow one's report of where its time went.
    profiler.install()
    return app
