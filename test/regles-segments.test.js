'use strict';
/* Recherche par règles façon Teamleader (Jean-Luc, 2026-12-14) : moteur (public/admin/regles.js), segments privés/partagés,
   affaires de l'ancien CRM visibles selon les droits, envoi SMS / e-mail aux contacts des opportunités trouvées */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const RG = require('../public/admin/regles.js');

test('moteur : 3 cases, toutes / au moins une, dates relatives', () => {
  const f = { evt: 'Mariage', dateEvt: '2026-12-20', invites: 80, ttc: 150000, com: 'Hermine DURAND', lieu: ['Péniche de Boulogne'], acompte: false, motif: '', specialite: ['Buffet antillais'] };
  const t = (regles, combi = 'et') => RG.tester(f, { combi, regles }, '2026-12-14');
  assert.equal(t([{ c: 'evt', op: 'egal', v: 'mariage' }]), true, 'sans majuscules');
  assert.equal(t([{ c: 'lieu', op: 'contient', v: 'peniche' }]), true, 'sans accents');
  assert.equal(t([{ c: 'com', op: 'negal', v: 'Hermine DURAND' }]), false);
  assert.equal(t([{ c: 'invites', op: 'gt', v: '50' }, { c: 'invites', op: 'lt', v: '100' }]), true);
  assert.equal(t([{ c: 'ttc', op: 'gt', v: '2000' }]), false, 'les montants se tapent en euros');
  assert.equal(t([{ c: 'ttc', op: 'entre', v: '1000', v2: '2000' }]), true);
  assert.equal(t([{ c: 'dateEvt', op: 'sem' }]), true, 'semaine du lundi 14 au dimanche 20');
  assert.equal(t([{ c: 'dateEvt', op: 'mois' }]), true);
  assert.equal(t([{ c: 'dateEvt', op: 'moisP' }]), false);
  assert.equal(t([{ c: 'dateEvt', op: 'dansJ', v: '7' }]), true);
  assert.equal(t([{ c: 'dateEvt', op: 'dansJ', v: '3' }]), false);
  assert.equal(t([{ c: 'dateEvt', op: 'dlt', v: '2026-12-21' }]), true);
  assert.equal(t([{ c: 'acompte', op: 'non' }]), true);
  assert.equal(t([{ c: 'motif', op: 'vide' }]), true);
  assert.equal(t([{ c: 'evt', op: 'egal', v: 'Baptême' }, { c: 'acompte', op: 'non' }], 'ou'), true, 'au moins une règle');
  assert.equal(t([{ c: 'evt', op: 'egal', v: 'Baptême' }, { c: 'acompte', op: 'non' }], 'et'), false, 'toutes les règles');
  assert.equal(t([{ c: 'evt', op: 'egal', v: '' }]), true, 'une règle sans valeur ne filtre rien');
  assert.deepEqual(RG.periode('trimP', '2026-12-14'), ['2026-07-01', '2026-09-30']);
  assert.deepEqual(RG.resume({ regles: [{ c: 'ttc', op: 'gt', v: '800' }, { c: 'evt', op: 'egal', v: '' }] }), ['Montant TTC est plus grand que 800 €']);
  const a = RG.depuisAffaire({ id: 'a1', clientId: 'c1', client: 'Jean DUPONT', evenement: 'Mariage', dateEvt: '2019-06-01', invites: 120, montantHtCents: 1000000, statut: 'gagnee', commercial: 'Jean-Luc BERNARD' });
  assert.equal(a.crm, 'Ancien CRM (Teamleader)'); assert.equal(a.ttc, 1100000); assert.equal(a.phase, 'Gagnée (ancien CRM)');
  assert.equal(RG.propre({ regles: [{ c: 'pirate', op: 'x' }, { c: 'evt', op: 'nimporte', v: 'x' }] }).regles[0].op, 'egal', 'condition inconnue remplacée');
});

test('segments privés / partagés, affaires selon les droits, envoi aux contacts trouvés', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const envoyes = [];
  const brevo = { live: true, compte: async () => ({ live: true, sms: 1000, email: null }), sendEmail: async m => { envoyes.push(m); return { messageId: 'x' }; }, sendSms: async () => ({ reference: 'y' }) };
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', DB_HOST: '', SITE_URL: 'http://site.test' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  const client = () => { let cookie = ''; return async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; }; };
  const chef = client(), romain = client();
  try {
    await chef('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    assert.equal((await chef('/api/admin/actions/equipe', { method: 'POST', body: { nom: 'Romain Goujon', email: 'romain@magnolia.test', password: 'provisoire-123', droits: { diffusion: true } } })).status, 200);
    await romain('/api/auth/login', { method: 'POST', body: { email: 'romain@magnolia.test', password: 'provisoire-123' } });
    /* segments */
    assert.equal((await chef('/api/admin/segments', { method: 'POST', body: { nom: '', regles: [{ c: 'evt', op: 'egal', v: 'Mariage' }] } })).status, 400);
    const prive = (await chef('/api/admin/segments', { method: 'POST', body: { nom: 'Mes mariages', prive: true, regles: [{ c: 'evt', op: 'egal', v: 'Mariage' }] } })).j;
    const partage = (await chef('/api/admin/segments', { method: 'POST', body: { nom: 'Gros devis', prive: false, combi: 'ou', regles: [{ c: 'ttc', op: 'gt', v: '3000' }] } })).j;
    assert.equal(prive.prive, true); assert.equal(partage.combi, 'ou');
    const vusR = (await romain('/api/admin/segments')).j;
    assert.deepEqual(vusR.map(g => g.nom), ['Gros devis'], 'un segment privé reste privé');
    assert.equal(vusR[0].modifiable, false);
    assert.equal((await romain('/api/admin/segments', { method: 'POST', body: { id: partage.id, nom: 'Piraté', regles: [{ c: 'evt', op: 'egal', v: 'x' }] } })).status, 403);
    assert.equal((await romain('/api/admin/segments/' + partage.id, { method: 'DELETE' })).status, 403);
    const maj = (await chef('/api/admin/segments', { method: 'POST', body: { id: prive.id, nom: 'Mes mariages 2027', prive: true, regles: [{ c: 'evt', op: 'egal', v: 'Mariage' }, { c: 'dateEvt', op: 'anS' }] } })).j;
    assert.equal(maj.id, prive.id); assert.equal((await chef('/api/admin/segments')).j.length, 2);
    assert.equal((await chef('/api/admin/segments/' + prive.id, { method: 'DELETE' })).status, 200);
    assert.deepEqual((await chef('/api/admin/segments')).j.map(g => g.nom), ['Gros devis']);
    /* affaires de l'ancien CRM : la route répond pour chacun */
    assert.ok(Array.isArray((await chef('/api/admin/regles/affaires')).j));
    assert.ok(Array.isArray((await romain('/api/admin/regles/affaires')).j));
    /* envoi aux contacts des opportunités trouvées (liste d'identifiants) */
    const ids = [];
    for (const c of [{ nom: 'Claire MARTIN', email: 'claire@ex.test' }, { nom: 'Paul DURAND', email: 'paul@ex.test' }, { nom: 'Inès SOW', email: 'ines@ex.test' }]) ids.push((await chef('/api/admin/clients', { method: 'POST', body: c })).j.id);
    const recherche = { ids: ids.slice(0, 2), resume: ['Opportunités : Type d’événement est égal à Mariage'], multi: true };
    const s = (await chef('/api/admin/diffusion/selection', { method: 'POST', body: { canal: 'email', mode: 'recherche', recherche } })).j;
    assert.equal(s.nb, 2); assert.deepEqual(s.lignes.map(x => x.nom).sort(), ['Claire MARTIN', 'Paul DURAND']);
    const ok = await chef('/api/admin/diffusion/envoyer', { method: 'POST', body: { canal: 'email', mode: 'recherche', recherche, message: { objet: 'Mariages', corps: 'Bonjour {prenom}' }, confirme: 2 } });
    assert.equal(ok.status, 200, JSON.stringify(ok.j));
    for (let i = 0; i < 50 && envoyes.length < 2; i++) await new Promise(r => setTimeout(r, 20));
    assert.deepEqual(envoyes.map(e => e.to).sort(), ['claire@ex.test', 'paul@ex.test']);
  } finally { srv.close(); }
});
