from fastapi.testclient import TestClient

from app.main import app
from app.models.schemas import (
    WriterStoryResponse,
    WriterSceneResponse,
)


client = TestClient(app)


def valid_story():
    return {
        "title": "The Last Lighthouse",
        "logline": "A lighthouse keeper fights a storm and a moral dilemma.",
        "synopsis": "Mara discovers an approaching rescue boat while the radio fails.",
        "main_conflict": "Save the boat or protect the transmitter.",
        "protagonist": {"name": "Mara", "role": "Protagonist", "motivation": "Protect life", "arc": "From isolation to courage"},
        "antagonist": {"name": "Storm", "role": "Antagonist", "motivation": "Threatens the coast", "arc": "No character arc"},
        "supporting_characters": [{"name": "Eli", "role": "Supporting", "motivation": "Repair the radio", "arc": "Reconciles with Mara"}],
        "three_act_structure": {"act_one": "Setup", "act_two": "Escalation", "act_three": "Climax"},
        "plot_points": [{"name": "Inciting incident", "description": "A boat appears", "scene_reference": "Scene 2"}],
        "midpoint": "Mara chooses to begin the rescue.",
        "climax": "Mara restores the transmitter during the rescue.",
        "ending": "The boat reaches shore.",
        "model": "test-model",
        "provider": "gemini",
    }


def valid_scene():
    return {
        "scene_heading": "INT. LIGHTHOUSE - NIGHT",
        "scene_summary": "Mara and Eli attempt to restore communication.",
        "blocks": [
            {"type": "scene_heading", "text": "INT. LIGHTHOUSE - NIGHT"},
            {"type": "action", "text": "Mara opens the radio cabinet."},
            {"type": "character", "text": "MARA"},
            {"type": "dialogue", "text": "We cannot leave that boat out there."},
            {"type": "parenthetical", "text": "(urgent)"},
            {"type": "dialogue", "text": "Help me restore the transmitter."},
            {"type": "transition", "text": "CUT TO:"},
        ],
        "continuity_notes": ["The storm remains active."],
        "model": "test-model",
        "provider": "gemini",
    }


def test_story_plan_schema_accepts_valid_structure():
    result = WriterStoryResponse.model_validate(valid_story())
    assert result.title == "The Last Lighthouse"
    assert result.protagonist.name == "Mara"


def test_story_plan_schema_rejects_missing_title():
    result = valid_story()
    result["title"] = ""
    try:
        WriterStoryResponse.model_validate(result)
        assert False
    except Exception:
        assert True


def test_scene_schema_accepts_editor_block_types():
    result = WriterSceneResponse.model_validate(valid_scene())
    types = {block.type for block in result.blocks}
    assert "scene_heading" in types
    assert "character" in types
    assert "dialogue" in types
    assert "transition" in types


def test_writer_story_request_validation():
    response = client.post("/api/writer/story", json={
        "idea": "short",
        "genre": "Drama",
        "tone": "Cinematic",
        "language": "English",
        "length": "Short film",
    })
    assert response.status_code == 422


def test_writer_scene_request_validation():
    response = client.post("/api/writer/scene", json={
        "title": "Test",
        "story_brief": "A sufficiently detailed story brief about a lighthouse and a rescue.",
        "scene_objective": "",
        "emotional_intensity": "Moderate",
        "rewrite_action": "Generate",
    })
    assert response.status_code == 422
