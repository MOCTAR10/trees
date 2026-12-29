export const SNTBG_MODULES = ["Inventaire", "Abattage", "Carnet de chantier", "Transformation", "Transport", "Stocks", "Colisage", "Empotage", "Contrôle"];

export const SNTBG_SYNERGY = {
  title: "Le suivi du SNTBG",
  intro:
    "Les opérateurs enregistrent leur activité au SNTBG (Système National de Traçabilité du Bois du Gabon). Foresterie Numérique, tour de contrôle du Ministère, suit ses neuf modules et les vérifie au regard de la loi.",
  points: [
    { label: "Ce qui est signalé", body: "Un abattage sans référence SNTBG ou un écart. Le Ministère décide de la suite." },
    { label: "API du Ministère", body: "Le SNTBG peut les utiliser s'il en a besoin, avec une clé d'accès donnée par le Ministère (arrêté 001/2023, art. 9 et 10). Rien ne lui est envoyé." },
    { label: "Code QR", body: "Le SNTBG en génère un à chaque enregistrement (art. 8). L'agent peut le lire pour garder la référence." },
  ],
  pilot: "Données simulées : les enregistrements présentés sont des données de démonstration.",
};

export const AUDIENCE: { key: "admin" | "company" | "operator"; title: string; body: string }[] = [
  { key: "admin", title: "Le Ministère", body: "Vérifie les dossiers, conclut et suit la filière sur tout le territoire." },
  { key: "company", title: "L'entreprise et la communauté", body: "Déposent leurs documents, suivent leurs titres, leurs grumes et leurs taxes." },
  { key: "operator", title: "L'agent de terrain", body: "Mesure les arbres, vérifie avant la coupe et enregistre l'abattage, même sans réseau." },
];

export const RULES: { title: string; body: string }[] = [
  { title: "Aucun document officiel n'est créé", body: "Ni titre, ni autorisation, ni procès-verbal, ni numéro. Les documents remis par les administrations sont déposés, puis vérifiés par le Ministère." },
  { title: "Rien n'est supposé", body: "Une règle vient d'un texte. L'application ne calcule aucune taxe et signale ce qui reste à confirmer." },
  { title: "Chacun voit son espace", body: "Une entreprise ne voit que ses dossiers. Chaque action est datée et attribuée à son auteur ; les connexions sont chiffrées." },
];

export const TEXTS: { group: string; items: { title: string; about: string }[] }[] = [
  {
    group: "Forêt",
    items: [
      { title: "Loi n° 016/01 du 31 décembre 2001", about: "Code forestier, modifié par les ordonnances 6/2002, 11/2008 et 8/2010 et par la loi organique 039/2023." },
      { title: "Décret n° 689/PR/MEFEPEPN du 24 août 2004", about: "Normes techniques d'aménagement et de gestion durable des forêts." },
      { title: "Arrêté n° 000117/PR/MEFEPEPN du 1er mars 2004", about: "Diamètres minima d'exploitabilité (DME) par essence." },
      { title: "Guide technique national", about: "Inventaire, numéro de l'arbre et pistage." },
    ],
  },
  {
    group: "Acteurs et titres",
    items: [
      { title: "Décret n° 0278/PR/MEF du 4 février 2011", about: "Agrément professionnel : exploitation, transformation, vente." },
      { title: "Arrêté n° 136/MEF du 10 octobre 2011", about: "Permis de gré à gré (PGG)." },
      { title: "Arrêtés n° 018 du 31 janvier 2013 et n° 0004 du 25 février 2020", about: "Attribution et gestion des forêts communautaires." },
      { title: "Arrêté n° 105/MFEPRN du 6 mai 2014", about: "Modèle du cahier des charges contractuelles avec les communautés." },
    ],
  },
  {
    group: "Traçabilité et environnement",
    items: [
      { title: "Arrêté n° 001/MEFPECCHF/CAB-M du 3 octobre 2023", about: "SNTBG : modules, code QR et accès aux données." },
      { title: "Loi n° 007/2014", about: "Protection de l'environnement : études d'impact." },
      { title: "Règlement (UE) 2023/1115 (RDUE)", about: "Produits sans déforestation vendus en Europe." },
      { title: "CITES", about: "Commerce international des espèces protégées." },
    ],
  },
];

export const FAQ_GROUPS: { title: string; items: { q: string; a: string }[] }[] = [
  {
    title: "Sur le terrain",
    items: [
      { q: "Faut-il du réseau pour travailler en forêt ?", a: "Non : les scans s'enregistrent sur le téléphone et partent automatiquement au retour du réseau. Il en va de même des coupes. Le badge en haut de l'écran indique « En ligne » ou le nombre d'envois en attente." },
      { q: "Pourquoi la photo doit-elle être prise en direct ?", a: "Photo, position GPS et heure sont prises au même instant, au pied de l'arbre : c'est ce qui rend la mesure vérifiable. Aucune image ne peut être importée de la galerie." },
      { q: "Comment l'application reconnaît-elle un arbre ?", a: "Par le numéro de l'arbre : celui de l'inventaire, marqué sur le tronc. La position GPS propose les arbres les plus proches ; l'agent confirme toujours avec le numéro marqué." },
      { q: "Faut-il scanner l'arbre avant de le couper ?", a: "C'est conseillé, jamais obligatoire. Une coupe sans scan est signalée au Ministère, sans être une anomalie." },
      { q: "Faut-il déclarer un abattage ?", a: "Aucun texte lu ne le demande. Le droit de couper vient de l'autorisation d'exploiter de l'AAC (loi 016/01, art. 14, 121 et 124). L'agent vérifie l'arbre par son numéro, le coupe, puis confirme ; l'enregistrement officiel se fait au SNTBG." },
      { q: "Pourquoi mesurer le diamètre à 1,30 m ?", a: "C'est la hauteur de poitrine, la référence en foresterie : elle sert au diamètre minimum d'exploitabilité (DME) et au calcul du volume et du carbone." },
      { q: "Quelle différence entre le mode Arbre et le mode Plante ?", a: "Le mode Arbre mesure et enregistre l'arbre au registre. Le mode Plante propose seulement un nom de plante : rien n'est enregistré." },
      { q: "AAC ou projet ouvert ?", a: "L'AAC est le cadre légal de la récolte : l'entreprise y affecte ses agents. Le projet ouvert est une campagne de mesure que chacun peut rejoindre ; il n'ouvre aucun droit de couper." },
    ],
  },
  {
    title: "Dossiers et documents",
    items: [
      { q: "Pourquoi mon document est-il non conforme ?", a: "Le motif du Ministère s'affiche sur le document et dans « Décisions reçues ». Corrigez le point indiqué, puis déposez-le à nouveau." },
      { q: "Pourquoi un type de titre ne m'est-il pas proposé ?", a: "L'application propose les titres que permet le profil de votre organisation. Le PFA et le PGG sont en plus réservés aux nationaux (art. 95, 96 et 99). Si votre fiche est inexacte, demandez sa correction au Ministère." },
      { q: "Les certificats FSC ou PAFC sont-ils obligatoires ?", a: "Non, ils sont facultatifs. Ils comptent pour le taux de la taxe de superficie, que l'application ne calcule pas." },
      { q: "Les documents PDF ont-ils une valeur officielle ?", a: "Non : ce sont des fiches de suivi. Seuls comptent les documents remis par l'administration compétente, que l'entreprise dépose et que le Ministère vérifie." },
    ],
  },
  {
    title: "SNTBG",
    items: [
      { q: "Quel est le lien avec le SNTBG ?", a: "Les opérateurs y enregistrent leur activité. Avec Foresterie Numérique, le Ministère suit ses neuf modules, les vérifie au regard de la loi et décide." },
      { q: "Foresterie Numérique envoie-t-elle des données au SNTBG ?", a: "Non. Le Ministère met des API à disposition : le SNTBG peut les utiliser s'il en a besoin, avec une clé d'accès." },
      { q: "L'application crée-t-elle des QR codes ?", a: "Non. Le SNTBG en génère un à chaque enregistrement (arrêté 001/2023, art. 8). Ici, on peut le lire pour garder la référence ; c'est facultatif." },
    ],
  },
  {
    title: "Compte et application",
    items: [
      { q: "J'ai oublié mon mot de passe", a: "Demandez au Ministère de vous en donner un nouveau, puis remplacez-le dans « Mon profil »." },
      { q: "J'ai perdu mon téléphone ou je quitte l'entreprise", a: "Prévenez votre entreprise ou le Ministère : le compte est suspendu et l'historique conservé. Si vous gardez votre compte, changez aussi votre mot de passe : le téléphone perdu sera déconnecté." },
      { q: "Comment installer une mise à jour ?", a: "Sur le téléphone, quand « Nouvelle mise à jour disponible » apparaît en haut de l'écran, touchez-le puis choisissez « Installer maintenant ». Sur le web, la page est toujours à jour." },
    ],
  },
];
