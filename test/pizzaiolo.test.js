'use strict';
/* Pizzaïolo toujours compté avec les pizzas, 1 pour 50 personnes (Jean-Luc, 2026-12-27) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const PZ = require('../public/js/pizzaiolo.js');
const SEC = require('../public/js/devis-sections.js');
const S = require('../server/pizzaiolo');
const { totaux } = require('../server/devis');

const fiche = { slug: PZ.PERS, titre: 'Pizzaïolo', rubrique: 'personnel', unite: 'heure', min: 4, prixCents: 4900, coutCents: 3000, tva: 20, statut: 'visible' };
const envDe = dir => ({ DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' });
const silence = { log() {}, warn() {}, error() {}, info() {} };

test('1 pizzaïolo jusqu’à 50 personnes, puis 1 de plus par tranche de 50', () => {
  assert.deepEqual([0, 20, 50, 51, 100, 101].map(PZ.nombre), [1, 1, 1, 2, 2, 3]);
});

test('demande : ajouté, remonté s’il manque des heures, jamais réduit, jamais en double', () => {
  const pizzas = q => ({ slug: PZ.PIZZAS, qte: q, totalCents: q * 2290 });
  const L = PZ.demande([pizzas(50)], fiche);
  assert.equal(L.length, 2); assert.equal(L[1].qte, 4); assert.equal(L[1].totalCents, 19600); assert.equal(L[1].resume, '1 pizzaïolo × 4 h');
  assert.equal(PZ.demande(L, fiche), L);
  assert.equal(PZ.demande([pizzas(120), L[1]], fiche)[1].qte, 12);
  assert.equal(PZ.demande([pizzas(120), { slug: PZ.PERS, qte: 4, totalCents: 19600 }], fiche)[1].totalCents, 58800);
  const plus = [pizzas(50), { slug: PZ.PERS, qte: 10 }]; assert.equal(PZ.demande(plus, fiche), plus);
  const autre = [{ slug: 'paella-royale', qte: 50 }]; assert.equal(PZ.demande(autre, fiche), autre);
  assert.equal(PZ.demande([pizzas(50)], { ...fiche, prixCents: null }).length, 1);
});

test('écran Devis : sous « Personnel », suit les personnes, respecte une quantité changée à la main', () => {
  let L = PZ.devis([{ type: 'titre', designation: 'Animations culinaires & desserts' }, { produit: PZ.PIZZAS, qte: 20 }], fiche, SEC);
  assert.deepEqual(L.slice(-2).map(l => l.designation), ['Personnel', 'Pizzaïolo']); assert.equal(L.at(-1).coutCents, 3000);
  L[1].qte = 80; L = PZ.devis(L, fiche, SEC); assert.equal(L.at(-1).qte, 8); assert.equal(L.at(-1).detail, '2 pizzaïolos × 4 h');
  L.at(-1).qte = 5; assert.equal(PZ.devis(L, fiche, SEC).at(-1).qte, 5);
});

test('sélection : pizzas retirées, le pizzaïolo venu avec elles part aussi', () => {
  const L = PZ.panier([{ slug: 'x' }, { slug: PZ.PIZZAS, qte: 20 }, { slug: 'y' }], fiche);
  assert.deepEqual(L.map(l => l.slug), ['x', PZ.PIZZAS, PZ.PERS, 'y']);
  assert.deepEqual(PZ.panier([{ slug: PZ.PERS, qte: 4, avecPizzas: true }, { slug: PZ.PIZZAS, qte: 20 }], fiche).map(l => l.slug), [PZ.PIZZAS, PZ.PERS]);
  assert.deepEqual(PZ.sansPizzas(L.filter(l => l.slug !== PZ.PIZZAS)).map(l => l.slug), ['x', 'y']);
  assert.equal(PZ.sansPizzas([{ slug: PZ.PERS, qte: 4 }]).length, 1);
});

test('textes de la fiche : plus de « à prévoir en complément » ni de « 1 pour 30 »', () => {
  for (const t of ['Dès 20 convives. Pizzaiolo à prévoir en complément.', 'Le pizzaiolo est à prévoir en complément, à raison d\'un pour 30 personnes. Idéal.', 'Vaisselle inclus. Personnel non compris : 1 pizzaiolo pour 30 personnes, Livraison et récupération.', '1 pizzaïolo pour 30 personnes, 49,00 € TTC/heure']) {
    const x = S.corrige(t); assert.match(x, /1 (pizzaïolo )?pour 50 personnes/); assert.doesNotMatch(x, /30 personnes|en complément|non compris/);
  }
});

const magasin = docs => { const m = new Map(Object.entries(structuredClone(docs))); return { m, get: async p => m.get(p) || null, set: async (p, d) => { m.set(p, d); } }; };
const DV = { id: S.DEVIS_FOUR.id, numero: S.DEVIS_FOUR.numero, statut: 'envoye', demandeId: 'd1', envois: [{ at: 'x' }], lignes: [{ type: 'titre', designation: 'Animations culinaires & desserts' }, { designation: 'Pizzaiolo à domicile', detail: 'fours inclus. Pizzaiolo à prévoir en complément.', qte: 50, unite: 'personne', puCents: 2290, coutCents: 1639, tva: 10, produit: PZ.PIZZAS }, { type: 'titre', designation: 'Livraison' }, { designation: 'Livraison et reprise', qte: 78, unite: 'km', puCents: 30, tva: 20, livraison: true }] };
const euros = c => (c / 100).toFixed(2).replace('.', ',') + ' €';

test('devis corrigé : 1 364,40 €, four à bois, photo ; envoyé une seule fois', async () => {
  const store = magasin({ ['devis/' + DV.id]: DV, 'demandes/d1': { lignes: [{ slug: PZ.PIZZAS, qte: 50, totalCents: 114500 }], livraison: { cents: 2340 } } }), partis = [];
  const go = () => S.devisFourClient({ store, fiche, totaux, euros, envoyer: async (d, o) => { partis.push([d, o]); return { parti: { messageId: 'ok' } }; } });
  assert.deepEqual(await go(), { ttcCents: 136440, envoye: true }); assert.equal(await go(), null); assert.equal(partis.length, 1);
  const [d, o] = partis[0];
  assert.match(o.message, /1364,40 € TTC/); assert.match(o.message, /n’avait pas été ajouté/); assert.match(o.message, /four à bois, il n’y a aucun problème/); assert.match(o.message, /photo de votre four/); assert.match(o.message, /dès demain/);
  assert.doesNotMatch(d.lignes[1].detail, /fours|complément/); assert.match(d.lignes[1].detail, /votre four à bois/); assert.equal(d.lignes.at(-1).designation, S.PHOTO);
  assert.equal(store.m.get('demandes/d1').totalEstimeCents, 136440);
});
test('devis signé, déjà repris ou introuvable : rien ne part', async () => {
  for (const d of [{ ...DV, statut: 'accepte' }, { ...DV, envois: [{}, {}] }, { ...DV, lignes: [...DV.lignes, { produit: PZ.PERS, qte: 4 }] }, null])
    assert.ok((await S.devisFourClient({ store: magasin({ ['devis/' + DV.id]: d }), fiche, totaux, euros, envoyer: async () => { throw new Error('non'); } })).saute);
});

test('site : une demande de pizzas sans pizzaïolo est comptée avec lui, le devis aussi ; page et sélection prêtes', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: envDe(dir), noTimers: true, log: silence });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const page = await (await fetch(base + '/animations-salees/pizzaiolo-a-domicile')).text();
    assert.match(page.replace(/&quot;/g, '"'), /"requis":true/); assert.match(page, /"pizzaiolo":\{"slug":"pizzaiolo-personnel"/); assert.match(page, /js\/pizzaiolo\.js/);
    assert.doesNotMatch(page, /pour 30 personnes|prévoir en complément/);
    const date = new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 10);
    const r = await fetch(base + '/api/demandes', { method: 'POST', headers: { 'content-type': 'application/json', 'x-mg': '1' }, body: JSON.stringify({ prenom: 'Zoé', nomFamille: 'Essai', email: 'zoe@client.test', tel: '0600000000', evenement: 'Anniversaire', date, invites: 60, cp: '91140', ville: 'Villebon-sur-Yvette', km: 10, lignes: [{ slug: PZ.PIZZAS, qte: 60 }] }) });
    assert.equal(r.status, 200, await r.clone().text());
    const h = { 'content-type': 'application/json', 'x-mg': '1' };
    const l = await fetch(base + '/api/auth/login', { method: 'POST', headers: h, body: JSON.stringify({ email: 'chef@magnolia.test', password: 'mot-de-passe-essai' }) });
    const cookie = l.headers.getSetCookie().map(x => x.split(';')[0]).join('; ');
    const [dem] = await (await fetch(base + '/api/admin/demandes', { headers: { cookie } })).json();
    const pz = dem.lignes.find(x => x.slug === PZ.PERS); assert.equal(pz.qte, 8); assert.equal(dem.sousTotalCents, dem.lignes.reduce((t, x) => t + x.totalCents, 0));
    const { id } = await (await fetch(base + '/api/admin/actions/devis-depuis-demande/' + dem.id, { method: 'POST', headers: { ...h, cookie }, body: '{}' })).json();
    const dv = await (await fetch(base + '/api/admin/devis/' + id, { headers: { cookie } })).json();
    const L = dv.lignes.filter(x => x.produit === PZ.PERS); assert.equal(L.length, 1); assert.equal(L[0].qte, 8); assert.equal(L[0].personnel, true);
  } finally { srv.close(); }
});
