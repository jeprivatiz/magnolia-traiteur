'use strict';
/*
 * Outils › « Repartir de zéro » (Jean-Luc, 2026-12-08) : avant le lancement, effacer les demandes de devis,
 * les devis (même signés), les factures de test et ce qui en dépend (bons de préparation, suivi des commandes
 * de plateaux, photos de prestation, paiements carte de test, liens des devis/factures), puis remettre la
 * numérotation à D-AAAA-0001.
 * On GARDE : catalogue, réglages, équipe, lieux, fiches clients et entreprises (import MADER compris),
 * historique Teamleader (affaires / facturesTl), rendez-vous, stock, journal d'activité.
 * Sécurité : réservé à l'Administrateur ; sauvegarde complète téléchargeable avant ; mot EFFACER à taper ;
 * une copie de tout ce qui est effacé est gardée dans _remiseAZero/<lot> (bouton « Tout remettre »).
 */

/* [collection, libellé] effacées entièrement */
const EFFACEES = [
  ['demandes', 'Nouvelles opportunités'],
  ['devis', 'Devis'],
  ['factures', 'Factures et avoirs'],
  ['prepas', 'Bons de préparation (Prépa de commande)'],
  ['prepasEtat', 'Cases cochées des bons de préparation'],
  ['prepasRetires', 'Bons de préparation retirés'],
  ['plateauxCommandes', 'Suivi des commandes de plateaux repas'],
  ['photoPresta', 'Fiches « Photo prestation » des événements (les photos restent dans la Médiathèque)'],
  ['_stripe', 'Paiements par carte de test'],
  ['_devistoken', 'Liens des devis envoyés'],
  ['_facturetoken', 'Liens des factures envoyées'],
];
/* fiches techniques sans intérêt pour Jean-Luc : effacées aussi, mais pas montrées dans la liste */
const TECH = new Set(['prepasEtat', 'prepasRetires', '_devistoken', '_facturetoken']);
const GARDEES = [
  ['clients', 'Fiches clients et prestataires (import MADER compris)'],
  ['entreprises', 'Entreprises'],
  ['produits', 'Produits du catalogue'],
  ['lieux', 'Lieux'],
  ['_users', 'Comptes de l’équipe'],
  ['affaires', 'Historique Teamleader (affaires 2017-2026)'],
  ['facturesTl', 'Historique Teamleader (factures)'],
  ['rdv', 'Appels et visios programmés'],
];
/* documents techniques jamais copiés dans la sauvegarde (sessions, liens de connexion à usage unique) */
const SANS_SAUVEGARDE = /^(_sessions|_csessions|_stsessions|_resets|_clinks)\//;

const compteurDevis = id => /^(devis|demande)-\d{4}$/.test(id);
const compteurFacture = id => /^(facture|avoir)-\d{4}$/.test(id);

function routes(app, A, { store, wrap, json, sameSite, audit, peut, rid }) {
  const fiches = async coll => (await store.list(coll)).filter(d => d && d.data);

  async function apercu() {
    const effacees = [];
    for (const [coll, libelle] of EFFACEES) {
      const l = await fiches(coll);
      const x = { coll, libelle, n: l.length, ...(TECH.has(coll) ? { tech: true } : {}) };
      if (coll === 'devis') x.signes = l.filter(d => d.data.statut === 'accepte').length;
      if (coll === 'factures') { x.avoirs = l.filter(d => d.data.type === 'avoir').length; x.numeros = l.map(d => d.data.numero).filter(Boolean).sort(); }
      effacees.push(x);
    }
    const gardees = [];
    for (const [coll, libelle] of GARDEES) gardees.push({ coll, libelle, n: (await fiches(coll)).length });
    const compteurs = (await fiches('compteurs')).map(d => ({ id: d.id, n: d.data.n || 0 })).filter(c => compteurDevis(c.id) || compteurFacture(c.id));
    const lots = (await store.list('_remiseAZero')).map(d => d.data).filter(d => d?.at)
      .map(({ docs, ...r }) => r).sort((a, b) => String(b.at).localeCompare(String(a.at)));
    return { effacees, gardees, compteurs, lots };
  }

  A.get('/remise-a-zero', peut('admin'), wrap(async (req, res) => res.set('Cache-Control', 'no-store').json(await apercu())));

  /* sauvegarde COMPLÈTE de la base (tout, pas seulement ce qui sera effacé), en un fichier JSON */
  A.get('/remise-a-zero/sauvegarde', peut('admin'), wrap(async (req, res) => {
    const nom = `magnolia-sauvegarde-complete-${new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-')}.json`;
    res.set('Cache-Control', 'no-store').set('Content-Disposition', `attachment; filename="${nom}"`).type('application/json; charset=utf-8');
    res.write(`{"site":"Magnolia Traiteur","le":${JSON.stringify(new Date().toISOString())},"documents":{`);
    let n = 0;
    for await (const [p, data] of store.tout()) {
      if (SANS_SAUVEGARDE.test(p)) continue;
      const ok = res.write((n++ ? ',' : '') + JSON.stringify(p) + ':' + JSON.stringify(data));
      if (!ok) await new Promise(r => res.once('drain', r));
    }
    res.end(`},"nb":${n}}`);
    audit(req.ctx, 'sauvegarde complète téléchargée', '_remiseAZero', `${n} documents`);
  }));

  A.post('/remise-a-zero', sameSite, json, peut('admin'), wrap(async (req, res) => {
    if (String(req.body?.confirmer || '').trim().toUpperCase() !== 'EFFACER') return res.status(400).json({ error: 'Tapez EFFACER pour confirmer.' });
    const factures = !!req.body?.numerosFactures;
    const lot = 'z_' + new Date().toISOString().slice(0, 10) + '_' + rid(6), at = new Date().toISOString(), par = req.ctx.name || req.ctx.email || '';
    const docs = [], nb = {};
    for (const [coll] of EFFACEES) {
      const l = await fiches(coll); nb[coll] = l.length;
      for (const d of l) docs.push([coll + '/' + d.id, d.data]);
    }
    const compteurs = (await fiches('compteurs')).filter(d => compteurDevis(d.id) || (factures && compteurFacture(d.id)));
    for (const d of compteurs) docs.push(['compteurs/' + d.id, d.data]);
    /* la copie d'abord : si quelque chose coupe pendant l'effacement, rien n'est perdu */
    await store.set('_remiseAZero/' + lot, { id: lot, at, par, nb, compteurs: compteurs.map(d => ({ id: d.id, n: d.data.n || 0 })), numerosFactures: factures, statut: 'effacé', docs });
    for (const [p] of docs) await store.delete(p);
    await store.flush?.();
    audit(req.ctx, 'repartir de zéro', '_remiseAZero/' + lot, Object.entries(nb).filter(([, n]) => n).map(([k, n]) => `${k} ${n}`).join(', ') + (factures ? ' · numéros factures remis à 1' : ''));
    res.json({ ok: true, lot, nb, ...(await apercu()) });
  }));

  /* tout remettre comme avant (n'écrase pas ce qui a été créé depuis sous le même chemin) */
  A.post('/remise-a-zero/:lot/remettre', sameSite, json, peut('admin'), wrap(async (req, res) => {
    const lot = String(req.params.lot), doc = await store.get('_remiseAZero/' + lot);
    if (!doc?.docs || doc.statut !== 'effacé') return res.status(404).json({ error: 'Rien à remettre.' });
    let remis = 0, gardes = 0;
    for (const [p, data] of doc.docs) {
      const deja = await store.get(p);
      if (deja && !p.startsWith('compteurs/')) { gardes++; continue; }
      if (p.startsWith('compteurs/') && deja && (deja.n || 0) > (data.n || 0)) continue;
      await store.set(p, data); remis++;
    }
    await store.set('_remiseAZero/' + lot, { ...doc, statut: 'remis', remisLe: new Date().toISOString() });
    audit(req.ctx, 'repartir de zéro annulé', '_remiseAZero/' + lot, `${remis} document(s) remis`);
    res.json({ ok: true, remis, gardes });
  }));
}

module.exports = { routes, EFFACEES, GARDEES };
