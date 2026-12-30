'use strict';
/* Historique des tâches (Jean-Luc 2026-12-30) : de date à date, chiffres de l'équipe pour le propriétaire seul, textes personnels cachés. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { historique } = require('../server/taches-historique');

test('Historique : bornes en heure de Paris, période d’avant, répétitions, supprimées', () => {
  const T = (o) => ({ id: 'x', uid: 'a', titre: 'T', fait: true, ...o });
  const taches = [
    T({ faitLe: '2026-12-20T23:30:00Z' }), /* lundi 21 à 0 h 30 à Paris */
    T({ faitLe: '2026-12-27T22:59:00Z' }), /* dimanche 27 à 23 h 59 */
    T({ faitLe: '2026-12-27T23:01:00Z' }), /* lundi 28 : dehors */
    T({ faitLe: '2026-12-15T10:00:00Z' }), /* semaine d'avant */
    T({ faitLe: '2026-12-22T10:00:00Z', efface: '2026-12-23T10:00:00Z' }), /* supprimée */
    T({ fait: false, repete: 'jour', passages: ['2026-12-22T08:00:00Z', '2026-12-23T08:00:00Z'], efface: '2026-12-24T08:00:00Z' }), /* arrêtée : passages gardés */
    T({ fait: false, repete: 'jour', derniereFois: '2026-12-24T08:00:00Z' }), /* ancienne */
  ];
  const r = historique({ taches, equipe: [{ id: 'a', nom: 'A' }], moi: 'a', du: '2026-12-21', au: '2026-12-27', aujourdhui: '2026-12-30' });
  assert.deepEqual(r.total, { faites: 5, reponses: 0 }); assert.deepEqual(r.avant, { faites: 1, reponses: 0 });
  assert.equal(r.avantDu, '2026-12-14'); assert.equal(r.avantAu, '2026-12-20'); assert.equal(r.equipe, undefined);
  assert.deepEqual(r.jours.map(j => j.jour), ['2026-12-27', '2026-12-24', '2026-12-23', '2026-12-22', '2026-12-21']);
});

test('Historique : chacun les siennes, le propriétaire les chiffres de tous sans les textes personnels', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const brevo = { live: false, sendSms: async () => ({ ok: true }), sendEmail: async () => ({ ok: true }) };
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, brevo, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port + '/api/';
  const session = async (email, password) => {
    let cookie = '';
    const f = async (u, body, method = body ? 'POST' : 'GET') => {
      const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
      const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
      return { status: r.status, j: await r.json().catch(() => ({})) };
    };
    await f('auth/login', { email, password });
    return f;
  };
  try {
    const chef = await session('chef@magnolia.test', 'mot-de-passe-essai');
    await chef('admin/actions/equipe', { email: 'julie@magnolia.test', prenom: 'Julie', nomFamille: 'MARTIN', password: 'mot-de-passe-3-essai', droits: { admin: true } });
    const julie = await session('julie@magnolia.test', 'mot-de-passe-3-essai');
    const julieId = (await chef('admin/taches/equipe')).j.equipe[0].id, chefId = (await julie('admin/taches/equipe')).j.equipe[0].id;
    const ajoute = async (f, b) => (await f('admin/taches', b)).j.taches[0].id;
    const secret = await ajoute(julie, { titre: 'Secret de Julie' }), confiee = await ajoute(chef, { pour: julieId, titre: 'Rappeler Dupont' });
    const auj = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
    const rep = await ajoute(julie, { titre: 'Arroser', date: auj, repete: 'jour' });
    await ajoute(julie, { titre: 'Encore à faire', date: '2020-01-01' });
    for (const id of [secret, confiee, rep, rep]) await julie('admin/taches/' + id + '/fait', { fait: true });
    await julie('admin/taches/' + confiee + '/repondre', { texte: 'C’est réglé' });
    const h = '&du=' + auj + '&au=' + auj, u = 'admin/taches/historique?x=1';

    const a = (await julie(u + h)).j;
    assert.deepEqual(a.total, { faites: 4, reponses: 1 }); assert.equal(a.equipe, undefined);
    assert.ok(a.jours[0].lignes.some(x => x.titre === 'Secret de Julie')); assert.equal(a.jours[0].privees, 0);

    /* même administratrice, elle ne voit pas les autres */
    assert.equal((await julie(u + h + '&qui=' + chefId)).status, 403);

    const b = await chef(u + h + '&qui=' + julieId);
    assert.equal(b.status, 200); assert.deepEqual(b.j.total, { faites: 4, reponses: 1 });
    assert.equal(b.j.jours[0].privees, 3); assert.ok(!JSON.stringify(b.j).includes('Secret') && !JSON.stringify(b.j).includes('Arroser'));
    assert.deepEqual(b.j.jours[0].lignes.map(x => x.titre), ['Rappeler Dupont', 'Rappeler Dupont']);
    const lj = b.j.equipe.find(x => x.id === julieId);
    assert.deepEqual([lj.faites, lj.reponses, lj.aFaire, lj.retard], [4, 1, 2, 1]);
    assert.equal(b.j.equipe.length, 2);

    assert.equal((await chef(u)).status, 400); assert.equal((await chef(u + '&du=2026-02-31&au=2026-03-01')).status, 400);
    assert.equal((await chef(u + h + '&qui=inconnu')).status, 404);
    /* remise à faire : elle ne compte plus */
    await julie('admin/taches/' + secret + '/fait', { fait: false });
    assert.equal((await julie(u + h)).j.total.faites, 3);
  } finally { srv.close(); }
});
