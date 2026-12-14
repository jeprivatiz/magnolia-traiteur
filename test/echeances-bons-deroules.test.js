'use strict';
/* Bons de commande « À réaliser » 7 jours avant l'événement, puis déroulé « À envoyer » dès que le bon est rempli (Jean-Luc, 2026-12-14) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ECH = require('../server/echeances');

test('échéances : J-7 pour le bon, J-6 pour le déroulé', () => {
  assert.equal(ECH.moinsJours('2027-01-17', 7), '2027-01-10');
  assert.equal(ECH.moinsJours('2027-03-03', 6), '2027-02-25');
  const base = { confirme: true, retire: false, plateaux: false };
  const L = [
    { ...base, devisId: 'a', date: '2027-01-17' },             // à faire le 10 : oui le 10
    { ...base, devisId: 'b', date: '2027-01-18' },             // à faire le 11 : pas encore le 10
    { ...base, devisId: 'c', date: '2027-01-12' },             // en retard
    { ...base, devisId: 'd', date: '2027-01-15', plateaux: true },
    { ...base, devisId: 'e', date: '2027-01-14', confirme: false },
    { ...base, devisId: 'f', date: '2027-02-20', bon: { par: 'X' } },  // bon rempli tôt → déroulé à envoyer tout de suite
    { ...base, devisId: 'g', date: '2027-01-16', bon: { par: 'X' }, deroule: { statut: 'envoye' } },
    { ...base, devisId: 'h', date: '2027-01-09' },             // passé
  ];
  const E = ECH.echeances(L, '2027-01-10');
  assert.deepEqual(E.aRealiser.map(d => d.devisId), ['c', 'a']);
  assert.deepEqual(E.aEnvoyer.map(d => d.devisId), ['f']);
  assert.deepEqual(E.attenteBon.map(d => d.devisId), ['c']);
  assert.equal(ECH.echeances(L, '2027-01-11').aRealiser.map(d => d.devisId).join(), 'c,a,b');
  assert.equal(ECH.etatEcheance('2027-01-08', '2027-01-10').retard, 2);
});

test('parcours : bon à réaliser → déroulé à envoyer → envoyé', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, j };
  };
  try {
    const dans = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }); };
    const c = await app.locals.catalogue.get();
    const p = c.produits.find(x => x.prixCents >= 1000 && x.statut !== 'masque' && !(x.groupes || []).some(g => !g.facultatif) && !/plateau/i.test(x.slug + (x.rubrique || '')));
    const qte = Math.max(Math.ceil(200000 / p.prixCents), p.min || 1);
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    const ids = {};
    for (const [nom, n] of [['Lucie Martin', 5], ['Paul Henry', 30]]) {
      assert.equal((await call('/api/demandes', { method: 'POST', body: { nom, email: nom.split(' ')[0].toLowerCase() + '@example.test', tel: '06 12 34 56 78', evenement: 'Anniversaire', date: dans(n), invites: 60, cp: '75012', ville: 'Paris', lignes: [{ slug: p.slug, qte }] } })).status, 200);
      const dem = (await call('/api/admin/demandes')).j.find(d => d.contact?.nom?.startsWith(nom.split(' ')[0]));
      const r = await call('/api/admin/actions/reserver/' + dem.id, { method: 'POST', body: { montantCents: 100000, moyen: 'Chèque' } });
      assert.equal(r.status, 200, JSON.stringify(r.j)); ids[nom] = r.j.devisId;
    }
    const lucie = ids['Lucie Martin'], paul = ids['Paul Henry'];
    let L = (await call('/api/admin/prepa')).j;
    assert.equal(L.joursBon, 7);
    assert.ok(L.aRealiser.includes(lucie), 'J-5 : bon à réaliser (en retard)');
    assert.ok(!L.aRealiser.includes(paul), 'J-30 : pas encore');
    assert.ok(L.attenteBon.includes(lucie) && !L.aEnvoyer.includes(lucie));
    assert.equal(L.devis.find(d => d.devisId === lucie).echeanceBon, dans(-2));
    // bon rempli → quitte « À réaliser », arrive dans « À envoyer »
    const g = (await call('/api/admin/prepa/' + lucie)).j;
    assert.equal((await call('/api/admin/prepa/' + lucie, { method: 'PUT', body: { ...g.bon, regisseurs: [{ nom: 'Liam Bernard', tel: '06 11 22 33 44' }] } })).status, 200);
    L = (await call('/api/admin/prepa')).j;
    assert.ok(!L.aRealiser.includes(lucie) && L.aEnvoyer.includes(lucie) && !L.attenteBon.includes(lucie));
    // le déroulé est pré-rempli depuis le bon (régisseur), rien n'est envoyé tout seul
    const pr = (await call('/api/admin/deroules/preparer?devis=' + lucie + '&source=bon')).j;
    assert.equal(pr.source, 'bon'); assert.equal(pr.envoi.regisseur, 'Liam BERNARD'); assert.equal(pr.envoi.date, dans(5));
    // envoyé après relecture → quitte « À envoyer »
    const env = await call('/api/admin/deroules/envois', { method: 'POST', body: { ...pr.envoi, texte: 'Bonjour, voici votre déroulé.' } });
    assert.equal(env.status, 200, JSON.stringify(env.j));
    L = (await call('/api/admin/prepa')).j;
    assert.ok(!L.aEnvoyer.includes(lucie));
    assert.equal(L.devis.find(d => d.devisId === lucie).deroule.statut, 'envoye');
  } finally { srv.close(); }
});
