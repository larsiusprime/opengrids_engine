"""Protest lists (protests.py), and the list of projects: when each was opened, and one loaded from elsewhere."""

from __future__ import annotations

import datetime as dt

import pandas as pd
import pytest

NEW = {"name": "Riverside appeals"}


@pytest.fixture
def pid(client, locality) -> str:
    pid = client.post("/api/projects", json=NEW).json()["id"]
    body = {"folder": str(locality), "groups": [{"model_group": "single_family", "model": "ensemble"}]}
    r = client.put(f"/api/projects/{pid}/data/model", json=body)
    assert r.status_code == 200, r.text
    return pid


def _agent_file(tmp_path, universe) -> str:
    """An agent's filing: account IDs without their leading zeros, one twice, one that's no parcel, a blank."""
    ids = [k.lstrip("0") for k in universe["key"].iloc[:5]]
    frame = pd.DataFrame({"Agent": ["0412"] * 8, "Account": [*ids, ids[0], "NOPE-1", None], "Owner": ["x"] * 8})
    path = tmp_path / "agent_0412.csv"
    frame.to_csv(path, index=False)
    return str(path)


def test_a_list_from_an_agents_file(client, pid, demo, tmp_path):
    _, _, universe = demo
    path = _agent_file(tmp_path, universe)
    found = client.post(f"/api/projects/{pid}/lists/inspect", json={"path": path}).json()
    assert found["key_column"] == "Account"
    assert found["matches"] == 5
    r = client.post(f"/api/projects/{pid}/lists", json={"path": path, "name": "Agent 0412", "key_column": "Account"})
    assert r.status_code == 200, r.text
    entry = r.json()
    assert (entry["name"], entry["filename"], entry["accounts"], entry["missing"]) == (
        "Agent 0412",
        "agent_0412.csv",
        5,
        1,
    )
    assert entry["added"] == dt.date.today().isoformat()
    assert [e["id"] for e in client.get(f"/api/projects/{pid}/lists").json()] == [entry["id"]]
    # Its accounts in the file's order, by the model's own keys, each with its model group and address.
    view = client.get(f"/api/projects/{pid}/lists/{entry['id']}").json()
    assert [a["key"] for a in view["accounts"]] == list(universe["key"].iloc[:5])
    assert {a["group"] for a in view["accounts"]} == {"single_family"}
    assert view["accounts"][0]["address"] == universe["address"].iloc[0]
    assert view["missing"] == ["NOPE-1"]
    # The list of projects counts them.
    listed = client.get("/api/projects").json()[0]
    assert (listed["lists"], listed["accounts"]) == (1, 5)


def test_rename_remove_and_bring_back(client, pid, demo, tmp_path):
    _, _, universe = demo
    path = _agent_file(tmp_path, universe)
    lid = client.post(f"/api/projects/{pid}/lists", json={"path": path, "name": "A", "key_column": "Account"}).json()[
        "id"
    ]
    assert client.patch(f"/api/projects/{pid}/lists/{lid}", json={"name": " Hearings "}).json()["name"] == "Hearings"
    assert client.patch(f"/api/projects/{pid}/lists/{lid}", json={"name": " "}).status_code == 422
    assert client.delete(f"/api/projects/{pid}/lists/{lid}").status_code == 200
    assert client.get(f"/api/projects/{pid}/lists").json() == []
    assert client.post(f"/api/projects/{pid}/lists/{lid}/restore").json()["name"] == "Hearings"
    assert len(client.get(f"/api/projects/{pid}/lists").json()) == 1
    assert client.get(f"/api/projects/{pid}/lists/nope").status_code == 422


def test_a_file_with_no_parcels(client, pid, tmp_path):
    path = tmp_path / "other.csv"
    pd.DataFrame({"id": ["A", "B"]}).to_csv(path, index=False)
    found = client.post(f"/api/projects/{pid}/lists/inspect", json={"path": str(path)}).json()
    assert (found["key_column"], found["matches"]) == (None, 0)
    r = client.post(f"/api/projects/{pid}/lists", json={"path": str(path), "name": "X", "key_column": "id"})
    assert r.status_code == 422
    assert "None of the IDs" in r.json()["detail"]


def test_opened_first(client):
    first = client.post("/api/projects", json={"name": "First"}).json()["id"]
    second = client.post("/api/projects", json={"name": "Second"}).json()["id"]
    assert [p["id"] for p in client.get("/api/projects").json()] == [second, first]
    assert client.post(f"/api/projects/{first}/opened").status_code == 200
    listed = client.get("/api/projects").json()
    assert [p["id"] for p in listed] == [first, second]
    assert listed[0]["opened"] == dt.date.today().isoformat()
    assert listed[1]["opened"] is None


def test_load_a_project_from_elsewhere(client, tmp_path):
    from oakshield import appsettings

    made = client.post("/api/projects", json={"name": "Shared"}).json()
    folder = appsettings.storage_location() / "Shared"
    # Someone else's computer: a copy of the folder, somewhere OAK Shield doesn't look.
    elsewhere = tmp_path / "share" / "Shared"
    import shutil

    shutil.copytree(folder, elsewhere)
    with appsettings.changing() as s:
        s.projects.pop(made["id"])
    shutil.rmtree(folder)
    assert client.get("/api/projects").json() == []
    # Load… picks the project's oakshield.json; its folder works too.
    r = client.post("/api/projects/load", json={"folder": str(elsewhere / "oakshield.json")})
    assert r.status_code == 200, r.text
    assert r.json()["id"] == made["id"]
    assert [p["name"] for p in client.get("/api/projects").json()] == ["Shared"]
    assert client.post("/api/projects/load", json={"folder": str(elsewhere)}).status_code == 200
    # Not a project folder.
    r = client.post("/api/projects/load", json={"folder": str(tmp_path)})
    assert r.status_code == 422
    assert "isn't an OAK Shield project folder" in r.json()["detail"]
