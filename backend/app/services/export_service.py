import io
import re
from xml.sax.saxutils import escape

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Inches, Pt
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import LETTER
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import inch
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.pdfgen import canvas


def parse_blocks(screenplay: str, editor_blocks: list | None = None) -> list[dict]:
    if editor_blocks:
        return [
            {
                "type": block.get("type", "action"),
                "text": str(block.get("text", "")).strip(),
            }
            for block in editor_blocks
            if str(block.get("text", "")).strip()
        ]
    blocks = []
    expect_dialogue = False
    for line in screenplay.splitlines():
        text = line.strip()
        if not text:
            expect_dialogue = False
            continue
        if re.match(r"^(INT\.|EXT\.|INT\.\s*/\s*EXT\.|I/E\.)", text, re.I):
            kind = "scene_heading"
            expect_dialogue = False
        elif re.match(r"^(FADE IN:|FADE OUT\.?|CUT TO:|DISSOLVE TO:|SMASH CUT TO:|MATCH CUT TO:)", text, re.I):
            kind = "transition"
            expect_dialogue = False
        elif re.fullmatch(r"[A-Z][A-Z0-9 .'_-]{1,42}(?:\s*\([^)]*\))?", text):
            kind = "character"
            expect_dialogue = True
        elif expect_dialogue and text.startswith("(") and text.endswith(")"):
            kind = "parenthetical"
        elif expect_dialogue:
            kind = "dialogue"
            expect_dialogue = False
        else:
            kind = "action"
        blocks.append({"type": kind, "text": text})
    return blocks


def fountain_text(title: str, author: str, screenplay: str, blocks: list[dict]) -> bytes:
    lines = [title, f"Author: {author}", ""]
    for block in blocks:
        kind = block["type"]
        text = block["text"]
        if kind == "scene_heading":
            lines.append("." + text)
        elif kind == "character":
            lines.append("@" + text)
        elif kind == "parenthetical":
            lines.append("(" + text.strip("()") + ")")
        elif kind == "transition":
            lines.append(">" + text)
        else:
            lines.append(text)
        lines.append("")
    return "\n".join(lines).encode("utf-8")


def fdx_text(title: str, author: str, blocks: list[dict]) -> bytes:
    type_map = {
        "scene_heading": ("Scene Heading", "Scene Heading"),
        "action": ("Action", "Action"),
        "character": ("Character", "Character"),
        "dialogue": ("Dialogue", "Dialogue"),
        "parenthetical": ("Parenthetical", "Parenthetical"),
        "transition": ("Transition", "Transition"),
    }
    paragraphs = []
    for block in blocks:
        kind, element_type = type_map.get(block["type"], ("Action", "Action"))
        paragraphs.append(
            f'<Paragraph Type="{kind}"><Text>{escape(block["text"])}</Text></Paragraph>'
        )
    content = (
        '<?xml version="1.0" encoding="UTF-8" standalone="no"?>'
        '<FinalDraft DocumentType="Script" Template="No" Version="1">'
        '<TitlePage><Content><Paragraph Type="Title">'
        f'<Text>{escape(title)}</Text></Paragraph>'
        f'<Paragraph Type="Author"><Text>{escape(author)}</Text></Paragraph>'
        '</Content></TitlePage>'
        '<Content>'
        + "".join(paragraphs)
        + '</Content></FinalDraft>'
    )
    return content.encode("utf-8")


def docx_bytes(title: str, author: str, blocks: list[dict]) -> bytes:
    document = Document()
    section = document.sections[0]
    section.top_margin = Inches(1)
    section.bottom_margin = Inches(0.75)
    section.left_margin = Inches(1.5)
    section.right_margin = Inches(1)

    title_paragraph = document.add_paragraph()
    title_paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    title_paragraph.paragraph_format.space_before = Inches(2)
    title_run = title_paragraph.add_run(title)
    title_run.bold = True
    title_run.font.name = "Courier New"
    title_run.font.size = Pt(12)
    author_paragraph = document.add_paragraph()
    author_paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    author_run = author_paragraph.add_run(author)
    author_run.font.name = "Courier New"
    author_run.font.size = Pt(12)
    document.add_page_break()

    for block in blocks:
        paragraph = document.add_paragraph()
        paragraph.paragraph_format.widow_control = True
        run = paragraph.add_run(block["text"])
        run.font.name = "Courier New"
        run.font.size = Pt(12)
        kind = block["type"]
        if kind == "scene_heading":
            paragraph.paragraph_format.left_indent = Inches(0)
            paragraph.paragraph_format.space_before = Pt(12)
            run.bold = True
        elif kind == "character":
            paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
            paragraph.paragraph_format.left_indent = Inches(1.5)
            run.bold = True
        elif kind == "dialogue":
            paragraph.paragraph_format.left_indent = Inches(1)
            paragraph.paragraph_format.right_indent = Inches(1)
        elif kind == "parenthetical":
            paragraph.paragraph_format.left_indent = Inches(1.5)
            paragraph.paragraph_format.right_indent = Inches(1.5)
        elif kind == "transition":
            paragraph.alignment = WD_ALIGN_PARAGRAPH.RIGHT
        else:
            paragraph.paragraph_format.left_indent = Inches(0)
    stream = io.BytesIO()
    document.save(stream)
    return stream.getvalue()


def pdf_bytes(title: str, author: str, blocks: list[dict]) -> bytes:
    stream = io.BytesIO()
    pdf = canvas.Canvas(stream, pagesize=LETTER)
    width, height = LETTER
    left = 1.5 * inch
    right = width - 1 * inch
    top = height - 1 * inch
    bottom = 1 * inch
    line_height = 12

    pdf.setFont("Courier-Bold", 16)
    pdf.drawCentredString(width / 2, height * 0.62, title)
    pdf.setFont("Courier", 12)
    pdf.drawCentredString(width / 2, height * 0.58, f"Written by")
    pdf.drawCentredString(width / 2, height * 0.55, author)
    pdf.showPage()

    page_number = 1
    y = top

    def header_page_number():
        nonlocal page_number
        pdf.setFont("Courier", 12)
        pdf.drawRightString(right, height - 0.5 * inch, f"{page_number}.")

    for block in blocks:
        kind = block["type"]
        text = block["text"]
        if kind == "scene_heading":
            x, max_width = left, right - left
            pdf.setFont("Courier-Bold", 12)
            y -= 24 if y < top - 24 else 12
        elif kind == "character":
            x = left + 2.2 * inch
            max_width = right - x
            pdf.setFont("Courier-Bold", 12)
            y -= 12
        elif kind == "dialogue":
            x = left + 1 * inch
            max_width = right - x - 1 * inch
            pdf.setFont("Courier", 12)
        elif kind == "parenthetical":
            x = left + 1.5 * inch
            max_width = right - x - 1.5 * inch
            pdf.setFont("Courier", 12)
        elif kind == "transition":
            x = left
            max_width = right - left
            pdf.setFont("Courier-Bold", 12)
            y -= 12
        else:
            x = left
            max_width = right - left
            pdf.setFont("Courier", 12)

        words = text.split()
        lines = []
        current = ""
        for word in words:
            candidate = (current + " " + word).strip()
            if stringWidth(candidate, pdf._fontname, 12) <= max_width:
                current = candidate
            else:
                if current:
                    lines.append(current)
                current = word
        if current:
            lines.append(current)

        block_height = len(lines) * line_height
        if y - block_height < bottom:
            pdf.showPage()
            page_number += 1
            y = top
            header_page_number()

        if kind == "character":
            for line in lines:
                pdf.drawString(x, y, line)
                y -= line_height
        elif kind == "transition":
            for line in lines:
                pdf.drawRightString(right, y, line)
                y -= line_height
        else:
            for line in lines:
                pdf.drawString(x, y, line)
                y -= line_height

    pdf.showPage()
    pdf.save()
    return stream.getvalue()
