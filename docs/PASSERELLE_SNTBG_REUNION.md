# Passerelle avec le SNTBG : préparation de la réunion

Base : arrêté n° 001 du 3 octobre 2023 (SNTBG), art. 6 à 10 ; loi 016/01 ; décret 689/2004.

## Notre position

Le SNTBG a son écosystème et ses applications ; il reste le registre officiel. Foresterie Numérique ne les remplace pas.
Elle prépare et contrôle en amont (titres, documents, inventaire, scan avant la coupe), suit sur le terrain et relie ses dossiers au SNTBG par une passerelle.

## Qui fait quoi

| Module SNTBG (art. 6) | Enregistrement officiel | Ce que nous avons à transmettre | Ce que nous voulons recevoir |
| --- | --- | --- | --- |
| Inventaire | SNTBG | Arbres : essence, diamètre, position, AAC | Identifiant SNTBG |
| Abattage | SNTBG | Date, souche, marteau, autorisation | Référence et QR (art. 8) |
| Carnet de chantier | SNTBG et carnet coté et paraphé (loi, art. 132) | Grumes abattues ou abandonnées | État du carnet |
| Unité de transformation | SNTBG | Lots produits, grumes consommées | Référence du lot |
| Transport | SNTBG | Réception par le destinataire | Bordereaux, avec référence et QR |
| Gestion des stocks, Colisage, Empotage | SNTBG | Rien | Consultation |
| Contrôle | SNTBG | Contrôles de terrain et résultat | Alertes, contrôles SNTBG |

## Ce qui est prêt chez nous

Trois parties séparées dans `backend-python/app/services/sntbg/` :

1. `modules.py` : nos données rangées selon les 9 modules.
2. `connector.py` : l'envoi. **Seul fichier à adapter au protocole d'envoi du SNTBG.** Leurs noms de champs se règlent dans `modules.py`.
3. `gateway.py` : le registre des échanges (prêt, déjà au SNTBG, envoyé, refusé, reçu, écart).

- Rien d'inventé : l'application ne crée ni numéro DF10, ni bordereau, ni référence SNTBG. Elle enregistre ceux qui existent.
- Aucune double saisie : un abattage portant déjà sa référence SNTBG n'est pas renvoyé.
- Réception : `POST /api/sntbg/inbound/{module}`, protégée par une clé. Un écart est signalé, jamais corrigé tout seul.
- Écran du Ministère : « Passerelle SNTBG », avec simulation. La simulation n'envoie rien.
- Réglages : `SNTBG_BASE_URL` (https), `SNTBG_TOKEN`, `SNTBG_INBOUND_KEY`. Vides, rien ne sort et rien n'entre.

Le protocole d'envoi, l'authentification et les noms de champs sont **nos hypothèses** : le SNTBG n'a rien publié que nous ayons trouvé.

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

- L'arrêté dit qu'un QR est généré à chaque enregistrement (art. 8). Il ne parle ni de plaque, ni d'impression.
- L'option : si le SNTBG donne un QR par arbre, l'imprimer sur une plaque métallique posée sur l'arbre ou la grume.
- La source reste le SNTBG. Foresterie Numérique ne crée aucun QR : elle lirait le leur, sans second système à payer.
- La passerelle joint à chaque arbre son numéro peint et son AAC, et retrouve de même un arbre reçu ; notre code interne n'est qu'un repère à nous.
- Sans plaque, rien ne change : l'arbre est reconnu par son numéro peint (loi 016/01, art. 122), confirmé par l'agent.
- À décider avec eux : qui fabrique, qui pose, qui paie.

## Après la réunion

1. Adapter `connector.py`, puis les noms de champs dans `modules.py`.
2. Renseigner l'adresse et l'accès, essayer dans leur environnement de test.
3. Activer module par module, en commençant par « Abattage ».
