'use strict';
/* Outils › Espace disque (2026-12-10, « ENOSPC: no space left on device ») : mesure, nettoyage sans perte, base protégée, message clair. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { FileStore } = require('../server/store');
const DISQUE = require('../server/disque');

test('espace disque : catégories, fichiers inutiles effacés, médias utilisés gardés', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const brevo = { live: false, async sendEmail() { return { test: true }; }, async sendSms() { return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'uploads'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body, form } = {}) => {
    const r = await fetch(base + u, { method, headers: { ...(form ? {} : { 'content-type': 'application/json' }), 'x-mg': '1', cookie }, body: form || (body ? JSON.stringify(body) : undefined) });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, j };
  };
  try {
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    const envoi = async nom => { const fd = new FormData(); fd.append('fichier', new Blob([Buffer.alloc(50000, 1)], { type: 'image/jpeg' }), nom); return call('/api/admin/actions/upload', { method: 'POST', form: fd }); };
    const u1 = await envoi('utilisee.jpg'), u2 = await envoi('inutilisee.jpg');
    assert.equal(u1.status, 200, JSON.stringify(u1.j));
    /* la photo 1 est posée sur un reportage du blog */
    await app.locals.store.set('blog/b1', { titre: 'Essai', photos: [{ url: u1.j.url }] });
    /* restes à effacer : fichier orphelin (vieux), fichier temporaire de la base, pièce jointe d'un e-mail supprimé */
    const vieux = Date.now() / 1000 - 7200;
    const orph = path.join(dir, 'uploads', 'orphelin-abcde.mp4'); fs.writeFileSync(orph, Buffer.alloc(120000)); fs.utimesSync(orph, vieux, vieux);
    const tmp = path.join(dir, 'db.clients.json.tmp'); fs.writeFileSync(tmp, 'x'.repeat(1000)); fs.utimesSync(tmp, vieux, vieux);
    fs.mkdirSync(path.join(dir, 'prive', 'boite', 'T-disparu'), { recursive: true }); fs.writeFileSync(path.join(dir, 'prive', 'boite', 'T-disparu', 'pj.pdf'), 'pdf');
    await app.locals.store.flush();

    const e = (await call('/api/admin/actions/disque')).j;
    assert.ok(e.place && e.place.total > 0, 'place du disque connue');
    assert.ok(e.categories.some(c => c.cle === 'photos'), 'photos comptées');
    assert.ok(e.categories.some(c => c.cle === 'base'), 'base comptée');
    assert.equal(e.jetables.n, 3, JSON.stringify(e.jetables.liste));
    const gros = Object.fromEntries(e.gros.filter(f => f.url).map(f => [f.url, f]));
    assert.equal(gros[u1.j.url].utilise, true);
    assert.equal(gros[u2.j.url].utilise, false);
    assert.ok(e.inutilises.some(f => f.url === u2.j.url), 'photo de la médiathèque non utilisée proposée');

    const n = (await call('/api/admin/actions/disque/nettoyer', { method: 'POST', body: {} })).j;
    assert.equal(n.n, 3);
    assert.ok(!fs.existsSync(orph) && !fs.existsSync(tmp));
    assert.ok(!fs.existsSync(path.join(dir, 'prive', 'boite', 'T-disparu')), 'dossier vide retiré');
    for (const u of [u1, u2]) assert.ok(fs.existsSync(path.join(dir, 'uploads', path.basename(u.j.url))), 'médias de la médiathèque gardés');

    /* alerte du tableau de bord : rien tant qu'il y a de la place */
    const a = (await call('/api/admin/actions/disque/alerte')).j;
    assert.ok(a.ok || a.juste !== undefined);
    /* disque presque plein : l'envoi est refusé avec un message clair, rien n'est écrit */
    const statfs = fs.statfsSync;
    fs.statfsSync = () => ({ blocks: 125000, bsize: 4096, bavail: 100, bfree: 100 });
    try {
      const r = await envoi('trop.jpg');
      assert.equal(r.status, 507); assert.match(r.j.error, /disque du serveur est plein/);
      const al = (await call('/api/admin/actions/disque/alerte')).j;
      assert.equal(al.juste, true); assert.equal(al.plein, true);
    } finally { fs.statfsSync = statfs; }
  } finally { srv.close(); }
});

test('base : disque plein → pas de plantage, nouvel essai, fichier d’avant intact', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const f = path.join(dir, 'db.json');
  const s = new FileStore(f);
  await s.set('a/1', { v: 1 }); await s.flush();
  const avant = fs.readFileSync(f, 'utf8');
  const ecrire = fs.writeFileSync;
  fs.writeFileSync = (p, ...r) => { if (String(p).endsWith('.tmp')) { ecrire(p, 'moitié'); throw Object.assign(new Error('ENOSPC: no space left on device, write'), { code: 'ENOSPC' }); } return ecrire(p, ...r); };
  try {
    await s.set('a/2', { v: 2 });
    await assert.rejects(s.flush(), /ENOSPC/);
    assert.equal(fs.readFileSync(f, 'utf8'), avant, 'ancien fichier intact');
    assert.ok(!fs.existsSync(f + '.tmp'), 'morceau écrit retiré');
    assert.equal(s.erreur.code, 'ENOSPC');
  } finally { fs.writeFileSync = ecrire; }
  await s.flush();
  assert.ok(JSON.parse(fs.readFileSync(f, 'utf8'))['a/2'], 'enregistré dès que la place revient');
  assert.equal(s.erreur, null);
  assert.ok(DISQUE.estPlein({ code: 'ENOSPC' }));
});
