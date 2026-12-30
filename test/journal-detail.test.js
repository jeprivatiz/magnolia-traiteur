'use strict';
/* « Qui a fait quoi » : au clic, la demande exacte (Jean-Luc, 2026-12-30) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const J = require('../server/journal-detail');

test('détail : cases connues seulement, jamais un secret ni un contenu personnel', () => {
  assert.deepEqual(J.deRequete('/ia/modifier-devis', { consigne: 'Ajoute 20 accras', password: 'x', apiKey: 'y', inconnu: 'z' }), { infos: [['Demande', 'Ajoute 20 accras']] });
  assert.equal(J.deRequete('/taches', { titre: 'Dentiste' }), null);
  assert.equal(J.deRequete('/gmail/messages/1/ia-reponse', { consigne: 'dis oui' }), null);
  const { changes } = J.changements({ statut: 'brouillon', evenement: { invites: 50 }, lignes: [{ designation: 'Accras', qte: 10, puCents: 100 }, { designation: 'Boudin', qte: 5 }] },
    { statut: 'envoye', evenement: { invites: 60 }, lignes: [{ designation: 'Accras', qte: 20, puCents: 120 }, { designation: 'Glaçons', qte: 1 }], updatedAt: 'x' });
  assert.deepEqual(changes, [['Étape', 'brouillon', 'envoyé'], ['Événement · invités', '50', '60'], ['Quantité · Accras', '10', '20'], ['Prix · Accras', '1,00 €', '1,20 €'], ['Ligne ajoutée', '', 'Glaçons × 1'], ['Ligne retirée', 'Boudin', '']]);
  assert.equal(J.deBarbara({ message: 'Barbara, retiens que ma fille s’appelle Zoé' }).prive, true);
  assert.equal(J.deBarbara({ message: 'Ma fille s’appelle Zoé' }, { temps: { appels: [{ lents: ['retenir 4 ms'] }] } }).prive, true);
});

test('journal : question à Barbara lue par le propriétaire seul, lignes techniques absentes, anciennes lignes retrouvées', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' };
  const { createApp } = require('../server/index');
  const app = await createApp({ env, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} }, iaChat: async () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'Bonjour, je regarde.' }], usage: {} }) });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  const session = () => { let cookie = ''; return async (u, body, method = body ? 'POST' : 'GET') => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => ({})) }; }; };
  const chef = session(), steph = session(), autre = session(), A = '/api/admin';
  try {
    await chef('/api/auth/login', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' });
    await chef(A + '/actions/equipe', { nom: 'stephanie essai', email: 's@magnolia.test', password: 'provisoire-123', droits: {} });
    await chef(A + '/actions/equipe', { nom: 'autre admin', email: 'a@magnolia.test', password: 'provisoire-123', droits: { admin: true } });
    await steph('/api/auth/login', { email: 's@magnolia.test', password: 'provisoire-123' });
    await autre('/api/auth/login', { email: 'a@magnolia.test', password: 'provisoire-123' });
    const rq = await steph(A + '/barbara', { message: 'Où en est le devis de Madame Martin ?' });
    assert.equal(rq.status, 200, JSON.stringify(rq.j));
    await steph(A + '/barbara', { message: 'Retiens que mon chien s’appelle Rex' });
    await steph(A + '/barbara/conversations', { id: 'conv-1234', msgs: [{ role: 'user', texte: 'Bonjour' }, { role: 'assistant', texte: 'Oui' }] });
    const cl = (await chef(A + '/clients', { nom: 'Martin', prenom: 'Anne', ville: 'Massy' })).j.id;
    const fiche = (await chef(A + '/clients/' + cl)).j;
    assert.equal((await chef(A + '/clients/' + cl, { ...(fiche.client || fiche), ville: 'Orsay' }, 'PUT')).status, 200);
    await new Promise(r => setTimeout(r, 80));

    const j = (await chef(A + '/actions/journal')).j;
    assert.equal(j.intact, true);
    assert.ok(!j.lignes.some(l => /conversations/.test(l.path)), 'sauvegarde de conversation : pas une action');
    const qs = j.lignes.filter(l => l.path === '/barbara');
    assert.equal(qs.length, 2);
    assert.equal(qs[1].dit, 'a posé une question à Barbara');
    assert.match(qs[1].extrait, /Madame Martin/);
    assert.equal((await chef(`${A}/actions/journal/${qs[1].n}/detail`)).j.detail.question, 'Où en est le devis de Madame Martin ?');
    const p = (await chef(`${A}/actions/journal/${qs[0].n}/detail`)).j;
    assert.equal(p.detail.prive, true); assert.ok(!/Rex/.test(JSON.stringify([p, j])), 'carnet jamais montré');

    const ja = (await autre(A + '/actions/journal')).j;
    assert.ok(!/Madame Martin/.test(JSON.stringify(ja)), 'autre administrateur : pas la question');
    assert.deepEqual((await autre(`${A}/actions/journal/${qs[1].n}/detail`)).j, { reserve: true });
    assert.equal((await steph(`${A}/actions/journal/${qs[1].n}/detail`)).status, 403, 'réservé au droit Équipe');

    const m = j.lignes.find(l => l.op === 'modification' && l.path === 'clients/' + cl);
    const dm = (await chef(`${A}/actions/journal/${m.n}/detail`)).j;
    assert.ok(dm.detail.changes.some(c => c[0] === 'Ville' && c[1] === 'Massy' && c[2] === 'Orsay'), JSON.stringify(dm));
    assert.equal(dm.fiche.lien, '#/clients/' + cl);
  } finally { srv.close(); }
});

test('ligne d’avant : questions de la conversation gardée à cette heure-là', async () => {
  const store = { list: async () => [{ data: { debut: '2026-12-29T13:32:00Z', maj: '2026-12-29T13:35:30Z', msgs: [{ role: 'user', texte: 'Combien de tables ?' }, { role: 'assistant', texte: '12' }, { role: 'user', texte: 'Souviens-toi que j’aime le thé' }] } }] };
  const c = await J.conversationDuMoment(store, 'u1', '2026-12-29T13:32:20Z');
  assert.deepEqual(c.questions, [{ texte: 'Combien de tables ?' }, { prive: true }]);
  assert.equal(await J.conversationDuMoment(store, 'u1', '2026-12-28T13:32:20Z'), null);
});
