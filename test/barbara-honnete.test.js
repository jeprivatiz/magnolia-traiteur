'use strict';
/* Barbara ne dit jamais qu'une action est faite sans avoir appelé l'outil (Jean-Luc 2026-12-12). IA simulée. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { annonceAction, annonceEnvoi, affirmeFait } = require('../server/barbara');

test('annonceAction reconnaît une action annoncée', () => {
  assert.ok(annonceAction('J’ai préparé une note sur la fiche de Julie, à valider ci-dessous.'));
  assert.ok(annonceAction('C’est noté dans votre carnet.'));
  assert.ok(!annonceAction('Vous avez 3 rendez-vous demain.'));
  assert.ok(!annonceAction('Voulez-vous que je prépare la note ?'));
  assert.ok(annonceEnvoi('J’ai envoyé le mail à Julie.'));
  assert.ok(annonceEnvoi('Le mail est bien parti.'));
  assert.ok(!annonceEnvoi('Je vous ai préparé l’e-mail : touchez Envoyer.'));
  assert.ok(affirmeFait('Vous avez 3 rendez-vous.'));
  assert.ok(affirmeFait('Son devis fait mille euros.'));
  assert.ok(!affirmeFait('Je ne sais pas, je vérifie.'));
});

test('Barbara : action annoncée sans outil → contrôle, elle appelle l’outil ou se corrige', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  let scenario = null;
  const iaChat = async ({ messages }) => scenario(messages);
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaChat, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const api = async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return { status: r.status, j: await r.json().catch(() => null) };
  };
  const H = [{ role: 'user', texte: 'bonjour' }, { role: 'assistant', texte: 'Bonjour.' }];
  try {
    await api('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    /* 1) elle annonce sans outil, puis après le contrôle elle appelle retenir */
    let n = 0, vu = '';
    scenario = msgs => {
      n++;
      if (n === 1) return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'C’est noté dans votre carnet.' }] };
      if (n === 2) { vu = msgs[msgs.length - 1].content; return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'r1', name: 'retenir', input: { texte: 'Léo aime le tennis.' } }] }; }
      return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'C’est noté dans votre carnet.' }] };
    };
    let r = await api('/api/admin/barbara', { method: 'POST', body: { message: 'Retiens que Léo aime le tennis', historique: H } });
    assert.equal(n, 3);
    assert.match(vu, /Contrôle automatique/);
    assert.match((await api('/api/admin/barbara/memo')).j.texte, /tennis/);
    assert.match(r.j.texte, /noté/);
    /* 2) une seule relance : si elle se corrige, c'est sa correction qui s'affiche */
    n = 0;
    scenario = () => (++n === 1 ? { stop_reason: 'end_turn', content: [{ type: 'text', text: 'J’ai préparé la note sur la fiche de Julie, à valider ci-dessous.' }] } : { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Je n’ai encore rien préparé. Voulez-vous que je prépare la note ?' }] });
    r = await api('/api/admin/barbara', { method: 'POST', body: { message: 'Note pour Julie', historique: H } });
    assert.equal(n, 2);
    assert.match(r.j.texte, /rien préparé/);
    /* 3) réponse normale : pas de contrôle */
    n = 0;
    scenario = () => { n++; return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Vous avez deux rendez-vous demain.' }] }; };
    await api('/api/admin/barbara', { method: 'POST', body: { message: 'Mes rendez-vous ?', historique: H } });
    assert.equal(n, 1);
    /* 4) « j'ai envoyé le mail » sans rien : relance, et si elle insiste, phrase honnête à la place */
    n = 0;
    scenario = () => { n++; return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'J’ai envoyé le mail à Julie.' }] }; };
    r = await api('/api/admin/barbara', { method: 'POST', body: { message: 'Relance Julie', historique: H } });
    assert.equal(n, 2);
    assert.match(r.j.texte, /rien n’a été fait ni envoyé/);
    /* 5) chiffres donnés sans aucun outil : relance pour vérifier ; elle vérifie avec un outil puis répond */
    n = 0; const outils = [];
    scenario = msgs => {
      n++;
      if (n === 1) return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Vous avez 4 devis à relancer.' }] };
      if (n === 2) { outils.push(msgs[msgs.length - 1].content); return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'v1', name: 'point_du_jour', input: {} }] }; }
      return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Je n’ai trouvé aucun devis à relancer.' }] };
    };
    r = await api('/api/admin/barbara', { method: 'POST', body: { message: 'Combien de devis à relancer ?', historique: H } });
    assert.equal(n, 3); assert.match(outils[0], /pas vérifié/);
    assert.match(r.j.texte, /aucun devis/);
  } finally { srv.close(); }
});
