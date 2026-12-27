# Passerelle avec le SNTBG : préparation de la réunion

Base : arrêté n° 001 du 3 octobre 2023 (SNTBG), art. 6 à 10 ; loi 016/01 ; décret 689/2004.

## Position (décision du 27 décembre 2026)

Foresterie Numérique est la **tour de contrôle du Ministère**. Elle n'envoie rien au SNTBG.
Le Ministère y suit ce qui se fait au SNTBG, module par module, au regard de la loi.
Le SNTBG peut utiliser les API du Ministère s'il en a besoin.

## Ce que le Ministère suit

| Module SNTBG (art. 6) | Règle | Texte |
| --- | --- | --- |
| Inventaire | Chaque arbre numéroté dans son AAC | Décret 689/2004, art. 19 ; Guide technique national, 4.4.1 |
| Abattage | Coupe autorisée et enregistrée | Loi, art. 14 ; arrêté, art. 6 |
| Carnet de chantier | Un carnet par AAC, coté et paraphé | Loi, art. 130 à 133 |
| Transport | Un bordereau pour tout transport de grumes | Loi, art. 135 |
| Transformation, Stocks, Colisage, Empotage, Contrôle | Enregistrement au SNTBG | Arrêté, art. 6 |

Un abattage sans référence SNTBG et un écart sont signalés, jamais corrigés tout seuls.

## Les API du Ministère

Fermées tant que la clé `SNTBG_INBOUND_KEY` n'est pas donnée (en-tête `X-SNTBG-Key`).

- Lire : `GET /api/sntbg/records/{module}`, page par page (`after`, `limit`).
- Déposer : `POST /api/sntbg/inbound/{module}`, 500 enregistrements au plus par appel.
- L'arbre est désigné par le numéro de l'arbre et son AAC (Guide technique national, 4.4.1).

## Questions à poser

**Cadre**
1. Quelle est la procédure de demande d'interconnexion (art. 9 et 10) : dossier, délai, interlocuteur, convention ?
2. Peut-on obtenir les directives d'application (art. 7) ?
3. Une déclaration ou une validation est-elle exigée avant l'abattage dans le module « Abattage » ? Par qui ?

**Technique**
4. Existe-t-il une API ? Documentation, authentification, environnement de test ?
5. Quels sont les champs obligatoires et les nomenclatures (essences, AAC, opérateurs, produits) ?
6. Que contient le QR (art. 8) : un numéro, un lien, des données signées ? Peut-on le vérifier hors ligne ?
7. Quel identifiant suit l'arbre, de l'inventaire à la grume, au lot et au colis ?
8. Envoi un par un ou par lot ? Comment corriger ou annuler un enregistrement ?

**Sens des échanges**
9. Quels modules acceptent des données d'un système tiers, et lesquels sont en lecture seule ?
10. Le SNTBG peut-il nous pousser ses enregistrements, ou devons-nous les demander ?
11. Comment lire un bordereau SNTBG par son QR ? Chez nous il est seulement rattaché, par sa référence, aux grumes suivies.

**Terrain**
12. L'application SNTBG fonctionne-t-elle hors réseau ? L'agent peut-il ouvrir la nôtre depuis la leur, et l'inverse ?

**QR (art. 8)**
13. Un enregistrement « Inventaire » donne-t-il un QR par arbre, ou un seul pour toute la liste ?
14. Notre application peut-elle lire ce QR, et le relire hors réseau ?

## Option à proposer au SNTBG : le QR sur une plaque métallique

- L'arrêté dit qu'un QR est généré à chaque enregistrement (art. 8). Il ne parle ni de plaque, ni d'impression. Le Guide technique national (4.6.4.1) prévoit déjà des plaquettes d'identification sur les arbres pistés, sans QR.
- L'option : si le SNTBG donne un QR par arbre, l'imprimer sur une plaque métallique posée sur l'arbre ou la grume.
- La source reste le SNTBG. Foresterie Numérique ne crée aucun QR : elle lirait le leur, sans second système à payer.
- La passerelle joint à chaque arbre son numéro et son AAC, et retrouve de même un arbre reçu ; notre code interne n'est qu'un repère à nous.
- Sans plaque, rien ne change : l'arbre est reconnu par son numéro d'inventaire, marqué sur le tronc, confirmé par l'agent.
- À décider avec eux : qui fabrique, qui pose, qui paie.

## Après la réunion

1. Donner la clé au SNTBG, s'il souhaite utiliser les API.
2. Adapter les noms de champs dans `backend-python/app/services/sntbg/modules.py`.
3. Commencer par le module « Abattage ».
