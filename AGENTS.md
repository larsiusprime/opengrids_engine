# Guidance for coding agents (opengrids + OAK Shield)

This repository holds two things, kept apart on purpose:

- **The engine**, `src/opengrids/` (package `opengrids-engine`, Apache-2.0). A library that builds comparable-sales
  grids: it finds comps, adjusts them and checks the result. It is John Kossa's work, and this is our fork of it. It
  must stay a clean library that's useful outside the app: no app code, no web or GUI imports, and no dependency on
  OpenAVMKit. A change worth having in general goes here, as a small commit that can be offered upstream. It keeps
  what the engine already does by default, so anything new is a setting that's off unless asked for.
- **The app, OAK Shield**, `app/` (package `oakshield`, MIT). A desktop front end to the engine for assessors, built
  on OAK box's stack and look. It depends on the engine by path (`app/pyproject.toml`). App rules are in
  [app/AGENTS.md](app/AGENTS.md); the product spec is [app/SPEC.md](app/SPEC.md).

## Engine

- `uv run pytest -q` at the root runs the engine's tests. Keep them passing on pandas 2 and pandas 3. Pandas 3 reads
  text as the `str` dtype, not `object`, so test for text with `opengrids._util.is_text`, never `dtype == object`.
- Text I/O always says `encoding="utf-8"`. `app/tests/test_encoding.py` scans the engine's sources too.

## Data

Real parcel data, sales and photos never go into this repository. Public record or not, test data stays on the
developer's machine, outside the checkout (or in `local/`, which git ignores). Tests and examples use synthetic data,
and wording and examples use made-up places ("Riverside County").
