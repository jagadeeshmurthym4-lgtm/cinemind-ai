from fastapi import FastAPI, File, UploadFile, HTTPException
from fastapi.middleware.cors import CORSMiddleware
import re
import json

from app.core.config import settings
from app.models.schemas import AnalysisRequest, AnalysisResponse
from app.models.schemas import (
    ScreenplayCreate, ScreenplayResponse, SpecialistRequest, ComparisonRequest,
    ScreenplayUpdate, RevisionCreate, RevisionResponse, DecisionCreate, BulkDecisionCreate,
    RevisionRestore,
    CharacterCreate, CharacterUpdate, CharacterResponse,
    RelationshipCreate, RelationshipResponse, CharacterAnalysisRequest,
    StoryAnalysisResponse, SceneAnalysisRequest, SceneAnalysisResponse,
    SuggestionDecision,
    ExportRequest, SnapshotCreate,
    WriterStoryRequest, WriterStoryResponse,
    WriterSceneRequest, WriterSceneResponse,
)
from app.core.database import Base, engine, get_db
from app.models.database import (
    Screenplay, ScreenplayRevision, RevisionDecision, ScreenplayAnalysis,
    CharacterProfile, CharacterRelationship, CharacterSceneAppearance,
    StoryAnalysis, SceneAnalysis, SceneSuggestion,
)
from sqlalchemy import or_
from app.services.ai import (
    analyze_screenplay,
    run_specialist,
    compare_versions,
    GeminiPermanentError,
    GeminiTemporaryError,
    analyze_story,
    analyze_scene,
    generate_writer_story,
    generate_writer_scene,
)
from app.services.document_intelligence import extract_docx, extract_pdf
from app.services.export_service import (
    parse_blocks,
    pdf_bytes,
    fountain_text,
    fdx_text,
    docx_bytes,
)
from fastapi.responses import Response
from sqlalchemy.orm import Session
from sqlalchemy import inspect, text
from fastapi import Depends

Base.metadata.create_all(bind=engine)


def ensure_editor_schema():
    inspector = inspect(engine)
    if "screenplays" not in inspector.get_table_names():
        return
    columns = {column["name"] for column in inspector.get_columns("screenplays")}
    if "editor_blocks" not in columns:
        with engine.begin() as connection:
            connection.execute(text(
                "ALTER TABLE screenplays ADD COLUMN editor_blocks TEXT DEFAULT '[]'"
            ))
    if "owner_id" not in columns:
        with engine.begin() as connection:
            connection.execute(text(
                "ALTER TABLE screenplays ADD COLUMN owner_id VARCHAR(200) DEFAULT 'local'"
            ))
    analysis_columns = {column["name"] for column in inspector.get_columns("screenplay_analyses")}
    if "owner_id" not in analysis_columns:
        with engine.begin() as connection:
            connection.execute(text(
                "ALTER TABLE screenplay_analyses ADD COLUMN owner_id VARCHAR(200)"
            ))
    with engine.begin() as connection:
        connection.execute(text(
            "CREATE INDEX IF NOT EXISTS ix_screenplay_analyses_owner_id "
            "ON screenplay_analyses (owner_id)"
        ))


ensure_editor_schema()

app = FastAPI(title=settings.app_name, version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in settings.cors_origins.split(",")],
    allow_methods=["*"], allow_headers=["*"],
)

@app.get("/api/health")
async def health():
    return {
        "status": "ok",
        "provider": settings.ai_provider,
        "model": settings.gemini_model,
        "configured": bool(settings.gemini_api_key),
    }


@app.post("/api/analyze", response_model=AnalysisResponse)
async def analyze(payload: AnalysisRequest, db: Session = Depends(get_db)):
    owner = "local"
    if payload.screenplay_id is not None:
        owner = get_screenplay_or_404(db, payload.screenplay_id).owner_id
    try:
        result = await analyze_screenplay(payload)
        response = AnalysisResponse.model_validate(result)
        analysis = ScreenplayAnalysis(
            screenplay_id=payload.screenplay_id,
            owner_id=owner,
            title=payload.title,
            overall_score=response.overall_score,
            summary=response.summary,
            findings_text=json.dumps(
                [finding.model_dump() for finding in response.findings],
                ensure_ascii=False,
            ),
            provider=response.provider,
            model=response.model,
        )
        db.add(analysis)
        db.commit()
        return response
    except GeminiPermanentError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except GeminiTemporaryError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except (KeyError, json.JSONDecodeError) as exc:
        raise HTTPException(status_code=502, detail="AI provider returned an invalid response") from exc


@app.get("/api/characters/{character_id}/appearances")
async def list_character_appearances(
    character_id: int,
    db: Session = Depends(get_db),
):
    character = db.get(CharacterProfile, character_id)
    if not character:
        raise HTTPException(status_code=404, detail="Character not found")
    appearances = db.query(CharacterSceneAppearance).filter(
        CharacterSceneAppearance.character_id == character_id,
    ).order_by(CharacterSceneAppearance.scene_number.asc()).all()
    return [
        {
            "id": appearance.id,
            "scene_number": appearance.scene_number,
            "scene_heading": appearance.scene_heading,
            "notes": appearance.notes,
        }
        for appearance in appearances
    ]


@app.post("/api/upload")
async def upload(file: UploadFile = File(...)):
    max_bytes = settings.max_upload_mb * 1024 * 1024
    if file.filename is None:
        raise HTTPException(status_code=400, detail="A file name is required")
    name = file.filename.lower()
    if not (name.endswith(".pdf") or name.endswith(".docx")):
        raise HTTPException(status_code=400, detail="Only PDF and DOCX files are supported")
    declared_size = file.size
    if isinstance(declared_size, int) and declared_size > max_bytes:
        raise HTTPException(status_code=413, detail=f"File exceeds the {settings.max_upload_mb} MB limit")
    content = await file.read()
    if len(content) > max_bytes:
        raise HTTPException(status_code=413, detail=f"File exceeds the {settings.max_upload_mb} MB limit")
    if len(content) == 0:
        raise HTTPException(status_code=400, detail="Uploaded file is empty")

    try:
        if name.endswith(".pdf"):
            if not content.startswith(b"%PDF-"):
                raise HTTPException(status_code=422, detail="The uploaded file is not a valid PDF")
            result = extract_pdf(content)
        else:
            if not content.startswith(b"PK"):
                raise HTTPException(status_code=422, detail="The uploaded file is not a valid DOCX")
            result = extract_docx(content)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"Could not extract text from this document: {exc}") from exc

    text = result.text.strip()
    if len(text) < 20:
        if result.scanned and not result.ocr_used:
            raise HTTPException(
                status_code=422,
                detail="No readable text was found. This may be a scanned PDF; OCR requires Tesseract.",
            )
        raise HTTPException(status_code=422, detail="No readable screenplay text was found")
    return {
        "filename": file.filename,
        "text": text[:500_000],
        "characters": len(text),
        "format": result.format,
        "page_count": result.page_count,
        "scanned": result.scanned,
        "ocr_used": result.ocr_used,
        "ocr_available": result.ocr_available,
        "structure": result.structure,
        "elements": result.elements[:5000],
        "warnings": result.warnings,
    }


@app.post("/api/screenplays", response_model=ScreenplayResponse)
async def create_screenplay(
    payload: ScreenplayCreate,
    db: Session = Depends(get_db),
):
    data = payload.model_dump()
    data["editor_blocks"] = json.dumps(data["editor_blocks"], ensure_ascii=False)
    data["owner_id"] = "local"
    screenplay = Screenplay(**data)
    db.add(screenplay)
    db.commit()
    db.refresh(screenplay)
    return screenplay


@app.get("/api/screenplays", response_model=list[ScreenplayResponse])
async def list_screenplays(
    search: str = "",
    genre: str = "",
    sort: str = "modified",
    db: Session = Depends(get_db),
):
    if len(search) > 200:
        raise HTTPException(status_code=400, detail="Search text is too long")
    if len(genre) > 100:
        raise HTTPException(status_code=400, detail="Genre filter is too long")
    if sort not in {"created", "modified"}:
        raise HTTPException(status_code=400, detail="Sort must be 'created' or 'modified'")
    query = db.query(Screenplay)
    if search.strip():
        needle = f"%{search.strip()}%"
        query = query.filter(or_(Screenplay.title.ilike(needle), Screenplay.genre.ilike(needle)))
    if genre.strip():
        query = query.filter(Screenplay.genre.ilike(f"%{genre.strip()}%"))
    order_column = Screenplay.created_at if sort == "created" else Screenplay.updated_at
    return query.order_by(order_column.desc()).all()


@app.get("/api/dashboard")
async def dashboard(
    db: Session = Depends(get_db),
):
    screenplays = db.query(Screenplay).order_by(Screenplay.updated_at.desc()).all()
    screenplay_ids = [screenplay.id for screenplay in screenplays]
    revisions = db.query(ScreenplayRevision).filter(
        ScreenplayRevision.screenplay_id.in_(screenplay_ids)
    ).count() if screenplay_ids else 0
    analysis_query = db.query(ScreenplayAnalysis)
    if screenplay_ids:
        analysis_query = analysis_query.filter(
            ScreenplayAnalysis.screenplay_id.in_(screenplay_ids)
        )
    else:
        analysis_query = analysis_query.filter(ScreenplayAnalysis.id == -1)
    latest_analysis = analysis_query.order_by(ScreenplayAnalysis.created_at.desc()).first()
    latest_payload = None
    if latest_analysis:
        try:
            findings = json.loads(latest_analysis.findings_text)
            if not isinstance(findings, list):
                findings = []
        except json.JSONDecodeError:
            findings = []
        latest_payload = {
            "id": latest_analysis.id,
            "screenplay_id": latest_analysis.screenplay_id,
            "title": latest_analysis.title,
            "overall_score": latest_analysis.overall_score,
            "summary": latest_analysis.summary,
            "findings": findings,
            "provider": latest_analysis.provider,
            "model": latest_analysis.model,
            "created_at": latest_analysis.created_at,
        }
    return {
        "screenplay_count": len(screenplays),
        "revision_count": revisions,
        "recent_screenplays": [
            {
                "id": item.id,
                "title": item.title,
                "genre": item.genre,
                "tone": item.tone,
                "created_at": item.created_at,
                "updated_at": item.updated_at,
            }
            for item in screenplays[:5]
        ],
        "latest_analysis": latest_payload,
    }


@app.get("/api/screenplays/{screenplay_id}", response_model=ScreenplayResponse)
async def get_screenplay(
    screenplay_id: int,
    db: Session = Depends(get_db),
):
    screenplay = db.get(Screenplay, screenplay_id)
    if not screenplay:
        raise HTTPException(status_code=404, detail="Screenplay not found")
    return screenplay


@app.patch("/api/screenplays/{screenplay_id}", response_model=ScreenplayResponse)
async def update_screenplay(
    screenplay_id: int,
    payload: ScreenplayUpdate,
    db: Session = Depends(get_db),
):
    screenplay = db.get(Screenplay, screenplay_id)
    if not screenplay:
        raise HTTPException(status_code=404, detail="Screenplay not found")
    changes = payload.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(status_code=400, detail="No screenplay changes provided")
    for field, value in changes.items():
        if value is not None:
            if field == "editor_blocks":
                setattr(screenplay, field, json.dumps(value, ensure_ascii=False))
            else:
                setattr(screenplay, field, value)
    db.commit()
    db.refresh(screenplay)
    return screenplay


@app.delete("/api/screenplays/{screenplay_id}")
async def delete_screenplay(
    screenplay_id: int,
    db: Session = Depends(get_db),
):
    screenplay = db.get(Screenplay, screenplay_id)
    if not screenplay:
        raise HTTPException(status_code=404, detail="Screenplay not found")
    revision_ids = [
        revision.id
        for revision in db.query(ScreenplayRevision).filter(
            ScreenplayRevision.screenplay_id == screenplay_id
        ).all()
    ]
    if revision_ids:
        db.query(RevisionDecision).filter(
            RevisionDecision.revision_id.in_(revision_ids)
        ).delete(synchronize_session=False)
        db.query(ScreenplayRevision).filter(
            ScreenplayRevision.id.in_(revision_ids)
        ).delete(synchronize_session=False)
    db.query(ScreenplayAnalysis).filter(
        ScreenplayAnalysis.screenplay_id == screenplay_id
    ).delete(synchronize_session=False)
    db.query(StoryAnalysis).filter(
        StoryAnalysis.screenplay_id == screenplay_id
    ).delete(synchronize_session=False)
    scene_ids = [
        record.id
        for record in db.query(SceneAnalysis).filter(
            SceneAnalysis.screenplay_id == screenplay_id
        ).all()
    ]
    if scene_ids:
        db.query(SceneSuggestion).filter(
            SceneSuggestion.analysis_id.in_(scene_ids)
        ).delete(synchronize_session=False)
        db.query(SceneAnalysis).filter(
            SceneAnalysis.id.in_(scene_ids)
        ).delete(synchronize_session=False)
    db.query(CharacterRelationship).filter(
        CharacterRelationship.screenplay_id == screenplay_id
    ).delete(synchronize_session=False)
    db.query(CharacterSceneAppearance).filter(
        CharacterSceneAppearance.screenplay_id == screenplay_id
    ).delete(synchronize_session=False)
    db.query(CharacterProfile).filter(
        CharacterProfile.screenplay_id == screenplay_id
    ).delete(synchronize_session=False)
    db.delete(screenplay)
    db.commit()
    return {"deleted": screenplay_id}


def serialize_character(character: CharacterProfile) -> CharacterResponse:
    try:
        traits = json.loads(character.personality_traits)
        if not isinstance(traits, list):
            traits = []
    except json.JSONDecodeError:
        traits = []
    return CharacterResponse(
        id=character.id,
        screenplay_id=character.screenplay_id,
        name=character.name,
        age=character.age,
        gender=character.gender,
        occupation=character.occupation,
        backstory=character.backstory,
        personality_traits=[str(trait) for trait in traits],
        goals=character.goals,
        motivations=character.motivations,
        strengths=character.strengths,
        weaknesses=character.weaknesses,
        fears=character.fears,
        internal_conflict=character.internal_conflict,
        external_conflict=character.external_conflict,
        role=character.role,
        arc_beginning=character.arc_beginning,
        arc_middle=character.arc_middle,
        arc_ending=character.arc_ending,
        first_scene=character.first_scene,
        last_scene=character.last_scene,
        created_at=character.created_at,
        updated_at=character.updated_at,
    )


def get_screenplay_or_404(db: Session, screenplay_id: int) -> Screenplay:
    screenplay = db.get(Screenplay, screenplay_id)
    if not screenplay:
        raise HTTPException(status_code=404, detail="Screenplay not found")
    return screenplay


@app.get("/api/screenplays/{screenplay_id}/characters", response_model=list[CharacterResponse])
async def list_characters(
    screenplay_id: int,
    db: Session = Depends(get_db),
):
    get_screenplay_or_404(db, screenplay_id)
    characters = db.query(CharacterProfile).filter(
        CharacterProfile.screenplay_id == screenplay_id,
    ).order_by(CharacterProfile.name.asc()).all()
    return [serialize_character(character) for character in characters]


@app.post("/api/screenplays/{screenplay_id}/characters", response_model=CharacterResponse)
async def create_character(
    screenplay_id: int,
    payload: CharacterCreate,
    db: Session = Depends(get_db),
):
    screenplay = get_screenplay_or_404(db, screenplay_id)
    existing = db.query(CharacterProfile).filter(
        CharacterProfile.screenplay_id == screenplay_id,
        CharacterProfile.name.ilike(payload.name.strip()),
    ).first()
    if existing:
        raise HTTPException(status_code=409, detail="A character with this name already exists")
    data = payload.model_dump()
    data["personality_traits"] = json.dumps(
        [trait.strip() for trait in data["personality_traits"] if trait.strip()],
        ensure_ascii=False,
    )
    character = CharacterProfile(
        screenplay_id=screenplay_id,
        owner_id=screenplay.owner_id,
        **data,
    )
    db.add(character)
    db.commit()
    db.refresh(character)
    return serialize_character(character)


@app.post("/api/characters/{character_id}/analyze")
async def analyze_character(
    character_id: int,
    payload: CharacterAnalysisRequest,
    db: Session = Depends(get_db),
):
    character = db.get(CharacterProfile, character_id)
    if not character:
        raise HTTPException(status_code=404, detail="Character not found")
    screenplay = get_screenplay_or_404(db, character.screenplay_id)
    profile = serialize_character(character)
    focus_by_type = {
        "personality": "Analyze personality traits, motivations, psychological conflicts, fears, and provide reasoned character-development improvements.",
        "arc": "Analyze beginning, middle, and ending states; identify missing transformation, emotional progression, and stronger arc options.",
        "consistency": "Compare the character profile with screenplay behavior and detect contradictory traits, motivation changes, or unexplained disappearances. Reference relevant scenes when possible.",
    }
    try:
        result = await run_specialist("character", {
            "title": screenplay.title,
            "screenplay": screenplay.screenplay,
            "genre": screenplay.genre,
            "tone": screenplay.tone,
            "focus": focus_by_type[payload.analysis_type],
            "character_profile": profile.model_dump(),
            "analysis_type": payload.analysis_type,
        })
        return result
    except GeminiPermanentError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except GeminiTemporaryError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@app.patch("/api/characters/{character_id}", response_model=CharacterResponse)
async def update_character(
    character_id: int,
    payload: CharacterUpdate,
    db: Session = Depends(get_db),
):
    character = db.get(CharacterProfile, character_id)
    if not character:
        raise HTTPException(status_code=404, detail="Character not found")
    changes = payload.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(status_code=400, detail="No character changes provided")
    if "name" in changes and changes["name"]:
        duplicate = db.query(CharacterProfile).filter(
            CharacterProfile.screenplay_id == character.screenplay_id,
            CharacterProfile.id != character_id,
            CharacterProfile.name.ilike(changes["name"].strip()),
        ).first()
        if duplicate:
            raise HTTPException(status_code=409, detail="A character with this name already exists")
    for field, value in changes.items():
        if value is not None:
            if field == "personality_traits":
                value = json.dumps(
                    [trait.strip() for trait in value if trait.strip()],
                    ensure_ascii=False,
                )
            setattr(character, field, value)
    db.commit()
    db.refresh(character)
    return serialize_character(character)


@app.delete("/api/characters/{character_id}")
async def delete_character(
    character_id: int,
    db: Session = Depends(get_db),
):
    character = db.get(CharacterProfile, character_id)
    if not character:
        raise HTTPException(status_code=404, detail="Character not found")
    db.query(CharacterRelationship).filter(
        (CharacterRelationship.source_character_id == character_id)
        | (CharacterRelationship.target_character_id == character_id)
    ).delete(synchronize_session=False)
    db.query(CharacterSceneAppearance).filter(
        CharacterSceneAppearance.character_id == character_id
    ).delete(synchronize_session=False)
    db.delete(character)
    db.commit()
    return {"deleted": character_id}


@app.get("/api/screenplays/{screenplay_id}/relationships", response_model=list[RelationshipResponse])
async def list_relationships(
    screenplay_id: int,
    db: Session = Depends(get_db),
):
    get_screenplay_or_404(db, screenplay_id)
    relationships = db.query(CharacterRelationship).filter(
        CharacterRelationship.screenplay_id == screenplay_id,
    ).order_by(CharacterRelationship.id.asc()).all()
    return [
        RelationshipResponse(
            id=relationship.id,
            screenplay_id=relationship.screenplay_id,
            source_character_id=relationship.source_character_id,
            target_character_id=relationship.target_character_id,
            relationship_type=relationship.relationship_type,
            description=relationship.description,
            created_at=relationship.created_at,
            updated_at=relationship.updated_at,
        )
        for relationship in relationships
    ]


@app.post("/api/screenplays/{screenplay_id}/relationships", response_model=RelationshipResponse)
async def create_relationship(
    screenplay_id: int,
    payload: RelationshipCreate,
    db: Session = Depends(get_db),
):
    screenplay = get_screenplay_or_404(db, screenplay_id)
    if payload.source_character_id == payload.target_character_id:
        raise HTTPException(status_code=400, detail="A character cannot have a relationship with itself")
    characters = db.query(CharacterProfile).filter(
        CharacterProfile.id.in_([payload.source_character_id, payload.target_character_id]),
        CharacterProfile.screenplay_id == screenplay_id,
    ).count()
    if characters != 2:
        raise HTTPException(status_code=404, detail="Both characters must belong to this screenplay")
    relationship = CharacterRelationship(
        screenplay_id=screenplay_id,
        owner_id=screenplay.owner_id,
        **payload.model_dump(),
    )
    db.add(relationship)
    db.commit()
    db.refresh(relationship)
    return RelationshipResponse(
        id=relationship.id,
        screenplay_id=relationship.screenplay_id,
        source_character_id=relationship.source_character_id,
        target_character_id=relationship.target_character_id,
        relationship_type=relationship.relationship_type,
        description=relationship.description,
        created_at=relationship.created_at,
        updated_at=relationship.updated_at,
    )


@app.patch("/api/relationships/{relationship_id}", response_model=RelationshipResponse)
async def update_relationship(
    relationship_id: int,
    payload: RelationshipCreate,
    db: Session = Depends(get_db),
):
    relationship = db.get(CharacterRelationship, relationship_id)
    if not relationship:
        raise HTTPException(status_code=404, detail="Relationship not found")
    if payload.source_character_id == payload.target_character_id:
        raise HTTPException(status_code=400, detail="A character cannot have a relationship with itself")
    characters = db.query(CharacterProfile).filter(
        CharacterProfile.id.in_([payload.source_character_id, payload.target_character_id]),
        CharacterProfile.screenplay_id == relationship.screenplay_id,
    ).count()
    if characters != 2:
        raise HTTPException(status_code=404, detail="Both characters must belong to this screenplay")
    for field, value in payload.model_dump().items():
        setattr(relationship, field, value)
    db.commit()
    db.refresh(relationship)
    return RelationshipResponse(
        id=relationship.id,
        screenplay_id=relationship.screenplay_id,
        source_character_id=relationship.source_character_id,
        target_character_id=relationship.target_character_id,
        relationship_type=relationship.relationship_type,
        description=relationship.description,
        created_at=relationship.created_at,
        updated_at=relationship.updated_at,
    )


@app.delete("/api/relationships/{relationship_id}")
async def delete_relationship(
    relationship_id: int,
    db: Session = Depends(get_db),
):
    relationship = db.get(CharacterRelationship, relationship_id)
    if not relationship:
        raise HTTPException(status_code=404, detail="Relationship not found")
    db.delete(relationship)
    db.commit()
    return {"deleted": relationship_id}


@app.get("/api/screenplays/{screenplay_id}/characters/detect")
async def detect_characters(
    screenplay_id: int,
    db: Session = Depends(get_db),
):
    screenplay = get_screenplay_or_404(db, screenplay_id)
    detected: dict[str, dict] = {}
    scene_number = 0
    current_scene = ""
    try:
        blocks = json.loads(screenplay.editor_blocks)
        if not isinstance(blocks, list):
            blocks = []
    except (json.JSONDecodeError, TypeError):
        blocks = []

    if blocks:
        for block in blocks:
            block_type = block.get("type")
            text_value = str(block.get("text", "")).strip()
            if block_type == "scene_heading":
                scene_number += 1
                current_scene = text_value
            elif block_type == "character" and text_value:
                name = re.sub(r"\s*\([^)]*\)\s*$", "", text_value).strip()
                if name and re.match(r"^[A-Z][A-Z0-9 .'-]{1,80}$", name):
                    detected.setdefault(name, {"name": name, "scene_numbers": [], "scene_headings": []})
                    if scene_number not in detected[name]["scene_numbers"]:
                        detected[name]["scene_numbers"].append(scene_number)
                    if current_scene not in detected[name]["scene_headings"]:
                        detected[name]["scene_headings"].append(current_scene)
    else:
        lines = screenplay.screenplay.splitlines()
        for line in lines:
            stripped = line.strip()
            if re.match(r"^(INT\.|EXT\.|INT\.\s*/\s*EXT\.|I/E\.)", stripped, re.I):
                scene_number += 1
                current_scene = stripped
            elif re.fullmatch(r"[A-Z][A-Z0-9 .'_-]{1,42}(?:\s*\([^)]*\))?", stripped):
                name = re.sub(r"\s*\([^)]*\)\s*$", "", stripped).strip()
                detected.setdefault(name, {"name": name, "scene_numbers": [], "scene_headings": []})
                if scene_number not in detected[name]["scene_numbers"]:
                    detected[name]["scene_numbers"].append(scene_number)
                if current_scene not in detected[name]["scene_headings"]:
                    detected[name]["scene_headings"].append(current_scene)

    existing = db.query(CharacterProfile).filter(
        CharacterProfile.screenplay_id == screenplay_id,
    ).all()
    existing_names = {character.name.lower() for character in existing}
    return {
        "detected": [
            {
                **item,
                "imported": item["name"].lower() in existing_names,
            }
            for item in detected.values()
        ]
    }


@app.post("/api/screenplays/{screenplay_id}/characters/import")
async def import_detected_character(
    screenplay_id: int,
    payload: CharacterCreate,
    db: Session = Depends(get_db),
):
    screenplay = get_screenplay_or_404(db, screenplay_id)
    existing = db.query(CharacterProfile).filter(
        CharacterProfile.screenplay_id == screenplay_id,
        CharacterProfile.name.ilike(payload.name.strip()),
    ).first()
    if existing:
        return serialize_character(existing)
    data = payload.model_dump()
    data["personality_traits"] = json.dumps(
        [trait.strip() for trait in data["personality_traits"] if trait.strip()],
        ensure_ascii=False,
    )
    character = CharacterProfile(
        screenplay_id=screenplay_id,
        owner_id=screenplay.owner_id,
        **data,
    )
    db.add(character)
    db.commit()
    db.refresh(character)
    return serialize_character(character)


def serialize_revision(revision: ScreenplayRevision, db: Session) -> RevisionResponse:
    try:
        modifications = json.loads(revision.modifications_text)
        if not isinstance(modifications, list):
            modifications = []
    except json.JSONDecodeError:
        modifications = []
    decisions = db.query(RevisionDecision).filter(
        RevisionDecision.revision_id == revision.id
    ).order_by(RevisionDecision.updated_at.desc()).all()
    return RevisionResponse(
        id=revision.id,
        screenplay_id=revision.screenplay_id,
        label=revision.label,
        original_text=revision.original_text,
        improved_text=revision.improved_text,
        summary=revision.summary,
        created_at=revision.created_at,
        modifications=modifications,
        decisions=[
            {
                "id": decision.id,
                "modification_id": decision.modification_id,
                "decision": decision.decision,
                "original": decision.original_text,
                "improved": decision.improved_text,
                "reason": decision.reason,
                "created_at": decision.created_at,
                "updated_at": decision.updated_at,
            }
            for decision in decisions
        ],
    )


@app.post("/api/screenplays/{screenplay_id}/revisions", response_model=RevisionResponse)
async def create_revision(
    screenplay_id: int,
    payload: RevisionCreate,
    db: Session = Depends(get_db),
):
    get_screenplay_or_404(db, screenplay_id)
    revision = ScreenplayRevision(
        screenplay_id=screenplay_id,
        label=payload.label,
        original_text=payload.original,
        improved_text=payload.improved,
        summary=payload.summary,
        modifications_text=json.dumps(
            [modification.model_dump() for modification in payload.modifications],
            ensure_ascii=False,
        ),
    )
    db.add(revision)
    db.commit()
    db.refresh(revision)
    return serialize_revision(revision, db)


@app.get("/api/screenplays/{screenplay_id}/revisions", response_model=list[RevisionResponse])
async def list_revisions(screenplay_id: int, db: Session = Depends(get_db)):
    get_screenplay_or_404(db, screenplay_id)
    revisions = db.query(ScreenplayRevision).filter(
        ScreenplayRevision.screenplay_id == screenplay_id
    ).order_by(ScreenplayRevision.created_at.desc()).all()
    return [serialize_revision(revision, db) for revision in revisions]


@app.post("/api/revisions/{revision_id}/restore", response_model=ScreenplayResponse)
async def restore_revision(
    revision_id: int,
    payload: RevisionRestore,
    db: Session = Depends(get_db),
):
    revision = db.get(ScreenplayRevision, revision_id)
    if not revision:
        raise HTTPException(status_code=404, detail="Revision not found")
    screenplay = get_screenplay_or_404(db, revision.screenplay_id)
    screenplay.screenplay = (
        revision.original_text if payload.version == "original" else revision.improved_text
    )
    db.commit()
    db.refresh(screenplay)
    return screenplay


@app.put("/api/revisions/{revision_id}/decisions")
async def save_decision(
    revision_id: int,
    payload: DecisionCreate,
    db: Session = Depends(get_db),
):
    revision = db.get(ScreenplayRevision, revision_id)
    if not revision:
        raise HTTPException(status_code=404, detail="Revision not found")
    get_screenplay_or_404(db, revision.screenplay_id)
    decision = db.query(RevisionDecision).filter(
        RevisionDecision.revision_id == revision_id,
        RevisionDecision.modification_id == payload.modification_id,
    ).first()
    if decision:
        decision.decision = payload.decision
        decision.original_text = payload.original
        decision.improved_text = payload.improved
        decision.reason = payload.reason
    else:
        decision = RevisionDecision(
            revision_id=revision_id,
            modification_id=payload.modification_id,
            decision=payload.decision,
            original_text=payload.original,
            improved_text=payload.improved,
            reason=payload.reason,
        )
        db.add(decision)
    db.commit()
    db.refresh(decision)
    return {"id": decision.id, "modification_id": decision.modification_id, "decision": decision.decision}


@app.put("/api/revisions/{revision_id}/decisions/bulk")
async def save_bulk_decisions(
    revision_id: int,
    payload: BulkDecisionCreate,
    db: Session = Depends(get_db),
):
    revision = db.get(ScreenplayRevision, revision_id)
    if not revision:
        raise HTTPException(status_code=404, detail="Revision not found")
    get_screenplay_or_404(db, revision.screenplay_id)
    try:
        modifications = json.loads(revision.modifications_text)
        if not isinstance(modifications, list):
            modifications = []
    except json.JSONDecodeError:
        modifications = []

    count = 0
    for modification in modifications:
        modification_id = str(modification.get("id", "")).strip()
        if not modification_id:
            continue
        decision = db.query(RevisionDecision).filter(
            RevisionDecision.revision_id == revision_id,
            RevisionDecision.modification_id == modification_id,
        ).first()
        if decision:
            decision.decision = payload.decision
        else:
            decision = RevisionDecision(
                revision_id=revision_id,
                modification_id=modification_id,
                decision=payload.decision,
                original_text=modification.get("original", ""),
                improved_text=modification.get("improved", ""),
                reason=modification.get("reason", ""),
            )
            db.add(decision)
        count += 1
    db.commit()
    return {"decision": payload.decision, "count": count}


@app.post("/api/tools/{tool}")
async def specialist_tool(tool: str, payload: SpecialistRequest):
    if tool not in {"scene", "sequence", "character", "dialogue", "plot", "climax", "generator"}:
        raise HTTPException(status_code=404, detail="Unknown CineMind tool")
    try:
        return await run_specialist(tool, payload.model_dump())
    except GeminiPermanentError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except GeminiTemporaryError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except (KeyError, json.JSONDecodeError) as exc:
        raise HTTPException(status_code=502, detail="AI provider returned an invalid response") from exc


@app.post("/api/compare")
async def compare(payload: ComparisonRequest):
    try:
        return await compare_versions(payload.original, payload.improved)
    except GeminiPermanentError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except GeminiTemporaryError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except (KeyError, json.JSONDecodeError) as exc:
        raise HTTPException(status_code=502, detail="AI provider returned an invalid response") from exc


def serialize_story_analysis(record: StoryAnalysis) -> dict:
    def decode(field: str, default):
        value = getattr(record, field)
        try:
            parsed = json.loads(value)
            return parsed if isinstance(parsed, type(default)) else default
        except (json.JSONDecodeError, TypeError):
            return default
    return {
        "id": record.id,
        "screenplay_id": record.screenplay_id,
        "summary": record.summary,
        "structure": decode("structure_text", {}),
        "plot_issues": decode("plot_issues_text", []),
        "timeline": decode("timeline_text", []),
        "pacing": decode("pacing_text", []),
        "scores": decode("scores_text", {}),
        "scenes": decode("scenes_text", []),
        "model": record.model,
        "provider": record.provider,
        "created_at": record.created_at,
    }


@app.post("/api/screenplays/{screenplay_id}/story-analysis")
async def run_story_analysis(
    screenplay_id: int,
    db: Session = Depends(get_db),
):
    screenplay = get_screenplay_or_404(db, screenplay_id)
    if len(screenplay.screenplay) < 20:
        raise HTTPException(status_code=400, detail="Screenplay text is too short for story analysis")
    try:
        result = await analyze_story(
            screenplay.title,
            screenplay.screenplay,
            screenplay.genre,
            screenplay.tone,
        )
        required_scores = {
            "plot_coherence",
            "conflict",
            "stakes",
            "pacing",
            "emotional_impact",
            "story_structure",
        }
        if not required_scores.issubset(set(result.get("scores", {}))):
            raise GeminiPermanentError(
                "Gemini returned incomplete story-strength scores."
            )
        validated = StoryAnalysisResponse.model_validate(result)
        record = StoryAnalysis(
            screenplay_id=screenplay_id,
            owner_id=screenplay.owner_id,
            summary=validated.summary,
            structure_text=json.dumps(validated.structure.model_dump(), ensure_ascii=False),
            plot_issues_text=json.dumps(
                [issue.model_dump() for issue in validated.plot_issues],
                ensure_ascii=False,
            ),
            timeline_text=json.dumps(
                [event.model_dump() for event in validated.timeline],
                ensure_ascii=False,
            ),
            pacing_text=json.dumps(
                [point.model_dump() for point in validated.pacing],
                ensure_ascii=False,
            ),
            scores_text=json.dumps(
                {name: score.model_dump() for name, score in validated.scores.items()},
                ensure_ascii=False,
            ),
            scenes_text=json.dumps(
                [scene.model_dump() for scene in validated.scenes],
                ensure_ascii=False,
            ),
            model=validated.model,
            provider=validated.provider,
        )
        db.add(record)
        db.commit()
        db.refresh(record)
        return serialize_story_analysis(record)
    except GeminiPermanentError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except GeminiTemporaryError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except (KeyError, json.JSONDecodeError) as exc:
        raise HTTPException(status_code=502, detail="AI provider returned invalid story analysis") from exc
    except ValueError as exc:
        raise HTTPException(status_code=502, detail=f"AI provider returned invalid story analysis: {exc}") from exc


@app.get("/api/screenplays/{screenplay_id}/story-analysis")
async def list_story_analyses(
    screenplay_id: int,
    db: Session = Depends(get_db),
):
    get_screenplay_or_404(db, screenplay_id)
    records = db.query(StoryAnalysis).filter(
        StoryAnalysis.screenplay_id == screenplay_id,
    ).order_by(StoryAnalysis.created_at.desc()).all()
    return [serialize_story_analysis(record) for record in records]


def extract_editor_scene(screenplay: Screenplay, scene_reference: str) -> tuple[str, str]:
    blocks = []
    try:
        parsed = json.loads(screenplay.editor_blocks)
        if isinstance(parsed, list):
            blocks = parsed
    except (json.JSONDecodeError, TypeError):
        blocks = []

    if blocks:
        scene_starts = [
            (index, block)
            for index, block in enumerate(blocks)
            if block.get("type") == "scene_heading"
        ]
        for position, (start, block) in enumerate(scene_starts):
            number = str(block.get("sceneNumber") or position + 1)
            heading = str(block.get("text", "")).strip()
            if scene_reference and scene_reference not in {number, heading}:
                continue
            end = scene_starts[position + 1][0] if position + 1 < len(scene_starts) else len(blocks)
            scene_text = "\n\n".join(
                str(item.get("text", "")).strip()
                for item in blocks[start:end]
                if str(item.get("text", "")).strip()
            )
            return f"Scene {number}: {heading}" if heading else f"Scene {number}", scene_text
        if not scene_reference:
            return "Scene 1", blocks_to_text(blocks)

    lines = screenplay.screenplay.splitlines()
    headings = [
        (index, line.strip())
        for index, line in enumerate(lines)
        if re.match(r"^(INT\.|EXT\.|INT\.\s*/\s*EXT\.|I/E\.)", line.strip(), re.I)
    ]
    for position, (start, heading) in enumerate(headings):
        number = str(position + 1)
        if scene_reference and scene_reference not in {number, heading}:
            continue
        end = headings[position + 1][0] if position + 1 < len(headings) else len(lines)
        return f"Scene {number}: {heading}", "\n".join(lines[start:end]).strip()
    return scene_reference or "Selected scene", screenplay.screenplay


def blocks_to_text(blocks: list[dict]) -> str:
    return "\n\n".join(
        str(block.get("text", "")).strip()
        for block in blocks
        if str(block.get("text", "")).strip()
    )


def serialize_scene_analysis(record: SceneAnalysis, db: Session) -> dict:
    suggestions = db.query(SceneSuggestion).filter(
        SceneSuggestion.analysis_id == record.id,
    ).order_by(SceneSuggestion.id.asc()).all()
    try:
        result = json.loads(record.result_text)
        if not isinstance(result, dict):
            result = {}
    except (json.JSONDecodeError, TypeError):
        result = {}
    return {
        "id": record.id,
        "screenplay_id": record.screenplay_id,
        "analysis_type": record.analysis_type,
        "scene_reference": record.scene_reference,
        "original_text": record.original_text,
        "summary": result.get("summary", ""),
        "scene_purpose": result.get("scene_purpose", ""),
        "conflict": result.get("conflict", ""),
        "pacing": result.get("pacing", ""),
        "emotional_impact": result.get("emotional_impact", ""),
        "story_advancement": result.get("story_advancement", ""),
        "findings": result.get("findings", []),
        "suggestions": [
            {
                "id": suggestion.suggestion_id,
                "database_id": suggestion.id,
                "category": suggestion.category,
                "original": suggestion.original_text,
                "suggested": suggestion.suggested_text,
                "explanation": suggestion.explanation,
                "decision": suggestion.decision,
            }
            for suggestion in suggestions
        ],
        "sequence_objective": result.get("sequence_objective", ""),
        "tension_progression": result.get("tension_progression", ""),
        "model": record.model,
        "provider": record.provider,
        "created_at": record.created_at,
    }


@app.post("/api/screenplays/{screenplay_id}/scene-analysis")
async def run_scene_analysis(
    screenplay_id: int,
    payload: SceneAnalysisRequest,
    db: Session = Depends(get_db),
):
    screenplay = get_screenplay_or_404(db, screenplay_id)
    resolved_reference, extracted_scene = extract_editor_scene(screenplay, payload.scene_reference)
    scene_text = payload.scene_text.strip() if payload.scene_text.strip() else extracted_scene
    if len(scene_text) < 20:
        raise HTTPException(status_code=400, detail="Scene text is too short for analysis")
    try:
        result = await analyze_scene(
            payload.analysis_type,
            screenplay.title,
            screenplay.genre,
            screenplay.tone,
            payload.scene_reference or resolved_reference,
            scene_text,
            payload.sequence_text,
        )
        validated = SceneAnalysisResponse.model_validate(result)
        record = SceneAnalysis(
            screenplay_id=screenplay_id,
            owner_id=screenplay.owner_id,
            analysis_type=payload.analysis_type,
            scene_reference=payload.scene_reference or resolved_reference,
            original_text=scene_text,
            result_text=json.dumps(validated.model_dump(), ensure_ascii=False),
            model=validated.model,
            provider=validated.provider,
        )
        db.add(record)
        db.commit()
        db.refresh(record)
        for suggestion in validated.suggestions:
            db.add(SceneSuggestion(
                analysis_id=record.id,
                owner_id=screenplay.owner_id,
                suggestion_id=suggestion.id,
                category=suggestion.category,
                original_text=suggestion.original,
                suggested_text=suggestion.suggested,
                explanation=suggestion.explanation,
                decision="pending",
            ))
        db.commit()
        return serialize_scene_analysis(record, db)
    except GeminiPermanentError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except GeminiTemporaryError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except (json.JSONDecodeError, KeyError) as exc:
        raise HTTPException(status_code=502, detail="AI provider returned invalid scene analysis") from exc
    except ValueError as exc:
        raise HTTPException(status_code=502, detail=f"AI provider returned invalid scene analysis: {exc}") from exc


@app.get("/api/screenplays/{screenplay_id}/scene-analysis")
async def list_scene_analyses(
    screenplay_id: int,
    db: Session = Depends(get_db),
):
    get_screenplay_or_404(db, screenplay_id)
    records = db.query(SceneAnalysis).filter(
        SceneAnalysis.screenplay_id == screenplay_id,
    ).order_by(SceneAnalysis.created_at.desc()).all()
    return [serialize_scene_analysis(record, db) for record in records]


@app.patch("/api/scene-suggestions/{suggestion_id}")
async def decide_scene_suggestion(
    suggestion_id: int,
    payload: SuggestionDecision,
    db: Session = Depends(get_db),
):
    suggestion = db.get(SceneSuggestion, suggestion_id)
    if not suggestion:
        raise HTTPException(status_code=404, detail="Suggestion not found")
    suggestion.decision = payload.decision
    db.commit()
    db.refresh(suggestion)
    return {
        "id": suggestion.id,
        "suggestion_id": suggestion.suggestion_id,
        "decision": suggestion.decision,
    }


@app.post("/api/screenplays/{screenplay_id}/export")
async def export_screenplay(
    screenplay_id: int,
    payload: ExportRequest,
    db: Session = Depends(get_db),
):
    screenplay = get_screenplay_or_404(db, screenplay_id)
    title = payload.title or screenplay.title
    try:
        parsed_blocks = json.loads(screenplay.editor_blocks)
        if not isinstance(parsed_blocks, list):
            parsed_blocks = None
    except (json.JSONDecodeError, TypeError):
        parsed_blocks = None
    blocks = parse_blocks(screenplay.screenplay, parsed_blocks)
    safe_title = re.sub(r"[^A-Za-z0-9._-]+", "_", title).strip("_") or "screenplay"

    if payload.format == "pdf":
        content = pdf_bytes(title, payload.author, blocks)
        media_type = "application/pdf"
        extension = "pdf"
    elif payload.format == "fountain":
        content = fountain_text(title, payload.author, screenplay.screenplay, blocks)
        media_type = "text/plain; charset=utf-8"
        extension = "fountain"
    elif payload.format == "fdx":
        content = fdx_text(title, payload.author, blocks)
        media_type = "application/xml"
        extension = "fdx"
    elif payload.format == "docx":
        content = docx_bytes(title, payload.author, blocks)
        media_type = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        extension = "docx"
    else:
        content = "\n\n".join(
            block["text"] for block in blocks if block["text"]
        ).encode("utf-8")
        media_type = "text/plain; charset=utf-8"
        extension = "txt"

    return Response(
        content=content,
        media_type=media_type,
        headers={
            "Content-Disposition": f'attachment; filename="{safe_title}.{extension}"',
        },
    )


@app.post("/api/screenplays/{screenplay_id}/snapshots")
async def create_snapshot(
    screenplay_id: int,
    payload: SnapshotCreate,
    db: Session = Depends(get_db),
):
    screenplay = get_screenplay_or_404(db, screenplay_id)
    snapshot = ScreenplayRevision(
        screenplay_id=screenplay_id,
        label=payload.label,
        original_text=screenplay.screenplay,
        improved_text=screenplay.screenplay,
        summary=payload.reason or "Automatic screenplay snapshot",
        modifications_text="[]",
    )
    db.add(snapshot)
    db.commit()
    db.refresh(snapshot)
    return serialize_revision(snapshot, db)


@app.post("/api/writer/story", response_model=WriterStoryResponse)
async def writer_generate_story(payload: WriterStoryRequest):
    try:
        result = await generate_writer_story(payload.model_dump())
        return WriterStoryResponse.model_validate(result)
    except GeminiPermanentError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except GeminiTemporaryError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except (KeyError, json.JSONDecodeError) as exc:
        raise HTTPException(status_code=502, detail="Gemini returned invalid story-plan data") from exc
    except ValueError as exc:
        raise HTTPException(status_code=502, detail=f"Gemini returned invalid story-plan data: {exc}") from exc


@app.post("/api/writer/scene", response_model=WriterSceneResponse)
async def writer_generate_scene(payload: WriterSceneRequest):
    try:
        result = await generate_writer_scene(payload.model_dump())
        return WriterSceneResponse.model_validate(result)
    except GeminiPermanentError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except GeminiTemporaryError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except (KeyError, json.JSONDecodeError) as exc:
        raise HTTPException(status_code=502, detail="Gemini returned invalid scene data") from exc
    except ValueError as exc:
        raise HTTPException(status_code=502, detail=f"Gemini returned invalid scene data: {exc}") from exc
