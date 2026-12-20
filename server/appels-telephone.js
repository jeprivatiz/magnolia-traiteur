'use strict';
/*
 * Appels téléphoniques reçus (Jean-Luc, 2026-12-20) : le 07 63 66 98 92 affiché sur le site et dans Google Ads
 * fait venir 3 à 5 appels par jour. Ils n'arrivent pas tout seuls dans le CRM : quelqu'un tape, à n'importe quel
 * moment de la journée, le nombre d'appels reçus ce jour-là (lu sur le portable ou demandé au commercial).
 * Ce nombre prend la place de la case « Autres » de « 📊 Opportunités reçues par source » (Nouvelles opportunités),
 * sous le nom « 📞 Téléphone », et compte dans les pourcentages avec les autres sources.
 * Un seul document : _appelsTel/jours = { jours: { 'AAAA-MM-JJ': { n, par, at } } }.
 */
const DOC = '_appelsTel/jours';
const MAX = 500;

const jourOk = j => /^\d{4}-\d{2}-\d{2}$/.test(String(j || '')) && !isNaN(new Date(j + 'T12:00:00'));
const nombre = x => { const n = Math.round(Number(String(x ?? '').replace(',', '.'))); return Number.isFinite(n) && n >= 0 && n <= MAX ? n : null; };

/* total des appels entre deux jours (inclus) */
function total(jours, du, au) {
  let n = 0;
  for (const [j, v] of Object.entries(jours || {})) if (j >= du && j <= au) n += Number(v?.n) || 0;
  return n;
}

function routes(A, { store, sameSite, json, wrap, audit }) {
  const lire = async () => (await store.get(DOC)) || { jours: {} };
  A.get('/appels-telephone', wrap(async (req, res) => res.set('Cache-Control', 'no-store').json(await lire())));
  A.post('/appels-telephone', sameSite, json, wrap(async (req, res) => {
    const jour = String(req.body?.jour || ''), n = nombre(req.body?.n);
    if (!jourOk(jour)) return res.status(400).json({ error: 'Date invalide.' });
    if (n == null) return res.status(400).json({ error: `Tapez un nombre d’appels entre 0 et ${MAX}.` });
    const doc = await lire(), jours = { ...(doc.jours || {}) };
    const avant = jours[jour]?.n;
    if (n === 0) delete jours[jour];
    else jours[jour] = { n, par: req.ctx.name || req.ctx.email || '', at: new Date().toISOString() };
    await store.set(DOC, { ...doc, jours });
    audit(req.ctx, `appels téléphoniques du ${jour} : ${avant ?? 0} → ${n}`, DOC);
    res.json({ ok: true, jours });
  }));
}

module.exports = { DOC, MAX, jourOk, nombre, total, routes };
