'use strict';
/*
 * Qui peut gérer Offre promo, Bons d'achat, Remarketing, Relance anniversaire, Tarif partenaire (menu CRM) et Lieux.
 * Jean-Luc, 2026-12-27 : « j'aimerais que ça soit uniquement moi », avec un menu déroulant sur chaque onglet pour choisir qui d'autre.
 * Seul le propriétaire (compte ADMIN_EMAIL) les voit au départ ; être administrateur ne suffit pas. Une personne cochée gère l'onglet
 * en entier, même sans les droits « Modifier les prix », « Envois groupés » ou « Gérer les produits ».
 * Lieux (demande du même jour) : seules les modifications sont réservées ; la liste reste lisible par toute l'équipe, car les écrans
 * Devis et Catalogue s'en servent (mettre un lieu sur un devis). Un seul document : _ongletsAcces = { promos: [uid], … }.
 *
 * Le même jour : « si je mets Statistiques dans ma partie personnelle, il n'y aura que moi qui pourrais le voir ? Ça serait pas mal ».
 * Les onglets de RESERVABLES sont ouverts à l'équipe (selon ses droits) tant que le propriétaire ne les réserve pas (clé `reserves` du
 * document) ; réservés, eux seuls + les personnes cochées passent, administrateurs compris. Ici cocher n'ajoute AUCUN droit : la personne
 * retrouve l'accès qu'elle avait. `routes` = adresses qui ne servent qu'à cet onglet, refusées par le serveur ; sans routes, l'écran est
 * fermé mais ses informations servent aussi ailleurs (devis, fiches clients…) et y restent.
 */
const DOC = '_ongletsAcces';
const ONGLETS = {
  promos: { nom: 'Offre promo', routes: ['/promos'], droits: ['prix'] },
  bons: { nom: 'Bons d’achat', routes: ['/bons'], droits: ['prix'] },
  remarketing: { nom: 'Remarketing', routes: ['/remarketing'], droits: ['diffusion'] },
  anniversaires: { nom: 'Relance anniversaire', routes: ['/relance-anniv', '/relance-un-an'], droits: ['diffusion'] },
  tarifs: { nom: 'Tarif partenaire', routes: ['/tarifs'], droits: ['prix'] },
  lieux: { nom: 'Lieux', routes: ['/lieux', '/lieux-tableau', '/lieux-groupes'], droits: ['produits', 'prix'], lectureLibre: true },
};
const CLES = Object.keys(ONGLETS);
const RESERVABLES = {
  statistiques: { nom: 'Statistiques', routes: ['/statistiques'] },
  'appels-ecoutes': { nom: 'Appels écoutés', routes: ['/barbara/appels'] }, /* enregistrer un appel (/barbara/appel) reste possible */
  'regles-envoi': { nom: 'Règles d’envoi', routes: ['/regles-envoi'] },
  avis: { nom: 'Avis clients', routes: ['/avis'] },
  envois: { nom: 'Envois à valider', routes: ['/envois-a-valider'] },
  deroules: { nom: 'Déroulé client', routes: ['/deroules'] },
  plateaux: { nom: 'Plateaux repas', routes: ['/plateaux', '/comptes-demandes', '/mandats-sepa', '/mandats-sepa.csv', '/micro-ondes', '/fiches-techniques'] },
  gplateaux: { nom: 'Gestion des plateaux', routes: ['/metro'] },
  stocks: { nom: 'Gestion des stocks', routes: ['/stocks'] },
  boite: { nom: 'Boîte mail partagée', routes: ['/boite', '/boite-non-recus'] },
  depenses: { nom: 'Dépenses', routes: ['/actions/depenses', '/actions/factures-recues'] },
  ...Object.fromEntries([['agenda', 'Agenda'], ['planning', 'Planning des prestations'], ['demandes', 'Nouvelles opportunités'], ['suivi', 'Opps en cours'], ['validees', 'Opps validées'], ['devis', 'Tous les devis'], ['appel', 'Créer un devis (appel téléphonique)'], ['factures', 'Factures'], ['clients', 'Contacts'], ['recherche', 'Recherche multicritère'], ['prepa', 'Bon de commande'], ['catalogue', 'Catalogue'], ['medias', 'Médiathèque'], ['outils', 'Outils']].map(([k, nom]) => [k, { nom, routes: [] }])),
};
/* chemin comme le lit le routeur : décodé, en minuscules, sans barre en trop */
const chemin = p => '/' + p.split('/').filter(Boolean).map(x => { try { return decodeURIComponent(x).toLowerCase(); } catch { return x; } }).join('/');

const { droitsDe } = require('./droits');
function creer({ store, estProprio }) {
  const lire = async () => (await store.get(DOC)) || {};
  const liste = (d, k) => (Array.isArray(d[k]) ? d[k] : []);
  /* onglets que la personne connectée peut ouvrir et gérer */
  const ongletsDe = async ctx => {
    if (!ctx?.uid) return [];
    if (estProprio(ctx)) return [...CLES];
    const d = await lire();
    return CLES.filter(k => liste(d, k).includes(ctx.uid));
  };

  const reserves = d => (Array.isArray(d.reserves) ? d.reserves : []).filter(k => RESERVABLES[k]);
  /* pour l'écran : `fermes` = onglets réservés que cette personne ne peut pas ouvrir ; `reserves` = la liste, pour le propriétaire seulement */
  const etatDe = async ctx => {
    const d = await lire(), R = reserves(d);
    return estProprio(ctx) ? { reserves: R } : { fermes: R.filter(k => !liste(d, k).includes(ctx.uid)) };
  };

  /* à poser avant toutes les routes de ces onglets */
  function garde(A, { wrap }) {
    const parRoute = new Map(CLES.flatMap(k => ONGLETS[k].routes.map(r => [r, k])));
    const prives = Object.entries(RESERVABLES).flatMap(([k, o]) => o.routes.map(r => [r, k]));
    A.use(wrap(async (req, res, next) => {
      const c = chemin(req.path), p = (prives.find(([r]) => c === r || c.startsWith(r + '/')) || [])[1];
      if (p && ((await etatDe(req.ctx)).fermes || []).includes(p)) return res.status(403).json({ error: `L’onglet « ${RESERVABLES[p].nom} » est réservé aux personnes choisies par le propriétaire.` });
      /* début du chemin décodé et en minuscules, comme le fait le routeur : « /%6Cieux » ou « /Promos » ne passent pas à côté */
      let debut = '/' + (req.path.split('/')[1] || ''); try { debut = decodeURIComponent(debut); } catch { /* chemin illisible : refusé par le routeur */ }
      const k = parRoute.get(debut.toLowerCase());
      if (!k || (ONGLETS[k].lectureLibre && /^(GET|HEAD)$/.test(req.method))) return next();
      if (!(await ongletsDe(req.ctx)).includes(k)) return res.status(403).json({ error: `L’onglet « ${ONGLETS[k].nom} » est réservé aux personnes choisies par le propriétaire.` });
      req.ctx.droits = { ...req.ctx.droits, ...Object.fromEntries(ONGLETS[k].droits.map(d => [d, true])) }; /* pour cette requête seulement */
      next();
    }));
  }

  function routes(A, { sameSite, json, wrap, audit, proprio }) {
    A.get('/onglets-acces', proprio, wrap(async (req, res) => {
      const d = await lire();
      const L = (await store.list('_users')).filter(u => u.data && !u.data.disabled && u.id !== req.ctx.uid && !estProprio({ email: u.data.email }));
      res.set('Cache-Control', 'no-store').json(L.map(u => ({ id: u.id, nom: u.data.name || u.data.email, email: u.data.email, droits: droitsDe(u.data), onglets: [...CLES, ...Object.keys(RESERVABLES)].filter(k => liste(d, k).includes(u.id)) }))
        .sort((a, b) => String(a.nom).localeCompare(String(b.nom), 'fr')));
    }));
    A.post('/onglets-acces', sameSite, json, proprio, wrap(async (req, res) => {
      /* réserver un onglet au propriétaire, ou le rendre à l'équipe ; les personnes déjà cochées ne sont gardées que pour « Annuler » */
      if (typeof req.body?.reserve === 'boolean') {
        const L = [].concat(req.body.onglet || []).map(String), oui = req.body.reserve;
        if (!L.length || L.some(x => !Object.hasOwn(RESERVABLES, x))) return res.status(400).json({ error: 'Cet onglet ne peut pas être réservé.' });
        const d = await lire(), s = new Set(reserves(d));
        for (const x of L) { if (oui) { s.add(x); if (req.body.garder !== true) d[x] = []; } else s.delete(x); }
        await store.set(DOC, { ...d, reserves: [...s], at: new Date().toISOString() });
        audit(req.ctx, `${L.map(x => RESERVABLES[x].nom).join(', ')} : ${oui ? 'réservé au propriétaire' : 'rendu à l’équipe'}`, '');
        return res.json({ ok: true, reserves: [...s] });
      }
      const uid = String(req.body?.uid || ''), k = String(req.body?.onglet || ''), ok = req.body?.gere === true;
      if (!CLES.includes(k) && !Object.hasOwn(RESERVABLES, k)) return res.status(400).json({ error: 'Onglet inconnu.' });
      const u = uid && await store.get('_users/' + uid);
      if (!u) return res.status(404).json({ error: 'Compte introuvable.' });
      const d = await lire(), s = new Set(liste(d, k));
      if (RESERVABLES[k] && !reserves(d).includes(k)) return res.status(400).json({ error: 'Cet onglet est ouvert à toute l’équipe.' });
      if (ok) s.add(uid); else s.delete(uid);
      await store.set(DOC, { ...d, [k]: [...s], at: new Date().toISOString() });
      audit(req.ctx, `${(ONGLETS[k] || RESERVABLES[k]).nom} : ${ok ? 'ouvert à' : 'fermé à'} ${u.name || u.email}`, '_users/' + uid);
      res.json({ ok: true, gere: ok });
    }));
  }
  return { ongletsDe, etatDe, garde, routes };
}

module.exports = { creer, ONGLETS, RESERVABLES, CLES, DOC };
