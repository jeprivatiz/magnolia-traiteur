'use strict';
/* Adresses de livraison et de facturation saisies dans l'opportunité : reprises sur le devis et la facture (Jean-Luc, 2026-12-29) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('opportunité → devis → facture : les mêmes deux adresses', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const brevo = { live: false, async sendEmail() { return { test: true }; }, async sendSms() { return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, j };
  };
  const post = (u, body) => call(u, { method: 'POST', body }), put = (u, body) => call(u, { method: 'PUT', body });
  try {
    await post('/api/auth/login', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' });
    const pr = (await call('/api/admin/produits')).j.find(p => p.prixCents && p.statut !== 'masque');
    /* saisie dès le départ (« Devis avec l'IA », fiche client) */
    const ia = await post('/api/admin/actions/commande-ia', { fiche: { prenom: 'Paul', nom: 'DURAND', email: 'paul@example.test', tel: '0612345678', date: '2027-06-12', invites: 60, cp: '92160', ville: 'Antony', adresse: '8 rue Velpeau', facturation: { adresse: '10 avenue Foch', cp: '75016', ville: 'Paris' } }, articles: [{ slug: pr.slug, qte: 60 }], km: 30 });
    assert.equal(ia.status, 200, JSON.stringify(ia.j));
    const O = '/api/admin/demandes/' + ia.j.demandeId, U = '/api/admin/devis/' + ia.j.devisId, E = '/api/admin/actions/evenement-demande/' + ia.j.demandeId;
    let o = (await call(O)).j, d = (await call(U)).j;
    assert.equal(o.facturation.cp, '75016'); assert.equal(d.facturation.adresse, '10 avenue Foch'); assert.equal(d.evenement.adresse, '8 rue Velpeau');
    const cl = (await call('/api/admin/clients/' + o.clientId)).j; assert.equal(cl.adresse, '10 avenue Foch'); assert.equal(cl.livraison.adresse, '8 rue Velpeau');
    /* changées dans l'opportunité : le devis en cours suit */
    const r = await post(E, { adresse: '3 allée des Roses', facturation: { adresse: '5 rue de Rome', cp: '75008', ville: 'Paris' } });
    assert.equal(r.status, 200, JSON.stringify(r.j)); assert.match(r.j.phrases.join('|'), /Adresse de facturation : 10 avenue Foch, 75016 Paris → 5 rue de Rome, 75008 Paris/);
    d = (await call(U)).j; assert.equal(d.evenement.adresse, '3 allée des Roses'); assert.equal(d.facturation.cp, '75008');
    assert.equal((await post(E, { facturation: { adresse: '5 rue de Rome', cp: '75008', ville: 'Paris' } })).j.rien, true);
    /* une fiche ouverte avant ne l'efface pas ; un nouveau devis et une copie la reprennent */
    o = (await call(O)).j; const { facturation, ...ancien } = o; await put(O, ancien); assert.equal((await call(O)).j.facturation.cp, '75008');
    for (const a of ['devis-depuis-demande/' + o.id, 'dupliquer-devis/' + d.id]) { const n = (await post('/api/admin/actions/' + a, {})).j; assert.equal((await call('/api/admin/devis/' + n.id)).j.facturation.cp, '75008', a); }
    /* signé puis facturé */
    await post('/api/admin/actions/reserver/' + o.id, { montantCents: 10000, moyen: 'Virement', date: '2026-12-29' });
    const f = (await call('/api/admin/actions/factures')).j[0], fx = (await call('/api/admin/actions/facture/' + f.id)).j;
    assert.equal(fx.client.adresse, '5 rue de Rome\n75008 Paris'); assert.equal(fx.livraison, '3 allée des Roses, 92160 Antony');
    /* devis signé : son bouton met aussi l'opportunité à jour */
    const id = fx.devisId; await post('/api/admin/actions/adresses-devis/' + id, { facturation: { identique: true } });
    assert.equal((await call(O)).j.facturation.identique, true);
  } finally { srv.close(); }
});
