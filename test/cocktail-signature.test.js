'use strict';
/* Cocktail Signature Magnolia, 20 pièces avec cassolette (Jean-Luc, 2026-12-09) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const C = require('../server/cocktail-signature');

const silence = { log() {}, warn() {}, error() {}, info() {} };
const envDe = dir => ({ DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' });

test('Cocktail Signature : 34,90 € TTC, achat 22 € HT, 10 personnes, 20 pièces, photos locales présentes', () => {
  const f = C.fiche('2026-12-09');
  assert.equal(f.prixCents, 3490);
  assert.equal(f.coutCents, 2420);
  assert.equal(f.min, 10);
  assert.equal(require('../server/composer-francais').pieces(f), 20);
  assert.ok(f.allergenes.includes('Crustacés') && f.allergenes.includes('Mollusques') && f.allergenes.includes('Sulfites'));
  for (const p of f.photos) if (!/^https:/.test(p.src)) assert.ok(fs.existsSync(path.join(__dirname, '../public', p.src)), p.src);
  assert.match(f.photos[0].alt, /cassolettes/i);
  const cas = f.groupes.find(g => g.id === 'cassolette');
  assert.equal(cas.options.find(o => o.id === 'risotto-saint-jacques').supCents, 100);
  /* homard dans les cassolettes (+ 5 €), plus de liste pour les mini-bouchées (Jean-Luc, 2026-12-09) */
  assert.equal(cas.options.length, 6);
  assert.equal(cas.options.find(o => /homard/.test(o.label)).supCents, 500);
  assert.equal(f.groupes.length, 1);
  /* 20 pièces = 11 salées + 1 cassolette + 2 mini-bouchées + 6 sucrées (Jean-Luc, 2026-12-09) */
  assert.match(f.extrait, /11 pièces salées/);
  assert.doesNotMatch(JSON.stringify(f), /12 pièces salées|12 salées/);
  assert.doesNotMatch(JSON.stringify(f), /confirmer|Repères/);
});

test('Cocktail Signature : en ligne dans Cocktails & buffets, classé par prix (avant le Grand Cocktail, plus cher), choix en listes déroulantes', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: envDe(dir), noTimers: true, log: silence });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const get = async u => (await fetch(base + u)).text();
    const liste = await get('/cocktails-buffets');
    assert.match(liste, /cocktail-signature-magnolia/);
    assert.ok(liste.indexOf('/cocktails-buffets/cocktail-signature-magnolia') < liste.indexOf('/cocktails-buffets/grand-cocktail-magnolia'));
    const h = await get('/cocktails-buffets/cocktail-signature-magnolia');
    assert.match(h, /Cocktail Signature Magnolia/);
    assert.match(h, /34,90/);
    assert.match(h, /Risotto Saint-Jacques/);
    assert.doesNotMatch(h, /coutCents|2420/);
  } finally { srv.close(); }
});

test('Cocktail Signature : 2e passage corrige une fiche déjà en ligne (11 salées, homard + 5 €), garde prix et photos', async () => {
  const m = new Map();
  const store = { get: async k => m.get(k) ?? null, set: async (k, v) => { m.set(k, v); } };
  const vieille = { ...C.fiche('2026-12-09'), extrait: '20 pièces par personne : 12 pièces salées', photos: [{ src: '/a.webp', alt: 'a' }], prixCents: 3490 };
  vieille.groupes = vieille.groupes.map(g => ({ ...g, options: g.options.map(o => ({ ...o, supCents: /homard/.test(o.id) ? 0 : o.supCents })) }));
  m.set('produits/' + C.SLUG, vieille);
  assert.equal(await C.corrigerCocktailSignature(store), true);
  const p = m.get('produits/' + C.SLUG);
  assert.match(p.extrait, /11 pièces salées/);
  assert.equal(p.groupes[0].options.find(o => /homard/.test(o.id)).supCents, 500);
  assert.deepEqual(p.photos, [{ src: '/a.webp', alt: 'a' }]);
  assert.equal(await C.corrigerCocktailSignature(store), false);
});

test('Cocktail Signature : 3e passage met le homard dans les cassolettes et retire la liste des mini-bouchées', async () => {
  const m = new Map();
  const store = { get: async k => m.get(k) ?? null, set: async (k, v) => { m.set(k, v); } };
  const vieille = { ...C.fiche('2026-12-09'), photos: [{ src: '/a.webp', alt: 'a' }] };
  vieille.groupes = [...vieille.groupes, { id: 'mini-bouchees', options: [{ id: 'cassolette-homard', supCents: 500 }] }];
  m.set('produits/' + C.SLUG, vieille);
  assert.equal(await C.homardDansCassolettes(store), true);
  const p = m.get('produits/' + C.SLUG);
  assert.deepEqual(p.groupes.map(g => g.id), ['cassolette']);
  assert.ok(p.groupes[0].options.some(o => o.id === 'cassolette-homard'));
  assert.doesNotMatch(p.sousPhoto.join(' '), /ou à la place/);
  assert.deepEqual(p.photos, [{ src: '/a.webp', alt: 'a' }]);
});

test('Cocktail Signature : 4e passage met les 2 photos de cassolettes en tête, sans doublon, autres photos gardées', async () => {
  const m = new Map();
  const store = { get: async k => m.get(k) ?? null, set: async (k, v) => { m.set(k, v); } };
  m.set('produits/' + C.SLUG, { ...C.fiche('2026-12-09'), photos: [{ src: '/a.webp', alt: 'a' }, { ...C.PHOTOS_CASSOLETTES[1] }] });
  assert.equal(await C.photosCassolettes(store), true);
  const p = m.get('produits/' + C.SLUG);
  assert.deepEqual(p.photos.map(x => x.src), [C.PHOTOS_CASSOLETTES[0].src, C.PHOTOS_CASSOLETTES[1].src, '/a.webp']);
  assert.equal(await C.photosCassolettes(store), false);
});
