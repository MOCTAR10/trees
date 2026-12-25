"""Document compass: which documents each stakeholder needs, in which order, and why.

The order of the steps is written here; everything about a document (label, issuer,
article, validity) and the links between documents are read from ``document_types``
and ``document_links``, and the pieces of each profile from ``org_profiles``. The
compass informs, it blocks nothing.
"""

from app.services import db, links
from app.services.authorities import codes_from

REQUIRED = "requis"
DEPENDS = "cas"
SUPPLIER = "fournisseur"

TO_CONFIRM = "à valider par le métier"
LAW = "Loi 016/01"


def _doc(code: str, kind: str = REQUIRED, note: str | None = None) -> dict:
    return {"code": code, "kind": kind, "note": note}


def _act(text: str, legal_ref: str | None = None) -> dict:
    return {"text": text, "legal_ref": legal_ref}


def _stage(key: str, title: str, documents: list[dict], acts: list[dict] | None = None) -> dict:
    return {"key": key, "title": title, "documents": documents, "acts": acts or []}


_STUDY_CERTIFICATE = f"Base légale du certificat {TO_CONFIRM}"
_EU = "Bois destiné au marché de l'Union européenne"

_EXPORT = [
    _doc("quittance_taxe_abattage_export", DEPENDS, "En cas d'exportation"),
    _doc("permis_cites_export", DEPENDS, "Essence inscrite à la CITES"),
]
_WILDLIFE = [
    _doc("plan_protection_faune"),
    _doc("certificat_conformite_ppf", DEPENDS, _STUDY_CERTIFICATE),
]
_IMPACT = "Zone tampon d'un parc ou d'une réserve, ou implantation d'une usine"


def _setup(integrated: bool, title_type: str) -> dict:
    documents = [_doc("agrement_exploitation")]
    if integrated:
        documents += [
            _doc("agrement_transformation"),
            _doc("agrement_vente", DEPENDS, "Vente de produits transformés"),
        ]
    elif title_type != "PGG":
        documents.append(
            _doc(
                "agrement_transformation",
                DEPENDS,
                "Le plan d'industrialisation joint au plan d'aménagement s'appuie dessus",
            )
        )
    return _stage("etablir", "S'établir", documents)


def _industry(integrated: bool, kind: str) -> list[dict]:
    """Impact study, then the industrialisation plan that rests on it (art. 226)."""
    documents = [
        _doc("etude_impact_environnemental", kind, None if kind == REQUIRED else _IMPACT),
        _doc("certificat_conformite_eie", DEPENDS, _STUDY_CERTIFICATE),
        _doc("certificat_conformite_pi", kind),
    ]
    return [*documents, _doc("certificat_conformite_pdi")] if integrated else documents


def _plant_of_a_title(integrated: bool) -> list[dict]:
    """Industrial stage of a title the law does not tie to an industrialisation plan."""
    if not integrated:
        return []
    return [_stage("usine", "Implanter l'usine", _industry(True, REQUIRED))]


def _harvest(annual: list[dict]) -> list[dict]:
    """From the annual cut block to the sale: common to every title."""
    return [
        _stage(
            "campagne",
            "Ouvrir l'assiette annuelle de coupe",
            annual,
            [
                _act("Délimiter l'assiette sur le terrain avant le PAO", f"{LAW} art. 119"),
                _act("Achever l'inventaire 3 mois avant l'exploitation", f"{LAW} art. 62"),
                _act("Notifier le démarrage des activités", f"{LAW} art. 14"),
                _act("Une assiette reste ouverte 3 ans au plus", "Décret 689/2004 art. 41"),
            ],
        ),
        _felling(),
    ]


def _felling() -> dict:
    return _stage(
        "exploiter",
        "Abattre et tracer",
        [_doc("carnet_chantier_df10")],
        [
            _act("Marquer les arbres à exploiter et à préserver", f"{LAW} art. 122"),
            _act("N'abattre qu'à partir du diamètre minimum (DME)", f"{LAW} art. 124"),
            _act("Marteau et code sur la souche, la culée et les grumes", f"{LAW} art. 127 et 128"),
            _act("Déposer le carnet arrêté avant le 31 janvier", f"{LAW} art. 133"),
        ],
    )


def _taxes(documents: list[dict]) -> dict:
    return _stage(
        "payer",
        "Payer et rendre compte",
        documents,
        [_act("Transmettre l'état annuel avant le 31 mars", f"{LAW} art. 50")],
    )


_TITLE_TAXES = [_doc("quittance_taxe_superficie"), _doc("quittance_redevance_surveillance")]


def _sale() -> dict:
    return _stage(
        "vendre",
        "Transporter, vendre, exporter",
        [_doc("bordereau_roulage"), _doc("specification"), *_EXPORT],
    )


def _third_parties(with_agreement: bool) -> dict:
    follow_up = [_doc("pv_cgsp", REQUIRED, "Suivi du cahier des charges")] if with_agreement else []
    return _stage(
        "tiers",
        "Communautés et RDUE",
        [
            *follow_up,
            _doc("pv_consultation_parties_prenantes"),
            _doc("suivi_griefs", DEPENDS, _EU),
            _doc("copie_plan_amenagement_psg", DEPENDS, _EU),
        ],
    )


_ANNUAL_PERMITS = [
    _doc("plan_annuel_operation"),
    _doc("permis_annuel_operations", REQUIRED, "Titre dont le plan d'aménagement est agréé"),
]
_SALE_OF_CUT = _doc("certificat_vente_coupe", DEPENDS, "Vente de coupe")


def _cfad(integrated: bool) -> list[dict]:
    return [
        _setup(integrated, "CFAD"),
        _stage(
            "convention",
            "Explorer et signer la convention provisoire",
            [
                _doc("autorisation_exploration", REQUIRED, "Dispense en cas d'adjudication"),
                _doc("cpaet"),
                _doc(
                    "convention_provisoire",
                    DEPENDS,
                    f"Désigne le même acte que la CPAET — {TO_CONFIRM}",
                ),
            ],
            [
                _act("Adresser la demande par l'Inspection Provinciale", f"{LAW} art. 106"),
                _act("Joindre les résultats de l'inventaire d'exploration", f"{LAW} art. 108"),
            ],
        ),
        _stage(
            "concession",
            "Obtenir la concession",
            [
                *_industry(integrated, REQUIRED),
                _doc("plan_amenagement"),
                _doc("attestation_conformite"),
                _doc("convention_definitive"),
            ],
            [
                _act(
                    "Déposer les plans dans les 3 ans de la convention provisoire",
                    f"{LAW} art. 23",
                )
            ],
        ),
        _stage(
            "gerer",
            "Gérer l'unité d'aménagement",
            [_doc("plan_gestion"), *_WILDLIFE, _doc("cahier_charges_contractuelles_ccc")],
        ),
        *_harvest(
            [
                *_ANNUAL_PERMITS,
                _doc(
                    "certificat_annuel_assiette_coupe",
                    DEPENDS,
                    "Titre encore sous convention provisoire",
                ),
                _SALE_OF_CUT,
            ]
        ),
        _taxes(_TITLE_TAXES),
        _sale(),
        _third_parties(True),
    ]


_OWN_PLAN = "PFA aménagé par son titulaire ; intégré à une CFAD, il suit le plan de celle-ci"


def _pfa(integrated: bool) -> list[dict]:
    return [
        _setup(integrated, "PFA"),
        _stage(
            "titre",
            "Obtenir le permis",
            [],
            [
                _act("Réservé aux nationaux", f"{LAW} art. 96"),
                _act("Adresser la demande par l'Inspection Provinciale", f"{LAW} art. 112"),
                _act("Attribution par arrêté du Ministre", f"{LAW} art. 112"),
            ],
        ),
        _stage(
            "gerer",
            "Aménager et gérer",
            [
                *_industry(integrated, REQUIRED if integrated else DEPENDS),
                _doc("plan_amenagement", DEPENDS, _OWN_PLAN),
                _doc("plan_gestion", DEPENDS, _OWN_PLAN),
                *_WILDLIFE,
                _doc("cahier_charges_contractuelles_ccc"),
            ],
        ),
        *_harvest([*_ANNUAL_PERMITS, _SALE_OF_CUT]),
        _taxes(_TITLE_TAXES),
        _sale(),
        _third_parties(True),
    ]


def _pgg(integrated: bool) -> list[dict]:
    unsettled = f"Modalités du PGG fixées par voie réglementaire — {TO_CONFIRM}"
    return [
        _setup(integrated, "PGG"),
        *_plant_of_a_title(integrated),
        _stage(
            "titre",
            "Obtenir le permis",
            [],
            [
                _act(
                    "Réservé aux nationaux, 50 pieds au plus, pour la transformation locale",
                    f"{LAW} art. 95",
                ),
                _act("Déposer la demande à l'Inspection Provinciale", f"{LAW} art. 114"),
            ],
        ),
        _stage(
            "campagne",
            "Être autorisé à exploiter",
            [
                _doc("plan_annuel_operation", DEPENDS, unsettled),
                _doc("permis_annuel_operations", DEPENDS, unsettled),
                _SALE_OF_CUT,
            ],
            [_act("Aucune coupe sans autorisation préalable", f"{LAW} art. 14")],
        ),
        _felling(),
        _taxes(_TITLE_TAXES),
        _sale(),
        _third_parties(False),
    ]


def _community_forest() -> list[dict]:
    return [
        _stage(
            "creer",
            "Créer la forêt communautaire",
            [
                _doc("convention_provisoire_gestion_fc"),
                _doc("pv_materialisation_limites"),
                _doc("attestation_materialisation_limites", DEPENDS, f"Base légale {TO_CONFIRM}"),
                _doc("certificat_materialisation_limites", DEPENDS, f"Base légale {TO_CONFIRM}"),
            ],
            [
                _act(
                    "Demander la création à l'Inspection Provinciale, avec le procès-verbal"
                    " de la communauté et le plan de situation",
                    f"{LAW} art. 162",
                )
            ],
        ),
        _stage(
            "gerer",
            "Faire agréer le plan simple de gestion",
            [_doc("plan_simple_gestion"), _doc("convention_gestion_fc"), *_WILDLIFE],
            [
                _act(
                    "Passer un contrat d'approvisionnement avec un transformateur local",
                    f"{LAW} art. 158",
                )
            ],
        ),
        _stage(
            "campagne",
            "Être autorisé à exploiter, chaque année",
            [
                _doc("attestation_expertise_inventaire", DEPENDS, f"Base légale {TO_CONFIRM}"),
                _doc("certificat_conformite_inventaire", DEPENDS, f"Base légale {TO_CONFIRM}"),
                _doc("certificat_annuel_exploitation_cae"),
            ],
            [_act("Aucune coupe sans autorisation préalable", f"{LAW} art. 14")],
        ),
        _felling(),
        _taxes([_doc("quittance_taxe_superficie")]),
        _sale(),
        _third_parties(False),
    ]


_FROM_SUPPLIER = _stage(
    "approvisionner",
    "Acheter le bois",
    [
        _doc("bordereau_roulage", SUPPLIER, "Accompagne chaque livraison"),
        _doc("specification", SUPPLIER, "Visée par le service forestier de la zone de provenance"),
    ],
    [
        _act(
            "Exiger la feuille de spécification avant de réceptionner les bois",
            f"{LAW} art. 138 et 139",
        )
    ],
)
_BUYER_EU = _stage(
    "tiers",
    "Vendre dans l'Union européenne (RDUE)",
    [_doc("copie_plan_amenagement_psg", SUPPLIER, _EU), _doc("suivi_griefs", DEPENDS, _EU)],
)


def _processor() -> list[dict]:
    return [
        _stage(
            "etablir",
            "S'établir",
            [
                _doc("agrement_transformation"),
                _doc("agrement_vente", DEPENDS, "Vente de produits transformés"),
            ],
        ),
        _stage("usine", "Implanter l'usine", _industry(True, REQUIRED)),
        _FROM_SUPPLIER,
        _stage(
            "transformer",
            "Transformer et rendre compte",
            [],
            [
                _act(
                    "Fournir chaque trimestre les données statistiques et comptables",
                    f"{LAW} art. 230",
                )
            ],
        ),
        _stage("vendre", "Exporter", _EXPORT),
        _BUYER_EU,
    ]


def _trader() -> list[dict]:
    return [
        _stage("etablir", "S'établir", [_doc("agrement_vente")]),
        _FROM_SUPPLIER,
        _stage("vendre", "Exporter", _EXPORT),
        _BUYER_EU,
    ]


#: Profile -> its circuits, one per title type when the title changes the documents.
CIRCUITS: dict[str, list[tuple[str | None, list[dict]]]] = {
    "exploitant_forestier": [
        ("CFAD", _cfad(False)),
        ("PFA", _pfa(False)),
        ("PGG", _pgg(False)),
    ],
    "integre": [("CFAD", _cfad(True)), ("PFA", _pfa(True)), ("PGG", _pgg(True))],
    "transformateur": [(None, _processor())],
    "negoce_export": [(None, _trader())],
    "foret_communautaire": [("FC", _community_forest())],
}


def build(profiles: list[dict], doc_types: list[dict], catalog: list[dict]) -> dict:
    """Circuits of every stakeholder and the card of every document."""
    by_profile = {p["code"]: p for p in profiles}
    known = {d["code"] for d in doc_types}
    actors, users = [], {}
    for code, circuits in CIRCUITS.items():
        profile = by_profile.get(code)
        if profile is None:
            continue
        checklist = set(profile.get("doc_required") or [])
        rendered = []
        for title_type, stages in circuits:
            shown = []
            for stage in stages:
                documents = [
                    d | {"in_checklist": d["code"] in checklist}
                    for d in stage["documents"]
                    if d["code"] in known
                ]
                for d in documents:
                    if d["kind"] != SUPPLIER and code not in users.setdefault(d["code"], []):
                        users[d["code"]].append(code)
                shown.append(stage | {"documents": documents})
            rendered.append({"title_type": title_type, "stages": shown})
        actors.append(
            {
                "code": code,
                "label": profile["label"],
                "description": profile.get("description"),
                "circuits": rendered,
            }
        )

    def link(row: dict, code: str, label: str) -> dict:
        return {
            "code": row[code],
            "label": row[label],
            "legal_ref": row["legal_ref"],
            "title_types": row["title_types"],
            "optional": row["optional"],
        }

    documents = [
        {
            "code": d["code"],
            "label": d["label"],
            "scope_type": d["scope_type"],
            "authority": d["authority"],
            "competent_codes": codes_from(d["authority"]),
            "legal_ref": d["legal_ref"],
            "validity_months": d["validity_months"],
            "requires": [
                link(r, "requires", "requires_label") for r in catalog if r["doc_type"] == d["code"]
            ],
            "required_by": [
                link(r, "doc_type", "doc_label") for r in catalog if r["requires"] == d["code"]
            ],
            "actors": users.get(d["code"], []),
        }
        for d in doc_types
    ]
    return {"actors": actors, "documents": documents}


async def load(org_id: int | None) -> dict:
    """The compass, opened on the reader's own profile and title when there is one."""
    profiles = await db.fetch_all("SELECT code, label, description, doc_required FROM org_profiles")
    doc_types = await db.fetch_all(
        "SELECT code, label, scope_type, authority, legal_ref, validity_months"
        " FROM document_types ORDER BY label"
    )
    own_profile, own_titles = None, []
    if org_id is not None:
        org = await db.fetch_one("SELECT profile_code FROM organizations WHERE id = $1", org_id)
        own_profile = org["profile_code"] if org else None
        rows = await db.fetch_all(
            "SELECT DISTINCT title_type FROM forest_titles"
            " WHERE holder_org_id = $1 AND status NOT IN ('rejete', 'retire') ORDER BY title_type",
            org_id,
        )
        own_titles = [r["title_type"] for r in rows]
    data = build([dict(p) for p in profiles], [dict(d) for d in doc_types], await links.catalogue())
    return data | {"own_profile": own_profile, "own_title_types": own_titles}
