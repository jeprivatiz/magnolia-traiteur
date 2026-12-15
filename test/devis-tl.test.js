'use strict';
/* Pastille T / L / T + L des devis + écran « Estimation Romain » (Jean-Luc, 2026-12-15) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const MS = require('../public/js/devis-sections.js');

test('typeDevis : traiteur seul, lieu seul, les deux', () => {
  const cat = { buf: { rubrique: 'cocktails-buffets' }, vin: { rubrique: 'boissons', rangement: 'vins-rouges' }, pers: { rubrique: 'personnel' }, table: { rubrique: 'mobilier-a-la-location' } };
  const tr = s => cat[s], lieux = [{ nom: 'Le Loft de Tito' }];
  const t = (lignes, evenement) => MS.typeDevis({ lignes, evenement }, tr, lieux);
  assert.equal(t([{ produit: 'buf' }]), 'T');
  assert.equal(t([{ produit: 'vin' }]), 'T', 'boissons = traiteur');
  assert.equal(t([{ produit: 'lieu-loft' }]), 'L');
  assert.equal(t([{ produit: 'lieu-loft' }, { produit: 'buf' }]), 'TL');
  assert.equal(t([{ produit: 'pers', personnel: true }]), 'T', 'personnel seul = prestation Magnolia');
  assert.equal(t([{ produit: 'lieu-loft' }, { produit: 'table' }, { designation: 'Livraison', livraison: true }]), 'L', 'options d’un lieu seul');
  assert.equal(t([{ designation: 'Privatisation de la péniche' }]), 'L');
  assert.equal(t([{ designation: 'Location du Loft de Tito' }, { designation: 'Cocktail dînatoire 20 pièces' }]), 'TL', 'lignes libres');
  assert.equal(t([{ produit: 'buf' }], { lieu: 'Loft de Tito, Paris 11e' }), 'TL', 'lieu de l’événement = un de nos lieux');
  assert.equal(t([{ produit: 'buf' }], { lieu: 'Salle des fêtes de Massy' }), 'T');
  assert.equal(t([{ type: 'titre', designation: 'Buffet & cocktail' }]), '', 'devis vide');
});

test('API : tl sur les devis, estimation des primes par date de signature', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' };
  const { createApp } = require('../server/index');
  const app = await createApp({ env, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port;
  const session = () => { let cookie = ''; return async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => ({})) }; }; };
  const chef = session(), romain = session();
  try {
    await chef('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    await chef('/api/admin/actions/equipe', { method: 'POST', body: { nom: 'romain goujon', email: 'romain@magnolia.test', password: 'provisoire-123', droits: {} } });
    await romain('/api/auth/login', { method: 'POST', body: { email: 'romain@magnolia.test', password: 'provisoire-123' } });
    const prods = (await chef('/api/admin/produits')).j, lieux = (await chef('/api/admin/lieux')).j;
    const buf = prods.find(p => p.rubrique === 'cocktails-buffets' && p.prixCents > 0), lieu = lieux[0];
    assert.ok(buf && lieu, 'catalogue de départ');
    const ligneB = { produit: buf.slug, designation: buf.titre, qte: 10, puCents: 1000, tva: 10 };
    const ligneL = { produit: 'lieu-' + lieu.slug, designation: lieu.nom, qte: 1, puCents: 50000, tva: 20 };
    const romainC = { nom: 'Romain GOUJON' }, liam = { nom: 'Liam BERNARD' };
    const mk = async (id, lignes, x) => assert.equal((await chef('/api/admin/devis/' + id, { method: 'PUT', body: { numero: id.toUpperCase(), clientNom: 'Client ' + id, lignes, ...x } })).status, 200);
    await mk('v1', [ligneB], { statut: 'accepte', commercial: romainC, signature: { at: '2026-11-03T10:00:00Z', nom: 'x' }, evenement: { date: '2027-03-01' } });
    await mk('v2', [ligneL], { statut: 'accepte', commercial: romainC, accordManuel: { at: '2026-11-20T10:00:00Z' }, evenement: { date: '2026-10-01' } });
    await mk('v3', [ligneL, ligneB], { statut: 'accepte', commercial: romainC, signature: { at: '2026-11-30T23:30:00Z' } }); /* 30/11 23 h 30 UTC = 1er décembre 0 h 30 à Paris */
    await mk('v4', [ligneB], { statut: 'envoye', commercial: romainC });
    await mk('v5', [ligneL, ligneB], { statut: 'accepte', commercial: liam, signature: { at: '2026-11-10T10:00:00Z' } });

    const dv = (await chef('/api/admin/devis')).j;
    assert.deepEqual(Object.fromEntries(dv.map(v => [v.id, v.tl])), { v1: 'T', v2: 'L', v3: 'TL', v4: 'T', v5: 'TL' });

    assert.equal((await romain('/api/admin/actions/estimation-com')).status, 403, 'réservé à l’administrateur');
    const e = (await chef('/api/admin/actions/estimation-com?du=2026-11-01&au=2026-11-30')).j;
    assert.match(e.com, /romain/i, 'Romain par défaut');
    assert.deepEqual(e.lignes.map(x => x.id), ['v1', 'v2'], 'signés en novembre (heure de Paris), pas la date de l’événement ; envoyé non signé exclu ; autre commercial exclu');
    assert.equal(e.totaux.T, 1); assert.equal(e.totaux.L, 1); assert.equal(e.totaux.TL, 0); assert.equal(e.totaux.primeCents, 1000);
    const d = (await chef('/api/admin/actions/estimation-com?du=2026-12-01&au=2026-12-31&com=' + encodeURIComponent(e.com))).j;
    assert.deepEqual(d.lignes.map(x => [x.id, x.tl, x.primeCents]), [['v3', 'TL', 1000]]);
    const tous = (await chef('/api/admin/actions/estimation-com?du=2026-11-01&au=2026-12-31&com=*')).j;
    assert.equal(tous.lignes.length, 4);

    assert.equal((await chef('/api/admin/actions/estimation-com/bareme', { method: 'PUT', body: { T: '6,50', L: 5, TL: 12 } })).status, 200);
    const e2 = (await chef('/api/admin/actions/estimation-com?du=2026-11-01&au=2026-11-30')).j;
    assert.equal(e2.totaux.primeCents, 1150);
  } finally { srv.close(); }
});
