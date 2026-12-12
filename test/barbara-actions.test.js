'use strict';
/* Barbara assistante commerciale : composer un numéro, changer l'étape, fiche client, carnet personnel privé. IA simulée. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('Barbara : appel, étape, fiche client et carnet personnel', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const vus = [];
  let scenario = null;
  const iaChat = async ({ system, messages, tools }) => { vus.push({ system: [].concat(system).map(b => b.text ?? b).join('\n'), messages, tools }); return scenario(messages); };
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaChat, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  const session = () => { let cookie = ''; return async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; }; };
  const outil = (name, input) => { let n = 0; return () => (++n === 1 ? { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't' + n, name, input }] } : { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Je vous ai préparé ça. Je le fais ?' }] }); };
  try {
    const chef = session();
    await chef('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const st = app.locals.store;
    await st.set('clients/c_dup', { id: 'c_dup', nom: 'Martine DUPONT', email: 'martine@example.test', tel: '0612345678' });
    await st.set('demandes/d1', { id: 'd1', ref: 'MG-1', clientId: 'c_dup', statut: 'demande', createdAt: new Date().toISOString(), contact: { nom: 'Martine DUPONT' }, evenement: { type: 'Mariage', invites: 80 } });
    const parle = async (message, sc) => { scenario = sc; const r = await chef('/api/admin/barbara', { method: 'POST', body: { message, historique: [{ role: 'user', texte: 'bonjour' }, { role: 'assistant', texte: 'Bonjour.' }] } }); assert.equal(r.status, 200, JSON.stringify(r.j)); return r.j; };

    const a = await parle('Appelle Martine Dupont', outil('proposer_appel', { clientId: 'c_dup', motif: 'confirmer le menu' }));
    assert.equal(a.propositions[0].type, 'appel');
    assert.equal(a.propositions[0].tel, '0612345678');

    const e = await parle('Passe-la en discussion', outil('proposer_etape', { demandeId: 'd1', etape: 'discussion' }));
    assert.equal(e.propositions[0].libelle, 'en discussion');
    assert.equal((await st.get('demandes/d1')).statut, 'demande', 'rien n’est changé sans le oui');

    const f = await parle('Crée la fiche de Paul Martin', outil('proposer_fiche_client', { prenom: 'Paul', nom: 'Martin', email: 'paul@example.test' }));
    assert.deepEqual(f.propositions[0].champs, { prenom: 'Paul', nom: 'Martin', email: 'paul@example.test' });

    const dv = await parle('Fais un devis', outil('proposer_devis', { clientId: 'c_dup', typeEvenement: 'Mariage', date: '2027-06-12', ville: 'Massy', invites: 80, prestations: 'buffet antillais', horsCatalogue: true }));
    assert.equal(dv.propositions[0].type, 'devis');
    assert.equal((await st.list('devis')).length, 0, 'aucun devis créé avant le oui');

    const at = await parle('Attribue-la moi', outil('proposer_attribution', { demandeId: 'd1', commercial: 'moi' }));
    assert.equal(at.propositions[0].commercial, 'Liam Bernard');

    /* carnet personnel : « retiens que… » puis la note est donnée à Barbara */
    await parle('Retiens que Léo Martin est mon neveu', outil('retenir', { texte: 'Léo Martin est mon neveu, il fait du tennis.' }));
    assert.match((await chef('/api/admin/barbara/memo')).j.texte, /Léo Martin/);
    await parle('Qui est Léo Martin ?', () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'Votre petit-fils.' }] }));
    assert.match(vus[vus.length - 1].system, /Léo Martin est mon neveu/);

    /* un autre compte ne voit pas ce carnet */
    assert.equal((await chef('/api/admin/actions/equipe', { method: 'POST', body: { email: 'romain@magnolia.test', prenom: 'Romain', nomFamille: 'GOUJON', password: 'mot-de-passe-3-essai' } })).status, 200);
    const romain = session();
    assert.equal((await romain('/api/auth/login', { method: 'POST', body: { email: 'romain@magnolia.test', password: 'mot-de-passe-3-essai' } })).status, 200);
    assert.equal((await romain('/api/admin/barbara/memo')).j.texte, '');
    scenario = () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'Je ne sais pas.' }] });
    await romain('/api/admin/barbara', { method: 'POST', body: { message: 'Qui est Léo Martin ?' } });
    assert.ok(!/Léo Martin/.test(vus[vus.length - 1].system));
  } finally { srv.close(); }
});

test('Barbara : rappel SMS d’un rendez-vous, 3 heures avant ou la veille', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  let scenario = null;
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaChat: async ({ messages }) => scenario(messages), noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    await app.locals.store.set('clients/c1', { id: 'c1', nom: 'Martine DUPONT' });
    await app.locals.store.set('rdv/r1', { id: 'r1', clientId: 'c1', clientNom: 'Martine DUPONT', type: 'appel', date: '2026-12-16', heure: '10:00', commerciaux: [] });
    const outil = input => { let n = 0; return () => (++n === 1 ? { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'proposer_rappel_rdv', input }] } : { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Je vous le rappelle ?' }] }); };
    scenario = outil({ rdvId: 'r1', avanceMinutes: 180 });
    const a = await call('/api/admin/barbara', { method: 'POST', body: { message: 'rappelle-le moi 3 heures avant', historique: [{ role: 'user', texte: 'x' }, { role: 'assistant', texte: 'y' }] } });
    assert.equal(a.j.propositions[0].date, '2026-12-16');
    assert.equal(a.j.propositions[0].heure, '07:00');
    scenario = outil({ rdvId: 'r1', avanceMinutes: 1440 });
    const v = await call('/api/admin/barbara', { method: 'POST', body: { message: 'et la veille', historique: [{ role: 'user', texte: 'x' }, { role: 'assistant', texte: 'y' }] } });
    assert.equal(v.j.propositions[0].date, '2026-12-15');
    assert.equal(v.j.propositions[0].heure, '10:00');
    /* un rendez-vous ouvre l'agenda, pas la fiche client */
    const ag = (await call('/api/admin/actions/agenda')).j.find(x => x.id === 'r1');
    assert.equal(ag.lien, '#/agenda/2026-12/r1');
  } finally { srv.close(); }
});
