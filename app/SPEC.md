# OAK Shield: comparable-sales grids for assessors

**Status:** v0.1 draft. The shell (step 1) and its installers and bundles (step 2) are built; step 3 on is planned. How the code is built:
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## 1. Purpose

A desktop app that lets an assessor build a defensible comparable-sales grid for one parcel and **walk an appellant
through it live**: the subject, the comps, each adjustment and why, and the value they point to. It runs on the
[opengrids engine](../README.md). Download, double-click, work, as with OAK box.

**Primary user:** an assessor or appraiser at a small office, on an old Windows PC, often without admin rights, at a
table with a homeowner who is appealing.

**Success test:** that user opens a project, types an address or parcel ID, and has a grid on screen in seconds.
They can answer "why that house?" and "why that adjustment?" without leaving the app, and they can print the grid,
with photos, for the file.

**Second use (later):** grids for many parcels at once (a whole appeal docket, or a neighborhood) written to files.

## 2. Decisions

- **D1 · Primary use.** Walking one appellant through one grid, live. Batch grids come after (step 10).
- **D2 · Separate app, copied shell.** OAK Shield is its own app, not a part of OAK box. Its shell (server, window,
  menus, projects, settings, styles, components) is copied from OAK box and trimmed. A shared package may come later,
  if keeping two copies in step costs more than it saves.
- **D3 · Repository.** The app lives in `app/` of the opengrids fork and depends on the engine by path. The engine
  stays a clean Apache-2.0 library; changes worth having upstream are offered to its author.
- **D4 · Licensing.** The app's own code is MIT; the engine is Apache-2.0. Every bundled dependency is free/open
  source.
- **D5 · Data in.** First-class: OAK box projects and OpenAVMKit outputs (its cleaned sales, parcel universe,
  predictions and SHAP contributions). Also generic CAMA extracts in standard formats (CSV, Parquet, Excel), mapped
  to fields once. No vendor-specific connectors; a county's own exporter targets one of these formats.
- **D6 · No OpenAVMKit at run time.** The app reads OpenAVMKit's files and never imports it, which keeps the bundle
  small and the licences apart.
- **D7 · Offline, private.** Works offline. No parcel data leaves the machine. No telemetry.
- **D8 · Settings.** Sensible defaults that give a sound grid with no choices made, plus an Advanced panel
  for the engine's settings (filters, spatial levels, ranking, adjustment fields).
- **D9 · Distribution from the start.** The same affordances as OAK box: a per-user installer for Windows (no admin
  rights), a Linux bundle, bundled CPython, a launcher, CI smoke tests on each, and releases on GitHub.
- **D10 · Platform.** Windows 10 64-bit first; Linux x86_64 supported from the same code; macOS kept possible.
- **D11 · Photos.** A comp or subject shows its photo when the project has one, with the photo's date. If there
  isn't one, it says so in a plain frame rather than leaving a gap.
- **D12 · Model groups.** One model group at a time. The first is single family.

## 3. The plan

| Step | What | State |
|---|---|---|
| 0 | Groundwork: these documents, the repository layout, the engine's tests passing on pandas 3 | done |
| 1 | The copied shell opens a window: projects, settings, menus, self-test | done |
| 2 | Distribution: bundled Python, launcher, Windows installer, Linux bundle, CI smoke tests, releases | done |
| 3 | Data in: an OAK box / OpenAVMKit project, addresses, photos (done); a generic extract (next) | in part |
| 4 | One parcel's grid: find the subject, run the engine, show the grid | |
| 5 | Presentation view: walk-through, swap or pin comps, overrides, photos | |
| 6 | Map of the subject and comps | |
| 7 | Save a case; print or PDF the grid with photos | |
| 8 | The Advanced panel | |
| 9 | Deeper OAK box / OpenAVMKit integration | |
| 10 | Batch grids | |

## 4. Open items

- **Addresses.** OpenAVMKit's outputs carry parcel keys, not street addresses. A county's parcel file has them (in
  the test county, its parcel number is the key without leading zeros, and every single-family parcel has one): the
  project brings it in beside the model's files and joins it by key (step 3).
- **Choosing comps.** Ranking by smallest total adjustment can choose a comp priced far from the subject. Whether
  the default ranking needs a price or similarity guard is an engine question (step 4).
- **Photo dates (D11).** Photos are matched by file name; their dates aren't read yet. A photo's date, from its file
  or a list beside it, comes with the presentation view (step 5).
- **Which fields a grid adjusts.** Every field the model has is checked (47 in the test county); a grid shown to an
  appellant needs a short list of them. The default list, and choosing it, are steps 4 and 8.

## 5. Data in (step 3)

A project's data is three sources, each brought in on its own and changeable later (`data.py`):

- **🏠 Model and sales.** An OAK box project or an OpenAVMKit locality (any folder in it): its model groups and, in
  each, the models with SHAP contributions for their sales and values for the parcel universe. The ensemble, the
  value of record, is suggested. Bringing one in takes a snapshot into the project (sales, contributions, the model
  group's parcels with the model's values): the model's own feature tables, with what the cleaned files add (the
  neighborhood). A grid argued over months says the same thing if the model is run again.
- **📍 Addresses.** A parcel file (CSV, Parquet, GeoParquet or Excel). Its key column is found by how many of the
  model's parcels it finds (a number matches with or without leading zeros: `0030` = `30` = `30.0`); its address
  column by name, never a mailing address. Can come before the model.
- **📷 Photos.** A folder of photos named by parcel key. They stay where they are; only their index is kept.

Taking one off can be undone. When a model is in, the engine's own check says whether grids can be built from it.
