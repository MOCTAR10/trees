export interface GlossaryEntry {
  term: string;
  /** What the letters stand for. */
  name?: string;
  definition: string;
  /** Text it comes from; an article alone is one of the forest code. */
  ref?: string;
}

export interface GlossarySection {
  key: string;
  title: string;
  entries: GlossaryEntry[];
}

export interface FlowStep {
  label: string;
  who: string;
  detail: string;
}

export const LOG_LIFECYCLE: FlowStep[] = [
  { label: "Inventorié", who: "Entreprise", detail: "Numéro de l'arbre, essence, position et diamètre : l'arbre entre au registre." },
  { label: "Avant la coupe", who: "Agent", detail: "Par le numéro de l'arbre, l'application dit aussitôt s'il peut être coupé. Le scan du diamètre est conseillé ; une coupe sans scan est signalée." },
  { label: "Abattu", who: "Agent", detail: "Inscrit au carnet d'abattage (art. 49) et au SNTBG, puis confirmé ici avec la référence SNTBG." },
  { label: "En transport", who: "Entreprise", detail: "Le bordereau accompagne les grumes (art. 135) ; il est rattaché ici, avec sa référence." },
  { label: "Réceptionné", who: "Destinataire", detail: "Il reçoit la grume et en devient le détenteur." },
  { label: "Transformé", who: "Usine", detail: "Le lot produit est inscrit au registre de transformation." },
];

export const FILE_FLOW: FlowStep[] = [
  { label: "Dépôt", who: "Entreprise", detail: "Le document reçu de l'administration est déposé, avec son fichier." },
  { label: "À traiter", who: "Ministère", detail: "Le dossier entre dans la file, avec l'administration qui délivre le document et les points relevés." },
  { label: "Conclusion", who: "Ministère", detail: "Conforme, non conforme ou complément. Le motif est obligatoire pour les deux derniers." },
  { label: "Retour", who: "Entreprise", detail: "La conclusion s'affiche dans « Décisions reçues ». Un document refusé peut être déposé à nouveau." },
];

export const MORE_FLOWS: { title: string; intro: string; steps: FlowStep[] }[] = [
  {
    title: "Le numéro de l'arbre",
    intro: "Un arbre, un numéro : celui de l'inventaire (Guide technique national, 4.4.1), marqué sur le tronc par l'entreprise.",
    steps: [
      { label: "Marquage", who: "Entreprise", detail: "Les arbres à exploiter et à préserver sont marqués (art. 122)." },
      { label: "Proposition", who: "Application", detail: "La position GPS montre les arbres les plus proches." },
      { label: "Confirmation", who: "Agent", detail: "Il vérifie toujours le numéro marqué sur le tronc avant de couper." },
      { label: "Après la coupe", who: "Entreprise", detail: "Marteau et code de l'arbre sur la souche, la culée et les grumes (art. 128)." },
    ],
  },
  {
    title: "Le scan d'un arbre",
    intro: "Toujours le même parcours guidé : photo, position et heure prises au même instant.",
    steps: [
      { label: "Arbre", who: "Photo", detail: "La silhouette entière." },
      { label: "Écorce", who: "Photo", detail: "Sa texture aide à reconnaître l'essence." },
      { label: "Feuilles", who: "Photo", detail: "Fleurs et fruits en option." },
      { label: "Diamètre à 1,30 m", who: "Agent", detail: "Il valide les deux bords du tronc ; un ruban ou un compas reste possible." },
      { label: "Rapport", who: "Application", detail: "Essence, diamètre, hauteur mesurée ou estimée, volume et carbone." },
    ],
  },
  {
    title: "Travailler sans réseau",
    intro: "En forêt, l'application du téléphone continue de fonctionner.",
    steps: [
      { label: "Saisie", who: "Agent", detail: "Scans et coupes enregistrés sur le téléphone, avec leur heure réelle." },
      { label: "Attente", who: "Application", detail: "Le badge indique le nombre d'envois en attente." },
      { label: "Envoi", who: "Application", detail: "Automatique dès le retour du réseau." },
    ],
  },
  {
    title: "L'économie circulaire",
    intro: "Ce qui reste d'un arbre mesuré peut encore servir.",
    steps: [
      { label: "Scan", who: "Agent", detail: "Le rapport estime la biomasse des résidus." },
      { label: "Plan", who: "Agent", detail: "Il ouvre le « Plan de valorisation circulaire » du rapport." },
      { label: "Liste", who: "Entreprise", detail: "Les résidus apparaissent dans « Économie circulaire »." },
    ],
  },
];

export const WORK_MODES: { title: string; points: string[] }[] = [
  {
    title: "AAC",
    points: [
      "Le cadre légal de la récolte de l'année",
      "L'entreprise choisit les agents qui y travaillent",
      "L'avancement compte les arbres mesurés",
      "Le droit de couper vient de son autorisation, pas de l'équipe",
    ],
  },
  {
    title: "Projet ouvert",
    points: [
      "Une campagne de mesure autour d'un lieu",
      "Chacun peut la rejoindre",
      "Les scans des participants s'additionnent",
      "Il n'ouvre aucun droit de couper",
    ],
  },
];

export const GLOSSARY: GlossarySection[] = [
  {
    key: "acteurs",
    title: "Administrations",
    entries: [
      { term: "MEF", name: "Ministère des Eaux et Forêts", definition: "Il vérifie et suit tous les dossiers. Les textes et les documents portent aussi les sigles de ses anciens intitulés (MEFME, MEFPECCHF…)." },
      { term: "DGF", name: "Direction Générale des Forêts", definition: "Titres forestiers, aménagement et exploitation." },
      { term: "DP", name: "Direction Provinciale des Eaux et Forêts", definition: "L'« Inspection Provinciale » des textes : plan annuel, autorisation d'exploiter, marquage, carnet de chantier." },
      { term: "DGICBVPF", name: "Direction Générale des Industries, du Commerce du Bois et de la Valorisation des Produits Forestiers", definition: "Transformation et commerce du bois ; instruit l'agrément professionnel de ces activités." },
      { term: "DGFAP", name: "Direction Générale de la Faune et des Aires Protégées", definition: "Plans de protection de la faune." },
      { term: "DGE", name: "Direction Générale de l'Environnement", definition: "Études d'impact environnemental.", ref: "Loi 007/2014" },
      { term: "ANPN", name: "Agence Nationale des Parcs Nationaux", definition: "Parcs nationaux et leurs zones tampons ; avis pour les permis CITES." },
      { term: "AGEOS", name: "Agence Gabonaise d'Études et d'Observations Spatiales", definition: "Surveillance des forêts par satellite, financée par la redevance de surveillance.", ref: "Loi de finances 2018" },
      { term: "DGI", name: "Direction Générale des Impôts", definition: "Taxe de superficie.", ref: "art. 244" },
      { term: "Douanes", name: "Direction Générale des Douanes", definition: "Taxes à l'exportation et contrôle des sorties.", ref: "art. 244" },
      { term: "Greffe", name: "Greffe du Tribunal", definition: "Enregistre l'empreinte des marteaux forestiers.", ref: "art. 127" },
    ],
  },
  {
    key: "titres",
    title: "Titres et aménagement",
    entries: [
      { term: "CFAD", name: "Concession Forestière sous Aménagement Durable", definition: "De 50 000 à 200 000 ha, 600 000 ha au plus par titulaire. Elle passe par une convention provisoire, puis définitive.", ref: "art. 94, 97, 106 à 110" },
      { term: "PFA", name: "Permis Forestier Associé", definition: "Réservé aux nationaux : 15 000 ha au plus dans une CFAD, 50 000 ha au plus avec son propre aménagement.", ref: "art. 96, 99 et 100" },
      { term: "PGG", name: "Permis de Gré à Gré", definition: "Pour des personnes physiques gabonaises : 50 arbres au plus, pour 12 mois.", ref: "art. 95 ; arrêté 136/MEF de 2011" },
      { term: "FC", name: "Forêt communautaire", definition: "Confiée à une communauté par une convention de gestion.", ref: "Arrêtés 018/2013 et 0004/2020" },
      { term: "Agrément professionnel", definition: "Obligatoire pour exploiter, transformer ou vendre du bois. Délivré par le Ministre, il est personnel.", ref: "art. 102 ; décret 0278 de 2011" },
      { term: "CPAET", name: "Convention Provisoire d'Aménagement, d'Exploitation et de Transformation", definition: "Première étape d'une CFAD, 3 ans au plus.", ref: "art. 108 et 109" },
      { term: "UFA / UFG", name: "Unité Forestière d'Aménagement / de Gestion", definition: "Les divisions d'un titre : l'UFA porte le plan d'aménagement, l'UFG le plan de gestion." },
      { term: "PA", name: "Plan d'Aménagement", definition: "Comment la forêt est exploitée et renouvelée sur la durée.", ref: "art. 20 à 23" },
      { term: "PG", name: "Plan de Gestion", definition: "Le plan d'aménagement décliné par UFG.", ref: "art. 28" },
      { term: "PSG", name: "Plan Simple de Gestion", definition: "Le plan d'une forêt communautaire.", ref: "art. 158" },
      { term: "PI / PDI", name: "Plan d'Industrialisation / de Développement Industriel", definition: "Ce que l'entreprise prévoit pour transformer le bois.", ref: "art. 23 et 226" },
      { term: "AAC", name: "Assiette Annuelle de Coupe", definition: "La parcelle de l'année, ouverte 3 ans au plus.", ref: "art. 48" },
      { term: "PAO", name: "Plan Annuel d'Opérations", definition: "La récolte prévue sur une AAC.", ref: "art. 45 et 121" },
      { term: "AME", name: "Autorisation de mise en exploitation", definition: "L'autorisation d'exploiter une AAC : c'est elle qui donne le droit de couper.", ref: "art. 14 et 121" },
      { term: "CAE", name: "Certificat Annuel d'Exploitation", definition: "Pour une forêt communautaire. Base légale à confirmer par le Ministère." },
    ],
  },
  {
    key: "bois",
    title: "Bois et traçabilité",
    entries: [
      { term: "SNTBG", name: "Système National de Traçabilité du Bois du Gabon", definition: "Obligatoire : les opérateurs y enregistrent leur activité dans neuf modules, de l'inventaire au contrôle. Foresterie Numérique le suit et n'y envoie rien.", ref: "Arrêté 001/2023" },
      { term: "Référence SNTBG", definition: "Le numéro donné par le SNTBG à un abattage ou à un transport. Elle est reprise ici, jamais créée." },
      { term: "Numéro de l'arbre", definition: "Son numéro à l'inventaire, marqué sur le tronc par l'entreprise. Avec l'AAC, il identifie l'arbre.", ref: "Guide technique national, 4.4.1" },
      { term: "DME", name: "Diamètre Minimum d'Exploitabilité", definition: "En dessous, l'arbre ne se coupe pas. Fixé par essence : 70 cm pour celles que l'arrêté ne cite pas.", ref: "art. 124 ; arrêté 117/2004" },
      { term: "DBH", name: "Diamètre à hauteur de poitrine", definition: "Mesuré à 1,30 m du sol." },
      { term: "Inventaire d'exploitation", definition: "Les arbres de l'AAC comptés, mesurés et situés avant le plan annuel." },
      { term: "Arbre à préserver", definition: "Marqué pour rester sur pied : l'application refuse sa coupe.", ref: "art. 122" },
      { term: "Encroué", definition: "Se dit d'un arbre pris dans un autre en tombant. Il peut être coupé sous le DME.", ref: "art. 125" },
      { term: "Carnet d'abattage", definition: "Les arbres abattus, jour par jour, tenu par l'entreprise.", ref: "art. 49" },
      { term: "DF10", name: "Carnet de chantier", definition: "Un par AAC, tenu par l'entreprise, coté et paraphé par l'Inspection Provinciale. L'application ne le remplace pas.", ref: "art. 130 à 133" },
      { term: "Marteau", definition: "La marque du titulaire, enregistrée au greffe et frappée sur la souche, la culée et les grumes.", ref: "art. 127 et 128" },
      { term: "Bordereau", name: "Feuille de route, bordereau de roulage", definition: "Établi par l'exploitant, il accompagne tout transport de grumes.", ref: "art. 135" },
      { term: "Spécification", definition: "La liste des bois d'une vente ou d'une exportation, visée une fois les taxes payées.", ref: "art. 138 et 234" },
      { term: "État annuel", definition: "Le récapitulatif de l'année, transmis au plus tard le 31 mars.", ref: "art. 50 et 137" },
      { term: "Détenteur", definition: "L'organisation qui a la grume entre les mains à cette étape." },
    ],
  },
  {
    key: "social",
    title: "Communautés, taxes et environnement",
    entries: [
      { term: "CCC", name: "Cahier des Charges Contractuelles", definition: "Signé entre le titulaire et les communautés : il fixe leur contribution.", ref: "art. 251 ; arrêté 105/2014" },
      { term: "FDL", name: "Fonds de Développement Local", definition: "Reçoit la contribution prévue au CCC et finance les projets des communautés. Le montant est celui du document signé." },
      { term: "CGSP", name: "Comité de Gestion et de Suivi des Projets", definition: "Gère le FDL et suit les projets." },
      { term: "Quittance", definition: "La preuve du paiement d'une taxe. L'entreprise la dépose, le Ministère la vérifie ; l'application ne calcule aucune taxe." },
      { term: "EIE", name: "Étude d'Impact Environnemental", definition: "Déposée par l'entreprise avec son certificat.", ref: "Loi 007/2014" },
      { term: "PPF", name: "Plan de Protection de la Faune", definition: "Les mesures prises pour la faune sur un titre. Vérifié avec son certificat." },
    ],
  },
  {
    key: "international",
    title: "Références internationales",
    entries: [
      { term: "RDUE / EUDR", name: "Règlement européen contre la déforestation", definition: "Il demande de prouver que le bois ne vient pas d'une parcelle déboisée après le 31 décembre 2020.", ref: "Règlement (UE) 2023/1115" },
      { term: "CITES", name: "Convention sur le commerce international des espèces menacées", definition: "Un permis est demandé pour exporter une essence protégée." },
      { term: "FSC · PAFC", definition: "Certificats de gestion durable remis par un organisme indépendant. Facultatifs : ils comptent pour le taux de la taxe de superficie." },
      { term: "UICN", name: "Union internationale pour la conservation de la nature", definition: "Publie la liste rouge des espèces menacées." },
      { term: "WDPA", name: "Base mondiale des aires protégées", definition: "Source des aires protégées affichées sur la carte." },
      { term: "GFW · RADD", name: "Global Forest Watch", definition: "Suivi des forêts par satellite ; RADD y signale les pertes récentes détectées par radar." },
    ],
  },
  {
    key: "application",
    title: "Mots de l'application",
    entries: [
      { term: "Conforme", definition: "Le Ministère a ouvert le document et il répond aux textes." },
      { term: "Non conforme", definition: "Le document est refusé, avec son motif. Il peut être déposé à nouveau." },
      { term: "Complément", definition: "Il manque un élément : le motif dit lequel." },
      { term: "Anomalie", definition: "Écart relevé automatiquement : « grave » ou « avertissement ». Le Ministère décide de la suite." },
      { term: "Scan", definition: "La mesure d'un arbre par photo. Conseillé avant la coupe, jamais obligatoire." },
      { term: "Projet ouvert", definition: "Une campagne de mesure que chacun peut rejoindre." },
      { term: "Groupe", definition: "Les scans de votre équipe." },
      { term: "EarthRanger", definition: "L'outil de gestion de la faune, ouvert depuis le menu du Ministère, avec ses propres comptes." },
    ],
  },
];
