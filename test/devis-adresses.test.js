'use strict';
/* Devis signé : date et adresses modifiables ; deux adresses (facturation, livraison) sur le devis et la facture (Jean-Luc, 2026-12-29) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ADR = require('../server/devis-adresses');

test('adresse de facturation : devis, sinon fiche client, ou identique à la livraison', () => {
  const cl = { adresse: '1 rue A', cp: '75001', ville: 'Paris' }, ev = { adresse: '2 rue B', cp: '91300', ville: 'Massy' };
  assert.equal(ADR.enLigne(ADR.facturation({ evenement: ev }, cl)), '1 rue A, 75001 Paris');
  assert.equal(ADR.enLigne(ADR.facturation({ evenement: ev, facturation: { identique: true } }, cl)), '2 rue B, 91300 Massy');
  assert.equal(ADR.enLigne(ADR.facturation({ evenement: ev, facturation: { adresse: '3 rue C', cp: '69001', ville: 'Lyon' } }, cl)), '3 rue C, 69001 Lyon');
  assert.equal(ADR.nette({ adresse: ' ', cp: '', ville: '' }), undefined);
});

test('devis signé : date et adresses changées, tout le dossier suit, prix intacts', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const brevo = { live: false, async sendEmail() { return { test: true }; }, async sendSms() { return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body, anonyme } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', ...(anonyme ? {} : { cookie }) }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc && !anonyme) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, j };
  };
  const post = (u, body, o) => call(u, { method: 'POST', body, ...o }), put = (u, body) => call(u, { method: 'PUT', body });
  try {
    await post('/api/auth/login', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' });
    const pr = (await call('/api/admin/produits')).j.find(p => p.prixCents && p.statut !== 'masque');
    await post('/api/demandes', { nom: 'Claire MARTIN', email: 'claire@example.test', tel: '0612345678', evenement: 'Mariage', date: '2027-06-12', invites: 60, adresse: '8 rue Velpeau', cp: '92160', ville: 'Antony', horaire: 'Midi (11 h – 13 h)', km: 30, lignes: [{ slug: pr.slug, qte: Math.max(60, pr.min || 1) }], rgpd: true, consentement: true });
    const dem = (await call('/api/admin/demandes')).j.find(x => x.contact?.email === 'claire@example.test');
    assert.ok(dem, 'demande reçue');
    const id = (await post('/api/admin/actions/devis-depuis-demande/' + dem.id)).j.id, U = '/api/admin/devis/' + id, X = '/api/admin/actions/adresses-devis/' + id;
    let d = (await call(U)).j;
    /* devis non signé : les 2 adresses par le formulaire habituel */
    assert.equal((await post(X, { date: '2027-06-19' })).status, 400, 'pas signé : modification normale');
    assert.equal((await put(U, { ...d, lignes: [{ designation: 'Buffet', qte: 60, unite: 'personne', puCents: 3000, tva: 10 }, { designation: 'Livraison et reprise', detail: 'Antony · 30 km aller-retour', qte: 30, unite: 'km', puCents: 100, tva: 20, livraison: true }], facturation: { identique: false, adresse: '10 avenue Foch', cp: '75016', ville: 'Paris' } })).status, 200);
    await post('/api/admin/actions/envoyer-devis/' + id, { canaux: ['email'] });
    d = (await call(U)).j;
    let page = (await call('/devis/' + d.token, { anonyme: true })).j;
    assert.match(page, /Adresse de facturation<\/p><p>10 avenue Foch<br>75016 Paris/);
    assert.match(page, /Adresse de livraison<\/p><p>8 rue Velpeau<br>92160 Antony/);
    /* un onglet ouvert avant (sans la case) ne l'efface pas */
    const { facturation, ...ancien } = d; await put(U, ancien);
    assert.equal((await call(U)).j.facturation.cp, '75016');
    const sg = await post(`/api/devis/${d.token}/accepter`, { nom: 'Claire MARTIN', ok: true }, { anonyme: true });
    assert.equal(sg.status, 200, JSON.stringify(sg.j));
    /* bon de commande enregistré et acompte reçu (facture créée, pas envoyée) */
    const bon = (await call('/api/admin/prepa/' + id)).j.bon;
    await put('/api/admin/prepa/' + id, { ...bon, recuperation: { ...bon.recuperation, date: '2027-06-13' } });
    const rg = await post('/api/admin/actions/reglement-devis/' + id, { montantCents: 50000, date: '2026-12-29', moyen: 'Virement' });
    assert.equal(rg.status, 200, JSON.stringify(rg.j));
    const avant = (await call(U)).j;
    assert.equal((await post(X, { date: '' })).status, 400); assert.equal((await post(X, { cp: '75' })).status, 400);
    const r = await post(X, { date: '2027-06-19', horaire: '18 h', adresse: '3 allée des Roses', cp: '91300', ville: 'Massy', facturation: { identique: false, adresse: '5 rue de Rome', cp: '75008', ville: 'Paris' } });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    assert.match(r.j.phrases.join('|'), /Date : samedi 12 juin 2027 → samedi 19 juin 2027/);
    assert.match(r.j.alertes.join('|'), /frais de livraison signés/);
    d = (await call(U)).j;
    assert.equal(d.statut, 'accepte'); assert.equal(d.evenement.date, '2027-06-19'); assert.equal(d.evenement.ville, 'Massy'); assert.equal(d.facturation.ville, 'Paris');
    assert.deepEqual(d.lignes, avant.lignes, 'lignes et prix signés intacts'); assert.deepEqual(d.signature, avant.signature);
    assert.equal((await call('/api/admin/demandes/' + dem.id)).j.evenement.date, '2027-06-19');
    const b2 = (await call('/api/admin/prepa/' + id)).j.bon;
    assert.equal(b2.evenement.date, '2027-06-19'); assert.equal(b2.evenement.adresse, '3 allée des Roses'); assert.equal(b2.recuperation.date, '2027-06-20', 'reprise le lendemain, comme avant');
    let f = (await call('/api/admin/actions/facture/' + rg.j.id)).j;
    assert.equal(f.client.adresse, '5 rue de Rome\n75008 Paris'); assert.equal(f.livraison, '3 allée des Roses, 91300 Massy'); assert.equal(f.evenementDate, '2027-06-19'); assert.match(f.objet, /19 juin 2027/);
    const ag = JSON.stringify((await call('/api/admin/actions/agenda')).j);
    assert.match(ag, /devis-[^"]*"[^}]*"date":"2027-06-19"/, 'agenda à la nouvelle date');
    page = (await call('/devis/' + d.token, { anonyme: true })).j;
    assert.match(page, /5 rue de Rome<br>75008 Paris/); assert.match(page, /après la signature : Date/);
    assert.equal((await post(X, { date: '2027-06-19' })).j.rien, true);
    /* facture envoyée : elle ne bouge plus, on prévient */
    const ev = await post('/api/admin/actions/envoyer-facture/' + rg.j.id, { canaux: ['email'] });
    assert.equal(ev.status, 200, JSON.stringify(ev.j));
    /* par le formulaire du devis : même suivi, et l'historique « après signature » ne s'efface pas */
    d = (await call(U)).j;
    await put(U, { ...d, modifsEvenement: [], evenement: { ...d.evenement, date: '2027-06-26' } });
    d = (await call(U)).j;
    assert.equal(d.modifsEvenement.filter(m => m.signe).length, 2);
    assert.equal((await call('/api/admin/demandes/' + dem.id)).j.evenement.date, '2027-06-26');
    f = (await call('/api/admin/actions/facture/' + rg.j.id)).j; assert.equal(f.evenementDate, '2027-06-19');
    const r3 = await post(X, { date: '2027-07-03' }); assert.match(r3.j.alertes.join('|'), /déjà partie chez le client/);
  } finally { srv.close(); }
});
