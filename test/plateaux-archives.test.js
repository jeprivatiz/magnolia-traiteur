'use strict';
/* sacs individuels (2026-12-08) : un prénom par plateau, obligatoire pour une commande de plateaux en ligne */
const sacs = b => b && b.plateaux && Array.isArray(b.lignes) && !b.sansSacs ? { ...b, lignes: b.lignes.map(l => l && !l.prenoms ? { ...l, prenoms: Array.from({ length: Math.max(0, Math.round(+l.qte || 0)) }, (_, i) => 'Invité ' + (i + 1)) } : l) } : b;
/* Plateaux repas › Commandes (Jean-Luc, 2026-12-05) : cases à cocher → archiver ; dans « Archivées », remettre ou supprimer définitivement.
   Un devis signé ou facturé n'est jamais effacé : il disparaît seulement des plateaux repas. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const PCMD = require('../server/plateaux-commandes');
const jourOuvre = n => { let t = Date.now(), k = 0; while (k < n) { t += 864e5; const j = new Date(t).getUTCDay(); if (j > 0 && j < 6) k++; } return new Date(t).toISOString().slice(0, 10); };

test('archiver, remettre, supprimer des commandes de plateaux', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const brevo = { live: false, async sendEmail() { return { test: true }; }, async sendSms() { return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body, anonyme } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', ...(anonyme ? {} : { cookie }) }, body: body ? JSON.stringify(sacs(body)) : undefined }); const sc = r.headers.get('set-cookie'); if (sc && !anonyme) cookie = sc.split(';')[0]; const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; };
  const store = app.locals.store;
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const c = await app.locals.catalogue.get();
    const p = c.produits.find(x => PCMD.estPlateau(x) && x.statut !== 'masque' && x.prixCents >= 2000 && !(x.groupes || []).some(g => !g.facultatif));
    const date = jourOuvre(4);
    const commander = (qte, nom) => call('/api/demandes', { method: 'POST', anonyme: true, body: { plateaux: true, nom, email: nom.toLowerCase() + '@example.test', tel: '0612345678', date, adresse: '1 rue de Paris', cp: '91140', ville: 'Villebon-sur-Yvette', km: 2, paiement: 'virement', cgv: true, rgpd: 'on', lignes: [{ slug: p.slug, qte }] } });
    assert.equal((await commander(10, 'Alpha')).status, 200);
    assert.equal((await commander(7, 'Bravo')).status, 200);
    let L = (await call('/api/admin/plateaux')).j;
    assert.equal(L.commandes.length, 2);
    assert.equal(L.parJour[date], 17);
    const [a, b] = L.commandes;
    /* la 2e repasse « pas encore signée » */
    const db = await store.get('devis/' + b.devisId); await store.set('devis/' + b.devisId, { ...db, statut: 'envoye' });
    const signee = [a, b].find(x => x.devisId !== b.devisId);

    assert.equal((await call('/api/admin/plateaux/archiver', { method: 'POST', body: { ids: [] } })).status, 400);
    const r1 = await call('/api/admin/plateaux/archiver', { method: 'POST', body: { ids: [a.devisId, b.devisId] } });
    assert.equal(r1.status, 200); assert.equal(r1.j.n, 2);
    L = (await call('/api/admin/plateaux')).j;
    assert.equal(L.commandes.length, 2); assert.ok(L.commandes.every(x => x.archive));
    assert.ok(!L.parJour[date], 'archivées : plus comptées dans la capacité');
    assert.equal(L.recap.length, 0, 'archivées : plus dans le récap');

    /* remettre puis réarchiver */
    assert.equal((await call('/api/admin/plateaux/archiver', { method: 'POST', body: { ids: [a.devisId], on: false } })).j.n, 1);
    L = (await call('/api/admin/plateaux')).j;
    assert.ok(!L.commandes.find(x => x.devisId === a.devisId).archive);
    assert.equal(L.parJour[date], 10);
    /* on ne supprime que des archivées */
    const r2 = await call('/api/admin/plateaux/supprimer', { method: 'POST', body: { ids: [a.devisId] } });
    assert.equal(r2.j.effaces + r2.j.gardes, 0);
    await call('/api/admin/plateaux/archiver', { method: 'POST', body: { ids: [a.devisId] } });

    const r3 = await call('/api/admin/plateaux/supprimer', { method: 'POST', body: { ids: [a.devisId, b.devisId] } });
    assert.equal(r3.status, 200); assert.equal(r3.j.effaces, 1); assert.equal(r3.j.gardes, 1);
    assert.equal(await store.get('devis/' + b.devisId), null, 'pas signé : effacé');
    assert.ok((await store.list('_corbeille')).some(x => x.data.path === 'devis/' + b.devisId), 'mis à la corbeille');
    const ds = await store.get('devis/' + signee.devisId);
    assert.equal(ds.statut, 'accepte'); assert.ok(ds.plateauxSupprime, 'signé : gardé, retiré des plateaux');
    L = (await call('/api/admin/plateaux')).j;
    assert.equal(L.commandes.length, 0);
  } finally { srv.close(); }
});
