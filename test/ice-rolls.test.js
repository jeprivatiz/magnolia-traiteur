'use strict';
/* Stand de ice rolls : 990 € TTC jusqu'à 100 personnes, 7,90 € par personne en plus (Jean-Luc, 2026-12-31) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const I = require('../server/ice-rolls');
const D = require('../server/devis');

const silence = { log() {}, warn() {}, error() {}, info() {} };

test('Ice rolls : forfait, achat, suppléments par personne et 5 photos présentes', () => {
  const f = I.fiche('x');
  assert.equal(f.prixCents, 99000);
  assert.equal(f.coutCents, 30000);
  assert.equal(f.photos.length, 5);
  for (const p of f.photos) assert.ok(fs.existsSync(path.join(__dirname, '../public', p.src)), p.src);
  for (const o of f.groupes[0].options) {
    assert.equal(o.supCents, (o.personnes - 100) * 790);
    assert.equal(o.coutCents, (o.personnes - 100) * 200);
  }
  assert.equal(f.groupes[0].options.at(-1).personnes, 150);
  assert.ok(f.seoTitre.length <= 70 && f.seoDescription.length <= 160);
  assert.equal(require('../server/animateurs-animations').personneAProposer(f), null);
});

test('Ice rolls : pas de devis automatique si les invités dépassent la capacité choisie', () => {
  const p = I.fiche('x'), c = { bySlug: new Map([[p.slug, p]]) };
  const r = (id, invites) => D.raisonsDevisManuel({ type: 'devis', lignes: [{ slug: p.slug, titre: p.titre, qte: 1, prixCents: p.prixCents, choix: { invites: [id] } }],
    evenement: { date: '2099-01-10', invites, ville: 'Paris', cp: '75011' }, livraison: { km: 40 }, contact: { tel: '0600000000' } }, c, {}).join(' | ');
  assert.match(r('p100', 130), /prévu pour 100 personnes alors que 130/);
  assert.doesNotMatch(r('p130', 130), /prévu pour/);
});

test('Ice rolls : en ligne dans Animations sucrées, prix d’achat jamais visible', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: silence });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    assert.match(await (await fetch(base + '/douceurs')).text(), /\/douceurs\/stand-de-ice-rolls/);
    const h = await (await fetch(base + '/douceurs/stand-de-ice-rolls')).text();
    assert.match(h, /990,00 €/);
    assert.match(h, /Thaïlande/);
    assert.doesNotMatch(h, /coutCents|300,00 €|prix d’achat/i);
  } finally { srv.close(); }
});
