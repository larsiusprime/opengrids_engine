"""Projects: create, list, find wherever they're kept, show in the file manager, delete to the trash."""

import json
import sys

import pytest

from oakshield import projects

NEW = {"name": "Riverside appeals"}


@pytest.fixture(autouse=True)
def home(tmp_path, monkeypatch):
    """The projects straight in tmp_path (not conftest's tmp_path/home): the trash and other folders sit beside them."""
    monkeypatch.setenv("OAKSHIELD_HOME", str(tmp_path))
    return tmp_path


def test_a_new_project_is_a_folder_with_its_file_and_in(client, home):
    r = client.post("/api/projects", json=NEW)
    assert r.status_code == 200, r.text
    p = r.json()
    folder = home / "Riverside appeals"
    assert projects.project_dir(p["id"]) == folder and (folder / "in").is_dir()
    assert json.loads((folder / "oakshield.json").read_text(encoding="utf-8"))["name"] == "Riverside appeals"
    assert [q["id"] for q in client.get("/api/projects").json()] == [p["id"]]
    assert client.get(f"/api/projects/{p['id']}").json()["name"] == "Riverside appeals"


def test_a_name_is_needed_and_an_unsafe_one_still_makes_a_folder(client, home):
    assert client.post("/api/projects", json={"name": "   "}).status_code == 422
    # A letter like é in a folder name: Windows always can; Linux only in a UTF-8 locale (the app runs in UTF-8 mode).
    who = "José" if sys.getfilesystemencoding().lower().replace("-", "") == "utf8" else "Jose"
    p = client.post("/api/projects", json={"name": f'Appeals: 2026/27 "{who}"'}).json()
    assert projects.project_dir(p["id"]) == home / f"Appeals 2026 27 {who}"
    again = client.post("/api/projects", json={"name": f'Appeals: 2026/27 "{who}"'}).json()
    assert projects.project_dir(again["id"]) == home / f"Appeals 2026 27 {who} (2)"


def test_storage_location_applies_to_new_projects_only(client, tmp_path):
    first = client.post("/api/projects", json=NEW).json()
    elsewhere = tmp_path / "elsewhere"
    view = client.put("/api/app-settings/storage-location", json={"storage_location": str(elsewhere)}).json()
    assert view["storage_location"] == str(elsewhere)
    second = client.post("/api/projects", json={"name": "Next year"}).json()
    assert projects.project_dir(second["id"]) == elsewhere / "Next year"
    assert {p["id"] for p in client.get("/api/projects").json()} == {first["id"], second["id"]}  # both still listed
    reset = client.put("/api/app-settings/storage-location", json={"storage_location": None}).json()
    assert reset["storage_location"] == reset["default_storage_location"]


def test_an_unknown_project_is_not_found(client):
    assert client.get("/api/projects/nope").status_code == 404
    assert client.get("/api/projects/NOT_AN_ID").status_code == 404


def test_delete_sends_the_folder_to_the_trash(client, tmp_path, monkeypatch):
    # send2trash uses the home trash only for a folder on the same disk as ~; elsewhere (CI's /tmp, on a disk of
    # its own) a .Trash folder at that disk's top. Home is put beside the project, so it's the home trash either way.
    monkeypatch.setenv("HOME", str(tmp_path))
    p = client.post("/api/projects", json=NEW).json()
    folder = projects.project_dir(p["id"])
    disk = client.get(f"/api/projects/{p['id']}/disk").json()
    assert disk["files"] >= 1 and disk["folder"] == str(folder)
    assert client.delete(f"/api/projects/{p['id']}").status_code == 200
    assert not folder.exists()
    assert any((tmp_path / "xdg" / "Trash" / "files").iterdir())  # recoverable from the trash
    assert client.get(f"/api/projects/{p['id']}").status_code == 404
    assert client.get("/api/projects").json() == []


def test_show_in_folder_opens_the_file_manager(client, monkeypatch):
    p = client.post("/api/projects", json=NEW).json()
    opened = []
    monkeypatch.setattr(projects.subprocess, "Popen", lambda args: opened.append(args))
    monkeypatch.setattr(projects.shutil, "which", lambda _: "/usr/bin/xdg-open")
    assert client.post(f"/api/projects/{p['id']}/show-in-folder").status_code == 200
    assert opened == [["xdg-open", str(projects.project_dir(p["id"]))]]
