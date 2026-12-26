'use strict';
/*
 * Qui voit « 📊 Opportunités reçues par source » (Nouvelles opportunités) : chiffre d'affaires, marge, budget AdWords, sources.
 * Jean-Luc, 2026-12-26 : « que ça soit que moi ». Seul le propriétaire (compte ADMIN_EMAIL) le voit ; être administrateur ne suffit pas.
 * Il coche lui-même, dans le cadre, les autres personnes autorisées. Un seul document : _sourcesAcces = { oui: [uid], at }.
 */
const DOC = '_sourcesAcces';

function creer({ store, estProprio }) {
  const liste = async () => { const l = (await store.get(DOC))?.oui; return Array.isArray(l) ? l : []; };
  const voit = async ctx => !!ctx?.uid && (estProprio(ctx) || (await liste()).includes(ctx.uid));

  function routes(A, { sameSite, json, wrap, audit, proprio, droitsDe }) {
    A.get('/sources-acces', proprio, wrap(async (req, res) => {
      const oui = await liste();
      const L = (await store.list('_users')).filter(d => d.data && !d.data.disabled && d.id !== req.ctx.uid && !estProprio({ email: d.data.email }));
      res.set('Cache-Control', 'no-store').json(L.map(d => ({ id: d.id, nom: d.data.name || d.data.email, email: d.data.email, voit: oui.includes(d.id), tout: !!droitsDe(d.data).toutes }))
        .sort((a, b) => String(a.nom).localeCompare(String(b.nom), 'fr')));
    }));
    A.post('/sources-acces', sameSite, json, proprio, wrap(async (req, res) => {
      const uid = String(req.body?.uid || ''), u = uid && await store.get('_users/' + uid);
      if (!u) return res.status(404).json({ error: 'Compte introuvable.' });
      const oui = new Set(await liste()), ok = req.body?.voit === true;
      if (ok) oui.add(uid); else oui.delete(uid);
      await store.set(DOC, { oui: [...oui], at: new Date().toISOString() });
      audit(req.ctx, `Opportunités par source : ${ok ? 'visibles pour' : 'cachées à'} ${u.name || u.email}`, '_users/' + uid);
      res.json({ ok: true, voit: ok });
    }));
  }
  return { voit, liste, routes };
}

module.exports = { creer, DOC };
