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
    for (const n of [1, 2]) await store.set('devis/v' + n, { id: 'v' + n, numero: 'D-' + n, demandeId: 'a', statut: 'accepte', lignes: [{ designation: 'L', ...(n === 1 ? { produit: 'lieu-loft' } : {}), qte: 1, puCents: 120000, coutCents: 60000, tva: 20 }], createdAt: now });

    /* saisie incomplète, faux PDF : rien n'est créé */
    assert.equal((await chef(X + '/opportunite/a', 'POST', form({ type: 'lieu', fournisseur: '', ttcCents: 100 }))).status, 400);
    assert.equal((await chef(X + '/opportunite/a', 'POST', form({ type: 'lieu', fournisseur: 'Loft', ttcCents: 100 }, new File(['<html>'], 'x.pdf', { type: 'application/pdf' })))).status, 400);
    assert.equal((await chef(X + '/opportunite/zz', 'POST', form({ type: 'lieu', fournisseur: 'Loft', ttcCents: 100 }))).status, 404);
    assert.equal((await store.list('depenses')).length, 0);

    const r = await chef(X + '/opportunite/a', 'POST', form({ type: 'lieu', fournisseur: 'Loft', ttcCents: 60000, tva: 20, reglement: { montantCents: 20000, date: '2026-12-01' } }, pdf('facture été.pdf')));
    assert.equal(r.status, 200, JSON.stringify(r.j));
    const d = r.j.depense; assert.equal(d.etat, 'acompte'); assert.equal(d.resteCents, 40000); assert.equal(d.fichiers[0].nom, 'facture été.pdf'); assert.equal(d.fichiers[0].fichier, undefined);
    let b = (await chef(X + '/opportunite/a')).j.bilan;
    assert.equal(b.venteHtCents, 200000); assert.equal(b.htCents, 50000); /* lieu : la facture (500) remplace le prix prévu ; traiteur : prix d'achat du devis (500) */
    assert.equal(b.coutHtCents, 100000); assert.equal(b.margeHtCents, 100000); assert.equal(b.margePct, 50); assert.deepEqual(b.detail[d.id].produits, [{ cle: 'v1|lieu-loft', nom: 'L' }]);
    assert.equal((await chef(X + '/' + d.id + '/produits', 'POST', { couvre: [] })).status, 200);
    b = (await chef(X + '/opportunite/a')).j.bilan; assert.equal(b.margeHtCents, 50000, 'coût en plus');
    assert.equal((await chef(X + '/' + d.id + '/produits', 'POST', { couvre: ['v1|lieu-loft'] })).status, 200);
    b = (await chef(X + '/opportunite/a')).j.bilan; assert.equal(b.margeHtCents, 100000);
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

/* Jean-Luc, 2026-12-24 : la marge part des prix d'achat des produits du devis (achats généraux compris) ; une facture remplace
   le prix prévu de son produit, elle ne s'y ajoute pas */
test('marge : prix d’achat des produits, sans compter deux fois une facture', () => {
  const l = (designation, vente, achat, plus) => ({ designation, qte: 1, puCents: vente, coutCents: achat, tva: 0, ...plus });
  const dv = { id: 'v', numero: 'D-1', statut: 'accepte', remiseCents: 1000, lignes: [{ type: 'titre', designation: 'Buffet' }, l('Loft de Tito', 100000, 60000, { produit: 'lieu-loft' }), l('Paëlla royale', 50000, 30000, { produit: 'paella' }), l('Buffet libanais', 40000, 20000, { produit: 'liban' }), l('Serveur', 30000, 20000, { personnel: true }), l('Décor', 5000, null)] };
  const bySlug = new Map([['liban', { fournisseurs: ['Traiteur du Cèdre'] }]]);
  const b = (...d) => DEP.bilan({}, [dv], d.map((x, i) => ({ id: 'd' + i, ttcCents: x.htCents, ...x })), bySlug);
  /* sans facture : exactement la marge du devis */
  const m = require('../server/devis').marge(dv), b0 = b();
  assert.equal(b0.margeHtCents, m.margeHtCents); assert.equal(b0.margePct, m.pct); assert.equal(b0.coutHtCents, 130000); assert.deepEqual(b0.manquants, ['Décor']);
  const l0 = c => DEP.produitsPrevus([dv]).find(x => x.nom === 'Décor').venteHtCents * c / 5000;
  const cout = (...d) => b(...d).coutHtCents;
  assert.equal(cout({ type: 'lieu', htCents: 65000 }), 135000, 'le lieu : 650 au lieu de 600');
  assert.equal(cout({ type: 'traiteur', objet: 'Paella géante', htCents: 28000 }), 128000, 'même mot');
  assert.equal(cout({ type: 'traiteur', fournisseur: 'Traiteur du Cèdre SARL', htCents: 21000 }), 131000, 'fournisseur de la fiche');
  /* personnel : une facture par extra, on garde le prix prévu tant que tout n'est pas arrivé */
  assert.equal(cout({ type: 'staff', htCents: 9000 }), 130000); assert.equal(cout({ type: 'staff', htCents: 9000 }, { type: 'staff', htCents: 13000 }), 132000);
  assert.equal(cout({ type: 'staff', htCents: 9000, suite: false }), 119000);
  /* acompte puis solde du lieu */
  assert.equal(cout({ type: 'lieu', htCents: 20000, suite: true }), 130000); assert.equal(cout({ type: 'lieu', htCents: 20000, suite: true }, { type: 'lieu', htCents: 42000 }), 132000);
  /* inconnue : comptée en plus et à préciser ; puis choisie, ou confirmée « en plus » */
  const x = b({ type: 'autre', fournisseur: 'Inconnu', htCents: 1000 }); assert.equal(x.coutHtCents, 131000); assert.equal(x.detail.d0.aPreciser, true);
  assert.equal(b({ type: 'autre', couvre: [], htCents: 1000 }).detail.d0.aPreciser, false);
  const y = b({ type: 'autre', couvre: ['v|decor'], htCents: 1000 }); assert.equal(y.coutHtCents, 131000); assert.deepEqual(y.manquants, [], 'le produit sans prix d’achat en a un'); assert.equal(y.margeHtCents, b0.margeHtCents + l0(5000) - 1000);
  /* annulée : argent gardé moins factures */
  assert.equal(DEP.bilan({ annulee: { gardeCents: 50000 } }, [{ ...dv, statut: 'refuse', annulation: { ancien: 'accepte' } }], [{ id: 'z', type: 'lieu', ttcCents: 20000, htCents: 20000 }], bySlug).margeHtCents, 30000);
});
