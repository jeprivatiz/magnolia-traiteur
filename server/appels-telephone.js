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

/* case « 👥 Ancien client » (Jean-Luc, 2026-12-20) : même principe, nombre de demandes d'anciens clients tapé à la main */
const DOC_ANCIEN = '_saisieManuelle/ancien';

/* voit(ctx) : seules les personnes autorisées à voir le cadre lisent et tapent ces nombres (server/sources-acces.js) */
function routes(A, { store, sameSite, json, wrap, audit, voit = async () => true }) {
  const lire = async p => (await store.get(p)) || { jours: {} };
  const tout = async () => ({ jours: (await lire(DOC)).jours || {}, ancien: (await lire(DOC_ANCIEN)).jours || {} });
  A.get('/appels-telephone', wrap(async (req, res) => res.set('Cache-Control', 'no-store').json((await voit(req.ctx)) ? { voir: true, ...(await tout()) } : { voir: false })));
  A.post('/appels-telephone', sameSite, json, wrap(async (req, res) => {
    if (!(await voit(req.ctx))) return res.status(403).json({ error: 'Ces chiffres sont réservés aux personnes choisies par le propriétaire.' });
    const jour = String(req.body?.jour || ''), n = nombre(req.body?.n), ancien = req.body?.type === 'ancien', p = ancien ? DOC_ANCIEN : DOC;
    if (!jourOk(jour)) return res.status(400).json({ error: 'Date invalide.' });
    if (n == null) return res.status(400).json({ error: `Tapez un nombre entre 0 et ${MAX}.` });
    const doc = await lire(p), jours = { ...(doc.jours || {}) };
    const avant = jours[jour]?.n;
    if (n === 0) delete jours[jour];
    else jours[jour] = { n, par: req.ctx.name || req.ctx.email || '', at: new Date().toISOString() };
    await store.set(p, { ...doc, jours });
    audit(req.ctx, `${ancien ? 'anciens clients' : 'appels téléphoniques'} du ${jour} : ${avant ?? 0} → ${n}`, p);
    res.json({ ok: true, ...(await tout()) });
  }));
}

/* reprise unique (Jean-Luc, 2026-12-20) : « mets-moi d'office 5 appels sur tous les derniers jours depuis la création du site »,
   c'est une moyenne. Du jour de la première demande du nouveau site (au plus tôt le 21/11/2026, mise en ligne de l'aperçu)
   jusqu'à HIER ; aujourd'hui et la suite sont tapés à la main. Un jour déjà rempli n'est jamais remplacé. */
const DEBUT_SITE = '2026-11-21', MOYENNE = 4; /* 5 au départ, ramené à 4 par Jean-Luc le 2026-12-20 (« plus proche de la réalité ») */
const jourParis = d => new Date(d).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
function joursMoyenne(premiere, maintenant = new Date()) {
  const debut = premiere && premiere > DEBUT_SITE ? premiere : DEBUT_SITE, hier = jourParis(maintenant.getTime() - 864e5), out = [];
  for (let d = new Date(debut + 'T12:00:00Z'); d.toISOString().slice(0, 10) <= hier; d = new Date(d.getTime() + 864e5)) out.push(d.toISOString().slice(0, 10));
  return out;
}
async function repriseMoyenne(store, maintenant = new Date()) {
  if (await store.get('_migr/appelsTelMoyenne1')) return null;
  const dem = await store.list('demandes').catch(() => []);
  const premiere = dem.map(x => x.data?.createdAt).filter(Boolean).map(jourParis).filter(j => j >= DEBUT_SITE).sort()[0] || DEBUT_SITE;
  const doc = (await store.get(DOC)) || { jours: {} }, jours = { ...(doc.jours || {}) }, at = new Date().toISOString();
  let n = 0;
  for (const j of joursMoyenne(premiere, maintenant)) if (!jours[j]) { jours[j] = { n: MOYENNE, par: `Moyenne (${MOYENNE} par jour)`, at }; n++; }
  await store.set(DOC, { ...doc, jours });
  await store.set('_migr/appelsTelMoyenne1', { at, depuis: premiere, jours: n });
  return { depuis: premiere, jours: n };
}
/* correction unique : les jours posés à 5 par la première reprise passent à 4 ; un chiffre tapé à la main n'est pas touché */
async function moyenneA4(store) {
  if (await store.get('_migr/appelsTelMoyenne4')) return null;
  const doc = await store.get(DOC), jours = { ...(doc?.jours || {}) }, at = new Date().toISOString();
  let n = 0;
  for (const [j, v] of Object.entries(jours)) if (v?.n === 5 && /^Moyenne \(5 par jour\)$/.test(v.par || '')) { jours[j] = { n: MOYENNE, par: `Moyenne (${MOYENNE} par jour)`, at }; n++; }
  if (n) await store.set(DOC, { ...doc, jours });
  await store.set('_migr/appelsTelMoyenne4', { at, jours: n });
  return { jours: n };
}

/* reprise unique (Jean-Luc, 2026-12-20) : 13 anciens clients en novembre 2026, chiffre relevé dans Teamleader.
   Posé en un seul nombre sur le 30/11 (le mois compte juste ; la vue jour par jour montre les 13 ce jour-là).
   Rien n'est fait si novembre a déjà des chiffres tapés à la main. */
async function anciensNovembre(store) {
  if (await store.get('_migr/anciensNovembre2026')) return null;
  const doc = (await store.get(DOC_ANCIEN)) || { jours: {} }, jours = { ...(doc.jours || {}) }, at = new Date().toISOString();
  const deja = Object.keys(jours).some(j => j.startsWith('2026-11-'));
  if (!deja) { jours['2026-11-30'] = { n: 13, par: 'Teamleader (total de novembre)', at }; await store.set(DOC_ANCIEN, { ...doc, jours }); }
  await store.set('_migr/anciensNovembre2026', { at, pose: !deja });
  return { pose: !deja };
}

module.exports = { anciensNovembre, DOC, DOC_ANCIEN, MAX, jourOk, nombre, total, joursMoyenne, repriseMoyenne, moyenneA4, routes };
