export const ABOUT_SECTIONS: { title: string; body: string }[] = [
  {
    title: "Foresterie Numérique",
    body: "La plateforme de gouvernance forestière du Ministère des Eaux et Forêts : instruire, décider, contrôler et suivre, de l'arbre sur pied jusqu'à l'usine. Elle applique la loi 016/01 portant Code forestier, répond au règlement européen contre la déforestation (RDUE) et travaille en synergie avec le SNTBG.",
  },
  {
    title: "Pour qui",
    body: "Le Ministère instruit, décide et contrôle ; l'entreprise déclare, transporte, transforme et paie ; l'agent de terrain mesure et suit les arbres ; la coopérative valorise les résidus de bois.",
  },
  {
    title: "Ce que fait l'application",
    body: "Scan intelligent des arbres et reconnaissance des plantes, plaque QR et carnet DF10, chantiers et projets, bordereaux de transport, titres et taxes, contrôles terrain, anomalies détectées automatiquement, carte du territoire et rapports officiels en PDF.",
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
  title: "En synergie avec le SNTBG",
  intro:
    "Le SNTBG (Système National de Traçabilité du Bois du Gabon) est le système officiel rendu obligatoire par l'arrêté n° 001/MEFPECCHF/CAB-M du 3 octobre 2023. Foresterie Numérique ne le remplace pas : elle le complète.",
  sides: [
    { label: "Le SNTBG", body: "Référence de la traçabilité : les opérateurs y saisissent inventaire, abattage, carnet de chantier, transformation, transport, stocks, colisage, empotage et contrôle." },
    { label: "Foresterie Numérique", body: "E-gouvernance du Ministère sur ces données : titres et autorisations, taxes, décisions motivées, contrôles et PV, anomalies, RDUE, mesure des arbres, coopératives." },
  ],
  bridge:
    "L'arrêté prévoit des passerelles : modules d'« E-Gouvernance » rattachés par l'Unité-SCLT (art. 9 c) et interconnexion des systèmes tiers avec transfert automatique des données (art. 9 et 10). C'est la voie retenue pour relier les deux : pas de double saisie à terme.",
  points: [
    { label: "Échange par API", body: "Une interface sécurisée relie les deux systèmes : titres, abattages, bordereaux et stocks du SNTBG remontent automatiquement ; décisions, contrôles et anomalies du Ministère peuvent y repartir." },
    { label: "Code QR", body: "La plaque QR porte le code national de l'arbre, rapproché des identifiants du SNTBG : une seule lecture au pied de l'arbre ou au contrôle retrouve l'arbre des deux côtés." },
    { label: "Une seule saisie", body: "L'opérateur saisit une fois dans le SNTBG ; le Ministère instruit, décide et contrôle sur les mêmes données." },
  ],
  pilot: "Passerelle à brancher : pendant le pilote, les données de démonstration sont saisies dans Foresterie Numérique.",
};

export const FAQ: { q: string; a: string }[] = [
  { q: "Faut-il du réseau pour travailler en forêt ?", a: "Non. Les scans et l'abattage s'enregistrent sur le téléphone et partent automatiquement au retour du réseau. Le badge en haut de l'écran indique « En ligne » ou le nombre d'envois en attente." },
  { q: "Pourquoi la photo doit-elle être prise en direct ?", a: "Photo, position GPS et heure sont prises au même instant au pied de l'arbre : c'est la valeur de preuve pour le Ministère et pour le RDUE. Aucune image ne peut être importée de la galerie." },
  { q: "Que contient la plaque QR ?", a: "Uniquement le code national de l'arbre. Toute son histoire est lue dans le registre par l'application officielle ; un lecteur ordinaire ne voit que le code." },
  { q: "Quelle différence entre le mode Arbre et le mode Plante ?", a: "Le mode Arbre mesure (espèce, diamètre à 1,30 m, hauteur, carbone, contrôle RDUE) et enregistre au registre. Le mode Plante reconnaît seulement une plante : rien n'est enregistré." },
  { q: "Pourquoi mesurer le diamètre à 1,30 m ?", a: "C'est la hauteur de poitrine, la référence en foresterie : elle sert au diamètre minimum d'exploitabilité (DME) et au calcul du volume et du carbone." },
  { q: "Chantier ou projet ouvert ?", a: "Le chantier est le cadre officiel d'une AAC, sur invitation de l'entreprise. Le projet ouvert est une campagne participative que chacun peut rejoindre." },
  { q: "Pourquoi ma déclaration est-elle refusée ?", a: "Le motif du Ministère s'affiche sur la déclaration et dans « Décisions reçues ». Corrigez le point indiqué, puis déposez à nouveau." },
  { q: "Comment installer une mise à jour ?", a: "Quand « Nouvelle mise à jour disponible » apparaît en haut de l'écran, touchez-le, terminez votre saisie, puis choisissez « Installer maintenant »." },
  { q: "J'ai perdu mon téléphone ou je quitte l'entreprise", a: "Prévenez votre entreprise ou le Ministère : le compte est suspendu en un geste, l'historique est conservé." },
  { q: "Les documents PDF ont-ils une valeur officielle ?", a: "Chaque document porte l'en-tête du Ministère, sa base légale et sa date de génération. La signature électronique reste à valider avec le Ministère pendant le pilote." },
  { q: "Foresterie Numérique remplace-t-elle le SNTBG ?", a: "Non. Le SNTBG reste le système national de traçabilité. Foresterie Numérique donne au Ministère les outils pour instruire, décider et contrôler sur ces données ; une passerelle prévue par l'arrêté du 3 octobre 2023 (art. 9 et 10) évitera la double saisie. Pendant le pilote, les données de démonstration sont saisies directement." },
  { q: "Comment les données passent-elles du SNTBG à Foresterie Numérique ?", a: "Par une interface (API) sécurisée entre les deux systèmes, sur demande au Comité Technique (arrêté du 3 octobre 2023, art. 10) : titres, abattages, bordereaux et stocks remontent automatiquement, et les décisions, contrôles et anomalies du Ministère peuvent repartir vers le SNTBG. À brancher après le pilote." },
  { q: "La plaque QR fait-elle double emploi avec le SNTBG ?", a: "Non. Elle porte le code national de l'arbre, à côté du marquage légal (marteau, peinture, n° DF10) et des identifiants du SNTBG : la passerelle relie les deux, et un contrôleur qui lit la plaque retrouve l'arbre dans l'un comme dans l'autre." },
  { q: "Où trouver la signification d'un sigle ?", a: "Dans Profil › « Glossaire & sigles », avec une recherche qui fonctionne même sans accents." },
];
