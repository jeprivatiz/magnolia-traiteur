'use strict';
/*
 * Qui peut gérer Offre promo, Bons d'achat, Remarketing, Relance anniversaire, Tarif partenaire (menu CRM) et Lieux.
 * Jean-Luc, 2026-12-27 : « j'aimerais que ça soit uniquement moi », avec un menu déroulant sur chaque onglet pour choisir qui d'autre.
 * Seul le propriétaire (compte ADMIN_EMAIL) les voit au départ ; être administrateur ne suffit pas. Une personne cochée gère l'onglet
 * en entier, même sans les droits « Modifier les prix », « Envois groupés » ou « Gérer les produits ».
 * Lieux (demande du même jour) : seules les modifications sont réservées ; la liste reste lisible par toute l'équipe, car les écrans
 * Devis et Catalogue s'en servent (mettre un lieu sur un devis). Un seul document : _ongletsAcces = { promos: [uid], … }.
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

  /* à poser avant toutes les routes de ces onglets */
  function garde(A, { wrap }) {
    const parRoute = new Map(CLES.flatMap(k => ONGLETS[k].routes.map(r => [r, k])));
    A.use(wrap(async (req, res, next) => {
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
      res.set('Cache-Control', 'no-store').json(L.map(u => ({ id: u.id, nom: u.data.name || u.data.email, email: u.data.email, onglets: CLES.filter(k => liste(d, k).includes(u.id)) }))
        .sort((a, b) => String(a.nom).localeCompare(String(b.nom), 'fr')));
    }));
    A.post('/onglets-acces', sameSite, json, proprio, wrap(async (req, res) => {
      const uid = String(req.body?.uid || ''), k = String(req.body?.onglet || ''), ok = req.body?.gere === true;
      if (!CLES.includes(k)) return res.status(400).json({ error: 'Onglet inconnu.' });
      const u = uid && await store.get('_users/' + uid);
      if (!u) return res.status(404).json({ error: 'Compte introuvable.' });
      const d = await lire(), s = new Set(liste(d, k));
      if (ok) s.add(uid); else s.delete(uid);
      await store.set(DOC, { ...d, [k]: [...s], at: new Date().toISOString() });
      audit(req.ctx, `${ONGLETS[k].nom} : ${ok ? 'ouvert à' : 'fermé à'} ${u.name || u.email}`, '_users/' + uid);
      res.json({ ok: true, gere: ok });
    }));
  }
  return { ongletsDe, garde, routes };
}

module.exports = { creer, ONGLETS, CLES, DOC };
