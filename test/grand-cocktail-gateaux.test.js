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

/* prix d'achat relevés le 2026-12-30 */
const fiche = C.chiffrer({ slug: C.SLUG, titre: 'Grand Cocktail Magnolia', unite: 'personne', prixCents: 4059, coutCents: 2090, tva: 10, min: 15, groupes: [g] }, () => null, null, []);
const gv = fiche.groupes[0], D = require('../server/devis');

test('supplément : jamais de perte, quels que soient les invités et les gâteaux ; zéro quand les gâteaux ne coûtent pas plus', () => {
  const pf = gv.options[0].coutCents;
  for (let q = 1; q <= 260; q++) {
    const essais = [G.proposer(gv, q), ...G.gateaux(gv).map(o => G.ajuster(gv, { [o.id]: Math.ceil(q / G.parts(o)) }, q)), ...G.gateaux(gv).map(o => G.ajuster(gv, { [o.id]: 1 }, q))];
    for (const N of essais) {
      assert.ok(G.complet(gv, N, q));
      const l = { slug: C.SLUG, titre: 'x', qte: q, prixCents: 4059, choix: { dessert: G.enChoix(gv, N) } };
      const surcout = G.gateaux(gv).reduce((t, o) => t + (N[o.id] || 0) * o.coutCents, 0) - q * pf * (q >= 100 ? 0.9 : 1), sup = D.estimerLigne(l, fiche).totalCents - q * 4059;
      if (surcout <= 0.4) assert.equal(sup, 0, q + JSON.stringify(N)); else assert.ok(sup >= surcout / 0.65 - 3 && sup % 100 === 0, q + ' ' + sup + ' ' + surcout);
      const L = D.lignesDepuisDemande({ lignes: [l] }, { bySlug: new Map([[C.SLUG, fiche]]) });
      assert.equal(L.length, sup ? 2 : 1); assert.deepEqual(D.controleMarge({ lignes: L }), []);
      if (sup) assert.equal(L[1].coutCents, Math.ceil(surcout));
    }
    assert.ok(G.supplement(gv, G.proposer(gv, q), q) <= G.supplement(gv, G.ajuster(gv, {}, q), q));
  }
  /* 20 invités : un fraisier de 32 parts coûte 106,90 €, les petits fours remplacés 79,20 € → 27,70 ÷ 0,65 = 42,62 → 43 € */
  assert.equal(G.supplement(gv, { 'fraisier-32-parts': 1 }, 20), 4300);
  assert.equal(G.supplement(gv, G.proposer(gv, 20), 20), 0);
});

test('petits fours : achat calculé avec les plateaux cochés et le fournisseur retenu ; prix d’achat jamais dans la page', () => {
  const pl = [{ id: 'a', nom: 'A', type: 'sucre', pieces: 50, offres: [{ prixCents: 3000 }, { prixCents: 2500 }] }, { id: 'b', nom: 'B', type: 'sucre', pieces: 20, offres: [{ prixCents: 2000 }] }, { id: 's', nom: 'S', type: 'sale', pieces: 10, offres: [{ prixCents: 9000 }] }];
  assert.equal(C.achatPetitsFours({ piecesParPers: 22, piecesSalees: 16, plateaux: pl.map(x => ({ id: x.id, parPers: null })) }, pl), 495);
  assert.equal(C.achatPetitsFours(null, []), null);
  const inconnu = { ...fiche, groupes: [{ ...gv, options: [...gv.options, { id: 'z', label: 'Opéra 20 parts', coutCents: null, valCents: null }] }] };
  assert.ok(D.raisonsDevisManuel({ type: 'devis', lignes: [{ slug: C.SLUG, qte: 20, prixCents: 4059, choix: { dessert: ['z:1'] } }] }, { bySlug: new Map([[C.SLUG, inconnu]]) }).some(r => /inconnu/.test(r)));
  assert.deepEqual(D.choixDepuisNote('Dessert : Fraisier 32 parts × 1, craqueline 16 parts', fiche, 40), { dessert: ['fraisier-32-parts:1', 'craqueline-16-parts:1'] });
});

test('« Ma sélection » : les gâteaux suivent le nombre d’invités', () => {
  const l = { slug: C.SLUG, qte: 60, gateaux: g, choix: { dessert: ['craqueline-16-parts:2'] }, resume: 'Craqueline 16 parts × 2' };
  const [n] = G.panier([l]);
  assert.deepEqual(n.choix.dessert, ['craqueline-16-parts:4']);
  assert.equal(n.resume, 'Craqueline 16 parts × 4');
  const s = q => G.panier([{ ...l, gateaux: gv, qte: q, choix: { dessert: ['fraisier-32-parts:1'] }, resume: 'Fraisier 32 parts × 1' }])[0].supplements;
  assert.equal(s(20)[0].puCents, 4300); assert.equal(s(32), undefined);
  const [m] = G.panier([{ ...l, gateaux: gv, qte: 32, choix: { dessert: ['fraisier-32-parts:1'] }, supplements: s(20) }]); assert.deepEqual(m.supplements, []);
  const pf = { ...l, choix: { dessert: ['petits-fours'] }, resume: C.PETITS_FOURS };
  assert.equal(G.panier([pf])[0], pf);
});

const silence = { log() {}, warn() {}, error() {}, info() {} };
test('fiche en ligne : groupe présent, aucun prix d’achat dans la page, allergènes affichés', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' };
  const app = await require('../server/index').createApp({ env, noTimers: true, log: silence });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const h = await (await fetch(base + '/cocktails-buffets/' + C.SLUG)).text();
    const conf = JSON.parse(/data-conf='([^']+)'/.exec(h)[1].replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'));
    const gr = conf.groupes.find(x => x.mode === 'gateaux');
    assert.equal(gr.options.length, 7);
    assert.ok(gr.options.every(o => o.valCents > 0 && !('coutCents' in o)));
    for (const a of ['Poissons', 'Crustacés', 'Mollusques', 'Soja']) assert.ok(/<section class="allerg-f"[\s\S]*?<\/section>/.exec(h)[0].includes(a), a);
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
  assert.equal(await C.supplementGrandCocktail(store), true); assert.equal(await C.supplementGrandCocktail(store), false);
  const p = db.get('produits/' + C.SLUG);
  assert.ok(p.sousPhoto.includes(C.TEXTE_SUP));
  assert.equal(p.prixCents, 4059);
  assert.ok(base.sousPhoto.filter(l => l !== '**DESSERT**').every(l => p.sousPhoto.includes(l)));
  assert.deepEqual(p.allergenes, C.ALLERGENES);
  assert.equal(p.groupes[0].options[1].photos[0], '/x/fraisier-32-parts');

  const cat = { bySlug: new Map([[C.SLUG, C.chiffrer(p, () => null, null, [])]]) };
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
