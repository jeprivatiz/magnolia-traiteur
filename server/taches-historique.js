'use strict';
/*
 * « 📊 Historique » de Mes tâches (Jean-Luc, 2026-12-30 : « tout ce à quoi j'ai répondu d'une date à une date, la semaine d'avant…
 * pour voir la masse de travail, pour moi et pour tous les autres »).
 * Une ligne = une tâche cochée faite (`faitLe`), un passage d'une tâche qui se répète (`passages`), ou une réponse écrite sous une tâche.
 * - Chacun voit le détail des siennes.
 * - Le propriétaire voit en plus les CHIFFRES de chaque personne ; le texte seulement pour les tâches qu'il lui a confiées
 *   ou qu'il a reçues d'elle : les autres restent personnelles.
 * - Une tâche supprimée ne compte pas ; seuls restent les passages déjà faits d'une tâche répétée qu'on a arrêtée.
 */
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const jourParis = ms => new Date(ms).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
const heureParis = ms => new Date(ms).toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' });
const plus = (j, n) => { const d = new Date(j + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const valide = j => DATE.test(j || '') && !isNaN(Date.parse(j + 'T12:00:00Z')) && plus(j, 0) === j;

/* passages d'une tâche répétée ; avant le 30/12/2026 seul le dernier était gardé (derniereFois) */
const passagesDe = t => (Array.isArray(t.passages) && t.passages.length ? t.passages : t.derniereFois ? [t.derniereFois] : []);
const ajoutPassage = (t, iso) => [...passagesDe(t), iso].slice(-2000);

/* tout ce qui a été traité, toutes personnes confondues : { uid, type, at, jour, t } */
function lignes(taches) {
  const l = [];
  const pousse = (uid, type, at, t, r) => { const ms = Date.parse(at || ''); if (uid && ms) l.push({ uid, type, at, jour: jourParis(ms), t, r }); };
  for (const t of taches) {
    if (!t) continue;
    for (const p of passagesDe(t)) pousse(t.uid, 'faite', p, t);
    if (t.efface) continue;
    if (t.fait) pousse(t.uid, 'faite', t.faitLe, t);
    for (const r of t.reponses || []) pousse(r.uid, 'reponse', r.at, t, r);
  }
  return l;
}
const dans = (l, du, au) => l.filter(x => x.jour >= du && x.jour <= au);
const compte = l => ({ faites: l.filter(x => x.type === 'faite').length, reponses: l.filter(x => x.type === 'reponse').length });

function historique({ taches, equipe = [], moi, qui = moi, du, au, proprio = false, aujourdhui }) {
  const noms = Object.fromEntries(equipe.map(u => [u.id, u.nom]));
  const n = Math.round((Date.parse(au) - Date.parse(du)) / 864e5) + 1, avantDu = plus(du, -n), avantAu = plus(du, -1);
  const tout = lignes(taches), periode = dans(tout, du, au), avant = dans(tout, avantDu, avantAu);
  const jours = {};
  for (const x of periode.filter(y => y.uid === qui).sort((a, b) => Date.parse(b.at) - Date.parse(a.at))) {
    const j = jours[x.jour] ||= { jour: x.jour, faites: 0, reponses: 0, privees: 0, lignes: [] };
    j[x.type === 'faite' ? 'faites' : 'reponses']++;
    if (qui !== moi && x.t.uid !== moi && x.t.deUid !== moi) { j.privees++; continue; }
    j.lignes.push({ type: x.type, heure: heureParis(Date.parse(x.at)), titre: x.t.titre || '', repete: !!x.t.repete,
      ...(x.r ? { texte: x.r.texte } : {}),
      ...(x.t.deUid && x.t.uid === qui ? { de: x.t.deNom || '' } : {}), ...(x.t.uid !== qui ? { pour: noms[x.t.uid] || '' } : {}) });
  }
  const r = { du, au, avantDu, avantAu, qui, moi, aujourdhui, total: compte(periode.filter(x => x.uid === qui)), avant: compte(avant.filter(x => x.uid === qui)), jours: Object.values(jours) };
  if (proprio) {
    const encours = taches.filter(t => t && !t.fait && !t.efface);
    r.equipe = equipe.map(u => {
      const e = encours.filter(t => t.uid === u.id), c = compte(periode.filter(x => x.uid === u.id)), a = compte(avant.filter(x => x.uid === u.id));
      return { id: u.id, nom: u.nom, ...c, avant: a.faites, aFaire: e.length, retard: e.filter(t => t.date && t.date < aujourdhui).length, actif: !u.coupe };
    }).filter(u => u.actif || u.faites || u.reponses).sort((a, b) => b.faites + b.reponses - a.faites - a.reponses || a.nom.localeCompare(b.nom, 'fr'));
  }
  return r;
}

function routes(A, { store, wrap, equipe, estProprio }) {
  A.get('/taches/historique', wrap(async (req, res) => {
    const auj = jourParis(Date.now()), moi = req.ctx.uid, proprio = !!estProprio(req.ctx);
    let du = String(req.query.du || ''), au = String(req.query.au || '');
    if (!valide(du) || !valide(au)) return res.status(400).json({ error: 'Choisissez une date de début et une date de fin.' });
    if (du > au) [du, au] = [au, du];
    if (Date.parse(au) - Date.parse(du) > 1100 * 864e5) return res.status(400).json({ error: 'Choisissez une période de 3 ans au plus.' });
    const qui = String(req.query.qui || '') || moi, eq = await equipe(true);
    if (qui !== moi && !proprio) return res.status(403).json({ error: 'Chacun ne voit que ses propres tâches.' });
    if (qui !== moi && !eq.some(u => u.id === qui)) return res.status(404).json({ error: 'Personne introuvable dans l’équipe.' });
    res.set('Cache-Control', 'no-store').json(historique({ taches: (await store.list('taches')).map(d => d.data), equipe: eq, moi, qui, du, au, proprio, aujourdhui: auj }));
  }));
}

module.exports = { historique, routes, ajoutPassage, lignes };
