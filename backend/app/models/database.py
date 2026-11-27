import datetime as dt
from sqlalchemy import DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class Screenplay(Base):
    __tablename__ = "screenplays"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    screenplay: Mapped[str] = mapped_column(Text, nullable=False)
    genre: Mapped[str] = mapped_column(String(100), default="Unknown")
    tone: Mapped[str] = mapped_column(String(100), default="Not specified")
    editor_blocks: Mapped[str] = mapped_column(Text, default="[]")
    owner_id: Mapped[str] = mapped_column(String(200), default="local", index=True)
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=dt.datetime.utcnow)
    updated_at: Mapped[dt.datetime] = mapped_column(
        DateTime, default=dt.datetime.utcnow, onupdate=dt.datetime.utcnow
    )


class ScreenplayRevision(Base):
    __tablename__ = "screenplay_revisions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    screenplay_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("screenplays.id", ondelete="CASCADE"), nullable=False, index=True
    )
    label: Mapped[str] = mapped_column(String(200), default="Revision")
    original_text: Mapped[str] = mapped_column(Text, nullable=False)
    improved_text: Mapped[str] = mapped_column(Text, nullable=False)
    summary: Mapped[str] = mapped_column(Text, default="")
    modifications_text: Mapped[str] = mapped_column(Text, default="[]")
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=dt.datetime.utcnow)


class RevisionDecision(Base):
    __tablename__ = "revision_decisions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    revision_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("screenplay_revisions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    modification_id: Mapped[str] = mapped_column(String(200), nullable=False)
    decision: Mapped[str] = mapped_column(String(20), nullable=False)
    original_text: Mapped[str] = mapped_column(Text, default="")
    improved_text: Mapped[str] = mapped_column(Text, default="")
    reason: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=dt.datetime.utcnow)
    updated_at: Mapped[dt.datetime] = mapped_column(
        DateTime, default=dt.datetime.utcnow, onupdate=dt.datetime.utcnow
    )


class ScreenplayAnalysis(Base):
    __tablename__ = "screenplay_analyses"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    screenplay_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("screenplays.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    owner_id: Mapped[str] = mapped_column(String(200), nullable=True, index=True)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    overall_score: Mapped[int] = mapped_column(Integer, nullable=False)
    summary: Mapped[str] = mapped_column(Text, nullable=False)
    findings_text: Mapped[str] = mapped_column(Text, default="[]")
    provider: Mapped[str] = mapped_column(String(100), default="gemini")
    model: Mapped[str] = mapped_column(String(100), default="")
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=dt.datetime.utcnow)


class CharacterProfile(Base):
    __tablename__ = "character_profiles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    screenplay_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("screenplays.id", ondelete="CASCADE"), nullable=False, index=True
    )
    owner_id: Mapped[str] = mapped_column(String(200), default="local", index=True)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    age: Mapped[str] = mapped_column(String(50), default="")
    gender: Mapped[str] = mapped_column(String(100), default="")
    occupation: Mapped[str] = mapped_column(String(200), default="")
    backstory: Mapped[str] = mapped_column(Text, default="")
    personality_traits: Mapped[str] = mapped_column(Text, default="[]")
    goals: Mapped[str] = mapped_column(Text, default="")
    motivations: Mapped[str] = mapped_column(Text, default="")
    strengths: Mapped[str] = mapped_column(Text, default="")
    weaknesses: Mapped[str] = mapped_column(Text, default="")
    fears: Mapped[str] = mapped_column(Text, default="")
    internal_conflict: Mapped[str] = mapped_column(Text, default="")
    external_conflict: Mapped[str] = mapped_column(Text, default="")
    role: Mapped[str] = mapped_column(String(100), default="Supporting")
    arc_beginning: Mapped[str] = mapped_column(Text, default="")
    arc_middle: Mapped[str] = mapped_column(Text, default="")
    arc_ending: Mapped[str] = mapped_column(Text, default="")
    first_scene: Mapped[str] = mapped_column(String(200), default="")
    last_scene: Mapped[str] = mapped_column(String(200), default="")
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=dt.datetime.utcnow)
    updated_at: Mapped[dt.datetime] = mapped_column(
        DateTime, default=dt.datetime.utcnow, onupdate=dt.datetime.utcnow
    )


class CharacterRelationship(Base):
    __tablename__ = "character_relationships"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    screenplay_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("screenplays.id", ondelete="CASCADE"), nullable=False, index=True
    )
    owner_id: Mapped[str] = mapped_column(String(200), default="local", index=True)
    source_character_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("character_profiles.id", ondelete="CASCADE"), nullable=False
    )
    target_character_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("character_profiles.id", ondelete="CASCADE"), nullable=False
    )
    relationship_type: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=dt.datetime.utcnow)
    updated_at: Mapped[dt.datetime] = mapped_column(
        DateTime, default=dt.datetime.utcnow, onupdate=dt.datetime.utcnow
    )


class CharacterSceneAppearance(Base):
    __tablename__ = "character_scene_appearances"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    screenplay_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("screenplays.id", ondelete="CASCADE"), nullable=False, index=True
    )
    owner_id: Mapped[str] = mapped_column(String(200), default="local", index=True)
    character_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("character_profiles.id", ondelete="CASCADE"), nullable=False
    )
    scene_number: Mapped[int] = mapped_column(Integer, nullable=False)
    scene_heading: Mapped[str] = mapped_column(String(300), default="")
    notes: Mapped[str] = mapped_column(Text, default="")


class StoryAnalysis(Base):
    __tablename__ = "story_analyses"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    screenplay_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("screenplays.id", ondelete="CASCADE"), nullable=False, index=True
    )
    owner_id: Mapped[str] = mapped_column(String(200), default="local", index=True)
    summary: Mapped[str] = mapped_column(Text, default="")
    structure_text: Mapped[str] = mapped_column(Text, default="{}")
    plot_issues_text: Mapped[str] = mapped_column(Text, default="[]")
    timeline_text: Mapped[str] = mapped_column(Text, default="[]")
    pacing_text: Mapped[str] = mapped_column(Text, default="[]")
    scores_text: Mapped[str] = mapped_column(Text, default="{}")
    scenes_text: Mapped[str] = mapped_column(Text, default="[]")
    model: Mapped[str] = mapped_column(String(100), default="")
    provider: Mapped[str] = mapped_column(String(100), default="")
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=dt.datetime.utcnow)


class SceneAnalysis(Base):
    __tablename__ = "scene_analyses"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    screenplay_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("screenplays.id", ondelete="CASCADE"), nullable=False, index=True
    )
    owner_id: Mapped[str] = mapped_column(String(200), default="local", index=True)
    analysis_type: Mapped[str] = mapped_column(String(100), nullable=False)
    scene_reference: Mapped[str] = mapped_column(String(300), default="")
    original_text: Mapped[str] = mapped_column(Text, nullable=False)
    result_text: Mapped[str] = mapped_column(Text, default="{}")
    model: Mapped[str] = mapped_column(String(100), default="")
    provider: Mapped[str] = mapped_column(String(100), default="")
    created_at: Mapped[dt.datetime] = mapped_column(DateTime, default=dt.datetime.utcnow)


class SceneSuggestion(Base):
    __tablename__ = "scene_suggestions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    analysis_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("scene_analyses.id", ondelete="CASCADE"), nullable=False, index=True
    )
    owner_id: Mapped[str] = mapped_column(String(200), default="local", index=True)
    suggestion_id: Mapped[str] = mapped_column(String(200), nullable=False)
    category: Mapped[str] = mapped_column(String(100), default="")
    original_text: Mapped[str] = mapped_column(Text, default="")
    suggested_text: Mapped[str] = mapped_column(Text, default="")
    explanation: Mapped[str] = mapped_column(Text, default="")
    decision: Mapped[str] = mapped_column(String(20), default="pending")
    updated_at: Mapped[dt.datetime] = mapped_column(
        DateTime, default=dt.datetime.utcnow, onupdate=dt.datetime.utcnow
    )
