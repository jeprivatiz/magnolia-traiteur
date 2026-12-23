'use strict';
/* « Clôturer » (même sans règlement) et « Annuler » (même après règlement et remboursement) une opportunité (Jean-Luc, 2026-12-23). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const AVIS = require('../server/envoi-avis');

test('clôturer et annuler une opportunité, réglée ou non', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-')), envoyes = [];
  const brevo = { live: false, async sendEmail(m) { envoyes.push(m); return { test: true }; }, async sendSms(m) { envoyes.push(m); return { test: true }; } };
  const app = await require('../server/index').createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port, store = app.locals.store;
  let cookie = '';
  const call = async (u, method = 'GET', body) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j };
  };
  const X = '/api/admin/actions/', act = (a, id, b = {}) => call(X + a + '/' + id, 'POST', b);
  const demain = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10), now = new Date().toISOString();
  const creer = async id => {
    await store.set('clients/c' + id, { id: 'c' + id, nom: 'Client ' + id, email: id + '@example.test' });
    await store.set('demandes/' + id, { id, ref: 'R-' + id, type: 'devis', clientId: 'c' + id, contact: { nom: 'Client ' + id }, evenement: { date: demain, type: 'Mariage' }, statut: 'accord', priseEnCharge: { at: now }, historique: [{ at: now, statut: 'accord', par: 'x' }], createdAt: now });
    await store.set('devis/v' + id, { id: 'v' + id, numero: 'D-' + id, token: 'tok' + id, demandeId: id, clientId: 'c' + id, clientNom: 'Client ' + id, statut: 'accepte', evenement: { date: demain, type: 'Mariage' }, lignes: [{ designation: 'Buffet', qte: 1, puCents: 100000, tva: 10 }], createdAt: now });
  };
  const dem = id => store.get('demandes/' + id), dev = id => store.get('devis/v' + id);
  const factures = async id => (await store.list('factures')).map(x => x.data).filter(f => f.devisId === 'v' + id);
  const alerte = async id => (await call(X + 'alertes-paiement')).j.some(a => a.devisId === 'v' + id);
  const planning = async id => (await call(X + 'agenda')).j.some(i => i.id === 'devis-v' + id);
  const avis = async id => AVIS.prestations(Object.fromEntries(await Promise.all(['devis', 'demandes', 'factures'].map(async k => [k, (await store.list(k)).map(x => x.data)])))).some(p => p.devisIds.includes('v' + id));
  try {
    assert.equal((await call('/api/auth/login', 'POST', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' })).status, 200);
    for (const id of ['a', 'b', 'c', 'd', 'e', 'f']) await creer(id);

    /* 1. clôturer sans aucun règlement */
    assert.equal(await alerte('a'), true);
    assert.equal((await act('cloturer-opportunite', 'a', { note: 'réglé en direct' })).j.resteCents, 100000);
    assert.equal((await dem('a')).statut, 'termine'); assert.equal((await dem('a')).cloture.ancien, 'accord');
    assert.equal(await alerte('a'), false, 'plus d’alerte rouge');
    assert.equal((await dev('a')).statut, 'accepte', 'le devis reste signé'); assert.equal(await avis('a'), true);
    assert.equal((await act('cloturer-opportunite', 'a')).status, 400);
    /* le client paie plus tard : la fiche reste clôturée ; un enregistrement ordinaire aussi */
    assert.equal((await act('reglement-devis', 'va', { montantCents: 40000 })).status, 200);
    assert.equal((await dem('a')).statut, 'termine'); assert.equal((await factures('a'))[0].resteCents, 60000);
    await call('/api/admin/demandes/a', 'PUT', { ...(await dem('a')), cloture: undefined, notes: 'x' }); assert.ok((await dem('a')).cloture);
    await act('rouvrir-opportunite', 'a'); assert.equal((await dem('a')).statut, 'accord'); assert.equal((await dem('a')).cloture, undefined);

    /* 2. annuler après règlement ET remboursement complet : avoir, plus rien nulle part */
    await act('reglement-devis', 'vb', { montantCents: 50000, moyen: 'Virement' });
    assert.equal(await planning('b'), true);
    const avant = (await call('/api/admin/stats')).j;
    assert.equal((await act('annuler-opportunite', 'b', {})).status, 400, 'raison obligatoire');
    assert.equal((await act('annuler-opportunite', 'b', { motif: 'x', rembourse: true, montantCents: 60000 })).status, 400, 'pas plus que reçu');
    assert.equal((await dem('b')).statut, 'reserve', 'rien changé après une erreur');
    const r = (await act('annuler-opportunite', 'b', { motif: 'Événement annulé par le client', rembourse: true, montantCents: 50000, moyen: 'Virement', date: '2026-12-20' })).j;
    assert.equal(r.avoirs.length, 1); assert.equal(r.gardeCents, 0);
    let fb = await factures('b'), f = fb.find(x => x.type !== 'avoir');
    assert.equal(fb.length, 2); assert.equal(f.annuleeParAvoir.numero, r.avoirs[0].numero);
    assert.equal(f.reglements.length, 1, 'le règlement reste visible'); assert.equal(f.remboursements[0].montantCents, 50000);
    assert.equal((await dem('b')).statut, 'refuse'); assert.equal((await dev('b')).statut, 'refuse');
    assert.equal(await planning('b'), false); assert.equal(await alerte('b'), false); assert.equal(await avis('b'), false);
    const apres = (await call('/api/admin/stats')).j;
    assert.equal(avant.caSigneCents - apres.caSigneCents, 100000); assert.equal(avant.facturesImpayeesCents - apres.facturesImpayeesCents, 50000);
    assert.equal((await call('/api/admin/prepa')).j.devis.some(d => d.devisId === 'vb'), false);
    /* rouvrir : fiche et devis reviennent, l'avoir reste */
    await act('rouvrir-opportunite', 'b');
    assert.equal((await dem('b')).statut, 'reserve'); assert.equal((await dev('b')).statut, 'accepte'); assert.equal((await dem('b')).annulee, undefined);
    assert.equal(await planning('b'), true); assert.ok((await factures('b')).find(x => x.type !== 'avoir').annuleeParAvoir);

    /* 3. remboursement partiel : pas d'avoir, la facture ne réclame plus rien ; le reste remboursé plus tard → avoir */
    await act('reglement-devis', 'vc', { montantCents: 50000 });
    const p = (await act('annuler-opportunite', 'c', { motif: 'x', rembourse: true, montantCents: 20000 })).j;
    assert.equal(p.avoirs.length, 0); assert.equal(p.gardeCents, 30000);
    f = (await factures('c'))[0]; assert.equal(f.resteCents, 0); assert.equal(f.regleCents, 30000);
    assert.equal((await call(X + 'factures')).j.find(x => x.id === f.id).statutF, 'annulee');
    assert.equal((await act('facture-reglement', f.id, { montantCents: 100 })).status, 400);
    const p2 = (await act('annuler-opportunite', 'c', { rembourse: true, montantCents: 30000 })).j;
    assert.equal(p2.avoirs.length, 1); assert.equal(p2.rembourseCents, 50000);

    /* 4. annuler sans remboursement, puis rouvrir par la liste « Statut » : la facture redevient normale */
    await act('reglement-devis', 'vd', { montantCents: 50000 });
    assert.equal((await act('annuler-opportunite', 'd', { motif: 'x' })).j.gardeCents, 50000);
    await call('/api/admin/demandes/d', 'PUT', { ...(await dem('d')), statut: 'reserve' });
    f = (await factures('d'))[0]; assert.equal(f.annulation, undefined); assert.equal(f.resteCents, 50000);
    assert.equal((await dem('d')).annulee, undefined); assert.equal((await dev('d')).statut, 'accepte');

    /* 5. rien reçu, aucune facture : annulation simple, et aussi depuis une fiche clôturée */
    assert.deepEqual((await act('annuler-opportunite', 'e', { motif: 'x' })).j.avoirs, []);
    await act('cloturer-opportunite', 'f'); await act('annuler-opportunite', 'f', { motif: 'x' });
    assert.equal((await dem('f')).cloture, undefined);
    await act('rouvrir-opportunite', 'f'); assert.equal((await dem('f')).statut, 'termine'); assert.ok((await dem('f')).cloture);
    assert.equal(envoyes.filter(m => /example\.test/.test(JSON.stringify(m))).length, 0, 'aucun message au client');
  } finally { srv.close(); }
});
