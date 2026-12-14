'use strict';
/* Questions oui / non de Barbara (Jean-Luc 2026-12-14 : « à la voix elle ne m'entend pas toujours ») : deux gros boutons Oui / Non. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { questionOuiNon, nettoyerTexte } = require('../server/barbara');

test('forme des questions : oui/non reconnues, questions ouvertes ou à choix écartées', () => {
  for (const t of ['Je l’envoie ?', 'Très bien. Voulez-vous que je vous l’affiche ?', 'Je prépare les bons ?', 'Est-ce que je relance Mme Dupont ?', 'Souhaitez-vous que je l’ajoute ?', 'On passe au suivant ?', 'Ça vous va ?', 'Dois-je prévenir Hermine ?', 'Faut-il ajouter des serveurs ?', 'Vous confirmez ?'])
    assert.ok(questionOuiNon(t), t);
  for (const t of ['Pour quelle date ?', 'Combien d’invités ?', 'Commençons par la date : quel jour ?', 'Tableau ou liste ?', 'Pouvez-vous me donner son numéro ?', 'C’est pour qui ?', 'J’ai fini.', 'Où a lieu la soirée ?', 'Qu’en pensez-vous ?', 'Vous voulez le rouge ou le blanc ?', 'C’est clair ? Je répète, ou je passe à la suite ?'])
    assert.ok(!questionOuiNon(t), t);
  assert.equal(nettoyerTexte('Je l’ajoute au devis ?\n[[ouinon]]'), 'Je l’ajoute au devis ?');
});

async function serveur(texte, outil) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  let sys = '', n = 0;
  const iaChat = async ({ system }) => {
    sys = [].concat(system).map(b => b.text ?? b).join('\n');
    if (outil && n++ === 0) return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: outil.name, input: outil.input }] };
    return { stop_reason: 'end_turn', content: [{ type: 'text', text: texte }] };
  };
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaChat, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, body) => {
    const r = await fetch(base + u, { method: 'POST', headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: JSON.stringify(body) });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return r.json();
  };
  try {
    await call('/api/auth/login', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' });
    return { r: await call('/api/admin/barbara', { message: 'Bonjour' }), sys };
  } finally { srv.close(); }
}

test('route : marque [[ouinon]] → ouiNon, texte propre, consigne dans le prompt', async () => {
  const { r, sys } = await serveur('J’ai trouvé le devis de Mme Martin. Je vous l’affiche ?\n[[ouinon]]');
  assert.match(sys, /QUESTIONS OUI \/ NON/);
  assert.equal(r.ouiNon, true);
  assert.equal(r.texte, 'J’ai trouvé le devis de Mme Martin. Je vous l’affiche ?');
});

test('route : question oui/non oubliée sans marque → reconnue ; question ouverte → pas de boutons', async () => {
  assert.equal((await serveur('Je relance ce client ?')).r.ouiNon, true);
  assert.equal((await serveur('Pour combien de personnes ?')).r.ouiNon, false);
});

test('route : réponse en morceaux → boutons seulement sur le dernier morceau', async () => {
  const { r } = await serveur('Je vais vous parler de 2 choses.\nUn.\n[[suite]]\nDeux. Voulez-vous approfondir ?\n[[ouinon]]');
  assert.equal(r.ouiNon, false);
  assert.equal(r.ouiNonFin, true);
  assert.deepEqual(r.morceaux, ['Deux. Voulez-vous approfondir ?']);
});

test('écran : boutons Oui / Non dessinés, envoyés comme une réponse dite, cartes aux mêmes gros boutons', () => {
  const js = fs.readFileSync(path.join(__dirname, '../public/admin/barbara.js'), 'utf8');
  assert.match(js, /data-bb-ouinon="Oui">✅ Oui/);
  assert.match(js, /data-bb-ouinon="Non">✖ Non/);
  assert.match(js, /\[data-bb-ouinon\]'\)\) return envoyer\(t\.dataset\.bbOuinon\)/);
  assert.match(js, /class="bb-oui bb-gros" data-bb-oui=/);
  assert.match(js, /class="bb-non bb-gros" data-bb-non=/);
});
