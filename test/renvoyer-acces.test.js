/* « ✉️ Renvoyer ses accès » (Jean-Luc 2026-12-12) : lien pour choisir son mot de passe (7 jours), jamais le mot de passe en clair,
   trace dans l'activité, dernier e-mail d'accès visible sur la fiche, réservé à ceux qui gèrent l'équipe */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('renvoyer ses accès à un membre de l’équipe', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '', SITE_URL: 'https://nouveau.magnoliatraiteur.fr' };
  const { createApp } = require('../server/index');
  const app = await createApp({ env, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port;
  const session = () => { let cookie = ''; return async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => ({})) }; }; };
  const chef = session(), hermine = session(), com = session();
  try {
    await chef('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const id = (await chef('/api/admin/actions/equipe', { method: 'POST', body: { prenom: 'Hermine', nomFamille: 'Essai', email: 'hermine@magnolia.test', password: 'provisoire-123', envoyerAcces: false, droits: { diffusion: true } } })).j.id;
    assert.ok(id);
    let fiche = (await chef('/api/admin/actions/equipe')).j.find(u => u.id === id);
    assert.equal(fiche.dernierAcces, null, 'pas encore d’e-mail d’accès');

    const r = await chef(`/api/admin/actions/equipe/${id}/renvoyer-acces`, { method: 'POST', body: {} });
    assert.equal(r.status, 200); assert.equal(r.j.erreur, ''); assert.equal(r.j.live, false); assert.equal(r.j.email, 'hermine@magnolia.test');

    const mail = (await chef('/api/admin/actions/envois')).j.envois.find(e => e.payload?.to?.[0]?.email === 'hermine@magnolia.test');
    assert.ok(mail, 'e-mail noté dans le journal');
    assert.match(mail.payload.subject, /choisir votre mot de passe/);
    assert.ok(!mail.payload.htmlContent.includes('provisoire-123'), 'jamais le mot de passe en clair');
    const tok = (mail.payload.htmlContent.match(/https:\/\/nouveau\.magnoliatraiteur\.fr\/connexion#reset=([\w-]+)/) || [])[1];
    assert.ok(tok, 'lien sur SITE_URL vers la page « choisir son mot de passe »');
    assert.match(mail.payload.htmlContent, /Bonjour Hermine/);

    fiche = (await chef('/api/admin/actions/equipe')).j.find(u => u.id === id);
    assert.equal(fiche.dernierAcces?.etat, 'test');

    const jr = (await chef('/api/admin/actions/journal')).j;
    assert.ok(JSON.stringify(jr).includes('accès renvoyés'), 'trace dans l’activité');

    /* le lien sert à choisir son mot de passe (une seule fois), puis à se connecter */
    assert.equal((await hermine('/api/auth/reset', { method: 'POST', body: { token: tok, password: 'mon-nouveau-mdp' } })).status, 200);
    assert.equal((await hermine('/api/auth/login', { method: 'POST', body: { email: 'hermine@magnolia.test', password: 'mon-nouveau-mdp' } })).status, 200);
    assert.equal((await hermine('/api/auth/reset', { method: 'POST', body: { token: tok, password: 'encore-un-autre' } })).status, 400, 'lien à usage unique');

    /* réservé à ceux qui gèrent l'équipe */
    await chef('/api/admin/actions/equipe', { method: 'POST', body: { prenom: 'Paul', nomFamille: 'Com', email: 'paul@magnolia.test', password: 'provisoire-456', droits: { diffusion: true } } });
    await com('/api/auth/login', { method: 'POST', body: { email: 'paul@magnolia.test', password: 'provisoire-456' } });
    assert.equal((await com(`/api/admin/actions/equipe/${id}/renvoyer-acces`, { method: 'POST', body: {} })).status, 403);

    /* compte désactivé : refusé */
    await chef(`/api/admin/actions/equipe/${id}`, { method: 'PATCH', body: { desactive: true } });
    assert.equal((await chef(`/api/admin/actions/equipe/${id}/renvoyer-acces`, { method: 'POST', body: {} })).status, 400);
  } finally { srv.close(); }
});
