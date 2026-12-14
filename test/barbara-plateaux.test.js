'use strict';
/* Barbara et la Gestion des plateaux (Jean-Luc 2026-12-14 : « Barbara n'a toujours pas accès à la gestion des plateaux et leur prix
   pour les mettre sur mon devis », « on a bien les prix hors taxes, mais aucun prix TTC pour le client »). IA simulée. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const PM = require('../server/plateaux-metro');

test('prix client d’un plateau : fixé, sinon estimé d’après le prix à la pièce des formules', () => {
  const F = [{ slug: 'a', titre: 'Petit cocktail', prixCents: 2700, unite: 'personne', compo: { piecesParPers: 18, plateaux: [{ id: 'p1' }] } },
    { slug: 'b', titre: 'Grand cocktail', prixCents: 4000, unite: 'personne', compo: { piecesParPers: 20, plateaux: [] } }];
  const p1 = { id: 'p1', nom: 'Saveurs des régions', pieces: 40, offres: [{ fournisseur: 'Metro', prixCents: 3200 }] };
  const e = PM.prixClient(p1, F);
  assert.equal(e.source, 'formules'); assert.equal(e.parPieceCents, 150); assert.equal(e.venteCents, 6000); assert.equal(e.tva, 10);
  /* plateau qu'aucune formule ne coche : médiane de toutes les formules (1,50 et 2,00 → 1,75 la pièce) */
  assert.equal(PM.prixClient({ ...p1, id: 'p2' }, F).venteCents, 7000);
  assert.equal(PM.prixClient({ ...p1, venteCents: 5990 }, F).source, 'saisi');
  assert.equal(PM.prixClient({ ...p1, famille: 'salade' }, F), null, 'une salade se compte en portions : pas d’estimation');
  const y = PM.majPlateau(p1, { venteCents: 5990, achatCents: 3300, pieces: 42 });
  assert.equal(y.venteCents, 5990); assert.equal(y.offres[0].prixCents, 3300); assert.equal(y.pieces, 42); assert.equal(p1.offres[0].prixCents, 3200, 'original intact');
  assert.equal(PM.majPlateau(y, { venteCents: null }).venteCents, undefined);
});

test('Barbara : lit les plateaux, les modifie avec oui et les met sur un devis', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  let scenario = null;
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaChat: async ({ messages }) => scenario(messages), noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; };
  let retour = null;
  const outil = (name, input) => { let n = 0; return msgs => { if (++n === 1) return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name, input }] }; retour = JSON.parse(msgs[msgs.length - 1].content[0].content); return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Voilà.' }] }; }; };
  const parle = async (message, sc) => { scenario = sc; const r = await call('/api/admin/barbara', { method: 'POST', body: { message } }); assert.equal(r.status, 200, JSON.stringify(r.j)); return r.j; };
  try {
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    /* prix d'achat HT du plateau Saveurs des régions (40 pièces) tapé dans Gestion des plateaux */
    const m0 = (await call('/api/admin/metro')).j;
    const L = m0.plateaux.map(x => x.id === 'saveurs-regions' ? { ...x, offres: [{ fournisseur: 'Metro', prixCents: 3200, pieces: null }] } : x);
    assert.equal((await call('/api/admin/metro', { method: 'PUT', body: { plateaux: L } })).status, 200);
    const m1 = (await call('/api/admin/metro')).j;
    const est = m1.estimations['saveurs-regions'];
    assert.ok(est && est.venteCents > 0 && est.source !== 'saisi', JSON.stringify(est));

    /* 1. lecture */
    let r = await parle('Quel est le prix du plateau saveurs des régions ?', outil('plateaux_gestion', { texte: 'saveurs des régions' }));
    const pl = retour.plateaux.find(x => x.plateauId === 'saveurs-regions');
    assert.ok(pl, JSON.stringify(retour)); assert.equal(pl.prixAchatHT, '32,00 €'); assert.match(pl.prixClient, /ESTIMÉ/);
    assert.equal(pl.prixClientTTC, (est.venteCents / 100).toFixed(2).replace('.', ',') + ' €');
    assert.equal(r.montrer?.lien || r.ouvrir?.lien || '#/gplateaux', '#/gplateaux');

    /* 2. « estime-moi un devis avec 3 plateaux » : ligne au prix client, prix d'achat pour la marge, marquée estimée */
    const infos = { prenom: 'Paul', nom: 'Martin', tel: '06 11 22 33 44', typeEvenement: 'Cocktail d’entreprise', date: '2027-06-12', heure: '12:00', ville: 'Massy', invites: 40, prestations: '3 plateaux Saveurs des régions' };
    r = await parle('Estime un devis avec 3 plateaux Saveurs des régions', outil('proposer_devis', { ...infos, plateaux: [{ plateauId: 'saveurs-regions', qte: 3 }] }));
    const lg = r.propositions[0].libres[0];
    assert.equal(lg.designation, 'Saveurs des régions (canapés)'); assert.equal(lg.qte, 3); assert.equal(lg.unite, 'plateau');
    assert.equal(lg.puCents, est.venteCents); assert.equal(lg.coutCents, 3520); assert.equal(lg.tva, 10); assert.match(lg.detail, /estimé/);
    assert.match(retour.info, /ESTIMÉ/); assert.match(retour.info, /Total des plateaux/);
    r = await parle('Et ça', outil('proposer_devis', { ...infos, plateaux: [{ plateauId: 'inconnu' }] }));
    assert.match(retour.erreur, /introuvable/);

    /* 3. fixer le prix client : carte, rien avant le oui, puis enregistrement partiel */
    r = await parle('Mets le plateau saveurs des régions à 59,90 € TTC', outil('proposer_modif_plateau', { modifs: [{ plateauId: 'saveurs-regions', prixClientTTC: 59.9 }] }));
    const pr = r.propositions[0];
    assert.equal(pr.type, 'plateaux'); assert.equal(pr.plateaux[0].champs.venteCents, 5990);
    assert.equal((await call('/api/admin/metro')).j.plateaux.find(x => x.id === 'saveurs-regions').venteCents, undefined, 'rien avant le oui');
    const ok = await call('/api/admin/metro/plateaux/maj', { method: 'POST', body: { lignes: [{ id: 'saveurs-regions', champs: pr.plateaux[0].champs }] } });
    assert.equal(ok.status, 200);
    const m2 = (await call('/api/admin/metro')).j;
    assert.equal(m2.plateaux.find(x => x.id === 'saveurs-regions').venteCents, 5990);
    assert.equal(m2.plateaux.find(x => x.id === 'saveurs-regions').offres[0].prixCents, 3200, 'prix d’achat gardé');
    assert.equal(m2.plateaux.length, m1.plateaux.length, 'aucun plateau perdu');
    r = await parle('Et maintenant ?', outil('proposer_devis', { ...infos, plateaux: [{ plateauId: 'saveurs-regions', qte: 3 }] }));
    assert.equal(r.propositions[0].libres[0].puCents, 5990); assert.doesNotMatch(r.propositions[0].libres[0].detail, /estimé/);
    /* PUT de l'écran : le prix client tapé est gardé */
    assert.equal((await call('/api/admin/metro', { method: 'PUT', body: { plateaux: m2.plateaux } })).status, 200);
    assert.equal((await call('/api/admin/metro')).j.plateaux.find(x => x.id === 'saveurs-regions').venteCents, 5990);
  } finally { srv.close(); }
});
