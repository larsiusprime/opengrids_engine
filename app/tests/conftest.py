"""Fixtures the test files share: each test's own OAK Shield home and a client on the app."""

import sys

import pytest
from fastapi.testclient import TestClient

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
