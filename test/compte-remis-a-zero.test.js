/* Recréer une personne dont le compte est désactivé (Jean-Luc, 2026-12-28, compte d'Hermine : « Ce compte existe déjà ») */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('« + Ajouter une personne » avec l’adresse d’un compte désactivé le remet à zéro', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '', SITE_URL: 'https://www.magnolia.test' };
  const { createApp } = require('../server/index');
  const app = await createApp({ env, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port;
  const session = () => { let cookie = ''; return async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => ({})) }; }; };
  const EQ = '/api/admin/actions/equipe', chef = session(), rh = session();
  const login = (s, email, password) => s('/api/auth/login', { method: 'POST', body: { email, password } });
  const creer = (s, b) => s(EQ, { method: 'POST', body: { prenom: 'Hermine', nomFamille: 'Essai', email: 'hermine@magnolia.test', password: 'provisoire-123', droits: { diffusion: true }, ...b } });
  try {
    await login(chef, 'chef@magnolia.test', 'mot-de-passe-essai');
    const id = (await creer(chef, { droits: { diffusion: true, factures: true } })).j.id;
    assert.ok(id);

    /* compte actif : jamais écrasé, message qui dit quoi faire */
    const actif = await creer(chef, { password: 'autre-mdp-456' });
    assert.equal(actif.status, 409); assert.match(actif.j.error, /Hermine ESSAI.*Renvoyer ses accès/);
    assert.equal((await login(session(), 'hermine@magnolia.test', 'provisoire-123')).status, 200);

    /* ancien lien « choisir mon mot de passe » encore valable, puis compte désactivé */
    await chef(`${EQ}/${id}/renvoyer-acces`, { method: 'POST', body: {} });
    const lien = (await chef('/api/admin/actions/envois')).j.envois.map(e => (e.payload?.htmlContent || '').match(/#reset=([\w-]+)/)?.[1]).find(Boolean);
    assert.ok(lien);
    const chefId = (await chef(EQ)).j.find(u => u.email === 'chef@magnolia.test').id;
    await chef(`${EQ}/${id}`, { method: 'PATCH', body: { partage: [chefId] } });
    await chef(`${EQ}/${id}`, { method: 'PATCH', body: { desactive: true } });
    assert.equal((await login(session(), 'hermine@magnolia.test', 'provisoire-123')).status, 401);

    /* même adresse (majuscules comprises) : compte repris, accès envoyés */
    const r = await creer(chef, { email: 'Hermine@Magnolia.test', nomFamille: 'Corrigé', password: 'tout-neuf-789', envoyerAcces: true });
    assert.equal(r.status, 200); assert.equal(r.j.repris, true); assert.equal(r.j.id, id, 'même identifiant : historique gardé'); assert.equal(r.j.mail.ok, true);
    const L = (await chef(EQ)).j.filter(u => u.email === 'hermine@magnolia.test');
    assert.equal(L.length, 1, 'pas de doublon');
    assert.equal(L[0].desactive, false); assert.equal(L[0].nom, 'Hermine CORRIGÉ'); assert.equal(!!L[0].droits.factures, false, 'nouveaux droits seulement'); assert.deepEqual(L[0].partage, []);
    assert.equal((await login(session(), 'hermine@magnolia.test', 'provisoire-123')).status, 401, 'ancien mot de passe refusé');
    assert.equal((await login(session(), 'hermine@magnolia.test', 'tout-neuf-789')).status, 200);
    assert.equal((await session()('/api/auth/reset', { method: 'POST', body: { token: lien, password: 'par-ancien-lien' } })).status, 400, 'ancien lien coupé');
    assert.ok(JSON.stringify((await chef('/api/admin/actions/journal')).j).includes('compte remis à zéro'));

    /* quelqu'un qui gère l'équipe sans être Administrateur ne reprend pas le compte d'un Administrateur */
    const adm = (await creer(chef, { prenom: 'Ada', email: 'ada@magnolia.test', droits: { admin: true } })).j.id;
    await chef(`${EQ}/${adm}`, { method: 'PATCH', body: { desactive: true } });
    await creer(chef, { prenom: 'Rose', email: 'rose@magnolia.test', droits: { equipe: true, diffusion: true } });
    await login(rh, 'rose@magnolia.test', 'provisoire-123');
    assert.equal((await creer(rh, { prenom: 'Ada', email: 'ada@magnolia.test' })).status, 403);
  } finally { srv.close(); }
});
