"""Readable sample documents for the pilot dataset, always marked as specimens."""

from __future__ import annotations

from io import BytesIO

from PIL import Image, ImageDraw, ImageFont
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import simpleSplit
from reportlab.pdfgen import canvas

FOREST = HexColor("#16331F")
GREY = HexColor("#5B6257")

RECORD_LABELS = {
    "authorization": "Autorisation d'exploiter une assiette annuelle de coupe",
    "study": "Étude environnementale",
    "tax_receipt": "Quittance de paiement",
    "agreement": "Convention avec une communauté (cahier des charges contractuelles)",
    "certification": "Certificat de certification tierce",
    "title": "Dossier de demande de titre forestier",
    "aac_felling_log": "Carnet journalier d'abattage (extrait)",
    "pao": "Plan Annuel d'Opération (PAO)",
}


def tree_photo(number: str) -> bytes:
    """Drawing standing for the photo of a trunk, visibly a specimen."""
    img = Image.new("RGB", (900, 1200), "#5E7A4C")
    draw = ImageDraw.Draw(img)
    draw.rectangle((250, 0, 650, 1200), fill="#7A5B3E")
    for x in range(280, 650, 45):
        draw.line((x, 0, x - 18, 1200), fill="#654A31", width=7)
    draw.text((450, 560), number, font=ImageFont.load_default(170), fill="#FFFFFF", anchor="mm")
    draw.rectangle((0, 1060, 900, 1200), fill="#16331F")
    text = "SPECIMEN - DESSIN DE DEMONSTRATION"
    draw.text((450, 1130), text, font=ImageFont.load_default(38), fill="#FFFFFF", anchor="mm")
    out = BytesIO()
    img.save(out, "JPEG", quality=80)
    return out.getvalue()


def _french(day: str | None) -> str:
    return "/".join(reversed(day[:10].split("-"))) if day else "—"


def render(label: str, rows: list[tuple[str, str]]) -> bytes:
    out = BytesIO()
    width, height = A4
    c = canvas.Canvas(out, pagesize=A4, invariant=1)
    c.setTitle(f"Spécimen — {label}")
    c.setFillColor(FOREST)
    c.rect(0, height - 70, width, 70, stroke=0, fill=1)
    c.setFillColor(HexColor("#FFFFFF"))
    c.setFont("Helvetica-Bold", 15)
    c.drawString(48, height - 43, "SPÉCIMEN — Document de démonstration, sans valeur juridique")
    c.saveState()
    c.setFillColor(HexColor("#E9EBE4"))
    c.translate(width / 2, height / 2 - 60)
    c.rotate(45)
    c.setFont("Helvetica-Bold", 96)
    c.drawCentredString(0, 0, "SPÉCIMEN")
    c.restoreState()
    y = height - 125
    c.setFillColor(FOREST)
    for line in simpleSplit(label, "Helvetica-Bold", 19, width - 96):
        c.setFont("Helvetica-Bold", 19)
        c.drawString(48, y, line)
        y -= 25
    y -= 15
    for name, value in rows:
        c.setFillColor(GREY)
        c.setFont("Helvetica", 10)
        c.drawString(48, y, name)
        c.setFillColor(FOREST)
        for line in simpleSplit(value, "Helvetica-Bold", 11, width - 268):
            c.setFont("Helvetica-Bold", 11)
            c.drawString(220, y, line)
            y -= 15
        y -= 11
    c.showPage()
    c.save()
    return out.getvalue()


def builder(types: list[dict]):
    """``Pilot.document`` hook: the sample document of each submission."""
    catalogue = {t["code"]: t for t in types}

    def document(record_type: str, sent: dict) -> bytes:
        code = sent.get("doc_type") or sent.get("authorization_type")
        known = catalogue.get(code, {})
        label = known.get("label") or RECORD_LABELS.get(record_type, "Document")
        reference = (
            sent.get("reference") or sent.get("pao_reference") or sent.get("certificate_ref")
        )
        return render(
            label,
            [
                ("Référence", reference or "—"),
                ("Administration émettrice", known.get("authority") or "—"),
                ("Base légale", known.get("legal_ref") or "—"),
                ("Date d'émission", _french(sent.get("issued_at") or sent.get("valid_from"))),
                ("Date d'expiration", _french(sent.get("expires_at") or sent.get("valid_to"))),
            ],
        )

    return document
