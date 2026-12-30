'use strict';
/* Lieu seul (Jean-Luc, 2026-12-30) : ni bon de commande, ni agenda automatiques quand il n'y a ni traiteur, ni livraison, ni personnel ;
   la demande d'avis part quand même après la prestation. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const LS = require('../server/lieu-seul');
const ECH = require('../server/echeances');
const PS = require('../server/planning-signes');

const noms = LS.nomsLieux([{ nom: 'Péniche Croisière de Bercy' }, { nom: 'Le Loft Montmartre' }, { nom: 'Villa Citron' }]);
const L = (...t) => ({ lignes: t.map(x => typeof x === 'string' ? { designation: x, qte: 1, puCents: 1000 } : x) });
const seul = (d, bon) => LS.lieuSeul(d, { noms, bon });
const lieu = { designation: 'Location du lieu', produit: 'lieu-villa-citron', qte: 1, puCents: 200000 };

test('lieu seul : seulement le lieu et ce qui va avec', () => {
  assert.ok(seul(L({ type: 'titre', designation: 'Lieu de réception' }, lieu)));
  assert.ok(seul(L('LA PENICHE CROISIERE DE BERCY (TARIFS HIVER)', 'OFFERT - CROISIERE PENICHE DE BERCY', 'FRAIS DE NETTOYAGE (150)')));
  assert.ok(seul(L('LE LOFT MONTMARTRE SALLE PRINCIPALE ET JARDIN', 'REGISSEUR LIEU (FORFAIT)', '**OFFERT** Frais de nettoyage', 'HEURE SUPPLEMENTAIRE')));
  assert.ok(seul(L('Tarif sans traiteur - Le Loft Montmartre', 'FRAIS DE NETTOYAGE (150)')));
  assert.equal(seul(L('Tarif avec traiteur - Le Loft Montmartre')), false);
  assert.ok(seul(L(lieu, { designation: 'Geste commercial', qte: 1, puCents: -5000 })));
  /* quelque chose à faire, ou un doute : le bon et l'agenda restent */
  for (const x of ['REGISSEUR MAGNOLIA (FORFAIT)', 'REGISSEUR (FORFAIT)', 'Vigile (20H A 4H)', 'FRAIS DE LIVRAISON ET RECUPERATION SUR PARIS', 'Cocktail 22 pièces', '5 Personnes de service (heure)', 'HEURE SUPP. DJ DE 10 A 150 PAX', 'Quelque chose à voir',
    { designation: 'Régisseur', personnel: true, produit: 'regisseur' }, { designation: 'Livraison et reprise', livraison: true }, { designation: '🍾 Magnum offert', cadeau: true, puCents: 0 }, { designation: 'Karaoké', produit: 'karaoke' }])
    assert.equal(seul(L(lieu, x)), false, x.designation || x);
  assert.equal(seul(L('Buffet au Loft Montmartre')), false);
  assert.equal(seul(L('Frais de nettoyage')), false, 'pas de lieu');
  assert.equal(seul({ lignes: [] }), false);
  assert.equal(seul(L(lieu), { regisseurs: [{ nom: 'Marc ESSAI' }] }), false, 'quelqu’un inscrit sur le bon');
});

test('échéances : rien à faire, sauf case cochée à la main', () => {
  const d = o => ({ devisId: 'a', confirme: true, date: '2027-01-12', lieuSeul: true, ...o }), E = o => { const e = ECH.echeances([d(o)], '2027-01-10'); return [e.aRealiser, e.aEnvoyer, e.attenteBon, e.urgentBon, e.urgentDeroule].map(l => l.length).join(''); };
  assert.equal(E({}), '00000');
  assert.equal(E({ lieuSeul: false }), '10110');
  assert.equal(E({ etat: { demande: {} } }), '10010');
  assert.equal(E({ etat: { deroule: {} } }), '01001');
  assert.equal(E({ bon: { par: 'X' } }), '01001', 'bon rempli quand même : le déroulé suit comme avant');
});

test('agenda : pas de case ajoutée, une ligne déjà notée reste', () => {
  const j = '2027-04-24', x = (id, lignes) => ({ id, data: { id, numero: 'D-' + id, statut: 'accepte', clientNom: 'Anne MODELO', demandeId: 'o', evenement: { date: j }, lignes } });
  const cases = (devis, o = {}) => PS.prestationsSignees({ devis, bons: [], demandes: [{ id: 'o', data: { id: 'o', statut: 'accord' } }], factures: [], estLieuSeul: d => seul(d), ...o });
  assert.equal(PS.fusionner(cases([x('a', [lieu])]), []).length, 0);
  assert.equal(PS.fusionner(cases([x('a', [lieu]), x('b', L('Cocktail 22 pièces').lignes)]), []).length, 1, 'lieu + devis traiteur : la case reste');
  assert.equal(PS.fusionner(cases([x('a', [lieu])], { bons: [{ id: 'a', data: { id: 'a', livreurs: [{ nom: 'Marc ESSAI' }] } }] }), []).length, 1);
  const r = PS.fusionner(cases([x('a', [lieu])]), [{ id: '1', date: j, motif: 'RGI LIEU //MODELO// Pacs', calendrier: 'Planning des PRESTATIONS', typeImport: 'Rendez-vous', heure: '11:00' }]);
  assert.equal(r.length, 1); assert.ok(r[0].dossier && r[0].lieuSeul);
  const H = require('../server/planning-heures').calculer({ lignes: r, du: j, au: j });
  assert.equal(H.manquants, 0, 'aucun nom réclamé'); assert.equal(require('../server/planning-heures').calculer({ lignes: r.map(({ lieuSeul, ...y }) => y), du: j, au: j }).manquants, 1);
});

test('en vrai : lieu payé → ni bon, ni agenda ; traiteur → les deux ; avis demandé aux deux', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, body, method = body ? 'POST' : 'GET') => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => null) }; };
  try {
    const store = app.locals.store, date = new Date(Date.now() + 2 * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
    const vrai = (await app.locals.catalogue.get()).lieux[0];
    const poser = async (k, lignes) => {
      await store.set('clients/c' + k, { id: 'c' + k, nom: 'Client ' + k.toUpperCase(), email: k + '@example.test' });
      await store.set('demandes/o' + k, { id: 'o' + k, ref: 'R-' + k, statut: 'reserve', clientId: 'c' + k, contact: { nom: 'Client ' + k.toUpperCase() }, evenement: { date, type: 'Anniversaire' }, createdAt: '2026-12-01T00:00:00Z' });
      await store.set('devis/v' + k, { id: 'v' + k, numero: 'D-' + k, statut: 'accepte', regle: true, demandeId: 'o' + k, clientId: 'c' + k, clientNom: 'Client ' + k.toUpperCase(), evenement: { date, type: 'Anniversaire' }, lignes, createdAt: '2026-12-01T00:00:00Z' });
    };
    const lg = { designation: vrai.nom, produit: 'lieu-' + vrai.slug, qte: 1, puCents: 200000, tva: 20 };
    await poser('seul', [lg]); await poser('plein', [lg, { designation: 'Cocktail 22 pièces', qte: 50, puCents: 3000, tva: 10 }]);
    assert.equal((await call('/api/auth/login', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' })).status, 200);
    let P = (await call('/api/admin/prepa')).j;
    assert.deepEqual([P.aRealiser, P.urgentBon, P.attenteBon], [['vplein'], ['vplein'], ['vplein']]);
    assert.equal(P.devis.find(d => d.devisId === 'vseul').lieuSeul, true);
    const ag = async () => (await call('/api/admin/actions/agenda')).j.filter(x => x.date === date).map(x => x.id);
    assert.deepEqual(await ag(), ['devis-vplein'], 'ni prestation, ni « événement client » pour le lieu seul');
    const ov = async () => (await call('/api/admin/actions/opps-validees')).j.liste.find(x => x.id === 'oseul');
    let x = await ov();
    assert.deepEqual([x.suivi.bon.etat, x.suivi.deroule.etat, x.pret], ['sans', 'sans', true]);
    /* on peut toujours le demander à la main, puis revenir en arrière */
    assert.equal((await call('/api/admin/actions/opps-validees/oseul/case', { quoi: 'bon', etat: 'afaire' })).j.x.suivi.bon.etat, 'afaire');
    P = (await call('/api/admin/prepa')).j; assert.deepEqual([...P.aRealiser].sort(), ['vplein', 'vseul']);
    await call('/api/admin/actions/opps-validees/oseul/case', { quoi: 'bon', etat: '' });
    x = await ov(); assert.equal(x.suivi.bon.etat, 'sans');
    /* quelqu'un noté à la main dans le planning : la prestation y revient */
    await store.set('planningEquipe/devis-vseul', { personnes: [{ nom: 'Marc ESSAI' }] });
    assert.deepEqual((await ag()).sort(), ['devis-vplein', 'devis-vseul']);
    await store.delete('planningEquipe/devis-vseul');
    /* avis : la prestation est bien dans la liste des demandes à envoyer, avec le texte d'un lieu */
    const EA = require('../server/envoi-avis'), data = async c => (await store.list(c)).map(y => ({ ...y.data, id: y.id }));
    const pr = EA.prestations({ devis: await data('devis'), demandes: await data('demandes') }).find(y => y.nom === 'Client SEUL');
    assert.equal(pr.genre, 'lieu');
  } finally { srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
