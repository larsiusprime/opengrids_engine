"""One parcel's grid: finding the subject, the grid, and how its rows are grouped (grids.py)."""

from __future__ import annotations

import pytest

from oakshield import grids

NEW = {"name": "Riverside appeals"}


@pytest.fixture
def pid(client, locality) -> str:
    pid = client.post("/api/projects", json=NEW).json()["id"]
    body = {"folder": str(locality), "model_group": "single_family", "model": "ensemble"}
    r = client.put(f"/api/projects/{pid}/data/model", json=body)
    assert r.status_code == 200, r.text
    return pid


def test_suggested_groups():
    groups = grids.suggest(["bldg_area_finished_sqft", "spatial_lag_price", "land_area_sqft", "census_tract"])
    assert [(g.name, g.each, g.fields) for g in groups] == [
        ("House and lot", True, ["bldg_area_finished_sqft", "land_area_sqft"]),
        ("Location and surroundings", False, ["spatial_lag_price", "census_tract"]),
    ]


def test_find_by_address_or_parcel_id(client, pid, demo):
    _, _, universe = demo
    first = universe.iloc[0]
    found = client.get(f"/api/projects/{pid}/grid/find", params={"q": first["address"].lower()}).json()
    assert found["matches"][0]["key"] == first["key"]
    assert found["matches"][0]["address"] == first["address"]
    assert found["matches"][0]["value"] == pytest.approx(first["prediction"])
    # A parcel ID without its leading zeros finds it first.
    by_id = client.get(f"/api/projects/{pid}/grid/find", params={"q": first["key"].lstrip("0")}).json()
    assert by_id["matches"][0]["key"] == first["key"]
    # Everything on a street, the first few listed, and how many in all.
    street = client.get(f"/api/projects/{pid}/grid/find", params={"q": "example st"}).json()
    assert len(street["matches"]) == 8
    assert street["total"] > 8
    assert client.get(f"/api/projects/{pid}/grid/find", params={"q": " "}).json() == {"matches": [], "total": 0}


def test_grid_in_the_suggested_groups(client, pid, demo):
    _, _, universe = demo
    key = universe.iloc[5]["key"]
    r = client.get(f"/api/projects/{pid}/grid/{key}")
    assert r.status_code == 200, r.text
    grid = r.json()
    assert grid["subject"]["key"] == key
    assert grid["subject"]["address"] == universe.iloc[5]["address"]
    assert grid["model_value"] == pytest.approx(universe.iloc[5]["prediction"])
    assert grid["comps"]
    names = [g["name"] for g in grid["groups"]]
    assert names == ["House and lot", "Location and surroundings"]
    house = grid["groups"][0]
    assert "bldg_area_finished_sqft" in [r["field"] for r in house["rows"]]
    # Every comp's adjustments add up to its net adjustment, and the range is its adjusted prices'.
    for i, comp in enumerate(grid["comps"]):
        assert sum(g["totals"][i] for g in grid["groups"]) == pytest.approx(comp["total_adjustment"], abs=0.01)
        assert comp["address"]
    prices = [c["adjusted_price"] for c in grid["comps"]]
    assert (grid["lowest"], grid["highest"]) == (min(prices), max(prices))


def test_no_such_parcel(client, pid):
    r = client.get(f"/api/projects/{pid}/grid/NOPE")
    assert r.status_code == 404
    assert "no parcel NOPE" in r.json()["detail"]


def test_the_user_groups_the_rows(client, pid, demo):
    setup = client.get(f"/api/projects/{pid}/grid/setup").json()
    assert setup["saved"] is False
    fields = [f["name"] for f in setup["fields"]]
    groups = [
        {"name": "  Size ", "each": True, "fields": ["bldg_area_finished_sqft", "land_area_sqft"]},
        {"name": "Everything else", "each": False, "fields": ["garage_sqft", "has_pool"]},
    ]
    saved = client.put(f"/api/projects/{pid}/grid/setup", json={"groups": groups}).json()
    assert saved["saved"] is True
    # Names trimmed; fields not placed go where the suggestion puts them, so none is lost.
    assert [g["name"] for g in saved["groups"]][:2] == ["Size", "Everything else"]
    assert sorted(f for g in saved["groups"] for f in g["fields"]) == sorted(fields)
    _, _, universe = demo
    grid = client.get(f"/api/projects/{pid}/grid/{universe.iloc[5]['key']}").json()
    assert grid["groups"][0]["name"] == "Size"
    assert [r["field"] for r in grid["groups"][0]["rows"]] == ["bldg_area_finished_sqft", "land_area_sqft"]
    assert grid["groups"][1]["each"] is False
    # Back to the suggestion.
    reset = client.delete(f"/api/projects/{pid}/grid/setup").json()
    assert reset["saved"] is False


@pytest.mark.parametrize(
    ("groups", "says"),
    [
        ([{"name": " ", "each": True, "fields": []}], "needs a name"),
        ([{"name": "A", "each": True, "fields": []}, {"name": "a", "each": True, "fields": []}], "two groups"),
        ([{"name": "A", "each": True, "fields": ["nope"]}], "no field nope"),
        (
            [
                {"name": "A", "each": True, "fields": ["garage_sqft"]},
                {"name": "B", "each": True, "fields": ["garage_sqft"]},
            ],
            "in two groups",
        ),
    ],
)
def test_groups_that_cannot_be_saved(client, pid, groups, says):
    r = client.put(f"/api/projects/{pid}/grid/setup", json={"groups": groups})
    assert r.status_code == 422
    assert says in r.json()["detail"]
