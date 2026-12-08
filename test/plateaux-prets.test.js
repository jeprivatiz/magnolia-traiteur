'use strict';
/* Mise à disposition de plateaux chez les restaurateurs (Jean-Luc, 2026-12-03) : dépôts, comptages, reprises,
   comparés aux plateaux qu'on leur fait remplir pour nos commandes validées. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const PPR = require('../server/plateaux-prets');
const PCMD = require('../server/plateaux-commandes');

test('état : dépôts − nos commandes = attendu, comptage → plateaux disparus, besoin pour les commandes à venir', () => {
  const part = { usage: { 500: 1, 750: 0, 1000: 0 }, prixBols: { 500: 400, 750: 0, 1000: 0 }, mouvements: [
    { id: 'a', type: 'livraison', date: '2026-12-01', nombre: 50, bols: { 500: 50, 750: 0, 1000: 0 }, livreur: 'Kevin' },
    { id: 'b', type: 'comptage', date: '2026-12-10', nombre: 20, bols: { 500: 20, 750: 0, 1000: 0 } },
    { id: 'z', type: 'livraison', date: '2026-11-20', nombre: 99 }, /* ancienne ligne en plateaux : gardée, pas comptée */
  ] };
  const cmd = (date, qte, slug = 'soleil', statut = 'accepte') => ({ devisId: 'd' + date + qte, numero: 'D-' + date, statut, date, client: { nom: 'X' }, plateaux: [{ slug, qte }] });
  const commandes = [
    cmd('2026-11-25', 30), /* avant le premier dépôt : pas comptée */
    cmd('2026-12-02', 10), cmd('2026-12-05', 12),
    cmd('2026-12-06', 99, 'autre'), /* plateau d'un autre restaurateur */
    cmd('2026-12-07', 40, 'soleil', 'envoye'), /* pas encore signée */
    cmd('2026-12-12', 5),
    cmd('2026-12-20', 30), /* à venir */
  ];
  const e = PPR.etat(part, commandes, { slugs: ['soleil'], aujourdhui: '2026-12-15' });
  assert.equal(e.deposes, 50); assert.equal(e.utilises, 27);
  assert.equal(e.dernierComptage.attendu, 28); assert.equal(e.dernierComptage.ecart, 8);
  assert.equal(e.disparus, 8); assert.equal(e.valeurDisparusCents, 3200);
  assert.equal(e.solde, 15); /* 20 comptés − 5 */
  assert.equal(e.statut, 'manque');
  assert.equal(e.aVenir, 30); assert.equal(e.manque, 15); assert.equal(e.manqueLe, '2026-12-20');
  assert.equal(e.anciens, 1); assert.ok(e.historique.some(l => l.id === 'z' && l.ancien));
  /* par défaut, un plateau = 2 bols de 500 ml + 1 bol de 750 ml ; écart par contenance */
  const e2 = PPR.etat({ mouvements: [
    { type: 'livraison', date: '2026-12-01', nombre: 300, bols: { 500: 200, 750: 100, 1000: 0 } },
    { type: 'comptage', date: '2026-12-10', nombre: 150, bols: { 500: 90, 750: 60, 1000: 0 } },
  ] }, [cmd('2026-12-02', 40)], { slugs: ['soleil'], aujourdhui: '2026-12-15' });
  assert.deepEqual(e2.dernierComptage.attendus, { 500: 120, 750: 60, 1000: 0 });
  assert.deepEqual(e2.dernierComptage.ecarts, { 500: 30, 750: 0, 1000: 0 });
  assert.equal(e2.disparus, 30); assert.equal(e2.valeurDisparusCents, 30 * 25); assert.equal(e2.statut, 'manque');
  /* sans comptage → à vérifier ; trop de commandes → négatif */
  assert.equal(PPR.etat({ usage: part.usage, mouvements: [part.mouvements[0]] }, commandes, { slugs: ['soleil'], aujourdhui: '2026-12-15' }).statut, 'verifier');
  assert.equal(PPR.etat({ mouvements: [{ type: 'livraison', date: '2026-12-01', nombre: 5, bols: { 500: 5, 750: 5, 1000: 0 } }] }, commandes, { slugs: ['soleil'], aujourdhui: '2026-12-15' }).statut, 'negatif');
  assert.equal(PPR.etat({ mouvements: [] }, commandes, { slugs: ['soleil'] }).statut, 'vide');
  /* saisie */
  assert.ok(PPR.nettoyerMouvement({ type: 'livraison', date: '2026-12-01', nombre: 0 }).erreur);
  assert.ok(PPR.nettoyerMouvement({ type: 'livraison', date: '2030-01-01', nombre: 5 }, { aujourdhui: '2026-12-15' }).erreur);
  assert.equal(PPR.nettoyerMouvement({ type: 'comptage', date: '2026-12-01', bols: {} }).nombre, 0);
  assert.deepEqual(PPR.nettoyerMouvement({ type: 'livraison', date: '2026-12-01', bols: { 500: '200', 750: 100 } }).bols, { 500: 200, 750: 100, 1000: 0 });
  assert.equal(PPR.nettoyerMouvement({ type: 'livraison', date: '2026-12-01', nombre: 5 }, { ancien: true }).nombre, 5);
});

test('back-office : restaurateur, dépôt avec livreur, commande validée déduite, comptage', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const envois = [];
  const brevo = { live: false, async sendEmail() { return { test: true }; }, async sendSms(o) { envois.push(o); return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, error() {}, warn() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body, anonyme } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', ...(anonyme ? {} : { cookie }) }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc && !anonyme) cookie = sc.split(';')[0]; const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; };
  const store = app.locals.store;
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const c = await app.locals.catalogue.get();
    const p = c.produits.find(x => PCMD.estPlateau(x) && x.statut !== 'masque' && !(x.groupes || []).some(g => !g.facultatif));
    let D = (await call('/api/admin/plateaux/prets')).j;
    assert.deepEqual(D.partenaires, []); assert.ok(D.plateaux.some(x => x.slug === p.slug));
    const cr = await call('/api/admin/plateaux/prets', { method: 'POST', body: { nom: 'Restaurant Essai', plateaux: [p.slug] } });
    assert.equal(cr.status, 200); const id = cr.j.partenaire.id;
    assert.equal((await call('/api/admin/plateaux/prets', { method: 'POST', body: { nom: 'restaurant essai' } })).status, 400);
    const auj = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
    const hier = new Date(Date.now() - 3 * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
    assert.equal((await call(`/api/admin/plateaux/prets/${id}/mouvements`, { method: 'POST', body: { type: 'livraison', date: hier, bols: {} } })).status, 400);
    /* SMS automatique au restaurateur : il faut son portable */
    await store.set('plateauxLivreurs/liste', { livreurs: [{ id: 'l1', nom: 'Kevin MARTIN', tel: '0699999999', canaux: ['sms'], actif: true }] });
    assert.equal((await call('/api/admin/plateaux/prets', { method: 'POST', body: { id, tel: '0611223344', usage: { 500: 1, 750: 0, 1000: 0 } } })).status, 200);
    envois.length = 0;
    const mv = await call(`/api/admin/plateaux/prets/${id}/mouvements`, { method: 'POST', body: { type: 'livraison', date: hier, bols: { 500: 40 }, livreur: 'Kevin MARTIN', sms: true } });
    assert.equal(mv.status, 200, JSON.stringify(mv.j));
    assert.ok(mv.j.sms.echange.ok);
    const sms = envois.find(e => e.to === '0611223344');
    assert.match(sms.content, /vous avez reçu 40 bols kraft vides \(40 × 500 ml\), livrés par Kevin MARTIN \(0699999999\)/);
    assert.match(sms.content, /Vous devez en avoir 40 en stock/); assert.match(sms.content, /magnoliatraiteur\.fr/);
    /* case décochée : pas de SMS */
    envois.length = 0;
    const mv2 = await call(`/api/admin/plateaux/prets/${id}/mouvements`, { method: 'POST', body: { type: 'reprise', date: hier, bols: { 500: 1 }, sms: false } });
    assert.equal(envois.length, 0); assert.equal(mv2.j.sms, null);
    /* renvoyer le SMS d'une ligne */
    assert.equal((await call(`/api/admin/plateaux/prets/${id}/mouvements/${mv2.j.mouvement.id}/sms`, { method: 'POST' })).status, 200);
    assert.match(envois[0].content, /nous avons repris 1 bol kraft vides \(1 × 500 ml\)/);
    assert.equal((await call(`/api/admin/plateaux/prets/${id}/mouvements/${mv2.j.mouvement.id}`, { method: 'DELETE' })).status, 200);
    assert.equal((await store.get('plateauxPrets/' + id)).echanges.length, 2);
    /* une commande validée de ce plateau, livrée aujourd'hui (posée directement en base) */
    await store.set('devis/dv-essai', { id: 'dv-essai', numero: 'D-ESSAI', statut: 'accepte', accordManuel: { at: new Date().toISOString() }, evenement: { date: auj }, clientNom: 'Client Test', lignes: [{ produit: p.slug, designation: p.titre, qte: 12, puCents: p.prixCents || 1990 }] });
    await call(`/api/admin/plateaux/prets/${id}/mouvements`, { method: 'POST', body: { type: 'comptage', date: auj, bols: { 500: 25 }, livreur: 'Romain' } });
    D = (await call('/api/admin/plateaux/prets')).j;
    const e = D.partenaires[0].etat;
    assert.equal(e.deposes, 40); assert.equal(e.utilises, 12);
    assert.equal(e.dernierComptage.attendu, 28); assert.equal(e.dernierComptage.ecart, 3); assert.equal(e.statut, 'manque');
    assert.equal(e.historique.find(l => l.type === 'livraison').livreur, 'Kevin MARTIN');
    assert.ok(e.historique.some(l => l.type === 'commande' && l.devisId === 'dv-essai'));
    /* effacer la ligne de comptage, puis le restaurateur */
    const cpt = D.partenaires[0].mouvements.find(m => m.type === 'comptage');
    assert.equal((await call(`/api/admin/plateaux/prets/${id}/mouvements/${cpt.id}`, { method: 'DELETE' })).status, 200);
    assert.equal((await call('/api/admin/plateaux/prets')).j.partenaires[0].etat.solde, 28);
    /* plusieurs d'un coup ; doublon de nom refusé aussi en renommant */
    const id2 = (await call('/api/admin/plateaux/prets', { method: 'POST', body: { nom: 'Autre Resto' } })).j.partenaire.id;
    assert.equal((await call('/api/admin/plateaux/prets', { method: 'POST', body: { id: id2, nom: 'RESTAURANT ESSAI' } })).status, 400);
    const ret = await call('/api/admin/plateaux/prets/retirer', { method: 'POST', body: { ids: [id, id2, 'inconnu'] } });
    assert.equal(ret.j.retires, 2);
    assert.deepEqual((await call('/api/admin/plateaux/prets')).j.partenaires, []);
  } finally { srv.close(); }
});

test('corriger une ligne : 10 livrés notés, en fait 5 → stock recalculé, trace avant/après, SMS rectificatif', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const envois = [];
  const brevo = { live: false, async sendEmail() { return { test: true }; }, async sendSms(o) { envois.push(o); return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, error() {}, warn() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const id = (await call('/api/admin/plateaux/prets', { method: 'POST', body: { nom: 'Resto Correction', tel: '0611223344' } })).j.partenaire.id;
    const auj = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
    const mid = (await call(`/api/admin/plateaux/prets/${id}/mouvements`, { method: 'POST', body: { type: 'livraison', date: auj, bols: { 500: 10 }, livreur: 'Kevin', sms: false } })).j.mouvement.id;
    assert.equal((await call(`/api/admin/plateaux/prets/${id}/mouvements/${mid}`, { method: 'PUT', body: { bols: { 500: 10 }, date: auj, livreur: 'Kevin' } })).status, 400);
    const r = await call(`/api/admin/plateaux/prets/${id}/mouvements/${mid}`, { method: 'PUT', body: { bols: { 500: 5 }, date: auj, livreur: 'Kevin', motif: 'erreur de saisie', sms: true } });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    const c = r.j.mouvement.corrections[0];
    assert.deepEqual(c.avant, { nombre: 10, bols: { 500: 10, 750: 0, 1000: 0 } }); assert.deepEqual(c.apres, { nombre: 5, bols: { 500: 5, 750: 0, 1000: 0 } }); assert.equal(c.motif, 'erreur de saisie'); assert.ok(c.par);
    assert.match(envois[0].content, /CORRECTION : .*vous avez reçu 5 bols kraft vides \(5 × 500 ml\) \(et non 10\).*en avoir 5 en stock/);
    const p = (await call('/api/admin/plateaux/prets')).j.partenaires[0];
    assert.equal(p.etat.deposes, 5); assert.equal(p.etat.solde, 5);
    assert.equal(p.etat.historique[0].corrections.length, 1);
  } finally { srv.close(); }
});

test('dictée : « Au Grand Large, le 3 décembre, 4 plateaux déposés par Liam Bernard » → formulaire pré-rempli', () => {
  const parts = [{ id: 'a', nom: 'Au Grand Large' }, { id: 'b', nom: 'Saveurs de Canton' }], livreurs = ['Liam BERNARD', 'Kevin MARTIN'];
  const lire = t => PPR.analyserDictee(t, { partenaires: parts, livreurs, aujourdhui: '2026-12-03' });
  assert.deepEqual({ ...lire('Au Grand Large, le 3 décembre, 4 plateaux déposés par Liam Bernard'), texte: '' }, { texte: '', partenaireId: 'a', type: 'livraison', date: '2026-12-03', nombre: 4, bols: null, livreur: 'Liam BERNARD' });
  const b = lire('Au Grand Large, le 3 décembre, 200 bols de 500, 100 de 750 et 50 de 1 litre déposés par Liam Bernard');
  assert.deepEqual(b.bols, { 500: 200, 750: 100, 1000: 50 }); assert.equal(b.nombre, 350); assert.equal(b.date, '2026-12-03'); assert.equal(b.partenaireId, 'a');
  const x = lire('Saveurs de Canton hier vingt-cinq plateaux comptés par Kevin');
  assert.equal(x.partenaireId, 'b'); assert.equal(x.type, 'comptage'); assert.equal(x.date, '2026-12-02'); assert.equal(x.nombre, 25); assert.equal(x.livreur, 'Kevin MARTIN');
  assert.equal(lire('le 30 décembre 10 plateaux grand large').date, '2025-12-30');
  const y = lire('10 plateaux déposés');
  assert.equal(y.partenaireId, ''); assert.equal(y.livreur, '');
});
