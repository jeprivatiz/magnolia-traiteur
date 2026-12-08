'use strict';
/* 4 photos de Jean-Luc ajoutées à la galerie de la fiche « Menu Élégance » (Jean-Luc, 2026-12-08) :
   pièces salées, pièces salées 2, verrines et blinis de la mer, pièces sucrées.
   Ajoutées après les photos déjà en place (rien n'est retiré), une seule fois.
   Nom dans la Médiathèque (et texte pour Google) : « Photo menu Élégance 1 » à « 4 ».
   La fiche a été créée dans le back-office (elle n'est pas dans le code) : on la cherche par son titre. */

const PHOTOS = [1, 2, 3, 4].map(n => ({ src: `/site/c/menu-elegance/photo-menu-elegance-${n}.webp`, alt: `Photo menu Élégance ${n}` }));

const net = s => String(s || '').replace(/\*\*/g, '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/* la fiche la plus probable : titre avec « élégance » (hors pièce montée et petits fours),
   de préférence « menu élégance », puis une fiche non fusionnée, visible, la plus récente */
function ficheElegance(produits) {
  const c = produits.filter(({ data: p }) => p && !p.fusionneDans && /\belegance\b/.test(net(p.titre)) && !/piece montee|petits? fours?/.test(net(p.titre)) && !/^piece-montee/.test(p.slug || ''));
  const score = p => (/\bmenu elegance\b/.test(net(p.titre)) ? 100 : /\bmenu\b/.test(net(p.titre)) ? 50 : 0) + (p.statut === 'masque' ? 0 : 5);
  c.sort((a, b) => score(b.data) - score(a.data) || String(b.data.updatedAt || b.data.createdAt || '').localeCompare(String(a.data.updatedAt || a.data.createdAt || '')));
  return c[0] || null;
}

async function photosMenuElegance(store) {
  if (await store.get('_migr/menuElegancePhotos1')) return false;
  const f = ficheElegance(await store.list('produits'));
  if (!f) { console.log('[demarrage] Menu Élégance : fiche introuvable, photos ajoutées au prochain démarrage'); return false; }
  const p = f.data, deja = new Set((p.photos || []).map(x => x?.src));
  const ajout = PHOTOS.filter(x => !deja.has(x.src)).map(x => ({ ...x }));
  await store.set('produits/' + f.id, { ...p, photos: [...(p.photos || []), ...ajout], updatedAt: new Date().toISOString() });
  /* nom dans la Médiathèque (recherche + texte alternatif Google), sans écraser un nom tapé entre-temps */
  const M = (await store.get('site/medias')) || {}, noms = { ...(M.noms || {}) };
  for (const x of PHOTOS) if (!noms[x.src]) noms[x.src] = x.alt;
  await store.set('site/medias', { ...M, noms, caches: M.caches || [] });
  await store.set('_migr/menuElegancePhotos1', { at: new Date().toISOString(), fiche: f.id, titre: String(p.titre || ''), ajoutees: ajout.length });
  console.log(`[demarrage] Menu Élégance : ${ajout.length} photo(s) ajoutée(s) à « ${String(p.titre || '').replace(/\*\*/g, '')} » (${f.id})`);
  return true;
}

module.exports = { photosMenuElegance, ficheElegance, PHOTOS };
