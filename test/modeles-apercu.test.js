'use strict';
/* 👁 Aperçu d'un modèle d'e-mail / de relance (Jean-Luc, 2026-12-18) : Outils › Modèles, bouton à droite de Supprimer.
   Le texte tapé est rempli avec un client d'exemple et habillé comme le vrai e-mail de relance. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('Modèles : aperçu e-mail et SMS tels que le client les recevra', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-ma-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, j };
  };
  try {
    const corps = { canal: 'email', sujet: 'Votre devis Magnolia {numero}', texte: 'Bonjour {prenom},\n\nVotre devis pour votre {evenement} : {lien}\n\nBelle journée' };
    assert.equal((await call('/api/admin/modeles/apercu', { method: 'POST', body: corps })).status, 401, 'pas sans connexion');
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const e = await call('/api/admin/modeles/apercu', { method: 'POST', body: corps });
    assert.equal(e.status, 200, JSON.stringify(e.j));
    assert.equal(e.j.sujet, 'Votre devis Magnolia D-2026-0123');
    assert.match(e.j.html, /Bonjour Marie,/);
    assert.match(e.j.html, /anniversaire/);
    assert.match(e.j.html, /Consulter mon devis/, 'bouton vers le devis quand {lien} est dans le texte');
    assert.doesNotMatch(e.j.html, /\{prenom\}|\{lien\}/);
    const sans = await call('/api/admin/modeles/apercu', { method: 'POST', body: { ...corps, texte: 'Bonjour {prenom}' } });
    assert.doesNotMatch(sans.j.html, /Consulter mon devis/, 'pas de bouton sans {lien}');
    const sms = await call('/api/admin/modeles/apercu', { method: 'POST', body: { canal: 'sms', texte: 'Magnolia : votre devis {numero} vous attend {lien}' } });
    assert.equal(sms.j.canal, 'sms');
    assert.match(sms.j.texte, /^Magnolia : votre devis D-2026-0123 vous attend https?:\/\/\S+\/devis\/exemple$/);
    assert.equal(sms.j.html, undefined);
  } finally { srv.close(); }
});
