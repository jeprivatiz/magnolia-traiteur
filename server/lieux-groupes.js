'use strict';
/*
 * Regroupements des lieux de réception (Jean-Luc, 2026-12-09 : « Oui, crée les regroupements »).
 * Rangés dans la rubrique Lieux, champ à part (rubriques/lieux.groupesLieux, PAS .sous qui sert aux spécialités de plats partout) : { slug, nom, photo, statut, types: [...] }.
 * Un lieu entre dans un regroupement par son « Type de lieu » : un nouveau lieu s'y range tout seul.
 * Page /lieux : vignettes au-dessus des lieux, clic = /lieux?groupe=<slug> (compatible avec la recherche multicritère).
 */
const GROUPES = [
  { slug: 'croisieres-sur-la-seine', nom: 'Croisières sur la Seine', types: ['Bateau navigant'] },
  { slug: 'peniches-a-quai', nom: 'Péniches à quai', types: ['Péniche à quai'], photo: '/site/c/lieux/ancien-le-sans-souci-2.webp' },
  { slug: 'lofts-et-appartements', nom: 'Lofts et appartements', types: ['Loft', 'Appartement'], photo: '/site/c/lieux/ancien-le-loft-cache-2.webp' },
  { slug: 'demeures-et-jardins', nom: 'Demeures et jardins', types: ['Demeure', 'Jardin ou domaine'] },
  { slug: 'salles-de-reception', nom: 'Salles de réception', types: ['Salle de réception', 'Restaurant', 'Rooftop'], photo: '/site/c/lieux/ancien-la-terrasse-de-claire-1.webp' },
];

const visibles = L => (L || []).filter(l => l && l.statut !== 'masque');
const dansGroupe = (g, l) => !!g && (g.types || []).includes(l.type);
const lieuxDuGroupe = (g, L) => visibles(L).filter(l => dansGroupe(g, l));

/* photo de la vignette : 1re photo du lieu le plus fourni du groupe (les « En premier » d'abord) */
function photoDuGroupe(g, L) {
  const c = lieuxDuGroupe(g, L).filter(l => (l.photos || []).length).sort((a, b) => (b.maison ? 1 : 0) - (a.maison ? 1 : 0) || (b.photos.length - a.photos.length) || String(a.nom).localeCompare(String(b.nom), 'fr'));
  return c[0]?.photos[0] || '';
}

/* une fois (lieuxGroupes1) : crée les regroupements si la rubrique n'en a pas encore */
async function creerGroupes(store) {
  const R = await store.get('site/reglages'), rub = await store.get('rubriques/lieux');
  if (!R || R.lieuxGroupes1 || !rub) return { fait: false };
  if (!(rub.groupesLieux || []).length) {
    const L = (await store.list('lieux')).map(x => x.data);
    const existe = u => !!u && require('fs').existsSync(require('path').join(__dirname, '..', 'public', u));
    rub.groupesLieux = GROUPES.map(g => ({ ...g, statut: 'visible', photo: existe(g.photo) ? g.photo : photoDuGroupe(g, L) })); /* 3 photos choisies à l'œil (vue de la tour Eiffel, table dressée, salle éclairée) */
    await store.set('rubriques/lieux', rub);
  }
  await store.set('site/reglages', { ...(await store.get('site/reglages')), lieuxGroupes1: true });
  return { fait: true };
}

const slugDe = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
function nettoyer(G) {
  const vus = new Set();
  return (Array.isArray(G) ? G : []).slice(0, 30).map(g => {
    const nom = String(g?.nom || '').trim().slice(0, 80); if (!nom) return null;
    let slug = slugDe(g.slug || nom) || slugDe(nom), k = 2; const base = slug; while (vus.has(slug)) slug = base + '-' + k++; vus.add(slug);
    const photo = String(g.photo || '').trim().slice(0, 600);
    return { slug, nom, statut: g.statut === 'masque' ? 'masque' : 'visible', photo: /^(\/|https:\/\/)/.test(photo) ? photo : '', types: [...new Set((Array.isArray(g.types) ? g.types : []).map(t => String(t).trim().slice(0, 60)).filter(Boolean))].slice(0, 20) };
  }).filter(Boolean);
}
function routes(A, { store, cat, wrap, sameSite, json, audit }) {
  A.post('/lieux-groupes', sameSite, json, wrap(async (req, res) => {
    const rub = await store.get('rubriques/lieux'); if (!rub) return res.status(404).json({ error: 'Rubrique Lieux introuvable.' });
    const groupes = nettoyer(req.body?.groupes);
    await store.set('rubriques/lieux', { ...rub, groupesLieux: groupes, updatedAt: new Date().toISOString() });
    cat.invalidate(); audit(req.ctx, 'modification', 'rubriques/lieux', 'Regroupements des lieux : ' + groupes.map(g => g.nom).join(', '));
    res.json({ ok: true, groupes });
  }));
}

module.exports = { routes, nettoyer, GROUPES, dansGroupe, lieuxDuGroupe, photoDuGroupe, creerGroupes };
