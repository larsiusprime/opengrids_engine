# Guidance for coding agents (OAK Shield)

OAK Shield is a desktop app, and **most of its users are on Windows**. Develop and test on Linux, but write for
Windows first. Its users are assessors, and it is often used live, in front of an appellant. The product spec is
[SPEC.md](SPEC.md) (decisions D1…, the plan, open items); docs/ARCHITECTURE.md is how the code is built. Change both
with the code they describe. Keep a decision's number when you change it, because the code cites them.

OAK Shield started as a copy of [OAK box](https://github.com/larsiusprime/oakbox)'s shell (D2). Its rules are OAK box's
rules: what's below is the short form. When a question isn't answered here, do what OAK box does and say so in the
commit. A piece copied from OAK box keeps its name, so a fix there can be carried here.

## Engine or app?

The engine (`../src/opengrids`) is ours to change, in this repository. Anything generally useful (a check, a
statistic, a way to explain an adjustment) goes in the engine, so library users get it too. It's added as a setting
that's off by default and stays free of app code. The app keeps what only an app needs: screens, wording, projects on
disk, and the user's choices turned into the engine's config. The app never imports OpenAVMKit (D6). It reads
OpenAVMKit's and OAK box's output files.

## Windows: text is always UTF-8 (non-negotiable)

- **Every text read and write says `encoding="utf-8"`**: `open()`, `read_text()`/`write_text()`, `subprocess` with
  `text=True` (and `errors="replace"`). `tests/test_encoding.py` fails on any that doesn't, in the app and the engine.
- **Files the user brings** may not be UTF-8 (Excel writes cp1252, sometimes with a BOM). Read them as their files
  are, never as the computer's default.
- **The app runs in UTF-8 mode** (`-X utf8`). The launchers start it that way, and a new launcher or subprocess does
  the same.
- **Also Windows:** paths with spaces and non-ASCII letters (`C:\Users\José\Documents\OAK Shield`); `pathlib`, never
  string paths; `os.replace`, not `os.rename`; a file open in Excel can't be replaced (say so, don't crash).
- **Check it:** `PYTHONUTF8=0 PYTHONCOERCECLOCALE=0 LC_ALL=C LANG=C uv run pytest -q tests`

## Shared helpers and saving

- A helper two modules or screens need lives in a shared place: `web/src/lib/` (`format.ts` for numbers, money and
  dates; `hooks.ts`; `route.ts`; `colours.ts`) and `web/src/components/`. Never put it in one screen for another to
  import.
- A route that changes a project does it inside `with editing(project_id) as project:` (`routes/common.py`), so two
  changes at once can't undo each other. App settings change inside `with appsettings.changing() as s:`.
- What a request names that isn't there raises `errors.NotFound` (404), and what has to happen first raises
  `errors.NotReady` (409). Routes catch those, never `LookupError`, so a bug stays a 500.

## Screens

- **Every action is acknowledged at once (non-negotiable).** A click shows a change instantly. Anything slow shows
  where its result will appear, with a Stop button and how long it should take (or how long it's been):
  `components/Activity.tsx`, `components/Waiting.tsx`. In front of an appellant, a click that seems to do nothing
  is worse than a slow one.
- **The look is OAK box's.** [docs/style-guide.html](docs/style-guide.html) is OAK box's style guide, copied. Use
  `ModalWindow` for every dialog (SPEC D19), `MoreMenu` for ⋯ (D17), and
  its buttons (`AddButton`, `RemoveButton` with Undo, `DeleteButton`, `CloseButton`, `SmallButton`, `ToolButton`),
  `.tbl` tables, `.pill`, `Callout`, `Tip`, `Val`, `MultiPick` and `Seg`. Take colours from the `:root` tokens or
  `lib/colours.ts`, never as hex in a rule. Tables use the width they're given; everything else is as wide as its
  content; no widget runs past its box.
- **Labels, not paragraphs (SPEC D20).** Short labels and headers; explanations go in a hover tooltip, not text on
  the page.
- **A box of choices saves when it closes**, once, and only if something changed.
- **Values from the user's files can be any length:** show them through `Val` or `short()`, never let one size a
  table or a dialog.
- **State outside React** is one immutable snapshot read with `useSyncExternalStore` (React Compiler can't see a
  mutable `Map` change).

## Wording

- Every word the page shows is in `web/src/wording/en.json` (ICU MessageFormat), imported as `t`. Never put a string
  literal in a screen. Plurals and choices live in the message. What needs code first goes in `say`
  (`wording/logic.ts`). After changing `en.json`, run `npm run wording:types`. Separators, `#` and number formats are
  wording too: go through a message or `lib/format`, never `" · "` in a screen. To edit wording in the running app,
  run `edit-wording.bat` (Windows) and Alt+click any text.
- **Copy is short.** A title, the choices, the values. No explanatory subtitles unless the screen can't be understood
  without one.
- **Dates (non-negotiable):** every date shown is YYYY-MM-DD.
- **The two datasets, by name:** 🌐 Parcel Universe (every parcel as it is now: subjects come from here) and
  💰 Sales Record (every sale: comps come from here). In running text, lower case: "in the sales record".
- An appellant may read the screen. Write plainly, without jargon a homeowner wouldn't know, and keep the
  technical name in a tooltip.

## Going online

Works offline (D7). Anything that goes online says what it sends, uses `oakshield.net.USER_AGENT`, and goes through
system certificates (`net.use_system_certificates()`, which each entry point calls first). No telemetry, and no
parcel data leaves the machine.

## Before pushing: what CI runs

From `app/`. Run all of it, not only the tests.

```sh
uv run ruff check src tests && uv run ruff format --check src tests && uv run pyright && uv run pytest -q tests
PYTHONUTF8=0 PYTHONCOERCECLOCALE=0 LC_ALL=C LANG=C uv run pytest -q tests
(cd web && npx biome check src && npx eslint src && npx tsc --noEmit && npm test)
# API types: regenerate and check nothing changed
uv run python -c "import json; from oakshield.app import create_app; print(json.dumps(create_app().openapi(), indent=1))" > web/openapi.json
(cd web && npm run -s api) && git diff --exit-code web/openapi.json web/src/api/schema.d.ts
(cd .. && uv run pytest -q)   # the engine
```

A change to what the user sees is also checked in the real app (`uv run python -X utf8 -m oakshield`), not only by
tests. `python -m oakshield --selftest-menus` drives the native window and its menus.
