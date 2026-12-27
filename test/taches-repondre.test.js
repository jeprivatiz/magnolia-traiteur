'use strict';
/* Répondre à une tâche confiée (Jean-Luc 2026-12-27) : e-mail à la personne, réponse visible des deux côtés. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('Répondre à une tâche : e-mail à celui qui l’a envoyée, fil des deux côtés, personne d’autre', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const mails = []; let panne = false;
  const brevo = { live: false, sendSms: async () => ({ ok: true }), sendEmail: async o => { if (panne) throw new Error('panne'); mails.push(o); return { ok: true }; } };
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
    for (const [e, prenom, nomFamille] of [['julie', 'Julie', 'MARTIN'], ['leo', 'Léo', 'DURAND']]) await chef('admin/actions/equipe', { email: e + '@magnolia.test', prenom, nomFamille, password: 'mot-de-passe-3-essai' });
    const julie = await session('julie@magnolia.test', 'mot-de-passe-3-essai'), leo = await session('leo@magnolia.test', 'mot-de-passe-3-essai');
    const chefId = (await julie('admin/taches/equipe')).j.equipe.find(u => !/MARTIN|DURAND/.test(u.nom)).id;
    const id = (await julie('admin/taches', { pour: chefId, titre: 'Comparer Monetico', note: 'ligne 1\nligne 2' })).j.taches[0].id;
    const perso = (await chef('admin/taches', { titre: 'À moi' })).j.taches[0].id;
    mails.length = 0;

    const r = await chef('admin/taches/' + id + '/repondre', { texte: 'Je regarde <demain>.\nMerci' });
    assert.equal(r.status, 200, JSON.stringify(r.j)); assert.equal(r.j.mailEnvoye, true); assert.equal(r.j.vers, 'Julie');
    assert.equal(mails.length, 1); assert.equal(mails[0].to, 'julie@magnolia.test'); assert.equal(mails[0].replyTo, 'chef@magnolia.test');
    assert.match(mails[0].subject, /^Réponse de .+ : Comparer Monetico$/); assert.match(mails[0].html, /Je regarde &lt;demain&gt;\.<br>Merci/);

    /* Julie la voit sous la tâche confiée et répond à son tour */
    const cf = (await julie('admin/taches/confiees')).j.taches[0];
    assert.equal(cf.reponses.length, 1); assert.equal(cf.reponses[0].moi, false); assert.match(cf.reponses[0].quand, /à \d{2} h \d{2}$/);
    await julie('admin/taches/' + id + '/repondre', { texte: 'Parfait' });
    assert.equal(mails[1].to, 'chef@magnolia.test');
    const vue = async () => (await chef('admin/taches')).j.taches.find(t => t.id === id);
    assert.deepEqual((await vue()).reponses.map(x => [x.texte, x.moi]), [['Je regarde <demain>.\nMerci', true], ['Parfait', false]]);

    /* modifier ou cocher garde le fil ; e-mail en panne : réponse gardée et signalée */
    await chef('admin/taches/' + id, { titre: 'Comparer Monetico', note: 'x' }, 'PUT');
    await chef('admin/taches/' + id + '/fait', { fait: true });
    panne = true;
    assert.equal((await chef('admin/taches/' + id + '/repondre', { texte: 'Fait' })).j.mailEnvoye, false);
    const v = await vue(); assert.equal(v.fait, true); assert.equal(v.reponses.length, 3); assert.equal(v.reponses[2].mailEnvoye, false);

    /* refus : vide, quelqu'un d'autre, tâche personnelle */
    assert.equal((await chef('admin/taches/' + id + '/repondre', { texte: '  ' })).status, 400);
    assert.equal((await leo('admin/taches/' + id + '/repondre', { texte: 'x' })).status, 404);
    assert.equal((await chef('admin/taches/' + perso + '/repondre', { texte: 'x' })).status, 404);
  } finally { srv.close(); }
});
