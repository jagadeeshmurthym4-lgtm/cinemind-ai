from fastapi.testclient import TestClient

from app.main import app
from app.core.database import SessionLocal
from app.models.database import SceneAnalysis, SceneSuggestion


client = TestClient(app)
OWNER = "scene-test-owner"



def test_scene_persistence_and_decisions_are_available_in_the_single_user_library():
    created = client.post(
        "/api/screenplays",
        json={
            "title": "Scene Doctor Test",
            "screenplay": "INT. ROOM - NIGHT\nMARA enters.\nMARA\nWhy is the radio silent?\nELI\nI do not know.",
            "genre": "Drama",
            "tone": "Cinematic",
            "editor_blocks": [
                {"id": "b1", "type": "scene_heading", "text": "INT. ROOM - NIGHT", "sceneNumber": 1},
                {"id": "b2", "type": "action", "text": "Mara enters."},
                {"id": "b3", "type": "character", "text": "MARA"},
                {"id": "b4", "type": "dialogue", "text": "Why is the radio silent?"},
                {"id": "b5", "type": "character", "text": "ELI"},
                {"id": "b6", "type": "dialogue", "text": "I do not know."},
            ],
        },
    )
    assert created.status_code == 200
    screenplay_id = created.json()["id"]

    db = SessionLocal()
    record = SceneAnalysis(
        screenplay_id=screenplay_id,
        owner_id=OWNER,
        analysis_type="scene",
        scene_reference="Scene 1: INT. ROOM - NIGHT",
        original_text="INT. ROOM - NIGHT Mara enters.",
        result_text='{"summary":"Scene purpose is clear.","findings":[],"suggestions":[]}',
        model="test-model",
        provider="gemini",
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    suggestion = SceneSuggestion(
        analysis_id=record.id,
        owner_id=OWNER,
        suggestion_id="s1",
        category="dialogue",
        original_text="Why is the radio silent?",
        suggested_text="Tell me who turned it off.",
        explanation="Creates more immediate conflict.",
        decision="pending",
    )
    db.add(suggestion)
    db.commit()
    db.refresh(suggestion)
    db.close()

    analysis_history = client.get(
        f"/api/screenplays/{screenplay_id}/scene-analysis",
    )
    assert analysis_history.status_code == 200
    assert analysis_history.json()[0]["scene_reference"].startswith("Scene 1")

    decision = client.patch(
        f"/api/scene-suggestions/{suggestion.id}",
        json={"decision": "accepted"},
    )
    assert decision.status_code == 200
    assert decision.json()["decision"] == "accepted"

    assert client.delete(
        f"/api/screenplays/{screenplay_id}",
    ).status_code == 200


def test_scene_request_validation():
    response = client.post(
        "/api/screenplays/999999/scene-analysis",
        json={
            "analysis_type": "scene",
            "scene_reference": "Scene 1",
            "scene_text": "A sufficiently long scene text Mara enters.",
        },
    )
    assert response.status_code == 404
