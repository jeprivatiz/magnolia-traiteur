'use strict';
/* Étape « En discussion » du Suivi client (Jean-Luc, 2026-12-08) : entre Relance et Accord client ; comptée dans la frise
   du tableau de bord, notée dans l'historique ; un devis renvoyé pendant la discussion ne fait pas revenir à « Devis envoyé ». */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('étape « En discussion » : statistiques, historique, devis renvoyé', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' };
  const log = { log() {}, warn() {}, error() {}, info() {} };
  const { createApp } = require('../server/index');
  const app = await createApp({ env, noTimers: true, log });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => ({})) }; };
  try {
    const c = await app.locals.catalogue.get();
    const p = c.produits.find(x => x.prixCents > 0 && x.statut !== 'masque' && !(x.groupes || []).length);
    assert.equal((await call('/api/demandes', { method: 'POST', body: { nom: 'Paul Discute', email: 'paul@example.test', tel: '06 12 34 56 78', evenement: 'Anniversaire', date: '2027-06-12', invites: 40, cp: '91140', ville: 'Villebon-sur-Yvette', lignes: [{ slug: p.slug, qte: Math.max(40, p.min || 1) }] } })).status, 200);
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const de = async () => (await call('/api/admin/demandes')).j.find(d => d.contact.nom === 'Paul DISCUTE' || /Paul/.test(d.contact.nom));
    const d = await de();
    const dv = (await call('/api/admin/actions/devis-depuis-demande/' + d.id, { method: 'POST' })).j;
    const v = (await call('/api/admin/devis/' + dv.id)).j;
    await call('/api/admin/devis/' + dv.id, { method: 'PUT', body: { ...v, lignes: v.lignes?.length ? v.lignes : [{ titre: 'Essai', qte: 40, prixCents: 1000 }] } });
    assert.equal((await call('/api/admin/actions/envoyer-devis/' + dv.id, { method: 'POST', body: {} })).status, 200);
    assert.equal((await de()).statut, 'devis_envoye');

    /* le commercial clique « En discussion » */
    const d1 = await de();
    assert.equal((await call('/api/admin/demandes/' + d.id, { method: 'PUT', body: { ...d1, statut: 'discussion' } })).status, 200);
    const d2 = await de();
    assert.equal(d2.statut, 'discussion');
    assert.equal(d2.historique.at(-1).statut, 'discussion');
    assert.ok(d2.historique.at(-1).at);

    /* comptée dans la frise du tableau de bord */
    const s = (await call('/api/admin/stats')).j;
    assert.equal(s.parStatut.discussion, 1);
    assert.equal(s.parStatut.devis_envoye, 0);

    /* nouveau devis envoyé pendant la discussion : on reste « En discussion » */
    assert.equal((await call('/api/admin/actions/envoyer-devis/' + dv.id, { method: 'POST', body: {} })).status, 200);
    assert.equal((await de()).statut, 'discussion');

    /* historique de la fiche client */
    const h = (await call('/api/admin/actions/historique-client/' + d.clientId)).j;
    assert.ok(h.events.some(e => /Étape : En discussion/.test(e.titre || e.texte || e.quoi || JSON.stringify(e))));

    /* accord du client : la discussion s'arrête */
    await call('/api/admin/demandes/' + d.id, { method: 'PUT', body: { ...(await de()), statut: 'accord' } });
    assert.equal((await de()).statut, 'accord');

    /* le client change d'avis : Refusé avec une raison → le devis est annulé ; Réactiver → il revient */
    const v1 = (await call('/api/admin/devis/' + dv.id)).j;
    assert.equal(v1.statut, 'envoye');
    await call('/api/admin/demandes/' + d.id, { method: 'PUT', body: { ...(await de()), statut: 'refuse', motifRefus: 'Événement annulé ou reporté' } });
    const v2 = (await call('/api/admin/devis/' + dv.id)).j;
    assert.equal(v2.statut, 'refuse'); assert.equal(v2.annulation.motif, 'Événement annulé ou reporté');
    assert.equal((await de()).historique.at(-1).motif, 'Événement annulé ou reporté');
    await call('/api/admin/demandes/' + d.id, { method: 'PUT', body: { ...(await de()), statut: 'devis_envoye', motifRefus: '' } });
    const v3 = (await call('/api/admin/devis/' + dv.id)).j;
    assert.equal(v3.statut, 'envoye'); assert.ok(!v3.annulation);
  } finally { srv.close(); }
});

test('le back-office connaît l’étape « En discussion » et ses compteurs', () => {
  const js = fs.readFileSync(path.join(__dirname, '../public/admin/admin.js'), 'utf8');
  assert.match(js, /discussion: 'En discussion'/);
  assert.match(js, /\['discussion', 'En discussion'\]/);
  assert.match(js, /data-qstep="\$\{k\}"/);
  assert.match(js, /btnEtape\(o, 'discussion'/);
  assert.match(js, /chronoFige/);
});
