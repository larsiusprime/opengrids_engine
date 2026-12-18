"""Fixtures the test files share: each test's own OAK Shield home, a client on the app, and an OpenAVMKit
locality made from the engine's demo data."""

import json
import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from opengrids.demo import make_demo

from oakshield.app import create_app

NEW = {"name": "Riverside appeals"}


@pytest.fixture(autouse=True)
def trash(tmp_path, monkeypatch):
    """Point send2trash at a per-test trash (Linux, where CI runs the tests).

    send2trash reads XDG_DATA_HOME once, when first imported, so setting the variable isn't enough.
    """
    data_home = tmp_path / "xdg"
    monkeypatch.setenv("XDG_DATA_HOME", str(data_home))
    if sys.platform == "linux":
        import send2trash.plat_other as plat_other

        monkeypatch.setattr(plat_other, "XDG_DATA_HOME", bytes(data_home))
        monkeypatch.setattr(plat_other, "HOMETRASH_B", bytes(data_home / "Trash"))
        monkeypatch.setattr(plat_other, "HOMETRASH", str(data_home / "Trash"))
    return data_home / "Trash" / "files"


@pytest.fixture(autouse=True)
def home(tmp_path, monkeypatch):
    """Each test's projects and app settings in a folder of its own (a file can override it)."""
    home = tmp_path / "home"
    monkeypatch.setenv("OAKSHIELD_HOME", str(home))
    return home


@pytest.fixture
def client():
    return TestClient(create_app())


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
