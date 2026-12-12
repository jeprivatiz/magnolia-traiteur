'use strict';
/* Réponses longues de Barbara en morceaux (Jean-Luc 2026-12-12) : plan + 1er morceau + « C'est clair ? … », le reste gardé par l'écran. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { decouperMorceaux, QUESTION_SUITE } = require('../server/barbara');

test('découpage : marqueurs [[suite]], question ôtée, réponse courte intacte, repli par paragraphes', () => {
  assert.deepEqual(decouperMorceaux('Court.'), ['Court.']);
  const p = decouperMorceaux('Je vais vous parler de 2 choses : A et B.\n- **rdv** 9 h\n[[suite]]\nDevis : 3.\nC’est clair ? Je répète, ou je passe à la suite ?\n[[suite]]\n');
  assert.deepEqual(p, ['Je vais vous parler de 2 choses : A et B.\n- rdv 9 h', 'Devis : 3.']);
  const long = Array.from({ length: 6 }, (_, i) => `Paragraphe ${i + 1}. ` + 'bla '.repeat(60)).join('\n\n');
  const r = decouperMorceaux(long);
  assert.ok(r.length >= 3, 'coupé en plusieurs morceaux');
  assert.match(r[0], /^Je vais vous le dire en \d+ parties\./);
  assert.ok(!decouperMorceaux('Un.\n\nDeux.\n\nTrois.').join('').includes('parties'), 'texte moyen : pas de découpe');
});

test('route : le point du matin renvoie le 1er morceau + la question, et les morceaux restants', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  let sys = '';
  const iaChat = async ({ system }) => { sys = [].concat(system).map(b => b.text ?? b).join('\n'); return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Bonjour Chef, vous allez bien ? Je vais vous parler de 3 choses : l’agenda, le commercial et le site.\nAgenda : rien aujourd’hui.\n[[suite]]\nCommercial : une demande.\n[[suite]]\nSite : tout va bien. Voulez-vous approfondir ?' }] }; };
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
    const r = await call('/api/admin/barbara', { briefing: true });
    assert.match(sys, /RÉPONSES LONGUES EN MORCEAUX/);
    assert.ok(r.texte.startsWith('Bonjour Chef'));
    assert.ok(r.texte.endsWith(QUESTION_SUITE));
    assert.ok(!r.texte.includes('[[suite]]'));
    assert.deepEqual(r.morceaux, ['Commercial : une demande.', 'Site : tout va bien. Voulez-vous approfondir ?']);
  } finally { srv.close(); }
});
