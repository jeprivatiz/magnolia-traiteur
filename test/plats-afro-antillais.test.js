'use strict';
/* Poisson braisé, riz djondjon, crevettes, sauce chien, sauce arachide + ajout unique au devis D-2026-0326 (Jean-Luc, 2026-12-25) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const M = require('../server/plats-afro-antillais');

const silence = { log() {}, warn() {}, error() {}, info() {} };
const envDe = dir => ({ DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' });
const faux = docs => { const m = new Map(Object.entries(docs)); return { m, get: async k => m.get(k) ?? null, set: async (k, v) => { m.set(k, v); }, list: async c => [...m].filter(([k]) => k.startsWith(c + '/')).map(([k, data]) => ({ id: k.slice(c.length + 1), data })) }; };
const devis = (statut = 'brouillon') => ({ numero: M.NUMERO, statut, lignes: [
  { type: 'titre', designation: 'Buffet & cocktail' }, { produit: 'poulet-yassa-300-g', designation: 'Poulet yassa', qte: 70, puCents: 1690 },
  { produit: 'riz-blanc', designation: 'Riz blanc', qte: 70, puCents: 290 }, { type: 'titre', designation: 'Options' }] });
const BOUCANE = { slug: M.BOUCANE, titre: 'Cuisse de poulet boucané', prixCents: 990, coutCents: 440, unite: 'portion', tva: 10 };

test('fiches : prix, achat sous la vente, photos présentes, textes SEO à la bonne longueur', () => {
  assert.equal(M.PRODUITS.length, 5);
  for (const x of M.PRODUITS) {
    const f = M.fiche(x, 'n');
    assert.ok(f.coutCents < f.prixCents && f.min === 5, f.slug);
    assert.ok(f.seoTitre.length <= 60 && f.seoDescription.length <= 160, f.slug);
    for (const p of f.photos) assert.ok(fs.existsSync(path.join(__dirname, '../public', p.src)), p.src);
  }
  assert.ok(M.fiche(M.PRODUITS.find(x => /arachide/.test(x.slug)), 'n').allergenes.includes('Arachides'));
});

test('devis en brouillon : les 6 lignes ajoutées une seule fois, au bon endroit', async () => {
  const s = faux({ 'devis/v1': devis(), ['produits/' + M.BOUCANE]: BOUCANE });
  await M.creerPlatsAfroAntillais(s);
  assert.equal(await M.ajouterAuDevis(s), true);
  const L = s.m.get('devis/v1').lignes;
  assert.deepEqual(L.map(l => l.produit || l.designation), ['Buffet & cocktail', 'poulet-yassa-300-g', 'poisson-braise-300-g', 'riz-blanc', 'riz-djondjon-200-g', M.BOUCANE, 'crevettes-antillaises-250-g', 'sauce-chien-50-g', 'sauce-arachide-100-g', 'Options']);
  assert.ok(L.filter(l => l.produit).every(l => l.qte === 70 && l.puCents > 0));
  assert.equal(s.m.get('devis/v1').statut, 'brouillon');
  assert.equal(await M.ajouterAuDevis(s), false);
  assert.equal(s.m.get('devis/v1').lignes.length, L.length);
});

test('devis déjà envoyé : jamais modifié ; fiche déjà remplie : jamais réécrite', async () => {
  const s = faux({ 'devis/v1': devis('envoye'), 'produits/sauce-chien-50-g': { slug: 'sauce-chien-50-g', prixCents: 999 } });
  await M.creerPlatsAfroAntillais(s);
  assert.equal(await M.ajouterAuDevis(s), false);
  assert.equal(s.m.get('devis/v1').lignes.length, 4);
  assert.equal(s.m.get('produits/sauce-chien-50-g').prixCents, 999);
});

test('quantités : accompagnements et sauces à 135, plats à 70, quantité retapée gardée, jamais après l’envoi', async () => {
  const s = faux({ 'devis/v1': devis(), ['produits/' + M.BOUCANE]: BOUCANE });
  await M.creerPlatsAfroAntillais(s); await M.ajouterAuDevis(s);
  s.m.get('devis/v1').lignes.find(l => l.produit === 'sauce-chien-50-g').qte = 100;
  assert.equal(await M.quantitesDuDevis(s), true);
  const q = Object.fromEntries(s.m.get('devis/v1').lignes.filter(l => l.produit).map(l => [l.produit, l.qte]));
  assert.deepEqual(q, { 'poulet-yassa-300-g': 70, 'poisson-braise-300-g': 70, 'riz-blanc': 135, 'riz-djondjon-200-g': 135, [M.BOUCANE]: 70, 'crevettes-antillaises-250-g': 70, 'sauce-chien-50-g': 100, 'sauce-arachide-100-g': 135 });
  assert.equal(await M.quantitesDuDevis(s), false);
  const e = faux({ 'devis/v1': devis('envoye') });
  assert.equal(await M.quantitesDuDevis(e), false);
  assert.equal(e.m.get('devis/v1').lignes.find(l => l.produit === 'riz-blanc').qte, 70);
});

test('rubriques Plats / Accompagnements / Sauces, Personnel à part, plats à 40, et le bouton « Ranger » ne les défait pas', async () => {
  const SEC = require('../public/js/devis-sections.js');
  const s = faux({ 'devis/v1': devis(), ['produits/' + M.BOUCANE]: BOUCANE });
  s.m.get('devis/v1').lignes.push({ designation: 'Bain-marie', produit: 'bain', qte: 8, puCents: 2900 }, { designation: 'Personnel de service', personnel: true, qte: 24, puCents: 4188 }, { designation: 'Maître d’hôtel', produit: 'maitre-d-hotel', qte: 4, puCents: 6000 });
  await M.creerPlatsAfroAntillais(s); await M.ajouterAuDevis(s); await M.quantitesDuDevis(s);
  assert.equal(await M.rubriquesDuDevis(s), true);
  const L = s.m.get('devis/v1').lignes;
  const vu = L.map(l => l.type === 'titre' ? '# ' + l.designation : `${l.qte} ${l.produit || l.designation}`);
  const nourriture = ['# Plats', '40 poulet-yassa-300-g', '40 poisson-braise-300-g', '40 ' + M.BOUCANE, '40 crevettes-antillaises-250-g',
    '# Accompagnements', '75 riz-blanc', '135 riz-djondjon-200-g', '# Sauces', '135 sauce-chien-50-g', '135 sauce-arachide-100-g'];
  assert.deepEqual(vu, [...nourriture, '# Personnel', '24 Personnel de service', '4 maitre-d-hotel', '# Options', '8 bain']);
  const range = SEC.ranger(L, slug => ({ rubrique: { bain: 'indispensables', 'maitre-d-hotel': 'personnel' }[slug] || 'saveurs-du-monde' }));
  assert.deepEqual(range.map(l => l.type === 'titre' ? '# ' + l.designation : `${l.qte} ${l.produit || l.designation}`), vu);
  assert.equal(await M.rubriquesDuDevis(s), false);
  assert.equal(await M.quantitesFinales(s), true);
  const q = Object.fromEntries(s.m.get('devis/v1').lignes.map(l => [l.produit, l.qte]));
  assert.deepEqual([q['riz-djondjon-200-g'], q['riz-blanc'], q['sauce-chien-50-g'], q['sauce-arachide-100-g']], [75, 75, 70, 70]);
  assert.equal(await M.quantitesFinales(s), false);
});

test('en ligne : les 5 fiches s’ouvrent avec leur prix, sans prix d’achat', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: envDe(dir), noTimers: true, log: silence });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  try {
    for (const x of M.PRODUITS) {
      const liste = await (await fetch(`${base}/saveurs-du-monde/${x.sous}`)).text();
      const url = liste.match(new RegExp(`href="([^"]*/${x.slug})"`))?.[1];
      assert.ok(url, x.slug + ' absent de sa page');
      const r = await fetch(base + url), h = await r.text();
      assert.equal(r.status, 200);
      assert.ok(h.includes((x.prixCents / 100).toFixed(2).replace('.', ',')), x.slug);
      assert.doesNotMatch(h, /coutCents/);
    }
  } finally { srv.close(); }
});
