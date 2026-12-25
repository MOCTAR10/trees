# Import d'inventaire en GeoJSON — guide pour l'entreprise et son prestataire SIG

> À transmettre au bureau d'études / fournisseur du logiciel d'inventaire forestier.
> Le GeoJSON est le standard ouvert **RFC 7946** : tous les logiciels SIG savent l'exporter.
> Si votre logiciel ne le propose pas, le même contenu en **Excel (.xlsx)** ou **CSV** est accepté
> (modèles téléchargeables dans l'application : *Importer un inventaire*).

## Format attendu

Un fichier `.geojson` contenant une **FeatureCollection** : **un point par arbre**.

```json
{
  "type": "FeatureCollection",
  "features": [{
    "type": "Feature",
    "geometry": { "type": "Point", "coordinates": [13.2145, -0.6912] },
    "properties": {
      "reference_aac": "AAC 2026-2",
      "numero_arbre": "412",
      "essence": "Okoumé",
      "diametre_cm": 87,
      "a_abattre": "oui"
    }
  }]
}
```

## Correspondance avec les 7 colonnes du modèle

| Colonne du modèle | GeoJSON |
|---|---|
| `latitude` / `longitude` | `geometry.coordinates` — **attention : l'ordre GeoJSON est [longitude, latitude]** |
| `reference_aac` | `properties.reference_aac` (référence de l'AAC au plan d'aménagement) |
| `numero_arbre` | `properties.numero_arbre` (n° peint ou plaque, **unique dans l'AAC**) |
| `essence` | `properties.essence` (nom commercial ou scientifique) |
| `diametre_cm` | `properties.diametre_cm` (diamètre à 1,30 m, en cm — nombre, virgule ou point décimal acceptés) |
| `a_abattre` | `properties.a_abattre` : `"oui"` / `"non"` (les booléens `true`/`false` sont aussi acceptés) — `"non"` = arbre à préserver, jamais abattable |
| `observations` | `properties.observations` (optionnel) |

Des alias de noms de propriétés sont reconnus (ex. `species`, `dbh_cm`, `abattre`, `lon`, `lat`).

## Règles à respecter avant l'envoi

- **Illimité d'AAC par fichier, une seule UFA** : un fichier peut contenir plusieurs AAC d'une même UFA ; chaque arbre doit porter sa `reference_aac`.
- **GPS obligatoire pour chaque arbre** (WGS84, degrés décimaux) : un point sans coordonnées est rejeté en ligne.
- **5 000 tiges au plus par fichier** — découpez en plusieurs fichiers si besoin.
- **Import tout-ou-rien** : si une seule ligne est en erreur, rien n'est importé. L'aperçu en ligne liste chaque ligne fautive (ligne, colonne, motif) et un **rapport d'erreurs téléchargeable** permet de corriger le fichier source avant renvoi.
- Encodage **UTF-8**, coordonnées en **degrés décimaux WGS84** (EPSG:4326), jamais en degrés-minutes-secondes ni en projection locale sans conversion.

## Ce qui est vérifié à l'import

Référence d'AAC connue et appartenant à l'UFA du fichier · numéro d'arbre unique dans l'AAC ·
position dans le polygone de l'AAC · diamètre supérieur au DME de l'UFA pour les tiges à abattre ·
essences réservées à inscrire « non » (art. 124) · essences CITES signalées en avertissement.

Après confirmation, chaque tige reçoit sa plaque QR (PDF par lot d'AAC à imprimer) et entre au
registre avec le statut *inventoriée*. Les agents terrain confirmeront chaque tige par scan avant la coupe.
