'use strict';
/* Champagne André Diligent : 75 cl, magnum et jéroboam sur la même fiche (Jean-Luc, 2026-12-27) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const M = require('../server/champagne-formats'), D = require('../server/devis');
const silence = { log() {}, warn() {}, error() {}, info() {} };

test('reprise : prix d’achat TTC, option des plateaux, une seule fois', async () => {
  const docs = new Map([
    ['produits/' + M.SLUG, { slug: M.SLUG, rubrique: 'boissons', titre: 'Champagne André Diligent', prixCents: 2850, coutCents: 1800, tva: 20, description: ['Bouteille de 75 cl, livrée à température ambiante avec votre commande.'], photos: [{ src: '/a.webp' }] }],
    ['produits/pl', { slug: 'pl', groupes: [{ id: 'alcool', options: [{ id: 'bouteille-champagne-andre-diligent', coutCents: 1800, supCents: 2850 }, { id: 'autre', coutCents: 1800 }] }] }],
  ]);
  const store = { get: async k => docs.get(k) || null, set: async (k, v) => { docs.set(k, v); }, list: async c => [...docs].filter(([k]) => k.startsWith(c + '/')).map(([k, data]) => ({ id: k.split('/')[1], data })) };
  assert.equal(await M.initChampagneFormats(store), true);
  const b = docs.get('produits/' + M.SLUG), m = docs.get('produits/' + M.MAGNUM);
  assert.equal(b.prixCents, 2850); assert.equal(Math.round(b.coutCents / 1.2), 1408); /* 14,08 € HT */
  assert.equal(m.prixCents, 5900); assert.equal(Math.round(m.coutCents / 1.2), 3167); /* 31,67 € HT */
  const j = docs.get('produits/' + M.JEROBOAM); assert.equal(j.prixCents, 19990); assert.equal(Math.round(j.coutCents / 1.2), 12417); /* 124,17 € HT */
  assert.ok(fs.existsSync(path.join(__dirname, '../public', j.photos[0].src)));
  for (const x of [m, j]) assert.ok(x.seoTitre.length <= 60 && x.seoDescription.length <= 160, x.seoTitre);
  assert.match(b.description[0], /magnum de 1,5 L/);
  assert.deepEqual(docs.get('produits/pl').groupes[0].options.map(o => o.coutCents), [1690, 1800]);
  docs.set('produits/' + M.MAGNUM, { ...m, prixCents: 5200 });
  assert.equal(await M.initChampagneFormats(store), false);
  assert.equal(docs.get('produits/' + M.MAGNUM).prixCents, 5200);
  /* texte entre le paiement et la quantité retiré une fois ; retapé au back-office, il reste */
  assert.equal(await M.retirerTexteSousPrix(store), true);
  const s = docs.get('produits/' + M.SLUG); assert.deepEqual(s.description, []); assert.ok(s.sousPhoto.length > 5);
  docs.set('produits/' + M.SLUG, { ...s, description: ['Retapé'] });
  assert.equal(await M.retirerTexteSousPrix(store), false); assert.deepEqual(docs.get('produits/' + M.SLUG).description, ['Retapé']);
});

test('site : une seule fiche, trois formats, demande et lignes de devis au bon prix', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: silence });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const get = async u => (await fetch(base + u)).text();
    const h = await get('/boissons/' + M.SLUG);
    assert.match(h, /28,50\s€<\/b> <span>TTC la bouteille <strong class="portion">de 75 cl/);
    assert.match(h, /59,00\s€<\/b> <span>TTC le magnum <strong class="portion">de 1,5 L/);
    assert.match(h, /199,90\s€<\/b> <span>TTC le jéroboam <strong class="portion">de 3 L/);
    assert.doesNotMatch(h, /par bouteille/); assert.doesNotMatch(h, /coutCents/);
    assert.doesNotMatch(h, /<p class="desc">/); assert.match(h, /UNE HISTOIRE DE FAMILLE/);
    const r = await fetch(base + '/boissons/' + M.MAGNUM, { redirect: 'manual' });
    assert.equal(r.status, 302); assert.equal(r.headers.get('location'), `/boissons/${M.SLUG}?format=${M.MAGNUM}`);
    for (const u of ['/boissons', '/boutique', '/sitemap.xml']) assert.ok(!(await get(u)).includes('/boissons/' + M.MAGNUM), u);
    assert.match(await get('/boissons'), /59,00/);
    assert.ok((await get('/boutique?q=magnum')).includes(`/boissons/${M.SLUG}?format=${M.MAGNUM}`));
  } finally { srv.close(); }
  const p = { slug: M.MAGNUM, titre: 'Magnum de champagne André Diligent (1,5 L)', prixCents: 5900, coutCents: 3800, tva: 20, unite: 'magnum' };
  const [l] = D.lignesDepuisDemande({ lignes: [{ slug: p.slug, titre: p.titre, qte: 2, prixCents: 5900 }] }, { bySlug: new Map([[p.slug, p]]) });
  assert.equal(l.puCents, 5900); assert.equal(l.qte, 2); assert.equal(l.coutCents, 3800);
});
