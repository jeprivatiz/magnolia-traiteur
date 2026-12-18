'use strict';
/* « 🏷 Modification prix et produit » (Jean-Luc, 2026-12-18) : journal des produits créés et des prix changés. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createJournal, differences } = require('../server/journal-produits');

const fauxStore = () => {
  const m = new Map();
  return { m, async get(k) { return m.get(k) ?? null; }, async set(k, v) { m.set(k, JSON.parse(JSON.stringify(v))); },
    async list(c) { return [...m].filter(([k]) => k.startsWith(c + '/')).map(([k, data]) => ({ id: k.slice(c.length + 1), data })); } };
};
const ROMAIN = { uid: 'u1', name: 'Romain GOUJON' };
const cat = produits => ({ rubriques: [{ slug: 'antillais', nom: 'Buffet antillais' }], byId: new Map(produits.map(p => [p.slug, p])), bySlug: new Map(produits.map(p => [p.slug, p])) });

test('différences : prix de vente, prix d’achat, options et autres champs', () => {
  const a = { titre: 'Accras', prixCents: 150, coutCents: 55, photos: [], groupes: [{ id: 'g', options: [{ id: 'o', label: 'Sauce', supCents: 50 }] }], updatedAt: 'x' };
  const b = { ...a, prixCents: 180, photos: [{ src: '/a.jpg' }], groupes: [{ id: 'g', options: [{ id: 'o', label: 'Sauce', supCents: 80 }] }], updatedAt: 'y' };
  const d = differences(a, b);
  assert.deepEqual(d.prix.map(x => [x.libelle, x.avant, x.apres]), [['Prix de vente', 150, 180], ['Supplément « Sauce »', 50, 80]]);
  assert.deepEqual(d.champs, ['Photos']); /* groupes : seul le supplément a changé, déjà compté dans les prix */
});

test('création puis réglages dans les 30 min = une seule ligne « créé » au prix final ; prix changé plus tard : départ gardé', async () => {
  const s = fauxStore(), J = createJournal(s, { log: { error() {} } });
  const p0 = { slug: 'accras', titre: 'Accras', rubrique: 'antillais', prixCents: 150, tva: 10, photos: [] };
  await J.noter(ROMAIN, 'accras', null, p0, { type: 'creation' });
  const p1 = { ...p0, prixCents: 170 };
  await J.noter(ROMAIN, 'accras', p0, p1);
  let r = await J.lignes({}, cat([p1]));
  assert.deepEqual(r.personnes, ['Romain GOUJON']);
  assert.equal(r.lignes.length, 1);
  assert.equal(r.lignes[0].type, 'creation');
  assert.deepEqual(r.lignes[0].prix.map(x => [x.libelle, x.avant, x.apres]), [['Prix de vente', null, 170]]);
  assert.deepEqual(r.lignes[0].alertes.sort(), ['achat', 'description', 'photo', 'unite'].sort());
  assert.equal(r.lignes[0].produit.rubrique, 'Buffet antillais');
  /* 40 min plus tard : nouvelle ligne ; deux changements rapprochés = une ligne, prix de départ gardé */
  for (const [k, v] of s.m) s.m.set(k, { ...v, at: new Date(Date.now() - 40 * 6e4).toISOString(), maj: new Date(Date.now() - 40 * 6e4).toISOString() });
  const p2 = { ...p1, prixCents: 190 }, p3 = { ...p2, prixCents: 210 };
  await J.noter(ROMAIN, 'accras', p1, p2); await J.noter(ROMAIN, 'accras', p2, p3);
  await J.noter(ROMAIN, 'accras', p3, { ...p3, updatedAt: 'z' }); /* rien de changé : rien de noté */
  r = await J.lignes({}, cat([p3]));
  assert.equal(r.lignes.length, 2);
  const mod = r.lignes.find(x => x.type === 'modification');
  assert.deepEqual(mod.prix.map(x => [x.avant, x.apres]), [[170, 210]]);
  assert.equal(mod.n, 2);
});

test('marge, filtre par personne et par date, case Vérifié', async () => {
  const s = fauxStore(), J = createJournal(s, { log: { error() {} } });
  const p = { slug: 'boudin', titre: 'Boudin', rubrique: 'antillais', prixCents: 220, coutCents: 110, tva: 10, unite: 'pièce', photos: [{ src: '/b.jpg' }], description: ['Boudin créole'] };
  await J.noter(ROMAIN, 'boudin', { ...p, prixCents: 200 }, p);
  await J.noter({ name: 'Jean-Luc BERNARD' }, 'boudin', p, { ...p, coutCents: 120 });
  let r = await J.lignes({ par: 'Romain GOUJON' }, cat([p]));
  assert.equal(r.lignes.length, 1);
  assert.equal(r.lignes[0].produit.margePct, 50);
  assert.deepEqual(r.lignes[0].alertes, []);
  assert.equal((await J.lignes({ du: '2000-01-01', au: '2000-01-02' }, cat([p]))).lignes.length, 0);
  await J.verifier(r.lignes[0].id, { name: 'Jean-Luc BERNARD' });
  r = await J.lignes({ par: 'Romain GOUJON' }, cat([p]));
  assert.equal(r.lignes[0].verifie.par, 'Jean-Luc BERNARD');
  /* une ligne vérifiée n'est plus complétée : le geste suivant ouvre une nouvelle ligne */
  await J.noter(ROMAIN, 'boudin', p, { ...p, prixCents: 240 });
  assert.equal((await J.lignes({ par: 'Romain GOUJON' }, cat([p]))).lignes.length, 2);
});

test('suppression notée, fiche introuvable signalée', async () => {
  const s = fauxStore(), J = createJournal(s, { log: { error() {} } });
  await J.noter(ROMAIN, 'vieux', { slug: 'vieux', titre: 'Vieux produit', prixCents: 100 }, null, { type: 'suppression' });
  const { lignes } = await J.lignes({}, cat([]));
  assert.equal(lignes[0].type, 'suppression'); assert.deepEqual(lignes[0].alertes, ['supprime']);
});
