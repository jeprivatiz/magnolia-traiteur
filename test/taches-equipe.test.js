'use strict';
/* Confier une tâche à quelqu'un de l'équipe (en direct ou par Barbara) : SMS tout de suite, rappel à l'heure, suivi « faite ». IA simulée. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const T = require('../server/taches');

test('Tâches confiées : Barbara propose, la personne la reçoit (SMS), le chef voit quand c’est fait', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const sms = [], mails = [];
  const brevo = { live: false, sendSms: async o => { sms.push(o); return { ok: true }; }, sendEmail: async o => { mails.push(o); return { ok: true }; } };
  let scenario = null, sysVu = '', premier = '';
  const iaChat = async ({ system, messages }) => { sysVu = [].concat(system).map(b => b.text ?? b).join('\n'); premier = typeof messages[0].content === 'string' ? messages[0].content : ''; return scenario(messages); };
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaChat, brevo, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  const session = () => { let cookie = ''; return async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; }; };
  try {
    const chef = session();
    await chef('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    await chef('/api/admin/actions/equipe', { method: 'POST', body: { email: 'julie@magnolia.test', prenom: 'Julie', nomFamille: 'MARTIN', portable: '0611223344', password: 'mot-de-passe-3-essai' } });
    await chef('/api/admin/actions/equipe', { method: 'POST', body: { email: 'leo@magnolia.test', prenom: 'Léo', nomFamille: 'DURAND', password: 'mot-de-passe-4-essai' } });
    const st = app.locals.store;
    const ju = (await st.list('_users')).find(d => d.data.email === 'julie@magnolia.test');
    await st.set('_users/' + ju.id, { ...ju.data, portable: '0611223344' });

    const eq = (await chef('/api/admin/taches/equipe')).j.equipe;
    assert.deepEqual(eq.map(u => u.nom).sort(), ['Julie MARTIN', 'Léo DURAND']);

    /* « Barbara, demande à Julie de rappeler Dupont vendredi » → carte, rien n'est envoyé avant le oui */
    let res = null, n = 0;
    scenario = msgs => {
      if (++n === 1) return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'proposer_tache_equipe', input: { personne: 'julie', titre: 'Rappeler Dupont', date: '2026-12-18' } }] };
      res = JSON.parse(msgs[msgs.length - 1].content[0].content);
      return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Je l’envoie à Julie ?' }] };
    };
    const r = await chef('/api/admin/barbara', { method: 'POST', body: { message: 'Demande à Julie de rappeler Dupont vendredi', historique: [{ role: 'user', texte: 'bonjour' }, { role: 'assistant', texte: 'Bonjour.' }] } });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    assert.ok(res.ok, JSON.stringify(res));
    const p = r.j.propositions[0];
    assert.equal(p.type, 'tache_equipe'); assert.equal(p.pourNom, 'Julie MARTIN'); assert.equal(p.heure, '09:00'); assert.equal(p.portable, true);
    assert.equal(sms.length, 0, 'rien avant le oui');
    assert.match(sysVu, /TÂCHES POUR L’ÉQUIPE[^\n]*Julie MARTIN/);
    assert.match(sysVu, /crée une tâche pour/);

    /* prénom déformé par la dictée : « Julia » → Julie */
    n = 0;
    scenario = msgs => {
      if (++n === 1) return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1b', name: 'proposer_tache_equipe', input: { personne: 'Julia', titre: 'Commander les nappes' } }] };
      res = JSON.parse(msgs[msgs.length - 1].content[0].content);
      return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Je l’envoie ?' }] };
    };
    const rb = await chef('/api/admin/barbara', { method: 'POST', body: { message: 'Crée une tâche pour Julia : commander les nappes', historique: [{ role: 'user', texte: 'bonjour' }, { role: 'assistant', texte: 'Bonjour.' }] } });
    assert.ok(res.ok, JSON.stringify(res)); assert.equal(rb.j.propositions[0].pourNom, 'Julie MARTIN');

    /* nom inconnu → Barbara doit demander */
    n = 0;
    scenario = msgs => {
      if (++n === 1) return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't2', name: 'proposer_tache_equipe', input: { personne: 'Hermione', titre: 'X' } }] };
      res = JSON.parse(msgs[msgs.length - 1].content[0].content);
      return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'À qui ?' }] };
    };
    await chef('/api/admin/barbara', { method: 'POST', body: { message: 'Demande à Hermione…', historique: [{ role: 'user', texte: 'bonjour' }, { role: 'assistant', texte: 'Bonjour.' }] } });
    assert.ok(res.erreur && res.equipe.includes('Julie MARTIN'));

    /* vitesse : une question précise, première de la conversation, n'embarque pas tout le point du jour ; un bonjour, si */
    scenario = () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'ok' }] });
    const v1 = await chef('/api/admin/barbara', { method: 'POST', body: { message: 'Combien de champagne en stock ?' } });
    assert.ok(!/Situation du jour/.test(premier)); assert.equal(v1.j.temps.point, false); assert.ok(v1.j.temps.total >= 0);
    const v2 = await chef('/api/admin/barbara', { method: 'POST', body: { message: 'Bonjour Barbara' } });
    assert.match(premier, /Situation du jour/); assert.equal(v2.j.temps.point, true);
    /* le oui : la carte envoie */
    assert.equal(p.sms, false, 'SMS décoché par défaut');
    /* sans oui au SMS : e-mail seul, pas de rappel SMS */
    const sans = await chef('/api/admin/taches', { method: 'POST', body: { pour: p.pour, titre: 'Sans SMS', date: '2026-12-18', heure: '09:00', par: 'barbara' } });
    assert.equal(sans.j.smsEnvoye, false); assert.equal(sans.j.mailEnvoye, true); assert.equal(sms.length, 0);
    await chef('/api/admin/taches/' + sans.j.taches[0].id + '/effacer', { method: 'POST', body: {} });
    const ok = await chef('/api/admin/taches', { method: 'POST', body: { pour: p.pour, titre: p.titre, date: p.date, heure: p.heure, sms: true, par: 'barbara' } });
    assert.equal(ok.status, 200, JSON.stringify(ok.j));
    assert.equal(ok.j.smsEnvoye, true);
    assert.equal(sms.length, 1);
    assert.match(sms[0].content, /tâche confiée par .+ le \S+ \d{2}\/\d{2} à \d{2}h\d{2} \(pour le vendredi 18 décembre à 09h00\) : Rappeler Dupont/);
    assert.equal(sms[0].to, '0611223344');
    assert.equal(ok.j.mailEnvoye, true);
    const m = mails.filter(x => x.to === 'julie@magnolia.test').pop();
    assert.ok(m, 'e-mail à Julie'); assert.match(m.subject, /Rappeler Dupont/); assert.match(m.html, /\/admin#\/taches/);
    assert.equal((await chef('/api/admin/taches')).j.taches.length, 0, 'pas dans les tâches du chef');

    /* Julie la voit, avec « de … » ; Léo non */
    const julie = session();
    await julie('/api/auth/login', { method: 'POST', body: { email: 'julie@magnolia.test', password: 'mot-de-passe-3-essai' } });
    const lj = (await julie('/api/admin/taches')).j.taches;
    assert.equal(lj.length, 1); assert.equal(lj[0].titre, 'Rappeler Dupont'); assert.ok(lj[0].deNom); assert.ok(lj[0].confieeLe);
    assert.equal(lj[0].confiee, 'Confiée par ' + lj[0].deNom + ' le ' + T.quandParis(lj[0].confieeLe));
    assert.match(lj[0].confiee, /^Confiée par .+ le \S+ \d{1,2} \S+ à \d{2} h \d{2}$/);
    assert.match(m.html, /Confiée par .+ le .+ à \d{2} h \d{2}/);
    /* une ancienne tâche sans date d'envoi : le nom seul */
    assert.equal(T.phraseConfiee({ deNom: 'Jean-Luc BERNARD' }), 'Confiée par Jean-Luc BERNARD');
    assert.match(T.phraseConfiee({ deNom: 'Jean-Luc BERNARD', createdAt: '2026-12-12T11:51:00Z' }), /^Confiée par Jean-Luc BERNARD le samedi 12 décembre (2026 )?à 12 h 51$/);
    /* Barbara l'annonce une seule fois à Julie */
    const an = (await julie('/api/admin/taches/maintenant')).j;
    assert.equal(an.recues.length, 1); assert.equal(an.recues[0].titre, 'Rappeler Dupont'); assert.ok(an.recues[0].de); assert.ok(an.recues[0].confieeLe); assert.equal(an.recues[0].confiee, lj[0].confiee);
    assert.equal((await julie('/api/admin/taches/maintenant')).j.recues.length, 0);
    const leo = session();
    await leo('/api/auth/login', { method: 'POST', body: { email: 'leo@magnolia.test', password: 'mot-de-passe-4-essai' } });
    assert.equal((await leo('/api/admin/taches')).j.taches.length, 0);

    /* rappel à l'heure dite, sur le portable de Julie */
    assert.equal(await app.locals.taches.tour(T.parisMs('2026-12-18', '09:01')), 1);
    assert.equal(sms[1].to, '0611223344'); assert.match(sms[1].content, /Rappel Magnolia \(09h00\) : Rappeler Dupont/);

    /* le chef suit : en attente, puis faite */
    let cf = (await chef('/api/admin/taches/confiees')).j.taches;
    assert.equal(cf.length, 1); assert.equal(cf[0].fait, false); assert.equal(cf[0].pourNom, 'Julie MARTIN');
    assert.equal((await chef('/api/admin/taches/' + lj[0].id + '/fait', { method: 'POST', body: {} })).status, 404, 'le chef ne coche pas à sa place');
    await julie('/api/admin/taches/' + lj[0].id + '/fait', { method: 'POST', body: { fait: true } });
    cf = (await chef('/api/admin/taches/confiees')).j.taches;
    assert.equal(cf[0].fait, true); assert.ok(cf[0].faitLe);

    /* Barbara le dit */
    n = 0;
    scenario = msgs => {
      if (++n === 1) return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't3', name: 'taches_confiees', input: { personne: 'julie' } }] };
      res = JSON.parse(msgs[msgs.length - 1].content[0].content);
      return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Oui, c’est fait.' }] };
    };
    await chef('/api/admin/barbara', { method: 'POST', body: { message: 'Julie a rappelé Dupont ?', historique: [{ role: 'user', texte: 'bonjour' }, { role: 'assistant', texte: 'Bonjour.' }] } });
    assert.equal(res.faites.length, 1); assert.match(res.faites[0].etat, /^faite le/);

    /* tâche confiée sans portable : pas de SMS ; le chef peut la retirer, Léo ne peut rien sur celle des autres */
    const lu = eq.find(u => u.nom === 'Léo DURAND');
    const t2 = await chef('/api/admin/taches', { method: 'POST', body: { pour: lu.id, titre: 'Ranger la réserve', sms: true } });
    assert.equal(t2.j.smsEnvoye, false); assert.equal(sms.length, 2);
    assert.equal((await leo('/api/admin/taches/' + lj[0].id + '/effacer', { method: 'POST', body: {} })).status, 404);
    assert.equal((await chef('/api/admin/taches/' + t2.j.taches[0].id + '/effacer', { method: 'POST', body: {} })).status, 200);
    assert.equal((await leo('/api/admin/taches')).j.taches.length, 0);
    assert.equal((await chef('/api/admin/taches', { method: 'POST', body: { pour: 'u_inconnu', titre: 'X' } })).status, 404);
  } finally { srv.close(); }
});
