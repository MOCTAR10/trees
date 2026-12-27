"""Minimum exploitable diameters (DME, cm) fixed for the national territory.

Arrêté n° 000117/PR/MEFEPEPN of 1 March 2004 (loi 016/01 art. 124): article 3 lists the
species, article 4 sets 70 cm for every other timber species. The value fixed for a UFA
(``ufa_dme``) prevails (décret 689/2004 art. 38). A name that is not recognised as a tree
returns None: the check is skipped rather than made on a guess.

``SYNONYMS`` maps current botanical names to those written in the arrêté.
"""

import unicodedata

from app.core.species_data import resolve_species

DME_SOURCE_LIST = "Arrêté n° 000117/2004, art. 3"
DME_SOURCE_OTHER = "Arrêté n° 000117/2004, art. 4 (autres essences)"
OTHER_SPECIES_DME_CM = 70.0

#: Art. 4: logging « ne portera pas sur les arbres dépassant deux mètres de diamètre ».
#: Whether it covers every species is to be confirmed: a warning, never a refusal.
MAX_DIAMETER_CM = 200.0

_TABLE: dict[float, dict[str, tuple[str, ...]]] = {
    90.0: {
        "Douka / Makoré": ("Tieghemella africana", "Tieghemella heckelii"),
        "Kosipo": ("Entandrophragma candollei",),
        "Moabi": ("Baillonella toxisperma",),
        "Mukulungu": ("Autranella congolensis",),
        "Sapelli": ("Entandrophragma cylindricum",),
        "Sipo": ("Entandrophragma utile",),
        "Kévazingo / Bubinga": ("Guibourtia tessmannii", "Guibourtia pellegriniana"),
    },
    80.0: {
        "Acajou": ("Khaya ivorensis", "Khaya anthotheca"),
        "Agba / Tola": ("Gossweilerodendron balsamiferum",),
        "Aiélé": ("Canarium schweinfurthii",),
        "Azobé": ("Lophira alata",),
        "Bilinga": ("Nauclea diderrichii",),
        "Iroko": ("Milicia excelsa",),
        "Padouk": ("Pterocarpus soyauxii",),
        "Tiama": ("Entandrophragma angolense", "Entandrophragma congoense"),
    },
    70.0: {
        "Alen": ("Detarium macrocarpum",),
        "Alep": ("Desbordesia glaucescens",),
        "Alone / Kondroti": ("Rhodognaphalon brevicuspe",),
        "Andem Evine": ("Copaifera mildbraedii",),
        "Andoung": (
            "Monopetalanthus spp.",
            "Tetraberlinia polyphylla",
            "Toubaouate brevipaniculata",
        ),
        "Angueuk": ("Ongokea gore",),
        "Beli": ("Paraberlinia bifoliolata",),
        "Bomanga": ("Brachystegia zenkeri",),
        "Dabéma": ("Piptadeniastrum africanum",),
        "Dibétou": ("Lovoa trichilioides",),
        "Doussié": ("Afzelia bipindensis", "Afzelia pachyloba"),
        "Ebiara": ("Berlinia bracteosa",),
        "Ekaba": ("Tetraberlinia bifoliolata",),
        "Eyoum": ("Dialium spp.",),
        "Faro": ("Daniellia spp.",),
        "Gheombi": ("Sindoropsis letestui",),
        "Gombé": ("Didelotia africana", "Didelotia letouzeyi"),
        "Ilomba": ("Pycnanthus angolensis",),
        "Izombé": ("Testulea gabonensis",),
        "Kotibé": ("Nesogordonia spp.",),
        "Limba / Fraké": ("Terminalia superba",),
        "Longhi": ("Gambeya spp.",),
        "Movingui": ("Distemonanthus benthamianus",),
        "Okoumé": ("Aucoumea klaineana",),
        "Ovangkol": ("Guibourtia ehie",),
        "Ozigo": ("Dacryodes buettneri",),
        "Tali": ("Erythrophleum ivorense",),
        "Tchitola": ("Oxystigma oxyphyllum",),
        "Zingana": ("Microberlinia brazzavillensis",),
    },
    60.0: {
        "Afo / Ovoga": ("Poga oleosa",),
        "Bahia / Abura": ("Hallea ciliata",),
        "Bossé clair": ("Guarea cedrata",),
        "Ebiara Minkoul": ("Berlinia confusa", "Berlinia congolensis"),
        "Ekoune": ("Coelocaryon klainei",),
        "Igaganga": ("Dacryodes igaganga",),
        "Niangon": ("Heritiera densiflora",),
        "Niové": ("Staudtia spp.",),
        "Olon": ("Fagara heitzii",),
        "Onzabili": ("Antrocaryon klaineanum",),
        "Ossabel": ("Dacryodes normandii",),
        "Pau rosa": ("Swartzia fistuloides",),
        "Sorro": ("Scyphocephalium ochocoa",),
        "Wengé": ("Millettia laurentii",),
    },
    40.0: {"Ébène noir": ("Diospyros crassiflora",)},
}

SYNONYMS: dict[str, str] = {
    "Prioria balsamifera": "Gossweilerodendron balsamiferum",
    "Prioria oxyphylla": "Oxystigma oxyphyllum",
    "Bombax brevicuspe": "Rhodognaphalon brevicuspe",
    "Bikinia spp.": "Monopetalanthus spp.",
    "Aphanocalyx heitzii": "Monopetalanthus spp.",
    "Didelotia brevipaniculata": "Toubaouate brevipaniculata",
    "Julbernardia pellegriniana": "Paraberlinia bifoliolata",
    "Chrysophyllum spp.": "Gambeya spp.",
    "Mitragyna ciliata": "Hallea ciliata",
    "Mitragyna ledermannii": "Hallea ciliata",
    "Hallea ledermannii": "Hallea ciliata",
    "Fleroya ledermannii": "Hallea ciliata",
    "Leplaea cedrata": "Guarea cedrata",
    "Tarrietia densiflora": "Heritiera densiflora",
    "Zanthoxylum heitzii": "Fagara heitzii",
    "Bobgunnia fistuloides": "Swartzia fistuloides",
}

#: Dialium pachyphyllum is left out of the Eyoum entry by the arrêté.
_EXCLUDED = frozenset({"dialium pachyphyllum"})

OFFICIAL_DME_CM: dict[str, float] = {
    species: cm for cm, names in _TABLE.items() for group in names.values() for species in group
}
TRADE_NAMES: dict[str, str] = {
    species: name for names in _TABLE.values() for name, group in names.items() for species in group
}


def _plain(text: str) -> str:
    folded = unicodedata.normalize("NFKD", text.strip().lower())
    return "".join(c for c in folded if not unicodedata.combining(c))


_BY_NAME = {_plain(s): s for s in OFFICIAL_DME_CM} | {_plain(k): v for k, v in SYNONYMS.items()}
_BY_TRADE = {
    _plain(part): species
    for species, name in reversed(TRADE_NAMES.items())
    for part in (name, *name.split(" / "))
}


def _listed(name: str) -> str | None:
    key = _plain(name)
    if key in _EXCLUDED:
        return None
    words = key.split()
    genus = _BY_NAME.get(f"{words[0]} spp.") if len(words) > 1 else None
    return _BY_NAME.get(key) or _BY_TRADE.get(key) or genus


def species_key(name: str | None) -> str | None:
    """Name under which a species carries its DME: the arrêté's, else the registry's."""
    if not (name or "").strip():
        return None
    profile = resolve_species(name)
    scientific = profile.scientific_name if profile is not None else None
    return _listed(name) or (_listed(scientific) if scientific else None) or scientific


def dme_for(name: str | None) -> tuple[float | None, str | None]:
    """Administrative (dme_cm, source) of a species, or (None, None) when it is unknown."""
    key = species_key(name)
    if key is None:
        return None, None
    if key in OFFICIAL_DME_CM:
        return OFFICIAL_DME_CM[key], DME_SOURCE_LIST
    profile = resolve_species(key)
    if profile is None or profile.type != "arbre":
        return None, None
    return OTHER_SPECIES_DME_CM, DME_SOURCE_OTHER
