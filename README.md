# Magnolia Traiteur

Site vitrine, boutique de prestations, espace client et back-office de Magnolia Traiteur.
Même méthode que JEPRIVATIZ : Node/Express, base MySQL (ou un simple fichier pour l'essai), e-mails et SMS par Brevo.

## Ce que contient le site

**Le site public**
- Accueil avec les **trois vidéos** du brouillon : trois panneaux sur ordinateur, une vidéo après l'autre (balayage) sur téléphone. Elles se changent dans le back-office.
- Pavé de 3 questions (événement, date, invités), retenu pour toute la visite et jamais reposé.
- Recherche instantanée, avec dictée à la voix.
- Boutique de 355 prestations du brouillon (13 rubriques), prix TTC ou « Sur devis », filtres et tri.
- Fiches avec photos et vidéo, choix (variantes, options, compositions), personnel de service, packs traiteur, minimum, allergènes et total estimé.
- « Ma sélection » : livraison estimée (de 1,20 € à 0,20 € TTC du km aller-retour depuis Villebon, selon le montant), puis envoi de la demande.
- 22 lieux de réception, témoignages, la maison, livraison, comment commander, contact, pages légales.
- Espace client par lien reçu par e-mail : demandes, devis, factures.
- Devis en ligne avec signature, factures imprimables.
- Mode sombre, adapté au téléphone, adresses du brouillon conservées pour Google.

**Le back-office** (`/admin`)
- Tableau de bord, Demandes, Suivi client (cartes à glisser : Demande → Devis envoyé → Relance → Accord → Réservé → Refusé).
- Devis : lignes du catalogue, lignes libres et titres, prix TTC, coût de revient, TVA par ligne, remise, marge. **Une marge négative est bloquée.** Envoi par e-mail et SMS, relances, factures d'acompte, de solde ou totale.
- Factures, Agenda, Clients.
- Catalogue : bouton « + Créer » dans chaque rubrique, statut Masqué au lieu de supprimer, photos et textes modifiables sans code.
- Lieux, Photos & textes du site (vidéos de l'accueil, chiffres, incontournables, coordonnées, tarifs), Avis, Médiathèque.
- Équipe (Manager / Collaborateur) et journal d'activité infalsifiable, Outils (modèles de relance, pages légales).

## Essayer sur son ordinateur

```bash
npm install
ADMIN_EMAIL=vous@exemple.fr ADMIN_PASSWORD=un-mot-de-passe-long npm start
```

Ouvrir http://localhost:3000 pour le site, et http://localhost:3000/admin pour le back-office.
Sans base MySQL, tout est enregistré dans `var/db.json`. Sans clé Brevo, rien n'est envoyé : les e-mails et SMS apparaissent dans « Équipe & activité ».

Tests : `npm test`.

## Mise en ligne (Hostinger, comme JEPRIVATIZ)

1. Créer une application Node.js (Node 20 ou plus) reliée à ce dépôt, branche `main`, fichier de démarrage `server/index.js`.
2. Créer une base MySQL et recopier les réglages de `.env.example` dans les variables de l'application (`DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `BREVO_API_KEY`, `SITE_URL`, `UPLOAD_DIR`).
3. `UPLOAD_DIR` doit pointer vers un dossier qui ne s'efface pas aux mises à jour (photos envoyées depuis le back-office).
4. Chaque poussée sur `main` met le site à jour.

## Sauvegarde de chaque nuit

Dès 3 h (heure de Paris), `server/sauvegarde.js` copie toute la base et tous les fichiers déposés vers un stockage compatible S3, hors du serveur (Back-office › Outils › Sauvegarde de chaque nuit). Variables : `SAUVEGARDE_ADRESSE` (ex. `https://s3.eu-west-par.io.cloud.ovh.net`), `SAUVEGARDE_CONTENEUR`, `SAUVEGARDE_ACCES`, `SAUVEGARDE_SECRET`.

Remettre une sauvegarde en place, dans un dossier **vide** :

```bash
node scripts/restaurer-sauvegarde.js --liste
node scripts/restaurer-sauvegarde.js --vers /app/var-restaure            # la plus récente
node scripts/restaurer-sauvegarde.js --vers /app/var-restaure --jour 2026-12-27
```

Copie faite sur l’ordinateur (Outils › Copie complète sur mon ordinateur) : ouvrir toutes les archives `.tar` dans un même dossier, puis `node scripts/restaurer-sauvegarde.js --dossier <ce dossier> --vers <dossier vide>`.

Le dossier obtenu contient `db.json`, `uploads/` et `prive/` : il remplace le dossier `var/`.

## Période d'essai à côté de l'ancien site, puis bascule

- Pendant l'essai, le nouveau site tourne sur une adresse provisoire avec `SITE_NOINDEX=1` : Google ne l'indexe pas (pas de contenu en double avec l'ancien site), mais les publicités Google Ads peuvent y envoyer des visiteurs.
- Back-office → Photos & textes du site → « Publicité Google Ads » : chaque demande de devis envoyée compte comme conversion, avec son montant estimé (après accord du visiteur).
- Le jour de la bascule : retirer `SITE_NOINDEX`, faire pointer le domaine, et lister les anciennes adresses dans « Redirections » pour garder le référencement (301).

## Le contenu du brouillon

`scripts/recuperer-brouillon.js` lit le brouillon (textes, prix, options, lieux) et copie toutes les photos et vidéos dans `public/site/`.
GitHub le lance tout seul (`.github/workflows/recuperer-brouillon.yml`) ; le résultat est dans `data/brouillon.json`.
Au premier démarrage, le site importe ce contenu dans sa base. Ensuite, tout se modifie dans le back-office.
