'use strict';
/* Barbara ajoute des produits au catalogue (Jean-Luc 2026-12-25) : ce qui manque est demandé, rien n'est créé avant le oui, pas de doublon,
   fiche masquée par défaut, photo jointe reprise, droits de la personne. IA simulée. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { trouverRubrique, trouverSection } = require('../server/barbara-produits');

test('rubrique et section retrouvées d’après ce qui est dit', () => {
  const R = [{ slug: 'boissons', nom: 'La cave de Magnolia' }, { slug: 'saveurs-du-monde', nom: 'Saveurs du monde', sous: [{ slug: 'buffet-antillais', nom: 'Buffet antillais' }, { slug: 'buffet-chinois', nom: 'Buffet chinois' }] }, { slug: 'lieux', nom: 'Lieux de réception' }];
  assert.equal(trouverRubrique(R, 'la cave').choix[0].r.slug, 'boissons');
  assert.equal(trouverRubrique(R, 'Antillais').choix[0].s.slug, 'buffet-antillais');
  assert.equal(trouverRubrique(R, 'buffet').choix.length, 2, 'plusieurs possibles : on demande');
  assert.equal(trouverRubrique(R, 'lieux').choix.length, 0);
  assert.equal(trouverSection('plats'), 'plats'); assert.equal(trouverSection('Vin rouge'), 'vins-rouges'); assert.equal(trouverSection('zzz'), '');
});

test('Barbara : nouveau produit, du manque à la fiche créée', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  let scenario = null, sys = '', recu = null;
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaChat: async ({ system, messages }) => { sys = [].concat(system).map(b => b.text ?? b).join('\n'); recu = messages; return scenario(messages); }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port;
  const jar = { c: '' };
  const call = async (u, { method = 'GET', body } = {}, j = jar) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie: j.c }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) j.c = sc.split(';')[0]; const t = await r.text(); let x; try { x = JSON.parse(t); } catch { x = t; } return { status: r.status, j: x }; };
  let retour = null;
  const parle = async (input, { j = jar, documents } = {}) => {
    let n = 0; scenario = msgs => { if (++n === 1) return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'proposer_nouveau_produit', input }] }; retour = JSON.parse(msgs[msgs.length - 1].content[0].content); return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Très bien.' }] }; };
    const r = await call('/api/admin/barbara', { method: 'POST', body: { message: 'Ajoute un produit', documents } }, j); assert.equal(r.status, 200, JSON.stringify(r.j)); return r.j;
  };
  try {
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    const S = app.locals.store, avant = (await S.list('produits')).length;

    /* il manque des choses : pas de carte, la fiche en préparation dit quoi demander */
    let r = await parle({ produits: [{ nom: 'Colombo de cabri Zed' }] });
    assert.equal(r.propositions.length, 0); assert.deepEqual(retour.aDemander[0].manque, ['Rubrique', 'Prix de vente TTC', 'Vendu par (personne, pièce, portion…)']);
    assert.ok(retour.rubriquesDuCatalogue.length > 3); assert.equal(r.dossier.type, 'produit_neuf'); assert.equal(r.dossier.prochaine, 'rubrique');
    assert.match(sys, /NOUVEAUX PRODUITS/);
    r = await parle({ produits: [] }); assert.equal(r.dossier.prochaine, 'nom');

    /* complet : carte, masqué même si « visible » est demandé sans photo, prix d'achat HT → TTC, minimum 5 */
    r = await parle({ produits: [{ nom: 'Colombo de cabri Zed', rubrique: 'buffet antillais', section: 'plats', prixTTC: 12.5, prixAchatHT: 5, unite: 'portion', statut: 'visible', allergenes: ['Céleri', 'inventé'], fournisseur: 'Chez Zed' }] });
    const p = r.propositions[0], f = p.produits[0].fiche;
    assert.equal(p.type, 'produits_neufs'); assert.equal(f.rubrique, 'saveurs-du-monde'); assert.equal(f.sous, 'buffet-antillais'); assert.equal(f.rangement, 'plats');
    assert.equal(f.prixCents, 1250); assert.equal(f.coutCents, 550); assert.equal(f.min, 5); assert.equal(f.statut, 'masque'); assert.deepEqual(f.allergenes, ['Céleri']);
    assert.match(retour.aDire[0], /MASQUÉ/); assert.deepEqual(retour.sansPhoto, ['Colombo de cabri Zed']);
    assert.equal((await S.list('produits')).length, avant, 'rien avant le oui');

    /* photo jointe : numérotée pour l'IA, copiée au oui, et la fiche peut alors être en ligne */
    const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 1)]);
    const d = await call('/api/admin/barbara/document', { method: 'POST', body: { nom: 'cabri.jpg', type: 'image/jpeg', data: jpg.toString('base64') } });
    assert.equal(d.status, 200, JSON.stringify(d.j));
    r = await parle({ produits: [{ nom: 'Colombo de cabri Zed', rubrique: 'buffet antillais', prixTTC: 12.5, unite: 'portion', statut: 'visible', photos: [1, 1, 7] }] }, { documents: [d.j.id] });
    assert.match(JSON.stringify(recu), /cabri\.jpg » \(image n° 1/);
    const l = r.propositions[0].produits[0]; assert.equal(l.fiche.statut, 'visible'); assert.deepEqual(l.photos, [{ docId: d.j.id, nom: 'cabri.jpg' }]);
    const ph = await call('/api/admin/barbara/photo-produit', { method: 'POST', body: { docId: l.photos[0].docId, titre: l.fiche.titre } });
    assert.equal(ph.status, 200, JSON.stringify(ph.j)); assert.match(ph.j.url, /^\/media\/colombo-de-cabri-zed-.*\.jpg$/);
    assert.equal((await call('/api/admin/barbara/photo-produit', { method: 'POST', body: { docId: 'doc_inconnu1' } })).status, 404);
    const cr = await call('/api/admin/produits', { method: 'POST', body: { ...l.fiche, photos: [{ src: ph.j.url, alt: l.fiche.titre }] } });
    assert.equal(cr.status, 200, JSON.stringify(cr.j));
    const enr = await S.get('produits/' + cr.j.id); assert.equal(enr.prixCents, 1250); assert.equal(enr.photos.length, 1); assert.equal(enr.sous, 'buffet-antillais');
    const page = await fetch(base + '/saveurs-du-monde/' + cr.j.id); assert.equal(page.status, 200); assert.match(await page.text(), /Colombo de cabri Zed/);

    /* déjà au catalogue (accents, pluriel, dans la même liste) */
    r = await parle({ produits: [{ nom: 'Colombos de Cabri zed', rubrique: 'buffet antillais', prixTTC: 3, unite: 'portion' }] });
    assert.equal(r.propositions.length, 0); assert.equal(retour.dejaAuCatalogue[0].produitId, cr.j.id);
    r = await parle({ produits: [{ nom: 'Vin Zed', rubrique: 'cave', section: 'vins rouges', prixVenteHT: 10, unite: 'bouteille' }, { nom: 'Vins zed', rubrique: 'cave', prixTTC: 1, unite: 'bouteille' }] });
    assert.equal(r.propositions[0].produits.length, 1); assert.equal(r.propositions[0].produits[0].fiche.tva, 20); assert.equal(r.propositions[0].produits[0].fiche.prixCents, 1200); assert.equal(retour.dejaAuCatalogue.length, 1);
    /* sans prix : seulement si c'est accepté */
    r = await parle({ produits: [{ nom: 'Plat Yod', rubrique: 'buffet antillais', unite: 'portion' }], sansPrixAccepte: true }); assert.equal(r.propositions[0].produits[0].fiche.prixCents, null);

    /* droits : sans « Modifier les prix » aucun prix ; sans « Gérer les produits » rien */
    for (const [email, droits] of [['julie@magnolia.test', { produits: true }], ['paul@magnolia.test', { diffusion: true }]]) assert.equal((await call('/api/admin/actions/equipe', { method: 'POST', body: { email, prenom: 'Test', nomFamille: 'ESSAI', password: 'mot-de-passe-3-essai', droits } })).status, 200);
    const julie = { c: '' }, paul = { c: '' };
    await call('/api/auth/login', { method: 'POST', body: { email: 'julie@magnolia.test', password: 'mot-de-passe-3-essai' } }, julie);
    await call('/api/auth/login', { method: 'POST', body: { email: 'paul@magnolia.test', password: 'mot-de-passe-3-essai' } }, paul);
    const essai = { produits: [{ nom: 'Plat Tau', rubrique: 'buffet antillais', prixTTC: 9, unite: 'portion' }] };
    r = await parle(essai, { j: julie }); assert.equal(r.propositions[0].droitPrix, false); assert.equal(r.propositions[0].produits[0].fiche.prixCents, null); assert.match(retour.aDire[0], /Modifier les prix/);
    r = await parle(essai, { j: paul }); assert.equal(r.propositions.length, 0); assert.match(retour.erreur, /Gérer les produits/);
    assert.equal((await call('/api/admin/barbara/photo-produit', { method: 'POST', body: { docId: 'x' } }, paul)).status, 403);
  } finally { srv.close(); }
});
