from fastapi.testclient import TestClient

from app.core.database import SessionLocal
from app.main import app
from app.models.database import CharacterProfile


client = TestClient(app)



def create_screenplay(title="Character Test"):
    response = client.post(
        "/api/screenplays",
        json={
            "title": title,
            "screenplay": "INT. LIGHTHOUSE - NIGHT\nMARA enters.\nMARA\nDid Eli reach the mainland?\nELI\nThe radio is silent.",
            "genre": "Drama",
            "tone": "Cinematic",
            "editor_blocks": [
                {"id": "1", "type": "scene_heading", "text": "INT. LIGHTHOUSE - NIGHT", "sceneNumber": 1},
                {"id": "2", "type": "character", "text": "MARA"},
                {"id": "3", "type": "dialogue", "text": "Did Eli reach the mainland?"},
                {"id": "4", "type": "character", "text": "ELI"},
                {"id": "5", "type": "dialogue", "text": "The radio is silent."},
            ],
        },
    )
    assert response.status_code == 200
    return response.json()


def test_character_crud_is_available_in_the_single_user_library():
    screenplay = create_screenplay()
    screenplay_id = screenplay["id"]

    created = client.post(
        f"/api/screenplays/{screenplay_id}/characters",
        json={
            "name": "Mara",
            "age": "34",
            "gender": "Female",
            "occupation": "Lighthouse keeper",
            "backstory": "Raised near the coast.",
            "personality_traits": ["Reserved", "Determined"],
            "goals": "Find Eli",
            "motivations": "Protect the remaining radio",
            "strengths": "Resourceful",
            "weaknesses": "Distrustful",
            "fears": "Isolation",
            "internal_conflict": "Hope versus caution",
            "external_conflict": "A failing radio",
            "role": "Protagonist",
            "arc_beginning": "Isolated",
            "arc_middle": "Forced to trust",
            "arc_ending": "Takes action",
        },
    )
    assert created.status_code == 200
    character = created.json()

    db = SessionLocal()
    stored_character = db.get(CharacterProfile, character["id"])
    stored_character.owner_id = "legacy-account-id"
    db.commit()
    db.close()

    duplicate = client.post(
        f"/api/screenplays/{screenplay_id}/characters",
        json={"name": "Mara"},
    )
    assert duplicate.status_code == 409

    single_user_read = client.get(
        f"/api/screenplays/{screenplay_id}/characters",
    )
    assert single_user_read.status_code == 200
    assert len(single_user_read.json()) == 1

    updated = client.patch(
        f"/api/characters/{character['id']}",
        json={"occupation": "Senior lighthouse keeper", "weaknesses": "Fear of losing control"},
    )
    assert updated.status_code == 200
    assert updated.json()["occupation"] == "Senior lighthouse keeper"

    deleted = client.delete(
        f"/api/characters/{character['id']}",
    )
    assert deleted.status_code == 200
    client.delete(f"/api/screenplays/{screenplay_id}")


def test_relationship_persistence_and_validation():
    screenplay = create_screenplay("Relationship Test")
    screenplay_id = screenplay["id"]
    mara = client.post(
        f"/api/screenplays/{screenplay_id}/characters",
        json={"name": "Mara", "role": "Protagonist"},
    ).json()
    eli = client.post(
        f"/api/screenplays/{screenplay_id}/characters",
        json={"name": "Eli", "role": "Supporting"},
    ).json()

    relationship = client.post(
        f"/api/screenplays/{screenplay_id}/relationships",
        json={
            "source_character_id": mara["id"],
            "target_character_id": eli["id"],
            "relationship_type": "Family",
            "description": "Estranged siblings.",
        },
    )
    assert relationship.status_code == 200
    relationship_id = relationship.json()["id"]

    listed = client.get(
        f"/api/screenplays/{screenplay_id}/relationships",
    )
    assert listed.status_code == 200
    assert listed.json()[0]["relationship_type"] == "Family"

    updated = client.patch(
        f"/api/relationships/{relationship_id}",
        json={
            "source_character_id": mara["id"],
            "target_character_id": eli["id"],
            "relationship_type": "Rivalry",
            "description": "Trust has deteriorated.",
        },
    )
    assert updated.status_code == 200
    assert updated.json()["relationship_type"] == "Rivalry"

    deleted = client.delete(
        f"/api/relationships/{relationship_id}",
    )
    assert deleted.status_code == 200
    client.delete(f"/api/screenplays/{screenplay_id}")


def test_detected_character_import_and_no_duplicate():
    screenplay = create_screenplay("Detection Test")
    screenplay_id = screenplay["id"]
    detected = client.get(
        f"/api/screenplays/{screenplay_id}/characters/detect",
    )
    assert detected.status_code == 200
    names = {item["name"] for item in detected.json()["detected"]}
    assert "MARA" in names
    assert "ELI" in names

    imported = client.post(
        f"/api/screenplays/{screenplay_id}/characters/import",
        json={"name": "MARA", "role": "Protagonist"},
    )
    assert imported.status_code == 200

    again = client.post(
        f"/api/screenplays/{screenplay_id}/characters/import",
        json={"name": "MARA", "role": "Supporting"},
    )
    assert again.status_code == 200
    assert imported.json()["id"] == again.json()["id"]

    characters = client.get(
        f"/api/screenplays/{screenplay_id}/characters",
    )
    assert len(characters.json()) == 1
    client.delete(f"/api/screenplays/{screenplay_id}")
