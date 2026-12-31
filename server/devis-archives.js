'use strict';
/* Devis › « 🗄 Archivés » (Jean-Luc, 2026-12-31 : « quand on supprime un devis, laisse-le quand même dans archivé »).
   Un devis supprimé quitte la collection `devis` (listes, chiffres, relances, lien du client) et reste entier dans la corbeille
   `_corbeille/devis-…` : cet écran montre ces devis-là, permet de les relire et de les remettre dans la liste. */
const { totaux } = require('./devis');

module.exports = function devisArchives({ A, store, wrap, sameSite, json, refus, visibles, nomCle, audit, cat, views, apres }) {
  const BASE = '/actions/devis-archives';
  /* même règle que la liste des devis : un commercial ne voit que les siens et ceux sans commercial */
  const filtre = async req => {
    const vis = await visibles(req); if (!vis) return () => true;
    const dem = new Map((await store.list('demandes')).map(x => [x.data?.id || x.id, x.data]));
    return d => { const n = nomCle(d.commercial) || nomCle(dem.get(d.demandeId)?.commercial); return !n || vis.moi.has(n); };
  };
  const lire = async (req, cle) => {
    const c = /^devis-[\w.-]{3,110}$/.test(cle) ? await store.get('_corbeille/' + cle) : null;
    return c?.data && !c.restaure && String(c.path).startsWith('devis/') && (await filtre(req))(c.data) ? c : null;
  };

  A.get(BASE, wrap(async (req, res) => {
    const ok = await filtre(req), enListe = new Set((await store.list('devis')).map(x => 'devis/' + x.id)), par = new Map();
    for (const x of await store.list('_corbeille')) {
      const c = x.data, d = c?.data;
      if (!d || c.restaure || !String(c.path).startsWith('devis/') || enListe.has(c.path) || !ok(d)) continue;
      const deja = par.get(c.path); if (deja && deja.le >= String(c.at || '')) continue; /* supprimé deux fois : la dernière version */
      par.set(c.path, { cle: x.id, numero: d.numero || '', client: d.clientNom || d.client?.nom || '', type: d.evenement?.type || '', date: d.evenement?.date || '', invites: d.evenement?.invites || '',
        commercial: d.commercial?.nom || '', statut: d.statut || 'brouillon', ttcCents: totaux(d).ttcCents, createdAt: d.createdAt || '', par: c.par || '', le: String(c.at || '') });
    }
    res.set('Cache-Control', 'no-store').json([...par.values()].sort((a, b) => b.le.localeCompare(a.le)));
  }));

  A.get(BASE + '/:cle/apercu', wrap(async (req, res) => {
    const c = await lire(req, req.params.cle); if (!c) return res.status(404).send('Devis archivé introuvable.');
    const d = c.data;
    res.set('Cache-Control', 'no-store').send(views.devisPage(await cat.get(), d, totaux(d), { apercu: true, client: d.clientId ? await store.get('clients/' + d.clientId) : null, demande: d.demandeId ? await store.get('demandes/' + d.demandeId) : null }));
  }));

  A.post(BASE + '/:cle/restaurer', sameSite, json, wrap(async (req, res) => {
    if (!req.ctx.droits.effacerDevis) return refus(res, 'effacerDevis');
    const c = await lire(req, req.params.cle); if (!c) return res.status(404).json({ error: 'Devis archivé introuvable.' });
    if (await store.get(c.path)) return res.status(409).json({ error: 'Ce devis est déjà dans la liste.' });
    await store.set(c.path, c.data);
    await store.set('_corbeille/' + req.params.cle, { ...c, restaure: { le: new Date().toISOString(), par: req.ctx.name || '' } });
    apres();
    audit(req.ctx, 'devis remis dans la liste (depuis Archivés)', c.path, c.data.numero || '');
    res.json({ ok: true, id: c.path.split('/')[1] });
  }));
};
