"""Legal compass: who delivers each document, and on which legal basis.

The application issues nothing and gives no space to the other administrations:
they deliver their documents outside it, the companies upload them, and the
**Ministère des Eaux et Forêts** (role ``admin``) verifies, follows and monitors
everything here. Attributions are indicative — *à valider par le métier*.
"""

ACTING = "Ministère des Eaux et Forêts"

#: code -> name, mission and what the Ministry checks on the documents it delivers.
AUTHORITIES: dict[str, dict] = {
    "DGF": {
        "name": "Direction Générale des Forêts",
        "mission": "Titres forestiers, aménagement, exploitation, contrôle forestier.",
        "actions": [
            "Titre en cours de validité et au nom de l'organisation",
            "Diligence RDUE : parcelle et grumes géolocalisées",
            "Certifications tierces : référentiel, surface et validité",
        ],
        "queues": ["titles", "eudr", "certifications"],
        "controls": ["route"],
    },
    "DP": {
        "name": "Directions Provinciales des Eaux et Forêts",
        "mission": "AAC, PAO, autorisations d'exploiter, marquage et carnet DF10.",
        "actions": [
            "PAO et autorisation d'exploiter de l'AAC (art. 14)",
            "Déclarations d'abattage : DME, AAC, position des pieds",
            "Marquage et carnet DF10 tenus à jour",
        ],
        "queues": ["declarations", "pao", "authorizations"],
        "controls": ["marquage", "visa_df10"],
    },
    "DGFAP": {
        "name": "Direction Générale de la Faune et des Aires Protégées",
        "mission": "Plans de protection de la faune (PPF), espèces protégées.",
        "actions": ["PPF en cours de validité et rattaché au bon titre"],
        "queues": ["studies"],
        "controls": [],
    },
    "DGE": {
        "name": "Direction Générale de l'Environnement",
        "mission": "Études d'impact environnemental (EIE, Loi 007/2014).",
        "actions": ["EIE en cours de validité et rattachée au bon titre"],
        "queues": ["studies"],
        "controls": [],
    },
    "ANPN": {
        "name": "Agence Nationale des Parcs Nationaux",
        "mission": "Parcs nationaux et leurs zones tampons, permis CITES.",
        "actions": ["Abattages signalés en aire protégée", "Permis CITES à l'exportation"],
        "queues": [],
        "controls": [],
    },
    "DGICBVPF": {
        "name": "Direction Générale des Industries, du Commerce du Bois"
        " et de la Valorisation des Produits Forestiers",
        "mission": "Agrément professionnel, transformation, commerce du bois.",
        "actions": ["Agrément professionnel adapté à l'activité", "Registre de transformation"],
        "queues": [],
        "controls": ["transformation"],
    },
    "DGI": {
        "name": "Direction Générale des Impôts",
        "mission": "Fiscalité forestière.",
        "actions": ["Quittances et échéances fiscales de l'année"],
        "queues": [],
        "controls": [],
    },
    "DOUANES": {
        "name": "Direction Générale des Douanes",
        "mission": "Spécifications et taxes à l'exportation.",
        "actions": ["Quittances d'exportation et spécifications"],
        "queues": [],
        "controls": [],
    },
}

_ALIASES: list[tuple[str, str]] = [
    ("DGICBVPF", "DGICBVPF"),
    ("DGFAP", "DGFAP"),
    ("ANPN", "ANPN"),
    ("DOUANE", "DOUANES"),
    ("DGI", "DGI"),
    ("DGE", "DGE"),
    ("DGF", "DGF"),
    ("PROVINCIAL", "DP"),
    ("INSPECTION", "DP"),
    ("CANTONNEMENT", "DP"),
    ("DIRECTION DES FORÊTS", "DGF"),
    ("FORESTIÈRE", "DGF"),
]


def codes_from(raw: str | None) -> list[str]:
    """Authority codes named in a free-text authority (``"DGFAP / DGE"`` → both)."""
    if not raw:
        return []
    text = raw.upper()
    found: list[str] = []
    for token, code in _ALIASES:
        if token in text and code not in found:
            if code == "DGI" and "DGICBVPF" in text and text.count("DGI") == 1:
                continue
            if code == "DGF" and "DGFAP" in text and text.count("DGF") == 1:
                continue
            found.append(code)
    return found


def competence(raw: str | None) -> dict:
    """Who is competent for a file, and what the Ministry does with it here."""
    codes = codes_from(raw)
    names = [AUTHORITIES[c]["name"] for c in codes]
    who = " / ".join(codes) if codes else (raw or "l'administration compétente")
    return {
        "acting_authority": ACTING,
        "competent_codes": codes,
        "competent_names": names,
        "competence_note": f"Autorité compétente : {who}. Le {ACTING} vérifie la conformité"
        " du dossier au regard des textes.",
    }


def compass(pending: dict[str, int], doc_types: list[dict]) -> list[dict]:
    """Each administration: the documents it delivers, their legal basis, what to verify."""
    issued: dict[str, list[dict]] = {code: [] for code in AUTHORITIES}
    for d in doc_types:
        for code in codes_from(d.get("authority")):
            issued[code].append(
                {
                    "code": d["code"],
                    "label": d["label"],
                    "legal_ref": d.get("legal_ref"),
                    "validity_months": d.get("validity_months"),
                }
            )
    return [
        {
            "code": code,
            "name": a["name"],
            "mission": a["mission"],
            "actions": a["actions"],
            "controls": a["controls"],
            "documents": issued[code],
            "pending": sum(pending.get(q, 0) for q in a["queues"]),
            "acting_authority": ACTING,
        }
        for code, a in AUTHORITIES.items()
    ]
