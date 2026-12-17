'use strict';
/* Offre promo (Jean-Luc, 2026-11-29) : créée dans CRM > Offre promo, remise appliquée toute seule à la demande du site
   puis sur le devis (prix barré + remise de ligne), pop-up servi au site dans window.MG.promos. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const PROMOS = require('../server/promos');
const { totaux } = require('../server/devis');

test('calcul : meilleure remise en %, minimum de commande, montant offert, personnel jamais remisé en « tout le site »', () => {
  const prods = [{ slug: 'a', rubrique: 'cocktails', prixCents: 1000, tva: 10 }, { slug: 'b', rubrique: 'saveurs-du-monde', sous: 'buffet-antillais', prixCents: 2000, tva: 10 }, { slug: 's', rubrique: 'personnel', prixCents: 4188 }];
  const c = { produits: prods, bySlug: new Map(prods.map(p => [p.slug, p])), rubriques: [{ slug: 'saveurs-du-monde', nom: 'Saveurs du monde', sous: [{ slug: 'buffet-antillais', nom: 'Buffet antillais' }] }] };
  const tout = { id: 't', type: 'pct', valeur: 10, portee: 'tout', cibles: [] };
  const anti = { id: 'x', type: 'pct', valeur: 15, portee: 'specialites', cibles: ['buffet-antillais'] };
  const L = [{ slug: 'a', qte: 10, prixCents: 1000 }, { slug: 'b', qte: 20, prixCents: 2000 }, { slug: 's', qte: 4, prixCents: 4188 }];
  const r = PROMOS.calculer(L, [tout, anti], c);
  /* PROMOTIONS NON CUMULABLES (Jean-Luc 2026-12-17) : une seule offre par commande, la plus avantageuse :
     −15 % antillais = 60 € > −10 % partout = 10 + 40 = 50 € → seulement l'offre antillaise */
  assert.equal(r.lignes[0], null, 'pas de 2e offre sur les cocktails');
  assert.equal(r.lignes[1].remiseCents, 6000); assert.equal(r.lignes[1].pct, 15, 'la plus avantageuse');
  assert.equal(r.totalCents, 6000);
  const r2 = PROMOS.calculer(L, [tout, { ...anti, valeur: 11 }], c);
  assert.equal(r2.lignes[0].pct, 10); assert.equal(r2.lignes[1].pct, 10, '−10 % partout (50 €) > −11 % antillais (44 €) : jamais 10 + 11');
  const r3 = PROMOS.calculer(L, [tout, { id: 'e', type: 'eur', valeur: 2000, portee: 'tout', cibles: [] }], c);
  assert.equal(r3.totalCents, 5000); assert.deepEqual(r3.montants, [], 'pas de 20 € en plus des 10 %');
  assert.equal(PROMOS.meilleureOffre(5000, { type: 'pct', cents: 6000 }), 'perso');
  assert.equal(PROMOS.meilleureOffre(5000, { type: 'pct', cents: 4000 }), 'promo');
  assert.equal(PROMOS.meilleureOffre(5000, { type: 'cadeau', cents: 0 }), 'promo');
  assert.equal(PROMOS.meilleureOffre(0, { type: 'livraison', cents: 3000 }), 'perso');
  assert.equal(r.lignes[2], null, 'personnel non remisé');
  assert.equal(PROMOS.calculer(L, [{ ...anti, minCents: 50000 }], c).totalCents, 0, 'minimum non atteint');
  const m = PROMOS.calculer(L, [{ id: 'e', type: 'eur', valeur: 2000, portee: 'tout', cibles: [], minCents: 30000 }], c);
  assert.deepEqual(m.montants.map(x => x.cents), [2000]);
  assert.match(PROMOS.textes(anti, c).titre, /−15 % sur le buffet antillais/);
  assert.match(PROMOS.textes({ ...anti, fin: '2026-12-11' }, c).texte, /vendredi 11 décembre/);
  assert.equal(PROMOS.lien(anti, c), '/saveurs-du-monde/buffet-antillais');
  /* photo du pop-up : vraie photo validée de la rubrique (vignette), jamais d'abord la photo d'une fiche (Jean-Luc, 2026-11-30) */
  const c2 = { ...c, rubriques: [...c.rubriques, { slug: 'cocktails', photoAccueil: 'https://images.pexels.com/photos/34279947/x.jpeg', photo: '/site/c/brouillon-ia.webp' }], reglages: { bandeaux: { boutique: { photo: '/b.jpg' } } } };
  assert.equal(PROMOS.photoDe({ portee: 'rubriques', cibles: ['cocktails'] }, [{ photos: [{ src: '/site/c/brouillon-ia.webp' }] }], c2), 'https://images.pexels.com/photos/34279947/x.jpeg');
  assert.equal(PROMOS.photoDe({ portee: 'tout' }, [{ photos: [{ src: '/site/c/brouillon-ia.webp' }] }], c2), '/b.jpg');
  assert.equal(PROMOS.photoDe({ portee: 'tout', photo: '/choisie.jpg' }, [], c2), '/choisie.jpg');
});

test('offre créée au back-office : pop-up sur le site, remise sur la demande et le devis', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' };
  const log = { log() {}, warn() {}, error() {}, info() {} };
  const { createApp } = require('../server/index');
  const app = await createApp({ env, noTimers: true, log });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => ({})), r }; };
  const store = app.locals.store;
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const c = await app.locals.catalogue.get();
    const p = c.produits.find(x => x.prixCents > 0 && x.statut !== 'masque' && !x.aCompleter && !(x.groupes || []).length && x.rubrique !== 'personnel');
    const auj = PROMOS.jourParis(), fin = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
    /* activer sans dates : refusé */
    assert.equal((await call('/api/admin/promos', { method: 'POST', body: { type: 'pct', valeur: '10', portee: 'rubriques', cibles: [p.rubrique], statut: 'active' } })).status, 400);
    const cr = await call('/api/admin/promos', { method: 'POST', body: { type: 'pct', valeur: '10', portee: 'rubriques', cibles: [p.rubrique], debut: auj, fin, statut: 'active' } });
    assert.equal(cr.status, 200);
    const liste = (await call('/api/admin/promos')).j;
    assert.equal(liste.promos[0].etat, 'en-cours'); assert.ok(liste.promos[0].infos.nbProduits > 0);
    /* le site reçoit l'offre (pop-up) */
    const html = await (await fetch(base + '/')).text();
    const mg = JSON.parse(html.match(/window\.MG=(\{.*?\});<\/script>/)[1]);
    assert.equal(mg.promos.length, 1); assert.ok(mg.promos[0].slugs.includes(p.slug)); assert.match(mg.promos[0].titre, /^−10 %/);
    assert.deepEqual({ ...mg.promos[0].reglage, pages: null }, { parVisite: 1, max: 3, repos: 3, delai: 10, accueil: true, pages: null }, 'réglages conseillés par défaut');
    /* pop-up limité aux pages des prestations en promo */
    await call('/api/admin/promos', { method: 'POST', body: { id: cr.j.id, type: 'pct', valeur: '10', portee: 'rubriques', cibles: [p.rubrique], debut: auj, fin, statut: 'active', pages: 'concernees', parVisite: '2', maxAffichages: '0', reposJours: '7' } });
    const g = JSON.parse((await (await fetch(base + '/')).text()).match(/window\.MG=(\{.*?\});<\/script>/)[1]).promos[0].reglage;
    assert.ok(g.pages.includes('/' + p.rubrique + '/' + p.slug) && g.pages.includes('/' + p.rubrique)); assert.equal(g.accueil, false); assert.equal(g.parVisite, 2); assert.equal(g.max, 0); assert.equal(g.repos, 7);
    /* demande du site : remise appliquée et figée, puis devis avec prix barré */
    const qte = Math.max(40, p.min || 1);
    const d = await call('/api/demandes', { method: 'POST', body: { nom: 'Alice Promo', email: 'alice@example.test', tel: '06 12 34 56 78', evenement: 'Anniversaire', date: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10), invites: 40, cp: '91140', ville: 'Villebon-sur-Yvette', km: 24, lignes: [{ slug: p.slug, qte }] } });
    assert.equal(d.status, 200);
    const dem = (await store.list('demandes')).map(x => x.data).find(x => x.contact.nom.startsWith('Alice'));
    const att = Math.round(p.prixCents * 0.9) * qte;
    assert.equal(dem.lignes[0].promo.pct, 10); assert.equal(dem.lignes[0].totalCents, att);
    const dv = (await store.list('devis')).map(x => x.data).find(x => x.demandeId === dem.id);
    assert.ok(dv, 'devis créé');
    const l = dv.lignes.find(x => x.produit === p.slug);
    assert.equal(l.puBaseCents, p.prixCents); assert.equal(l.remisePct, 10); assert.ok(l.promo);
    assert.equal(totaux({ lignes: [l] }).ttcCents, att);
    /* page du devis : la remise est visible */
    assert.match(await (await fetch(base + '/devis/' + dv.token)).text(), /Offre promo −10 %/);
    /* arrêtée : plus sur le site */
    await call('/api/admin/promos', { method: 'POST', body: { ...liste.promos[0], valeur: '10', statut: 'brouillon' } });
    const html2 = await (await fetch(base + '/')).text();
    assert.equal(JSON.parse(html2.match(/window\.MG=(\{.*?\});<\/script>/)[1]).promos.length, 0);
    assert.equal((await call('/api/admin/promos')).j.promos[0].usage.demandes, 1);
  } finally { srv.close(); }
});
