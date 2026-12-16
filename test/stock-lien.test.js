'use strict';
/* lien « application » de la gestion des stocks : seulement le stock, au nom de la personne, coupé par « Retirer » */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('lien application du stock : accès limité, nom sur les bons, retrait', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const sms = [];
  const brevo = { live: false, async sendEmail() { return { test: true }; }, async sendSms(o) { sms.push(o); return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', SITE_URL: 'https://exemple.test', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  const client = (entetes = {}, jar = {}) => { return async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, redirect: 'manual', headers: { 'content-type': 'application/json', 'x-mg': '1', ...entetes, cookie: Object.entries(jar).map(([k, v]) => k + '=' + v).join('; ') }, body: body ? JSON.stringify(body) : undefined });
    for (const c of r.headers.getSetCookie?.() || []) { const [kv] = c.split(';'); const [k, v] = kv.split('='); jar[k] = v; }
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, j };
  }; };
  try {
    const admin = client();
    assert.equal((await admin('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    const l = (await admin('/api/admin/stocks/liens', { method: 'POST', body: { prenom: 'Karim', nomFamille: 'benali', portable: '0612345678' } })).j;
    assert.equal(l.nom, 'Karim BENALI'); assert.match(l.lien, /^https:\/\/exemple\.test\/stock\/[\w-]{20,}$/);
    assert.equal((await admin(`/api/admin/stocks/liens/${l.id}/sms`, { method: 'POST', body: {} })).status, 200);
    assert.match(sms[0].content, /\/stock\//);
    const chemin = new URL(l.lien).pathname;
    const jarSt = {}; const st = client({ 'x-mg-app': 'stock' }, jarSt);
    const page = await st(chemin);
    assert.equal(page.status, 200); assert.match(page.j, /manifest\.webmanifest/);
    assert.match(page.j, /apple-touch-icon" sizes="180x180" href="\/stock-icon-180\.png/, 'icône propre au stock'); assert.doesNotMatch(page.j, /admin-icon/);
    const man = (await st(chemin + '/manifest.webmanifest')).j; assert.ok((typeof man === 'string' ? JSON.parse(man) : man).icons.every(i => /stock-icon/.test(i.src)));
    /* même téléphone, page /admin (back-office) : jamais pris pour le lien Stock, on demande la connexion */
    const bo = client({ 'x-mg-app': 'admin' }, jarSt);
    const sesBo = (await bo('/api/session')).j; assert.equal(sesBo.connecte, false); assert.ok(!sesBo.stockSeul);
    assert.equal((await bo('/api/admin/stocks')).status, 401);
    assert.equal((await st('/api/voix/etat')).status, 200, 'la voix marche aussi dans le lien Stock');
    assert.notEqual((await st('/api/ecoute', { method: 'POST' })).status, 403, 'l’écoute mains libres aussi');
    const ses = (await st('/api/session')).j;
    assert.equal(ses.stockSeul, true); assert.equal(ses.nom, 'Karim BENALI'); assert.deepEqual(ses.droits, { stock: true });
    for (const u of ['/api/admin/clients', '/api/admin/devis', '/api/admin/factures', '/api/admin/produits']) assert.equal((await st(u)).status, 403, u);
    assert.equal((await st('/api/admin/stocks/liens')).status, 403, 'pas de gestion des liens depuis le lien');
    const d = (await st('/api/admin/stocks')).j;
    const bon = (await st('/api/admin/stocks/bons', { method: 'POST', body: { type: 'inventaire', lignes: [{ articleId: d.articles[0].id, qte: 3, emplacement: 'Cave' }] } })).j;
    assert.equal(bon.bon.par, 'Karim BENALI');
    /* nouveau lien : l'ancien ne marche plus */
    const n = (await admin(`/api/admin/stocks/liens/${l.id}/nouveau`, { method: 'POST', body: {} })).j;
    assert.notEqual(n.lien, l.lien);
    assert.equal((await client()(chemin)).status, 404);
    assert.equal((await st('/api/admin/stocks')).status, 401);
    /* retirer : plus rien */
    const st2 = client({ 'x-mg-app': 'stock' }); await st2(new URL(n.lien).pathname);
    assert.equal((await st2('/api/admin/stocks')).status, 200);
    assert.equal((await admin('/api/admin/stocks/liens/' + l.id, { method: 'DELETE' })).status, 200);
    assert.equal((await st2('/api/admin/stocks')).status, 401);
  } finally { srv.close(); }
});

test('suivi de l’équipe : temps par rubrique, temps du lien Stock, filet du journal, lien relié au compte', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const mails = [];
  const brevo = { live: false, async sendEmail(o) { mails.push(o); return { test: true }; }, async sendSms() { return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', SITE_URL: 'https://exemple.test', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  const client = (entetes = {}, jar = {}) => async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, redirect: 'manual', headers: { 'content-type': 'application/json', 'x-mg': '1', ...entetes, cookie: Object.entries(jar).map(([k, v]) => k + '=' + v).join('; ') }, body: body ? JSON.stringify(body) : undefined });
    for (const c of r.headers.getSetCookie?.() || []) { const [kv] = c.split(';'); const [k, v] = kv.split('='); jar[k] = v; }
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, j };
  };
  try {
    const admin = client({ 'x-mg-app': 'admin', 'x-mg-zone': 'devis' });
    await admin('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    assert.equal((await admin('/api/admin/stocks/liens', { method: 'POST', body: { prenom: 'Karim' } })).status, 400, 'le nom est obligatoire');
    const k = (await admin('/api/admin/stocks/liens', { method: 'POST', body: { prenom: 'Karim', nomFamille: 'benali' } })).j;
    const c = (await admin('/api/admin/stocks/liens', { method: 'POST', body: { prenom: 'Chef', nomFamille: 'magnolia', email: 'CHEF@magnolia.test' } })).j;
    assert.equal(c.compte, true, 'même e-mail qu’un compte : relié'); assert.equal(k.compte, false);
    assert.equal((await admin(`/api/admin/stocks/liens/${k.id}/email`, { method: 'POST', body: { email: 'karim@exemple.fr' } })).status, 200);
    assert.match(mails[0].html, /\/stock\//); assert.equal(mails[0].to, 'karim@exemple.fr');
    await admin('/api/admin/actions/presence?z=devis', { method: 'POST' });
    const st = client({ 'x-mg-app': 'stock' }); await st(new URL(k.lien).pathname);
    assert.equal((await st('/api/admin/actions/presence', { method: 'POST' })).status, 200, 'le temps du lien Stock compte');
    const d = (await st('/api/admin/stocks')).j;
    await st('/api/admin/stocks/bons', { method: 'POST', body: { type: 'inventaire', lignes: [{ articleId: d.articles[0].id, qte: 2, emplacement: 'Cave' }] } });
    /* filet : une route sans ligne de journal en a une quand même */
    const nb0 = (await admin('/api/admin/actions/journal')).j.total;
    await admin('/api/admin/voix/mots', { method: 'POST', body: { mots: {} } });
    await new Promise(r => setTimeout(r, 80));
    assert.ok((await admin('/api/admin/actions/journal')).j.lignes.some(l => l.op === 'Voix : action' && l.path === '/voix/mots'), 'ligne du filet');
    await new Promise(r => setTimeout(r, 80));
    const j = (await admin('/api/admin/actions/journal')).j;
    assert.equal(j.intact, true);
    assert.ok(j.total > nb0, 'chaque action réussie est notée');
    const pk = j.personnes.find(p => p.cle === 'stock-' + k.id);
    assert.ok(pk && /Karim BENALI \(lien Stock\)/.test(pk.who) && pk.minutes >= 1 && pk.zones.stocks >= 1, 'temps du lien Stock, rubrique Gestion des stocks');
    assert.ok(pk.actions >= 1);
    const chef = j.personnes.find(p => p.zones.devis >= 1); assert.ok(chef, 'temps par rubrique');
    assert.ok(!j.personnes.some(p => p.cle === 'stock-' + c.id), 'lien relié au compte : pas de 2e ligne');
    /* lien relié à un compte : le journal porte le nom du compte, sans « (lien Stock) » ; dernière utilisation notée */
    const sc = client({ 'x-mg-app': 'stock' }); await sc(new URL(c.lien).pathname);
    await sc('/api/admin/stocks/bons', { method: 'POST', body: { type: 'inventaire', lignes: [{ articleId: d.articles[0].id, qte: 3, emplacement: 'Cave' }] } });
    await new Promise(r => setTimeout(r, 80));
    const moi = (await admin('/api/session')).j, nomCompte = moi.nom;
    const lc = (await admin('/api/admin/actions/journal')).j.lignes.filter(l => /^stock/i.test(l.op));
    assert.ok(lc.some(l => l.who === nomCompte), 'nom normal du compte : ' + nomCompte);
    assert.ok(!lc.some(l => /\(lien Stock\)/.test(l.who) && !/Karim/.test(l.who)), 'pas de « (lien Stock) » pour un compte');
    const L2 = (await admin('/api/admin/stocks/liens')).j;
    assert.ok(L2.find(l => l.id === c.id).utiliseLe, 'dernière utilisation notée');
    /* nom écrit autrement (sans tiret, sans e-mail) : relié au compte du même nom */
    const parts = String(nomCompte).split(' ');
    const n = (await admin('/api/admin/stocks/liens', { method: 'POST', body: { prenom: parts[0].replace(/-/g, ' '), nomFamille: parts.slice(1).join(' ') } })).j;
    assert.equal(n.compte, true, 'même nom qu’un compte : relié');
  } finally { srv.close(); }
});
