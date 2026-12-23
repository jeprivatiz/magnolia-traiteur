'use strict';
/* Dépenses rattachées à une opportunité : PDF des factures fournisseurs, acomptes et soldes payés, marge réelle (Jean-Luc, 2026-12-23). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const DEP = require('../server/depenses');

test('états, acompte puis solde, retard', () => {
  const d = { ttcCents: 100000, echeance: '2026-12-20', reglements: [] }, r = (montantCents, date) => ({ montantCents, date, at: date });
  assert.equal(DEP.etat(d, '2026-12-20').etat, 'a_regler', 'le jour même n’est pas en retard');
  assert.equal(DEP.etat(d, '2026-12-21').etat, 'retard');
  d.reglements = [r(70000, '2026-12-18'), r(30000, '2026-12-01')];
  assert.deepEqual(DEP.etat(d, '2027-01-01').reglements.map(x => x.libelle), ['Acompte 1', 'Solde']);
  assert.equal(DEP.etat(d, '2027-01-01').etat, 'regle');
  assert.equal(DEP.etat({ ...d, reglements: [r(30000, '2026-12-01')] }, '2026-12-02').etat, 'acompte');
  assert.equal(DEP.propre({ type: 'lieu', fournisseur: 'X', ttcCents: 12000 }).htCents, 10000);
  assert.equal(DEP.propre({ type: 'lieu', fournisseur: 'X', ttcCents: 12000, tva: 'mixte', htCents: 10500 }).htCents, 10500);
  assert.throws(() => DEP.propre({ type: 'lieu', fournisseur: 'X', ttcCents: 12000, tva: 'mixte', htCents: 13000 }));
  assert.throws(() => DEP.propre({ type: 'zz', fournisseur: 'X', ttcCents: 1 }));
  assert.equal(DEP.nomOrigine(Buffer.from('reçu été.pdf').toString('latin1')), 'reçu été.pdf');
  /* annulée : il ne reste que l'argent gardé */
  const v = DEP.vente({ annulee: { gardeCents: 55000 } }, [{ statut: 'refuse', annulation: { ancien: 'accepte' }, lignes: [{ qte: 1, puCents: 110000, tva: 10 }] }]);
  assert.equal(v.venteTtcCents, 55000); assert.equal(v.venteHtCents, 50000);
});

test('dépenses d’une opportunité : droits, documents, règlements, bilan', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const brevo = { live: false, async sendEmail() { return { test: true }; }, async sendSms() { return { test: true }; } };
  const app = await require('../server/index').createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port, store = app.locals.store;
  const client = () => { let cookie = ''; return async (u, method = 'GET', body) => {
    const form = body instanceof FormData;
    const r = await fetch(base + u, { method, headers: { 'x-mg': '1', cookie, ...(form ? {} : { 'content-type': 'application/json' }) }, body: form ? body : body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j, h: r.headers };
  }; };
  const chef = client(), com = client(), anonyme = client(), X = '/api/admin/actions/depenses';
  const pdf = nom => new File(['%PDF-1.4 essai'], nom, { type: 'application/pdf' });
  const form = (d, ...f) => { const x = new FormData(); x.append('donnees', JSON.stringify(d)); f.forEach(y => x.append('fichiers', y)); return x; };
  try {
    assert.equal((await chef('/api/auth/login', 'POST', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' })).status, 200);
    const bcrypt = require('bcryptjs');
    const modele = (await store.list('_users'))[0].data, champ = Object.keys(modele).find(k => /^\$2/.test(String(modele[k])));
    assert.ok(champ, 'compte avec mot de passe');
    await store.set('_users/com', { ...modele, id: 'com', email: 'romain@magnolia.test', name: 'Romain TEST', role: 'collab', droits: { diffusion: true }, [champ]: bcrypt.hashSync('mot-de-passe-essai', 4) });
    await store.set('_useremail/' + require('../server/util').sha('romain@magnolia.test'), { id: 'com' });
    const cx = await com('/api/auth/login', 'POST', { email: 'romain@magnolia.test', password: 'mot-de-passe-essai' });
    assert.equal(cx.status, 200, JSON.stringify(cx.j));
    const now = new Date().toISOString();
    for (const [id, commercial] of [['a', 'Romain TEST'], ['b', 'Autre PERSONNE']]) await store.set('demandes/' + id, { id, ref: 'R-' + id, type: 'devis', contact: { nom: 'Client ' + id }, commercial, evenement: { date: '2027-01-10', type: 'Mariage' }, statut: 'accord', createdAt: now });
    /* deux devis signés (lieu seul + traiteur seul) : les deux comptent dans la vente */
    for (const n of [1, 2]) await store.set('devis/v' + n, { id: 'v' + n, numero: 'D-' + n, demandeId: 'a', statut: 'accepte', lignes: [{ designation: 'L', qte: 1, puCents: 120000, coutCents: 60000, tva: 20 }], createdAt: now });

    /* saisie incomplète, faux PDF : rien n'est créé */
    assert.equal((await chef(X + '/opportunite/a', 'POST', form({ type: 'lieu', fournisseur: '', ttcCents: 100 }))).status, 400);
    assert.equal((await chef(X + '/opportunite/a', 'POST', form({ type: 'lieu', fournisseur: 'Loft', ttcCents: 100 }, new File(['<html>'], 'x.pdf', { type: 'application/pdf' })))).status, 400);
    assert.equal((await chef(X + '/opportunite/zz', 'POST', form({ type: 'lieu', fournisseur: 'Loft', ttcCents: 100 }))).status, 404);
    assert.equal((await store.list('depenses')).length, 0);

    const r = await chef(X + '/opportunite/a', 'POST', form({ type: 'lieu', fournisseur: 'Loft', ttcCents: 60000, tva: 20, reglement: { montantCents: 20000, date: '2026-12-01' } }, pdf('facture été.pdf')));
    assert.equal(r.status, 200, JSON.stringify(r.j));
    const d = r.j.depense; assert.equal(d.etat, 'acompte'); assert.equal(d.resteCents, 40000); assert.equal(d.fichiers[0].nom, 'facture été.pdf'); assert.equal(d.fichiers[0].fichier, undefined);
    let b = (await chef(X + '/opportunite/a')).j.bilan;
    assert.equal(b.venteHtCents, 200000); assert.equal(b.htCents, 50000); assert.equal(b.margeHtCents, 150000); assert.equal(b.margePct, 75); assert.equal(b.achatPrevuHtCents, 100000);
    /* document : l'équipe seulement */
    const u = `${X}/${d.id}/fichier/${d.fichiers[0].id}`, g = await chef(u);
    assert.equal(g.status, 200); assert.match(g.j, /^%PDF/); assert.equal(g.h.get('content-type'), 'application/pdf');
    assert.notEqual((await anonyme(u)).status, 200);
    /* solde : jamais plus que le reste */
    assert.equal((await chef(`${X}/${d.id}/reglement`, 'POST', { montantCents: 40001 })).status, 400);
    const s2 = (await chef(`${X}/${d.id}/reglement`, 'POST', { montantCents: 40000 })).j.depense;
    assert.equal(s2.etat, 'regle'); assert.equal(s2.reglements[1].libelle, 'Solde');
    assert.equal((await chef(`${X}/${d.id}/modifier`, 'POST', form({ ttcCents: 50000 }))).status, 400, 'pas moins que déjà payé');
    assert.equal((await chef(`${X}/${d.id}/reglement-retirer`, 'POST', { reglement: s2.reglements[1].id })).j.depense.resteCents, 40000);
    assert.equal((await chef(`${X}/${d.id}/modifier`, 'POST', form({ ttcCents: 72000 }, pdf('2.pdf')))).j.depense.fichiers.length, 2);

    /* commercial : ses dossiers seulement, ajoute mais ne note pas de paiement ni n'ouvre l'écran général */
    assert.equal((await com(X + '/opportunite/b')).status, 404);
    assert.equal((await com(X + '/opportunite/a')).status, 200);
    assert.equal((await com(X + '/opportunite/a', 'POST', form({ type: 'gateau', fournisseur: 'Pâtissier', ttcCents: 10000, tva: 10 }))).status, 200);
    assert.equal((await com(X + '/opportunite/a', 'POST', form({ type: 'gateau', fournisseur: 'P', ttcCents: 100, reglement: { montantCents: 100 } }))).status, 403);
    assert.equal((await com(`${X}/${d.id}/reglement`, 'POST', { montantCents: 1 })).status, 403);
    assert.equal((await com(`${X}/${d.id}`, 'DELETE')).status, 403);
    assert.equal((await com(X)).status, 403);
    await chef(X + '/opportunite/b', 'POST', form({ type: 'staff', fournisseur: 'Extra', ttcCents: 5000, tva: 0, echeance: '2020-01-01' }));
    assert.deepEqual(Object.keys((await com(X + '/resume')).j), ['a']);
    assert.equal((await chef(X + '/resume')).j.b.retard, 1);
    const g2 = (await chef(X)).j; assert.equal(g2.depenses.length, 3); assert.equal(g2.opportunites.length, 2);

    /* opportunité avec dépenses : pas effaçable ; dépense supprimée = corbeille, restaurable */
    assert.equal((await chef('/api/admin/demandes/b', 'DELETE')).status, 400);
    assert.equal((await chef(`${X}/${d.id}`, 'DELETE')).status, 200); assert.equal(await store.get('depenses/' + d.id), null);
    const c = (await chef('/api/admin/actions/supprimes')).j, el = (c.liste || c.items || c).find(x => x.coll === 'depenses');
    assert.match(el.titre, /Loft/);
    assert.equal((await chef('/api/admin/actions/supprimes/restaurer', 'POST', { type: 'corbeille', cle: el.cle })).status, 200);
    assert.equal((await chef(u)).status, 200, 'le document revient avec la dépense');
  } finally { srv.close(); }
});
