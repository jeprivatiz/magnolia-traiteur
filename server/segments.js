/* Segments de la recherche par règles (Jean-Luc, 2026-12-14, façon Teamleader « Ajouter segment ») :
   un segment = un nom + des règles (public/admin/regles.js). Privé = visible seulement par celui qui l'a créé ;
   sinon partagé avec toute l'équipe. Seul l'auteur (ou un administrateur) peut le modifier ou l'effacer.
   Aussi : les affaires de l'ancien CRM (Teamleader) pour la recherche, avec la même règle de visibilité que le reste. */
const crypto = require('crypto');

const s = (v, n) => String(v ?? '').trim().slice(0, n);
function propre(b) {
  const regles = (Array.isArray(b?.regles) ? b.regles : []).slice(0, 40).map(r => ({ c: s(r?.c, 30), op: s(r?.op, 20), v: s(r?.v, 200), v2: s(r?.v2, 200) })).filter(r => /^[a-zA-Z]{1,30}$/.test(r.c));
  return { nom: s(b?.nom, 80), prive: b?.prive !== false, combi: b?.combi === 'ou' ? 'ou' : 'et', regles };
}
/* les champs gardés d'une affaire : de quoi chercher et afficher, rien de plus */
const CHAMPS_AFFAIRE = ['id', 'cle', 'clientId', 'client', 'societe', 'email', 'tel', 'ville', 'cp', 'titre', 'evenement', 'age', 'dateEvt', 'invites', 'lieu', 'ajouteLe', 'accepteLe', 'refuseLe', 'statut', 'motif', 'montantHtCents', 'factureHtCents', 'margeHtCents', 'source', 'commercial'];

function routes(A, { store, wrap, json, sameSite, audit, affairesVisibles }) {
  const lesSegments = async () => (await store.list('_segments')).map(x => ({ ...x.data, id: x.data?.id || x.id })).filter(x => x && x.nom);
  const voit = (req, g) => !g.prive || g.uid === req.ctx.uid;
  const peutModifier = (req, g) => g.uid === req.ctx.uid || !!req.ctx.droits?.admin;
  const sortie = (req, g) => ({ id: g.id, nom: g.nom, prive: !!g.prive, combi: g.combi, regles: g.regles, auteur: g.auteur || '', moi: g.uid === req.ctx.uid, modifiable: peutModifier(req, g), at: g.updatedAt || g.createdAt });

  A.get('/segments', wrap(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json((await lesSegments()).filter(g => voit(req, g)).sort((a, b) => a.nom.localeCompare(b.nom, 'fr')).map(g => sortie(req, g)));
  }));
  A.post('/segments', sameSite, json, wrap(async (req, res) => {
    const b = propre(req.body);
    if (!b.nom) return res.status(400).json({ error: 'Donnez un nom au segment.' });
    if (!b.regles.length) return res.status(400).json({ error: 'Ajoutez au moins une règle.' });
    const now = new Date().toISOString();
    let g = req.body?.id ? await store.get('_segments/' + s(req.body.id, 40)) : null;
    if (g && !peutModifier(req, g)) return res.status(403).json({ error: 'Seule la personne qui a créé ce segment peut le modifier.' });
    g = g ? { ...g, ...b, updatedAt: now } : { id: crypto.randomBytes(6).toString('hex'), ...b, uid: req.ctx.uid, auteur: req.ctx.name || '', createdAt: now };
    await store.set('_segments/' + g.id, g);
    audit?.(req.ctx, `Segment « ${g.nom} » enregistré (${g.prive ? 'privé' : 'partagé'})`, '_segments/' + g.id);
    res.json(sortie(req, g));
  }));
  A.delete('/segments/:id', sameSite, wrap(async (req, res) => {
    const g = await store.get('_segments/' + s(req.params.id, 40));
    if (!g) return res.status(404).json({ error: 'Segment introuvable.' });
    if (!peutModifier(req, g)) return res.status(403).json({ error: 'Seule la personne qui a créé ce segment peut l’effacer.' });
    await store.delete('_segments/' + g.id);
    audit?.(req.ctx, `Segment « ${g.nom} » effacé`, '_segments/' + g.id);
    res.json({ ok: true });
  }));
  /* affaires de l'ancien CRM pour la recherche par règles : « seulement ses opportunités » respecté (affairesVisibles) */
  A.get('/regles/affaires', wrap(async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const L = await affairesVisibles(req);
    res.json(L.map(a => Object.fromEntries(CHAMPS_AFFAIRE.filter(k => a[k] != null && a[k] !== '').map(k => [k, a[k]]))));
  }));
}

module.exports = { routes, propre };
