'use strict';
/* Livraison par paliers (Jean-Luc, 2026-11-25) : depuis le 2026-12-30 : < 1 000 € → 1,20 €/km, 1 000-3 000 → 1 €, jusqu'à 6 000 → 0,50 €, au-delà 0,20 €. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { lignesDepuisDemande, raisonsDevisManuel } = require('../server/devis');
const L = require('../public/js/livraison-paliers');

test('prix du km selon le montant de la commande', () => {
  const T = {};
  for (const [total, km] of [[0, 120], [99999, 120], [100000, 100], [300000, 100], [300001, 50], [600000, 50], [600001, 20], [5000000, 20]]) assert.equal(L.kmCents(T, total), km, String(total));
  assert.equal(L.frais(T, 65000, 40), 4800);
  assert.equal(L.offerteDes(T), null, 'plus de livraison offerte automatiquement');
  assert.deepEqual(L.tranches(T).map(t => (t.libelle + ' : ' + t.prix).replace(/\s/g, ' ')), ['Moins de 1 000 € : 1,20 € du km', 'De 1 000 à 3 000 € : 1 € du km', 'De 3 001 à 6 000 € : 0,50 € du km', 'Plus de 6 000 € : 0,20 € du km']);
});

test('message du palier suivant', () => {
  assert.match(L.message({}, 65000), /^Plus que 350\s€ de commande pour des frais de livraison réduits\.$/);
  /* phrase simple, montant arrondi à l'euro, sans km ni seuil entre parenthèses (Jean-Luc, 2026-12-08) */
  assert.match(L.message({}, 450274), /^Plus que 1\s497\s€ de commande pour des frais de livraison réduits\.$/);
  assert.equal(L.message({}, 700000), '');
  /* un palier à 0 € remis dans le back-office : la promesse revient toute seule */
  const T = { livraisonPaliers: [{ jusquaCents: 250000, kmCents: 30 }, { jusquaCents: null, kmCents: 0 }] };
  assert.match(L.message(T, 100274), /^Plus que 1\s497\s€ de commande pour une livraison offerte\.$/);
  assert.equal(L.message(T, 300000), 'La livraison vous est offerte.');
});

test('paliers modifiables et rangés', () => {
  const T = { livraisonPaliers: [{ jusquaCents: 50000, kmCents: 60 }, { jusquaCents: 20000, kmCents: 120 }, { jusquaCents: null, kmCents: 0 }] };
  assert.equal(L.kmCents(T, 10000), 120);
  assert.equal(L.kmCents(T, 30000), 60);
  assert.equal(L.kmCents(T, 60000), 0);
});

test('la ligne de livraison du devis suit le palier', () => {
  const c = { bySlug: new Map() };
  const d = k => lignesDepuisDemande({ lignes: [], sousTotalCents: k, evenement: { ville: 'Versailles' }, livraison: { km: 37 } }, c, {}).at(-1);
  assert.equal(d(30000).puCents, 120); /* au-dessus du coût réel : pas de remise affichée, coût toujours 1 € */
  assert.equal(d(30000).remisePct, undefined); assert.equal(d(30000).coutCents, 100);
  assert.equal(d(150000).puCents, 100); assert.equal(d(150000).remisePct, undefined);
  assert.equal(d(400000).puCents, 50); assert.equal(d(400000).puBaseCents, 100); assert.equal(d(400000).remisePct, 50);
  assert.equal(d(700000).puCents, 20); assert.equal(d(700000).remisePct, 80); assert.equal(d(700000).coutCents, 100);
  assert.doesNotMatch(d(700000).designation, /offerte/);
  assert.equal(lignesDepuisDemande({ lignes: [], livraison: { km: 37, kmCents: 80 } }, c, {}).at(-1).puCents, 80);
});

test('hors Île-de-France : nous consulter', () => {
  assert.equal(L.horsZone('91140'), false);
  assert.equal(L.horsZone('45000'), true);
  const r = raisonsDevisManuel({ type: 'devis', lignes: [], evenement: { cp: '45000', ville: 'Orléans' }, livraison: { km: 200 }, contact: {} }, { bySlug: new Map() }, {});
  assert.ok(r.some(x => /hors Île-de-France/.test(x)));
});

test('devis hors Île-de-France : ligne de livraison à préciser', () => {
  const l = lignesDepuisDemande({ lignes: [], sousTotalCents: 30000, evenement: { ville: 'Orléans', cp: '45000' }, livraison: { km: 260, horsZone: true } }, { bySlug: new Map() }, {}).at(-1);
  assert.match(l.designation, /hors Île-de-France/);
  assert.equal(l.puCents, 0);
});

test('livraison offerte : coût compté dans la marge, jamais bloquée', () => {
  const { marge, controleMarge } = require('../server/devis');
  const liv = lignesDepuisDemande({ lignes: [], sousTotalCents: 300000, evenement: { ville: 'Versailles' }, livraison: { km: 50 } }, { bySlug: new Map() }, {}).at(-1);
  const doc = { lignes: [{ designation: 'Buffet', qte: 100, puCents: 3000, coutCents: 1500, tva: 10 }, liv] };
  const m = marge(doc);
  assert.equal(m.achatTtcCents, 150000 + 5000);
  assert.deepEqual(controleMarge(doc), []);
  assert.deepEqual(controleMarge({ lignes: [liv] }), []);
});

test('remise globale : jamais sur la livraison', () => {
  const { totaux } = require('../server/devis');
  const doc = { remiseCents: 10000, lignes: [{ designation: 'Buffet', qte: 1, puCents: 100000, tva: 10 }, { designation: 'Livraison', qte: 50, unite: 'km', puCents: 50, puBaseCents: 100, remisePct: 50, coutCents: 100, tva: 20, livraison: true }] };
  const t = totaux(doc);
  assert.equal(t.ttcCents, 100000 + 2500 - 10000);
  assert.equal(t.remiseCents, 10000);
  const tout = totaux({ ...doc, remiseCents: 999999 });
  assert.equal(tout.ttcCents, 2500); /* une remise de 100 % laisse la livraison */
});

test('ligne de livraison : montant libre pour un commercial, jamais supprimée, coût imposé', () => {
  const { verrouLivraison, totaux } = require('../server/devis'), L = require('../public/js/livraison-paliers');
  const liv = { designation: 'Livraison et reprise', qte: 40, unite: 'km', puCents: 80, puBaseCents: 100, remisePct: 20, coutCents: 100, tva: 20, livraison: true };
  const avant = { lignes: [{ designation: 'Buffet', qte: 1, puCents: 50000 }, liv] };
  assert.deepEqual(verrouLivraison(avant, avant.lignes).lignes, avant.lignes);
  assert.match(verrouLivraison(avant, [avant.lignes[0]]).erreur, /0 €/);
  const n = verrouLivraison(avant, [avant.lignes[0], { ...liv, puCents: 50, coutCents: 0 }]).lignes[1];
  assert.equal(n.puCents, 50); assert.equal(n.coutCents, 100);
  /* offerte : 0 € pour le client, coût gardé dans la marge */
  const o = L.ligneManuelle({}, liv, { offerte: true });
  assert.equal(o.puCents, 0); assert.equal(o.puBaseCents, 4000); assert.equal(o.coutCents, 4000); assert.equal(o.remisePct, 100);
  /* la ligne « sur consultation » (0 €) est remplacée, pas doublée ; la livraison d'un produit lourd n'est pas touchée */
  const hz = { designation: 'Livraison hors Île-de-France (sur consultation)', qte: 1, unite: 'forfait', puCents: 0, tva: 20 }, lourd = { designation: 'Livraison de l’étuve', livraisonProduit: 'etuve', qte: 1, puCents: 9000 };
  const p = L.poserFrais({}, [avant.lignes[0], lourd, hz], { cents: 30000, ville: 'Orléans', km: 240 });
  assert.equal(p.length, 3); assert.equal(p[2].puCents, 30000); assert.equal(p[2].coutCents, 24000); assert.equal(p[1], lourd);
  assert.equal(totaux({ remiseCents: 10000, lignes: p }).ttcCents, 50000 + 9000 + 30000 - 10000);
});

test('IA : frais de livraison ajoutés, changés, offerts ou mis à 0 €', () => {
  const { appliquerModif } = require('../server/ia');
  const etat = lignes => ({ lignes, evenement: { ville: 'Massy' }, remiseCents: 0 }), c = { bySlug: new Map() }, B = { designation: 'Buffet', qte: 1, puCents: 50000 };
  const fait = (lignes, op) => appliquerModif({ operations: [op] }, etat(lignes), c, []);
  let r = fait([B], { op: 'livraison', euros: 85 });
  const l = r.lignes.find(x => x.livraison); assert.equal(l.puCents, 8500); assert.equal(l.manuel, true); assert.match(r.changements[0].texte, /85,00 €/);
  r = fait([B, l], { op: 'livraison', offerte: true }); assert.equal(r.lignes[1].offert, true);
  r = fait([B, l], { op: 'supprimer', ligne: 1 }); assert.equal(r.lignes.length, 2); assert.equal(r.lignes[1].puCents, 0);
  r = fait([B], { op: 'livraison' }); assert.equal(r.lignes.length, 1);
});

test('site déjà en ligne : nouveaux tarifs posés une seule fois, textes sans livraison offerte, puis modifiables', async () => {
  const fs = require('fs'), os = require('os'), path = require('path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-')), DB = path.join(dir, 'db.json');
  const env = { DB_FILE: DB, UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' };
  const { createApp } = require('../server/index'), { initSousRubriques } = require('../server/seed');
  const app = await createApp({ env, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const h = (await (await fetch(base + '/zone-de-livraison')).text()).replace(/[\u00a0\u202f]/g, ' ');
    assert.match(h, /<th>Moins de 1 000 €<\/th><td>1,20 € du km/); assert.match(h, /<th>Plus de 6 000 €<\/th><td>0,20 € du km/);
    assert.match(h, /en dessous de 1 000 €/); assert.doesNotMatch(h, /999,99|2 500 €|livraison est-elle offerte|au-delà de 0 €/);
    /* ancien réglage enregistré → remplacé une fois, le reste gardé ; un réglage tapé ensuite n'est plus touché */
    const m = new Map([['site/reglages', { tarifs: { acomptePct: 50, livraisonPaliers: [{ jusquaCents: 250000, kmCents: 30 }, { jusquaCents: null, kmCents: 0 }] } }]]);
    const store = { get: async k => structuredClone(m.get(k) ?? null), set: async (k, v) => { m.set(k, structuredClone(v)); }, del: async k => { m.delete(k); }, list: async () => [] };
    await initSousRubriques(store, { log: { log() {}, warn() {}, error() {} } });
    assert.deepEqual(m.get('site/reglages').tarifs.livraisonPaliers, L.DEFAUT); assert.equal(m.get('site/reglages').tarifs.acomptePct, 50);
    const r = m.get('site/reglages'); r.tarifs.livraisonPaliers = [{ jusquaCents: null, kmCents: 77 }];
    await initSousRubriques(store, { log: { log() {}, warn() {}, error() {} } });
    assert.equal(m.get('site/reglages').tarifs.livraisonPaliers[0].kmCents, 77);
  } finally { srv.close(); }
});
