'use strict';
/* Plateaux des cocktails et buffets (Jean-Luc, 2026-12-03) : une liste des plateaux achetés (nom, fournisseur, pièces),
   on coche ceux de chaque formule, le bon de préparation donne le nombre de plateaux à sortir pour le nombre de personnes. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const PM = require('../server/plateaux-metro');

test('ventilation : pièces par personne tapées ou réparties, arrondi au plateau supérieur', () => {
  const L = [{ id: 'a', nom: 'Saveurs des régions', fournisseur: 'Metro', pieces: 40 }, { id: 'b', nom: 'Mini wraps', fournisseur: 'DS Distribution', pieces: 48 }, { id: 'c', nom: 'Mini clubs', fournisseur: 'Metro', pieces: 48 }];
  const g = PM.grille({ piecesParPers: 10, plateaux: [{ id: 'a', parPers: 4 }, { id: 'b' }, { id: 'c' }] }, L);
  const V = PM.ventiler(g, 45);
  assert.deepEqual(V.map(x => [x.nom, x.parPers, x.besoin, x.plateaux]), [['Saveurs des régions', 4, 180, 5], ['Mini wraps', 3, 135, 3], ['Mini clubs', 3, 135, 3]]);
  // deux formules qui prennent le même plateau : un seul total, arrondi une fois, rangé par fournisseur
  const B = PM.pourBon([{ produit: 'x', designation: 'Petit cocktail', qteDevis: 45 }, { type: 'titre', designation: 'Dessert' }, { produit: 'y', designation: 'Grand cocktail', qteDevis: 5 }], { x: g, y: PM.grille({ piecesParPers: 2, plateaux: [{ id: 'a' }] }, L) });
  assert.equal(B.total.find(t => t.nom === 'Saveurs des régions').plateaux, 5); // 180 + 10 = 190 pièces → 5 plateaux de 40
  const h = PM.docHtml(B);
  assert.match(h, /Plateaux à préparer/); assert.match(h, /DS Distribution/); assert.match(h, /<b>5<\/b> plateaux <b>Saveurs des régions<\/b>/);
  assert.equal(PM.docHtml(PM.pourBon([], {})), '');
  // plateau archivé : plus compté, mais gardé dans la liste et dans la formule
  const La = PM.netteListe([{ ...L[0], archive: true }, L[1]]);
  assert.equal(La[0].archive, true); assert.equal(La[1].archive, undefined);
  assert.deepEqual(PM.grille({ piecesParPers: 10, plateaux: La.map(x => ({ id: x.id })) }, La).plateaux.map(x => x.nom), ['Mini wraps']);
  // départ du Petit cocktail Magnolia : 18 pièces réparties sur les plateaux d'exemple, marquées à vérifier
  const d = PM.grille(PM.depart({ slug: 'petit-cocktail-magnolia-18-pieces-salees-et-sucrees', titre: 'Petit cocktail Magnolia (18 pièces salées et sucrées)' }), PM.listeDepart());
  assert.equal(d.piecesParPers, 18); assert.equal(d.plateaux.reduce((t, x) => t + x.parPers, 0), 18); assert.ok(d.aVerifier);
});

test('back-office : liste des plateaux, formules cochées, bon de préparation', async () => {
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
    const c = await app.locals.catalogue.get();
    const p = c.produits.find(x => x.prixCents >= 1000 && x.statut !== 'masque' && !(x.groupes || []).some(g => !g.facultatif));
    assert.equal((await call('/api/demandes', { method: 'POST', body: { nom: 'Marcel Durand', email: 'marcel@example.test', tel: '06 12 34 56 78', evenement: 'Anniversaire', date: '2027-06-12', invites: 45, cp: '91140', ville: 'Villebon-sur-Yvette', lignes: [{ slug: p.slug, qte: Math.max(p.min || 1, 10, Math.ceil(40000 / p.prixCents)) }] } })).status, 200);
    assert.equal((await call('/api/admin/metro')).status, 401);
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    const M = (await call('/api/admin/metro')).j;
    assert.ok(M.plateaux.length >= 5 && M.plateaux.every(x => x.aVerifier));
    assert.ok(M.fournisseurs.includes('Transgourmet') && M.fournisseurs.includes('Gourmanding'));
    const pcm = M.formules.find(f => /^petit-cocktail-magnolia/.test(f.slug));
    assert.ok(pcm, 'le Petit cocktail Magnolia a sa grille');
    assert.ok(M.formules.every(f => !/sur mesure/i.test(f.titre)));
    // on corrige la liste (un plateau Transgourmet) et on coche les plateaux du petit cocktail
    const plateaux = [...M.plateaux.map(x => ({ ...x, aVerifier: false })), { nom: 'Navettes garnies', fournisseur: 'Transgourmet', pieces: 30 }];
    assert.equal((await call('/api/admin/metro', { method: 'PUT', body: { plateaux, formules: { [pcm.slug]: { piecesParPers: 18, plateaux: [{ id: 'saveurs-regions', parPers: 4 }, { id: 'mini-wraps' }, { id: 'inconnu' }] } } } })).status, 200);
    const M2 = (await call('/api/admin/metro')).j;
    assert.equal(M2.depart, false);
    const nav = M2.plateaux.find(x => x.nom === 'Navettes garnies'); assert.ok(nav && nav.id && nav.offres[0].fournisseur === 'Transgourmet');
    const f2 = M2.formules.find(f => f.slug === pcm.slug).compo;
    assert.deepEqual(f2.plateaux.map(x => x.id), ['saveurs-regions', 'mini-wraps']);
    // bon de préparation : 45 personnes → 5 plateaux Saveurs des régions (180 pièces) ; mini wraps 14/pers. → 630 pièces → 14 plateaux de 48
    const dem = (await call('/api/admin/demandes')).j.find(d => /Marcel/i.test(d.contact?.nom));
    const id = (await call('/api/admin/actions/reserver/' + dem.id, { method: 'POST', body: { montantCents: 100000, moyen: 'Chèque' } })).j.devisId;
    const g = (await call('/api/admin/prepa/' + id)).j;
    const bon = { ...g.bon, lignes: [...g.bon.lignes, { type: 'produit', produit: pcm.slug, designation: pcm.titre, qteDevis: 45, unite: 'personne' }] };
    assert.equal((await call('/api/admin/prepa/' + id, { method: 'PUT', body: bon })).status, 200);
    const g2 = (await call('/api/admin/prepa/' + id)).j;
    assert.ok(g2.metro[pcm.slug] && g2.metro[pcm.slug].plateaux.length === 2);
    const doc = (await call('/api/admin/prepa/' + id + '/document')).j;
    assert.match(doc, /Plateaux à préparer/);
    assert.match(doc, /<b>5<\/b> plateaux <b>Saveurs des régions \(canapés\)<\/b>/);
    assert.match(doc, /<b>14<\/b> plateaux <b>Mini wraps<\/b>/);
    // historique des prix (Jean-Luc, 2026-12-04) : qui a mis ou changé chaque prix, et quand
    const P1 = (await call('/api/admin/metro')).j.plateaux;
    const sr = P1.find(x => x.id === 'saveurs-regions');
    sr.offres[0].prixCents = 3700;
    assert.equal((await call('/api/admin/metro', { method: 'PUT', body: { plateaux: P1 } })).status, 200);
    sr.offres[0].prixCents = 3800;
    assert.equal((await call('/api/admin/metro', { method: 'PUT', body: { plateaux: P1 } })).status, 200);
    assert.equal((await call('/api/admin/metro', { method: 'PUT', body: { plateaux: P1 } })).status, 200); // rien de changé : rien de noté
    const H = (await call('/api/admin/metro')).j.historique.filter(h => h.plateauId === 'saveurs-regions');
    assert.deepEqual(H.map(h => [h.avant, h.apres, h.fournisseur]), [[3700, 3800, 'Metro'], [null, 3700, 'Metro']]);
    assert.ok(H.every(h => h.par && h.at));
    // ajouter un produit du catalogue au bon (Jean-Luc, 2026-12-03) : la ligne arrive avec ses plateaux, quantité = invités
    assert.ok(g2.catalogue.some(x => x.s === pcm.slug));
    const ad = await call('/api/admin/prepa/' + id + '/ligne', { method: 'POST', body: { produit: pcm.slug, qte: 45 } });
    assert.equal(ad.status, 200);
    assert.equal(ad.j.ligne.produit, pcm.slug); assert.equal(ad.j.ligne.qteDevis, 45);
    assert.ok(ad.j.metro[pcm.slug]);
    assert.equal((await call('/api/admin/prepa/' + id + '/ligne', { method: 'POST', body: { produit: 'nexiste-pas' } })).status, 400);
    // formule manquante (Jean-Luc, 2026-12-03) : une fiche du catalogue ajoutée à « Vos formules », ou une nouvelle fiche créée
    const M3 = (await call('/api/admin/metro')).j;
    const autre = M3.autres.find(x => !/cocktail|buffet/i.test(x.titre));
    assert.ok(autre && !M3.formules.some(f => f.slug === autre.slug));
    assert.equal((await call('/api/admin/metro', { method: 'PUT', body: { formules: { [autre.slug]: { piecesParPers: 20, plateaux: [{ id: 'mini-wraps' }] } } } })).status, 200);
    const cree = await call('/api/admin/produits', { method: 'POST', body: { titre: 'Formule Élégance', rubrique: 'cocktails-buffets', prixCents: null, unite: 'personne', min: 10, statut: 'masque', tva: 10 } });
    assert.equal(cree.status, 200);
    const M4 = (await call('/api/admin/metro')).j;
    assert.ok(M4.formules.some(f => f.slug === autre.slug) && !M4.autres.some(x => x.slug === autre.slug));
    assert.ok(M4.formules.some(f => f.titre === 'Formule Élégance' && f.statut === 'masque'));
  } finally { srv.close(); }
});

test('plusieurs fournisseurs par plateau : le moins cher à la pièce, ou celui qu’on retient', () => {
  const L = PM.netteListe([
    { id: 'sr', nom: 'Saveurs des régions', pieces: 40, offres: [{ fournisseur: 'Metro', prixCents: 2400 }, { fournisseur: 'Transgourmet', prixCents: 2500, pieces: 48 }, { fournisseur: 'Gourmanding' }] },
    { id: 'mw', nom: 'Mini wraps', fournisseur: 'DS Distribution', pieces: 48 }, // ancienne forme
  ]);
  assert.equal(L[1].offres[0].fournisseur, 'DS Distribution');
  assert.equal(PM.meilleure(L[0]), 1); // 25 € / 48 = 0,52 € la pièce < 24 € / 40 = 0,60 €
  let g = PM.grille({ plateaux: [{ id: 'sr', parPers: 4 }, { id: 'mw', parPers: 2 }] }, L);
  assert.deepEqual(g.plateaux.map(x => [x.fournisseur, x.pieces]), [['Transgourmet', 48], ['DS Distribution', 48]]);
  assert.equal(PM.ventiler(g, 45)[0].plateaux, 4); // 180 pièces ÷ 48
  L[0].retenu = 0;
  g = PM.grille({ plateaux: [{ id: 'sr', parPers: 4 }] }, PM.netteListe(L));
  assert.deepEqual([g.plateaux[0].fournisseur, g.plateaux[0].pieces], ['Metro', 40]);
});

test('à partir de 100 personnes : 10 % de pièces en moins, nombre normal affiché', () => {
  const L = PM.netteListe([{ id: 'sr', nom: 'Saveurs des régions', pieces: 40, offres: [{ fournisseur: 'Metro' }] }]);
  const g = PM.grille({ piecesParPers: 10, plateaux: [{ id: 'sr' }] }, L);
  assert.deepEqual([PM.ventiler(g, 99)[0].besoin, PM.ventiler(g, 99)[0].normal], [990, 990]);
  const v = PM.ventiler(g, 100)[0];
  assert.deepEqual([v.normal, v.besoin, v.plateaux], [1000, 900, 23]);
  const B = PM.pourBon([{ produit: 'x', designation: 'Grand cocktail', qteDevis: 100 }], { x: g });
  assert.equal(PM.piecesTexte(B.formules[0]), '900 pièces : 900 salées + 0 sucrées (−10 % à partir de 100 personnes, au lieu de 1\u202f000)');
  assert.doesNotMatch(PM.docHtml(B), /nombre normal/); // récapitulatif retiré du cadre (Jean-Luc, 2026-12-08)
});

test('salé / sucré : 22 pièces dont 16 salées, réparties dans chaque rubrique', () => {
  const L = PM.listeDepart();
  assert.equal(L.find(x => x.id === 'petits-fours').type, 'sucre');
  assert.equal(L.find(x => x.id === 'mini-wraps').type, 'sale');
  assert.equal(PM.netteListe([{ nom: 'Mini macarons', pieces: 48 }])[0].type, 'sucre'); // deviné d'après le nom
  const g = PM.grille({ piecesParPers: 22, piecesSalees: 16, plateaux: [{ id: 'saveurs-regions' }, { id: 'mini-wraps', parPers: 6 }, { id: 'petits-fours-elegance' }, { id: 'petits-fours-chocolat' }] }, L);
  assert.deepEqual(PM.ventiler(g, 50).map(x => [x.parPers, x.besoin, x.plateaux]), [[10, 500, 13], [6, 300, 7], [3, 150, 4], [3, 150, 4]]);
  assert.equal(PM.nette({ piecesParPers: 22, piecesSalees: '16' }).piecesSalees, 16);
  // totaux salés / sucrés pour vérifier (Jean-Luc, 2026-12-03)
  const B = PM.pourBon([{ produit: 'x', designation: 'Grand cocktail', qteDevis: 50 }], { x: g });
  assert.deepEqual([B.formules[0].retenu, B.formules[0].salees, B.formules[0].sucrees], [1100, 800, 300]);
  assert.match(PM.piecesTexte(B.formules[0]), /^1\s100 pièces : 800 salées \+ 300 sucrées$/);
  assert.match(PM.piecesTexte(PM.pourBon([{ produit: 'x', designation: 'Grand cocktail', qteDevis: 100 }], { x: g }).formules[0]), /^1\s980 pièces : 1\s440 salées \+ 540 sucrées \(−10 %/);
  const B2 = PM.pourBon([{ produit: 'x', designation: 'Grand cocktail', qteDevis: 100 }], { x: g });
  assert.deepEqual([B2.formules[0].salees, B2.formules[0].sucrees], [1440, 540]);
});

test('plateaux repris des descriptions des formules : créés une fois, cochés, sans doublon ni retrait', () => {
  const D = require('../server/plateaux-descriptions');
  const prod = [{ slug: 'petit-cocktail-festif', rubrique: 'cocktails-buffets', titre: 'Petit Cocktail Festif', description: 'Canapés Saveurs végétariennes, Mini clubs, Mini wraps, Mini bagels', sousPhoto: '- Assortiment de macarons' },
    { slug: 'corporate', rubrique: 'cocktails-buffets', titre: 'Cocktail Corporate', description: 'Mini brochettes, financier à la tomate' }];
  const r = D.depuisDescriptions(prod, PM.listeDepart(), { corporate: { piecesParPers: 15, plateaux: [{ id: 'mini-wraps', parPers: 5 }] } });
  assert.deepEqual(r.crees.sort(), ['Assortiment de macarons', 'Mini bagels', 'Mini brochettes']);
  assert.equal(r.liste.find(x => x.nom === 'Assortiment de macarons').type, 'sucre');
  assert.ok(r.liste.filter(x => x.nom === 'Mini wraps').length === 1);
  assert.deepEqual(r.formules.corporate.plateaux.map(x => x.id).slice(0, 1), ['mini-wraps']); // déjà coché, gardé
  assert.equal(r.formules.corporate.plateaux.length, 2);
  assert.equal(r.formules['petit-cocktail-festif'].plateaux.length, 5);
  const r2 = D.depuisDescriptions(prod, r.liste, r.formules);
  assert.equal(r2.crees.length + r2.coches.length, 0);
});

test('formule toute sucrée : 0 pièce salée est gardé', () => {
  const PM = require('../server/plateaux-metro');
  const g = { piecesParPers: 10, piecesSalees: 0, plateaux: [{ nom: 'Mini wraps', type: 'sale', pieces: 48 }, { nom: 'Petits fours', type: 'sucre', pieces: 50 }] };
  assert.equal(PM.nette({ piecesParPers: 10, piecesSalees: '0', plateaux: [] }).piecesSalees, 0);
  const L = PM.ventiler(g, 20);
  assert.equal(L.find(x => x.type === 'sale').plateaux ?? 0, 0);
  assert.equal(L.find(x => x.type === 'sucre').besoin, 200);
});

test('animations sucrées de la formule : gardées et affichées sur le bon', () => {
  const PM = require('../server/plateaux-metro');
  assert.deepEqual(PM.nette({ animations: ['crepes-a-volonte', 'crepes-a-volonte', 'x y'] }).animations, ['crepes-a-volonte']);
  const M = PM.pourBon([{ produit: 'buffet-tout-sucre', designation: 'Buffet tout sucré', qteDevis: 30 }], { 'buffet-tout-sucre': { piecesParPers: null, plateaux: [], animations: ['Crêpes à volonté', 'Stand de churros'] } });
  assert.deepEqual(M.formules[0].animations, ['Crêpes à volonté', 'Stand de churros']);
  assert.match(PM.docHtml(M), /Crêpes à volonté · Stand de churros/);
});

test('composition d’un plateau : gardée, une pièce par ligne', () => {
  const PM = require('../server/plateaux-metro');
  const [x] = PM.netteListe([{ id: 'p1', nom: 'Mini wraps', composition: '  Wrap poulet \r\n\r\nWrap  saumon\n' }]);
  assert.equal(x.composition, 'Wrap poulet\nWrap saumon');
  assert.equal(PM.netteListe([{ id: 'p2', nom: 'Vide' }])[0].composition, undefined);
});
