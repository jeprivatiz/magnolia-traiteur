'use strict';
/* 💬 Observation sans prix sur les devis (Jean-Luc, 2026-12-08) : visible par le client, jamais comptée ni dans la marge */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const S = require('../public/js/devis-sections.js');
const { totaux, marge } = require('../server/devis');

const OBS = { type: 'titre', note: true, designation: 'Une seule personne de service prise au lieu des 2 recommandées' };

test('sections : l’observation va sous « Observation » et reste où on l’a placée au rangement', () => {
  let l = [];
  l = S.inserer(l, { designation: 'Colombo', produit: 'x', qte: 1 }, 'buffet');
  l = S.inserer(l, { ...OBS }, S.sectionDe(OBS));
  assert.deepEqual(l.map(x => x.designation), ['Buffet & cocktail', 'Colombo', 'Observation', OBS.designation]);
  l = S.inserer(l, { designation: 'Serveur', personnel: true, qte: 1 }, 'personnel');
  assert.deepEqual(l.map(x => x.designation), ['Buffet & cocktail', 'Colombo', 'Personnel', 'Serveur', 'Observation', OBS.designation]);
  /* glissée sous Personnel puis « Ranger » : elle reste sous Personnel ; une ligne ajoutée à Personnel ne s'arrête pas à elle */
  const g = [l[0], l[1], l[2], l[3], l[5]];
  const r = S.ranger(g, () => null);
  assert.deepEqual(r.map(x => x.designation), ['Personnel', 'Serveur', OBS.designation, 'Observation', 'Colombo']);
  const i = r.findIndex(x => x.note); assert.equal(r[i - 1].designation, 'Serveur');
  assert.equal(S.aRanger([{ ...OBS }]), true);
});

test('totaux et marge : l’observation ne compte jamais', () => {
  const d = { lignes: [{ designation: 'Colombo', qte: 10, puCents: 1000, coutCents: 400, tva: 10 }, { ...OBS }] };
  assert.equal(totaux(d).ttcCents, 10000);
  const m = marge(d); assert.ok(!m.manquants || !m.manquants.length || !m.manquants.some(x => /personne de service/.test(JSON.stringify(x))));
});

test('page devis : observation visible, sans prix', async () => {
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
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const cl = await call('/api/admin/clients', { method: 'POST', body: { nom: 'Sophie Durand', email: 'sophie@example.test' } });
    const id = (await call('/api/admin/actions/devis-vierge', { method: 'POST', body: { clientId: cl.j.id } })).j.id;
    const d = (await call('/api/admin/devis/' + id)).j;
    await call('/api/admin/devis/' + id, { method: 'PUT', body: { ...d, lignes: [{ designation: 'Colombo de poulet', qte: 10, unite: 'portion', puCents: 1250, tva: 10 }, { ...OBS, designation: 'Caution à prévoir\nà la livraison du matériel' }] } });
    const apres = (await call('/api/admin/devis/' + id)).j;
    assert.equal(apres.lignes[1].note, true, 'le drapeau observation est gardé à l’enregistrement');
    const ap = (await call('/api/admin/devis/' + id + '/apercu')).j;
    assert.match(ap, /<tr class="obs"><td colspan="4"><span>💬 Observation<\/span>Caution à prévoir<br>à la livraison du matériel<\/td><\/tr>/);
    assert.match(ap, /125,00/);
  } finally { srv.close(); }
});
