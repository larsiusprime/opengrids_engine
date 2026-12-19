# How OAK Shield is built

The shape is OAK box's. A Python server on 127.0.0.1 serves a React page into a native window.

## Processes and window

- `python -X utf8 -m oakshield` (`__main__.py`) starts uvicorn on a free local port and opens a pywebview window on
  it: WebView2 on Windows, Qt (PySide6) on Linux. `--browser` opens a browser instead; `--no-window --port N` runs
  the server alone; `--selftest-menus` drives the window and its menus and exits with the result.
- The menus are native (`menus.py` describes them; `winmenu.py` and `qtmenu.py` build them). A command reaches the
  page through `window.oakshieldMenu` (`web/src/menu.ts`). The page tells Python which commands are enabled.
- `applog.py` writes the log (Help › Open the log folder). `net.py` sets up system certificates and the user agent.
  `profiler.py` warms the engine's import in the background so the first grid is quick.

## Server (`src/oakshield/`)

- `app.py` builds the FastAPI app: the routers in `routes/`, `/api/version` (app and engine), and the built page
  from `web/` (copied there by `npm run build`).
- `routes/projects.py` (create, list with each project's lists, accounts and the day it was last opened, load a
  project folder from elsewhere, mark one opened, rename, delete to the trash, show in folder) and `routes/app_settings.py`
  (display, zoom, where projects are kept). `routes/common.py` has `load_project` and `editing`.
- `projects.py`: a project is a folder under the storage location (`Documents/OAK Shield` by default) with
  `oakshield.json` (id, name, revision, created) and `in/` for its files. Saves are atomic (`atomic.py`) and locked
  per project.
- `data.py`, `routes/data.py`: a project's data (SPEC §5): `data/models/<group>/` (a snapshot of an OpenAVMKit
  run as Parquet, per model group; a project from before groups has its `data/model/` moved on load), `data/addresses/`, `data/photos/` (an index of a folder left where it is), `data/sources.json` (what each
  came from), and `removed-<kind>/` for Undo. `dataset(project, group)` builds the engine's `Dataset` from a group's snapshot (fields that
  are codes marked categorical, the neighborhood as the spatial ladder), cached while its files don't change;
  `readiness()` is the engine's check of it. `facts()` says what each wizard step brought (parcels, address,
  location, neighborhood, assessed value, characteristics, sales, time adjustment), cached the same way. A parcel's
  street address comes from the address file if there is one, else from the project's own column
  (`ModelSource.address_column`, found at import). `match_key` matches parcel keys across files (`0030` = `30`).
- `grids.py`, `routes/grids.py`: one parcel's grid (SPEC §6). `find()` searches the model group's parcels by ID and
  address; `grid()` runs the engine's `CompGridEngine.grid` on the cached dataset and lays the result out in the row
  groups, with each parcel's address and whether it has a photo. `setup()` is a group's row grouping: `data/grid/<group>.json`
  if the user saved one (kept in step with the model's fields), else `suggest()`'s, by the fields' names.
- `rules.py`, `routes/rules.py`: a model group's comp rules and field rules (SPEC G6), `data/rules/<group>.json`.
  `config()` says them as the engine's config (a "widen to" limit is a peel `max_relax`, held when it's the start);
  `directions()` become the fields' expected impact in `data.dataset` (a dataset per set of directions, cached).
  `outside()` says where a sale falls outside the rules (the owner's comp).
- `prep.py`: a grid's comps chosen by hand (SPEC G5), `data/prep/<group>/<key>.json`. `grids.grid()` runs the rules'
  grid, then, if the parcel has one, the engine's `grid(key, comps=[…])` on the same rules, and marks each comp by
  who chose it; `set_comps`/`reset_comps`/`find_sale` back the grid's controls.
- `protests.py`, `routes/protests.py`: protest lists (SPEC §7), each `data/lists/<id>.json` (its name, file name, day
  added, the matching parcel keys in the file's order and the IDs that matched none); a removed list goes to
  `data/lists/removed/` until restored. `inspect()` picks the column whose IDs match the most parcels, across the
  model groups (`data.match_key`); `view()` gives each account its group and address.
- `tables.py`: reading users' tables (CSV as its file is written: UTF-8, UTF-16 or cp1252; Parquet; Excel), keys as
  text, never geometry.
- `appsettings.py`: the app's own settings, in the user's config folder (`oakshield/`): where projects are kept, the
  projects listed (id to folder), and the day each was last opened.
- `models.py`: the pydantic base. Every field is required in the API schema, so the generated types have no
  optional fields that are always there.

## Page (`web/`)

- React 19, Vite, TanStack Query, React Compiler. The API types are generated from the server's OpenAPI schema
  (`openapi.json` to `src/api/schema.d.ts`), so the page and the server type-check together.
- `src/lib/route.ts`: the address (`#/`, `#/new`, `#/projects/<id>`, and in a project its view: `…/setup[/<item>]`,
  `…/parcel/<group>/<key>`, `…/lists/<list>[/<group>/<key>]`). `src/App.tsx` picks the screen; `src/AppMenus.tsx`
  answers the menu commands. `inProject(id, view)` moves.
- `components/OakBand.tsx`: the lid (⌂, ⚙, the plate, a project's Setup and Present). `components/PickPath.tsx`: a
  folder, a data file or a project's `oakshield.json` from the window's dialog (`__main__._Picker`); in a plain
  browser the button is off.
- Screens: `HomeScreen` (SPEC G0: the oak boards and the projects), `NewProjectScreen`, `ProjectScreen` (G1: picks the
  view from the address). Its views: `ProjectHome` (the lists, or Which parcel? with `lib/recent.ts`'s parcels opened
  lately), `ListScreen` (§7: a list's accounts and a grid), `Grid` (`FindParcel`, `ParcelGrid`, `Present`;
  `api/grids.ts`) and `Setup` (SPEC §5: the checklist, each item's step in a dialog with `components/Steps.tsx`'s
  `StepPage`/`StepFoot`; `api/data.ts`). Its Grid rows item is `GridRows` (with the field rules), its Comp rules item
  `CompRules` (`api/rules.ts`). `Defend.tsx` holds a grid's hand controls: the ⋯ actions, Swap, Owner's comp, the
  Edited line and Reset. `lib/groups.ts` keeps the model group
  worked in, per project, for the session. `api/lists.ts` holds the lists' calls.
- `src/wording/en.json` holds every word, separators and suggested names included; `wording.gen.ts` types it.
  `wording/logic.ts`'s `say` holds what needs code first: field and model names by id (falling back to a readable
  form of the id), a group's name, a list of names. Python's `FIELD_LABELS` and `MODEL_LABELS` are for its own
  messages only. To edit wording live, `edit-wording.bat`.
- `styles.css` and `components/` come from OAK box (see `docs/style-guide.html`).

## The engine

`opengrids` is a path dependency (`..`). The app turns a project's files and the user's choices into the engine's
`Dataset` and config, and shows the `CompGrid` it returns. That part is step 4 (SPEC §3).

## Distribution (`packaging/`, `.github/workflows/oakshield.yml`)

Copied from OAK box's; keep the two in step. No freezing: the bundle is a standalone CPython 3.11
(python-build-standalone) with every dependency installed into its site-packages from `uv.lock`, the engine and the
app as wheels (the page built into the app's wheel).

- `build_bundle.sh <windows|linux>` builds `dist/oakshield-win64.zip` (about 100 MB) or
  `dist/oakshield-linux-x86_64.tar.gz` (about 290 MB: Qt for the window, pruned by `prune_qt.py`). `strip_bundle.py`
  takes out what never runs (test suites, headers, pip, Tk).
- Windows: `OAK Shield.exe` (`launcher/`, built with MinGW) runs `python\pythonw.exe -X utf8 -m oakshield` with no
  console, ending it when it ends. `oakshield.iss` is the per-user Inno Setup installer (no admin rights).
- Linux: `oakshield.sh` runs the bundled Python.
- `smoke.cmd`/`smoke.sh` run `oakshield.smoke`, offline: a grid from the engine's demo county, then the app service.
- CI runs the engine's tests and the app's checks, opens the real window on Windows and Linux, builds both bundles,
  smoke-tests each on a clean machine with only the bundled Python, and installs, starts and uninstalls the Windows
  installer. A tag `oakshield-v<version>` (app/pyproject.toml's) publishes a pre-release with the installer, the
  portable zip and the Linux bundle.
