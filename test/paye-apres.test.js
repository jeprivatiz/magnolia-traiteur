'use strict';
/* sacs individuels (2026-12-08) : un prénom par plateau, obligatoire pour une commande de plateaux en ligne */
const sacs = b => b && b.plateaux && Array.isArray(b.lignes) && !b.sansSacs ? { ...b, lignes: b.lignes.map(l => l && !l.prenoms ? { ...l, prenoms: Array.from({ length: Math.max(0, Math.round(+l.qte || 0)) }, (_, i) => 'Invité ' + (i + 1)) } : l) } : b;
/* Clients qui paient après la livraison (Jean-Luc, 2026-12-03) : une commande non payée reste dans les bons de commande,
   « 🧾 Il paie après la livraison » la marque « À régler après la livraison » (rien à encaisser, on livre normalement) ;
   la liste Prépa de commande affiche « ✅ Payé » ou « 🧾 À régler ». */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const jourOuvre = n => { let t = Date.now(), k = 0; while (k < n) { t += 864e5; const j = new Date(t).getUTCDay(); if (j > 0 && j < 6) k++; } return new Date(t).toISOString().slice(0, 10); };

test('commande non payée : « paie après la livraison » sur la liste, le bon et le SMS livreur ; Payé / À régler en Prépa', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const envois = [];
  const brevo = { live: false, async sendEmail(o) { envois.push({ k: 'email', ...o }); return { test: true }; }, async sendSms(o) { envois.push({ k: 'sms', ...o }); return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, error() {}, warn() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body, anonyme } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', ...(anonyme ? {} : { cookie }) }, body: body ? JSON.stringify(sacs(body)) : undefined }); const sc = r.headers.get('set-cookie'); if (sc && !anonyme) cookie = sc.split(';')[0]; const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const r = await call('/api/demandes', { method: 'POST', anonyme: true, body: { plateaux: true, nom: 'paul durand', societe: 'Durand SARL', email: 'paul@example.test', tel: '0612345678', date: jourOuvre(4), adresse: '1 rue A', cp: '91140', ville: 'Villebon-sur-Yvette', km: 2, paiement: 'virement', cgv: true, rgpd: 'on', lignes: [{ slug: 'plateau-repas-du-jour', qte: 10 }] } });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    let k = (await call('/api/admin/plateaux')).j.commandes.find(x => x.client.nom === 'Paul DURAND');
    assert.ok(k, 'la commande non payée est bien dans la liste'); assert.equal(k.etatPaiement, 'nonpaye');
    /* Prépa de commande : présente aussi, « À régler » */
    let p = (await call('/api/admin/prepa')).j.devis.find(d => d.devisId === k.devisId);
    assert.ok(p && p.confirme); assert.equal(p.paiement.paye, false); assert.equal(p.paiement.resteCents, k.ttcCents); assert.equal(p.paiement.etat, 'aucun'); assert.equal(p.plateaux, true); assert.equal(p.paiement.recuCents, 0);
    /* il paie après la livraison */
    assert.equal((await call(`/api/admin/plateaux/${k.devisId}/paye-apres`, { method: 'POST', body: { on: true } })).status, 200);
    k = (await call('/api/admin/plateaux')).j.commandes.find(x => x.devisId === k.devisId);
    assert.equal(k.etatPaiement, 'apres'); assert.ok(k.resteCents > 0);
    const bon = await fetch(base + `/api/admin/plateaux/${k.devisId}/bon?imprimer=0`, { headers: { cookie } });
    const html = await bon.text();
    assert.equal(bon.status, 200);
    assert.match(html, /Paiement après la livraison/); assert.match(html, /À régler après la livraison/); assert.doesNotMatch(html, /NON PAYÉE/);
    const lv = (await call('/api/admin/plateaux/livreurs', { method: 'PUT', body: { livreurs: [{ nom: 'Kevin Martin', tel: '0699999999', canaux: ['sms'] }] } })).j.livreurs[0];
    envois.length = 0;
    await call(`/api/admin/plateaux/${k.devisId}/livreur`, { method: 'POST', body: { livreurId: lv.id } });
    const sms = envois.find(e => e.to === '0699999999').content;
    assert.match(sms, /A regler apres la livraison/); assert.doesNotMatch(sms, /NE PAS LIVRER/);
    /* annuler → de nouveau non payée */
    await call(`/api/admin/plateaux/${k.devisId}/paye-apres`, { method: 'POST', body: { on: false } });
    assert.equal((await call('/api/admin/plateaux')).j.commandes.find(x => x.devisId === k.devisId).etatPaiement, 'nonpaye');
    /* réglé → Payé partout */
    await call(`/api/admin/plateaux/${k.devisId}/paye-apres`, { method: 'POST', body: { on: true } });
    /* acompte reçu → « Acompte reçu » + « Solde à devoir » (2026-12-08) */
    assert.equal((await call('/api/admin/actions/reglement-devis/' + k.devisId, { method: 'POST', body: { montantCents: 1000, moyen: 'Virement' } })).status, 200);
    p = (await call('/api/admin/prepa')).j.devis.find(d => d.devisId === k.devisId);
    assert.equal(p.paiement.etat, 'acompte'); assert.equal(p.paiement.recuCents, 1000); assert.equal(p.paiement.resteCents, k.ttcCents - 1000); assert.equal(p.paiement.apres, true);
    assert.equal((await call('/api/admin/actions/reglement-devis/' + k.devisId, { method: 'POST', body: { montantCents: k.ttcCents - 1000, moyen: 'Virement' } })).status, 200);
    assert.equal((await call('/api/admin/plateaux')).j.commandes.find(x => x.devisId === k.devisId).etatPaiement, 'paye');
    p = (await call('/api/admin/prepa')).j.devis.find(d => d.devisId === k.devisId);
    assert.equal(p.paiement.paye, true); assert.equal(p.paiement.etat, 'paye');
  } finally { srv.close(); }
});
