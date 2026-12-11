'use strict';
/* Barbara sort un produit du stock (après le oui) ; si ce n'est pas le propriétaire, il reçoit un SMS. IA simulée. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('Barbara : sortie du stock, historique, SMS au responsable si quelqu’un d’autre', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const sms = [];
  const brevo = { live: false, sendSms: async o => { sms.push(o); return { ok: true }; }, sendEmail: async () => ({ ok: true }) };
  let scenario = null, outilsVus = [];
  const iaChat = async ({ messages, tools }) => { outilsVus = tools.map(t => t.name); return scenario(messages); };
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaChat, brevo, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  const session = () => { let cookie = ''; return async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; }; };
  const H = [{ role: 'user', texte: 'bonjour' }, { role: 'assistant', texte: 'Bonjour.' }];
  try {
    const chef = session();
    await chef('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const a = await chef('/api/admin/stocks/articles', { method: 'POST', body: { nom: 'Champagne Brut Essai', categorie: 'alcool', unite: 'bouteille' } });
    await chef('/api/admin/stocks/bons', { method: 'POST', body: { type: 'entree', lignes: [{ articleId: a.j.id, qte: 24, emplacement: 'Frigo positif 12' }] } });
    /* numéro réglé dans Mon espace (propriétaire seul) */
    assert.equal((await chef('/api/admin/barbara-sortie-sms', { method: 'POST', body: { tel: '06 00 00 00 01' } })).j.tel, '0600000001');

    let res = null, n = 0;
    scenario = msgs => {
      if (++n === 1) return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'proposer_sortie_stock', input: { produit: 'champagne', quantite: 30, pour: 'Essai' } }] };
      res = JSON.parse(msgs[msgs.length - 1].content[0].content);
      return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'ok' }] };
    };
    await chef('/api/admin/barbara', { method: 'POST', body: { message: 'Sors 30 champagnes', historique: H } });
    assert.match(res.erreur, /que 24/, 'pas plus que le stock');
    /* sans destination : Barbara doit la demander, pas de carte */
    n = 0;
    scenario = msgs => {
      if (++n === 1) return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1b', name: 'proposer_sortie_stock', input: { produit: 'champagne', quantite: 2 } }] };
      res = JSON.parse(msgs[msgs.length - 1].content[0].content);
      return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Pour qui ?' }] };
    };
    const r0 = await chef('/api/admin/barbara', { method: 'POST', body: { message: 'Sors 2 champagnes', historique: H } });
    assert.match(res.erreur, /OBLIGATOIRE/); assert.equal(r0.j.propositions.length, 0);
    assert.equal((await chef('/api/admin/stocks/bons', { method: 'POST', body: { type: 'sortie', source: 'barbara', lignes: [{ articleId: a.j.id, qte: 1 }] } })).status, 400, 'le serveur refuse aussi');
    n = 0;
    scenario = msgs => {
      if (++n === 1) return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't2', name: 'proposer_sortie_stock', input: { produit: 'champagne', quantite: 6, pour: 'Mariage Dupont (Paul Dupont)', motif: 'vin d’honneur' } }] };
      res = JSON.parse(msgs[msgs.length - 1].content[0].content);
      return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Je les sors ?' }] };
    };
    const r = await chef('/api/admin/barbara', { method: 'POST', body: { message: 'Sors 6 champagnes pour le mariage Dupont', historique: H } });
    const p = r.j.propositions[0];
    assert.equal(p.type, 'sortie_stock'); assert.equal(p.qte, 6); assert.equal(p.pour, 'Mariage Dupont (Paul Dupont)'); assert.equal(p.prevenir, false); assert.equal(p.reste, 18);
    /* le oui (même appel que la carte) : sortie notée, pas de SMS pour le propriétaire */
    const ok = await chef('/api/admin/stocks/bons', { method: 'POST', body: { type: 'sortie', source: 'barbara', destination: p.pour, remarque: 'Pour : ' + p.pour + ' · demandé à Barbara', lignes: [{ articleId: p.articleId, qte: 6 }] } });
    assert.equal(ok.status, 200, JSON.stringify(ok.j));
    assert.equal(sms.length, 0);
    let S = (await chef('/api/admin/stocks')).j;
    assert.equal(S.etat.find(l => l.id === a.j.id).enStock, 18);
    assert.ok(S.bons.some(b => b.source === 'barbara' && b.type === 'sortie'));

    /* quelqu'un d'autre avec le droit stock : outil proposé, SMS au responsable */
    await chef('/api/admin/actions/equipe', { method: 'POST', body: { email: 'julie@magnolia.test', prenom: 'Julie', nomFamille: 'MARTIN', password: 'mot-de-passe-3-essai', droits: { diffusion: true } } });
    const julie = session();
    await julie('/api/auth/login', { method: 'POST', body: { email: 'julie@magnolia.test', password: 'mot-de-passe-3-essai' } });
    n = 0;
    scenario = msgs => {
      if (++n === 1) return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't3', name: 'proposer_sortie_stock', input: { produit: 'champagne', quantite: 2, de: 'frigo 12', pour: 'Léo, dégustation' } }] };
      res = JSON.parse(msgs[msgs.length - 1].content[0].content);
      return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'ok' }] };
    };
    const rj = await julie('/api/admin/barbara', { method: 'POST', body: { message: 'Sors 2 champagnes du frigo 12', historique: H } });
    assert.ok(outilsVus.includes('proposer_sortie_stock'));
    const pj = rj.j.propositions[0];
    assert.equal(pj.prevenir, true); assert.equal(pj.de, 'Frigo positif 12');
    assert.equal((await julie('/api/admin/barbara-sortie-sms', { method: 'POST', body: { tel: '0611111111' } })).status, 403);
    await julie('/api/admin/stocks/bons', { method: 'POST', body: { type: 'sortie', source: 'barbara', destination: pj.pour, remarque: 'Pour : ' + pj.pour + ' · demandé à Barbara', lignes: [{ articleId: pj.articleId, qte: 2, emplacement: pj.de }] } });
    assert.equal(sms.length, 1);
    assert.equal(sms[0].to, '0600000001');
    assert.match(sms[0].content, /Julie MARTIN a sorti 2 bouteille Champagne Brut Essai \(Frigo positif 12\) avec Barbara/); assert.match(sms[0].content, /Pour : Léo, dégustation/);
    /* une sortie faite à l'écran (pas par Barbara) : pas de SMS */
    await julie('/api/admin/stocks/bons', { method: 'POST', body: { type: 'sortie', lignes: [{ articleId: pj.articleId, qte: 1 }] } });
    assert.equal(sms.length, 1);
    S = (await chef('/api/admin/stocks')).j;
    assert.equal(S.etat.find(l => l.id === a.j.id).enStock, 15);
  } finally { srv.close(); }
});
