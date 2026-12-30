'use strict';
/* Ligne de livraison (Jean-Luc, 2026-12-30) : le montant est réservé à Jean-Luc (propriétaire) et Stéphanie ;
   un commercial ajoute la livraison calculée et l'offre si la marge du devis reste d'au moins 40 %. Il ne la supprime pas. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('Stéphanie change le montant de la livraison, un commercial ou un autre administrateur non', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' };
  const { createApp } = require('../server/index');
  const app = await createApp({ env, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port;
  const session = () => { let cookie = ''; return async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => ({})) }; }; };
  const chef = session(), romain = session(), steph = session(), adj = session(), PUT = (qui, d, lignes, plus = {}) => qui('/api/admin/devis/' + d.id, { method: 'PUT', body: { ...d, lignes, ...plus } });
  const vrai = globalThis.fetch; globalThis.fetch = (u, o) => /geo\.api\.gouv\.fr/.test(String(u)) ? Promise.resolve(new Response(JSON.stringify(/91300/.test(u) ? [{ nom: 'Massy', centre: { coordinates: [2.274, 48.731] } }] : []))) : vrai(u, o);
  try {
    await chef('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    await chef('/api/admin/actions/equipe', { method: 'POST', body: { nom: 'romain goujon', email: 'romain@magnolia.test', password: 'provisoire-123', droits: { toutes: true } } });
    for (const [nom, email, droits] of [['stéphanie de campos', 'steph', { toutes: true, fraisLivraison: true }], ['paul adjoint', 'adj', { admin: true }]]) assert.equal((await chef('/api/admin/actions/equipe', { method: 'POST', body: { nom, email: email + '@magnolia.test', password: 'provisoire-123', droits } })).status, 200);
    for (const [x, e] of [[romain, 'romain'], [steph, 'steph'], [adj, 'adj']]) await x('/api/auth/login', { method: 'POST', body: { email: e + '@magnolia.test', password: 'provisoire-123' } });
    const liv = { designation: 'Livraison et reprise', qte: 40, unite: 'km', puCents: 80, puBaseCents: 100, remisePct: 20, coutCents: 100, tva: 20, livraison: true };
    const buffet = { designation: 'Buffet', qte: 1, puCents: 50000, coutCents: 20000, tva: 10 };
    const n = await chef('/api/admin/actions/devis-vierge', { method: 'POST', body: {} }).catch(() => null);
    let id = n?.j?.id;
    if (!id) { const r = await chef('/api/admin/devis', { method: 'GET' }); id = r.j[0]?.id; }
    assert.ok(id, 'devis créé');
    const dv = (await chef('/api/admin/devis/' + id)).j;
    assert.equal((await chef('/api/admin/devis/' + id, { method: 'PUT', body: { ...dv, lignes: [buffet, liv] } })).status, 200);
    const LIVR = require('../public/js/livraison-paliers'), ligne = async () => (await chef('/api/admin/devis/' + id)).j.lignes.find(l => l.livraison);
    const d1 = { ...(await romain('/api/admin/devis/' + id)).j, evenement: { cp: '91300', ville: 'Massy' } };
    const manuelle = LIVR.ligneManuelle({}, liv, { cents: 8550, ville: 'Massy' }), refusee = async (qui, lignes, re, plus) => { const r = await PUT(qui, d1, lignes, plus); assert.equal(r.status, 403, JSON.stringify(r.j)); assert.match(r.j.error, re); };
    /* droits : l'administrateur qui n'est pas propriétaire ne l'a pas, et ne peut pas se le donner */
    const droit = async x => (await x('/api/session')).j.droits.fraisLivraison;
    assert.deepEqual([await droit(chef), await droit(steph), await droit(romain), await droit(adj)], [true, true, false, false]);
    const E = (await adj('/api/admin/actions/equipe')).j, idDe = e => E.find(u => u.email.startsWith(e + '@')).id;
    for (const [e, d] of [['romain', { toutes: true, fraisLivraison: true, stock: true }], ['steph', { toutes: true, stock: true }]]) await adj('/api/admin/actions/equipe/' + idDe(e), { method: 'PATCH', body: { droits: d } });
    assert.deepEqual([await droit(steph), await droit(romain)], [true, false], 'seul le propriétaire donne ou retire ce droit');
    /* commercial et autre administrateur : ni montant, ni 0 €, ni suppression, ni kilomètres, ni ligne libre */
    for (const qui of [romain, adj]) {
      for (const l of [manuelle, LIVR.ligneManuelle({}, liv, { cents: 0 }), { ...liv, unite: 'forfait', qte: 1, puCents: 0 }]) await refusee(qui, [buffet, l], /Seuls Jean-Luc et Stéphanie/);
      await refusee(qui, [buffet], /ne se supprime pas/); await refusee(qui, [buffet, liv, { designation: 'Livraison Massy', qte: 1, unite: 'forfait', puCents: 500, tva: 20 }], /Seuls Jean-Luc/);
    }
    assert.equal((await PUT(romain, d1, [buffet, { ...liv, qte: 12, puCents: 10 }])).status, 200);
    let x = await ligne(); assert.equal(x.puCents, 120, 'prix du palier'); assert.equal(x.puBaseCents, undefined); const km = x.qte; assert.ok(km > 12 && km < 40, 'vraie distance, pas 12 km');
    /* offrir : marge de 54 % une fois la livraison offerte → oui ; remise qui la fait passer sous 40 % → refusée ; « Ne plus offrir » remet le montant */
    assert.equal((await PUT(romain, d1, [buffet, LIVR.offrirLigne(x)])).status, 200);
    x = await ligne(); assert.equal(x.puCents, 0); assert.equal(x.offert, true); assert.equal(x.coutCents, 100); assert.equal(x.offerteCom, true);
    await refusee(romain, [buffet, x], /marge du devis serait/, { remiseCents: 20000 });
    assert.equal((await PUT(romain, d1, [{ ...buffet, qte: 2 }, x])).status, 200, 'le reste du devis se modifie');
    assert.equal((await PUT(romain, d1, [buffet, LIVR.retablirLigne(x)])).status, 200); x = await ligne(); assert.equal(x.puCents, 120); assert.equal(x.offert, undefined); assert.equal(x.qte, km);
    await refusee(romain, [{ ...buffet, coutCents: 40000 }, LIVR.offrirLigne(x)], /il faut au moins 40/);
    await refusee(romain, [{ ...buffet, designation: 'Truc', coutCents: null }, LIVR.offrirLigne(x)], /prix d’achat manquant/);
    /* Stéphanie tape le montant, le met à 0 € ; il reste ensuite figé pour les autres, et le devis s'enregistre toujours */
    for (const c of [0, 8550]) { assert.equal((await PUT(steph, d1, [buffet, LIVR.ligneManuelle({}, liv, { cents: c })])).status, 200); x = await ligne(); assert.equal(x.puCents, c); assert.equal(x.coutCents, 4000); }
    await refusee(romain, [buffet, { ...liv, qte: km }], /reste comme il est/);
    assert.equal((await PUT(romain, d1, [{ ...buffet, qte: 2 }, { ...x, coutCents: 1 }], { remiseCents: 5000 })).status, 200); assert.equal((await ligne()).coutCents, 4000);
    await refusee(steph, [buffet], /0 €/); assert.equal((await PUT(chef, d1, [buffet])).status, 200, 'le propriétaire peut la retirer');
    /* devis sans livraison : le commercial ajoute le montant calculé, jamais le sien */
    await refusee(romain, [buffet, LIVR.ligneManuelle({}, null, { cents: 12000 })], /Calculer selon la distance/);
    await refusee(romain, [buffet, { ...liv, qte: 20 }], /distance n’a pas pu être vérifiée/, { evenement: { cp: '91999', ville: 'Nulle part' } });
    assert.equal((await PUT(romain, d1, [buffet, { ...liv, qte: km }])).status, 200); assert.equal((await ligne()).qte, km);
    /* l'événement change de ville : le montant tapé à la main ne bouge pas, celui calculé suit la distance */
    const st = app.locals.store;
    await st.set('demandes/d_liv', { id: 'd_liv', type: 'devis', statut: 'devis_envoye', evenement: { cp: '91300', ville: 'Massy' }, createdAt: '2026-12-01' });
    for (const [k, l] of [['v_main', manuelle], ['v_auto', liv]]) await st.set('devis/' + k, { id: k, numero: k, statut: 'brouillon', demandeId: 'd_liv', evenement: { cp: '91300', ville: 'Massy' }, lignes: [buffet, l], createdAt: '2026-12-01' });
    assert.equal((await chef('/api/admin/actions/evenement-demande/d_liv', { method: 'POST', body: { cp: '75011', ville: 'Paris', km: 60 } })).status, 200);
    assert.equal((await st.get('devis/v_main')).lignes[1].puCents, 8550); assert.equal((await st.get('devis/v_auto')).lignes[1].qte, 60);
  } finally { globalThis.fetch = vrai; srv.close(); }
});

test('personnel : prix et remise verrouillés pour un commercial, quantité libre, hors remise globale', () => {
  const { verrouPersonnel, totaux, marquerPersonnel } = require('../server/devis');
  const cat = { bySlug: new Map([['barman', { slug: 'barman', rubrique: 'personnel', prixCents: 3500, coutCents: 2000, tva: 20 }]]) };
  const serv = { designation: 'Personnel de service polyvalent', qte: 8, unite: 'heure', puCents: 4188, tva: 20, personnel: true };
  const bar = { designation: 'Barman', qte: 4, unite: 'heure', puCents: 3500, coutCents: 2000, tva: 20, produit: 'barman' };
  const avant = { lignes: [serv, bar] };
  /* remise et prix changés par un commercial : remis comme avant ; quantité gardée */
  const apres = verrouPersonnel(avant, [{ ...serv, qte: 12, puCents: 3000 }, { ...bar, puBaseCents: 3500, remisePct: 50, puCents: 1750 }], cat, {});
  assert.equal(apres[0].qte, 12); assert.equal(apres[0].puCents, 4188);
  assert.equal(apres[1].puCents, 3500); assert.equal(apres[1].remisePct, undefined); assert.equal(apres[1].personnel, true);
  /* nouvelle ligne de personnel : prix du catalogue */
  const neuf = verrouPersonnel({ lignes: [] }, [{ ...bar, puCents: 100 }], cat, {});
  assert.equal(neuf[0].puCents, 3500);
  /* remise globale : ni livraison ni personnel */
  const doc = { remiseCents: 10000, lignes: marquerPersonnel([{ designation: 'Buffet', qte: 1, puCents: 100000, tva: 10 }, bar], cat) };
  assert.equal(totaux(doc).ttcCents, 100000 - 10000 + 14000);
});

test('IA du devis : un commercial ne change pas la livraison, il l’offre si la marge le permet', () => {
  const { appliquerModif } = require('../server/ia'), liv = { designation: 'Livraison et reprise', qte: 40, unite: 'km', puCents: 80, coutCents: 100, tva: 20, livraison: true };
  const etat = c => ({ lignes: [{ designation: 'Buffet', qte: 1, puCents: 50000, coutCents: c, tva: 10 }, { ...liv }], evenement: {}, remiseCents: 0 });
  const faire = (ops, c = 20000, fraisLibres = false) => appliquerModif({ operations: ops }, etat(c), {}, [], {}, { fraisLibres });
  for (const op of [{ op: 'livraison', euros: 20 }, { op: 'livraison', euros: 0 }, { op: 'prix', ligne: 1, puTTC: 1 }, { op: 'quantite', ligne: 1, qte: 2 }, { op: 'supprimer', ligne: 1 }, { op: 'libre', designation: 'Livraison Paris', puTTC: 5, qte: 1 }]) {
    const r = faire([op]); assert.deepEqual(r.lignes, etat(20000).lignes, op.op); assert.match(r.explication, /Seuls Jean-Luc et Stéphanie/); assert.equal(r.changements.length, 0);
  }
  assert.equal(faire([{ op: 'livraison', offerte: true }]).lignes[1].offerteCom, true);
  const non = faire([{ op: 'livraison', offerte: true }], 40000); assert.equal(non.lignes[1].puCents, 80); assert.match(non.refusLivraison, /40 %/);
  assert.equal(faire([{ op: 'livraison', euros: 20 }], 20000, true).lignes[1].puCents, 2000);
});

test('au démarrage, le droit va à Stéphanie et au compte de Jean-Luc, pas aux autres', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-')), { createApp } = require('../server/index');
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, o = { env, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } };
  const st = (await createApp(o)).locals.store;
  for (const [id, name, droits] of [['s', 'Stéphanie DE CAMPOS', { toutes: true }], ['l', 'Liam BERNARD', { admin: true }], ['r', 'Romain GOUJON', { devisSignes: true }], ['t', 'Taylor EXEMPLE', {}], ['h', 'Hermine MIHRANIAN', { admin: true }]]) await st.set('_users/' + id, { email: id + '@magnolia.test', name, droits });
  await new Promise(r => setTimeout(r, 300));
  const st2 = (await createApp(o)).locals.store, DR = require('../server/droits');
  const a = {}; for (const id of 'slrth') a[id] = DR.droitsDe(await st2.get('_users/' + id)).fraisLivraison;
  assert.deepEqual(a, { s: true, l: true, r: false, t: false, h: false });
});
