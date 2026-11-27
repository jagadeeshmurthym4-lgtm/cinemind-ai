import json
import asyncio
import random
from typing import Any
import httpx

from app.core.config import settings
from app.models.schemas import AnalysisRequest


class GeminiPermanentError(RuntimeError):
    pass


class GeminiTemporaryError(RuntimeError):
    pass


def _gemini_error(response: httpx.Response) -> RuntimeError:
    status = response.status_code
    if status in {400, 401, 403, 404, 422}:
        if status in {401, 403}:
            return GeminiPermanentError(
                "Gemini authentication failed. Verify GEMINI_API_KEY in backend/.env."
            )
        return GeminiPermanentError(
            f"Gemini rejected the request ({status}). Check the configured model and request."
        )
    if status == 429:
        return GeminiTemporaryError("Gemini rate limit exceeded.")
    if status >= 500:
        return GeminiTemporaryError(f"Gemini is temporarily unavailable ({status}).")
    return GeminiPermanentError(f"Gemini returned an unexpected status ({status}).")


async def _gemini_generate(url: str, body: dict[str, Any]) -> dict[str, Any]:
    if not settings.gemini_api_key:
        raise GeminiPermanentError(
            "Gemini API key is not configured. Set GEMINI_API_KEY in backend/.env."
        )

    last_error: Exception | None = None
    for attempt in range(3):
        try:
            async with httpx.AsyncClient(timeout=httpx.Timeout(45.0, connect=10.0)) as client:
                response = await client.post(
                    url,
                    params={"key": settings.gemini_api_key},
                    json=body,
                )
            if response.status_code == 200:
                data = response.json()
                try:
                    text = data["candidates"][0]["content"]["parts"][0]["text"]
                    parsed = json.loads(text)
                    if not isinstance(parsed, dict):
                        raise GeminiPermanentError(
                            "Gemini returned a malformed analysis response."
                        )
                    return parsed
                except (KeyError, IndexError, json.JSONDecodeError) as exc:
                    raise GeminiPermanentError(
                        "Gemini returned a malformed analysis response."
                    ) from exc

            error = _gemini_error(response)
            if isinstance(error, GeminiPermanentError):
                raise error
            last_error = error
        except (httpx.TimeoutException, httpx.ConnectError, httpx.ReadError, httpx.WriteError) as exc:
            last_error = GeminiTemporaryError(
                "Gemini could not be reached due to a temporary network error."
            )
        except GeminiPermanentError:
            raise

        if attempt < 2:
            delay = (2 ** attempt) + random.uniform(0, 0.35)
            await asyncio.sleep(delay)

    raise GeminiTemporaryError(
        f"Gemini remained unavailable after retries. {last_error}"
    )


SYSTEM_PROMPT = """You are CineMind AI, a professional screenplay doctor.
Understand the complete screenplay before responding. Preserve the writer's vision.
Distinguish objective continuity, timeline, and logic errors from subjective creative suggestions.
Do not invent facts absent from the screenplay. Explain every major recommendation.
Return valid JSON only with this schema:
{"overall_score": integer 0-100,
"summary": "brief story-level assessment",
"findings": [{"category":"objective|subjective","title":"...", "description":"...", "recommendation":"...", "page_or_scene":"optional"}]}
"""


async def analyze_screenplay(request: AnalysisRequest) -> dict[str, Any]:
    if settings.ai_provider.lower() == "gemini":
        if not settings.gemini_api_key:
            raise RuntimeError(
                "Gemini API key is not configured. Set GEMINI_API_KEY in backend/.env."
            )
        url = (
            "https://generativelanguage.googleapis.com/v1beta/models/"
            f"{settings.gemini_model}:generateContent"
        )
        payload = {
            "systemInstruction": {"parts": [{"text": SYSTEM_PROMPT}]},
            "contents": [{"parts": [{"text": json.dumps({
                "title": request.title,
                "genre": request.genre,
                "tone": request.tone,
                "audience": request.audience,
                "screenplay": request.screenplay,
            })}]}],
            "generationConfig": {"responseMimeType": "application/json", "temperature": 0.3},
        }
        parsed = await _gemini_generate(url, payload)
        parsed.setdefault("summary", "")
        parsed.setdefault("overall_score", 0)
        parsed.setdefault("findings", [])
        parsed["model"] = settings.gemini_model
        parsed["provider"] = "gemini"
        return parsed


async def generate_writer_story(payload: dict[str, Any]) -> dict[str, Any]:
        if not settings.gemini_api_key:
            raise GeminiPermanentError(
                "Gemini API key is not configured. Set GEMINI_API_KEY in backend/.env."
            )
        prompt = """You are CineMind AI Screenplay Writer.
Convert the supplied idea into an editable story plan. Do not invent missing user decisions.
Preserve the requested genre, tone, language and target length.
Return valid JSON only with:
{"title":"...","logline":"...","synopsis":"...","main_conflict":"...",
"protagonist":{"name":"...","role":"Protagonist","motivation":"...","arc":"..."},
"antagonist":{"name":"...","role":"Antagonist","motivation":"...","arc":"..."},
"supporting_characters":[{"name":"...","role":"Supporting","motivation":"...","arc":"..."}],
"three_act_structure":{"act_one":"...","act_two":"...","act_three":"..."},
"plot_points":[{"name":"...","description":"...","scene_reference":"..."}],
"midpoint":"...","climax":"...","ending":"..."}
Use only characters and facts supported by or reasonably derived from the supplied idea."""
        url = (
            "https://generativelanguage.googleapis.com/v1beta/models/"
            f"{settings.gemini_model}:generateContent"
        )
        body = {
            "systemInstruction": {"parts": [{"text": prompt}]},
            "contents": [{"parts": [{"text": json.dumps(payload)}]}],
            "generationConfig": {"responseMimeType": "application/json", "temperature": 0.45},
        }
        parsed = await _gemini_generate(url, body)
        parsed["model"] = settings.gemini_model
        parsed["provider"] = "gemini"
        return parsed


async def generate_writer_scene(payload: dict[str, Any]) -> dict[str, Any]:
        if not settings.gemini_api_key:
            raise GeminiPermanentError(
                "Gemini API key is not configured. Set GEMINI_API_KEY in backend/.env."
            )
        prompt = """You are CineMind AI Screenplay Writer generating one sequential scene.
Use the supplied story brief and continuity context. Preserve established facts and character personalities.
Do not change established events. Use one professionally formatted scene with the existing block types.
Return valid JSON only:
{"scene_heading":"INT./EXT. LOCATION - TIME","scene_summary":"...","blocks":[
{"type":"scene_heading","text":"INT./EXT. LOCATION - TIME"},
{"type":"action","text":"..."},
{"type":"character","text":"CHARACTER"},
{"type":"parenthetical","text":"(quietly)"},
{"type":"dialogue","text":"..."},
{"type":"transition","text":"CUT TO:"}
],"continuity_notes":["..."]}
Actions and dialogue must not introduce contradictions. Keep generated text optional and suitable for user review."""
        url = (
            "https://generativelanguage.googleapis.com/v1beta/models/"
            f"{settings.gemini_model}:generateContent"
        )
        body = {
            "systemInstruction": {"parts": [{"text": prompt}]},
            "contents": [{"parts": [{"text": json.dumps(payload)}]}],
            "generationConfig": {"responseMimeType": "application/json", "temperature": 0.55},
        }
        parsed = await _gemini_generate(url, body)
        parsed["model"] = settings.gemini_model
        parsed["provider"] = "gemini"
        return parsed


async def analyze_scene(
    analysis_type: str,
    title: str,
    genre: str,
    tone: str,
    scene_reference: str,
    scene_text: str,
    sequence_text: str = "",
) -> dict[str, Any]:
    if not settings.gemini_api_key:
        raise GeminiPermanentError(
            "Gemini API key is not configured. Set GEMINI_API_KEY in backend/.env."
        )

    purpose = {
        "scene": "Analyze one scene for purpose, conflict, pacing, unnecessary actions, emotional impact, and whether it advances the story.",
        "dialogue": "Analyze dialogue for unnatural phrasing, repetition, weak conversation, character voice, exposition, and stronger alternatives.",
        "sequence": "Analyze connected scenes for sequence objective, transitions, narrative gaps, rising tension, repetition, and story advancement.",
        "emotional": "Analyze suspense, emotional intensity, dramatic tension, emotional peaks, low-impact moments, and audience engagement.",
    }[analysis_type]
    prompt = (
        "You are CineMind Scene & Sequence Doctor. "
        + purpose
        + " Never rewrite silently or invent facts outside the supplied scene. "
        "Every alternative must preserve established character motivations and be optional. "
        "Return JSON only: "
        '{"summary":"...","scene_purpose":"...","conflict":"...","pacing":"...","emotional_impact":"...","story_advancement":"...","findings":[{"title":"...","type":"confirmed|subjective","explanation":"...","scene_reference":"...","recommendation":"..."}],"suggestions":[{"id":"s1","category":"action|dialogue|pacing|purpose|emotion|structure","original":"...","suggested":"...","explanation":"..."}],"sequence_objective":"...","tension_progression":"..."}.'
    )
    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"{settings.gemini_model}:generateContent"
    )
    body = {
        "systemInstruction": {"parts": [{"text": prompt}]},
        "contents": [{"parts": [{"text": json.dumps({
            "title": title,
            "genre": genre,
            "tone": tone,
            "analysis_type": analysis_type,
            "scene_reference": scene_reference,
            "scene": scene_text,
            "sequence": sequence_text,
        })}]}],
        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.25},
    }
    parsed = await _gemini_generate(url, body)
    parsed.setdefault("summary", "")
    parsed.setdefault("scene_purpose", "")
    parsed.setdefault("conflict", "")
    parsed.setdefault("pacing", "")
    parsed.setdefault("emotional_impact", "")
    parsed.setdefault("story_advancement", "")
    parsed.setdefault("findings", [])
    parsed.setdefault("suggestions", [])
    parsed.setdefault("sequence_objective", "")
    parsed.setdefault("tension_progression", "")
    parsed["model"] = settings.gemini_model
    parsed["provider"] = "gemini"
    return parsed


SPECIALIST_PROMPTS = {
    "scene": "Purpose: Scene-level diagnosis. Identify weak, redundant, or inactive scenes; propose complete replacement or revision alternatives; distinguish objective problems from subjective craft choices.",
    "sequence": "Purpose: Sequence and ordering diagnosis. Detect pacing breaks and weak transitions; propose a continuity-preserving scene arrangement and explain the cause-effect logic of each moved scene.",
    "character": "Purpose: Character and relationship diagnosis. Analyze goals, motivations, contradictions, behavior shifts, arcs, supporting-character function, and casting/role potential.",
    "dialogue": "Purpose: Dialogue diagnosis. Identify exposition, generic subtext, unnatural phrasing, and voice inconsistency; propose line replacements that preserve each character's established speaking style.",
    "plot": "Purpose: Continuity and plot logic diagnosis. Detect contradictions, timeline failures, unexplained events, causal gaps, and unresolved elements; label only supported problems as objective.",
    "climax": "Purpose: Climax architecture. Analyze present stakes and causality; propose 2-3 alternative climaxes that are logically consistent, emotionally distinct, and faithful to established characters.",
    "generator": "Purpose: Screenplay generation. Convert the premise and context into a structured screenplay with a title, ordered scenes, INT./EXT. headings, locations, times, action, and character dialogue.",
}


async def run_specialist(tool: str, payload: dict[str, Any]) -> dict[str, Any]:
    if tool not in SPECIALIST_PROMPTS:
        raise ValueError("Unknown specialist tool")
    if settings.ai_provider.lower() != "gemini":
        raise RuntimeError(f"Unsupported AI_PROVIDER: {settings.ai_provider}")
    if not settings.gemini_api_key:
        raise RuntimeError(
            "Gemini API key is not configured. Set GEMINI_API_KEY in backend/.env."
        )

    prompt = (
        "You are CineMind AI, a professional screenplay doctor. "
        + SPECIALIST_PROMPTS[tool]
        + " Understand the full material before responding. Never silently change the original. "
        "Distinguish objective findings from subjective creative suggestions. Do not invent facts. "
        + (
            'For generator, return JSON only with "summary", "overall_score", "screenplay" '
            '(complete formatted screenplay text), and "scenes" (array of objects containing '
            'heading, action, and dialogue array with character/text). Do not include invented '
            'plot facts beyond the supplied premise.'
            if tool == "generator"
            else 'Return JSON only with fields "summary", "overall_score" (0-100), '
            '"findings" (list of objects with title, type, description, recommendation, original_excerpt), '
            'and "alternatives" (list of objects with title, text, rationale). '
            'For every finding, identify whether it is objective or subjective in "type".'
        )
    )
    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"{settings.gemini_model}:generateContent"
    )
    body = {
        "systemInstruction": {"parts": [{"text": prompt}]},
        "contents": [{"parts": [{"text": json.dumps(payload)}]}],
        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.35},
    }
    parsed = await _gemini_generate(url, body)
    parsed.setdefault("summary", "")
    parsed.setdefault("modifications", [])
    parsed.setdefault("findings", [])
    parsed.setdefault("alternatives", [])
    if tool == "generator":
        parsed.setdefault("screenplay", "")
        parsed.setdefault("scenes", [])
    parsed.setdefault("summary", "")
    parsed.setdefault("overall_score", 0)
    parsed["model"] = settings.gemini_model
    parsed["provider"] = "gemini"
    return parsed


async def compare_versions(original: str, improved: str) -> dict[str, Any]:
    if not settings.gemini_api_key:
        raise RuntimeError(
            "Gemini API key is not configured. Set GEMINI_API_KEY in backend/.env."
        )
    prompt = """Compare an original screenplay with a writer-approved improved version.
Identify only real textual changes. Do not invent changes or describe the scenes differently.
Return JSON only:
{"summary":"...", "modifications":[{"id":"m1","category":"dialogue|description|structure|continuation","original":"exact original text","improved":"exact improved text","reason":"...","accepted":false}]}
Keep original and improved excerpts exact. If no meaningful change exists, return an empty modifications list."""
    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"{settings.gemini_model}:generateContent"
    )
    body = {
        "systemInstruction": {"parts": [{"text": prompt}]},
        "contents": [{"parts": [{"text": json.dumps({
            "original": original,
            "improved": improved,
        })}]}],
        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.1},
    }
    parsed = await _gemini_generate(url, body)
    parsed["model"] = settings.gemini_model
    parsed["provider"] = "gemini"
    return parsed


def split_screenplay_context(screenplay: str, chunk_size: int = 40_000) -> list[str]:
    if len(screenplay) <= chunk_size:
        return [screenplay]
    chunks: list[str] = []
    start = 0
    while start < len(screenplay):
        end = min(len(screenplay), start + chunk_size)
        if end < len(screenplay):
            scene_break = screenplay.rfind("\n\n", start, end)
            if scene_break > start + chunk_size // 2:
                end = scene_break
        chunks.append(screenplay[start:end].strip())
        start = end
    return chunks


async def analyze_story(title: str, screenplay: str, genre: str, tone: str) -> dict[str, Any]:
    if settings.ai_provider.lower() != "gemini":
        raise RuntimeError(f"Unsupported AI_PROVIDER: {settings.ai_provider}")
    if not settings.gemini_api_key:
        raise GeminiPermanentError(
            "Gemini API key is not configured. Set GEMINI_API_KEY in backend/.env."
        )

    chunks = split_screenplay_context(screenplay)
    chunk_text = "\n\n".join(
        f"[SCREENPLAY SECTION {index + 1} OF {len(chunks)}]\n{chunk}"
        for index, chunk in enumerate(chunks)
    )
    prompt = """You are CineMind Story Intelligence. Analyze the complete screenplay in its preserved section order.
Do not invent facts or silently alter the screenplay. Distinguish confirmed issues from possible issues.
Provide evidence and scene references for every major judgment. Scores must be justified by the evidence.
Return valid JSON only:
{
 "summary":"...",
 "structure":{"setup":"...","inciting_incident":"...","first_plot_point":"...","midpoint":"...","second_plot_point":"...","climax":"...","resolution":"...","missing_or_weak":[]},
 "plot_issues":[{"type":"contradiction|unexplained_decision|unresolved_thread|causal_gap|missing_setup","certainty":"confirmed|possible","title":"...","explanation":"...","scene_references":["..."],"solution":"..."}],
 "timeline":[{"label":"...","scene_reference":"...","time_reference":"...","certainty":"confirmed|possible"}],
 "pacing":[{"scene_reference":"...","tension":0,"length_assessment":"short|appropriate|long|unknown","observation":"...","improvement":"..."}],
 "scores":{
  "plot_coherence":{"score":0,"explanation":"...","evidence":["..."],"suggestions":["..."]},
  "conflict":{"score":0,"explanation":"...","evidence":["..."],"suggestions":["..."]},
  "stakes":{"score":0,"explanation":"...","evidence":["..."],"suggestions":["..."]},
  "pacing":{"score":0,"explanation":"...","evidence":["..."],"suggestions":["..."]},
  "emotional_impact":{"score":0,"explanation":"...","evidence":["..."],"suggestions":["..."]},
  "story_structure":{"score":0,"explanation":"...","evidence":["..."],"suggestions":["..."]}
 },
 "scenes":[{"scene_reference":"...","summary":"...","conflict":"...","emotional_progression":"..."}]
}"""
    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"{settings.gemini_model}:generateContent"
    )
    body = {
        "systemInstruction": {"parts": [{"text": prompt}]},
        "contents": [{"parts": [{"text": json.dumps({
            "title": title,
            "genre": genre,
            "tone": tone,
            "section_count": len(chunks),
            "screenplay": chunk_text,
        })}]}],
        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.2},
    }
    parsed = await _gemini_generate(url, body)
    parsed.setdefault("summary", "")
    parsed.setdefault("structure", {})
    parsed.setdefault("plot_issues", [])
    parsed.setdefault("timeline", [])
    parsed.setdefault("pacing", [])
    parsed.setdefault("scores", {})
    parsed.setdefault("scenes", [])
    parsed["model"] = settings.gemini_model
    parsed["provider"] = "gemini"
    return parsed
