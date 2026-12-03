'use strict';
/* Fiches techniques des plateaux repas (Jean-Luc, 2026-12-02) : pré-remplies d'après la composition, enregistrées à part,
   coûts et marges calculés, document A4 interne ; rien sur le site public. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const FT = require('../server/fiches-techniques');

test('calculs : coût matière, choix le plus cher compté, prix de revient et marges', () => {
  const f = { elements: [
    { titre: 'Plat (au choix)', nom: 'Colombo de poulet', ingredients: [{ nom: 'Poulet', qte: 150, unite: 'g', prixCents: 800 }, { nom: 'Riz', qte: 0.1, unite: 'kg', prixCents: 200 }] },
    { titre: 'Plat (au choix)', nom: 'Rougail', ingredients: [{ nom: 'Saucisse', qte: 2, unite: 'pièce', prixCents: 90 }] },
    { titre: 'Boisson', nom: 'Canette', ingredients: [{ nom: 'Coca', qte: 33, unite: 'cl', prixCents: 150 }, { nom: 'Inconnu', qte: null, unite: 'g', prixCents: null }] },
  ], emballageCents: 120, moMinutes: 6, tauxHoraireCents: 2000 };
  const C = FT.calculs(f, { prixCents: 1990, coutCents: 880, tva: 10 });
  assert.equal(FT.coutIngredient(f.elements[0].ingredients[0]), 120); /* 150 g à 8 €/kg */
  assert.equal(C.elements[0].cout, 140);
  assert.equal(C.elements[1].cout, 180);
  assert.equal(C.elements[1].compte, true); assert.equal(C.elements[0].compte, false);
  assert.equal(C.matiere, 180 + 50); /* rougail (le plus cher) + 33 cl à 1,50 €/l */
  assert.equal(C.manquants, 1);
  assert.equal(C.revient, 230 + 120 + 200);
  assert.equal(C.venteHt, 1809);
  assert.equal(C.margeRevient.euros, 1809 - 550);
  assert.equal(C.achatHt, 800);
});

test('fiche technique : pré-remplie, enregistrée, document A4, rien côté site', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, j };
  };
  try {
    assert.equal((await call('/api/admin/fiches-techniques')).status, 401);
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    const L = (await call('/api/admin/fiches-techniques')).j.plateaux;
    assert.ok(L.length >= 5);
    assert.ok(L.every(x => !/glaçon|brouilly|sac/i.test(x.titre)), 'seulement les plateaux');
    const antillais = L.find(x => /soleil des îles à composer/i.test(x.titre)); /* l'ancien plateau à composer, masqué mais gardé (2026-12-03) */
    { const n = L.find(x => /case créole/i.test(x.titre)); assert.ok(n && n.estimee, 'fiche technique du plateau Case créole'); }
    /* estimation Île-de-France posée au démarrage */
    const est = (await call('/api/admin/fiches-techniques/' + antillais.id)).j;
    assert.equal(est.fiche.prerempli, false);
    assert.match(est.fiche.estimee, /estimés/);
    assert.equal(est.calculs.manquants, 0);
    assert.equal(antillais.estimee, true);
    /* « Repartir de la composition » : pré-remplissage sans grammages ni prix */
    const r = (await call('/api/admin/fiches-techniques/' + antillais.id + '?composition=1')).j;
    assert.equal(r.fiche.prerempli, true);
    const accras = r.fiche.elements.find(e => /accras/i.test(e.nom));
    assert.equal(accras.titre, 'Entrée (au choix)');
    assert.deepEqual([accras.ingredients[0].qte, accras.ingredients[0].unite], [4, 'pièce']);
    assert.ok(r.fiche.elements.every(e => e.grammes == null), 'grammages inconnus laissés vides');
    /* enregistrement */
    const f = { ...r.fiche, elements: r.fiche.elements.map((e, i) => i === 0 ? { ...e, grammes: 120, preparation: 'Frire 3 min à 175 °C.', ingredients: [{ nom: 'Accras de morue', qte: 4, unite: 'pièce', prixCents: 35 }] } : e), emballageCents: 95 };
    const s = await call('/api/admin/fiches-techniques/' + antillais.id, { method: 'PUT', body: f });
    assert.equal(s.status, 200);
    const r2 = (await call('/api/admin/fiches-techniques/' + antillais.id)).j;
    assert.equal(r2.fiche.prerempli, false);
    assert.equal(r2.fiche.elements[0].grammes, 120);
    assert.equal(r2.fiche.emballageCents, 95);
    /* la fiche produit enregistrée ensuite n'efface pas la fiche technique */
    const p = (await call('/api/admin/produits/' + antillais.id)).j;
    assert.equal((await call('/api/admin/produits/' + antillais.id, { method: 'PUT', body: p })).status, 200);
    assert.equal((await call('/api/admin/fiches-techniques/' + antillais.id)).j.fiche.emballageCents, 95);
    /* document A4 */
    const doc = await call('/api/admin/fiches-techniques/' + antillais.id + '/document');
    assert.equal(doc.status, 200);
    assert.match(doc.j, /Fiche technique · coûts/);
    assert.match(doc.j, /Fiche cuisine · préparation/);
    assert.match(doc.j, /Frire 3 min à 175 °C\./);
    assert.match(doc.j, /Prix de revient/);
    assert.match(doc.j, /Poids total du plateau/);
    assert.match(doc.j, /class="pg"/);
    /* cahier : toutes les fiches à la suite, avec ou sans les prix ; bascule entre les deux */
    const cah = await call('/api/admin/fiches-techniques/cahier');
    assert.equal(cah.status, 200);
    assert.ok((cah.j.match(/Fiche technique · coûts/g) || []).length >= 10);
    assert.match(cah.j, /Cahier cuisine \(sans prix\)/);
    const cahC = await call('/api/admin/fiches-techniques/cahier?cuisine=1');
    assert.doesNotMatch(cahC.j, /Prix de revient|Fiche technique · coûts/);
    assert.match(cahC.j, /href="\/api\/admin\/fiches-techniques\/cahier">💰 Cahier avec les prix/);
    const docC = await call('/api/admin/fiches-techniques/' + antillais.id + '/document?cuisine=1');
    assert.match(docC.j, /💰 Fiche avec les prix/);
    /* rien côté public : la page du plateau ne montre ni la préparation ni le coût */
    const rp = await fetch(base + '/plateaux-repas/' + antillais.slug);
    assert.equal(rp.status, 200);
    const page = await rp.text();
    assert.doesNotMatch(page, /Frire 3 min|Fiche technique|Prix de revient/);
    cookie = '';
    assert.equal((await call('/api/admin/fiches-techniques/' + antillais.id + '/document')).status, 401);
  } finally { srv.close(); }
});

test('estimations Île-de-France : chaque plateau a des grammages et des prix, posées une fois, jamais sur une fiche remplie', async () => {
  const ES = require('../server/fiches-estimations');
  for (const slug of ES.SLUGS) {
    const f = ES.ficheEstimee(slug);
    const C = FT.calculs(f, { prixCents: 2500, coutCents: null, tva: 10 });
    assert.equal(C.manquants, 0, slug + ' : aucun prix manquant');
    assert.ok(C.matiere > 150 && C.revient < 6000, slug + ' : coût plausible ' + C.matiere);
    assert.ok(f.estimee && f.elements.every(e => e.ingredients.length));
  }
  const mem = new Map(); const store = { get: async k => mem.get(k), set: async (k, v) => { mem.set(k, v); } };
  mem.set('produits/plateau-repas-riviera', {}); mem.set('produits/plateau-repas-du-jour', {});
  mem.set('fichesTechniques/plateau-repas-du-jour', { elements: [{ titre: 'Entrée', ingredients: [{ nom: 'Quiche', qte: 1, unite: 'pièce', prixCents: 120 }] }] });
  assert.deepEqual(await ES.appliquer(store), ['plateau-repas-riviera']);
  assert.equal(mem.get('fichesTechniques/plateau-repas-du-jour').elements[0].ingredients[0].prixCents, 120, 'fiche remplie à la main gardée');
  assert.deepEqual(await ES.appliquer(store), [], 'une seule fois');
});
