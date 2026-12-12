'use strict';
/* « Barbara en écoute » : un appel transcrit → compte rendu noté sur la fiche du client. IA simulée. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('Barbara en écoute : compte rendu et conversation complète sur la fiche', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const prompts = [];
  const iaAsk = async p => { prompts.push(p); return JSON.stringify({ resume: 'Mariage de 80 personnes le 13 juin, buffet antillais.', convenu: ['Buffet antillais pour 80'], aFaire: ['Envoyer le devis demain'], devis: { utile: true, consignes: 'Mariage, 2027-06-13, 80 invités, buffet antillais, Palaiseau' }, client: { prenom: 'Martine', nom: 'Dupont' } }); };
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaAsk, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const st = app.locals.store;
    await st.set('clients/c_dup', { id: 'c_dup', nom: 'Martine DUPONT', tel: '0612345678' });
    assert.equal((await call('/api/admin/barbara/appel', { method: 'POST', body: { lignes: [] } })).status, 400);
    const r = await call('/api/admin/barbara/appel', { method: 'POST', body: { clientId: 'c_dup', minutes: 7, lignes: [{ t: '0:03', texte: 'Bonjour madame Dupont' }, { t: '0:10', texte: 'on serait 80 pour le mariage le 13 juin' }] } });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    assert.equal(r.j.note, true);
    assert.equal(r.j.client.id, 'c_dup');
    assert.equal(r.j.devis.utile, true);
    assert.equal(r.j.clientLu.prenom, 'Martine');
    assert.match(prompts[0], /on serait 80 pour le mariage/);
    const c = await st.get('clients/c_dup');
    const j = c.journal[c.journal.length - 1];
    assert.equal(j.type, 'appel');
    assert.match(j.texte, /Appel de 7 min/);
    assert.match(j.texte, /Envoyer le devis demain/);
    assert.match(j.transcription, /\[0:10\] on serait 80/);
    const h = await call('/api/admin/actions/historique-client/c_dup');
    assert.ok(JSON.stringify(h.j).includes('Appel écouté par Barbara'));
    assert.ok(JSON.stringify(h.j).includes('transcription'));
    /* sans fiche : rien sur aucun client, mais le compte rendu revient */
    const r2 = await call('/api/admin/barbara/appel', { method: 'POST', body: { lignes: [{ t: '0:01', texte: 'Allô' }] } });
    assert.equal(r2.status, 200); assert.equal(r2.j.note, false); assert.equal(r2.j.client, null);
    /* 🎧 Appels écoutés : les deux appels sont rangés, même celui sans fiche ; conversation, résumé refait, reliure après coup */
    const la = (await call('/api/admin/barbara/appels')).j.appels;
    assert.equal(la.length, 2);
    const sans = la.find(a => !a.clientId);
    assert.ok(sans && sans.resume, JSON.stringify(sans));
    assert.equal((await call('/api/admin/barbara/appels/' + sans.id)).j.lignes[0].texte, 'Allô');
    assert.equal((await call('/api/admin/barbara/appels/' + sans.id + '/resumer', { method: 'POST', body: {} })).status, 200);
    const rel = await call('/api/admin/barbara/appels/' + sans.id + '/client', { method: 'POST', body: { clientId: 'c_dup' } });
    assert.equal(rel.status, 200, JSON.stringify(rel.j));
    assert.equal((await call('/api/admin/barbara/appels')).j.appels.filter(a => a.clientId === 'c_dup').length, 2);
  } finally { srv.close(); }
});

test('Barbara a sa propre vignette (/barbara : icône, manifeste, aperçu du lien)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const h = await (await fetch(base + '/barbara')).text();
    assert.match(h, /apple-touch-icon" sizes="180x180" href="\/barbara\/icone-180.png\?v=photo"/);
    assert.match(h, /og:image" content="[^"]+\/barbara\/icone-512.png\?v=photo"/);
    assert.doesNotMatch(h, /admin-icon-180/);
    assert.match(h, /\/admin\/barbara.js/);
    const m = await (await fetch(base + '/barbara/manifest.webmanifest')).json();
    assert.equal(m.short_name, 'Barbara');
    assert.equal((await fetch(base + '/barbara-icon-180.png')).status, 200);
    assert.match(m.icons[2].src, /^\/barbara\/icone-512.png/);
    const ic = await fetch(base + '/barbara/icone-180.png');
    assert.equal(ic.status, 200); assert.match(ic.headers.get('content-type'), /png/);
  } finally { srv.close(); }
});

test('Chacun allume ou éteint sa Barbara ; coupée par le responsable = pas de rallumage', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  const session = () => { let cookie = ''; return async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; }; };
  try {
    const chef = session();
    await chef('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    assert.equal((await chef('/api/admin/actions/equipe', { method: 'POST', body: { email: 'romain@magnolia.test', prenom: 'Romain', nomFamille: 'GOUJON', password: 'mot-de-passe-3-essai' } })).status, 200);
    const romain = session();
    await romain('/api/auth/login', { method: 'POST', body: { email: 'romain@magnolia.test', password: 'mot-de-passe-3-essai' } });
    assert.equal((await romain('/api/admin/moi/barbara')).j.actif, true);
    assert.equal((await romain('/api/admin/moi/barbara', { method: 'POST', body: { actif: false } })).status, 200);
    assert.equal((await romain('/api/session')).j.barbara, false);
    assert.equal((await romain('/api/admin/barbara/memo')).status, 403);
    assert.equal((await romain('/api/admin/moi/barbara', { method: 'POST', body: { actif: true } })).status, 200);
    assert.equal((await romain('/api/session')).j.barbara, undefined);
    const uid = (await chef('/api/admin/barbara-acces')).j.find(u => u.email === 'romain@magnolia.test').id;
    await chef('/api/admin/barbara-acces', { method: 'POST', body: { uid, actif: false } });
    assert.equal((await romain('/api/admin/moi/barbara')).j.coupeeParResponsable, true);
    assert.equal((await romain('/api/admin/moi/barbara', { method: 'POST', body: { actif: true } })).status, 403);
  } finally { srv.close(); }
});

test('Le propriétaire coupé par erreur se rallume lui-même', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const moi = (await call('/api/admin/barbara-acces')).j.find(u => u.moi).id;
    await call('/api/admin/barbara-acces', { method: 'POST', body: { uid: moi, actif: false } });
    assert.equal((await call('/api/session')).j.barbaraChef, true);
    assert.equal((await call('/api/admin/moi/barbara', { method: 'POST', body: { actif: true } })).status, 200);
    assert.equal((await call('/api/session')).j.barbara, undefined);
  } finally { srv.close(); }
});

test('Vitesse de Barbara : rapide par défaut, réglable par le propriétaire seulement', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const vus = [];
  const iaChat = async o => { vus.push(o.rapide); return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Oui.' }] }; };
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaChat, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const h = [{ role: 'user', texte: 'bonjour' }, { role: 'assistant', texte: 'Bonjour.' }];
    const r1 = await call('/api/admin/barbara', { method: 'POST', body: { message: 'ça va ?', historique: h } });
    assert.equal(r1.status, 200); assert.equal(typeof r1.j.ms, 'number');
    assert.equal(vus.at(-1), true);
    assert.equal((await call('/api/admin/barbara-vitesse', { method: 'POST', body: { rapide: false } })).status, 200);
    await call('/api/admin/barbara', { method: 'POST', body: { message: 'ça va ?', historique: h } });
    assert.equal(vus.at(-1), false);
  } finally { srv.close(); }
});
