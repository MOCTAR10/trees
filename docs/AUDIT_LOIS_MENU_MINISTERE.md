# Audit des pages du Ministère au regard des textes

27 décembre 2026, branche `dev` (c6828f1). Constat seulement : aucun code n'a été modifié.

## Méthode et limites

- **Textes lus** : loi 016/01 (texte de 2001, tous les articles sauf 1, 63, 113 et 163), décret 689/2004 (en entier),
  arrêtés 117 et 118 du 1er mars 2004 (Journal Officiel de mars 2004).
- **Non lus** (seulement des résumés de recherche) : décret de 2009 sur les essences réservées, décret 0409/2024 sur le kévazingo.
  Le Guide technique national a été cherché par mots-clés, pas lu en entier.
- **Preuves** : lecture du code et de la base de développement, captures des pages. « Vérifié » = reproduit par une exécution
  ou une requête ; sinon le constat vient de la lecture du code.
- Les écrans du téléphone, les formulaires et les pages de détail n'ont pas été parcourus un à un.

## État au 27 décembre 2026 : corrections faites

Tous les points A1 à A16, B1 à B7 et C1 à C7 sont corrigés (migration `052_law_audit.sql`, tests `tests_e2e/test_regression_14_lois.py`).
Les tableaux ci-dessous gardent le constat d'origine. Restent des choix à confirmer par le Ministère :

- **A2** : un arbre de plus de 2 m est signalé, jamais refusé (Q6).
- **A4, Ozigo** : le nom est corrigé (*Dacryodes buettneri*) ; sa mise en réserve attend la réponse à Q1. Le kévazingo ne change pas (Q2).
- **A5** : la limite de 3 ans s'applique aussi aux forêts communautaires, en attendant la réponse à Q3.
- **A8** : le volume est estimé d'après le diamètre ; un dépassement de plus de 20 % est « à vérifier », sans refus.
- **B1** : le délai de réponse est affiché pour les PAO (2 mois) et les plans de gestion (3 mois). L'application n'applique pas l'acceptation par silence : elle rappelle la date.

## A. À corriger d'abord : la règle appliquée n'est pas celle du texte

| N° | Page | Constat | Texte | Correction proposée |
| --- | --- | --- | --- | --- |
| A1 | Titres (DME), Anomalies, contrôle avant la coupe | **Vérifié.** 10 diamètres « provisoires, en attente de l'arrêté », alors que l'arrêté existe. Padouk 60 cm au lieu de **80**, Sapelli et Sipo 80 au lieu de **90**, Moabi 100 au lieu de **90**. Acajou : aucun contrôle au lieu de 80. | Arrêté 117/2004, art. 3 et 4 | Reprendre la table de l'arrêté, 70 cm pour toute autre essence, et citer l'arrêté |
| A2 | Mêmes pages | Un arbre de plus de 2 m de diamètre n'est pas signalé. La phrase figure à l'article des « autres bois d'œuvre » : sa portée est à confirmer. | Arrêté 117/2004, art. 4 | Avertissement, question au Ministère |
| A3 | Titres (DME/UFA) | Un DME d'UFA inférieur au DME administratif est accepté sans alerte. | Décret 689, art. 38 | Avertir : permis seulement si la reconstitution est voisine de 100 % |
| A4 | Traçabilité, Anomalies, Espèces | **Vérifié.** « Afo » désigne dans le code l'Essia (*Petersianthus macrocarpus*). L'Afo est ***Poga oleosa*** : l'Essia est refusé à tort et *Poga oleosa* n'est pas reconnu. L'Ozigo manque à la liste réservée. | Arrêté 117/2004 pour les noms ; décret de 2009 (non lu) | Corriger le nom ; statut de l'Ozigo après la question Q1 |
| A5 | Titres, Traçabilité | **Vérifié.** Une AAC ouverte le 7 décembre 2023 laisse encore couper (`authorization_gate` ne renvoie aucun refus). L'anomalie n'est qu'un avertissement. | Loi, art. 48 ; décret 689, art. 41 et 64 | Refuser la coupe après 3 ans, anomalie grave (portée pour les forêts communautaires : Q3) |
| A6 | Titres | La date d'ouverture d'une AAC est le jour du clic, pas la date réelle : les 3 ans sont mal comptés. | Mêmes articles | Demander la date réelle |
| A7 | Titres | Plus de 3 AAC ouvertes à la fois dans une UFA : ni refus, ni alerte. | Décret 689, art. 41 | Refuser l'ouverture de la quatrième |
| A8 | Traçabilité (Volumes), Anomalies | Le volume coupé n'est jamais comparé à la possibilité de l'AAC, qui est pourtant enregistrée. | Décret 689, art. 59, 63, 65, 66 | Montrer l'écart ; au-delà de 20 %, anomalie « à vérifier », car nos volumes sont estimés |
| A9 | Titres, coupe | « Démarrage non notifié (art. 14) » bloque la coupe. Ni l'article 14 ni le décret 689 ne le demandent. | Aucun texte trouvé | Retirer le blocage et l'article cité |
| A10 | Traçabilité, coupe | L'autorisation est jugée sans ses dates lors de la recherche des arbres coupés, et sa date de début est ignorée avant la coupe. « Suivi du SNTBG » regarde les dates : deux pages peuvent se contredire. | Loi, art. 14 | Une seule règle : autorisation valable le jour de la coupe |
| A11 | À traiter, Titres | PFA et PGG passent par « exploration » puis « provisoire », étapes propres à la CFAD. | Loi, art. 106 à 110, 112, 114 | Circuit propre à chaque type de titre |
| A12 | À traiter, Titres | **L'application crée des dates** : exploration d'un an, convention, approbation du plan, délivrance de l'autorisation, toutes prises au jour du clic. Vérifié en base : titre 310, exploration du 27/12/2026 au 27/12/2027. | Règle du projet : ne rien inventer | Lire les dates sur le document téléversé |
| A13 | À traiter | Le motif du refus d'un PAO n'est ni exigé ni conservé : l'entreprise ne le reçoit pas. | Loi, art. 52 | Motif obligatoire, enregistré et transmis |
| A14 | Traçabilité | L'abandon est refusé pour un arbre abattu, alors que le texte vise l'arbre brisé à la chute ou dont le défaut apparaît **après** la coupe. | Loi, art. 130 | Permettre l'abandon motivé après la coupe |
| A15 | Titres, coupe | Convention provisoire échue : le titre reste provisoire et la coupe reste permise. | Loi, art. 23 et 109 | Anomalie grave et refus de la coupe |
| A16 | Fiscalité (Diligence EUDR) | À l'enregistrement, on compte les arbres de **tous** les titres de l'entreprise ; la liste affichée ne prend que ceux du titre choisi. Les deux chiffres peuvent diverger. | Cohérence interne | Compter seulement le titre choisi |

## B. Règles des textes absentes des pages

| N° | Page | Manque | Texte |
| --- | --- | --- | --- |
| B1 | À traiter, Accueil | Délais de réponse de l'administration : PAO 2 mois, plan de gestion 3 mois, convention 3 mois ; le silence vaut acceptation. Les filtres actuels (3 et 7 jours) ne viennent d'aucun texte. | Loi, art. 44, 52, 102, 103, 109 |
| B2 | Titres | Superficies jamais contrôlées : CFAD 50 000 à 200 000 ha, 600 000 par titulaire ; PFA 15 000 ou 50 000 ; AAC provisoire au plus 1/30 de la concession ; PGG 50 arbres. | Loi, art. 95 à 100 ; décret 689, art. 28 |
| B3 | Anomalies, Carte | Aucun signalement d'un arbre abattu en aire protégée, alors que la Boussole l'annonce. La zone tampon de 5 km n'est pas suivie. | Loi, art. 70, 77, 78 ; arrêté 118/2004 |
| B4 | Traçabilité | Grumes non évacuées 6 mois après la coupe : non signalées. | Loi, art. 134 |
| B5 | Accueil, Anomalies | Carnet au 31 janvier et états trimestriels : cités par la Boussole, jamais suivis. L'état annuel n'est pas suivi par AAC. | Loi, art. 133, 136, 230 ; décret 689, art. 63 |
| B6 | Documents légaux | Pas de type de document pour l'enregistrement du marteau, le contrat de transfert, le contrat de fourniture d'une forêt communautaire. | Loi, art. 127, 150 à 153, 158 |
| B7 | Anomalies, Fiscalité | « Spécification » est toujours traitée comme une exportation, or elle accompagne toute vente de grumes. | Loi, art. 138 |

## C. Textes affichés à corriger

| N° | Page | Constat |
| --- | --- | --- |
| C1 | Comptes | L'aide de « Suspendre » parle d'un certificat (`fr.ts:1521`) |
| C2 | Accueil | Sous « Volume abattu estimé » : « 30 grumes au registre », alors que 10 arbres sont abattus et 20 encore sur pied |
| C3 | Menu | « 9 familles » (il y en a 16), « visa DF10 », « vérifier, valider, rejeter » |
| C4 | À propos | « contrôles et PV », « rapports officiels en PDF », réponse sur la valeur officielle des PDF : contraire à la règle « l'application ne délivre rien » |
| C5 | Page de décision | « art. 106 à 110 » affiché aussi pour PFA (112), PGG (114) et FC ; études sans article |
| C6 | Documents légaux | « Décret FC 2004/2013 » n'existe pas : décret 1028/2004 et arrêté 018/2013 ; à corriger sur 4 documents |
| C7 | Boussole | La légende emploie « Nous » |

## D. Page par page

| Page | Résultat |
| --- | --- |
| Accueil | Taux et bases légales affichés. À corriger : C2, B1, B5 |
| À traiter | Aucun avis favorable sans document. À corriger : A11 à A13, B1, C5 |
| Carte | Arbres, AAC et aires protégées présents. Manque : B3 |
| Organisations | Aucun écart relevé |
| Comptes utilisateurs | C1 seulement |
| Titres et conventions | La page qui demande le plus de travail : A1, A3, A5 à A7, A11, A12, A15, B2 |
| Documents légaux | Vérification conforme. À corriger : B6, C6 |
| Traçabilité du bois | Arbre encroué (art. 125) et contrôle des DME prévus. À corriger : A1, A4, A8, A10, A14, B4 |
| Suivi du SNTBG | Aucun écart relevé ; contrôle l'autorisation à la date de coupe |
| Contrôles de terrain | Conforme : aucun procès-verbal produit (art. 264) |
| Anomalies | Présentation correcte ; règles à compléter : A1, A5, A8, A15, B3 à B5, B7 |
| Fiscalité et communautés | Rien n'est calculé, quittances et conventions vérifiées (art. 251, 283). À corriger : A16 |
| Boussole documentaire | Elle cite les obligations, mais plusieurs ne sont suivies nulle part : B5. Aussi A9, C7 |
| Espèces forestières | N'affiche ni DME ni mise en réserve : à ajouter après A1 et A4 |

## E. Questions pour le Ministère

1. **Q1.** Le décret de 2009 réservant Afo, Andok, Douka, Moabi et Ozigo est-il toujours en vigueur ? Une base juridique le dit abrogé.
2. **Q2.** Le kévazingo : l'application l'interdit partout. Le décret 0409/2024 l'autoriserait en CFAD sous conditions. Quelle règle appliquer ?
3. **Q3.** Les 3 ans d'ouverture d'une AAC et l'état annuel valent-ils aussi pour une forêt communautaire ? Le décret 689 vise les forêts domaniales productives enregistrées.
4. **Q4.** Les DME de l'arrêté 117/2004 ont-ils été modifiés depuis ? Le décret 689/2004 est-il toujours en vigueur ? Une base juridique le dit abrogé.
5. **Q5.** La notification du démarrage est-elle demandée en pratique, et par quel texte ?
6. **Q6.** La limite de 2 m de diamètre vaut-elle pour toutes les essences ?

## F. Ordre proposé

1. **Coupe** : A1, A3 à A10, A14, A15.
2. **Titres et décisions** : A11 à A13, B1, B2.
3. **Suivi** : A16, B3 à B7.
4. **Textes affichés** : C1 à C7.

Les points Q1 à Q6 n'empêchent pas de commencer : A2, l'Ozigo et le kévazingo attendent la réponse.
