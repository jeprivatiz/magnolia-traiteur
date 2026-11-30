'use strict';
/* Espace client (Jean-Luc 2026-11-30) : e-mail + mot de passe, création par lien reçu par e-mail,
   onglets Demandes / Devis / Factures avec aussi les devis faits par un commercial (sans demande du site). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

test('espace client : mot de passe, connexion, tous les devis et factures', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const envois = [];
  const brevo = { live: false, async sendEmail(o) { envois.push({ k: 'email', ...o }); return { test: true }; }, async sendSms(o) { envois.push({ k: 'sms', ...o }); return { test: true }; } };
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, redirect: 'manual', headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, j };
  };
  try {
    const store = app.locals.store, c = await app.locals.catalogue.get();
    const p = c.produits.find(x => x.statut !== 'masque' && x.prixCents > 0 && !(x.groupes || []).length);
    const r0 = await call('/api/demandes', { method: 'POST', body: { type: 'devis', nom: 'claire dupont', email: 'Claire@Exemple.fr', tel: '0612345678', lignes: [{ slug: p.slug, qte: 30 }], evenement: 'Anniversaire', date: '2027-03-20', invites: 30, ville: 'Palaiseau' } });
    assert.equal(r0.status, 200);
    const cid = (await store.get('_clientemail/' + crypto.createHash('sha256').update('claire@exemple.fr').digest('hex')))?.id
      || (await store.list('clients')).map(x => x.data).find(x => x.email === 'claire@exemple.fr').id;
    /* devis fait par un commercial, sans demande du site, et sa facture envoyée ; plus une facture pas encore envoyée */
    const tok = 'tokdevis-commercial-0001';
    await store.set('devis/dv1', { id: 'dv1', numero: 'D-2027-0042', token: tok, clientId: cid, statut: 'envoye', titre: 'Cocktail de printemps', evenement: { type: 'Cocktail', date: '2027-04-10' }, lignes: [{ designation: 'Cocktail', qte: 40, unite: 'personne', puCents: 2500, tva: 10 }], createdAt: new Date().toISOString(), envoyeLe: new Date().toISOString(), validiteJusquau: '2099-01-01' });
    await store.set('_devistoken/' + crypto.createHash('sha256').update(tok).digest('hex'), { id: 'dv1' });
    await store.set('factures/f1', { id: 'f1', numero: 'F-2027-0007', token: 'tokfac-0001-0001-0001', clientId: cid, devisId: 'dv1', date: '2027-01-05', objet: 'Acompte cocktail', lignes: [{ designation: 'Acompte', qte: 1, puCents: 50000, tva: 10 }], envoyeeLe: new Date().toISOString() });
    await store.set('factures/f2', { id: 'f2', numero: 'F-2027-0008', token: 'tokfac-0002-0002-0002', clientId: cid, date: '2027-01-06', objet: 'En préparation', lignes: [{ designation: 'X', qte: 1, puCents: 100, tva: 10 }] });

    /* pas encore de mot de passe : connexion refusée */
    assert.equal((await call('/api/client/connexion', { method: 'POST', body: { email: 'claire@exemple.fr', password: 'nimporte-quoi' } })).status, 401);
    let page = await call('/espace-client');
    assert.match(page.j, /Me connecter/); assert.match(page.j, /type="password"/); assert.match(page.j, /Première connexion ou mot de passe oublié/);

    /* « Première connexion » : lien reçu par e-mail ; adresse inconnue = même réponse, aucun e-mail */
    envois.length = 0;
    assert.equal((await call('/api/client/lien', { method: 'POST', body: { email: 'inconnu@exemple.fr' } })).status, 200);
    assert.equal(envois.length, 0);
    assert.equal((await call('/api/client/lien', { method: 'POST', body: { email: 'claire@exemple.fr' } })).status, 200);
    const m = envois.find(e => e.k === 'email' && e.to === 'claire@exemple.fr');
    assert.ok(m, 'e-mail envoyé'); assert.match(m.subject, /créez votre mot de passe/);
    const t = m.html.match(/mot-de-passe\?t=([\w-]+)/)[1];
    page = await call('/espace-client/mot-de-passe?t=' + t);
    assert.match(page.j, /Bonjour Claire/); assert.match(page.j, /claire@exemple\.fr/);
    assert.equal((await call('/api/client/mot-de-passe', { method: 'POST', body: { t, password: 'court' } })).status, 400);
    cookie = '';
    assert.equal((await call('/api/client/mot-de-passe', { method: 'POST', body: { t, password: 'Magnolia2027' } })).status, 200);
    assert.ok(cookie.startsWith('mg_c='), 'connecté aussitôt');
    assert.equal((await call('/api/client/mot-de-passe', { method: 'POST', body: { t, password: 'Magnolia2028' } })).status, 400, 'lien à usage unique');

    /* l'espace : onglets, devis du commercial, facture envoyée seulement */
    page = await call('/espace-client');
    assert.match(page.j, /Bonjour Claire/);
    for (const o of ['Mes demandes', 'Mes devis', 'Mes factures', 'Mes informations']) assert.ok(page.j.includes(o), o);
    assert.ok(page.j.includes('D-2027-0042'), 'devis du commercial visible');
    assert.ok(page.j.includes('Voir et signer'));
    assert.ok(page.j.includes('F-2027-0007'));
    assert.ok(!page.j.includes('F-2027-0008'), 'facture non envoyée cachée');
    assert.ok(page.j.includes('Changer mon mot de passe'));
    assert.match(page.j, /data-panel="devis">/, 'onglet devis ouvert d’office (devis à signer)');

    /* déconnexion puis connexion e-mail + mot de passe */
    await call('/espace-client/deconnexion', { method: 'POST' });
    cookie = '';
    assert.equal((await call('/api/client/connexion', { method: 'POST', body: { email: 'claire@exemple.fr', password: 'mauvais-mdp' } })).status, 401);
    assert.equal((await call('/api/client/connexion', { method: 'POST', body: { email: ' CLAIRE@exemple.fr', password: 'Magnolia2027' } })).status, 200);
    page = await call('/espace-client?o=factures');
    assert.match(page.j, /data-panel="factures">/);

    /* changement de mot de passe une fois connecté */
    assert.equal((await call('/api/client/mot-de-passe', { method: 'POST', body: { password: 'NouveauMdp27' } })).status, 200);
    cookie = '';
    assert.equal((await call('/api/client/mot-de-passe', { method: 'POST', body: { password: 'NouveauMdp27' } })).status, 401);
    assert.equal((await call('/api/client/connexion', { method: 'POST', body: { email: 'claire@exemple.fr', password: 'NouveauMdp27' } })).status, 200);
  } finally { srv.close(); }
});
