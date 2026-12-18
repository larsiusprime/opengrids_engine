"""Bringing data into a project: an OpenAVMKit run, a parcel file's addresses, a folder of photos (data.py)."""

from __future__ import annotations

import json
from pathlib import Path

import pandas as pd
import pytest
from opengrids.demo import make_demo

from oakshield import data

NEW = {"name": "Riverside appeals"}


@pytest.fixture(scope="module")
def demo():
    dataset, universe = make_demo(n_parcels=600)
    return dataset.sales, dataset.contributions, universe


@pytest.fixture
def locality(tmp_path, demo) -> Path:
    """An OpenAVMKit locality, as its runs leave it: out/look's cleaned tables and out/models/<group>/main/<model>.

    One model group, `single_family`; another, `condos`, isn't in the universe. LightGBM has its own feature tables;
    the ensemble has none (it borrows LightGBM's); the assessor's values have no SHAP contributions.
    """
    sales, contributions, universe = demo
    root = tmp_path / "Riverside County"
    look = root / "out" / "look"
    look.mkdir(parents=True)
    (root / "in").mkdir()
    (root / "in" / "settings.json").write_text(
        json.dumps({"modeling": {"model_groups": {"single_family": {"name": "Single-family homes"}}}}),
        encoding="utf-8",
    )
    hydrated = sales.assign(model_group="single_family", valid_sale=True)
    hydrated.to_parquet(look / "2-clean-sales-hydrated.parquet")
    universe.assign(model_group="single_family").to_parquet(look / "2-clean-universe.parquet")
    main = root / "out" / "models" / "single_family" / "main"
    for model in ("lightgbm", "ensemble", "assessor"):
        (main / model).mkdir(parents=True)
        universe[["key", "prediction"]].to_parquet(main / model / "pred_universe.parquet")
    for model in ("lightgbm", "ensemble"):
        contributions.to_csv(main / model / "contributions_sales.csv", index=False)
    # The model's own tables: every feature, but no neighborhood (it comes from out/look).
    sales.drop(columns=["neighborhood"]).to_csv(main / "lightgbm" / "sales.csv", index=False)
    universe.drop(columns=["neighborhood", "prediction"]).to_csv(main / "lightgbm" / "universe.csv", index=False)
    (root / "out" / "models" / "condos" / "main" / "lightgbm").mkdir(parents=True)
    return root


def _project(client) -> str:
    return client.post("/api/projects", json=NEW).json()["id"]


def test_inspect_finds_groups_and_models(client, locality):
    pid = _project(client)
    # Any folder inside the locality is taken as the locality.
    r = client.post(f"/api/projects/{pid}/data/model/inspect", json={"folder": str(locality / "out" / "models")})
    assert r.status_code == 200, r.text
    info = r.json()
    assert info["name"] == "Riverside County"
    groups = {g["id"]: g for g in info["groups"]}
    family = groups["single_family"]
    assert family["label"] == "Single-family homes"
    assert family["parcels"] == 600
    assert family["suggested"] == "ensemble"
    problems = {m["id"]: m["problem"] for m in family["models"]}
    assert problems["lightgbm"] is None and problems["ensemble"] is None
    assert problems["assessor"] == "No SHAP contributions for its sales."
    assert groups["condos"]["suggested"] is None


def test_inspect_says_what_is_wrong(client, tmp_path):
    pid = _project(client)
    r = client.post(f"/api/projects/{pid}/data/model/inspect", json={"folder": str(tmp_path)})
    assert r.status_code == 422
    assert "no model results" in r.json()["detail"]
    r = client.post(f"/api/projects/{pid}/data/model/inspect", json={"folder": str(tmp_path / "nope")})
    assert r.status_code == 422


@pytest.mark.parametrize("model", ["lightgbm", "ensemble"])
def test_model_snapshot_and_readiness(client, locality, demo, model):
    sales, _contributions, universe = demo
    pid = _project(client)
    body = {"folder": str(locality), "model_group": "single_family", "model": model}
    r = client.put(f"/api/projects/{pid}/data/model", json=body)
    assert r.status_code == 200, r.text
    summary = r.json()
    assert summary["model"]["sales"] == len(sales)
    assert summary["model"]["parcels"] == len(universe)
    assert summary["model"]["model_label"] == {"lightgbm": "LightGBM", "ensemble": "Ensemble"}[model]
    assert summary["readiness"]["errors"] == 0, summary["readiness"]["issues"]
    # A snapshot: the project's own copy, with the neighborhood from out/look beside the model's features.
    ds = data.dataset(pid)
    assert "neighborhood" in ds.sales.columns
    assert [lvl.field for lvl in ds.spatial_ladder] == ["neighborhood"]
    assert ds.fields["neighborhood"].is_categorical
    assert not ds.fields["bldg_area_finished_sqft"].is_categorical
    from opengrids import CompGridEngine

    grid = CompGridEngine(ds).grid(universe["key"].iloc[7])
    assert grid.to_dict()["comps"]


def test_model_that_cannot_be_used(client, locality):
    pid = _project(client)
    body = {"folder": str(locality), "model_group": "single_family", "model": "assessor"}
    r = client.put(f"/api/projects/{pid}/data/model", json=body)
    assert r.status_code == 422
    assert "SHAP" in r.json()["detail"]
    assert client.get(f"/api/projects/{pid}/data").json()["model"] is None


def test_stopped_import_keeps_the_one_before(client, locality, monkeypatch):
    pid = _project(client)
    body = {"folder": str(locality), "model_group": "single_family", "model": "lightgbm"}
    client.put(f"/api/projects/{pid}/data/model", json=body)
    real = data._read_any

    def read_then_stop(*args, **kwargs):
        data.stop(pid)
        return real(*args, **kwargs)

    monkeypatch.setattr(data, "_read_any", read_then_stop)
    r = client.put(f"/api/projects/{pid}/data/model", json={**body, "model": "ensemble"})
    assert r.status_code == 409
    assert client.get(f"/api/projects/{pid}/data").json()["model"]["model"] == "lightgbm"


def _parcel_file(tmp_path: Path, universe: pd.DataFrame, fmt: str) -> Path:
    """A county parcel file: its own key (a number, without the universe's leading zeros), an address with a
    non-ASCII letter, a mailing address that isn't the one wanted, and a parcel the model doesn't know."""
    rows = pd.DataFrame(
        {
            "OBJECTID": range(len(universe)),
            "Parcel_int": universe["key"].astype(int).astype(float),
            "MAILING_ADDRESS": "PO BOX 1",
            "PROPERTY_LOCATION": [f"{i}  Rue  Café" for i in range(len(universe))],
        }
    )
    rows = pd.concat([rows, pd.DataFrame({"OBJECTID": [-1], "Parcel_int": [99999999.0]})], ignore_index=True)
    if fmt == "csv":
        path = tmp_path / "parcels.csv"
        rows.to_csv(path, index=False, encoding="cp1252")  # as Excel writes it on Windows
    elif fmt == "xlsx":
        path = tmp_path / "parcels.xlsx"
        rows.to_excel(path, index=False)
    else:
        path = tmp_path / "parcels.parquet"
        rows.to_parquet(path)
    return path


@pytest.mark.parametrize("fmt", ["csv", "parquet", "xlsx"])
def test_addresses_from_a_parcel_file(client, locality, demo, tmp_path, fmt):
    sales, _contributions, universe = demo
    pid = _project(client)
    client.put(
        f"/api/projects/{pid}/data/model",
        json={"folder": str(locality), "model_group": "single_family", "model": "lightgbm"},
    )
    path = _parcel_file(tmp_path, universe, fmt)
    info = client.post(f"/api/projects/{pid}/data/addresses/inspect", json={"path": str(path)}).json()
    assert info["key_column"] == "Parcel_int"
    assert info["address_column"] == "PROPERTY_LOCATION"
    assert info["key_matches"] == len(universe)
    body = {"path": str(path), "key_column": "Parcel_int", "address_column": "PROPERTY_LOCATION"}
    summary = client.put(f"/api/projects/{pid}/data/addresses", json=body).json()
    assert summary["with_address"] == {"parcels": len(universe), "sales": len(sales)}
    stored = pd.read_parquet(
        Path(client.get(f"/api/projects/{pid}/disk").json()["folder"]) / "data" / "addresses" / "addresses.parquet"
    )
    assert "0  Rue  Café" not in set(stored["address"])
    assert "0 Rue Café" in set(stored["address"])


def test_addresses_before_the_model(client, demo, tmp_path):
    """Order doesn't matter: the addresses wait for the model's parcels."""
    _sales, _contributions, universe = demo
    pid = _project(client)
    path = _parcel_file(tmp_path, universe, "parquet")
    body = {"path": str(path), "key_column": "Parcel_int", "address_column": "PROPERTY_LOCATION"}
    summary = client.put(f"/api/projects/{pid}/data/addresses", json=body).json()
    assert summary["addresses"]["filename"] == "parcels.parquet"
    assert summary["with_address"] is None


def test_photos_remove_and_undo(client, locality, demo, tmp_path):
    _sales, _contributions, universe = demo
    pid = _project(client)
    client.put(
        f"/api/projects/{pid}/data/model",
        json={"folder": str(locality), "model_group": "single_family", "model": "lightgbm"},
    )
    photos = tmp_path / "Street photos"
    photos.mkdir()
    keys = list(universe["key"].iloc[:5])
    for k in keys:
        (photos / f"{int(k)}.jpg").write_bytes(b"\xff\xd8\xff\xe0 jpeg " + k.encode())
    (photos / "notes.txt").write_text("not a photo", encoding="utf-8")
    summary = client.put(f"/api/projects/{pid}/data/photos", json={"folder": str(photos)}).json()
    assert summary["photos"]["files"] == 5
    assert summary["with_photo"]["parcels"] == 5
    r = client.get(f"/api/projects/{pid}/photos/{keys[0]}")
    assert r.status_code == 200 and r.content.endswith(keys[0].encode())
    assert client.get(f"/api/projects/{pid}/photos/{universe['key'].iloc[100]}").status_code == 404

    summary = client.delete(f"/api/projects/{pid}/data/photos").json()
    assert summary["photos"] is None and summary["removed"] == ["photos"]
    assert client.get(f"/api/projects/{pid}/photos/{keys[0]}").status_code == 404
    summary = client.post(f"/api/projects/{pid}/data/photos/restore").json()
    assert summary["with_photo"]["parcels"] == 5
    assert client.post(f"/api/projects/{pid}/data/photos/restore").status_code == 422


def test_empty_photo_folder(client, tmp_path):
    pid = _project(client)
    r = client.put(f"/api/projects/{pid}/data/photos", json={"folder": str(tmp_path)})
    assert r.status_code == 422
    assert "no photos" in r.json()["detail"]


def test_match_key():
    assert data.match_key("0030") == data.match_key(30) == data.match_key("30.0") == data.match_key(" 30 ")
    assert data.match_key("0") == "0"
    assert data.match_key("15-2-4a") == "15-2-4A"


# ---------- The Data wizard (SPEC §5, F2) ----------


def _bring_in(client, locality) -> str:
    pid = _project(client)
    body = {"folder": str(locality), "model_group": "single_family", "model": "ensemble"}
    r = client.put(f"/api/projects/{pid}/data/model", json=body)
    assert r.status_code == 200, r.text
    return pid


def _without_addresses(locality: Path) -> None:
    """The locality's parcels without a street address: neither the cleaned universe nor the model's own has one."""
    look = locality / "out" / "look" / "2-clean-universe.parquet"
    pd.read_parquet(look).drop(columns=["address"]).to_parquet(look)
    own = locality / "out" / "models" / "single_family" / "main" / "lightgbm" / "universe.csv"
    pd.read_csv(own, dtype={"key": str}).drop(columns=["address"]).to_csv(own, index=False)


def test_facts_say_what_came_in(client, locality, demo):
    sales, contributions, universe = demo
    pid = _bring_in(client, locality)
    summary = client.get(f"/api/projects/{pid}/data").json()
    facts = summary["facts"]
    assert facts["parcels"] == len(universe)
    assert facts["sales"] == len(sales)
    assert facts["location"] == len(universe)
    assert facts["neighborhoods"] == universe["neighborhood"].nunique()
    assert facts["assessed"] is None  # the demo county has no assessed values
    features = [c for c in contributions.columns if c not in data.BOOKKEEPING]
    assert [c["name"] for c in facts["characteristics"]] == features
    assert all(c["filled"] == len(universe) for c in facts["characteristics"])
    assert facts["first_sale"] <= facts["last_sale"]
    assert facts["time_adjusted"] is True
    # The project's own addresses: every parcel has one, and none is missing.
    assert summary["model"]["address_column"] == "address"
    assert summary["with_address"]["parcels"] == len(universe)
    assert facts["address_sample"]
    assert client.get(f"/api/projects/{pid}/data/addresses/missing").json() == {"count": 0, "keys": []}


def test_no_addresses_in_the_project(client, locality, demo, tmp_path):
    _sales, _contributions, universe = demo
    _without_addresses(locality)
    pid = _bring_in(client, locality)
    summary = client.get(f"/api/projects/{pid}/data").json()
    assert summary["model"]["address_column"] is None
    assert summary["with_address"] is None
    assert summary["facts"]["address_sample"] is None
    # Going on without them is remembered, and can be taken back.
    r = client.put(f"/api/projects/{pid}/data/addresses/skip", json={"skip": True})
    assert r.json()["addresses_skipped"] is True
    r = client.put(f"/api/projects/{pid}/data/addresses/skip", json={"skip": False})
    assert r.json()["addresses_skipped"] is False
    # A parcel file then fills them in, all but the ones it hasn't got.
    parcels = universe[["key", "address"]].iloc[10:].rename(columns={"key": "PIN", "address": "SITUS_ADDR"})
    path = tmp_path / "parcels.csv"
    parcels.to_csv(path, index=False)
    body = {"path": str(path), "key_column": "PIN", "address_column": "SITUS_ADDR"}
    assert client.put(f"/api/projects/{pid}/data/addresses", json=body).status_code == 200
    missing = client.get(f"/api/projects/{pid}/data/addresses/missing").json()
    assert missing["count"] == 10
    assert sorted(missing["keys"]) == sorted(universe["key"].astype(str).iloc[:10])


def test_project_address_found_by_another_name(locality, demo):
    _sales, _contributions, universe = demo
    frame = universe.rename(columns={"address": "situs_address"})
    assert data._project_address(frame) == "situs_address"
    # A column named like an address whose values aren't addresses isn't taken.
    assert data._project_address(universe.drop(columns=["address"]).assign(prop_loc="R")) is None
