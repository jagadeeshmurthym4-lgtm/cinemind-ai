import io
import re
import shutil
from dataclasses import dataclass
from typing import Literal

from docx import Document
from docx.text.paragraph import Paragraph
from pypdf import PdfReader


SCENE_HEADING = re.compile(
    r"^\s*(INT\.?|EXT\.?|INT\.?\s*/\s*EXT\.?|I/E\.?)\b",
    re.IGNORECASE,
)
TRANSITION = re.compile(
    r"^\s*(CUT TO:|DISSOLVE TO:|FADE IN:|FADE OUT\.?|SMASH CUT TO:|MATCH CUT TO:|"
    r"THE END)\s*$",
    re.IGNORECASE,
)


@dataclass
class ExtractionResult:
    text: str
    format: str
    page_count: int
    scanned: bool
    ocr_used: bool
    ocr_available: bool
    elements: list[dict]
    structure: dict
    warnings: list[str]


def classify_line(line: str) -> Literal["scene_heading", "transition", "character", "dialogue", "action"]:
    stripped = line.strip()
    if not stripped:
        return "action"
    if SCENE_HEADING.match(stripped):
        return "scene_heading"
    if TRANSITION.match(stripped):
        return "transition"
    if re.fullmatch(r"[A-Z][A-Z0-9 .'_-]{1,42}(?:\s*\([^)]*\))?", stripped):
        return "character"
    return "action"


def detect_structure(text: str) -> dict:
    elements: list[dict] = []
    counts = {
        "scene_headings": 0,
        "character_names": 0,
        "dialogue_blocks": 0,
        "action_descriptions": 0,
        "transitions": 0,
    }
    lines = text.splitlines()
    expect_dialogue = False
    for index, line in enumerate(lines):
        if not line.strip():
            expect_dialogue = False
            continue
        kind = classify_line(line)
        if kind == "character":
            expect_dialogue = True
            counts["character_names"] += 1
        elif kind == "scene_heading":
            expect_dialogue = False
            counts["scene_headings"] += 1
        elif kind == "transition":
            expect_dialogue = False
            counts["transitions"] += 1
        elif expect_dialogue:
            kind = "dialogue"
            counts["dialogue_blocks"] += 1
            expect_dialogue = False
        else:
            kind = "action"
            counts["action_descriptions"] += 1
        elements.append({
            "index": index,
            "type": kind,
            "text": line,
        })
    return {"elements": elements, "counts": counts}


def extract_docx(content: bytes) -> ExtractionResult:
    document = Document(io.BytesIO(content))
    pieces: list[str] = []
    elements: list[dict] = []

    body_children = document.element.body.iterchildren()
    for child in body_children:
        tag = child.tag.rsplit("}", 1)[-1]
        if tag == "p":
            paragraph = Paragraph(child, document)
            text = paragraph.text
            pieces.append(text)
            elements.append({"source": "body", "type": "paragraph", "text": text})
            if paragraph._p.xpath(".//w:br[@w:type='page']"):
                pieces.append("\n")
                elements.append({"source": "body", "type": "page_break", "text": ""})
        elif tag == "tbl":
            for table_index, table in enumerate(document.tables):
                if table._tbl is not child:
                    continue
                for row in table.rows:
                    row_text = " | ".join(cell.text.replace("\n", " ").strip() for cell in row.cells)
                    pieces.append(row_text)
                    elements.append({
                        "source": "table",
                        "table": table_index,
                        "type": "row",
                        "text": row_text,
                    })

    for section_index, section in enumerate(document.sections):
        for source_name, header_footer in (
            ("header", section.header),
            ("footer", section.footer),
        ):
            for part in header_footer.paragraphs:
                if part.text.strip():
                    pieces.append(part.text)
                    elements.append({
                        "source": source_name,
                        "section": section_index,
                        "type": "paragraph",
                        "text": part.text,
                    })
            for table_index, table in enumerate(header_footer.tables):
                for row in table.rows:
                    row_text = " | ".join(cell.text.replace("\n", " ").strip() for cell in row.cells)
                    pieces.append(row_text)
                    elements.append({
                        "source": source_name,
                        "section": section_index,
                        "table": table_index,
                        "type": "row",
                        "text": row_text,
                    })

    text = "\n".join(piece for piece in pieces).strip()
    structure = detect_structure(text)
    return ExtractionResult(
        text=text,
        format="docx",
        page_count=len(document.sections),
        scanned=False,
        ocr_used=False,
        ocr_available=bool(shutil.which("tesseract")),
        elements=elements,
        structure=structure,
        warnings=[],
    )


def extract_pdf(content: bytes) -> ExtractionResult:
    warnings: list[str] = []
    try:
        reader = PdfReader(io.BytesIO(content))
        if getattr(reader, "is_encrypted", False):
            raise ValueError("This PDF is encrypted")
        page_texts = [page.extract_text() or "" for page in reader.pages]
    except Exception as exc:
        raise ValueError(f"Corrupted or unreadable PDF: {exc}") from exc

    page_count = len(reader.pages)
    text = "\n\f\n".join(page_text.strip() for page_text in page_texts).strip()
    meaningful_characters = sum(len(page.strip()) for page in page_texts)
    scanned = page_count > 0 and meaningful_characters < max(20, page_count * 20)
    ocr_used = False

    tesseract_path = shutil.which("tesseract")
    if scanned and tesseract_path:
        try:
            import fitz
            import pytesseract
            from PIL import Image

            document = fitz.open(stream=content, filetype="pdf")
            ocr_pages: list[str] = []
            for page in document:
                pixmap = page.get_pixmap(matrix=fitz.Matrix(2, 2), alpha=False)
                image = Image.open(io.BytesIO(pixmap.tobytes("png"))).convert("L")
                ocr_pages.append(pytesseract.image_to_string(image))
            text = "\n\f\n".join(page.strip() for page in ocr_pages).strip()
            ocr_used = bool(text)
            if not ocr_used:
                warnings.append("OCR produced no readable text.")
        except Exception as exc:
            warnings.append(f"OCR could not be completed: {exc}")

    if scanned and not tesseract_path:
        warnings.append(
            "This appears to be a scanned PDF. Install Tesseract OCR and restart the backend."
        )

    structure = detect_structure(text)
    elements = [
        {"source": "pdf", "type": "page_break" if page_index > 0 else "page", "text": ""}
        for page_index in range(page_count)
    ]
    return ExtractionResult(
        text=text,
        format="pdf",
        page_count=page_count,
        scanned=scanned,
        ocr_used=ocr_used,
        ocr_available=bool(tesseract_path),
        elements=elements,
        structure=structure,
        warnings=warnings,
    )
