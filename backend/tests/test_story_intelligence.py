from fastapi.testclient import TestClient

from app.main import app
from app.core.database import SessionLocal
from app.models.database import StoryAnalysis
from app.models.schemas import StoryAnalysisResponse
from app.services.ai import split_screenplay_context


client = TestClient(app)
OWNER = "story-test-owner"



def valid_result():
    def score(name):
        return {
            "score": 75,
            "explanation": f"Evidence supports {name}.",
            "evidence": ["Scene 1 establishes the central conflict."],
            "suggestions": ["Strengthen the midsection payoff."],
        }
    return {
        "summary": "A coherent opening with an identified setup and conflict.",
        "structure": {
            "setup": "Scene 1 introduces Mara.",
            "inciting_incident": "Scene 2 reveals the radio failure.",
            "first_plot_point": "",
            "midpoint": "",
            "second_plot_point": "",
            "climax": "",
            "resolution": "",
            "missing_or_weak": ["Second plot point is not explicit."],
        },
        "plot_issues": [
            {
                "type": "missing_setup",
                "certainty": "possible",
                "title": "Generator motivation is unclear",
                "explanation": "No scene establishes why the backup generator is stored outside.",
                "scene_references": ["Scene 2"],
                "solution": "Add a setup line explaining the fuel location.",
            }
        ],
        "timeline": [
            {
                "label": "Storm arrives",
                "scene_reference": "Scene 1",
                "time_reference": "Night",
                "certainty": "confirmed",
            }
        ],
        "pacing": [
            {
                "scene_reference": "Scene 1",
                "tension": 55,
                "length_assessment": "appropriate",
                "observation": "The opening establishes the immediate problem.",
                "improvement": "Maintain the early tension.",
            }
        ],
        "scores": {
            "plot_coherence": score("plot coherence"),
            "conflict": score("conflict"),
            "stakes": score("stakes"),
            "pacing": score("pacing"),
            "emotional_impact": score("emotional impact"),
            "story_structure": score("story structure"),
        },
        "scenes": [
            {
                "scene_reference": "Scene 1",
                "summary": "Mara enters the lighthouse.",
                "conflict": "The radio has failed.",
                "emotional_progression": "Unease escalates.",
            }
        ],
        "model": "test-model",
        "provider": "gemini",
    }


def test_story_analysis_schema_rejects_invalid_scores():
    result = valid_result()
    result["scores"]["pacing"]["score"] = 101
    try:
        StoryAnalysisResponse.model_validate(result)
        assert False, "Invalid score should fail validation"
    except Exception:
        assert True


def test_story_analysis_persistence_is_available_without_account_scope():
    created = client.post(
        "/api/screenplays",
        json={
            "title": "Story Persistence Test",
            "screenplay": "INT. LIGHTHOUSE - NIGHT Mara enters. The radio is silent.",
            "genre": "Drama",
            "tone": "Cinematic",
        },
    )
    assert created.status_code == 200
    screenplay_id = created.json()["id"]
    db = SessionLocal()
    record = StoryAnalysis(
        screenplay_id=screenplay_id,
        owner_id=OWNER,
        summary="Persisted test result.",
        structure_text='{"setup":"Scene 1"}',
        plot_issues_text="[]",
        timeline_text="[]",
        pacing_text="[]",
        scores_text='{"plot_coherence":{"score":75,"explanation":"Evidence"}}',
        scenes_text="[]",
        model="test-model",
        provider="gemini",
    )
    db.add(record)
    db.commit()
    db.refresh(record)
    db.close()

    analysis_history = client.get(
        f"/api/screenplays/{screenplay_id}/story-analysis",
    )
    assert analysis_history.status_code == 200
    assert len(analysis_history.json()) == 1
    assert analysis_history.json()[0]["summary"] == "Persisted test result."

    assert client.delete(
        f"/api/screenplays/{screenplay_id}",
    ).status_code == 200


def test_large_screenplay_is_split_in_scene_preserving_chunks():
    text = ("INT. ROOM - NIGHT\nMara speaks.\n\n" * 6000)
    chunks = split_screenplay_context(text)
    assert len(chunks) > 1
    assert all(chunk for chunk in chunks)
    assert chunks[0] != chunks[-1]
    assert "".join(chunks).replace("\n", "")[:40]
