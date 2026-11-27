from datetime import datetime
import json
import re
from typing import Literal
from pydantic import BaseModel, Field, field_validator


class AnalysisRequest(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    screenplay: str = Field(min_length=20, max_length=500_000)
    genre: str = Field(default="Unknown", max_length=100)
    tone: str = Field(default="Not specified", max_length=100)
    audience: str = Field(default="General", max_length=100)
    screenplay_id: int | None = Field(default=None, ge=1)

    @field_validator("title", "screenplay")
    @classmethod
    def no_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Value cannot be blank")
        return value.strip()


class Finding(BaseModel):
    category: Literal["objective", "subjective"]
    title: str
    description: str
    recommendation: str
    page_or_scene: str | None = None


class AnalysisResponse(BaseModel):
    overall_score: int = Field(ge=0, le=100)
    summary: str
    findings: list[Finding]
    model: str
    provider: str


class ScreenplayCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    screenplay: str = Field(min_length=20, max_length=500_000)
    genre: str = Field(default="Unknown", max_length=100)
    tone: str = Field(default="Not specified", max_length=100)
    editor_blocks: list[dict] = Field(default_factory=list, max_length=10_000)


class ScreenplayResponse(BaseModel):
    id: int
    title: str
    screenplay: str
    genre: str
    tone: str
    editor_blocks: list[dict] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime
    
    @field_validator("editor_blocks", mode="before")
    @classmethod
    def decode_editor_blocks(cls, value):
        if isinstance(value, str):
            try:
                parsed = json.loads(value)
                return parsed if isinstance(parsed, list) else []
            except Exception:
                return []
        return value


class SpecialistRequest(BaseModel):
    screenplay: str = Field(min_length=20, max_length=500_000)
    title: str = Field(default="Untitled screenplay", max_length=200)
    genre: str = Field(default="Unknown", max_length=100)
    tone: str = Field(default="Not specified", max_length=100)
    focus: str = Field(default="", max_length=300)


class ComparisonRequest(BaseModel):
    original: str = Field(min_length=20, max_length=500_000)
    improved: str = Field(min_length=20, max_length=500_000)


class ScreenplayUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=200)
    screenplay: str | None = Field(default=None, min_length=20, max_length=500_000)
    genre: str | None = Field(default=None, max_length=100)
    tone: str | None = Field(default=None, max_length=100)
    editor_blocks: list[dict] | None = Field(default=None, max_length=10_000)


class Modification(BaseModel):
    id: str = Field(min_length=1, max_length=200)
    category: str = Field(default="continuity", max_length=100)
    original: str = Field(default="", max_length=500_000)
    improved: str = Field(default="", max_length=500_000)
    reason: str = Field(default="", max_length=10_000)


class RevisionCreate(BaseModel):
    label: str = Field(default="Revision", min_length=1, max_length=200)
    original: str = Field(min_length=20, max_length=500_000)
    improved: str = Field(min_length=20, max_length=500_000)
    summary: str = Field(default="", max_length=10_000)
    modifications: list[Modification] = Field(default_factory=list, max_length=500)


class RevisionResponse(BaseModel):
    id: int
    screenplay_id: int
    label: str
    original_text: str
    improved_text: str
    summary: str
    created_at: datetime
    modifications: list[dict] = Field(default_factory=list)
    decisions: list[dict] = Field(default_factory=list)


class DecisionCreate(BaseModel):
    modification_id: str = Field(min_length=1, max_length=200)
    decision: Literal["accepted", "rejected"]
    original: str = Field(default="", max_length=500_000)
    improved: str = Field(default="", max_length=500_000)
    reason: str = Field(default="", max_length=10_000)


class BulkDecisionCreate(BaseModel):
    decision: Literal["accepted", "rejected"]


class RevisionRestore(BaseModel):
    version: Literal["original", "improved"] = "improved"


class CharacterCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    age: str = Field(default="", max_length=50)
    gender: str = Field(default="", max_length=100)
    occupation: str = Field(default="", max_length=200)
    backstory: str = Field(default="", max_length=20_000)
    personality_traits: list[str] = Field(default_factory=list, max_length=100)
    goals: str = Field(default="", max_length=20_000)
    motivations: str = Field(default="", max_length=20_000)
    strengths: str = Field(default="", max_length=20_000)
    weaknesses: str = Field(default="", max_length=20_000)
    fears: str = Field(default="", max_length=20_000)
    internal_conflict: str = Field(default="", max_length=20_000)
    external_conflict: str = Field(default="", max_length=20_000)
    role: Literal["Protagonist", "Antagonist", "Supporting", "Other"] = "Supporting"
    arc_beginning: str = Field(default="", max_length=20_000)
    arc_middle: str = Field(default="", max_length=20_000)
    arc_ending: str = Field(default="", max_length=20_000)
    first_scene: str = Field(default="", max_length=200)
    last_scene: str = Field(default="", max_length=200)


class CharacterUpdate(CharacterCreate):
    name: str | None = Field(default=None, min_length=1, max_length=200)


class CharacterResponse(BaseModel):
    id: int
    screenplay_id: int
    name: str
    age: str
    gender: str
    occupation: str
    backstory: str
    personality_traits: list[str]
    goals: str
    motivations: str
    strengths: str
    weaknesses: str
    fears: str
    internal_conflict: str
    external_conflict: str
    role: str
    arc_beginning: str
    arc_middle: str
    arc_ending: str
    first_scene: str
    last_scene: str
    created_at: datetime
    updated_at: datetime


class RelationshipCreate(BaseModel):
    source_character_id: int = Field(ge=1)
    target_character_id: int = Field(ge=1)
    relationship_type: Literal["Family", "Friendship", "Romance", "Rivalry", "Enemy", "Mentor"]
    description: str = Field(default="", max_length=10_000)


class RelationshipResponse(BaseModel):
    id: int
    screenplay_id: int
    source_character_id: int
    target_character_id: int
    relationship_type: str
    description: str
    created_at: datetime
    updated_at: datetime


class CharacterAnalysisRequest(BaseModel):
    analysis_type: Literal["personality", "arc", "consistency"] = "personality"


class StoryStrength(BaseModel):
    score: int = Field(ge=0, le=100)
    explanation: str = Field(min_length=1, max_length=5000)
    evidence: list[str] = Field(default_factory=list, max_length=20)
    suggestions: list[str] = Field(default_factory=list, max_length=20)


class StoryStructure(BaseModel):
    setup: str = Field(default="")
    inciting_incident: str = Field(default="")
    first_plot_point: str = Field(default="")
    midpoint: str = Field(default="")
    second_plot_point: str = Field(default="")
    climax: str = Field(default="")
    resolution: str = Field(default="")
    missing_or_weak: list[str] = Field(default_factory=list, max_length=30)


class PlotIssue(BaseModel):
    type: str = Field(min_length=1, max_length=100)
    certainty: Literal["confirmed", "possible"]
    title: str = Field(min_length=1, max_length=300)
    explanation: str = Field(min_length=1, max_length=5000)
    scene_references: list[str] = Field(default_factory=list, max_length=30)
    solution: str = Field(default="", max_length=5000)


class TimelineEvent(BaseModel):
    label: str = Field(min_length=1, max_length=300)
    scene_reference: str = Field(default="", max_length=300)
    time_reference: str = Field(default="", max_length=300)
    certainty: Literal["confirmed", "possible"] = "confirmed"


class PacingPoint(BaseModel):
    scene_reference: str = Field(min_length=1, max_length=300)
    tension: int = Field(ge=0, le=100)
    length_assessment: Literal["short", "appropriate", "long", "unknown"] = "unknown"
    observation: str = Field(default="", max_length=3000)
    improvement: str = Field(default="", max_length=3000)


class SceneBreakdown(BaseModel):
    scene_reference: str = Field(min_length=1, max_length=300)
    summary: str = Field(default="", max_length=3000)
    conflict: str = Field(default="", max_length=3000)
    emotional_progression: str = Field(default="", max_length=3000)


class StoryAnalysisResponse(BaseModel):
    summary: str = Field(min_length=1, max_length=10_000)
    structure: StoryStructure
    plot_issues: list[PlotIssue] = Field(default_factory=list, max_length=100)
    timeline: list[TimelineEvent] = Field(default_factory=list, max_length=100)
    pacing: list[PacingPoint] = Field(default_factory=list, max_length=200)
    scores: dict[str, StoryStrength]
    scenes: list[SceneBreakdown] = Field(default_factory=list, max_length=300)
    model: str
    provider: str


class SceneAnalysisRequest(BaseModel):
    analysis_type: Literal["scene", "dialogue", "sequence", "emotional"] = "scene"
    scene_reference: str = Field(default="", max_length=300)
    scene_text: str = Field(default="", max_length=500_000)
    sequence_text: str = Field(default="", max_length=500_000)


class SceneSuggestionItem(BaseModel):
    id: str = Field(min_length=1, max_length=200)
    category: Literal["action", "dialogue", "pacing", "purpose", "emotion", "structure"]
    original: str = Field(default="", max_length=500_000)
    suggested: str = Field(min_length=1, max_length=500_000)
    explanation: str = Field(min_length=1, max_length=5000)


class SceneAnalysisResponse(BaseModel):
    summary: str = Field(min_length=1, max_length=10_000)
    scene_purpose: str = Field(default="", max_length=5000)
    conflict: str = Field(default="", max_length=5000)
    pacing: str = Field(default="", max_length=5000)
    emotional_impact: str = Field(default="", max_length=5000)
    story_advancement: str = Field(default="", max_length=5000)
    findings: list[dict] = Field(default_factory=list, max_length=100)
    suggestions: list[SceneSuggestionItem] = Field(default_factory=list, max_length=100)
    sequence_objective: str = Field(default="", max_length=5000)
    tension_progression: str = Field(default="", max_length=5000)
    model: str
    provider: str


class SuggestionDecision(BaseModel):
    decision: Literal["accepted", "rejected"]


class ExportRequest(BaseModel):
    format: Literal["pdf", "fountain", "fdx", "docx", "txt"]
    title: str | None = Field(default=None, max_length=200)
    author: str = Field(default="", max_length=200)


class SnapshotCreate(BaseModel):
    label: str = Field(default="Automatic revision", min_length=1, max_length=200)
    reason: str = Field(default="", max_length=2000)


class WriterPlotPoint(BaseModel):
    name: str = Field(min_length=1, max_length=300)
    description: str = Field(min_length=1, max_length=5000)
    scene_reference: str = Field(default="", max_length=300)


class WriterCharacter(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    role: str = Field(default="Supporting", max_length=100)
    motivation: str = Field(default="", max_length=5000)
    arc: str = Field(default="", max_length=5000)


class WriterStoryRequest(BaseModel):
    idea: str = Field(min_length=20, max_length=20_000)
    genre: str = Field(default="Drama", max_length=100)
    tone: str = Field(default="Cinematic", max_length=100)
    language: str = Field(default="English", max_length=100)
    length: Literal["Short film", "Feature film", "Limited series"] = "Short film"
    premise: str = Field(default="", max_length=20_000)
    character_notes: str = Field(default="", max_length=20_000)


class WriterStoryResponse(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    logline: str = Field(min_length=1, max_length=5000)
    synopsis: str = Field(min_length=1, max_length=20_000)
    main_conflict: str = Field(min_length=1, max_length=5000)
    protagonist: WriterCharacter
    antagonist: WriterCharacter
    supporting_characters: list[WriterCharacter] = Field(default_factory=list, max_length=30)
    three_act_structure: dict[str, str] = Field(default_factory=dict)
    plot_points: list[WriterPlotPoint] = Field(default_factory=list, max_length=50)
    midpoint: str = Field(default="", max_length=5000)
    climax: str = Field(default="", max_length=5000)
    ending: str = Field(default="", max_length=5000)
    model: str
    provider: str


class WriterSceneRequest(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    genre: str = Field(default="Drama", max_length=100)
    tone: str = Field(default="Cinematic", max_length=100)
    language: str = Field(default="English", max_length=100)
    story_brief: str = Field(min_length=20, max_length=30_000)
    scene_objective: str = Field(min_length=1, max_length=5000)
    emotional_intensity: Literal["Low", "Moderate", "High", "Peak"] = "Moderate"
    rewrite_action: Literal["Generate", "Regenerate", "Rewrite", "Expand", "Shorten", "Improve dialogue", "Continue"] = "Generate"
    previous_scene_summaries: list[str] = Field(default_factory=list, max_length=100)
    character_context: list[dict] = Field(default_factory=list, max_length=100)
    timeline_context: list[str] = Field(default_factory=list, max_length=200)
    unresolved_conflicts: list[str] = Field(default_factory=list, max_length=100)
    existing_scene_text: str = Field(default="", max_length=100_000)


class WriterSceneBlock(BaseModel):
    type: Literal["scene_heading", "action", "character", "dialogue", "parenthetical", "transition"]
    text: str = Field(min_length=1, max_length=10_000)


class WriterSceneResponse(BaseModel):
    scene_heading: str = Field(min_length=1, max_length=300)
    scene_summary: str = Field(min_length=1, max_length=5000)
    blocks: list[WriterSceneBlock] = Field(min_length=1, max_length=500)
    continuity_notes: list[str] = Field(default_factory=list, max_length=100)
    model: str
    provider: str
