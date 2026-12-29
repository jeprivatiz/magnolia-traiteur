'use strict';
/* Grand Cocktail Magnolia : petits fours sucrés ou grands gâteaux selon le nombre d'invités (Jean-Luc, 2026-12-29) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const G = require('../public/js/gateaux');
const C = require('../server/grand-cocktail-gateaux');
const g = C.groupe();
const T = (N) => G.total(g, N);

test('gâteaux : assez de parts pour tous, jamais un gâteau de trop, de 15 à 400 invités', () => {
  for (let q = 1; q <= 400; q++) {
    const N = G.proposer(g, q);
    assert.ok(G.complet(g, N, q), q + ' : ' + JSON.stringify(N));
    /* le nombre d'invités change : le choix suit, dans les deux sens */
    for (const q2 of [15, q + 7, Math.ceil(q / 2)]) assert.ok(G.complet(g, G.ajuster(g, N, q2), q2), q + ' → ' + q2);
    /* tant qu'il manque des parts, il y a toujours un gâteau à ajouter */
    const M = {}; let n = 0;
    while (T(M) < q) { const o = G.gateaux(g).filter(x => G.ajoutable(g, M, x, q))[n++ % 2 ? 'pop' : 'shift'](); assert.ok(o); M[o.id] = (M[o.id] || 0) + 1; }
    assert.ok(G.complet(g, M, q));
  }
  assert.equal(T(G.proposer(g, 32)), 32);
  assert.equal(T(G.proposer(g, 48)), 48);
  assert.match(G.probleme(g, ['craqueline-16-parts:1'], 40), /16 parts de gâteau pour 40 invités/);
  assert.match(G.probleme(g, ['fraisier-32-parts:5'], 40), /trop de gâteaux/);
  assert.equal(G.probleme(g, ['petits-fours'], 40), '');
  assert.equal(G.probleme(g, undefined, 40), '');
});

test('« Ma sélection » : les gâteaux suivent le nombre d’invités', () => {
  const l = { slug: C.SLUG, qte: 60, gateaux: g, choix: { dessert: ['craqueline-16-parts:2'] }, resume: 'Craqueline 16 parts × 2' };
  const [n] = G.panier([l]);
  assert.deepEqual(n.choix.dessert, ['craqueline-16-parts:4']);
  assert.equal(n.resume, 'Craqueline 16 parts × 4');
  const pf = { ...l, choix: { dessert: ['petits-fours'] }, resume: C.PETITS_FOURS };
  assert.equal(G.panier([pf])[0], pf);
});

const silence = { log() {}, warn() {}, error() {}, info() {} };
test('fiche en ligne, demande et devis : même prix, choix écrit, texte de la fiche gardé, une seule fois', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' };
  const app = await require('../server/index').createApp({ env, noTimers: true, log: silence });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const h = await (await fetch(base + '/cocktails-buffets/' + C.SLUG)).text();
    const conf = JSON.parse(/data-conf='([^']+)'/.exec(h)[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'));
    const gr = conf.groupes.find(x => x.mode === 'gateaux');
    assert.equal(gr.options.length, 7);
    assert.ok(h.includes('/js/gateaux.js'));
  } finally { srv.close(); }
});

test('texte de Jean-Luc gardé, allergènes des gâteaux ajoutés ; devis et bon : un seul dessert dans la composition', async () => {
  const base = { slug: C.SLUG, titre: 'Grand Cocktail Magnolia', rubrique: 'cocktails-buffets', unite: 'personne', prixCents: 4059, coutCents: 2090, min: 15, statut: 'visible', allergenes: ['Lait', 'Sulfites'], groupes: [], sections: [],
    sousPhoto: ['**22 PIECES PAR PERSONNE**', '16 pièces salées et 6 pièces sucrées', '**MINI CLUBS :**', '- saumon,', '- comté,', '- tomate.', '', '**DESSERT**', '**MÉLANGE DE 6 PIÈCES SUCRÉES :**', '**MACARONS :**', '- vanille,', '- pistache.'] };
  const db = new Map([['produits/' + C.SLUG, base], ...C.GATEAUX.map(([s]) => ['produits/' + s, { slug: s, statut: 'visible', allergenes: ['Gluten', 'Œufs'], photos: [{ src: '/x/' + s }] }])]);
  const store = { get: async k => db.get(k) || null, set: async (k, v) => { db.set(k, v); } };
  assert.equal(await C.gateauxGrandCocktail(store), true);
  assert.equal(await C.gateauxGrandCocktail(store), false);
  const p = db.get('produits/' + C.SLUG);
  assert.equal(p.prixCents, 4059);
  assert.ok(base.sousPhoto.filter(l => l !== '**DESSERT**').every(l => p.sousPhoto.includes(l)));
  assert.deepEqual(p.allergenes, ['Lait', 'Sulfites', 'Gluten', 'Œufs']);
  assert.equal(p.groupes[0].options[1].photos[0], '/x/fraisier-32-parts');

  const D = require('../server/devis'), cat = { bySlug: new Map([[C.SLUG, p]]) };
  const l = { slug: C.SLUG, titre: p.titre, qte: 40, prixCents: 4059, choix: { dessert: ['fraisier-32-parts:1', 'craqueline-16-parts:1'] }, resume: 'Fraisier 32 parts × 1, Craqueline 16 parts × 1' };
  const [ligne, ...reste] = D.lignesDepuisDemande({ lignes: [l] }, cat);
  assert.equal(reste.length, 0);
  assert.equal(ligne.puCents, 4059); assert.equal(ligne.coutCents, 2090);
  assert.match(ligne.detail, /Fraisier 32 parts × 1/);
  assert.equal(D.estimerLigne(l, p).totalCents, 40 * 4059);
  const raisons = x => D.raisonsDevisManuel({ type: 'devis', lignes: [x] }, cat).filter(r => /gâteau/.test(r));
  assert.deepEqual(raisons(l), []);
  assert.equal(raisons({ ...l, choix: { dessert: ['craqueline-16-parts:1'] } }).length, 1);

  const H = require('../server/devis-compo').html;
  assert.match(H(p, ligne), /Fraisier 32 parts × 1/); assert.doesNotMatch(H(p, ligne), /Vanille|Croquant caramel|6 pièces sucrées/i);
  const pf = H(p, { detail: C.PETITS_FOURS });
  assert.match(pf, /Vanille/); assert.doesNotMatch(pf, /Fraisier/);
  assert.match(H(p, {}), /Vanille[\s\S]*Fraisier/);

  const bon = require('../server/prepa').lignesDepuisDevis({ lignes: [ligne] }, cat.bySlug);
  assert.deepEqual(bon.find(x => x.type === 'produit').items.map(x => [x.nom, x.n]), [['Fraisier 32 parts', 1], ['Craqueline 16 parts', 1]]);
});
