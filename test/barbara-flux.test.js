'use strict';
/* Barbara plus rapide (Jean-Luc 2026-12-13 : « presque plus d'1 minute pour répondre ») : avec le vrai SDK Anthropic branché sur un faux serveur,
   on vérifie la vitesse rapide (speed: 'fast', repli en vitesse normale si refusée), le cache 1 h, et la réponse au fil de l'eau (x-mg-flux). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');

function fauxAnthropic({ refuserVite = false } = {}) {
  const recus = [];
  const srv = http.createServer((req, res) => {
    let b = ''; req.on('data', c => { b += c; }); req.on('end', async () => {
      const body = JSON.parse(b || '{}'); recus.push(body);
      if (refuserVite && body.speed === 'fast') { res.writeHead(400, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'speed not available' } })); }
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const ev = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
      const usage = { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 9000, cache_creation_input_tokens: 0, ...(body.speed === 'fast' ? { speed: 'fast' } : {}) };
      ev('message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, usage } });
      const derniere = body.messages[body.messages.length - 1];
      const apresOutil = Array.isArray(derniere.content) && derniere.content.some(x => x.type === 'tool_result');
      if (!apresOutil) {
        ev('content_block_start', { index: 0, content_block: { type: 'tool_use', id: 'tu1', name: 'agenda', input: {} } });
        ev('content_block_delta', { index: 0, delta: { type: 'input_json_delta', partial_json: '{}' } });
        ev('content_block_stop', { index: 0 });
        ev('message_delta', { delta: { stop_reason: 'tool_use' }, usage: { output_tokens: 5 } });
      } else {
        ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
        for (const mot of ['Vous ', 'n’avez ', 'aucun ', 'rendez-vous ', 'aujourd’hui.']) { ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: mot } }); await new Promise(r => setTimeout(r, 30)); }
        ev('content_block_stop', { index: 0 });
        ev('message_delta', { delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 12 } });
      }
      ev('message_stop', {}); res.end();
    });
  });
  return new Promise(ok => srv.listen(0, () => ok({ srv, recus, url: 'http://127.0.0.1:' + srv.address().port })));
}

async function lancer(fx) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: 'cle-essai', ANTHROPIC_BASE_URL: fx.url }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body, headers = {} } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie, ...headers }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return r;
  };
  assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
  return { srv, call };
}

test('Barbara au fil de l’eau : vitesse rapide, cache 1 h, texte qui arrive mot à mot', async () => {
  const fx = await fauxAnthropic();
  const { srv, call } = await lancer(fx);
  try {
    const r = await call('/api/admin/barbara', { method: 'POST', body: { message: 'Quels rendez-vous aujourd’hui ?' }, headers: { 'x-mg-flux': '1' } });
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /ndjson/);
    const lignes = (await r.text()).trim().split('\n').map(l => JSON.parse(l));
    const mots = lignes.filter(l => l.t).map(l => l.t);
    assert.deepEqual(mots, ['Vous ', 'n’avez ', 'aucun ', 'rendez-vous ', 'aujourd’hui.'], 'le texte arrive en morceaux');
    assert.ok(lignes.some(l => l.etat && l.etat.outils && l.etat.outils[0] === 'agenda'), 'l’écran sait qu’elle regarde l’agenda');
    const fin = lignes[lignes.length - 1].fin;
    assert.equal(fin.texte, 'Vous n’avez aucun rendez-vous aujourd’hui.');
    assert.equal(fin.temps.appelsIa, 2);
    assert.ok(fin.temps.eclair && fin.temps.appels.every(a => a.vite), 'vitesse rapide par défaut');
    assert.ok(fin.temps.premierMot > 0);
    assert.equal(fx.recus.length, 2);
    for (const b of fx.recus) {
      assert.equal(b.speed, 'fast');
      assert.equal(b.model, 'claude-opus-5-5');
      assert.equal(b.output_config.effort, 'medium', 'même réflexion qu’avant (fiable)');
      assert.equal(b.tools[b.tools.length - 1].cache_control.ttl, '1h');
      assert.equal(b.system[0].cache_control.ttl, '1h');
      assert.match(b.system[0].text, /EN MÊME TEMPS/);
    }
    /* sans l'en-tête : réponse JSON comme avant */
    const j = await (await call('/api/admin/barbara', { method: 'POST', body: { message: 'Et demain ?' } })).json();
    assert.equal(j.texte, 'Vous n’avez aucun rendez-vous aujourd’hui.');
    /* vitesse normale choisie dans Mon espace : plus de speed */
    assert.equal((await call('/api/admin/barbara-vitesse', { method: 'POST', body: { eclair: false } })).status, 200);
    const v = await (await call('/api/admin/barbara/vitesse')).json();
    assert.deepEqual(v, { rapide: false, eclair: false });
    fx.recus.length = 0;
    await (await call('/api/admin/barbara', { method: 'POST', body: { message: 'Et après-demain ?' } })).json();
    assert.ok(fx.recus.length && fx.recus.every(b => !('speed' in b)));
  } finally { srv.close(); fx.srv.close(); }
});

test('Barbara : vitesse rapide refusée par le compte → même réponse en vitesse normale', async () => {
  const fx = await fauxAnthropic({ refuserVite: true });
  const { srv, call } = await lancer(fx);
  try {
    const j = await (await call('/api/admin/barbara', { method: 'POST', body: { message: 'Quels rendez-vous ?' } })).json();
    assert.equal(j.texte, 'Vous n’avez aucun rendez-vous aujourd’hui.');
    assert.equal(fx.recus.filter(b => b.speed === 'fast').length, 1, 'un seul essai en rapide, puis on n’insiste plus');
  } finally { srv.close(); fx.srv.close(); }
});

/* coût (Jean-Luc 2026-12-16 : « 45 € hier, alors qu'on n'est que deux en test ») : l'heure n'est plus dans le prompt système,
   le début de la conversation (documents + historique) garde la même forme d'une question à l'autre et porte un repère de cache,
   4 repères au plus par appel (limite d'Anthropic). */
test('Barbara : historique relu en cache d’une question à l’autre (heure sortie du prompt système)', async () => {
  const fx = await fauxAnthropic();
  const { srv, call } = await lancer(fx);
  const sansCache = x => JSON.parse(JSON.stringify(x, (k, v) => k === 'cache_control' ? undefined : v));
  const reperes = b => JSON.stringify(b).split('"cache_control"').length - 1;
  try {
    const H = [{ role: 'user', texte: 'Bonjour Barbara' }, { role: 'assistant', texte: 'Bonjour Jean-Luc.' }, { role: 'user', texte: 'Le devis Dupont ?' }, { role: 'assistant', texte: 'Il est envoyé.' }];
    await (await call('/api/admin/barbara', { method: 'POST', body: { message: 'Et le devis Martin ?', historique: H } })).json();
    await (await call('/api/admin/barbara', { method: 'POST', body: { message: 'Et le devis Durand ?', historique: [...H, { role: 'user', texte: 'Et le devis Martin ?' }, { role: 'assistant', texte: 'Vous n’avez aucun rendez-vous aujourd’hui.' }] } })).json();
    assert.equal(fx.recus.length, 4);
    const [b1, , b2] = fx.recus;
    for (const b of fx.recus) {
      assert.ok(reperes(b) <= 4, 'au plus 4 repères de cache : ' + reperes(b));
      assert.doesNotMatch(JSON.stringify(b.system), /Nous sommes le|il est \d\d:\d\d/, 'l’heure n’est plus dans le prompt système');
    }
    /* 1re question : repère à la fin de l'historique (message 4), l'heure arrive avec la question */
    assert.ok(b1.messages[3].content.at(-1).cache_control, 'repère à la fin de l’historique');
    assert.match(JSON.stringify(b1.messages[4].content), /Nous sommes le[\s\S]*Et le devis Martin/);
    /* 2e question : les 4 premiers messages sont identiques au caractère près → relus en cache */
    assert.deepEqual(sansCache(b2.messages.slice(0, 4)), sansCache(b1.messages.slice(0, 4)));
    assert.ok(b2.messages[5].content.at(-1).cache_control, 'nouveau repère à la fin du nouvel historique');
    assert.deepEqual(sansCache(b2.system), sansCache(b1.system), 'prompt système identique');
  } finally { srv.close(); fx.srv.close(); }
});
