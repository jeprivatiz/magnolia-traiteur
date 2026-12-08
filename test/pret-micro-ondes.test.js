'use strict';
/* Contrat de prêt gratuit de micro-ondes (Jean-Luc, 2026-12-03) : envoi par e-mail, signature en ligne, appareil identifié
   (marque, modèle, n° de série, photo) figé à la signature, pose et restitution du même appareil. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const PMO = require('../server/pret-micro-ondes');
const CPT = require('../server/compte-client');

const siret = (() => { for (let i = 0; i < 10; i++) { const s = '1234567890001' + i; if (CPT.siretValide(s)) return s; } })();
const PNG = 'data:image/png;base64,' + 'A'.repeat(2000);

test('lettre et contrat : appareil, propriété, même appareil, 3 mois, valeur', () => {
  const d = { responsable: 'Claire MARTIN', entreprise: 'ACME', appareil: PMO.nettoyerAppareil({ marque: 'Samsung', modele: 'MS23', serie: 'SN123', valeurCents: 12000, photo: '/media/mo.jpg' }) };
  assert.match(PMO.lettreTexte('', d), /^Bonjour Claire,/);
  assert.match(PMO.lettreTexte('', d), /\(Samsung MS23\)/);
  const h = PMO.emailHtml({ d, lien: 'https://x.test/pret-micro-ondes/abc', siteUrl: 'https://x.test' });
  assert.match(h, /pret-micro-ondes\/abc/); assert.match(h, /https:\/\/x\.test\/media\/mo\.jpg/); assert.match(h, /SN123/);
  const txt = PMO.conditions({}, d.appareil).map(x => x.join(' ')).join(' ');
  assert.match(txt, /propriété/); assert.match(txt, /même numéro de série/); assert.match(txt, /3 mois/); assert.match(txt, /120\s€ TTC/); assert.match(txt, /1875/);
  assert.equal(PMO.photoOk('javascript:alert(1)'), false); assert.equal(PMO.photoOk('https://exemple.test/a.jpg'), true);
});

test('contrat envoyé → signé en ligne → appareil figé → pose → retour du même appareil', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const envois = [];
  const brevo = { live: false, async sendEmail(o) { envois.push({ k: 'email', ...o }); return { test: true }; }, async sendSms(o) { envois.push({ k: 'sms', ...o }); return { test: true }; } };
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
  try {
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    const ap = await call('/api/admin/micro-ondes', { method: 'POST', body: { entreprise: 'ACME', apercu: 'contrat', appareil: { marque: 'Samsung' } } });
    assert.match(ap.j.html, /Contrat de prêt gratuit de micro-ondes/); assert.match(ap.j.html, /Samsung/);
    assert.equal((await call('/api/admin/micro-ondes', { method: 'POST', body: { entreprise: 'ACME', responsable: 'x', email: 'non' } })).status, 400);
    const env = await call('/api/admin/micro-ondes', { method: 'POST', body: { entreprise: 'ACME Conseil', responsable: 'claire martin', email: 'Claire@acme.test', adresse: '1 rue de Paris', cp: '75001', ville: 'Paris', appareil: { marque: 'Samsung', modele: 'MS23K', valeurCents: 15000, photo: 'https://images.exemple.test/mo.jpg' } } });
    assert.equal(env.status, 200, JSON.stringify(env.j));
    const p = env.j.pret, tok = p.token;
    assert.equal(p.responsable, 'Claire MARTIN'); assert.equal(p.statut, 'envoye');
    assert.ok(envois.find(e => e.k === 'email' && /micro-ondes/.test(e.subject) && e.html.includes('/pret-micro-ondes/' + tok)));
    const pg = await call('/pret-micro-ondes/' + tok, { anonyme: true });
    assert.equal(pg.status, 200); assert.match(pg.j, /images\.exemple\.test\/mo\.jpg/); assert.match(pg.j, /à compléter à la pose/);
    let r = await call('/api/pret-micro-ondes/' + tok, { method: 'POST', anonyme: true, body: { raisonSociale: 'ACME Conseil', siret, adresse: '1 rue de Paris', cp: '75001', ville: 'Paris', responsable: 'claire martin', fonction: 'office manager', tel: '0612345678', email: 'claire@acme.test', signNom: 'Claire MARTIN', signQualite: 'gérante', accepte: true, habilite: false, signature: PNG } });
    assert.equal(r.status, 400);
    r = await call('/api/pret-micro-ondes/' + tok, { method: 'POST', anonyme: true, body: { raisonSociale: 'ACME Conseil', siret, adresse: '1 rue de Paris', cp: '75001', ville: 'Paris', responsable: 'claire martin', fonction: 'office manager', tel: '0612345678', email: 'claire@acme.test', signNom: 'Claire MARTIN', signQualite: 'gérante', accepte: true, habilite: true, signature: PNG } });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    assert.equal((await call('/api/pret-micro-ondes/' + tok, { method: 'POST', anonyme: true, body: {} })).status, 409);
    /* après signature : la marque ne change plus, le n° de série vide se complète à la pose */
    r = await call(`/api/admin/micro-ondes/${p.id}/appareil`, { method: 'PUT', body: { marque: 'Autre', modele: 'MS23K', serie: 'SN-999', valeurCents: 99000, photo: 'https://images.exemple.test/mo.jpg' } });
    assert.equal(r.status, 200); assert.equal(r.j.pret.appareil.marque, 'Samsung'); assert.equal(r.j.pret.appareil.serie, 'SN-999'); assert.equal(r.j.pret.appareil.valeurCents, 15000);
    assert.deepEqual(r.j.verrou.sort(), ['marque', 'valeur']);
    const signe = await call('/pret-micro-ondes/' + tok, { anonyme: true });
    assert.match(signe.j, /Contrat de prêt de micro-ondes signé/); assert.match(signe.j, /SN-999/); assert.match(signe.j, /noté à la pose/);
    assert.equal((await call(`/api/admin/micro-ondes/${p.id}/etape`, { method: 'POST', body: { etape: 'retour', memeAppareil: true } })).status, 400);
    assert.equal((await call(`/api/admin/micro-ondes/${p.id}/etape`, { method: 'POST', body: { etape: 'pose', date: '2026-12-05', etat: 'Neuf' } })).status, 200);
    assert.equal((await call(`/api/admin/micro-ondes/${p.id}/etape`, { method: 'POST', body: { etape: 'retour', date: '2027-03-01' } })).status, 400);
    r = await call(`/api/admin/micro-ondes/${p.id}/etape`, { method: 'POST', body: { etape: 'retour', date: '2027-03-01', etat: 'bon état', memeAppareil: true } });
    assert.equal(r.j.pret.statut, 'restitue');
    const L = await call('/api/admin/micro-ondes');
    assert.equal(L.j.prets.length, 1); assert.equal(L.j.commandesMin, 10);
    assert.equal((await call(`/api/admin/micro-ondes/${p.id}`, { method: 'DELETE' })).status, 400);
    assert.equal((await call('/pret-micro-ondes/' + 'x'.repeat(24), { anonyme: true })).status, 404);
  } finally { srv.close(); }
});
