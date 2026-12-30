'use strict';
/* 📜 Règles d'envoi (Jean-Luc, 2026-12-15, Mon espace perso) : résumé lu dans les vrais réglages, réservé à l'Administrateur. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('Règles d’envoi : réglages réels (interrupteurs, lieu remplacé, acompte, livraison)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-re-'));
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
    assert.equal((await call('/api/admin/regles-envoi')).status, 401, 'pas sans connexion');
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const { j, status } = await call('/api/admin/regles-envoi');
    assert.equal(status, 200, JSON.stringify(j));
    assert.equal(j.devisAuto, true);
    assert.equal(j.delaiJours, 2);
    assert.equal(j.acompte.seuilCents, 80000);
    assert.equal(j.acompte.pct, 50);
    assert.equal(j.acompte.delaiJours, 10);
    assert.ok(j.livraison.tranches.length >= 2);
    assert.equal(j.livraison.offerteDesCents, null); /* plus offerte automatiquement (Jean-Luc, 2026-12-30) */
    const champs = j.lieuxRemplaces.find(l => /champs/i.test(l.nom));
    assert.ok(champs, 'Champs-Élysées remplacé');
    assert.match(champs.par, /Tito/);
    assert.match(champs.texte, /désolés/);
    assert.equal(typeof j.boite.auto, 'boolean');
    assert.equal(typeof j.boite.essai, 'boolean');
    assert.ok(Array.isArray(j.alertes.regles));
    assert.equal(j.boite.petitBudget.seuilEur, 800, 'petit budget 1001 Salles / ABC Salles');
    assert.match(j.boite.petitBudget.texte, /premiers prix/);
    /* visible de toute l'équipe (Jean-Luc, 2026-12-15) : un commercial sans droit particulier la lit aussi */
    assert.equal((await call('/api/admin/actions/equipe', { method: 'POST', body: { email: 'com@magnolia.test', prenom: 'Com', nomFamille: 'MERCIAL', password: 'mot-de-passe-5-essai', droits: {} } })).status, 200);
    cookie = '';
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'com@magnolia.test', password: 'mot-de-passe-5-essai' } })).status, 200);
    assert.equal((await call('/api/admin/regles-envoi')).status, 200, 'commercial');
  } finally { srv.close(); }
});

test('devis exact : une ville ou un code postal suffit pour la livraison (Jean-Luc, 2026-12-15)', () => {
  const { raisonsDevisManuel } = require('../server/devis');
  const cat = { bySlug: new Map() };
  const base = { type: 'devis', lignes: [], contact: { tel: '0601020304' }, evenement: { date: '2099-01-01', invites: 20 } };
  const adr = d => raisonsDevisManuel(d, cat).filter(x => /livraison impossibles/.test(x));
  assert.equal(adr({ ...base, evenement: { ...base.evenement, cp: '91140' }, livraison: { km: 30 } }).length, 0, 'code postal seul');
  assert.equal(adr({ ...base, evenement: { ...base.evenement, ville: 'Massy' }, livraison: { km: 30 } }).length, 0, 'ville seule');
  assert.equal(adr({ ...base, livraison: { km: 30 } }).length, 1, 'ni ville ni code postal');
});
