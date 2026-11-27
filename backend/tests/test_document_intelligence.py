import io

import pytest
from docx import Document
from fastapi.testclient import TestClient
from reportlab.pdfgen import canvas

from app.main import app
from app.services.document_intelligence import extract_docx, extract_pdf


client = TestClient(app)


def make_docx_bytes():
    stream = io.BytesIO()
    document = Document()
    section = document.sections[0]
    section.header.paragraphs[0].text = "CINEMIND HEADER"
    section.footer.paragraphs[0].text = "Page footer"
    document.add_paragraph("FADE IN:")
    document.add_paragraph("INT. LIGHTHOUSE - NIGHT")
    document.add_paragraph("Mara enters the storm-battered lighthouse.")
    document.add_paragraph("MARA")
    document.add_paragraph("Did Eli reach the mainland?")
    document.add_paragraph("CUT TO:")
    document.add_page_break()
    document.add_paragraph("EXT. ROCKS - DAWN")
    table = document.add_table(rows=2, cols=2)
    table.cell(0, 0).text = "Character"
    table.cell(0, 1).text = "Arc"
    table.cell(1, 0).text = "Mara"
    table.cell(1, 1).text = "From isolation to action"
    document.save(stream)
    return stream.getvalue()


def make_pdf_bytes():
    stream = io.BytesIO()
    pdf = canvas.Canvas(stream)
    pdf.drawString(72, 720, "FADE IN:")
    pdf.drawString(72, 700, "EXT. CLIFFTOP - DAWN")
    pdf.drawString(72, 680, "Mara watches the empty ocean.")
    pdf.drawString(72, 660, "MARA")
    pdf.drawString(72, 640, "The radio was never supposed to go silent.")
    pdf.drawString(72, 620, "CUT TO:")
    pdf.save()
    return stream.getvalue()


def test_real_docx_extracts_paragraphs_tables_and_headers():
    content = make_docx_bytes()
    result = extract_docx(content)

    assert "CINEMIND HEADER" in result.text
    assert "Character | Arc" in result.text
    assert "MARA" in result.text
    assert "Page footer" in result.text
    assert result.structure["counts"]["scene_headings"] >= 1
    assert result.structure["counts"]["character_names"] >= 1
    assert result.structure["counts"]["dialogue_blocks"] >= 1


def test_real_pdf_preserves_reading_order():
    content = make_pdf_bytes()
    result = extract_pdf(content)

    assert result.format == "pdf"
    assert result.page_count == 1
    assert result.text.index("EXT. CLIFFTOP") < result.text.index("MARA")
    assert "CUT TO:" in result.text
    assert result.scanned is False
    assert result.ocr_used is False


def test_pdf_corruption_is_rejected_by_upload_endpoint():
    response = client.post(
        "/api/upload",
        files={"file": ("broken.pdf", b"not a pdf", "application/pdf")},
    )
    assert response.status_code == 422


def test_image_only_pdf_is_detected_as_scanned():
    stream = io.BytesIO()
    pdf = canvas.Canvas(stream)
    pdf.setFillColorRGB(0.1, 0.1, 0.1)
    pdf.rect(72, 72, 450, 650, fill=1)
    pdf.save()
    result = extract_pdf(stream.getvalue())

    assert result.scanned is True
    assert result.ocr_used is False
    assert result.warnings


def test_docx_upload_endpoint_returns_structure():
    content = make_docx_bytes()
    response = client.post(
        "/api/upload",
        files={"file": ("fixture.docx", content, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")},
    )
    assert response.status_code == 200
    payload = response.json()
    assert payload["format"] == "docx"
    assert payload["structure"]["counts"]["scene_headings"] >= 1
    assert payload["structure"]["counts"]["character_names"] >= 1
    assert payload["structure"]["counts"]["dialogue_blocks"] >= 1
