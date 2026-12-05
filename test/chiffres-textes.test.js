'use strict';
/* Chiffres des textes qui suivent la fiche + poids des brochettes à l'unité (Jean-Luc, 2026-12-05) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const CT = require('../server/chiffres-textes');

test('remplacePrix / remplaceContenu', () => {
  assert.equal(CT.remplacePrix('- **Tarif** : 5,90 € TTC par brochette (150 g).', 590, 490), '- **Tarif** : 4,90 € TTC par brochette (150 g).');
  assert.equal(CT.remplacePrix('70 € TTC par personne, ou 70,00 € ; 170 € non', 7000, 7150), '71,50 € TTC par personne, ou 71,50 € ; 170 € non');
  assert.equal(CT.remplacePrix('à 15,90 € et 5,90€', 590, 690), 'à 15,90 € et 6,90€');
  assert.equal(CT.remplaceContenu('Brochette de 150 g, 1150 g', '150 g', '180 g'), 'Brochette de 180 g, 1150 g');
  assert.equal(CT.remplaceContenu('Portion (4 brochettes)', '4 brochettes', '5 brochettes'), 'Portion (5 brochettes)');
  const d = CT.suivreChiffres({ prixCents: 490, contenuPortion: '180 g', extrait: 'Brochette de 150 g à 5,90 €.', sousPhoto: ['- **Tarif** : 5,90 € TTC par brochette (150 g).'] }, { prixCents: 590, contenuPortion: '150 g' });
  assert.equal(d.extrait, 'Brochette de 180 g à 4,90 €.');
  assert.deepEqual(d.sousPhoto, ['- **Tarif** : 4,90 € TTC par brochette (180 g).']);
});

test('poidsBrochette : règles', () => {
  const b = { prixCents: 490, statut: 'visible', groupes: [] };
  assert.equal(CT.poidsBrochette({ ...b, titre: 'Brochette de bœuf', contenuPortion: '' }), '150 g');
  assert.equal(CT.poidsBrochette({ ...b, titre: 'Brochette d’agneau', contenuPortion: '90 à 100 g' }), null);
  assert.equal(CT.poidsBrochette({ ...b, titre: 'Brochettes poulet yakitori', sous: 'buffet-chinois' }), '30 g');
  assert.equal(CT.poidsBrochette({ ...b, titre: 'Brochettes de Chich Taouk', contenuPortion: '4 brochettes' }), '4 brochettes, 180 g au total');
  assert.equal(CT.poidsBrochette({ ...b, titre: 'Mini-brochette de banane' }), '60 g');
  assert.equal(CT.poidsBrochette({ ...b, titre: 'Brochettes de fruits frais (plateau de 20 brochettes)' }), null);
});

test('site : poids des brochettes affiché, prix suivi dans la description au back-office', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-ct-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return r;
  };
  try {
    const c = await app.locals.catalogue.get();
    const P = slug => c.produits.find(x => x.slug === slug);
    assert.equal(P('brochette-boeuf-couscous').contenuPortion, '150 g');
    assert.equal(P('brochette-agneau-couscous').contenuPortion, '90 à 100 g');
    const boeuf = P('brochette-boeuf-couscous');
    assert.match(boeuf.extrait, /grillée de 150 g, à ajouter/);
    assert.ok(boeuf.sousPhoto.some(l => /Tarif.*\(150 g\)/.test(l)), boeuf.sousPhoto.join('|'));
    const html = await (await fetch(`${base}/${boeuf.rubrique}/${boeuf.slug}`)).text();
    assert.match(html, /brochette <strong class="portion">de 150 g<\/strong>/);
    for (const p of c.produits.filter(x => /brochette/i.test(x.titre) && !(x.groupes || []).length && x.statut !== 'masque' && !/fruits|mozzarella/i.test(x.titre))) assert.match(p.contenuPortion || '', /\d\s*g\b/, p.slug);

    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    const f = await (await call('/api/admin/produits/brochette-boeuf-couscous')).json();
    const prixAvant = f.prixCents, eur = x => (x / 100).toFixed(2).replace('.', ',');
    assert.ok(f.sousPhoto.some(l => l.includes(eur(prixAvant) + ' €')));
    const r = await (await call('/api/admin/produits/brochette-boeuf-couscous', { method: 'PUT', body: { ...f, prixCents: 650, contenuPortion: '180 g' } })).json();
    assert.equal(r.textesMaj, true);
    const g = await (await call('/api/admin/produits/brochette-boeuf-couscous')).json();
    assert.ok(g.sousPhoto.some(l => /6,50 € TTC par brochette \(180 g\)/.test(l)), g.sousPhoto.join('|'));
    assert.ok(!g.sousPhoto.join(' ').includes(eur(prixAvant) + ' €'));
    assert.match(g.extrait, /de 180 g/);
    assert.match(g.seoDescription, /6,50 €/);
    assert.ok(!JSON.stringify([g.extrait, g.sousPhoto, g.description, g.seoDescription]).includes(eur(g.coutCents) + ' €'));
  } finally { srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('brochette de bœuf du couscous remise à 5,90 €, description comprise', async () => {
  const mem = new Map([['produits/brochette-boeuf-couscous', { prixCents: 490, coutCents: 319, contenuPortion: '150 g', sousPhoto: ['- **Tarif** : 4,90 € TTC par brochette (150 g).'], seoDescription: 'Brochette de bœuf (150 g) en supplément : 4,90 € TTC par brochette.' }]]);
  const store = { get: async k => mem.get(k), set: async (k, v) => { mem.set(k, v); } };
  assert.equal(await CT.boeufCouscous590(store), true);
  const p = mem.get('produits/brochette-boeuf-couscous');
  assert.equal(p.prixCents, 590); assert.equal(p.coutCents, 384);
  assert.deepEqual(p.sousPhoto, ['- **Tarif** : 5,90 € TTC par brochette (150 g).']);
  assert.match(p.seoDescription, /5,90 €/);
  assert.equal(await CT.boeufCouscous590(store), false);
});
