"""One parcel's grid: finding the subject, the grid, and how its rows are grouped (grids.py)."""

from __future__ import annotations

import json

import pytest

from oakshield import grids

NEW = {"name": "Riverside appeals"}


@pytest.fixture
def pid(client, locality) -> str:
    pid = client.post("/api/projects", json=NEW).json()["id"]
    body = {"folder": str(locality), "groups": [{"model_group": "single_family", "model": "ensemble"}]}
    r = client.put(f"/api/projects/{pid}/data/model", json=body)
    assert r.status_code == 200, r.text
    return pid


def test_suggested_groups():
    groups = grids.suggest(["bldg_area_finished_sqft", "spatial_lag_price", "land_area_sqft", "census_tract"])
    assert [(g.key, g.name, g.each, g.fields) for g in groups] == [
        ("house", None, True, ["bldg_area_finished_sqft", "land_area_sqft"]),
        ("location", None, False, ["spatial_lag_price", "census_tract"]),
    ]


def test_find_by_address_or_parcel_id(client, pid, demo):
    _, _, universe = demo
    first = universe.iloc[0]
    found = client.get(f"/api/projects/{pid}/grid/single_family/find", params={"q": first["address"].lower()}).json()
    assert found["matches"][0]["key"] == first["key"]
    assert found["matches"][0]["address"] == first["address"]
    assert found["matches"][0]["value"] == pytest.approx(first["prediction"])
    # A parcel ID without its leading zeros finds it first.
    by_id = client.get(f"/api/projects/{pid}/grid/single_family/find", params={"q": first["key"].lstrip("0")}).json()
    assert by_id["matches"][0]["key"] == first["key"]
    # Everything on a street, the first few listed, and how many in all.
    street = client.get(f"/api/projects/{pid}/grid/single_family/find", params={"q": "example st"}).json()
    assert len(street["matches"]) == 8
    assert street["total"] > 8
    blank = client.get(f"/api/projects/{pid}/grid/single_family/find", params={"q": " "})
    assert blank.json() == {"matches": [], "total": 0}


def test_grid_in_the_suggested_groups(client, pid, demo):
    _, _, universe = demo
    key = universe.iloc[5]["key"]
    r = client.get(f"/api/projects/{pid}/grid/single_family/parcel/{key}")
    assert r.status_code == 200, r.text
    grid = r.json()
    assert grid["subject"]["key"] == key
    assert grid["subject"]["address"] == universe.iloc[5]["address"]
    assert grid["model_value"] == pytest.approx(universe.iloc[5]["prediction"])
    assert grid["comps"]
    # The suggested groups, by key: the page names them.
    assert [(g["key"], g["name"]) for g in grid["groups"]] == [("house", None), ("location", None)]
    house = grid["groups"][0]
    assert "bldg_area_finished_sqft" in [r["field"] for r in house["rows"]]
    # Every comp's adjustments add up to its net adjustment, and the range is its adjusted prices'.
    for i, comp in enumerate(grid["comps"]):
        assert sum(g["totals"][i] for g in grid["groups"]) == pytest.approx(comp["total_adjustment"], abs=0.01)
        assert comp["address"]
    prices = [c["adjusted_price"] for c in grid["comps"]]
    assert (grid["lowest"], grid["highest"]) == (min(prices), max(prices))


def test_no_such_parcel(client, pid):
    r = client.get(f"/api/projects/{pid}/grid/single_family/parcel/NOPE")
    assert r.status_code == 404
    assert "no parcel NOPE" in r.json()["detail"]


def test_the_user_groups_the_rows(client, pid, demo):
    setup = client.get(f"/api/projects/{pid}/grid/single_family/setup").json()
    assert setup["saved"] is False
    fields = setup["fields"]
    groups = [
        {"name": "  Size ", "key": None, "each": True, "fields": ["bldg_area_finished_sqft", "land_area_sqft"]},
        {"name": "Everything else", "key": None, "each": False, "fields": ["garage_sqft", "has_pool"]},
    ]
    saved = client.put(f"/api/projects/{pid}/grid/single_family/setup", json={"groups": groups}).json()
    assert saved["saved"] is True
    # Names trimmed; fields not placed go where the suggestion puts them, so none is lost.
    assert [g["name"] for g in saved["groups"]][:2] == ["Size", "Everything else"]
    # The rest went to the suggested groups, still named by the page.
    assert {g["key"] for g in saved["groups"][2:]} <= {"house", "location"}
    assert sorted(f for g in saved["groups"] for f in g["fields"]) == sorted(fields)
    _, _, universe = demo
    grid = client.get(f"/api/projects/{pid}/grid/single_family/parcel/{universe.iloc[5]['key']}").json()
    assert grid["groups"][0]["name"] == "Size"
    assert [r["field"] for r in grid["groups"][0]["rows"]] == ["bldg_area_finished_sqft", "land_area_sqft"]
    assert grid["groups"][1]["each"] is False
    # Back to the suggestion.
    reset = client.delete(f"/api/projects/{pid}/grid/single_family/setup").json()
    assert reset["saved"] is False


@pytest.mark.parametrize(
    ("groups", "says"),
    [
        ([{"name": " ", "key": None, "each": True, "fields": []}], "needs a name"),
        (
            [
                {"name": "A", "key": None, "each": True, "fields": []},
                {"name": "a", "key": None, "each": True, "fields": []},
            ],
            "two groups",
        ),
        ([{"name": "A", "key": None, "each": True, "fields": ["nope"]}], "no field nope"),
        (
            [
                {"name": "A", "key": None, "each": True, "fields": ["garage_sqft"]},
                {"name": "B", "key": None, "each": True, "fields": ["garage_sqft"]},
            ],
            "in two groups",
        ),
    ],
)
def test_groups_that_cannot_be_saved(client, pid, groups, says):
    r = client.put(f"/api/projects/{pid}/grid/single_family/setup", json={"groups": groups})
    assert r.status_code == 422
    assert says in r.json()["detail"]


def test_a_grouping_saved_with_the_old_names(client, pid):
    """Groupings saved when the server named the suggested groups in English are read as the suggestion's."""
    old = {"groups": [{"name": "House and lot", "each": True, "fields": ["garage_sqft"]}]}
    path = grids._path(pid, "single_family")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(old), encoding="utf-8")
    setup = client.get(f"/api/projects/{pid}/grid/single_family/setup").json()
    assert (setup["groups"][0]["key"], setup["groups"][0]["name"]) == ("house", None)


def test_a_group_the_project_has_not(client, pid):
    r = client.get(f"/api/projects/{pid}/grid/condos/find", params={"q": "1"})
    assert r.status_code == 422
    assert "no model for condos" in r.json()["detail"]


# ---------- Rules and prepared grids (D21) ----------


def _key(demo, i=5):
    _, _, universe = demo
    return universe.iloc[i]["key"]


def test_comp_rules_default_save_and_reset(client, pid):
    url = f"/api/projects/{pid}/rules/single_family"
    view = client.get(url).json()
    assert view["saved"] is False
    rules = view["rules"]
    assert rules["comps"] == 4 and rules["widen_below"] == 10
    rules["comps"] = 3
    rules["cap"] = 25
    saved = client.put(url, json=rules)
    assert saved.status_code == 200, saved.text
    assert saved.json()["saved"] is True and saved.json()["rules"]["comps"] == 3
    bad = dict(rules, bands=[{"field": "no_such_field", "unit": "pct", "start": 5, "widen": 10}])
    assert client.put(url, json=bad).status_code == 422
    assert client.delete(url).json()["saved"] is False


def test_rule_order(client, pid):
    from oakshield import rules as rules_mod

    url = f"/api/projects/{pid}/rules/single_family"
    rules = client.get(url).json()["rules"]
    bands = [b["field"] for b in rules["bands"]]
    # Always every rule, top to bottom: area, distance, then the bands, unless saved otherwise.
    assert rules["order"] == ["area", "distance", *bands]
    moved = [*bands[::-1], "distance", "area", "no_such_rule"]
    saved = client.put(url, json=dict(rules, order=moved)).json()["rules"]
    assert saved["order"] == moved[:-1]
    # The engine gets them in that order: it widens the bottom one first.
    ids = [f["id"] for f in rules_mod.config(pid, "single_family")["filters"]]
    assert ids == [i for i in moved[:-1] if i in ids]
    assert ids[-1] == "area"
    # A rule left out of the order goes after the rest; a removed one leaves it.
    fewer = client.put(url, json=dict(saved, bands=saved["bands"][:1], order=["area"])).json()["rules"]
    assert fewer["order"] == ["area", "distance", bands[0]]
    client.delete(url)


def test_rules_shape_the_grid(client, pid, demo):
    key = _key(demo)
    url = f"/api/projects/{pid}/rules/single_family"
    rules = client.get(url).json()["rules"]
    client.put(url, json=dict(rules, comps=2))
    grid = client.get(f"/api/projects/{pid}/grid/single_family/parcel/{key}").json()
    assert len(grid["comps"]) == 2
    assert all(c["by"] == "rules" for c in grid["comps"])
    assert len(grid["bench"]) > 2
    assert grid["search"]["sales"] > 0
    assert grid["edited"] is False


def test_field_rules(client, pid, demo):
    key = _key(demo)
    url = f"/api/projects/{pid}/rules/single_family/fields"
    numeric = client.get(url).json()["numeric"]
    field = "bldg_area_finished_sqft" if "bldg_area_finished_sqft" in numeric else numeric[0]
    r = client.put(url, json={"fields": {field: {"rate": 12.5}}})
    assert r.status_code == 200, r.text
    grid = client.get(f"/api/projects/{pid}/grid/single_family/parcel/{key}").json()
    row = next(r for g in grid["groups"] for r in g["rows"] if r["field"] == field)
    assert row["source"] == "fixed" and row["rate"] == pytest.approx(12.5)
    # A direction against the model's rate sets it to $0.
    other = next(f for f in numeric if f != field)
    plain = next(r for g in grid["groups"] for r in g["rows"] if r["field"] == other)
    against = "down" if (plain["rate"] or 0) > 0 else "up"
    client.put(url, json={"fields": {other: {"direction": against}}})
    grid = client.get(f"/api/projects/{pid}/grid/single_family/parcel/{key}").json()
    row = next(r for g in grid["groups"] for r in g["rows"] if r["field"] == other)
    if plain["rate"]:
        assert row["source"] == "zero" and row["rate"] == 0
    assert client.put(url, json={"fields": {"nope": {"rate": 1}}}).status_code == 422


def test_swap_owner_comp_and_reset(client, pid, demo):
    key = _key(demo)
    base = f"/api/projects/{pid}/grid/single_family/parcel/{key}"
    grid = client.get(base).json()
    shown = [c["key"] for c in grid["comps"]]
    spare = next(b["key"] for b in grid["bench"] if b["key"] not in shown)
    # The owner's comp: found by ID, with where it falls outside the rules.
    sales = client.get(f"{base}/sales", params={"q": spare}).json()
    assert sales[0]["key"] == spare
    assert isinstance(sales[0]["outside"], list)
    picks = [{"key": spare}, *({"key": k} for k in shown[1:]), {"key": shown[0], "owner": True}]
    r = client.put(f"{base}/comps", json={"comps": picks})
    assert r.status_code == 200, r.text
    got = r.json()
    assert got["edited"] is True
    assert [c["key"] for c in got["comps"]] == [p["key"] for p in picks]
    assert [c["by"] for c in got["comps"]] == ["hand", *(["rules"] * (len(shown) - 1)), "owner"]
    # It reopens the same way, and the list knows it was edited.
    assert client.get(base).json()["edited"] is True
    assert client.put(f"{base}/comps", json={"comps": [{"key": "NOPE"}]}).status_code == 422
    back = client.delete(f"{base}/comps").json()
    assert back["edited"] is False and [c["key"] for c in back["comps"]] == shown


def test_add_a_field_the_model_does_not_use(client, pid, demo):
    """At a hearing: "show me bedrooms". The model left bedrooms out; adding it fits its rate to the sales, keeps the
    comps, and taking it out puts the grid back."""
    key = _key(demo)
    base = f"/api/projects/{pid}/grid/single_family/parcel/{key}"
    grid = client.get(base).json()
    assert "bedrooms" in grid["addable"] and grid["added"] == []
    # Never the sale itself, ids or the model's own numbers.
    assert not any(f.startswith("sale_") or f in ("prediction", "key", "latitude") for f in grid["addable"])
    shown = [c["key"] for c in grid["comps"]]
    r = client.put(f"{base}/fields", json={"fields": ["bedrooms"]})
    assert r.status_code == 200, r.text
    got = r.json()
    assert got["added"] == ["bedrooms"] and "bedrooms" not in got["addable"]
    assert [c["key"] for c in got["comps"]] == shown
    assert got["edited"] is False
    added = [g for g in got["groups"] if g["key"] == "added"]
    assert len(added) == 1 and [r["field"] for r in added[0]["rows"]] == ["bedrooms"]
    assert added[0]["rows"][0]["source"] == "sales"
    # Only in its own group, not also in the model's.
    assert sum(r["field"] == "bedrooms" for g in got["groups"] for r in g["rows"]) == 1
    # Kept: it reopens the same way. Reset of the comps leaves it; a field the grid can't add is refused.
    assert client.get(base).json()["added"] == ["bedrooms"]
    assert client.delete(f"{base}/comps").json()["added"] == ["bedrooms"]
    assert client.put(f"{base}/fields", json={"fields": ["sale_price"]}).status_code == 422
    back = client.put(f"{base}/fields", json={"fields": []}).json()
    assert back["added"] == [] and not any(g["key"] == "added" for g in back["groups"])
    assert [c["adjusted_price"] for c in back["comps"]] == [c["adjusted_price"] for c in grid["comps"]]
