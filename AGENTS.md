# AGENTS.md

Guidance for automated agents working in this repository. Read it before
touching code — it tells you **what the project is**, **where it stands**, and
**how to continue it**.

- `README.md` — human-facing overview (quickstart, users, commands).
- `docs/GABON_WORKFLOW_ANALYSIS.md` — **the authoritative roadmap**. Its §5 is
  the gap analysis (legal domain → support → gap), §6 the domain model actually
  implemented, §7 the target Ministère/Entreprise workflow, §9 the slice plan,
  §10 the frozen decisions and open points. When in doubt, that document wins.
- This file — the map: architecture, current position, delivery workflow,
  conventions, gotchas, golden rules.

## 1. What this project is

**Foresterie Numérique** — a digital forestry and circular-economy valorization
engine for the Congo Basin (Gabon), aligned with **Loi 016/01 (code forestier)**
and **EUDR**. It covers measure → traceability → titles/authorizations → taxes →
certifications → anomalies/dashboard → environmental studies → EUDR diligence.

```
Expo app (React Native + TS)
        │  multipart images + GPS/depth, JSON APIs
        ▼
Node gateway (Express, :3000)      auth (bearer), API key, rate limit, proxy
        │
        ▼
FastAPI core (Python 3.13, :8000)  vision, allometrics, RAG, Geo, PDF
        │
        ▼
PostgreSQL 16 + PostGIS + pgvector (:5433)
```

| Service | Path | Stack |
| --- | --- | --- |
| Mobile app | `mobile/` | Expo SDK 57, React Native, TypeScript |
| API gateway | `backend-node/` | Node 22, Express, http-proxy-middleware |
| Scientific core | `backend-python/` | FastAPI, OpenCV, SAM 2.1 + Depth Anything V2 (transformers, Apache-2.0), RAG, Groq, Google Earth Engine |
| Database | `db/` | PostgreSQL 16, PostGIS, pgvector |

Three roles: `operator`, `company`, `admin`. The UI is **French**
only (`mobile/src/i18n/fr.ts`). There is **no navigation library**: `App.tsx`
routes with a `phase` state machine plus role checks; screens are mounted from
per-role containers (`CompanyScreen`, `AdminScreen`, …) that expose tabs.

## 2. Where we are (as of 25 Dec 2026)

> **Public again since 27 Dec 2026** on the new VPS (`https://foresterie-app.greenleaves.ga`, PILOTE demo data). `main` is the public
> version: `trees-autodeploy.timer` deploys it once its CI is green, and the owner agreed (27 Dec 2026) that **each finished and tested topic goes to `main` without asking again**, as long as the site only holds demo data. All work is done **on the VPS**, in
> `/var/www/trees-dev`, branch `dev` (end of §2); nothing is developed on a local PC.

The product is built as **vertical slices**: each slice ships a DB migration, the
backend, optionally an operational CLI under `tools/`, the mobile UI, and the
doc update — as separate logical commits. The full history lives in
`docs/GABON_WORKFLOW_ANALYSIS.md` **§9**.

**Slices 1–33 are DONE and pushed to `main` (CI green, including the workflow job); the control tower below is committed after them.** Migration `031_species_memory.sql`
(GBIF answers cached by area, identified species learned) shipped between Slices 29 and 30 without a slice number. GFW is live (key in `.env`, valid 1 year; Gabon layers imported into `gfw_features`).

| # | Domaine | Migration | Backend | Mobile | Docs §9 |
| --- | --- | --- | --- | --- | --- |
| 1 | Données gouvernance (organizations, profils, document_types, titres, UFA, AAC, autorisations, taxes, CCC, transport, certifications) | `009_gouvernance.sql` | — | — | pt 1 |
| 2 | API gouvernance + porte de conformité 2 niveaux | — | `/api/organizations`, `/documents`, `/titles`, `/taxes`, `/compliance` | — | pt 2 |
| 3 | Mobile Entreprise/Ministère (documents, titres, taxes) | — | — | `OrgDocuments`, `CompanyTitles`, `AdminDocuments`, `AdminTitles` | pt 3 |
| 4 | Traçabilité (DF10, transport) | `010_traceability.sql` | `/api/traceability`, `/api/transport` | `CompanyTraceability`, `ministry/TimberScreen` | pt 4 |
| 5 | Fiscalité, social (CCC/FDL), EUDR parcelle | `011_slice5.sql` | `/api/taxes`, `/api/community`, `/api/eudr` | `CompanyFiscal`, `AdminFiscal` | pt 5 |
| 6 | Autorisation d'exploiter (art. 14) | `012_slice6.sql` | `/api/titles/.../authorizations` | `AacAuthorizations` | pt 6 |
| 7 | Certifications tierces (FSC/PAFC…) | `013_slice7.sql` | `/api/certifications` | `Company/AdminCertifications` | pt 7 |
| 8 | Anomalies (9 familles) + dashboard Ministère | `014_slice8.sql` | `/api/anomalies`, `/api/dashboard` | `AdminAnomalies`, `AdminDashboard` | pt 8 |
| 9 | DME/UFA (art. 124) | `015_slice9.sql` | `/api/titles/units/{id}/dme` | `UfaDme` | pt 9 |
| 10 | Conventions provisoire/définitive + attestation | `016_slice10.sql` | `/api/titles/{id}/conventions` | `TitleConventions` | pt 10 |
| 11 | Études environnementales PPF/EIE + certificat | `017_slice11.sql` | `/api/titles/{id}/studies` | `TitleStudies` | pt 11 |
| 12 | EUDR — géolocalisation exacte par grume | `018_slice12.sql` | `/api/eudr/diligence/{id}/stems` | `EudrStems` | pt 12 |
| 13 | Entité légale : rattachement des comptes legacy | `019_slice13.sql` | `/api/organizations/orphans`, `/backfill` | `OrgBackfill` | pt 13 |
| 14 | Mesure de l'arbre : DBH fiabilisé (ruban/compas + photo), hauteur mesurée, carbone | `020_slice14.sql` | `/api/v1/process-scan` (champs mesure) | `CaptureScreen` (étape DBH, ruban/compas, hauteur), `ReportScreen` | pt 14 |
| 15 | Scanner IA (SAM 2.1, distance IA), grume liée par QR, clinomètre/niveau, carbone par AAC | `021_slice15.sql` | `/api/v1/capabilities`, `/api/dashboard` (carbone), `tools.export_trunk_dataset` | `Clinometer`, `CaptureScreen` (QR, niveau, auto), `AdminDashboard` | pt 15 |
| 16 | Espèce (flore régionale + re-classement Gabon), plaque QR « règle », contrôles GFW, Carte 2.0 | `022_slice16.sql` | `/api/map/*`, `tools.gfw_api_key`, `tools.import_gfw_layers`, `tools.import_gabon_context`, `tools.print_qr_plates` | `MapScreen`, `ForestChecksCard`, `ReportScreen` | pt 16 |
| 17 | Carte fluide (emprise + zoom, recherche, fiches), contrôles parc/concession à la déclaration, plaques par déclaration, capteur LiDAR/ARCore natif | — | `/api/map/layers?zoom&bbox`, `/api/map/search`, `/api/map/feature`, `/api/felling/declarations/{id}/plates.pdf` | `MapScreen`, `CompanyScreen`, `CaptureScreen`, `modules/depth-sensor` | pt 17 |
| 18 | DBH par bords confirmés par l'opérateur, calcul hors-ligne sur le téléphone ; IA lourde désactivée par défaut | `023_slice18.sql` | `/api/v1/process-scan` (`edge_left`, `edge_right`) | `EdgeAdjuster`, `utils/dbh.ts`, `CaptureScreen` | pt 18 |
| 19 | Accueil agent (prénom, activité, groupe), chantiers d'AAC (**retirés le 28 Dec 2026**, voir « No chantier ») et projets participatifs, scan libre ou pour un projet | `024_slice19.sql` | `/api/home/summary`, `/api/home/me`, `/api/projects` (join/accept/decline/invite/aac-options, `/{id}/chantier`), `/api/v1/process-scan` (`project_id`) | `HomeScreen`, `ChantierScreen`, `ProfileScreen`, `CaptureScreen`, `CreateProjectScreen`, `ProjectDetailScreen`, `AdminUsers`, `RoleHeader` (badge en ligne) | pt 19 |
| 20 | Espace Ministère (Tableau de bord, À traiter, Organisations, Menu), provinces, titre enregistré par le Ministère ; art. 14 bloquant à la déclaration | `025_slice20.sql` | `/api/admin/inbox(/items)`, `/api/admin/provinces`, `/api/organizations/directory`, `/{id}/sheet`, `/{id}/accounts`, `/api/titles/register`, `/api/titles/{id}/province`, `/api/felling/aac-options`, `tools.import_provinces` | `ministry/*` (MinistryHome, Inbox, Organisations, Organisation, Menu, Domain), `AdminDeclarations`, `DeclareScreen` (AAC), admin components restylés | pt 20 |
| 21 | Espace Ministère (étape B) : page de décision unique par dossier, contrôles terrain (**retirés le 28 Dec 2026**, voir « No field controls »), avertissements carnet non tenu / CITES sans permis | `026_slice21.sql` | `/api/admin/inbox/{type}/{id}` (+ `/decision`), `/api/controls` (`lookup`, création, liste), anomalie `controle_non_conforme` | `ministry/DecisionScreen`, `ministry/ControlsScreen` | pt 21 |
| 22 | Cycle de vie de la grume : AAC + détenteur à la déclaration, abattage / transformation par le détenteur, bordereau ⇒ transport, réception par le destinataire, écran Suivi des grumes | `027_slice22.sql` | `services/custody.py`, `GET /api/felling/trees/{code}`, `POST /api/felling/events`, `/api/transport/destinations`, `/api/transport/documents` (destinataire, réception) | `CustodyScreen`, `QrScanner`, `CompanyTraceability`, `HomeScreen` | pt 22 |
| 23 | Espace entreprise (À faire, décisions reçues, anomalies, PV), boussole des autorités (Ministère agissant, autorité compétente affichée), jeu pilote par l'API, suite de bout en bout | — | `/api/company/space`, `/api/admin/authorities`, `services/authorities.py`, `services/company_space.py`, `tools.seed_pilot`, `tools.pilot_client`, `tests_e2e/` | `CompanyHomeScreen`, `CompanyNav`, `ministry/AuthoritiesScreen`, `DecisionScreen` (bandeau) | pt 23 |
| 24 | Échéances légales (AAC 3 ans, état annuel 31 mars, autorisations, pièces), transmission de l'état annuel, PV de contrôle PDF | `028_slice24.sql` | `services/deadlines.py`, `/api/traceability/statements/file`, `/api/traceability/filings`, `/api/controls/{id}/pdf`, anomalies `aac_ouverture_depassee` / `etat_annuel_non_transmis` | `CompanyHomeScreen` (transmettre, PV), `ControlsScreen` (PV), `MinistryHomeScreen` (alertes) | pt 24 |
| 25 | Régression par rôle (100 % des points d'accès de chaque rôle), comptes créés par le Ministère rattachés (coopérative, employeur) | `029_slice25.sql` | `scripts/role_coverage.py`, `POST /api/organizations/{id}/accounts` | en-tête entreprise | pt 25 |
| 26 | Inventaire par scan, équipe gérée par l'entreprise, registre de transformation, suites des contrôles (**retirées le 28 Dec 2026**), limite de débit par session, affichage français | `030_slice26.sql` | `services/mill.py`, `/api/mill/*`, `/api/organizations/me/agents`, `/api/controls/{id}/followups`, `/api/controls/followups` (`/status`, `/contest`), file `followups`, `core/fr_format.py`, passerelle | `CompanyAgents`, `MillRegister`, `ministry/ControlFollowups`, `CompanyHomeScreen` (contester), `DeclareScreen` (inventaire), `ScreenAudit` | pt 26 |
| 27 | Application web du Ministère (même code, `react-native-web`), menu latéral bureau, carte Leaflet, PDF navigateur, hébergement `foresterie-app.greenleaves.ga` | — | — | `src/web/` (DesktopFrame, LeafletMaps, WebFieldNotice), `metro.config.js`, `pdf.ts` | pt 27 |
| 28 | Espace entreprise sur le système de design (plus de thème sombre imposé), menu latéral « Mon entreprise » sur le web bureau, connexion sans défilement, organisation affichée à la connexion | — | `/api/auth/check-email` (organisation) | `CompanyNav` (`hideGroups`), `CompanyScreen` (onglet piloté), `DesktopFrame` (`sections`), `LoginScreen` | pt 28 |
| 29 | Mises à jour OTA signées et auto-hébergées, appliquées par l'utilisateur (badge), icône du sceau | — | `/updates/manifest`, `/updates/assets` (`app/api/updates.py`, hors `/api`) | `utils/useAppUpdate.ts`, `RoleHeader` (badge), `app.json` (`updates`, `runtimeVersion`, icônes), `certs/certificate.pem` | pt 29 |
| 30 | Cohérence exploitation ↔ conformité : déclaration guidée par le titre de l'AAC, marquage par pied (QR scanné, n° peint, GPS), porte art. 14 étendue (AAC fermée, titre sans droit) et rejouée à l'abattage, pièces échues lues `expire`, quittance ⇒ échéance réglée ; barre supérieure et menu latéral web | — | `services/compliance.py` (`GATE_LABELS`, `DOC_STATUS_SQL`), `POST /api/felling/declarations`, `POST /api/felling/events`, `/api/taxes` | `DeclareScreen`, `web/DesktopFrame` (`useDesktopTopTabs`), `CompanyNav`, `CompanyScreen` | pt 30 |
| 31 | Inventaire d'exploitation importé d'un tableur (Excel / CSV) : modèle de 7 colonnes essentielles (référence d'AAC du plan d'aménagement, numéro, essence, position, diamètre, à abattre oui/non), aperçu ligne par ligne, import tout ou rien, arbres à préserver jamais déclarables, plaques du lot, historique sur la fiche organisation | `032_slice31.sql`, `033_inventory_simple.sql` | `core/inventory_model.py`, `services/inventory_import.py`, `/api/inventory/*`, `compliance.inventory_gate`, `kept_tree` | `InventoryImportScreen`, `CompanyScreen`, `CompanyTitles`, `DeclareScreen`, `ministry/OrganisationScreen` | pt 31 |
| 32 | Application web en mise en page de bureau : grilles de cartes, tableaux triables, volet latéral, dialogues centrés, graphiques SVG ; téléphone inchangé | — | — | `design/layout.tsx` (`CardGrid`, `SplitPane`, `DataTable`, `useDialog`), `design/charts.tsx` (`Donut`, `ColumnChart`), `InboxScreen`, `OrganisationsScreen`, `DecisionScreen`, `OrganisationScreen`, `CompanyHomeScreen`, `AdminUsers`, domaines | pt 32 |
| 33 | Espace coopérative — **retiré le 25 Dec 2026** (absent des textes forestiers) | `034_slice33.sql`, retrait `041_no_cooperative.sql` | — | — | pt 33, §10 décision 35 |

**Compliance control tower (Steps 3–4, 21–25 Dec 2026, no slice number)** — roadmap §9 items 28–29, migrations
`035_document_complement_status.sql` and `036_inventory_geojson.sql`:
- **Pieces**: an upload is `soumis` until the Ministry verifies it (`valide`, `rejete` or `complement`, reason mandatory
  for the last two); `proof_state` is derived at read time (`PROOF_STATE_SQL`). A new upload clears the verification and
  resets `created_at`, so the 30-day delay of the `piece_non_verifiee` anomaly restarts. The company reads the request
  and its reason in « Décisions reçues » (`outcome: complement`).
- **Before the cut**: a tree without GPS position is **refused** (decision of 21 Dec 2026).
- **Inventory import**: GeoJSON beside Excel / CSV, several AACs of **one** UFA in one file (`/api/inventory/preview`,
  `/import`, `/error-report`, `/template.geojson`), saved in one transaction (`db.transaction()`): all AACs or none.
  Guide for GIS providers: `docs/cartographie/IMPORT_GEOJSON_GUIDE.md`.
- **Verification of uploaded documents (25 Dec 2026)** — migration `037_proof_files.sql` (`proof_files`, view `v_document_owner`).
  **The app issues nothing**: administrations deliver their documents outside it, the company uploads them, the Ministry opens
  them and concludes « Conforme » / « Non conforme » / « Complément ». **No other administration gets a space** (they are not
  digitised nor interoperable yet): one Ministry app follows everything; never write « phase pilote » or « interface à venir ».
  Files (PDF, JPEG, PNG, 10 MB, type read from the content) are stored in PostgreSQL, so the nightly dump covers them:
  `services/proofs.py`, `/api/proofs/{record_type}/{id}` (document, authorization, pao, study, certification, title).
  `proofs.require_file` refuses (409) any favourable outcome without a file; a replaced file stays readable.
  Every type of `document_types` can be uploaded on the organisation, a title, a UFA or an AAC (`DocumentChooser`, `/api/documents/mine`).
  `ProofFiles` is the one component showing or attaching a file. Use `v_document_owner` to know whose document it is.
  Phone: a photo of the document; PDF from the web app (a PDF picker on the phone would need a new APK).
- **Linked documents (25 Dec 2026)** — migration `038_document_links.sql`: `document_links` (document → document it rests on,
  with the article; `title_types`, `optional`, `expired_ok` for provisional steps that end normally) and the view
  `v_compliance_piece` (every piece whichever table holds it). `services/links.py` resolves them, `LinkedDocuments` shows them on the
  decision page and on the company's documents. A link **warns, never blocks**. Add a link only with the text that creates it.
- **Conventions, attestation, annual permit (25 Dec 2026)** — migration `039_verified_acts.sql`: the Ministry types none of them.
  Verifying the uploaded `cpaet` / `convention_definitive` / `attestation_conformite` (or the community forest conventions) records
  the act in `title_conventions` (`document_id`) and moves the title (`services/conventions.py`: `check` before, `apply` after).
  A CFAD or FC never becomes `provisoire` / `actif` by a button; a PFA or PGG becomes `actif` when its grant is verified, with its number and date.
  A PAO « conforme » creates no permit: the company files the permit it received (`aac_authorizations`), the Ministry verifies it,
  and only then can the AAC be opened.
- **Certificate of a PPF / EIE study (25 Dec 2026)** — migration `040_study_certificates.sql` (`certificat_conformite_ppf`,
  `certificat_conformite_eie`, `environmental_studies.certificate_document_id`): uploaded by the company, recorded on the study when
  verified (`services/studies.py`), only for a study of that type already compliant; a refusal removes it from the study. The article
  creating this certificate has not been found: `legal_ref` repeats the text of the study, to be confirmed by the Ministry.
- **Legal sources checked 25 Dec 2026**: loi 016/01 as amended by ord. 6/2002, 11/2008, 8/2010 and the **loi organique 039/2023**
  (hunting and sanctions only: art. 163, 184, 207, 215, 258, 275). Art. 111, 113, 140 are repealed (tax receipt before the
  specification visa = art. 234). The 3-year opening of an AAC is décret 689/2004 art. 41. Community forests: arrêtés 018/2013 and
  0004/2020. Never cite the 2001 text alone. A new forest code was announced for 2026; no adopted text found: check again.
- **No cooperatives (25 Dec 2026)** — migration `041_no_cooperative.sql`: no forestry text names them, so the role, space, memberships,
  profile, 4 document types and residue reservation are gone (their tables stay, unused). Do not add them back without a text; a
  community uses the profile `foret_communautaire`. `/api/company/residues` is a read-only list.
- **Document compass (25 Dec 2026)** — `services/compass.py`, `GET /api/documents/compass`, `DocumentCompassScreen` (menu « Boussole
  documentaire »; company: Conformité → Boussole): the circuit per activity, per document and per administration. Order of steps in
  `CIRCUITS`, everything else read from `document_types` / `document_links`. It informs, never blocks. Word each step so nobody
  thinks the app issues a document (« Étape suivante, hors de l'application »). A new document type must enter a circuit (`tests_e2e/test_regression_12_compass.py`).
- **Texts first, nothing made up (26–27 Dec 2026)** — migrations `042_felling_documents.sql`, `043_sntbg_gateway.sql`. The app creates **no
  official number or document** (DF10 number, slip number, annual statement reference, SNTBG reference): it attaches the ones that exist;
  `df10_entry_no` stays empty. No text read creates a « déclaration d'abattage » document or an approval per declaration: the right to fell is
  the AAC authorization (art. 14, 121, 124; professional name **AME**), verified by the Ministry.
  Never add a generated reference or an official-looking PDF.
- **No felling declaration (27 Dec 2026)** — migrations `044_felling_live.sql`, `045_no_declaration.sql`: the step, its queue, register and
  endpoints are gone (tables `felling_declarations` / `declaration_lines` stay, unused). Do not add it back without a text.
- **Check before the cut** (by the tree number: no photo, no QR; never call it a « scan », which is the photo measurement): the agent picks the tree (`CustodyScreen`), the rules answer at once (`custody.felling_refusal`,
  `services/felling_rules.py`), then « Arbre coupé » (`abattu`). **Nothing to announce first** (the AAC authorization is the right to cut): the step « Je coupe cet arbre » is gone, do not add it back.
  **Scan advised, never required**: without a scan that measured the diameter the agent is warned and offered « Scanner l'arbre » (back to the tree afterwards); a tree cut without one is flagged « Coupé sans scan » (`unscanned`, flag `sans_scan`), not an anomaly. `tree_scans.scanned_at` (migration `047_scan_time.sql`) is the phone's time: always read `COALESCE(scanned_at, created_at)`. Works offline:
  `storage/fellings.ts` keeps the inventoried trees with their `felling_refusal`, and queues events with a one-time `client_key` and `happened_at`.
  A tree **already cut** below the DME, reserved or outside its AAC is recorded and raises a hard anomaly; a kept tree or an AAC without
  authorization is refused. The Ministry follows it in « Traçabilité du bois », filter « Aujourd'hui » (the live view and `/api/felling/live` are gone).
- **Optional photo before the cut (27 Dec 2026)** — migration `046_tree_photo.sql`: trunk with its number, live only (`LivePhoto`, no gallery), `POST /api/felling/events/{id}/photo`
  (JPEG, by the author of the `avant_coupe` event, one per event, never replaced; the same file sent again is accepted). Stored in `proof_files` (`tree_photo`, record = event), read by `/api/proofs/content/{id}`.
  It never blocks nor delays the record: `recordFelling` keeps the photo on the phone when it cannot be sent. The Ministry sees it in `TreeSheet`. The event `avant_coupe` only carries this photo (recorded as soon as it is taken). No text requires it.
- **Scan under the DME (27 Dec 2026)**: latest scan below the minimum while the inventory is above (`felling_rules.scan_doubt`) → `felling_warning` for the agent (also offline) and the
  WARNING anomaly `scan_sous_dme` for the Ministry. It never refuses the cut (margin of error), and the scan never replaces the inventory diameter. No threshold on any other gap.
- **Felling records**: the official one is made in the SNTBG (arrêté 001/2023 art. 6); its reference is kept here (`custody_events.sntbg_ref`, now or
  later by `PATCH /api/felling/trees/{code}/sntbg`). The carnet d'abattage (art. 49, proof type `aac_felling_log`, record = AAC) is refused
  before a tree is felled. Company side: `CompanyFelling` (one card per AAC).
- **No QR plates (27 Dec 2026)**: a tree is known by its **inventory number, marked on the trunk** (`tree_registry.painted_number`, unique within its
  AAC; UI: « Numéro de l'arbre », never « numéro peint »: Guide technique national 4.4.1 for the number, art. 122 for the marking only, art. 128 for the code after the cut; `numero_arbre` mandatory at import). `GET /api/felling/trees/nearby` proposes the nearest trees or finds a number or an
  SNTBG reference; `TreePicker` shows them (scan, custody; offline from `storage/fellings.ts`), and the agent **always confirms
  the number on the trunk** before the cut. A scan of an unknown number sends `tree_number` and enters the tree. Show `treeLabel()` (« n° 12 »),
  never the internal `tree_code`. The QR belongs to the SNTBG (arrêté 001/2023 art. 8, one per record): read optionally, never created.
  Slices 15–31 above mention the plates as they were: do not add them back. Metal plates with the SNTBG QR are an option to offer it.
- **Register of the wood (27 Dec 2026)**: « Traçabilité du bois » is `ministry/TimberScreen` (two tabs: Arbres, Volumes). One list only: each tree shows its latest movement (time, agent, late arrival), latest first, refreshed every 30 s;
  « Aujourd'hui » (`today=true`) adds to the other filters; flags `sans_scan` (« Coupés sans scan »), `sans_reference`, `a_preserver`: never « annoncé » nor « sans vérification », the Ministry finds them confusing. The register reads
  `services/timber_register.py` (`GET /api/admin/timber`, `/pdf`, `/{code}`): path inventorié → transformé, inventory diameter beside the scan's,
  SNTBG reference or « À compléter ». The server filters (200 rows) and sends `groups`, from which the screen counts each choice. No threshold on
  the gap between the two diameters: no text sets one. `AdminTraceability` is gone.
- **Traçabilité du bois, presentation (27 Dec 2026)**: the two tabs share the forest band. The register is a `RegisterPage` whose `band` is `WoodPath` (five steps in
  their order, each one a filter); `StageProgress` draws the step on each row; provinces on a row above the table (`strip`), the other filters in the side column
  (`FilterPanel`: whole under the band, its choices scroll inside the card when longer than the window; phone: behind « Filtrer »).
  Every register uses `FilterPanel` (one card, sections that fold, search beyond ten choices, dependent choices under their parent) and shows the filters
  in use as tags beside the title (`activeFilters`, `ActiveFilters`); « N résultats » replaces the title once filtered; filters always add up (never drop one silently), « Tout effacer » shows from two on. Several provinces can be chosen together (`toggle`, `provinces=GA-5,GA-6` on `/api/admin/timber`).
  Own icons: `design/WoodIcons.tsx` (stages of the wood) and `design/MinistryIcons.tsx` (side menu), drawn on the Lucide grid. `FilterRegister` is gone. The transformation rate shows its basis (« 4 sur 10 abattus »). Page tabs are slim, underlined in gold: `useDesktopTopTabs`, `SlimTabs` on the phone.
- **Transport**: `reference` is mandatory (official slip, typed or scanned). `TransportForm`: logs ready to leave are picked by number, one
  button attaches and confirms the departure.
- **Follow-up of the SNTBG (27 Dec 2026, replaces the gateway that sent records)**: Foresterie Numérique is the Ministry's **control tower**. It **sends nothing** to the SNTBG:
  no connector, no preparation, no simulation (do not add them back). `services/sntbg/modules.py` holds, for each of the nine modules, the rule, its article and the
  records followed; `gateway.py` counts them live, compares what is received and exposes them. The SNTBG **may** use our API with the key `SNTBG_INBOUND_KEY` (header `X-SNTBG-Key`,
  closed when empty): `GET /api/sntbg/records/{module}` (pages with `after` / `next`) and `POST /api/sntbg/inbound/{module}`. The Ministry reads `/api/sntbg` and `/modules/{module}`.
  Only « Abattage » and « Transport » must carry an SNTBG reference (`referenced`). Rows `sortant` of `sntbg_exchanges` are unused.
- **Matching**: every tree carries its **number and AAC** (Guide technique national 4.4.1); a received one is matched the same way, `tree_code` being only ours. A number without its AAC, or found
  twice, is an `ecart`, never guessed; a reference received never replaces ours.
- **Page « Suivi du SNTBG »** (`SntbgScreen`, `SntbgBridge`): kept simple. The band counts the **nine modules**, never the sum of the records: one tree is in several modules.
  All nine rank equally (arrêté 001/2023 art. 6, cited on each row; wish of the owner): never set apart those without data (« En attente du SNTBG »); the exchange is to be agreed for all of them.
  « Gestion des stocks » follows the logs felled or received and not yet transformed (products: SNTBG only). « Colisage » and « Empotage » show the lots they will be compared with (`lots`); `t.checks` lists what the Ministry will check on receipt: words only, no such comparison is coded before the real format is known. A tree of a module opens its `TreeSheet`. Say « suit », not « contrôle ». Four columns, the last one « Situation » in words, modules to look at first; a felling without an authorization of its AAC valid that day is `unlawful` (art. 14); the pill « Données simulées » with its explanation until the key is set; show « n° 12 »,
  never `record_key`. Say « référence fournie / manquante », not « au SNTBG »: a missing reference does not prove the record is absent there. **Voice**: Foresterie Numérique belongs to the Ministry, which has authority over the SNTBG. Name « Foresterie Numérique » or « le Ministère », never « nos dossiers » /
  « chez nous », and never justify the app in front of the SNTBG.
- **Ministry registers (26 Dec 2026)**: Titres, Documents légaux, Certifications, Comptes are now `ministry/*Screen` with
  `*_register.py` / `accounts.py` services; `AdminUsers`, `AdminTitles`, `AdminDocuments`, `AdminDeclarations`, `AdminCertifications` are gone.
- **Anomalies, Fiscalité (27 Dec 2026)** are registers too: `ministry/AnomaliesScreen`, `FiscalScreen` (tabs
  Taxes, Certificats, Communautés, Diligence EUDR). `AdminAnomalies` and `AdminFiscal` are gone. **A new register uses `RegisterPage`** (forest band, side
  filters, table, phone cards) and **`RecordSheet`** for one record: a row opens its file, the decisions are taken there, never in the list.
- **Map (27 Dec 2026)**: the Ministry sees the trees of the register, coloured by stage (`GET /api/admin/timber/positions`, 3 000 latest movements,
  `counts` over all of them); a tree opens `TreeSheet`.
  **Relief map of the browser (27 Dec 2026)**: `web/WebMaps.tsx` picks `GlMaps` (MapLibre, WebGL: relief, 3D, four looks in `glStyle.ts`) or falls back to `LeafletMaps` without a graphics card or on failure; the phone app is unchanged. `parts` draws the stages of a group as a ring. The worker is `public/maplibre-worker-<version>.js`: copy it again when `maplibre-gl` is upgraded (`ReliefMap.test.tsx` checks it). Every `easeTo` / `flyTo` takes `GROUND`, or the height stays frozen. Tiles: OpenFreeMap, Mapzen heights (AWS), Esri: no key, credits kept on screen. `glLevel()` is `light` without a graphics card: still the relief map, at a lower resolution.
  **Moving on the map (28 Dec 2026)**: kept simple, the user got lost when a press zoomed too much. One place at a time (`show` in `MapScreen`), one level per press: a group opens its province, then its AAC; **a tree never zooms** (`reveal` only slides it out from under its card); trees at the same place open a list. No press goes closer than `CLOSEST_SPAN`. « Retour » (`remember` / `goBack`) gives the previous view and card; `Trail` shows where one stands. Controls (`ViewDeck`): 3D, compass, + and − only; do not add the orbit, the dial or the relief slider back. The relief is drawn larger than life (`reliefAt`, more from afar): the height read under the pointer is the real one. Sea depths are flattened (`heights.ts`). What is clicked is worked out from the outlines (`inRing`), never from the drawn tiles, which may still be loading. `TreeStand` draws the trees in volume from zoom 13: a crown while standing, a stump and a log once felled; **drawings, not their measured shape**.
  **Rules checked by the audit of the map (28 Dec 2026)**: a tree is searched by its **number** (« 12 », « n° 12 ») and never shown by its `tree_code`; a company or an agent only finds the trees it owns or holds (`_trees_named`). Cards count the trees left by the filters (`stage`), like the map. An answer coming after another press is dropped (`turn`, `searchId`). The open tree always stands alone, never inside a group. Names of layers: `layerNames` (list) and `layerOne` (one place). The three maps (`GlMaps`, `LeafletMaps`, `leafletHtml` on the phone) take the same props (`tag`, `selected`) and moves (`reveal`, `camera`, `backTo`): a new one goes to all three. jest does not run the script of `leafletHtml`: load it in a browser after a change.
  **Layout and filters (28 Dec 2026, second pass)**: the side panel is gone, the map takes the whole width with three zones, one question each: top = where I am (search, `Trail` with the next step « Choisissez une province »),
  bottom = which trees (`FilterBar`), right = how the map looks (one button, `MapPanel` « Affichage de la carte »). Do not bring back a permanent panel, folded sections or on/off switches for the stages.
  The bar is the legend **and** the filter: a press on a stage keeps it, others add up, none chosen = all. Company, species and « à préserver » behind « Filtrer », applied at once, each count worked out from the other filters (`kept(tr, skip)`), closed by « Voir les N arbres ». **One search on the page** (the owner found three redundant): the top one also finds companies and species (a press filters), and looks among the choices while the filters are open (their panel stands right under it; on the phone it moves into the sheet).
  Company and species are two tabs of check lists (`ToggleList`): several add up, the order never moves, accents ignored, Enter takes the first.
  The stages stand under a heading « SNTBG · Étapes du bois » (wish of the owner; `SourceTag`, also in the filter panel): its note says they are **meant** to come from it; never word it as a live connection while `SNTBG_INBOUND_KEY` is unset.
  Filters in use are tags above the bar; no tree left in the view → « Les voir » / « Tout effacer » (`map-nothing`), the map never moves by itself. **Filters are never saved** from one visit to the next (a forgotten one hid trees); layers and base map are. Escape or a press on the map puts away what was opened last.
  **One press, one meaning (28 Dec 2026)**: marks never share their click area. **No project on the map**, neither pins nor layer (wish of the owner): they live in « Projets ». Do not add them back.
  A place opened with its card fills what the card and the bars leave (`BARS` in `GlMaps`, same paddings in `LeafletMaps`).
  **Layers of the map**: `LayerPanel`; a layer without data says « Aucune donnée ». Three base maps (« Satellite » carries the names: `hybrid`). GFW tiles must be the `dynamic` ones: `tcd_30` and `default` carry encoded values (blue and black on screen). Loss « depuis 2021 » = after the EUDR cut-off date.
  `web/GabonFrame.web.tsx` draws the provinces and veils the neighbouring countries (`GABON_AND_SEA`; keep the geoBoundaries credit).
  Groups pass their number as `badge` to our two maps (`WebMaps`, `leafletHtml`). Names go into tooltips as text, never as HTML.
- **Certificates are optional (27 Dec 2026)**: no text read makes FSC / PAFC / legality certification a condition to operate; the finance law ties the **area tax rate** to it (rates not confirmed: never compute them). They live in « Fiscalité » → « Certificats (facultatif) » (`FiscalScreen`, tab `certs`) and, for the company, in Finances (`cert`); no menu entry, no `DomainKey`. Never word them as required, and never as issued by the app or the Ministry.
- **No field controls (28 Dec 2026)** — migration `054_no_controls.sql`: the screen, `/api/controls`, the follow-ups (fine, seizure, contest), their queue and both anomalies are gone;
  `field_controls` and `control_followups` stay, empty and unused. The law gives the controls to the Ministry (loi 016/01 art. 15, 25, 122, 262 to 267) but its practice is unknown, and the SNTBG has its own
  module « Contrôle » (arrêté 001/2023 art. 6): « Suivi du SNTBG » shows it, with what is received only. Do not add a screen back before the Ministry says how it works (roadmap §10 point 26).
  The app writes no procès-verbal (art. 264). The Ministry attaches no file: `proofs.attach` refuses it (403). The API still returns `controls: []` for the phones not yet updated.
  Any document the Ministry must produce is produced outside the app. The diligence PDF is a follow-up sheet, not the EUDR declaration.
- **Taxes, communities, EUDR (27 Dec 2026)** — migration `049_verified_payments.sql`: the company uploads, the Ministry verifies, **nothing is computed**. A receipt (`tax_receipts`, reference, date and
  file required) is `a_verifier` until the Ministry concludes `paye` or `non_conforme` (reason mandatory; the due is open again: `receipt_id` NULL, `due_id` kept). Never compute a tax nor the « double droit » (art. 283 is only
  cited). A community agreement is `soumis` until its signed document is verified; no preset rate (art. 251). Queues `taxes` and `agreements`; the queue `eudr` is gone: a diligence is only followed, never validated. Forms: `ReceiptForm`, `AgreementForm`, `FileField`.
- **Anomalies and the texts (27 Dec 2026)**: annual statement = art. 50 and 137; `cites_sans_permis` only for a log on an export specification; mill outputs only above 100 % of what was received; a tree lodged in another one (« encroué »,
  art. 125, `tree_registry.lodged`, migration `050_lodged_tree.sql`) may be cut under the DME: the agent says so, no anomaly, seen in `TreeSheet`. Say « Grave », never « Bloquante ».
- **Compass checked against the law (27 Dec 2026)** — migration `051_document_issuers.sql`: the transport sheet is drawn up by the holder (art. 135). `authorities.compass` ends with `ENTREPRISES` (documents no administration delivers), so every
  document type appears on « Par administration ». `attestation_conformite` has no text found: keep it « à confirmer ».
- **Audit of every Ministry page against the texts (27 Dec 2026)** — migration `052_law_audit.sql`, findings and state in `docs/AUDIT_LOIS_MENU_MINISTERE.md`, one regression test per rule in `tests_e2e/test_regression_14_lois.py`:
  - **DME** = arrêté 117/2004 (`core/dme.py`, 70 cm for a species it does not name); a lower value for a UFA needs its source. Afo is *Poga oleosa*, Ozigo *Dacryodes buettneri*; the Essia is not reserved.
  - **The right to cut is judged on the day of the cut** (`compliance.authorization_gate(aac, org, on)`): authorization valid that day, AAC opened less than 3 years before (art. 48), provisional convention not ended (art. 109).
    « Notification de démarrage » is gone (no text asks for it): do not add it back.
  - **The app creates no date**: exploration, grant of a PFA / PGG, opening and closing of an AAC are copied from the document (`fields` of the decision page, `on` for an AAC); `verified_at` is the day of the verification.
  - `services/title_rules.py`: steps, areas and legal basis per type of title (PFA and PGG are granted at once, no convention). Three AACs open at most per UFA. Refusing a PAO needs a reason (art. 52).
  - A felled tree may be abandoned with its reason (art. 130). `transport_documents.is_export` alone makes a CITES permit due. `services/possibility.py` compares the volume of an AAC with its possibility (estimated: « à vérifier »).
  - Legal answer delays (PAO 2 months, plan de gestion 3 months) are shown, never applied automatically.
  - Open questions for the Ministry: roadmap §10 points 31 to 36.
- **No chantier (28 Dec 2026)** — migration `053_aac_team.sql` (`aac_agents`; `projects.kind` and `projects.aac_id` dropped): the « chantier » was a second object repeating
  the AAC (own status, own progress, several possible on one AAC) and no text creates it; do not add it back. The legal « carnet de chantier » (art. 130 to 133) stays.
  The company chooses the agents of its AAC on the card of « Abattage » (`CompanyFelling`, `PUT /api/aac/{id}/team`, no invitation to accept); the agent finds « Mes AAC » on the
  Accueil (`home/summary.aacs`) and the trees in `AacFieldScreen` (`GET /api/aac/{id}`). **The team gives no right and blocks nothing**: the right to cut is the authorization
  of the AAC. **One progress**: a tree is measured once any scan measured it (`services/aac_team.py`). A scan made in an AAC sends `aac_id`, used only when the AAC has no outline.
  Projects are only open field campaigns: never tie one to an AAC. The API still returns `kind: participatif` for the phones not yet updated.
- **Company space redone (29 Dec 2026)** — migration `055_required_pieces.sql` (view `v_required_piece`: the best piece per required code, wherever it was filed). Both spaces read
  `compliance.required_pieces`: never look for a required piece in `legal_documents` alone. `company_space.py` sends `summary`, `todo` (only what depends on the company), `waiting` (at the Ministry),
  `decisions` (refusals first, a refused file filed again is hidden) and `areas` (which tabs the activity needs: no « Usine » for a community). Next dues show within 60 days: a display window, not a legal delay.
  Screens: `CompanyLogs` (one register « Arbres et grumes », opens `CustodyScreen` with `askNumber embedded`; logs received have `own: false`, never abandoned by the receiver, absent from the PDF), `CompanyTransport`,
  `CompanyFiscal` (`view`: taxes, ccc, eudr), `DocumentForm` / `DocumentChooser` (one form to file a document), `StatementSheet` (the figures before transmitting). `OrgTaxes`, `CompanyTraceability`, `OtherDocuments` are gone.
  Rules: `tests_e2e/test_regression_16_company.py`. « Économie circulaire » is filled only when someone opens the « Plan de valorisation circulaire » of a scan report.
- **Second audit of the company space (29 Dec 2026)**: every action played in a browser. An authorization is filed with its reference, its validity dates and its file (`RequestForm` in `AacAuthorizations`; reference also required by the API), never on a closed AAC.
  Import of several AACs: `blockers` names the AAC that stops the file (closed, no right, several UFAs), the warnings of each AAC are kept, a reference matching several AACs is an error (`ambiguous_aac`), never guessed; the error report takes `aac_id`.
  The import screen accepts a dropped file and shows the rows to review in a table on desktop. An EUDR diligence takes the outline of an AAC (`aac_id`); an unreadable outline is a 422. The mill asks for a second press when more would leave than entered.
  `utils/refusedFile.ts` refuses a wrong file before the record is created (browser). Searches accept the commercial name without accents (`utils/text.normalize`). `dec()` separates the thousands.
- **Carbon checked (29 Dec 2026)**: one formula in use, Chave et al. 2014 Eq. 4 (measured diameter, height, wood density); the « Phase 2 » form is removed (65 to 80 % too much). The report says « Hauteur mesurée » or « Hauteur estimée », and repeats it beside the carbon when estimated
  (an estimated height tends to raise the carbon: no correction factor, one site only was compared). Figures of GFW are context (map of the year 2000), never added to the scans. `tools.import_gabon_context` keeps only the exports at 30 % canopy; tree cover 2000 by province is left out until such an export exists.
- **« Faune - EarthRanger » (29 Dec 2026)**: entry of the Ministry menu, last of « Pilotage » (`DesktopFrame` `earthRanger`, tile in `MenuScreen` on the phone), « Gestion de la faune » under its name, in the teal of EarthRanger with its emblem (`data/earthRanger.ts`, `EarthRangerMark`). It only opens our EarthRanger site in a new tab: own accounts, no data exchanged.
  Not embedded in a page: that site refuses frames (`X-Frame-Options`) and needs the whole screen. Its animals are invented: the phone tile says so. Companies and agents do not see it.
- **« Acteurs » audited (29 Dec 2026)** — migration `056_accounts.sql` (`users.last_login_at`, `password_changed_at`, one account per e-mail whatever its case). Rules in `services/accounts.py`, used wherever an account is opened or corrected; regression tests in `tests_e2e/test_regression_17_actors.py`.
  An agent or a manager is created **in its organisation** only (`POST /api/admin/users` opens Ministry accounts only); an account never becomes Ministry, nor the reverse. 8 characters at least everywhere. A change of password closes the sessions opened before.
  Everyone changes their own password in « Mon profil » (`POST /api/auth/password`, `PasswordCard`). A suspended account reads that it is suspended. The last sign-in is known since this date only: write « Aucune enregistrée », never « jamais connecté ».
  Organisations: `OrganisationForm` registers and corrects (`PATCH /api/organizations/{id}`); same NIF or registration number refused, same name too unless a number tells them apart; a new profile renews the pieces asked for, never company ↔ community.
  The directory, the sheet and « À traiter » count the same files (`files_pending`, `pending`): « À jour » means that nothing waits. The accounts and the files of the sheet open from there.
- **Who may hold which title (29 Dec 2026)** — migration `057_holder_rules.sql` (`organizations.is_national`, NULL = not given). Rules in `services/title_rules.py` (`check_holder`, `holder_refusal`, `holder_findings`), read at the request, the registration by the Ministry,
  the grant and the verification of a convention: a type of title outside `org_profiles.allowed_title_types` is **refused** (409), and a profile that does not permit the titles in progress too. PFA and PGG are refused to an organisation the Ministry recorded as not national (art. 95, 96, 99);
  not given = warning, never guessed. No text read defines a « national » company. A PGG goes to **natural persons** of Gabonese nationality only (arrêté 136/MEF of 10 Oct 2011 art. 3): always a warning, the app does not know whether a holder is a person. Screens offer `permittedTypes` (`utils/titleTypes.ts`).
  The professional approval covers the **trade** as well (décret 0278/PR/MEF of 4 Feb 2011 art. 2 and 3): the profile « Négoce / Export » rests on it.
  The bulk attachment of old accounts (`/orphans`, `/backfill`, `OrgBackfill`) is gone: it gave every account the profile « Exploitant forestier ». An account is linked one by one (`AccountSheet`).
- **Compass on the two orders (29 Dec 2026)** — migration `058_approval_issuer.sql` (the approval is delivered by the Minister). The PGG has its own circuit from arrêté 136/MEF of 2011: natural persons in a group of 5, 50 trees, 12 months, requests in January and February,
  no hammer but white paint (art. 17), area tax and surveillance fee « à confirmer » since it is granted by tree. Each « S'établir » step follows décret 0278 (Minister, fees, 3 months, appeal, personal). A profile only shows the titles it permits (`test_the_circuits_are_the_titles_the_profile_permits`).
- **« Mon compte » redone (29 Dec 2026)**: « Mon profil », « Glossaire & sigles », « À propos & FAQ » share `components/AccountPage.tsx` (`AccountBand`): three tabs of the top bar on desktop, the side menu stays; on the phone the last two open from the profile.
  `GET /api/auth/security` gives the person their own last sign-in and last change of password (since 29 Dec 2026 only: « Aucun changement enregistré », never « jamais »). `/api/auth/me` never sends them.
  `data/glossary.ts`: one word, what the letters stand for (`name`), one sentence, its text (`ref`; an article alone is one of loi 016/01). No word without a use in the app or a text; no « PV », no plate, no cooperative (`GlossaryScreen.test.tsx`). `data/about.ts`: `TEXTS` lists the texts the app applies: update it with any new rule.
  The Ministry is « Ministère des Eaux et Forêts » (since the government of 11 Oct 2026 the environment is another ministry); MEFME and MEFPECCHF are former names, still written on the texts. CCC = « Cahier des **Charges** Contractuelles ».
  `useDesktopTopTabs` and `useDesktopBleed` stack: a page that closes gives back the tabs and the width of the one still mounted under it.
- **« À propos »** presents the app as the control tower of the Ministry, which follows the SNTBG.

Latest verified suite counts (29 Dec 2026, dev server): **`pytest tests` 619** · **`tests_e2e` 315** · **`jest` 386 / 77 suites** · `ruff` and `tsc` clean · `tests_e2e`, role
coverage and the pilot story are gated by CI (workflow and Régression jobs).
Rule since 21 Oct 2026: only scans made « Scanner pour ce projet » count for a project (no attaching an old scan; `/attribute` removed).

### What is left (next candidates)

These are the §5 gap-table rows still **not** fully covered, plus the
"à brancher" integrations. Pick the next one **with the user**; do not start a
slice unprompted.

- **Multi-autorités** — **decided 25 Dec 2026: no**. One Ministry app, one `admin` role; the other
  administrations only appear as the issuer of a document (`services/authorities.py`, « Autorités compétentes »).
- **Done in Slice 31**: inventory of an AAC imported from a spreadsheet — a **proposal**; the Ministry may give its own
  model (§10 open point 21): change `app/core/inventory_model.py` only. The file is sent from the **web** app (no native
  file picker on the phone, so no new APK).
- **Done in Slice 30** (from the 19 Oct 2026 audit): declarations follow the AAC's title, felling re-checks
  art. 14, expired pieces read `expire`, receipts settle their dues; web top bar with the user on the right.
- **Done in Slice 26** (from the 15 Oct 2026 audit): inventory by scan, company-managed agent
  accounts, transformation register, control follow-ups, per-session rate limit.
- **Matérialisation des limites (forêt communautaire)** (row 216): the CAE
  authorization cycle is complete, but the FC boundary-materialization documents
  (`legal_documents`) are not wired.
- **“À brancher” items** (rows 208–212): DF10 administration
  visa, DGI electronic tax filing, automatic DGF statement transmission, CCC
  revenue split along the agreement.
- **Native depth (LiDAR / ARCore)** — deferred, Expo Go kept. Plan in
  `docs/GABON_WORKFLOW_ANALYSIS.md` §10 open point 13 (Expo Dev Build + a local
  `DepthProvider` module feeding the existing `opencv_depth` path).
- **Gabon trunk model** — export the tape-verified photos with
  `python -m tools.export_trunk_dataset` and train on an Apache/MIT stack
  (never re-add Ultralytics: AGPL-3.0).
- **Domain values to confirm with the métier** (§10 open points): `ASC`/`ACBSL`
  scope, authority model, offline signature/QR authenticity, APV/FLEGT,
  convention durations (3 y / 15 y), PPF/EIE validity, CPAET asked for the plan of a PFA (§10 open point 22), EUDR out-of-parcel
  tolerance. Where a duration/meaning is not enforced, the code **stores dates
  without imposing them** and the doc says **“à valider par le métier”** — keep
  that pattern.

### Live environment state

- Stack runs in Docker: `forestry_postgres`, `forestry_fastapi`, `forestry_gateway`.
  The API source is bind-mounted with `--reload`, so new endpoints are live once
  saved; the DB is at host port **5433**.
- Demo data since 25 Dec 2026: **PILOTE only** (`tools.seed_pilot --reset`, logins in §4). Its last stage `verification_pipeline`
  (`DOSSIERS`) files the documents of each organisation in the order of the texts, with the Ministry's conclusion; every submission
  carries a readable PDF marked « SPÉCIMEN » (`tools/specimen.py`). `tools.seed_demo` stays for CI: do not load it beside PILOTE
  (`--only-reset` removes it). Admin from `.env`: `admin@forestry.local` / `Admin12345`.
- A provisional step that ended normally (`document_links.expired_ok`) and was followed by the next document is **not** an expired
  piece: `links.FINISHED_STEP_SQL`, used by the anomalies, the dashboard and the alerts.

### Development server (since 27 Dec 2026)

`/var/www/trees-dev` on the new VPS, branch `dev`: own containers (`trees_dev_*`), volumes and `.env`, bound to 127.0.0.1, nothing
public (`deploy/dev/setup.sh`, `docker-compose.dev.yml`). Work goes to `dev`; `main` stays the public version. One folder per
app under `/var/www`. Unit tests 28 s, e2e under 90 s, jest about 1 min. GitHub does not run by itself on `dev`: `gh workflow run ci.yml --ref dev`
(and `regression.yml`). **Jenkins** is in `/var/www/jenkins` (`deploy/jenkins/setup.sh`), on 127.0.0.1:8080 only:
`ssh -L 8080:127.0.0.1:8080 root@<vps>`, password in `/etc/trees/jenkins.env`; run the script again with `PUBLISH=1` once
the domain points to the VPS. The former server and its keys are lost: new Android and OTA keys were created on 27 Dec 2026 in
`/etc/trees`, **to back up off the server**. The public version (`/var/www/trees`) and Jenkins are installed; its jobs follow `main` and publish only a green CI.
**Fast checks**: `trees_dev_test` is a permanent Node container with a warm cache — `docker exec trees_dev_test npx jest --ci <Screen>` (about 5 s) and
`docker exec trees_dev_test npx tsc --noEmit` (8 s). While working run only the tests of what changed; GitHub runs every suite at the end of a topic.

**Claude Code on the VPS** (`deploy/dev/claude.sh`, 27 Dec 2026): `ssh claude@<vps>` then `foresterie` opens the session in tmux, or comes back to it
(leave it running: `Ctrl+B` then `D`). The account has no root and no Docker rights and cannot read the public app, its `.env`, the backups or the signing keys.
Under that account `docker exec` is refused: use `sudo trees-dev` (`mobile`, `api`, `gateway`, `sql`, `browser`, `logs`, `restart`, `ps`), for example
`sudo trees-dev mobile npx tsc --noEmit`. Screenshots: `sudo trees-dev browser node shot.js http://localhost:8083 mef.dp2@pilote.ga Anomalies` → `~/shots/shot.png`.
The server pushes to GitHub by itself (deploy key): finished topic → `git push origin dev`, workflows green, then `git push origin dev:main`; never force.
The user works from the PC or from the VPS, as needed: both edit the same folder, so **never two sessions on it at once**.

## 3. Definition of done for a slice

Follow the vertical order so history stays bisectable; one commit per layer:

1. **DB** — `db/migrations/0NN_sliceNN.sql` (additive, `IF NOT EXISTS`), plus the
   mount in `docker-compose.yml`:
   `./db/migrations/0NN_sliceNN.sql:/docker-entrypoint-initdb.d/NN_slicename.sql:ro`.
2. **Backend** — `app/api/*.py` + `app/services/*.py` + `tests/test_*.py`.
3. **Tools** (if the slice needs an operator action) — `tools/*.py` CLI.
4. **Mobile** — types + helpers in `mobile/src/api/client.ts`, a component in
   `mobile/src/components/`, mount it in the owning screen, i18n keys in
   `mobile/src/i18n/fr.ts`, tests in `mobile/__tests__/*.test.tsx`.
5. **Docs** — update `docs/GABON_WORKFLOW_ANALYSIS.md`: the §5 row, §6 (new
   table/columns), §7.2, a §9 item with the real suite counts, and §10 if a
   decision/open point changes.

Then, before committing:

- Apply the migration to the **live** DB (init scripts only run on a fresh
  volume) and mount it in compose.
- Run the operational path against **real Postgres** (a smoke test): the fake-DB
  unit tests do not exercise SQL/PostGIS.
- Run the full gates: `ruff check` + `ruff format --check` + `pytest` (backend),
  `tsc --noEmit` + `jest` (mobile).
- After push, confirm the commit landed (`git ls-remote origin main`) and that CI
  is green (see §6). Do not push over an in-progress run.

## 4. Commands

Backend (`backend-python/`) — either inside the container or with the local venv
(`backend-python/.venv`):

```powershell
docker exec forestry_fastapi ruff check .
docker exec forestry_fastapi ruff format --check .
docker exec forestry_fastapi pytest tests -q
# or locally:  .\.venv\Scripts\python.exe -m pytest -q
```

Gateway (`backend-node/`):

```
npm test
node --check src/index.js
```

Mobile (`mobile/`):

```
npx tsc --noEmit
npx jest --ci
```

Pilot dataset and end-to-end suite (real Postgres, stack up):

```powershell
docker exec -w /app forestry_fastapi python -m tools.seed_pilot            # build "PILOTE" (skipped if present)
docker exec -w /app forestry_fastapi python -m tools.seed_pilot --reset    # rebuild
docker exec -w /app forestry_fastapi python -m pytest tests_e2e -q         # throw-away namespace, cleaned up
```

Pilot logins: `<alias>@pilote.ga` / `Pilote2026!` (e.g. `hob.dg`, `hob.agent1`, `sdl.dg`,
`cfn.dg`, `mas.chef`, inspectors `mef.dp2`, `mef.brigade`).

Full-stack smoke (stack must be up):

```
python backend-python/scripts/smoke_stack.py
```

Apply a migration to a running DB:

```powershell
Get-Content db/migrations/0NN_sliceNN.sql | docker exec -i forestry_postgres psql -U forestry -d forestry
```

The former server (`79.143.177.127`, alias `greenleaves`) is dead: the addresses below stay valid, on the new VPS.

Production (`https://greenleaves.ga`, server `79.143.177.127`, app in `/var/www/trees`):

```bash
ssh greenleaves /var/www/trees/deploy/deploy.sh   # pull main, rebuild, new migrations, restart
```

`deploy/server_setup.sh` (once, as root) installs Docker/nginx/certbot/ufw, clones the repo, generates the
production `.env` **on the server only** (secrets never committed nor pasted in a chat), sets up TLS and runs
`deploy.sh`. `docker-compose.prod.yml` keeps Postgres off the host ports and binds the API and the gateway to
127.0.0.1 (nginx is the only public entry, gateway with `REQUIRE_API_KEY=true`). Applied migrations are tracked
in `schema_migrations`; a new `0NN_*.sql` is applied by the next `deploy.sh`.
**Web app (Slice 27)**: `https://foresterie-app.greenleaves.ga` — the mobile code exported for the browser
(`npx expo export --platform web`). Web-only pieces live in `mobile/src/web/`: `DesktopFrame` (side menu at
≥ 1024 px, kept on decision/domain/organisation pages), `LeafletMaps` (`react-native-maps` is resolved to it for
the web by `metro.config.js` — keep its API in step when a screen uses a new map prop), `WebFieldNotice`
(agents are sent to the Android app). `deploy.sh` → `deploy/web/build.sh` rebuilds the site when
`mobile/` changed; nginx (`deploy/web/nginx-web.conf`) relays `/api` **adding the gateway key**, so the bundle is
built with `EXPO_PUBLIC_API_URL=` (relative) and no key. One-time host setup: `WEB_HOST=foresterie-app.greenleaves.ga
bash deploy/web/setup.sh`. Check it in a real browser (screens, map, a PDF), not only with jest.
**API documentation**: Swagger at `https://greenleaves.ga/api/docs` (ReDoc `/api/redoc`, schema
`/api/openapi.json`) — readable without the key; « Authorize » takes the gateway key (`ApiKey`) and the
token from `POST /api/auth/login` (`Bearer`).
**Android builds (Jenkins)**: `https://jenkins.greenleaves.ga`, two jobs, both **wait for the GitHub CI to be green**
on the commit (`deploy/jenkins/wait-ci.sh`; a superseded commit publishes nothing):
- `foresterie-ota` (`mobile/Jenkinsfile.ota`) — every change in `mobile/`: `expo export --platform android` →
  `/var/www/trees-updates/<runtimeVersion>/<UTC timestamp>` → phones get it via the « Mise à jour » badge (~4 min after CI);
- `foresterie-android` (`mobile/Jenkinsfile`) — only when the **native** part changes (`package*.json`, `app.json`,
  `modules/`, app icons, `certs/`) or by hand: `expo prebuild` → `gradlew assembleRelease` (arm64) → signed with
  `/etc/trees/android/release.keystore` → `https://greenleaves.ga/app/foresterie.apk`. No EAS queue. Jenkins has `cpu_shares: 128` (the app 1024) and hard caps (4 CPUs, 9 GB + 3 GB swap; arm64-only, 2 Gradle workers): a build
never slows the users' app. Setup once: `JENKINS_HOST=jenkins.greenleaves.ga bash deploy/jenkins/setup.sh`.
**Back up the signing keystore and its password** (`/etc/trees/`): losing them means phones cannot update the app.
**OTA updates (Slice 29)**: `expo-updates` against our own server (`https://greenleaves.ga/updates/manifest`,
`checkAutomatically: NEVER` — `useAppUpdate` checks, downloads silently, the user installs from the header badge).
Manifests are signed with `/etc/trees/updates/private-key.pem` (server only — **back it up**; the app embeds
`mobile/certs/certificate.pem`). Jenkins stage « Mise à jour (OTA) » publishes `expo export --platform android` to
`/var/www/trees-updates/<runtimeVersion>/<build>`. A native change (new module, permission, Expo upgrade) needs a
new APK **and a new `runtimeVersion`** in `app.json`, otherwise old installs would receive incompatible code.
**Continuous deployment**: the `trees-autodeploy.timer` (systemd, every minute once the unit is reinstalled as root, 5 min before) runs
`deploy/autodeploy.sh`, which deploys the newest commit of `main` **only once its « CI » workflow is green** (log `/var/log/trees-deploy.log`).
GitHub allows **60 anonymous API calls an hour for the whole server** (autodeploy, both Jenkins jobs, any session): never poll `api.github.com`,
read the public Actions page instead. A read-only token in `/etc/trees/github-token` lifts the limit for the deployment.
**Online presentation**: `https://greenleaves.ga/foresterie-app/presentation/` — static pages in `deploy/presentation/site/` (menu, search,
overview, zoom, PDF; see `deploy/presentation/README.md`), served by nginx through `deploy/nginx/trees-presentation.snippet`,
which `deploy.sh` installs and reloads. It is a public copy of the deck (pilot demo accounts and team phone numbers included, by decision):
re-render it when the deck changes.
**Ministry user guide**: `https://greenleaves.ga/foresterie-app/guide/` — static page in `deploy/guide/site/` (13 scenarios with
production captures, numbered markers, SNTBG positioning, A4 PDF; see `deploy/guide/README.md`), same nginx snippet. Re-capture it
when a Ministry screen changes (view only on production, no personal data in the captures).
**App incidents**: the apps report uncaught JS errors, slow starts (> 8 s) and slow catalogue builds
(> 2 s) to `POST /api/v1/client-log` (written to the API log, nothing stored). Read them with
`ssh greenleaves /var/www/trees/deploy/client-logs.sh [24h]`.
**Backups**: `trees-backup.timer` (systemd, nightly 02:30) runs `deploy/backup.sh` — `pg_dump -Fc` into
`/var/backups/trees` (mode 600, kept 14 days, log `/var/log/trees-backup.log`). Restore with
`pg_restore --clean -d forestry`. The copies live on the same server: an off-site copy is still to be set up.

## 5. Conventions

- **Python**: type hints, `async` handlers, `ruff` (version `0.16.10` in CI). No
  new runtime dependency without a strong reason; JWT/auth uses the stdlib.
- **DB access** goes through `app/services/db.py` (`fetch_one`, `fetch_all`,
  `execute`); close the pool in CLI tools (`finally: await db.close_pool()`).
  Tests monkeypatch these functions in-memory (see `tests/test_rbac.py`).
- **Slices are additive and idempotent** — never rewrite an existing migration;
  add the next number. `docker-compose.yml` mounts them in order.
- **Derived status at read time** is a recurring pattern (e.g. `du|en_retard|paye`,
  `expire`); prefer computing from dates/links over storing mutable state.
- **PDF** rendering lives in `services/pdf_report.py` (`render_*_pdf` + label
  maps); every Ministère-facing record has a PDF.
- **Gateway** is a proxy only; it does not implement user auth. Sessions are
  JWTs signed by FastAPI and validated by `app/core/deps.py`.
- **Mobile** has no navigation library; French strings live in `src/i18n/fr.ts`.
  Components are shared with a `mode="company"|"admin"` prop where the same
  record is viewed by both sides.
- **Design system** (`mobile/src/design/`): identity of the Ministère des Eaux
  et Forêts, taken from the uniform — olive (dominant, actions), forest green
  (header bands), gold (seal, insignia, active marks; never large areas), white.
  `tokens.ts` (light/dark palettes, all pairs WCAG AA), `ThemeProvider.tsx`
  (`useTheme`, `makeStyles`), `ui.tsx` (Txt, Button, Card, Pill, Stat, KeyValue,
  ScreenHeader, Segmented, EmptyState, RankStripes), `format.ts` (French decimal
  comma). Fonts: Barlow Semi Condensed (titles, figures) + Atkinson Hyperlegible
  (body), loaded by `fonts.ts`. The operator space follows the phone's
  light/dark setting; the camera screen is always dark. The Ministry and company
  spaces follow the device theme (Slice 28); the legacy
  `src/theme.ts` remains only in a few utility screens. On phones (< 430 px) the header wraps the
  ministry name, puts the name/organisation on its own line and shows icon-only actions. A
  « Glossaire & sigles » screen (`GlossaryScreen`, data in `src/data/glossary.ts`) opens from the
  profile for every role.
  Header rank stripes: Ministry 2, company 1,
  field agent 0. **Desktop web (Slice 32)**: a new list or sheet uses `design/layout.tsx` — `CardGrid` for card lists, `DataTable` for tabular lists (desktop only; keep the phone rendering beside it), `SplitPane` for a side panel, `useDialog()` on every bottom-sheet `Modal` — and charts come from `design/charts.tsx` (react-native-svg; no chart library needing a native module, which would force a new APK). Each primitive renders the old single column on phones, so phone tests stay valid; desktop paths are tested by mocking `useDesktop` (`__tests__/ResponsiveLayout.test.tsx`). Reference mockups: `docs/design/maquette_design_v1.html`
  (operator) and `docs/design/maquette_admin_v2.html` (Ministry). 
- **Ministry dashboard** (`MinistryHomeScreen`): full-width forest band (`useDesktopBleed`) with the national summary and the map of
  titled area per province — `components/gabon/GabonMap.web.tsx` (Three.js, web only, loaded on demand, draws only when something
  moves) over `GabonFlatMap` (SVG: phone app, loading, no WebGL). Outlines in `src/data/gabonProvinces.ts` (geoBoundaries,
  CC BY-SA 3.0: keep the credit on screen). Keep `three` out of native files. `ProvinceMap` switches the figure
  (area, AAC, organisations — `/api/admin/provinces`; only granted titles count as area). « Pièces en
  règle » = valid and not expired over every required piece. Side menu counters: `web/useInboxBadges.ts`.
  **Accueil redone (28 Dec 2026)**, three questions in order: where we stand (band), « À faire » (eight queues beside the six points watched), then « Filière bois »
  (`HomeWood`: `HomePath`, `HomeActivity`) and « Conformité, recettes et territoire ». `GET /api/dashboard` returns `activity`: the last 12 months by the **real date of each act**
  (Gabon time); the period of the band (« Ce mois · Cette année · Depuis le début ») is summed from it on the screen. `HomeActivity` is three aligned strips on one scale, in one colour:
  green, gold and blue lines cannot be told apart by a colour-blind reader. Each alert opens **exactly the files it counts** (`DomainFilter` in `shared.ts`, `answer_soon` for the inbox): a new alert needs its filter.
  A draft slip is not a transport, only certificates in force count, `titles.surface_ha` is the granted area only. Certificates, carbon by AAC and the social figures left the page: they are in « Fiscalité » and in the PDF report.
  The stage `calendar` of `tools.seed_pilot` spreads the pilot acts over six months.
  National rates (`Rate` in `DashboardPanels`): one register, each column with its article, its dial and how it is worked out.
  Recovery is measured in **amounts** (settled / due), transformation (on `HomePath`) in number of logs over the whole registry, no legal target shown
  (art. 227 as amended sets none); valid pieces without a document are counted in the footnote. Never show a rate without its basis.
  Side menu (`MENU_GROUPS`): Accueil, À traiter, Carte, then Acteurs / Titres et conformité / Filière bois - SNTBG / Contrôle et fiscalité —
  one entry per screen, never two entries for the same one; profile opens from the header, the PDF report from the Accueil.
  Rules of the page: one figure in one place; one-line labels; fixed registers on desktop (eight queues, six points
  watched, zeros shown; provinces without title nor organisation are folded into one line) so the layout never moves with the data: a card shows a capped list and scrolls inside itself
  (`BarList steady`), proportions are drawn on the rule under each row, statuses as a slim band (`StatusBlock`). « À traiter » counts files to decide (`pendingFiles`), not anomalies.
- **Ministry space** (`mobile/src/screens/ministry/`): bottom bar Tableau de bord ·
  À traiter · Carte · Organisations · Menu (`ADMIN_TABS`). Every pending file shows
  its competent authority and province (display only — a single `admin` role still
  decides). Provinces: `admin_areas` from `tools.import_provinces` (run it once on
  a fresh volume; it reads the bundled `data/gabon_adm1_geoboundaries.geojson`,
  CC BY-SA 3.0 — `--download` refreshes from geoBoundaries); title province = `v_title_province` (manual, else geometry).
  Workflow coverage vs the Ministry guide: `docs/AUDIT_WORKFLOW_MINISTERE.md`.
  End-to-end audit by role and log lifecycle (open defects, priorities): `docs/AUDIT_PARCOURS_COMPLET.md`.
  **À traiter redone (28 Dec 2026)**: ordered and coloured by the **law only** (`dueOf`, `workOrder`): answers owed by a text first (art. 44, 52), then the oldest; red = legal deadline near or past.
  Do not bring back a threshold of ours (the former « 7 jours »). « Sans province » counts the files no title places. One search (company, reference, title). No cap on the list.
  `GET /api/admin/inbox/items?points=true` adds what the checks found; asked second, so the list shows at once. `DecisionFlow` goes from file to file in the order shown, reads the next one ahead and
  goes back to the list with its filters (`InboxView`, kept in `App.tsx`, cleared by a tab change). A result is **chosen, then confirmed**, on the phone too; once recorded the button stays locked.
  A missing expiry date is flagged only for a type that expires (`validity_months`, CITES permit). The same tax filed as a document and as a receipt: `related` links both, never merged.
  Tapping a pending file opens `DecisionScreen` (one page for every queue, served by
  `services/decisions.py`); decisions **delegate** to each domain's existing endpoint —
  add new rules there, never in `decisions.py`.
- **Scanner** (`CaptureScreen` + `utils/scanFlow.ts`): one guided flow, no
  full/quick modes — Arbre → Écorce → Feuilles → Diamètre → Vérifier, auto-advance
  after each photo, optional extra views (flower, fruit…) from the review. The tree
  is picked with `TreePicker`. Distance comes from the depth sensor
  (auto at the DBH shot) or a one-tap preset; tape/caliper is a secondary option.
  Edges are sent only after the operator taps « Valider le diamètre ».
  The DBH step explains 1,30 m (« Pourquoi 1,30 m ? »); zoom only on leaf /
  flower / fruit (DBH views keep their geometry); Android back is handled.
  **Live capture only**: gallery import was removed on purpose (EUDR /
  Ministry record — photo, GPS and time from the same moment at the tree;
  roadmap §10 decision 16). Do not re-add an import path to the official scan.
  The Groq narrative is labelled as AI-written and indicative in the report.
  A free scan offers an « Arbre | Plante » switch: `PlantScanScreen` is **recognition only**
  (1–5 live photos tagged leaf/flower/fruit/bark/whole → `POST /api/v1/identify-plant`, Pl@ntNet
  re-ranked for Gabon); nothing is written to the registry. Scans for an AAC / a project stay tree-only.

## 6. CI, push, verification

`.github/workflows/ci.yml` runs five jobs — **backend**, **gateway**, **mobile**,
**stack smoke** and **workflow** — and gates on `CI · success`. The **workflow** job
is the whole-workflow regression on a fresh PostgreSQL/PostGIS volume: every
migration, the bundled provinces, `tools.seed_demo` twice (idempotency),
`tools.seed_pilot` built then rebuilt after `--reset` (330 API steps, forbidden steps
must be refused) and `pytest tests_e2e`. A change to a workflow rule must keep the
pilot story and `tests_e2e/` in step, or this job fails.

`.github/workflows/regression.yml` (**Régression**: on push to `main`, nightly at
02:00 UTC, and on demand) boots the **full stack with the gateway and the API key
enforced**, then runs the pilot story and the whole `tests_e2e/` suite **over HTTP
through the gateway**: the end-to-end workflow tests plus the detailed regression suite
`tests_e2e/test_regression_0*.py` — one test per workflow rule, its French docstring
being the rule. It publishes a job summary (rule-by-rule checklist and every expected
refusal) built by `scripts/regression_summary.py`, and uploads JUnit, step logs and
service logs as the `regression-reports` artifact. A new workflow rule = a new
regression test with a one-line French docstring.
**Every role is held to 100 % coverage**: `scripts/role_coverage.py --role
admin|company|operator` lists every endpoint open to the role and fails the
Régression job if one is not exercised by an account of that role (pilot aliases:
`admin`/`mef.*`, `*.dg`/`*.chef`, `*.agent*`, `*.pres`); it also maps each screen of the
role to its endpoints. A new endpoint needs a test in `tests_e2e/test_admin_0*.py`,
`test_company_0*.py` or `test_agent_0*.py`; keep
`set -o pipefail` in front of any `… | tee` gate (see `docs/AUDIT_REGRESSION_ROLES.md`). `concurrency.cancel-in-progress`
cancels superseded runs, so **wait for the previous run to finish before
pushing**.

Verify a push landed (PowerShell: `git push` prints a red error line even on
success — trust `ls-remote`, not the exit code):

```powershell
git ls-remote origin main
git rev-parse HEAD
```

Check CI for a commit via the public API:

```
https://api.github.com/repos/MOCTAR10/trees/actions/runs?head_sha=<full-sha>
```

## 7. Gotchas

- `db/` migrations are Docker init scripts and **only apply to a fresh volume**.
  Apply to a live DB manually (see §4).
- The `.env` is at the repo root; `DATABASE_URL` uses host port **5433**. Changing
  `.env` requires recreating the container (`docker compose up -d api`); a plain
  restart does not reload `env_file`.
- `ruff` is installed by CI, not in `requirements.txt`. In a running container
  install it ad hoc with `docker exec forestry_fastapi pip install -q "ruff==0.16.10"`
  (lost on container recreation).
- PostGIS/SQL is **not** covered by the fake-DB unit tests — always smoke the new
  queries on real Postgres.
- `mobile/__tests__/ScreenAudit.test.tsx` replays recorded pilot responses
  (`__tests__/fixtures/screen-audit.json`). After changing a screen or the pilot story, re-record against the
  live stack (pilot built): `AUDIT_RECORD=1 npx jest __tests__/ScreenAudit.test.tsx` (on the VPS: `sudo trees-dev mobile env AUDIT_RECORD=1 AUDIT_API=http://localhost:18000 npx jest --ci ScreenAudit`; port 8000 is not the dev API). Never run two jest
  processes at once — they share the transform cache and produce false crashes.
- `tree_registry.inventory_destination` = `preserver` (Slice 31 import, « a_abattre : non »; `avenir | reserve | semencier`
  from the first model are treated alike) marks a tree to **preserve**: felling it is refused. NULL (scan inventory) stays fellable. Imported stems always get
  a generated code `GA-I<import>-<n>`; the file's `numero_arbre` goes to `painted_number` (unique within the AAC).
- A tree number unknown in the AAC, sent with a scan by a field user, **creates** a registry row (`inventorie`).
- `mobile/__tests__/CaptureScreen.test.tsx`, `OrgDocuments.test.tsx` and `ScreenAudit.test.tsx` can
  fail under full parallel `jest` on a loaded machine; they pass on re-run
  / in isolation. Unrelated to feature work.
- Map layers must stay viewport + zoom bounded (`/api/map/layers?zoom&bbox`):
  the full Gabon GFW layers are ~65 000 vertices (7.5 MB) unsimplified.
- **Maps**: `react-native-maps` is never used natively (its Android build needs a Google Maps key). `metro.config.js` resolves it to
  `src/native/WebViewMaps.tsx` (Leaflet in `react-native-webview`, same API) on the phone and to `src/web/WebMaps.tsx` on the web (MapLibre, Leaflet as a fallback).
  A native change needs a new APK **and** a new `runtimeVersion` (now `0.3.0`: new signing keys since the former server was lost, phones holding 0.2.0 must uninstall it first).
- *Activités / Mes scans* is local storage (`storage/history`); with nothing stored it shows three labelled demo scans
  (`src/data/demoScans.ts`, pilot trees `GA-PILOTE-0004/0006/0016`) whose report loads the real custody trail (`TreeTrailCard`).
- `mobile/modules/depth-sensor` is native (Swift/Kotlin) and only compiles in
  an Expo **Development Build** (`npx expo install expo-dev-client`,
  `npx expo run:android` / `eas build --profile development`); Expo Go simply
  reports it unavailable. Do not add `expo-dev-client` casually: it changes
  `expo start` for everyone (use `--go` to keep Expo Go).
- On Windows/Docker Desktop the API's `--reload` can lag or miss a save on the
  bind mount. If a live check still shows old behaviour, run
  `docker restart forestry_fastapi` before concluding the fix failed.
- `tree_scans.dbh_method` has a CHECK constraint: a new DBH method value must be
  added there (migration) or the scan insert fails — and v1 only **logs** that
  failure (the report is still returned), so watch the API logs.
- DBH design choice: the operator confirms the trunk edges and the phone computes
  DBH offline (`mobile/src/utils/dbh.ts` mirrors `core/geometry.diameter_from_edges_cm`;
  keep the two in sync). Heavy AI stays **off by default**.
- Scanner AI (`AI_MODELS_ENABLED=true`, optional) needs **≥ 3 GB** for the API container
  (`AI_MIN_MEMORY_MB`); below that it disables itself and logs why. Docker
  Desktop defaults can be lower (1.8 GB here): raise it in Docker Desktop →
  Settings → Resources. First load downloads ~250 MB into `forestry_hf_cache`
  and warms up in the background (~2–3 min on CPU).
- SAM 2.1's image processor needs **`torchvision`** (pinned next to `torch`, CPU wheels, matching release:
  torch 2.14 ↔ torchvision 0.29). Without it segmentation silently falls back to OpenCV (`dbh_method`
  `opencv_edge_profile`, log « SAM trunk segmentation skipped »). Production runs with `AI_MODELS_ENABLED=true`.
- Tests force `AI_MODELS_ENABLED=false`, empty `GFW_API_KEY`, and reset the soil/GEE/GFW caches
  (`tests/conftest.py`); never let a test load real models.
- GFW: create the key with `python -m tools.gfw_api_key` in **your own
  terminal** (masked password; it writes `.env`), never through a chat.
  Public GFW raster tiles need no key; queries and vector downloads do.
- Never let an upstream error message reach the logs verbatim when the request
  URL carries a key (Pl@ntNet passes `api-key` as a query parameter).
- IUCN enrichment is blocked until `IUCN_API_TOKEN` is provided.
- The gateway rate limit counts **per signed-in session** (`RATE_LIMIT_MAX`, default 120/min, keyed by a hash
  of the bearer token), with a cap **per IP** (`RATE_LIMIT_IP_MAX`, 1200/min — an office behind one NAT) and a
  strict limit on **sign-in** (`RATE_LIMIT_AUTH_MAX`, 30/min/IP). Behind a reverse proxy set `TRUST_PROXY` (hop
  count) or every user shares the proxy's IP. The regression workflow raises all three for the pilot story.
- Never run two `tests_e2e` processes at once on a 2 GB Docker: each loads the embedding model and the container swaps for minutes.
- Rehearse `tests_e2e` locally **as CI runs it**: external keys emptied
  (`docker exec -e GFW_API_KEY= -e GROQ_API_KEY= -e PLANTNET_API_KEY= -e AI_MODELS_ENABLED=false …`).
  With the live `.env` keys, external services answer and a test can pass locally yet
  fail on GitHub (e.g. `/api/map/point-check` is 503 without a GFW key — by design).
- **Pl@ntNet is asked once, 10 s at most** (`plantnet.TIMEOUT_S`); without an answer the scan is recorded without a suggested species. It took 30 s three times: each scan waited 91 s when the service was silent, and the GitHub suites 20 minutes (29 Dec 2026).
  **Groq**: 15 s for the text of a scan (asked before the scan is recorded), 20 s for a circular plan, retries included (`groq_llm.TEXT_TIMEOUT_S`, `PLAN_TIMEOUT_S`); it could take over 4 minutes, more than the phone waits (150 s for a scan, 25 s for a plan).
  The workflow and Régression jobs empty `PLANTNET_API_KEY` and `GROQ_API_KEY`: the example values of `.env.example` count as keys.
- The workflow and Régression jobs set `HF_HUB_OFFLINE=1`: the first scan loads the embedding model, and a slow Hugging Face blocked the
  end-to-end suite for minutes (28 Dec 2026). Scans work without it (no indexed texts in their report).
- Accounts created by the Ministry from an organisation sheet
  (`POST /api/organizations/{id}/accounts`) get the legacy links many screens still use:
  an `operator` gets `company_id` = the organisation's company account (agents created
  first are linked when the manager is created).
  New code should scope by `organization_id`, not by these legacy links.
- Authority model: the Ministère des Eaux et Forêts (`admin`) verifies every file; each one carries
  `acting_authority` + `competent_codes` + `competence_note` from `services/authorities.py`. Keep that on any
  new Ministry action. « Boussole documentaire → Par administration » lists, per administration, the documents it delivers and their legal basis.
- `Pilot.call` (`tools/pilot_client.py`) uploads a sample PDF after each submission, as the app does; pass `proof=False`
  to test a submission without its document. Unit tests skip the file rule unless marked `real_proofs`.
- `tools.seed_pilot` goes through the API and asserts each status: when a workflow rule
  changes, update the pilot story and `tests_e2e/` with it. Raw SQL there is only for
  what the API cannot do (AAC polygons, field scans, reset). Under Git Bash prefix
  `docker exec -w /app …` with `MSYS_NO_PATHCONV=1`.
- Chain of custody: a log moves `inventorie → abattu` (event, holder only) →
  `transporte` (only by confirming the departure of an attached transport document) → `receptionne` (only by the
  **destination** org receiving it; custody moves to that org) → `transforme` (event,
  holder only). Holder = `tree_registry.custodian_org_id`; field agents act for their
  employer's org (`custody.acting_user`). Never set statuses directly outside the seed.

## 8. Golden rules

- Keep CI green on every push. CI is the gate; do not push while a run is in
  progress. The required status check is `CI · success`.
- Do not add code comments unless explicitly asked.
- Never commit `.env` or any secret / service-account JSON (`.env` and
  `mobile/.env` are git-ignored).
- Do not commit unless explicitly asked. Never force-push.
