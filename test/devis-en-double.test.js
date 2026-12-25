'use strict';
/* « Construire le devis avec l'IA » cliqué plusieurs fois = un seul devis ; les devis faits en trop s'effacent depuis la Boîte mail (Jean-Luc, 2026-12-25). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');

test('devis IA : 5 clics = 1 devis, état « en cours » visible, devis en trop effaçables', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const iaAsk = async p => {
    await new Promise(r => setTimeout(r, 150));
    if (/Tu tries la boîte mail/.test(p)) return JSON.stringify({ categorie: 'devis', resume: 'Mariage', aRepondre: true, client: { prenom: 'Léa', nom: 'Essai', email: 'lea@client.test' }, evenement: { type: 'Mariage', date: '2027-09-04', invites: 135 }, prestations: 'buffet' });
    return JSON.stringify({ articles: [] });
  };
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' };
  const app = await createApp({ env, iaAsk, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const st = app.locals.store, srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, body, method = body ? 'POST' : 'GET') => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return { status: r.status, j: await r.json().catch(() => null) };
  };
  try {
    await call('/api/auth/login', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' });
    const avant = (await st.list('devis')).length, now = new Date().toISOString();
    await st.set('tickets/t_dbl', { id: 't_dbl', numero: 900, createdAt: now, updatedAt: now, statut: 'nouveau', sujet: 'Mariage', suspens: true, categorie: 'question', de: { nom: 'Léa Essai', email: 'lea@client.test' }, ia: { analyse: { client: {} } }, messages: [{ id: 'm1', at: now, sens: 'entrant', de: { nom: 'Léa Essai', email: 'lea@client.test' }, a: ['infos@magnoliatraiteur.fr'], texte: 'Bonjour, un devis pour notre mariage de 135 personnes ?' }] });

    const clics = Promise.all([1, 2, 3, 4, 5].map(() => call('/api/admin/boite/t_dbl/action', { quoi: 'devis' })));
    await new Promise(r => setTimeout(r, 70));
    assert.equal((await call('/api/admin/boite/t_dbl')).j.prepa, true, 'la page sait que le devis est en cours');
    assert.equal((await call('/api/admin/boite?seg=tous')).j.liste.find(x => x.id === 't_dbl').prepa, true);
    const R = await clics;
    assert.deepEqual(R.map(r => r.status).sort(), [200, 409, 409, 409, 409]);
    assert.match(R.find(r => r.status === 409).j.error, /déjà en cours de création/);
    const L = (await st.list('devis')).map(x => x.data).filter(d => d.ticketId === 't_dbl');
    assert.equal(L.length, 1); assert.equal((await st.list('devis')).length, avant + 1);
    const t = await st.get('tickets/t_dbl');
    assert.equal(t.enCours, false); assert.equal((await call('/api/admin/boite/t_dbl')).j.prepa, false);
    assert.equal((await call('/api/admin/boite/t_dbl/action', { quoi: 'devis' })).status, 409, 'déjà préparé');

    /* création interrompue (site redémarré) : au bout de 5 min on peut redemander */
    const vieux = new Date(Date.now() - 6 * 60e3).toISOString();
    await st.set('tickets/t_vieux', { ...t, id: 't_vieux', demandeId: null, ia: {}, enCours: true, devisDemandeLe: vieux, updatedAt: vieux });
    assert.equal((await call('/api/admin/boite/t_vieux')).j.prepa, false);
    assert.equal((await call('/api/admin/boite/t_vieux/action', { quoi: 'devis' })).status, 200);

    /* devis en trop : tous montrés, signé et facturé signalés, effacement visible tout de suite */
    const d = L[0];
    for (let i = 1; i <= 5; i++) await st.set('devis/v_t' + i, { ...d, id: 'v_t' + i, numero: 'D-2099-000' + i, token: 'jeton' + i, statut: i === 5 ? 'accepte' : 'brouillon' });
    await st.set('factures/f_t', { id: 'f_t', numero: 'F-1', devisId: 'v_t4' });
    app.locals.boite.oublierIndex();
    const fiche = async () => (await call('/api/admin/boite?seg=tous')).j.liste.find(x => x.id === 't_dbl').fiche.devis;
    const n = (await fiche()).length; assert.ok(n >= 6, 'plus de limite à 4');
    assert.equal((await fiche()).find(x => x.id === 'v_t4').facture, true);
    for (const id of [d.id, 'v_t1', 'v_t2']) assert.equal((await call('/api/admin/devis/' + id, null, 'DELETE')).status, 200);
    for (const id of ['v_t4', 'v_t5']) assert.equal((await call('/api/admin/devis/' + id, null, 'DELETE')).status, 400);
    assert.equal((await fiche()).length, n - 3);
    const v = (await call('/api/admin/boite/t_dbl')).j;
    assert.ok(v.devisDoc && v.devisDoc.id !== d.id, 'devis préparé effacé : la fiche ouvre un de ceux qui restent');
    assert.ok(v.demande, 'l’opportunité reste');
  } finally { srv.close(); }
});
