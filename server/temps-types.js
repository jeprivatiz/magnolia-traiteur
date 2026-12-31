'use strict';
/*
 * Types de travail du « Suivi du temps » (Jean-Luc, 2026-12-31 : « on va faire la même chose que Teamleader, mais en amélioré »).
 * UNE seule liste, rangée par famille, pour le back-office ET l'application téléphone « Heures de travail ».
 * Elle réunit les tâches de l'application (2026-11-27) et les ~60 types de Teamleader, sans les doublons ; l'ancien nom Teamleader
 * est gardé dans `alias` (familles : Jean-Luc, même jour, « préparation en stock, ça sera à l'entrepôt ; comptabilité, c'est administratif ») : en tapant « insta » ou « courses auchan », Stéphanie et Hermine retrouvent leur type.
 * `detail` = exemple montré dans la case à remplir, obligatoire (Jean-Luc, 2026-12-30 : ce qu'il ne peut pas vérifier lui-même).
 * Modifiable à l'écran (Suivi du temps › Réglages), document _temps/types ; sans ce document, la liste ci-dessous.
 */
const T = (nom, detail = '', alias = []) => ({ nom, ...(detail ? { detail } : {}), ...(alias.length ? { alias } : {}) });
const PERSO = 'Ajoutées par l’équipe', DIVERS = 'Divers (à préciser)';
const FAMILLES = [
  { nom: 'Entrepôt et stock', types: [
    T('Préparation des commandes', '', ['PREPA STOCK - PREPA DE COMMANDES']),
    T('Rangement du stock', '', ['PREPA STOCK - RANGEMENT DU STOCK']),
    T('Manutention à l’entrepôt', 'ex. ce que vous avez déplacé ou préparé', ['PREPA STOCK - MANUTENTION DIVERSES AU DEPOT']),
    T('Dépôt : tâches diverses et préparation', 'ex. rangement, puis préparation des plateaux', ['DEPOT (taches diverses, prepa admi…)']),
    T('Inventaire (stock, cave, matériel)', 'ex. ce que vous avez compté', ['GESTION DU STOCK VERRIERES', 'MISE A JOUR DU STOCK', 'PREPA STOCK - ETAT DU STOCK', 'GESTION ERPLAIN']),
    T('Tri des bouteilles', '', ['TRI BOUTEILLES']),
    T('Entretien du matériel et du camion', 'ex. ce que vous avez nettoyé ou réparé', ['PREPA STOCK - ESSENCE OU NETTOYAGE VOITURES', 'VOITURE EN PANNE']),
  ] },
  { nom: 'Courses', types: [
    T('Courses à Metro', 'ex. pour quel événement', ['COURSES METRO', 'PREPA STOCK - COURSES A METRO']),
    T('Courses à Auchan', 'ex. pour quel événement', ['PREPA STOCK - COURSES A AUCHAN']),
    T('Courses et achats fournisseurs', 'ex. quoi, chez qui, pour quel événement', ['PREPA STOCK - COURSES DIVERSES']),
  ] },
  { nom: 'Livraisons et récupérations', types: [
    T('Chargement du camion'),
    T('Livraison', '', ['LIVRAISON SUR PRESTAS', 'LIVRAISONS / DEPLACEMENTS', 'PREPA STOCK - LIV. PRESTATIONS', 'SERVICE LIVRAISON']),
    T('Dégustation : préparation et livraison', 'ex. pour quel client', ['PREPA STOCK - PREPA ET LIVRAISON DEGUSTATION']),
    T('Récupération chez un traiteur', 'ex. quoi, chez qui', ['PREPA STOCK - RECUP DE TRAITEUR', 'PREPA STOCK - RECUP GATEAUX ROMAINVILLE']),
    T('Récupération du matériel chez le client', 'ex. quoi, chez quel client', ['PREPA STOCK - RECUP MATOS CHEZ CLIENT']),
    T('Rangement et retour du matériel'),
  ] },
  { nom: 'Prestations sur place', types: [
    T('Installation et mise en place', '', ['PREPA STOCK - INSTALL BUFFET CLIENT']),
    T('Préparation en cuisine'), T('Dressage des buffets'),
    T('Service sur l’événement', '', ['PREPA STOCK - PRESTATIONS CLIENTS SUR LIEU', 'PRESTATION TERRAIN 13', 'PRESTATION TERRAIN 15']),
    T('Bar et boissons'), T('Animation culinaire'), T('Plonge et nettoyage'),
  ] },
  { nom: 'Commercial et devis', types: [
    T('Nouvelles demandes et premier e-mail', '', ['Tickets (nombre) + création d’opportunité / devis / envoi 1er mails propals']),
    T('Traitement des e-mails', '', ['TRAITEMENT DES MAILS AVEC MAJ OPP, CREA DE DEVIS CLIENTS, REP CLIENTS ET PRESTATAIRES']),
    T('Création et envoi de devis', '', ['Création d’un devis pour un client']),
    T('Relances clients', '', ['MAJ OPP - Gérer les 2eme mail et clôtures']),
    T('Appels et rendez-vous clients', 'ex. avec qui, à quel sujet'),
    T('Visite de lieu avec un client', 'ex. quel lieu, avec quel client'),
    T('Recherche de lieu ou de prix', 'ex. quel lieu, pour quel client', ['RECHERCHE SUR LIEU / Demande de devis / Recherche de prix (quel lieu)']),
    T('Recherche sur un produit', 'ex. quel produit', ['RECHERCHE SUR UN PRODUIT']),
    T('Fiches clients et entreprises'),
    T('Envois groupés e-mail ou SMS'),
  ] },
  { nom: 'Organisation', types: [
    T('Bons de commande', '', ['CREATION BON DE COM / MODIFS BDC']),
    T('Envoi des déroulés', '', ['ENVOI DE DEROULES AVEC VERIF INFOS OPP']),
    T('Échanges avec traiteurs, lieux et prestataires', 'ex. avec qui, à quel sujet', ['ECHANGES TRAITEURS, COMMANDES, ECHANGES AVEC LIEUX, PRESTATAIRES, DEMANDE INFO DIVERSES', 'TRAITEUR ILAN CHEN']),
    T('Planning : gérer le personnel', '', ['PLANNING - GERER LE PERSONNEL']),
    T('Planning et agenda', '', ['PLANNING / MAJ AGENDA']),
    T('Mise à jour des tâches', '', ['NOTION - MAJ + TACHES']),
  ] },
  { nom: 'Administratif', types: [
    T('Administratif et comptabilité', 'ex. ce que vous avez traité', ['COMPTABILITÉ / CALCULS PAIES']),
    T('Calcul des paies'),
    T('Factures et règlements'),
    T('Documents types', 'ex. quel document', ['MODIFICATIONS MATRICE ET DOCUMENTS TL TYPES']),
  ] },
  { nom: 'Site internet et communication', types: [
    T('Fiches produits', '', ['CREATION FICHE TL PRODUITS + MAJ FICHE WP ET TL ENTREPRISES']),
    T('Fiches lieux', '', ['MAJ FICHE WORD PRESS EXISTANTE (quel lieu) AVEC MAJ fiches TL', 'CHRISTELLE CREATION DE LIEUX SUR TL']),
    T('Photos et textes du site', '', ['Taches diverses sur WORD PRESS', 'MAJ SUR WP ET SUR TL']),
    T('Reportages du blog'),
    T('Instagram et réseaux sociaux', '', ['INSTA']),
    T('Création de maquettes', 'ex. quelle maquette', ['CREATION DE MAQUETTES']),
    T('Récolte des avis et témoignages', '', ['RECOLTE AVIS / PUBLI TEMOIGNAGES']),
  ] },
  { nom: 'Formation et réunions', types: [
    T('Appel avec l’équipe', 'ex. avec qui, à quel sujet', ['Appel avec équipe']),
    T('Réunion d’équipe', 'ex. avec qui, à quel sujet', ['FORMATION / REUNION / BRAINSTORMING A VILLEBON']),
    T('Formation', 'ex. sur quoi', ['Formation TL']),
    T('École', '', ['ÉCOLE HERMINE', 'BADIS ECOLE', 'FORMATION / ECOLE']),
  ] },
  { nom: 'Divers', types: [
    T(DIVERS, 'ex. ce que vous avez fait, avec qui', ['Divers (A DEFINIR ABSOLUMENT dans les taches ci-dessous)', 'DIVERS (le moins souvent possible)', 'PREPA STOCK - DIVERS A UTILISER LE MOINS POSSIBLE']),
    T('Jour férié ou récupération'),
  ] },
];
const cleT = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const nomTache = t => { const x = String(t || '').replace(/\s+/g, ' ').trim().slice(0, 60); return x ? x[0].toLocaleUpperCase('fr-FR') + x.slice(1) : ''; };
const exemplePerso = t => /discussion|echange|reunion|appel/.test(cleT(t)) ? 'ex. avec qui, à quel sujet' : /recup/.test(cleT(t)) ? 'ex. quoi, où, pour quel client' : 'ex. ce que vous avez fait, avec qui';
const DOC = '_temps/types', DOC_PERSO = '_hsTaches/perso';

/* familles nettoyées : noms uniques, familles vides retirées ; rend { erreur } ou { familles } */
function nettoyer(F) {
  const vus = new Set(), out = [];
  for (const f of (Array.isArray(F) ? F : []).slice(0, 30)) {
    const nom = nomTache(f?.nom), types = [];
    for (const t of (Array.isArray(f?.types) ? f.types : []).slice(0, 80)) {
      const n = nomTache(t?.nom), k = cleT(n); if (!k) continue;
      if (vus.has(k)) return { erreur: `« ${n} » est écrit deux fois dans la liste.` };
      vus.add(k);
      const alias = (Array.isArray(t.alias) ? t.alias : []).map(a => String(a).trim().slice(0, 140)).filter(Boolean).slice(0, 12);
      types.push(T(n, String(t.detail || '').trim().slice(0, 100), alias));
    }
    if (!types.length) continue;
    if (!nom) return { erreur: 'Une famille n’a pas de nom.' };
    const deja = out.find(x => cleT(x.nom) === cleT(nom));
    if (deja) deja.types.push(...types); else out.push({ nom, types });
  }
  return out.length ? { familles: out } : { erreur: 'La liste est vide : gardez au moins un type de travail.' };
}

function creerTypes(store) {
  /* la liste du moment, avec les tâches ajoutées par l'équipe (« Autre ») à la fin */
  async function lire() {
    const F = ((await store.get(DOC))?.familles || FAMILLES).map(f => ({ ...f, types: [...f.types] }));
    const connus = new Set(F.flatMap(f => f.types.flatMap(t => [t.nom, ...(t.alias || [])].map(cleT))));
    const perso = ((await store.get(DOC_PERSO))?.taches || []).filter(n => n && !connus.has(cleT(n)) && connus.add(cleT(n))).map(n => T(n, exemplePerso(n)));
    if (perso.length) { const g = F.find(f => f.nom === PERSO); if (g) g.types.push(...perso); else F.push({ nom: PERSO, types: perso }); }
    return F;
  }
  const ajouter = async nom => {
    const L = ((await store.get(DOC_PERSO))?.taches || []).filter(Boolean);
    if (L.length < 200) await store.set(DOC_PERSO, { taches: [...L, nom] });
  };
  /* l'écran renvoie la liste entière : les tâches de l'équipe y sont comprises, on vide donc leur document */
  async function enregistrer(familles, par) {
    await store.set(DOC, { familles, at: new Date().toISOString(), par });
    await store.set(DOC_PERSO, { taches: [] });
  }
  return { lire, ajouter, enregistrer };
}
/* Map clé (nom ou ancien nom) → nom exact ; un vrai nom gagne toujours sur un ancien nom */
function index(F) {
  const m = new Map(), L = F.flatMap(f => f.types);
  for (const t of L) for (const a of t.alias || []) m.set(cleT(a), t.nom);
  for (const t of L) m.set(cleT(t.nom), t.nom);
  return m;
}
/* « Vos habituels » : ce que la personne note le plus (120 derniers jours), proposé en premier. Point de départ de Stéphanie et d'Hermine =
   leurs types les plus fréquents dans Teamleader (relevés donnés par Jean-Luc le 2026-12-31), en anciens noms : ils suivent si un type est renommé */
const DEPART = {
  stephanie: ['COMPTABILITÉ / CALCULS PAIES', 'CREATION DE MAQUETTES', 'PLANNING / MAJ AGENDA', 'PLANNING - GERER LE PERSONNEL', 'TRAITEMENT DES MAILS AVEC MAJ OPP, CREA DE DEVIS CLIENTS, REP CLIENTS ET PRESTATAIRES', 'Création d’un devis pour un client', 'CREATION BON DE COM / MODIFS BDC', 'Appel avec équipe'],
  hermine: ['DEPOT (taches diverses, prepa admi…)', 'ÉCOLE HERMINE', 'PRESTATION TERRAIN 15', 'CREATION BON DE COM / MODIFS BDC', 'PLANNING - GERER LE PERSONNEL', 'TRAITEMENT DES MAILS AVEC MAJ OPP, CREA DE DEVIS CLIENTS, REP CLIENTS ET PRESTATAIRES', 'ECHANGES TRAITEURS, COMMANDES, ECHANGES AVEC LIEUX, PRESTATAIRES, DEMANDE INFO DIVERSES', 'INSTA'],
};
function habituels(nom, fiches, F, depuis = '') {
  const idx = index(F), vrais = new Set(F.flatMap(f => f.types.map(t => t.nom))), n = new Map();
  const plus = (t, v) => { const x = idx.get(cleT(t)); if (x && vrais.has(x) && x !== DIVERS) n.set(x, (n.get(x) || 0) + v); };
  (DEPART[cleT(nom).split(' ')[0]] || []).forEach((t, i) => plus(t, 4 - i * 0.4)); /* pèse quelques fiches : ses vraies habitudes prennent vite le dessus */
  for (const x of fiches) if (x.date >= depuis) for (const t of x.taches || []) plus(t, 1);
  return [...n].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([t]) => t);
}
const details = F => Object.fromEntries(F.flatMap(f => f.types).filter(t => t.detail).map(t => [t.nom, t.detail]));

module.exports = { FAMILLES, PERSO, DIVERS, creerTypes, nettoyer, index, habituels, details, cleT, nomTache };
