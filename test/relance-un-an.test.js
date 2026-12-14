'use strict';
/* Relance « Un an après » (Jean-Luc, 2026-12-14) : personnes qui nous ont DEMANDÉ un anniversaire un mois donné,
   clients signés / demandes seules, e-mail + bouteille de champagne offerte dès 300 €, envoi à la main seulement. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const UA = require('../server/relance-un-an');
const DEV = require('../server/devis');

test('calcul : mois de la DEMANDE, signés / demandes seules, exclusions', () => {
  const clients = new Map([
    ['a', { nom: 'Alexandra MARTIN', email: 'a@x.fr' }],
    ['b', { nom: 'Paul DURAND', email: 'p@x.fr' }],
    ['c', { nom: 'Zoé ROUX', email: 'z@x.fr', nePasContacter: true }],
    ['d', { nom: 'Luc BLANC', email: 'l@x.fr', desinscrit: { email: true } }],
    ['e', { nom: 'Eve NOIR', email: 'pas-un-mail' }],
  ]);
  const affaires = [
    { clientId: 'a', evenement: 'Anniversaire', statut: 'gagnee', ajouteLe: '2025-01-08', dateEvt: '2025-03-15', montantHtCents: 250000 },
    { clientId: 'a', evenement: 'Anniversaire', statut: 'perdue', ajouteLe: '2025-01-20', dateEvt: '2025-04-01' },
    { clientId: 'b', evenement: 'Anniversaire', statut: 'perdue', ajouteLe: '2025-01-11', dateEvt: '2025-01-30' },
    { clientId: 'c', evenement: 'ANNIVERSAIRE', statut: 'gagnee', ajouteLe: '2025-01-05' },
    { clientId: 'd', evenement: 'Anniversaire', statut: 'gagnee', ajouteLe: '2025-01-05' },
    { clientId: 'e', evenement: 'Anniversaire', statut: 'gagnee', ajouteLe: '2025-01-05' },
    { clientId: 'b', evenement: 'Anniversaire', statut: 'gagnee', ajouteLe: '2024-12-28', dateEvt: '2025-01-10' }, /* fête en janvier, demande en décembre */
    { clientId: 'a', evenement: 'Mariage', statut: 'gagnee', ajouteLe: '2025-01-09' },
  ];
  const L = UA.calculerMois({ clients, affaires, mois: '2025-01', aujourdHui: '2026-12-14' });
  const by = Object.fromEntries(L.map(x => [x.id, x]));
  assert.equal(L.length, 5);
  assert.equal(by.a.signe, true); assert.equal(by.a.demandes, 2, 'deux demandes le même mois = une seule personne'); assert.equal(by.a.jourDemande, '2025-01-08');
  assert.equal(by.b.signe, false, 'Paul a seulement demandé en janvier 2025'); assert.equal(by.b.bloque, '');
  assert.equal(by.c.bloque, 'Ne pas contacter'); assert.equal(by.d.bloque, 'Désinscrit des e-mails'); assert.equal(by.e.bloque, 'Pas d’e-mail valable');
  assert.equal(L[0].signe, true, 'clients signés en premier');
  const dec = UA.calculerMois({ clients, affaires, mois: '2024-12', aujourdHui: '2026-12-14' });
  assert.deepEqual(dec.map(x => x.id), ['b'], 'compté au mois de la demande, pas de la fête');
  const res = UA.resume({ clients, affaires, aujourdHui: '2026-12-14' });
  assert.equal(res[0].mois, '2025-01'); assert.equal(res.at(-1).mois, '2026-11');
  assert.deepEqual([res[0].clients, res[0].demandesSeules, res[0].envoyables], [4, 1, 2]);
  /* textes */
  const R = UA.normaliser({});
  const m = UA.message(R, { prenom: 'Alexandra', signe: true }, { mois: '2025-01', lien: 'https://x/a/ABC', finOffre: '2027-01-28T21:59:59Z' });
  assert.match(m.corps, /En janvier 2025, vous nous aviez confié votre fête d’anniversaire/);
  assert.match(m.corps, /\*\*une bouteille de champagne offerte pour toute commande à partir de 300 €\*\* passée sur notre site, jusqu’au jeudi 28 janvier/);
  assert.match(m.corps, /beaucoup plus de propositions/);
  assert.match(UA.message(R, { prenom: 'Paul', signe: false }, { mois: '2025-01', lien: '' }).corps, /vous nous aviez interrogés pour votre fête d’anniversaire/);
  assert.equal(m.objet, 'Alexandra, un cadeau pour votre prochain anniversaire 🍾');
});

test('parcours : liste, aperçu, essai, envoi à la main, lien, demande avec le champagne, devis', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' };
  const log = { log() {}, warn() {}, error() {}, info() {} };
  const { createApp } = require('../server/index');
  const app = await createApp({ env, noTimers: true, log });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, { method = 'GET', body, sansCookie } = {}) => { const r = await fetch(base + u, { method, redirect: 'manual', headers: { 'content-type': 'application/json', 'x-mg': '1', cookie: sansCookie ? '' : cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc && !sansCookie) cookie = sc.split(';')[0]; return { status: r.status, j: await r.clone().json().catch(() => ({})), r }; };
  const store = app.locals.store;
  const outbox = async () => (await store.list('_outbox')).map(x => x.data).filter(x => (x.payload?.tags || []).includes('relance-un-an'));
  const jour = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    await store.set('clients/c_alex', { id: 'c_alex', nom: 'Alexandra MARTIN', email: 'alex@exemple.fr' });
    await store.set('clients/c_paul', { id: 'c_paul', nom: 'Paul DURAND', email: 'paul@exemple.fr' });
    await store.set('affaires/a1', { id: 'a1', clientId: 'c_alex', evenement: 'Anniversaire', statut: 'gagnee', ajouteLe: '2025-01-08', dateEvt: '2025-03-15' });
    await store.set('affaires/a2', { id: 'a2', clientId: 'c_paul', evenement: 'Anniversaire', statut: 'perdue', ajouteLe: '2025-01-12', dateEvt: '2025-02-15' });
    let d = (await call('/api/admin/relance-un-an')).j;
    assert.equal(d.mois, '2025-01'); assert.equal(d.personnes.length, 2); assert.equal(d.resume[0].envoyables, 2);
    const ap = (await call('/api/admin/relance-un-an/apercu', { method: 'POST', body: { mois: '2025-01', signe: true } })).j;
    assert.match(ap.html, /vous nous aviez confié votre fête/); assert.match(ap.html, /bouteille de champagne offerte/); assert.match(ap.html, /\/a\/EXEMPLE/); assert.doesNotMatch(ap.html, /Villebon/);
    assert.equal((await call('/api/admin/relance-un-an/essai', { method: 'POST', body: { mois: '2025-01', email: 'moi@magnolia.test' } })).j.email, 'envoyé');
    let ob = await outbox(); assert.equal(ob.length, 1); assert.match(ob[0].payload.subject, /^\[ESSAI\]/);
    assert.equal((await outbox()).filter(x => x.payload.to[0].email !== 'moi@magnolia.test').length, 0, 'rien ne part tout seul');
    const e1 = (await call('/api/admin/relance-un-an/envoyer', { method: 'POST', body: { mois: '2025-01', ids: ['c_alex'] } })).j;
    assert.equal(e1.envoyes, 1);
    ob = await outbox(); const mail = ob.find(x => x.payload.to[0].email === 'alex@exemple.fr').payload;
    assert.equal(mail.subject, 'Alexandra, un cadeau pour votre prochain anniversaire 🍾');
    const code = mail.htmlContent.match(/\/a\/(A[\w-]+)/)[1];
    assert.match((await store.get('clients/c_alex')).journal.at(-1).texte, /Un an après.*janvier 2025/);
    assert.equal((await call('/api/admin/relance-un-an/envoyer', { method: 'POST', body: { mois: '2025-01', ids: ['c_alex'] } })).j.envoyes, 0, 'pas deux fois');
    d = (await call('/api/admin/relance-un-an')).j;
    assert.equal(d.resume[0].envoyes, 1); assert.equal(d.resume[0].envoyables, 1);
    /* le lien : offre cadeau reprise sur le site */
    const rep = (await call('/api/paniers/reprise/' + code, { sansCookie: true })).j;
    assert.equal(rep.offre.type, 'cadeau'); assert.match(rep.offre.texte, /bouteille de champagne offerte pour toute commande à partir de 300 €/);
    /* demande ≥ 300 € : cadeau noté, aucun euro retiré ; ligne 🍾 à 0 € sur le devis */
    const c = await app.locals.catalogue.get();
    const p = c.produits.find(x => x.prixCents > 0 && x.statut !== 'masque' && !x.aCompleter && !(x.groupes || []).length && x.rubrique !== 'personnel' && x.rubrique !== 'lieux');
    const qte = Math.max(Math.ceil(40000 / p.prixCents), p.min || 1);
    const ligne = { key: p.slug, slug: p.slug, titre: p.titre, qte, min: p.min, unite: p.unite, prixCents: p.prixCents };
    const dem = await call('/api/demandes', { method: 'POST', sansCookie: true, body: { nom: 'Alexandra Martin', email: 'alex@exemple.fr', tel: '0612345678', evenement: 'Anniversaire', date: jour(40), invites: 30, cp: '91140', ville: 'Villebon-sur-Yvette', rgpd: 'on', lignes: [ligne], reprise: code } });
    assert.equal(dem.status, 200, JSON.stringify(dem.j));
    const dm = (await store.list('demandes')).map(x => x.data).find(x => x.contact?.email === 'alex@exemple.fr');
    assert.match(dm.cadeau.nom, /bouteille de champagne/); assert.equal(dm.relance.panierId, 'unan:c_alex');
    assert.ok(!(dm.promoMontants || []).some(x => x.id === 'relance'), 'pas de remise en euros');
    const lignes = DEV.lignesDepuisDemande(dm, c, c.reglages?.tarifs || {});
    const lc = lignes.find(l => l.cadeau); assert.ok(lc); assert.equal(lc.puCents, 0); assert.match(lc.designation, /🍾/);
    assert.equal((await call('/api/admin/relance-un-an')).j.stats.demandes, 1);
  } finally { srv.close(); }
});
