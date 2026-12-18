# OAK Shield

Comparable-sales grids an assessor can walk an appellant through, built on the
[opengrids engine](../README.md) in this repository. A desktop app for Windows (and Linux), in the family of
[OAK box](https://github.com/larsiusprime/oakbox): no Python or notebooks needed.

Early work. See [AGENTS.md](AGENTS.md) for how the code is written and [SPEC.md](SPEC.md) for what it does.

## Run from source

Needs [uv](https://docs.astral.sh/uv/) and [Node.js](https://nodejs.org/) 22. uv fetches Python 3.11 itself.

In the `app` folder, one script brings the dependencies up to date, builds the page and opens the app. Run it again
after pulling changes:

- Windows: `run.bat` (double-click it, or run it from a terminal)
- Linux or macOS: `./run.sh`

Options go on to the app: `--browser` opens it in a browser instead of a window. The steps it runs:

```sh
cd app
uv sync                                          # Python dependencies, the engine from this repository
cd web && npm ci && npm run build && cd ..       # the UI, built into src/oakshield/web
uv run python -X utf8 -m oakshield               # opens the app window (--browser for a browser instead)
```

MIT licensed. The opengrids engine it's built on is Apache-2.0 (see the repository's root).
