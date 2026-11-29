'use strict';
/* « Renvoyer le devis au client avec lien de paiement » (Jean-Luc, 2026-11-29) : carte, virement, espèces à la livraison + caution */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('renvoyer le devis avec lien de paiement', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, j };
  };
  try {
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    const cl = await call('/api/admin/clients', { method: 'POST', body: { nom: 'Sophie Durand', email: 'sophie@example.test', tel: '06 12 34 56 78' } });
    const id = (await call('/api/admin/actions/devis-vierge', { method: 'POST', body: { clientId: cl.j.id } })).j.id;
    const d = (await call('/api/admin/devis/' + id)).j;
    await call('/api/admin/devis/' + id, { method: 'PUT', body: { ...d, evenement: { date: '2027-06-12', type: 'Mariage' }, lignes: [{ designation: 'Colombo de poulet', qte: 100, unite: 'portion', puCents: 1500, tva: 10 }] } });
    // rien de configuré : carte et virement refusés, espèces au-delà de 1 000 € refusées
    const info = (await call('/api/admin/actions/paiement-devis/' + id)).j;
    assert.equal(info.ttcCents, 150000); assert.equal(info.acompte.cents, 75000); assert.equal(info.carte, ''); assert.equal(info.virement, null);
    assert.equal((await call('/api/admin/actions/envoyer-paiement/' + id, { method: 'POST', body: { moyens: ['carte'], montantCents: 75000 } })).status, 400);
    assert.equal((await call('/api/admin/actions/envoyer-paiement/' + id, { method: 'POST', body: { moyens: ['virement'], montantCents: 75000 } })).status, 400);
    const trop = await call('/api/admin/actions/envoyer-paiement/' + id, { method: 'POST', body: { moyens: ['especes'] } });
    assert.equal(trop.status, 400); assert.match(trop.j.error, /1 000/);
    // Mon entreprise › Banque et paiement remplie
    const R = (await call('/api/admin/site')).j;
    await call('/api/admin/site', { method: 'PUT', body: { paiement: { lien: 'https://pay.sumup.com/b2c/MAGNOLIA', titulaire: 'MAGNOLIA TRAITEUR', iban: 'FR76 3000 4000 0500 0012 3456 789', bic: 'BNPAFRPPXXX' }, entreprise: { ...R.entreprise, banque: 'BNP Paribas' } } });
    const body = { moyens: ['carte', 'virement', 'especes'], montantCents: 75000, cautionCents: 30000, canaux: ['email', 'sms'] };
    const ap = (await call('/api/admin/actions/envoyer-paiement/' + id, { method: 'POST', body: { ...body, apercu: true } })).j;
    assert.match(ap.html, /Payer 750,00/); assert.match(ap.html, /FR76 3000/); assert.match(ap.html, /BNP Paribas/); assert.match(ap.html, /Référence à indiquer : <b>D-/);
    assert.match(ap.html, /Solde en espèces à la livraison : 750,00/); assert.match(ap.html, /ne pourra pas être livrée/); assert.match(ap.html, /caution par empreinte de carte bancaire de 300,00/i);
    assert.match(ap.sms, /750,00/); assert.match(ap.sms, /\/devis\//);
    assert.equal((await call('/api/admin/devis/' + id)).j.statut, 'brouillon', 'aperçu : rien envoyé');
    const r = await call('/api/admin/actions/envoyer-paiement/' + id, { method: 'POST', body });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    const d2 = (await call('/api/admin/devis/' + id)).j;
    assert.equal(d2.statut, 'envoye'); assert.equal(d2.paiementDemande.especesCents, 75000); assert.equal(d2.envois.length, 1); assert.ok(d2.envois[0].paiement);
    // page du client : bloc de paiement avant la signature
    const page = (await call('/devis/' + d2.token)).j;
    assert.match(page, /Votre règlement/); assert.match(page, /Payer 750,00/); assert.match(page, /ne pourra pas être livrée/); assert.match(page, /data-accept/);
    // historique client
    const h = JSON.stringify((await call('/api/admin/actions/historique-client/' + cl.j.id)).j);
    assert.match(h, /renvoyé avec demande de paiement/);
    // bon de préparation : espèces à encaisser
    const bon = await call('/api/admin/prepa/' + id + '/document');
    assert.equal(bon.status, 200); assert.match(bon.j, /À ENCAISSER EN ESPÈCES/);
  } finally { srv.close(); }
});
