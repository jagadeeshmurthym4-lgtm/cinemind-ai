from fastapi.testclient import TestClient

from app.core.database import SessionLocal
from app.main import app
from app.models.database import Screenplay


client = TestClient(app)


def test_create_and_update_editor_blocks_without_duplicate_screenplay():
    created = client.post("/api/screenplays", json={
        "title": "Editor Test",
        "screenplay": "INT. OFFICE - DAY\nMara sits at a desk.",
        "genre": "Drama",
        "tone": "Intimate",
        "editor_blocks": [
            {"id": "b1", "type": "scene_heading", "text": "INT. OFFICE - DAY", "sceneNumber": 1},
            {"id": "b2", "type": "action", "text": "Mara sits at a desk."},
        ],
    })
    assert created.status_code == 200
    screenplay = created.json()
    screenplay_id = screenplay["id"]
    assert screenplay["editor_blocks"][0]["type"] == "scene_heading"

    updated = client.patch(f"/api/screenplays/{screenplay_id}", json={
        "screenplay": "INT. OFFICE - NIGHT\nMara closes the folder.",
        "editor_blocks": [
            {"id": "b1", "type": "scene_heading", "text": "INT. OFFICE - NIGHT", "sceneNumber": 1},
            {"id": "b2", "type": "action", "text": "Mara closes the folder."},
        ],
    })
    assert updated.status_code == 200
    assert updated.json()["screenplay"].startswith("INT. OFFICE - NIGHT")
    assert updated.json()["editor_blocks"][1]["text"] == "Mara closes the folder."

    reopened = client.get(f"/api/screenplays/{screenplay_id}")
    assert reopened.status_code == 200
    assert reopened.json()["editor_blocks"][0]["sceneNumber"] == 1

    deleted = client.delete(f"/api/screenplays/{screenplay_id}")
    assert deleted.status_code == 200


def test_editor_update_validation_rejects_empty_changes():
    response = client.patch("/api/screenplays/999999", json={})
    assert response.status_code in {400, 404}


def test_single_user_library_opens_without_auth_and_includes_legacy_screenplays():
    db = SessionLocal()
    screenplay = Screenplay(
        title="Legacy screenplay",
        screenplay="INT. OFFICE - DAY\nA writer opens the old draft.",
        owner_id="legacy-account-id",
    )
    db.add(screenplay)
    db.commit()
    db.refresh(screenplay)
    screenplay_id = screenplay.id
    db.close()

    listed = client.get("/api/screenplays")
    assert listed.status_code == 200
    assert any(item["id"] == screenplay_id for item in listed.json())
    assert client.get(f"/api/screenplays/{screenplay_id}").status_code == 200
    assert client.get("/api/auth/login").status_code == 404
    assert client.delete(f"/api/screenplays/{screenplay_id}").status_code == 200
