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
  const part = { prixCents: 400, mouvements: [
    { id: 'a', type: 'livraison', date: '2026-12-01', nombre: 50, livreur: 'Kevin' },
    { id: 'b', type: 'comptage', date: '2026-12-10', nombre: 20 },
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
  /* sans comptage → à vérifier ; trop de commandes → négatif */
  assert.equal(PPR.etat({ mouvements: [part.mouvements[0]] }, commandes, { slugs: ['soleil'], aujourdhui: '2026-12-15' }).statut, 'verifier');
  assert.equal(PPR.etat({ mouvements: [{ type: 'livraison', date: '2026-12-01', nombre: 5 }] }, commandes, { slugs: ['soleil'], aujourdhui: '2026-12-15' }).statut, 'negatif');
  assert.equal(PPR.etat({ mouvements: [] }, commandes, { slugs: ['soleil'] }).statut, 'vide');
  /* saisie */
  assert.ok(PPR.nettoyerMouvement({ type: 'livraison', date: '2026-12-01', nombre: 0 }).erreur);
  assert.ok(PPR.nettoyerMouvement({ type: 'livraison', date: '2030-01-01', nombre: 5 }, { aujourdhui: '2026-12-15' }).erreur);
  assert.equal(PPR.nettoyerMouvement({ type: 'comptage', date: '2026-12-01', nombre: 0 }).nombre, 0);
});

test('back-office : restaurateur, dépôt avec livreur, commande validée déduite, comptage', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const brevo = { live: false, async sendEmail() { return { test: true }; }, async sendSms() { return { test: true }; } };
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
    assert.equal((await call(`/api/admin/plateaux/prets/${id}/mouvements`, { method: 'POST', body: { type: 'livraison', date: hier, nombre: '' } })).status, 400);
    const mv = await call(`/api/admin/plateaux/prets/${id}/mouvements`, { method: 'POST', body: { type: 'livraison', date: hier, nombre: 40, livreur: 'Kevin MARTIN' } });
    assert.equal(mv.status, 200, JSON.stringify(mv.j));
    /* une commande validée de ce plateau, livrée aujourd'hui (posée directement en base) */
    await store.set('devis/dv-essai', { id: 'dv-essai', numero: 'D-ESSAI', statut: 'accepte', accordManuel: { at: new Date().toISOString() }, evenement: { date: auj }, clientNom: 'Client Test', lignes: [{ produit: p.slug, designation: p.titre, qte: 12, puCents: p.prixCents || 1990 }] });
    await call(`/api/admin/plateaux/prets/${id}/mouvements`, { method: 'POST', body: { type: 'comptage', date: auj, nombre: 25, livreur: 'Romain' } });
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
    assert.equal((await call(`/api/admin/plateaux/prets/${id}`, { method: 'DELETE' })).status, 200);
    assert.deepEqual((await call('/api/admin/plateaux/prets')).j.partenaires, []);
  } finally { srv.close(); }
});
