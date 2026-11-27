import io

from docx import Document
from fastapi.testclient import TestClient
from pypdf import PdfReader

from app.main import app
from app.services.export_service import parse_blocks


client = TestClient(app)
OWNER = "export-test-owner"



def create_screenplay():
    response = client.post(
        "/api/screenplays",
        json={
            "title": "Export Test & Special",
            "screenplay": "INT. OFFICE - NIGHT\nMARA enters.\nMARA\n(\"The radio is silent.\")\nCUT TO:",
            "genre": "Drama",
            "tone": "Cinematic",
            "editor_blocks": [
                {"id": "b1", "type": "scene_heading", "text": "INT. OFFICE - NIGHT"},
                {"id": "b2", "type": "action", "text": "MARA enters."},
                {"id": "b3", "type": "character", "text": "MARA"},
                {"id": "b4", "type": "dialogue", "text": "The radio is silent."},
                {"id": "b5", "type": "parenthetical", "text": "(softly)"},
                {"id": "b6", "type": "transition", "text": "CUT TO:"},
            ],
        },
    )
    assert response.status_code == 200
    return response.json()


def test_pdf_export_has_title_and_page_structure():
    screenplay = create_screenplay()
    response = client.post(
        f"/api/screenplays/{screenplay['id']}/export",
        json={"format": "pdf", "title": "Export Test & Special", "author": "Jane Writer"},
    )
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("application/pdf")
    assert response.content.startswith(b"%PDF")
    reader = PdfReader(io.BytesIO(response.content))
    assert len(reader.pages) >= 2
    client.delete(f"/api/screenplays/{screenplay['id']}")


def test_txt_fountain_and_fdx_exports():
    screenplay = create_screenplay()
    for export_format, prefix in (
        ("txt", "INT."),
        ("fountain", "Export Test"),
        ("fdx", "<?xml"),
    ):
        response = client.post(
            f"/api/screenplays/{screenplay['id']}/export",
            json={"format": export_format, "author": "Jane Writer"},
        )
        assert response.status_code == 200
        assert prefix.encode() in response.content
    client.delete(f"/api/screenplays/{screenplay['id']}")


def test_docx_export_opens_as_document():
    screenplay = create_screenplay()
    response = client.post(
        f"/api/screenplays/{screenplay['id']}/export",
        json={"format": "docx", "title": "Export Test", "author": "Jane Writer"},
    )
    assert response.status_code == 200
    document = Document(io.BytesIO(response.content))
    text = "\n".join(paragraph.text for paragraph in document.paragraphs)
    assert "Export Test" in text
    assert "CUT TO:" in text
    client.delete(f"/api/screenplays/{screenplay['id']}")


def test_snapshot_and_restore_preserve_screenplay_id():
    screenplay = create_screenplay()
    snapshot = client.post(
        f"/api/screenplays/{screenplay['id']}/snapshots",
        json={"label": "Before accepted changes", "reason": "Major revision"},
    )
    assert snapshot.status_code == 200
    snapshot_id = snapshot.json()["id"]

    restored = client.post(
        f"/api/revisions/{snapshot_id}/restore",
        json={"version": "original"},
    )
    assert restored.status_code == 200
    assert restored.json()["id"] == screenplay["id"]
    client.delete(f"/api/screenplays/{screenplay['id']}")


def test_special_characters_and_parenthetical_parsing():
    blocks = parse_blocks(
        "INT. CAFÉ - NIGHT\nMARA\n—Hello, José.",
        [
            {"id": "b1", "type": "scene_heading", "text": "INT. CAFÉ - NIGHT"},
            {"id": "b2", "type": "character", "text": "MARA"},
            {"id": "b3", "type": "parenthetical", "text": "(softly)"},
            {"id": "b4", "type": "dialogue", "text": "—Hello, José."},
        ],
    )
    assert blocks[-1]["text"] == "—Hello, José."
    assert blocks[-2]["type"] == "parenthetical"
