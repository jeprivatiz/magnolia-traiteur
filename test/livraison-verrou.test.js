'use strict';
/* Ligne de livraison (Jean-Luc, 2026-12-30) : un commercial l'ajoute, en change le montant, la met à 0 € ou l'offre ; il ne la supprime pas. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('un commercial change, met à 0 € ou offre la livraison, sans pouvoir la supprimer ; l’administrateur la supprime', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' };
  const { createApp } = require('../server/index');
  const app = await createApp({ env, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port;
  const session = () => { let cookie = ''; return async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => ({})) }; }; };
  const chef = session(), romain = session();
  try {
    await chef('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    await chef('/api/admin/actions/equipe', { method: 'POST', body: { nom: 'romain goujon', email: 'romain@magnolia.test', password: 'provisoire-123', droits: { toutes: true } } });
    await romain('/api/auth/login', { method: 'POST', body: { email: 'romain@magnolia.test', password: 'provisoire-123' } });
    const liv = { designation: 'Livraison et reprise', qte: 40, unite: 'km', puCents: 80, puBaseCents: 100, remisePct: 20, coutCents: 100, tva: 20, livraison: true };
    const buffet = { designation: 'Buffet', qte: 1, puCents: 50000, coutCents: 20000, tva: 10 };
    const n = await chef('/api/admin/actions/devis-vierge', { method: 'POST', body: {} }).catch(() => null);
    let id = n?.j?.id;
    if (!id) { const r = await chef('/api/admin/devis', { method: 'GET' }); id = r.j[0]?.id; }
    assert.ok(id, 'devis créé');
    const dv = (await chef('/api/admin/devis/' + id)).j;
    assert.equal((await chef('/api/admin/devis/' + id, { method: 'PUT', body: { ...dv, lignes: [buffet, liv] } })).status, 200);
    const d1 = (await romain('/api/admin/devis/' + id)).j;
    assert.equal((await romain('/api/admin/devis/' + id, { method: 'PUT', body: { ...d1, lignes: [buffet, { ...liv, puCents: 0, remisePct: 100, coutCents: 1 }] } })).status, 200, 'offrir');
    assert.equal((await chef('/api/admin/devis/' + id)).j.lignes.find(l => l.livraison).coutCents, 100, 'coût réel imposé');
    const LIVR = require('../public/js/livraison-paliers'), manuelle = LIVR.ligneManuelle({}, liv, { cents: 8550, ville: 'Massy' });
    for (const [l, attendu] of [[manuelle, 8550], [LIVR.ligneManuelle({}, manuelle, { cents: 0 }), 0], [manuelle, 8550]]) {
      assert.equal((await romain('/api/admin/devis/' + id, { method: 'PUT', body: { ...d1, lignes: [buffet, l] } })).status, 200);
      const x = (await romain('/api/admin/devis/' + id)).j.lignes.find(y => y.livraison);
      assert.equal(x.puCents, attendu); assert.equal(x.coutCents, 4000); assert.equal(x.manuel, true);
    }
    assert.equal((await romain('/api/admin/devis/' + id, { method: 'PUT', body: { ...d1, lignes: [buffet] } })).status, 403, 'retirer');
    assert.equal((await romain('/api/admin/devis/' + id, { method: 'PUT', body: { ...d1, lignes: [{ ...buffet, qte: 2 }, manuelle], remiseCents: 5000 } })).status, 200, 'le reste reste modifiable');
    const d2 = (await chef('/api/admin/devis/' + id)).j;
    assert.equal((await chef('/api/admin/devis/' + id, { method: 'PUT', body: { ...d2, lignes: [buffet, { ...liv, puCents: 0, remisePct: 100 }] } })).status, 200, 'l’administrateur peut l’offrir');
    assert.equal((await chef('/api/admin/devis/' + id, { method: 'PUT', body: { ...d2, lignes: [buffet] } })).status, 200, 'l’administrateur peut la retirer');
    /* ajoutée par le commercial sur un devis sans livraison (cas de Romain) */
    assert.equal((await romain('/api/admin/devis/' + id, { method: 'PUT', body: { ...d2, lignes: [buffet, LIVR.ligneManuelle({}, null, { cents: 12000 })] } })).status, 200);
    assert.equal((await romain('/api/admin/devis/' + id)).j.lignes.find(l => l.livraison).puCents, 12000);
    /* l'événement change de ville : le montant tapé à la main ne bouge pas, celui calculé suit la distance */
    const st = app.locals.store;
    await st.set('demandes/d_liv', { id: 'd_liv', type: 'devis', statut: 'devis_envoye', evenement: { cp: '91300', ville: 'Massy' }, createdAt: '2026-12-01' });
    for (const [k, l] of [['v_main', manuelle], ['v_auto', liv]]) await st.set('devis/' + k, { id: k, numero: k, statut: 'brouillon', demandeId: 'd_liv', evenement: { cp: '91300', ville: 'Massy' }, lignes: [buffet, l], createdAt: '2026-12-01' });
    assert.equal((await chef('/api/admin/actions/evenement-demande/d_liv', { method: 'POST', body: { cp: '75011', ville: 'Paris', km: 60 } })).status, 200);
    assert.equal((await st.get('devis/v_main')).lignes[1].puCents, 8550); assert.equal((await st.get('devis/v_auto')).lignes[1].qte, 60);
  } finally { srv.close(); }
});

test('personnel : prix et remise verrouillés pour un commercial, quantité libre, hors remise globale', () => {
  const { verrouPersonnel, totaux, marquerPersonnel } = require('../server/devis');
  const cat = { bySlug: new Map([['barman', { slug: 'barman', rubrique: 'personnel', prixCents: 3500, coutCents: 2000, tva: 20 }]]) };
  const serv = { designation: 'Personnel de service polyvalent', qte: 8, unite: 'heure', puCents: 4188, tva: 20, personnel: true };
  const bar = { designation: 'Barman', qte: 4, unite: 'heure', puCents: 3500, coutCents: 2000, tva: 20, produit: 'barman' };
  const avant = { lignes: [serv, bar] };
  /* remise et prix changés par un commercial : remis comme avant ; quantité gardée */
  const apres = verrouPersonnel(avant, [{ ...serv, qte: 12, puCents: 3000 }, { ...bar, puBaseCents: 3500, remisePct: 50, puCents: 1750 }], cat, {});
  assert.equal(apres[0].qte, 12); assert.equal(apres[0].puCents, 4188);
  assert.equal(apres[1].puCents, 3500); assert.equal(apres[1].remisePct, undefined); assert.equal(apres[1].personnel, true);
  /* nouvelle ligne de personnel : prix du catalogue */
  const neuf = verrouPersonnel({ lignes: [] }, [{ ...bar, puCents: 100 }], cat, {});
  assert.equal(neuf[0].puCents, 3500);
  /* remise globale : ni livraison ni personnel */
  const doc = { remiseCents: 10000, lignes: marquerPersonnel([{ designation: 'Buffet', qte: 1, puCents: 100000, tva: 10 }, bar], cat) };
  assert.equal(totaux(doc).ttcCents, 100000 - 10000 + 14000);
});
