'use strict';
/* Animation bissap 2 h, 8,90 € TTC par personne dès 30 personnes (Jean-Luc, 2026-12-12) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const B = require('../server/animation-bissap');

const silence = { log() {}, warn() {}, error() {}, info() {} };
const envDe = dir => ({ DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' });

test('Animation bissap : fiche 2 h, 8,90 € TTC/pers., min 30, définition, photos Pexels', () => {
  const f = B.fiche('2026-12-12');
  assert.equal(f.prixCents, 890);
  assert.equal(f.min, 30);
  assert.equal(f.unite, 'personne');
  assert.equal(f.rangements.douceurs, 'animations');
  assert.match(f.extrait, /2 heures/);
  assert.match(f.sousPhoto.join(' '), /QU’EST-CE QUE LE BISSAP/);
  assert.match(f.sousPhoto.join(' '), /hibiscus/);
  assert.ok(f.photos.length >= 3 && f.photos.every(p => /^https:\/\/images\.pexels\.com\//.test(p.src)));
  assert.ok(f.seoTitre.length <= 70 && f.seoDescription.length <= 160);
});

test('Animation bissap : en ligne dans Animations sucrées, prix d’achat jamais visible', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: envDe(dir), noTimers: true, log: silence });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const get = async u => (await fetch(base + u)).text();
    assert.match(await get('/douceurs'), /\/douceurs\/animation-bissap/);
    const h = await get('/douceurs/animation-bissap');
    assert.match(h, /Animation bissap/);
    assert.match(h, /8,90/);
    assert.match(h, /fleurs d’hibiscus/);
    assert.doesNotMatch(h, /coutCents|3,50 €/);
  } finally { srv.close(); }
});

test('Bissap proposé (non coché) sur les fiches africaines et suggéré dans « Souvent pris avec »', () => {
  const B2 = require('../server/animation-bissap');
  const afr = { slug: 'mafe', sous: 'buffet-africain', propositions: [] };
  const L = B2.propositionsAvecBissap(afr);
  assert.equal(L.length, 1);
  assert.deepEqual(L[0].slugs, ['animation-bissap']);
  assert.ok(!L[0].coche);
  assert.equal(B2.propositionsAvecBissap({ slug: 'colombo', sous: 'buffet-antillais' }).length, 0);
  assert.equal(B2.propositionsAvecBissap({ ...afr, propositions: [{ titre: 'x', slugs: ['animation-bissap'] }] }).length, 1);
  const bis = B2.fiche('x');
  const c = { bySlug: new Map([['mafe', afr], ['animation-bissap', bis]]) };
  const ANC = require('../server/anciens');
  const comp = ANC.complements([], [{ produit: 'mafe', designation: 'Mafé' }], c);
  assert.equal(comp[0]?.slug, 'animation-bissap');
  assert.equal(comp[0].ligne.qte, 30);
  assert.equal(ANC.complements([], [{ produit: 'mafe' }, { produit: 'animation-bissap' }], c).length, 0);
  assert.equal(ANC.complements([], [{ produit: 'autre' }], c).length, 0);
});
