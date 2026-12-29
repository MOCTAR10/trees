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
UNCONFIRMED = "a_confirmer"

LAW = "Loi 016/01"
PLAN = "Décret 689/2004"
SNTBG = "Arrêté 001/2023"
APPROVAL = "Décret 0278/PR/MEF de 2011"
PGG_RULES = "Arrêté 136/MEF de 2011"


def _doc(code: str, kind: str = REQUIRED, note: str | None = None) -> dict:
    return {"code": code, "kind": kind, "note": note}


def _act(text: str, legal_ref: str | None = None) -> dict:
    return {"text": text, "legal_ref": legal_ref}


def _stage(key: str, title: str, documents: list[dict], acts: list[dict] | None = None) -> dict:
    return {"key": key, "title": title, "documents": documents, "acts": acts or []}


_NO_TEXT = (
    "Le texte qui impose ce document n'a pas été retrouvé :"
    " demandez à l'administration s'il est exigé"
)
_STUDY_CERTIFICATE = (
    "Certificat remis après l'étude ; le texte qui l'impose n'a pas été retrouvé :"
    " demandez à l'administration s'il est exigé"
)
_EU = (
    "Si le bois est vendu dans l'Union européenne"
    " (RDUE : règlement européen contre la déforestation)"
)

_EXPORT = [
    _doc("quittance_taxe_abattage_export", DEPENDS, "Si le bois est exporté hors du Gabon"),
    _doc(
        "permis_cites_export",
        DEPENDS,
        "Si l'essence exportée est protégée par la CITES"
        " (convention sur le commerce des espèces menacées)",
    ),
]
_WILDLIFE = [
    _doc("plan_protection_faune"),
    _doc("certificat_conformite_ppf", UNCONFIRMED, _STUDY_CERTIFICATE),
]
_IMPACT = (
    "Si vous êtes dans la zone tampon d'un parc ou d'une réserve, ou si vous implantez une usine"
)


_APPROVAL_ACTS = [
    _act(
        "Demander l'agrément au Ministre chargé des Eaux et Forêts et régler les frais d'étude",
        f"{APPROVAL} art. 4 et 9",
    ),
    _act("Réponse de l'administration dans les 3 mois", f"{LAW} art. 103"),
    _act("En cas de refus, recours dans le mois", f"{APPROVAL} art. 6"),
    _act("L'agrément est personnel : il ne peut pas être cédé", f"{APPROVAL} art. 7"),
]


def _setup(integrated: bool, title_type: str) -> dict:
    documents = [_doc("agrement_exploitation")]
    if integrated:
        documents += [
            _doc("agrement_transformation"),
            _doc("agrement_vente", DEPENDS, "Si vous vendez des produits transformés"),
        ]
    elif title_type != "PGG":
        documents.append(
            _doc(
                "agrement_transformation",
                DEPENDS,
                "Si vous déposez un plan d'industrialisation avec le plan d'aménagement :"
                " il s'appuie sur cet agrément",
            )
        )
    return _stage("etablir", "S'établir", documents, _APPROVAL_ACTS)


def _industry(integrated: bool, kind: str) -> list[dict]:
    """Impact study, then the industrialisation plan that rests on it (art. 226)."""
    documents = [
        _doc("etude_impact_environnemental", kind, None if kind == REQUIRED else _IMPACT),
        _doc("certificat_conformite_eie", UNCONFIRMED, _STUDY_CERTIFICATE),
        _doc("certificat_conformite_pi", kind, None if kind == REQUIRED else _OWN_PLAN),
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
                _act(
                    "Transmettre la carte des arbres : l'administration a 2 mois pour vérifier"
                    " l'inventaire et agréer le PAO",
                    f"{PLAN} art. 58 et 62",
                ),
                _act("Une assiette reste ouverte 3 ans au plus", f"{LAW} art. 48"),
                _act("Trois assiettes ouvertes au plus dans une UFA", f"{PLAN} art. 41"),
            ],
        ),
        _felling(),
    ]


_HAMMER = _doc(
    "enregistrement_marteau",
    REQUIRED,
    "Un marteau au moins par titulaire, enregistré au greffe et déposé auprès de l'administration",
)
_HAMMER_ACT = _act(
    "Marteau et code sur la souche, la culée et les grumes", f"{LAW} art. 127 et 128"
)
_PAINT_ACT = _act(
    "Pas de marteau : initiales et numéro du groupement à la peinture blanche à huile"
    " sur les billes, les souches et les culées",
    f"{PGG_RULES} art. 10 et 17",
)


def _felling(pgg: bool = False) -> dict:
    return _stage(
        "exploiter",
        "Abattre et tracer",
        [
            *([] if pgg else [_HAMMER]),
            _doc("carnet_abattage", REQUIRED, "Joignez l'extrait du carnet après chaque abattage"),
            _doc(
                "carnet_chantier_df10",
                REQUIRED,
                "Tenu par le groupement ou l'entreprise qui exploite, coté et paraphé par le service"
                " des Forêts, déposé en fin d'exploitation (arrêté 136/MEF art. 20 et 24)"
                if pgg
                else "Un carnet par assiette, coté et paraphé par l'Inspection Provinciale (art. 132)",
            ),
        ],
        [
            _act("Marquer les arbres à exploiter et à préserver", f"{LAW} art. 122"),
            _act("N'abattre qu'à partir du diamètre minimum (DME)", f"{LAW} art. 124"),
            _act(
                "Exception : un arbre encroué dans un autre peut être coupé sous ce minimum",
                f"{LAW} art. 125",
            ),
            _act(
                "Coupes permises pour les pistes, parcs à bois et campements :"
                " laisser les souches sur place pour le contrôle",
                f"{LAW} art. 126",
            ),
            _PAINT_ACT if pgg else _HAMMER_ACT,
            _act(
                "Enregistrer l'inventaire, l'abattage et le carnet de chantier dans le SNTBG,"
                " le système national de traçabilité",
                f"{SNTBG} art. 6",
            ),
            _act("Porter chaque fût au carnet avant la fin de la semaine", f"{LAW} art. 131"),
            _act("Déposer le carnet arrêté avant le 31 janvier", f"{LAW} art. 133"),
        ],
    )


def _taxes(documents: list[dict]) -> dict:
    return _stage(
        "payer",
        "Payer et rendre compte",
        documents,
        [
            _act(
                "Fournir chaque trimestre l'état de la production et des ventes de grumes",
                f"{LAW} art. 136",
            ),
            _act("Transmettre l'état annuel au plus tard le 31 mars", f"{LAW} art. 50 et 137"),
        ],
    )


_TITLE_TAXES = [_doc("quittance_taxe_superficie"), _doc("quittance_redevance_surveillance")]


def _sale(acts: list[dict] | None = None) -> dict:
    return _stage(
        "vendre",
        "Transporter, vendre, exporter",
        [_doc("bordereau_roulage"), _doc("specification"), *_EXPORT],
        [
            *(acts or []),
            _act(
                "Enregistrer le transport, le colisage et l'empotage dans le SNTBG",
                f"{SNTBG} art. 6",
            ),
        ],
    )


def _third_parties(with_agreement: bool) -> dict:
    follow_up = (
        [
            _doc(
                "pv_cgsp",
                REQUIRED,
                "Suit l'exécution du cahier des charges signé avec les communautés",
            )
        ]
        if with_agreement
        else []
    )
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


_TRANSFER = _doc(
    "contrat_transfert",
    DEPENDS,
    "Si le permis est cédé, transmis, transféré ou regroupé avec un autre",
)
_ANNUAL_PERMITS = [
    _doc("plan_annuel_operation"),
    _doc(
        "permis_annuel_operations",
        REQUIRED,
        "C'est l'« autorisation d'exploiter » de la loi, délivrée avec l'approbation du PAO"
        " une fois le plan d'aménagement agréé ; aussi appelée permis annuel d'opérations",
    ),
]
_SALE_OF_CUT = _doc(
    "certificat_vente_coupe", DEPENDS, "Si le bois est vendu sur pied (vente de coupe)"
)


def _cfad(integrated: bool) -> list[dict]:
    return [
        _setup(integrated, "CFAD"),
        _stage(
            "convention",
            "Explorer et signer la convention provisoire",
            [
                _doc(
                    "autorisation_exploration",
                    REQUIRED,
                    "Vous en êtes dispensé si le titre est attribué par adjudication",
                ),
                _doc("cpaet"),
                _doc(
                    "convention_provisoire",
                    UNCONFIRMED,
                    "Semble désigner le même acte que la CPAET, juste au-dessus :"
                    " demandez à l'administration avant de fournir les deux",
                ),
            ],
            [
                _act(
                    "Ouverte à toute personne physique ou morale : 50 000 à 200 000 ha par concession,"
                    " 600 000 ha au plus par titulaire",
                    f"{LAW} art. 97",
                ),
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
                _doc("attestation_conformite", UNCONFIRMED, _NO_TEXT),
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
            [
                _doc("plan_gestion"),
                *_WILDLIFE,
                _doc("cahier_charges_contractuelles_ccc"),
                _TRANSFER,
            ],
        ),
        *_harvest(
            [
                *_ANNUAL_PERMITS,
                _doc(
                    "certificat_annuel_assiette_coupe",
                    DEPENDS,
                    "Si le titre est encore sous convention provisoire",
                ),
                _SALE_OF_CUT,
            ]
        ),
        _taxes(_TITLE_TAXES),
        _sale(),
        _third_parties(True),
    ]


_OWN_PLAN = (
    "Si vous aménagez vous-même le permis ;"
    " s'il est intégré à une CFAD, c'est le plan de la CFAD qui s'applique"
)


def _pfa(integrated: bool) -> list[dict]:
    return [
        _setup(integrated, "PFA"),
        _stage(
            "titre",
            "Obtenir le permis",
            [],
            [
                _act("Réservé aux nationaux", f"{LAW} art. 96 et 99"),
                _act(
                    "15 000 ha au plus dans une CFAD, 50 000 ha si vous aménagez vous-même",
                    f"{LAW} art. 100",
                ),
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
                _TRANSFER,
            ],
        ),
        *_harvest([*_ANNUAL_PERMITS, _SALE_OF_CUT]),
        _taxes(_TITLE_TAXES),
        _sale(),
        _third_parties(True),
    ]


def _pgg(integrated: bool) -> list[dict]:
    by_trees = (
        "Le PGG porte sur des arbres, non sur une surface ; l'arrêté 136/MEF (art. 6 et 16) demande"
        " les charges forestières de la loi de finances : demandez si elle en fait partie"
    )
    return [
        _setup(integrated, "PGG"),
        *_plant_of_a_title(integrated),
        _stage(
            "titre",
            "Obtenir le permis",
            [
                _doc(
                    "plan_annuel_operation",
                    UNCONFIRMED,
                    "L'arrêté 136/MEF (art. 7 et 18) demande un « plan d'opérations » joint à la demande"
                    " et validé par l'administration : demandez si le PAO en tient lieu",
                )
            ],
            [
                _act(
                    "Vérifier auprès de la Direction Provinciale que l'attribution des PGG est"
                    " ouverte : les demandes sont reçues en janvier et février",
                    f"{PGG_RULES} art. 11",
                ),
                _act(
                    "Réservé aux personnes physiques de nationalité gabonaise qui résident sur place,"
                    " pour la transformation locale",
                    f"{LAW} art. 95 · {PGG_RULES} art. 3",
                ),
                _act("Se constituer en groupement d'au moins 5 membres", f"{PGG_RULES} art. 17"),
                _act(
                    "Un seul PGG par personne et par an, 50 arbres au plus, non cessible",
                    f"{PGG_RULES} art. 2 et 4",
                ),
                _act(
                    "Joindre la pièce d'identité, le certificat de résidence, la carte au 1/50 000,"
                    " la liste des arbres et l'accord avec une unité de transformation locale",
                    f"{PGG_RULES} art. 7",
                ),
                _act(
                    "Ne pas demander d'Afo, d'Andok, de Douka, de Moabi ni d'Ozigo",
                    f"{PGG_RULES} art. 8",
                ),
                _act(
                    "Payer les charges forestières dans les 7 jours qui suivent la réunion"
                    " de la Commission Provinciale",
                    f"{PGG_RULES} art. 6 et 16",
                ),
            ],
        ),
        _stage(
            "campagne",
            "Exploiter dans le délai du permis",
            [
                _doc(
                    "permis_annuel_operations",
                    UNCONFIRMED,
                    "L'arrêté 136/MEF n'en parle pas : demandez si le permis suffit pour couper",
                )
            ],
            [
                _act("Aucune coupe sans autorisation préalable", f"{LAW} art. 14"),
                _act("Permis valable 12 mois, sans prolongation", f"{PGG_RULES} art. 4"),
                _act(
                    "Reconductible une fois si les deux tiers des arbres n'ont pas pu être exploités",
                    f"{PGG_RULES} art. 23",
                ),
                _act(
                    "Si une entreprise exploite pour le groupement : elle dispose d'une unité de"
                    " transformation et signe avec lui un cahier de clauses contractuelles",
                    f"{PGG_RULES} art. 19",
                ),
            ],
        ),
        _felling(pgg=True),
        _taxes(
            [
                _doc("quittance_taxe_superficie", UNCONFIRMED, by_trees),
                _doc("quittance_redevance_surveillance", UNCONFIRMED, by_trees),
            ]
        ),
        _sale(
            [
                _act(
                    "Livrer les bois à une unité de transformation locale",
                    f"{PGG_RULES} art. 3 et 7",
                )
            ]
        ),
        _third_parties(False)
        | {
            "acts": [
                _act(
                    "Affecter les revenus d'abord aux projets d'intérêt collectif",
                    f"{PGG_RULES} art. 21",
                )
            ]
        },
    ]


def _community_forest() -> list[dict]:
    return [
        _stage(
            "creer",
            "Créer la forêt communautaire",
            [
                _doc("convention_provisoire_gestion_fc"),
                _doc("pv_materialisation_limites"),
                _doc("attestation_materialisation_limites", UNCONFIRMED, _NO_TEXT),
                _doc("certificat_materialisation_limites", UNCONFIRMED, _NO_TEXT),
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
            [
                _doc("plan_simple_gestion"),
                _doc("contrat_approvisionnement_fc"),
                _doc("convention_gestion_fc"),
                _doc(
                    "agrement_exploitation",
                    UNCONFIRMED,
                    "Le décret 0278 (art. 3) l'exige pour exploiter, sauf autorisation spéciale de"
                    " coupe : demandez s'il vaut pour une communauté qui exploite elle-même",
                ),
                *_WILDLIFE,
            ],
        ),
        _stage(
            "campagne",
            "Être autorisé à exploiter, chaque année",
            [
                _doc("attestation_expertise_inventaire", UNCONFIRMED, _NO_TEXT),
                _doc("certificat_conformite_inventaire", UNCONFIRMED, _NO_TEXT),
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
                _doc("agrement_vente", DEPENDS, "Si vous vendez des produits transformés"),
            ],
            _APPROVAL_ACTS,
        ),
        _stage("usine", "Implanter l'usine", _industry(True, REQUIRED)),
        _FROM_SUPPLIER,
        _stage(
            "transformer",
            "Transformer et rendre compte",
            [],
            [
                _act(
                    "Enregistrer la transformation et les stocks dans le SNTBG",
                    f"{SNTBG} art. 6",
                ),
                _act(
                    "Fournir chaque trimestre les données statistiques et comptables",
                    f"{LAW} art. 230",
                ),
            ],
        ),
        _stage("vendre", "Exporter", _EXPORT),
        _BUYER_EU,
    ]


def _trader() -> list[dict]:
    return [
        _stage("etablir", "S'établir", [_doc("agrement_vente")], _APPROVAL_ACTS),
        _FROM_SUPPLIER
        | {
            "acts": [
                _act(
                    "Acheter les produits transformés à des unités agréées et présenter le bordereau"
                    " de transport à toute réquisition",
                    f"{LAW} art. 229",
                ),
                *_FROM_SUPPLIER["acts"],
            ]
        },
        _stage(
            "vendre",
            "Exporter",
            _EXPORT,
            [
                _act(
                    "Organismes chargés de la commercialisation : établir chaque mois"
                    " les statistiques des produits exportés",
                    f"{LAW} art. 240",
                )
            ],
        ),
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
