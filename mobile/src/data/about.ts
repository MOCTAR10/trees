export const ABOUT_SECTIONS: { title: string; body: string }[] = [
  {
    title: "Foresterie Numérique",
    body: "La plateforme de gouvernance forestière du Ministère des Eaux et Forêts : instruire, décider, contrôler et suivre, de l'arbre sur pied jusqu'à l'usine. Elle applique la loi 016/01 portant Code forestier, répond au règlement européen contre la déforestation (RDUE) et suit ce qui se fait au SNTBG.",
  },
  {
    title: "Pour qui",
    body: "Le Ministère instruit, décide et contrôle ; l'entreprise exploite, transporte, transforme et paie ; l'agent de terrain mesure et suit les arbres.",
  },
  {
    title: "Ce que fait l'application",
    body: "Scan intelligent des arbres et reconnaissance des plantes, suivi des abattages, équipes par AAC, projets ouverts, bordereaux de transport, titres et taxes, contrôles terrain, anomalies détectées automatiquement, carte du territoire et fiches de suivi en PDF. Elle ne délivre aucun document officiel : l'entreprise téléverse ceux qu'elle a reçus, le Ministère les vérifie.",
  },
  {
    title: "Vos données",
    body: "Chacun ne voit que son espace. Les connexions sont chiffrées, les mises à jour de l'application sont signées, et chaque action est datée, localisée et attribuée à son auteur.",
  },
  {
    title: "Éditeur",
    body: "Green Leaves Gabon, pour le Ministère des Eaux et Forêts. Version pilote : les données de démonstration sont fictives.",
  },
];

export const SNTBG_SYNERGY = {
  title: "Le suivi du SNTBG",
  intro:
    "Foresterie Numérique est la tour de contrôle du Ministère. Elle suit ce qui se fait au SNTBG (Système National de Traçabilité du Bois du Gabon, arrêté n° 001/MEFPECCHF/CAB-M du 3 octobre 2023) et le vérifie au regard de la loi.",
  sides: [
    { label: "Le SNTBG", body: "Les opérateurs y saisissent inventaire, abattage, carnet de chantier, transformation, transport, stocks, colisage, empotage et contrôle." },
    { label: "Foresterie Numérique", body: "Le Ministère y instruit, décide et contrôle : titres et autorisations, taxes, contrôles de terrain, anomalies, RDUE, mesure des arbres." },
  ],
  bridge:
    "Chaque module du SNTBG est suivi avec la règle de loi qui s'y applique. Un abattage sans référence SNTBG ou un écart est signalé au Ministère, qui décide de la suite.",
  points: [
    { label: "API du Ministère", body: "Le SNTBG peut les utiliser s'il en a besoin, avec une clé d'accès donnée par le Ministère (arrêté, art. 9 et 10)." },
    { label: "Code QR", body: "Le SNTBG génère un QR à chaque enregistrement (arrêté, art. 8). L'agent peut le lire pour garder la référence." },
  ],
  pilot: "Données simulées : les enregistrements présentés sont des données de démonstration.",
};

export const FAQ: { q: string; a: string }[] = [
  { q: "Faut-il du réseau pour travailler en forêt ?", a: "Non pour mesurer : les scans s'enregistrent sur le téléphone et partent automatiquement au retour du réseau. Le badge en haut de l'écran indique « En ligne » ou le nombre d'envois en attente." },
  { q: "Pourquoi la photo doit-elle être prise en direct ?", a: "Photo, position GPS et heure sont prises au même instant au pied de l'arbre : c'est la valeur de preuve pour le Ministère et pour le RDUE. Aucune image ne peut être importée de la galerie." },
  { q: "Comment l'application reconnaît-elle un arbre ?", a: "Par le numéro de l'arbre : celui de l'inventaire (Guide technique national, 4.4.1), marqué sur le tronc. La position GPS propose les arbres les plus proches ; l'agent confirme toujours avec le numéro marqué sur le tronc." },
  { q: "Quelle différence entre le mode Arbre et le mode Plante ?", a: "Le mode Arbre mesure (espèce, diamètre à 1,30 m, hauteur, carbone, contrôle RDUE) et enregistre au registre. Le mode Plante reconnaît seulement une plante : rien n'est enregistré." },
  { q: "Pourquoi mesurer le diamètre à 1,30 m ?", a: "C'est la hauteur de poitrine, la référence en foresterie : elle sert au diamètre minimum d'exploitabilité (DME) et au calcul du volume et du carbone." },
  { q: "AAC ou projet ouvert ?", a: "L'AAC est le cadre officiel du travail : l'entreprise y affecte ses agents et suit les arbres mesurés. Le projet ouvert est une campagne participative que chacun peut rejoindre." },
  { q: "Faut-il déclarer un abattage ?", a: "Non : ni la loi 016/01, ni le décret 689/2004, ni l'arrêté 001/2023 ne le demandent. Le droit d'abattre vient de l'autorisation d'exploiter de l'AAC (loi, art. 14, 121 et 124). L'agent vérifie l'arbre par son numéro avant de le couper, puis confirme ; l'enregistrement officiel se fait dans le SNTBG." },
  { q: "Pourquoi mon document est-il non conforme ?", a: "Le motif du Ministère s'affiche sur le document et dans « Décisions reçues ». Corrigez le point indiqué, puis déposez à nouveau." },
  { q: "Comment installer une mise à jour ?", a: "Quand « Nouvelle mise à jour disponible » apparaît en haut de l'écran, touchez-le, terminez votre saisie, puis choisissez « Installer maintenant »." },
  { q: "J'ai perdu mon téléphone ou je quitte l'entreprise", a: "Prévenez votre entreprise ou le Ministère : le compte est suspendu en un geste, l'historique est conservé." },
  { q: "Les documents PDF ont-ils une valeur officielle ?", a: "Non : ce sont des fiches de suivi. L'application ne délivre aucun document officiel ; seuls comptent les documents remis par l'administration compétente, que l'entreprise téléverse et que le Ministère vérifie." },
  { q: "Quel est le lien avec le SNTBG ?", a: "Les opérateurs enregistrent leur activité au SNTBG. Avec Foresterie Numérique, le Ministère suit les 9 modules, les vérifie au regard de la loi et décide. Un abattage sans référence SNTBG ou un écart lui est signalé." },
  { q: "Foresterie Numérique envoie-t-elle des données au SNTBG ?", a: "Non. Le Ministère met des API à disposition : le SNTBG peut les utiliser s'il en a besoin, avec une clé d'accès." },
  { q: "L'application crée-t-elle des QR codes ?", a: "Non. Le SNTBG génère un QR à chaque enregistrement (arrêté du 3 octobre 2023, art. 8). Ici, on peut le lire pour en garder la référence ; c'est facultatif." },
  { q: "Où trouver la signification d'un sigle ?", a: "Dans Profil › « Glossaire & sigles », avec une recherche qui fonctionne même sans accents." },
];
