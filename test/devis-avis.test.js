'use strict';
/* Avis clients juste avant la signature du devis (Jean-Luc 2026-12-16) : bouton vers /temoignages, retour au devis. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('page devis : bouton « Voir les centaines d’avis » avant la signature, retour au devis depuis les avis', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const brevo = { live: false, async sendEmail() { return { test: true }; }, async sendSms() { return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body, anonyme } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', ...(anonyme ? {} : { cookie }) }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc && !anonyme) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, j };
  };
  try {
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    const cl = await call('/api/admin/clients', { method: 'POST', body: { nom: 'sophie durand', email: 'sophie@example.test', tel: '0699999999' } });
    const id = (await call('/api/admin/actions/devis-vierge', { method: 'POST', body: { clientId: cl.j.id } })).j.id;
    const d = (await call('/api/admin/devis/' + id)).j;
    await call('/api/admin/devis/' + id, { method: 'PUT', body: { ...d, lignes: [{ designation: 'Colombo de poulet', qte: 10, unite: 'portion', puCents: 1250, tva: 10 }] } });
    // aperçu (brouillon) : bouton présent, retour vers l'aperçu
    const ap = (await call(`/api/admin/devis/${id}/apercu`)).j;
    assert.match(ap, /Voir les centaines d’avis de nos clients/);
    assert.match(ap, new RegExp(`/temoignages\\?retour=${encodeURIComponent(`/api/admin/devis/${id}/apercu`).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
    assert.equal((await call('/api/admin/actions/envoyer-devis/' + id, { method: 'POST', body: { canaux: ['email'] } })).status, 200);
    const page = (await call('/devis/' + d.token, { anonyme: true })).j;
    const iAvis = page.indexOf('id="avis-devis"'), iSign = page.indexOf('id="bon"');
    assert.ok(iAvis > 0 && iAvis < iSign, 'le bloc des avis est juste avant la signature');
    assert.match(page, /Note Google/);
    assert.doesNotMatch(page.slice(iAvis, iSign), /avis Google/i, 'les avis du site ne sont jamais présentés comme Google');
    const href = page.slice(iAvis, iSign).match(/href="(\/temoignages\?retour=[^"]+)"/)[1];
    assert.equal(href, '/temoignages?retour=' + encodeURIComponent('/devis/' + d.token));
    // page des avis venue du devis : bouton « Revenir à mon devis »
    const av = (await call(href, { anonyme: true })).j;
    assert.match(av, new RegExp(`class="avis-retour"><a class="btn btn-or" href="/devis/${d.token}#avis-devis">← Revenir à mon devis`));
    // sans retour, ou avec une adresse étrangère : pas de bouton
    assert.doesNotMatch((await call('/temoignages', { anonyme: true })).j, /avis-retour/);
    assert.doesNotMatch((await call('/temoignages?retour=' + encodeURIComponent('https://exemple.com/devis/abc'), { anonyme: true })).j, /avis-retour/);
    assert.doesNotMatch((await call('/temoignages?retour=' + encodeURIComponent('//exemple.com'), { anonyme: true })).j, /avis-retour/);
  } finally { srv.close(); }
});
