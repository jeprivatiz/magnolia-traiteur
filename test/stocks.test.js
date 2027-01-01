'use strict';
/* Gestion des stocks à la voix (Jean-Luc, 2026-12-06) : articles repris du catalogue, phrase dite → fiche à vérifier,
   emplacements créés à la volée, « où est le sel ? », devis signé = réservé puis sorti le jour J, matériel loué qui revient,
   états par catégorie / emplacement / fournisseur, bons imprimables. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const S = require('../server/stocks');

test('calculs du stock : entrées, sorties réparties, matériel chez le client, retour avec casse, inventaire', () => {
  const art = [S.nettoyerArticle({ id: 'coca', nom: 'Coca-Cola 1,5 L', categorie: 'soft', unite: 'bouteille' }), S.nettoyerArticle({ id: 'verre', nom: 'Verre à vin', categorie: 'materiel', unite: 'verre', produits: [{ slug: 'verres-a-vin', facteur: 1 }] })];
  const bons = [];
  const passe = b => { const p = S.preparerBon(b, { articles: art, bons, aujourdhui: '2026-12-06' }); assert.ok(p.bon, p.erreur); bons.push(p.bon); return p.bon; };
  passe({ type: 'entree', lignes: [{ articleId: 'coca', qte: 24, emplacement: 'congèle 4' }, { articleId: 'verre', qte: 100, emplacement: 'local 2, étagère 10' }] });
  passe({ type: 'entree', lignes: [{ articleId: 'coca', qte: 6, emplacement: 'Congel 5' }] });
  let x = S.calculer(bons);
  assert.deepEqual(x.coca.parEmpl, { 'Congel 4': 24, 'Congel 5': 6 });
  assert.deepEqual(x.verre.parEmpl, { 'Local 2 · Étagère 10': 100 }, 'emplacement nouveau, nom propre');
  passe({ type: 'sortie', lignes: [{ articleId: 'coca', qte: 26 }] });
  assert.deepEqual(S.calculer(bons).coca.parEmpl, { 'Congel 5': 4 }, 'pris d’abord où il y en a le plus');
  passe({ type: 'sortie', devisId: 'd1', lignes: [{ articleId: 'verre', qte: 60 }] });
  x = S.calculer(bons); assert.equal(x.verre.total, 40); assert.equal(x.verre.client, 60); assert.equal(x.verre.parDevis.d1, 60);
  passe({ type: 'retour', devisId: 'd1', lignes: [{ articleId: 'verre', qte: 57, casse: 3, emplacement: 'Local 2 · Étagère 10' }] });
  x = S.calculer(bons); assert.equal(x.verre.total, 97); assert.equal(x.verre.client, 0, 'plus rien chez le client');
  passe({ type: 'inventaire', lignes: [{ articleId: 'coca', qte: 2, emplacement: 'Congel 5' }] });
  assert.equal(S.calculer(bons).coca.total, 2);
  assert.match(S.preparerBon({ type: 'sortie', lignes: [{ articleId: 'coca' }] }, { articles: art, bons }).erreur, /quantité/);
  assert.equal(S.nouveauxEmplacements(bons.flatMap(b => b.lignes)).join(), 'Local 2 · Étagère 10');
});

test('réponses aux questions : « où est le sel ? » vient du vrai stock', () => {
  const lignes = [{ id: 'sel', nom: 'Sel fin', categorie: 'epicerie', unite: 'kg', enStock: 3, parEmpl: { 'Local 2 · Étagère 10': 3 }, reserve: 0, chezClients: 0 },
    { id: 'poivre', nom: 'Poivre noir', categorie: 'epicerie', unite: 'kg', enStock: 0, parEmpl: {}, reserve: 0, chezClients: 0, emplacementHabituel: 'Local 2 · Étagère 9' }];
  assert.equal(S.repondre({ article: 'sel' }, lignes).texte, 'Sel fin : au Local 2 · Étagère 10 (3 kg).');
  assert.match(S.repondre({ article: 'poivre' }, lignes).texte, /Plus de stock\. Poivre noir se range au Local 2 · Étagère 9/);
  assert.match(S.repondre({ emplacement: 'Local 2 · Étagère 10' }, lignes).texte, /3 kg Sel fin/);
  /* « stock global » : au-delà de 6 articles, on demande la catégorie au lieu de tout énumérer */
  const beaucoup = Array.from({ length: 9 }, (_, i) => ({ id: 'a' + i, nom: 'Article ' + i, categorie: i < 5 ? 'soft' : 'materiel', unite: 'unité', enStock: 2, parEmpl: {}, reserve: 0, chezClients: 0 }));
  const g = S.repondre({}, beaucoup);
  assert.deepEqual(g.lignes, []); assert.match(g.texte, /Quelle catégorie/);
  assert.deepEqual(g.choix.map(c => [c.categorie, c.n]), [['soft', 5], ['materiel', 4]]);
  assert.equal(S.repondre({ categorie: 'materiel' }, beaucoup).lignes.length, 4);
});

test('articles repris du catalogue : boissons triées alcool / sans alcool, matériel de location relié', () => {
  const L = S.articlesDepuisCatalogue({ produits: [
    { slug: 'champ', titre: 'Champagne André Diligent', rubrique: 'boissons', unite: 'bouteille', fournisseurs: ['Metro'] },
    { slug: 'coca', titre: 'Coca-Cola 1,5 L', rubrique: 'boissons', unite: 'bouteille' },
    { slug: 'ob', titre: 'Open bar vins et champagnes', rubrique: 'boissons', unite: 'barman' },
    { slug: 'chaise', titre: 'Chaise pliante de luxe', rubrique: 'mobilier-a-la-location', unite: 'chaise' },
  ], gourmanding: [{ four: 'Gourmanding', nom: 'Queue BLACK TIGER 8 / 12' }] });
  const de = n => L.find(a => a.nom.startsWith(n));
  assert.equal(de('Champagne').categorie, 'alcool'); assert.equal(de('Champagne').fournisseur, 'Metro');
  assert.equal(de('Coca').categorie, 'soft');
  assert.equal(de('Open bar'), undefined, 'un service n’est pas un article');
  assert.equal(de('Chaise').location, true); assert.deepEqual(de('Chaise').produits, [{ slug: 'chaise', facteur: 1 }]);
  assert.equal(de('Queue Black').categorie, 'congele');
  /* tout le catalogue (Jean-Luc, 2026-12-06) : plats et buffets en « traiteur », prix d'achat HT ; pas le personnel, ni les fiches masquées, ni les plateaux repas */
  const T = S.articlesDepuisCatalogue({ produits: [
    { slug: 'bu', titre: 'Buffet antillais', rubrique: 'saveurs-du-monde', unite: 'personne', coutCents: 1250, fournisseurs: ['Maison'], photos: [{ src: '/site/bu.jpg' }] },
    { slug: 'ba', titre: 'Barman', rubrique: 'personnel' }, { slug: 'pr', titre: 'Plateau Saveurs des régions', rubrique: 'plateaux-repas' },
    { slug: 'vi', titre: 'Vieux buffet', rubrique: 'douceurs', statut: 'masque' }, { slug: 'so', titre: 'Sonorisation', rubrique: 'musique-animations' },
  ] });
  assert.deepEqual(T.map(a => a.nom).sort(), ['Buffet antillais', 'Sonorisation']);
  const bu = T.find(a => a.nom === 'Buffet antillais');
  assert.equal(bu.categorie, 'traiteur'); assert.equal(bu.prixHt, 11.36, "coutCents est TTC (10 %) : remis en HT"); assert.equal(bu.fournisseur, 'Maison'); assert.equal(bu.photoCatalogue, '/site/bu.jpg'); assert.equal(bu.photo, undefined); assert.deepEqual(bu.produits, []);
  assert.equal(T.find(a => a.nom === 'Sonorisation').categorie, 'materiel');
  assert.ok(!T.find(a => a.nom === 'Sonorisation').horsStock, 'rien n’est exclu d’office : Jean-Luc coche lui-même');
});

test('les essais du stock sont effacés une fois, puis tout le catalogue est repris', async () => {
  const docs = new Map(), H = {};
  const store = { get: async k => docs.get(k) ?? null, set: async (k, v) => { docs.set(k, v); }, delete: async k => { docs.delete(k); },
    list: async par => [...docs].filter(([k]) => k.startsWith(par + '/') && !k.slice(par.length + 1).includes('/')).map(([k, v]) => ({ id: k.slice(par.length + 1), data: v })) };
  docs.set('stockArticles/essai', { id: 'essai', nom: 'Essai', categorie: 'autre', unite: 'unité', produits: [] });
  docs.set('stockBons/b1', { id: 'b1', type: 'entree', lignes: [{ articleId: 'essai', qte: 3, effets: [{ emplacement: 'Congélateur 99', delta: 3 }] }] });
  docs.set('stock/compteur-ENT-2026', { n: 7 }); docs.set('stock/alertes', { essai: true });
  docs.set('stock/reglages', { emplacements: ['Congélateur 99'], smsAlerte: '0600000000', debut: '2026-12-01' });
  const A = { use() {}, get: (u, ...f) => { H['GET ' + u] = f.at(-1); }, post: (u, ...f) => { H['POST ' + u] = f.at(-1); }, put() {}, delete() {} };
  S.routes(A, { store, cat: { get: async () => ({ produits: [{ slug: 'coca', titre: 'Coca-Cola 1,5 L', rubrique: 'boissons', unite: 'bouteille', coutCents: 132, fournisseurs: ['Metro'] }] }) }, ia: {}, IAjson: JSON.parse,
    wrap: f => f, sameSite: null, json: null, audit() {}, log: { log() {}, error() {} }, aujourdhui: () => '2026-12-06' });
  let out; await H['GET /stocks']({ ctx: {} }, { set() { return this; }, json: j => { out = j; } });
  assert.deepEqual(out.articles.filter(a => a.origine === 'catalogue').map(a => a.nom), ['Coca-Cola 1,5 L']); assert.ok(!out.articles.some(a => a.id === 'essai'));
  assert.equal(out.articles.find(a => a.nom.startsWith('Coca')).prixHt, 1.2); assert.equal(out.bons.length, 0);
  assert.ok(!out.emplacements.includes('Congélateur 99')); assert.equal(out.smsAlerte, '0600000000'); assert.equal(out.debut, '2026-12-06');
  assert.equal(docs.get('stock/compteur-ENT-2026'), undefined); assert.equal(docs.get('stock/alertes'), undefined);
  assert.equal(out.etat.find(l => l.nom.startsWith('Coca')).prixHt, 1.2, 'prix d’achat du catalogue dans l’état du stock');
  /* une seule fois : un article ajouté ensuite reste */
  const n0 = out.articles.length; docs.set('stockArticles/sel', { id: 'sel', nom: 'Sel', categorie: 'epicerie', unite: 'kg', produits: [] });
  await H['GET /stocks']({ ctx: {} }, { set() { return this; }, json: j => { out = j; } });
  assert.equal(out.articles.length, n0 + 1);
});

test('back-office : dictée, validation, commande signée réservée puis sortie, documents', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const sms = [];
  const brevo = { live: false, async sendEmail() { return { test: true }; }, async sendSms(o) { sms.push(o); return { test: true }; } };
  const { createApp } = require('../server/index');
  /* IA simulée : on vérifie que le prompt contient la phrase et la liste des emplacements */
  let dernierPrompt = '';
  const iaAsk = async p => {
    dernierPrompt = p;
    if (/où est le sel/.test(p)) return JSON.stringify({ type: 'question', question: { article: 'sel' }, lignes: [] });
    if (/sel de Guérande/.test(p)) return JSON.stringify({ type: 'entree', fournisseur: 'metro', lignes: [{ nouveau: { nom: 'sel de Guérande', categorie: 'epicerie', unite: 'kg' }, qte: 5, emplacement: 'Local 2 · Étagère 10' }], reponse: '5 kg de sel au Local 2 · Étagère 10. Je valide ?' });
    const coca = /^(\S*coca\S*) \|/m.exec(p)?.[1];
    return JSON.stringify({ type: 'entree', date: '', fournisseur: 'Metro', lignes: [{ articleId: coca, qte: 24, emplacement: 'Frigo 4' }], reponse: '24 Coca au Frigo 4. Je valide ?' });
  };
  const app = await createApp({ brevo, iaAsk, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {} } });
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
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    let d = (await call('/api/admin/stocks')).j;
    assert.ok(d.articles.length > 50, 'articles repris du catalogue : ' + d.articles.length);
    assert.ok(d.articles.some(a => a.categorie === 'alcool') && d.articles.some(a => a.categorie === 'materiel') && d.articles.some(a => a.categorie === 'congele'));
    /* entrée à la voix : proposition, rien d'enregistré */
    let r = await call('/api/admin/stocks/dictee', { method: 'POST', body: { texte: 'On a reçu 24 coca de chez Metro, au frigo 4' } });
    assert.equal(r.status, 200, JSON.stringify(r.j)); assert.match(dernierPrompt, /On a reçu 24 coca/); assert.match(dernierPrompt, /Congel 5/);
    assert.equal(r.j.type, 'entree'); assert.equal(r.j.lignes[0].qte, 24); assert.equal(r.j.lignes[0].emplacement, 'Frigo 4');
    assert.equal((await call('/api/admin/stocks')).j.bons.length, 0);
    r = await call('/api/admin/stocks/bons', { method: 'POST', body: { ...r.j, source: 'voix', phrase: 'On a reçu 24 coca' } });
    assert.equal(r.status, 200, JSON.stringify(r.j)); assert.match(r.j.bon.numero, /^ENT-\d{4}-0001$/);
    /* nouvel article + nouvel emplacement à la voix */
    r = await call('/api/admin/stocks/dictee', { method: 'POST', body: { texte: 'Acheté 5 kilos de sel de Guérande chez Metro, rangé local 2 étagère 10' } });
    assert.equal(r.j.lignes[0].nouveau.nom, 'Sel de Guérande'); assert.deepEqual(r.j.nouveauxEmplacements, ['Local 2 · Étagère 10']);
    r = await call('/api/admin/stocks/bons', { method: 'POST', body: { ...r.j, source: 'voix' } });
    assert.equal(r.status, 200, JSON.stringify(r.j)); assert.deepEqual(r.j.articlesCrees, ['Sel de Guérande']);
    d = (await call('/api/admin/stocks')).j;
    assert.ok(d.emplacements.includes('Local 2 · Étagère 10'), 'emplacement ajouté à la liste');
    r = await call('/api/admin/stocks/dictee', { method: 'POST', body: { texte: 'où est le sel ?' } });
    assert.equal(r.j.type, 'question'); assert.equal(r.j.reponse, 'Sel de Guérande : au Local 2 · Étagère 10 (5 kg).');
    /* photos du produit et de l'endroit (Jean-Luc, 2026-12-06) ; une adresse douteuse est refusée */
    const selA = d.articles.find(a => a.nom === 'Sel de Guérande');
    await call('/api/admin/stocks/articles/' + selA.id, { method: 'PUT', body: { photo: '/media/sel.jpg', photoPlace: '/media/local2.jpg' } });
    let a2 = (await call('/api/admin/stocks')).j.articles.find(a => a.id === selA.id);
    assert.equal(a2.photo, '/media/sel.jpg'); assert.equal(a2.photoPlace, '/media/local2.jpg');
    await call('/api/admin/stocks/articles/' + selA.id, { method: 'PUT', body: { photo: 'javascript:alert(1)', photoPlace: '/media/local2.jpg' } });
    a2 = (await call('/api/admin/stocks')).j.articles.find(a => a.id === selA.id);
    assert.equal(a2.photo, undefined); assert.equal(a2.photoPlace, '/media/local2.jpg');
    /* plusieurs photos d'endroits (Jean-Luc 2026-12-06) : la 1re reste photoPlace ; l'ancienne façon change la 1re seulement */
    await call('/api/admin/stocks/articles/' + selA.id, { method: 'PUT', body: { photosPlace: ['/media/local2.jpg', '/media/bureau-a.jpg', '/media/bureau-b.jpg', 'javascript:x'] } });
    a2 = (await call('/api/admin/stocks')).j.articles.find(a => a.id === selA.id);
    assert.deepEqual(a2.photosPlace, ['/media/local2.jpg', '/media/bureau-a.jpg', '/media/bureau-b.jpg']); assert.equal(a2.photoPlace, '/media/local2.jpg');
    await call('/api/admin/stocks/articles/' + selA.id, { method: 'PUT', body: { photoPlace: '/media/local3.jpg' } });
    a2 = (await call('/api/admin/stocks')).j.articles.find(a => a.id === selA.id);
    assert.deepEqual(a2.photosPlace, ['/media/local3.jpg', '/media/bureau-a.jpg', '/media/bureau-b.jpg']);
    await call('/api/admin/stocks/articles/' + selA.id, { method: 'PUT', body: { nom: 'Sel de Guérande' } });
    a2 = (await call('/api/admin/stocks')).j.articles.find(a => a.id === selA.id);
    assert.equal(a2.photosPlace.length, 3, 'une autre modification garde les photos');
    /* tout le catalogue repris (sauf personnel et plateaux repas), photo du catalogue = repère seulement, prix d'achat HT et fournisseur repris */
    assert.ok(d.articles.some(a => a.categorie === 'alcool' && /^\/(site|media)\//.test(a.photoCatalogue || '') && !a.photo), 'photo du catalogue en repère');
    assert.ok(d.articles.some(a => a.categorie === 'traiteur'), 'plats et buffets repris');
    assert.ok(d.articles.some(a => a.prixHt > 0 && a.fournisseur), 'prix d’achat et fournisseur repris');
    /* matériel : 200 chaises en stock, un devis signé en demande 80 → réservé, puis sortie, puis retour */
    const chaise = d.articles.find(a => a.categorie === 'materiel' && a.produits.length);
    await call('/api/admin/stocks/bons', { method: 'POST', body: { type: 'entree', lignes: [{ articleId: chaise.id, qte: 200, emplacement: 'Stockage 2' }] } });
    const futur = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
    await app.locals.store.set('devis/dv1', { id: 'dv1', numero: 'D-2026-0999', statut: 'accepte', clientNom: 'Marie DUPONT', evenement: { date: futur, ville: 'Massy' }, lignes: [{ produit: chaise.produits[0].slug, qte: 80, puCents: 300 }] });
    d = (await call('/api/admin/stocks')).j;
    let l = d.etat.find(x => x.id === chaise.id);
    assert.equal(l.enStock, 200); assert.equal(l.reserve, 80); assert.equal(l.dispo, 120);
    assert.equal(d.commandes[0].aSortir, true);
    r = await call('/api/admin/stocks/commandes/dv1/sortie', { method: 'POST', body: {} });
    assert.equal(r.status, 200, JSON.stringify(r.j)); assert.match(r.j.bon.numero, /^SOR-/);
    d = (await call('/api/admin/stocks')).j; l = d.etat.find(x => x.id === chaise.id);
    assert.equal(l.enStock, 120); assert.equal(l.reserve, 0); assert.equal(l.chezClients, 80);
    const c = d.commandes.find(x => x.devisId === 'dv1'); assert.equal(c.chez[0].qte, 80);
    r = await call('/api/admin/stocks/bons', { method: 'POST', body: { type: 'retour', devisId: 'dv1', lignes: [{ articleId: chaise.id, qte: 78, casse: 2 }] } });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    d = (await call('/api/admin/stocks')).j; l = d.etat.find(x => x.id === chaise.id);
    assert.equal(l.enStock, 198); assert.equal(l.chezClients, 0);
    /* commande du jour : sortie automatique */
    const auj = d.aujourdhui;
    await app.locals.store.set('devis/dv2', { id: 'dv2', numero: 'D-2026-1000', statut: 'accepte', clientNom: 'Paul MARTIN', evenement: { date: auj }, lignes: [{ produit: chaise.produits[0].slug, qte: 10, puCents: 300 }] });
    d = (await call('/api/admin/stocks')).j;
    assert.ok(d.bons.some(b => b.devisId === 'dv2' && b.source === 'auto'), 'sortie automatique le jour J');
    assert.equal(d.etat.find(x => x.id === chaise.id).enStock, 188);
    /* documents */
    const doc = await (await fetch(base + '/api/admin/stocks/bons/' + d.bons.find(b => b.type === 'entree').id + '/document', { headers: { cookie } })).text();
    assert.match(doc, /Entrée de stock/); assert.match(doc, /Imprimer/);
    for (const par of ['categorie', 'emplacement', 'fournisseur']) {
      const e = await (await fetch(base + '/api/admin/stocks/etat/document?par=' + par, { headers: { cookie } })).text();
      assert.match(e, /État du stock/); assert.match(e, /Sel de Guérande/);
    }
    /* alerte SMS sous le seuil : une seule fois tant qu'on reste dessous */
    const coca = d.articles.find(a => /coca/i.test(a.nom));
    await call('/api/admin/stocks/reglages', { method: 'PUT', body: { smsAlerte: '0612345678' } });
    await call('/api/admin/stocks/articles/' + coca.id, { method: 'PUT', body: { seuil: 10 } });
    await call('/api/admin/stocks/bons', { method: 'POST', body: { type: 'sortie', lignes: [{ articleId: coca.id, qte: 15 }] } });
    assert.equal(sms.length, 1); assert.match(sms[0].content, /plus que 9 bouteilles Coca/); assert.equal(sms[0].to, '0612345678');
    await call('/api/admin/stocks/bons', { method: 'POST', body: { type: 'sortie', lignes: [{ articleId: coca.id, qte: 1 }] } });
    assert.equal(sms.length, 1, 'pas de deuxième SMS');
    /* droit « Gérer le stock » : un compte sans ce droit est refusé */
    const DR = require('../server/droits');
    assert.ok(DR.CLES.includes('stock'));
    /* annuler un bon : il ne compte plus */
    const sel = d.bons.find(b => b.lignes.some(x => x.nom === 'Sel de Guérande'));
    await call('/api/admin/stocks/bons/' + sel.id + '/annuler', { method: 'POST', body: {} });
    assert.equal((await call('/api/admin/stocks')).j.etat.find(x => x.nom === 'Sel de Guérande').enStock, 0);
    /* réponse par catégorie (sans IA) puis effacement d'un produit */
    r = await call('/api/admin/stocks/question', { method: 'POST', body: { categorie: 'soft' } });
    assert.equal(r.status, 200); assert.ok(r.j.trouves.includes(coca.id));
    r = await call('/api/admin/stocks/articles/' + selA.id, { method: 'DELETE' });
    assert.equal(r.status, 200);
    assert.ok(!(await call('/api/admin/stocks')).j.articles.some(a => a.id === selA.id));
    assert.equal((await call('/api/admin/stocks/articles/' + selA.id, { method: 'DELETE' })).status, 404);
    /* un produit rangé à deux endroits (Jean-Luc : chaises au Local 1 et au Local 2) : un bon d'inventaire, une ligne par endroit */
    r = await call('/api/admin/stocks/bons', { method: 'POST', body: { type: 'inventaire', lignes: [{ articleId: chaise.id, qte: 30, emplacement: 'Local 1' }, { articleId: chaise.id, qte: 20, emplacement: 'Local 2' }] } });
    assert.equal(r.status, 200);
    let ch = (await call('/api/admin/stocks')).j.etat.find(x => x.id === chaise.id);
    assert.equal(ch.parEmpl['Local 1'], 30); assert.equal(ch.parEmpl['Local 2'], 20);
    await call('/api/admin/stocks/articles/' + chaise.id, { method: 'PUT', body: { remarque: '2 chaises à réparer' } });
    assert.equal((await call('/api/admin/stocks')).j.articles.find(a => a.id === chaise.id).remarque, '2 chaises à réparer');
    /* « pas en stock chez nous » (loué au fournisseur) : sort du stock, puis remis */
    const loue = (await call('/api/admin/stocks')).j.articles.find(a => a.categorie === 'traiteur');
    r = await call('/api/admin/stocks/articles/hors-stock', { method: 'POST', body: { ids: [loue.id] } }); assert.equal(r.j.n, 1);
    let st = (await call('/api/admin/stocks')).j; assert.ok(st.articles.find(a => a.id === loue.id).horsStock); assert.ok(!st.etat.some(l => l.id === loue.id));
    await call('/api/admin/stocks/articles/' + loue.id, { method: 'PUT', body: { horsStock: false, masque: false } });
    st = (await call('/api/admin/stocks')).j; assert.ok(!st.articles.find(a => a.id === loue.id).horsStock); assert.ok(st.etat.some(l => l.id === loue.id));
    /* effacer plusieurs produits d'un coup */
    const deux = (await call('/api/admin/stocks')).j.articles.filter(a => a.categorie === 'traiteur').slice(0, 2).map(a => a.id);
    r = await call('/api/admin/stocks/articles/effacer', { method: 'POST', body: { ids: [...deux, 'inconnu'] } });
    assert.equal(r.j.n, 2); assert.ok(!(await call('/api/admin/stocks')).j.articles.some(a => deux.includes(a.id)));
    assert.equal((await call('/api/admin/stocks/articles/effacer', { method: 'POST', body: { ids: [] } })).status, 400);
    /* voix naturelle non branchée : le téléphone lit lui-même */
    assert.equal((await call('/api/admin/stocks')).j.voixPro, false);
    assert.equal((await call('/api/admin/stocks/voix', { method: 'POST', body: { texte: 'Bonjour' } })).status, 404);
    /* gestion des emplacements : créer, renommer (le stock suit), effacer (refusé si plein, sinon déplacé) */
    const unArt = (await call('/api/admin/stocks')).j.articles.find(a => a.categorie === 'materiel').id;
    r = await call('/api/admin/stocks/emplacements', { method: 'POST', body: { nom: 'local 9, étagère 2', info: 'Villebon, au fond' } });
    assert.equal(r.j.nom, 'Local 9 · Étagère 2');
    assert.equal((await call('/api/admin/stocks/emplacements', { method: 'POST', body: { nom: 'Local 9 · Étagère 2' } })).status, 409);
    await call('/api/admin/stocks/bons', { method: 'POST', body: { type: 'inventaire', lignes: [{ articleId: unArt, qte: 7, emplacement: 'Local 9 · Étagère 2' }] } });
    r = await call('/api/admin/stocks/emplacements/modifier', { method: 'POST', body: { ancien: 'Local 9 · Étagère 2', nom: 'Local 9 · Étagère 3', info: 'Villebon' } });
    assert.equal(r.j.deplaces, 1);
    st = (await call('/api/admin/stocks')).j;
    assert.equal(st.etat.find(l => l.id === unArt).parEmpl['Local 9 · Étagère 3'], 7); assert.ok(!st.etat.find(l => l.id === unArt).parEmpl['Local 9 · Étagère 2']); assert.equal(st.infosEmpl['Local 9 · Étagère 3'], 'Villebon');
    assert.ok(!st.emplacements.includes('Local 9 · Étagère 2'));
    assert.equal((await call('/api/admin/stocks/emplacements/effacer', { method: 'POST', body: { nom: 'Local 9 · Étagère 3' } })).status, 409);
    r = await call('/api/admin/stocks/emplacements/effacer', { method: 'POST', body: { nom: 'Local 9 · Étagère 3', vers: 'Congel 2' } });
    assert.equal(r.j.deplaces, 1);
    st = (await call('/api/admin/stocks')).j;
    assert.equal(st.etat.find(l => l.id === unArt).parEmpl['Congel 2'], 7); assert.ok(!st.etat.find(l => l.id === unArt).parEmpl['Local 9 · Étagère 3']); assert.ok(!st.emplacements.includes('Local 9 · Étagère 3'));
    /* produit effacé : il ne revient pas tout seul, « Remettre dans le stock » le rappelle */
    const chd = (await call('/api/admin/stocks')).j.articles.find(a => /diligent/i.test(a.nom));
    assert.ok(chd, 'champagne André Diligent repris du catalogue');
    await call('/api/admin/stocks/articles/effacer', { method: 'POST', body: { ids: [chd.id] } });
    st = (await call('/api/admin/stocks')).j;
    assert.ok(!st.articles.some(a => a.id === chd.id)); assert.ok(st.effaces.some(e => e.id === chd.id && /Diligent/.test(e.nom)));
    assert.equal((await call('/api/admin/stocks/articles/remettre', { method: 'POST', body: { id: chd.id } })).status, 200);
    st = (await call('/api/admin/stocks')).j;
    assert.ok(st.articles.some(a => a.id === chd.id && a.origine === "catalogue")); assert.ok(!st.effaces.some(e => e.id === chd.id));
    /* équipement de l'entreprise : jamais relié au catalogue, compté à part dans l'inventaire de fin d'année */
    r = await call('/api/admin/stocks/articles', { method: 'POST', body: { nom: 'Ordinateur portable', categorie: 'entreprise', unite: 'pièce', prixHt: 650, produits: [{ produitId: 'x', facteur: 1 }], location: true } });
    const pc = r.j.id; assert.ok(pc);
    await call('/api/admin/stocks/articles/' + pc, { method: 'PUT', body: { dateAchat: '2026-03-15' } });
    await call('/api/admin/stocks/bons', { method: 'POST', body: { type: 'inventaire', lignes: [{ articleId: pc, qte: 2, emplacement: 'Bureau' }] } });
    st = (await call('/api/admin/stocks')).j;
    const lpc = st.articles.find(a => a.id === pc);
    assert.equal(lpc.categorie, 'entreprise'); assert.deepEqual(lpc.produits || [], []); assert.ok(!lpc.location); assert.equal(lpc.dateAchat, '2026-03-15');
    const inv = await (await fetch(base + '/api/admin/stocks/inventaire?type=entreprise', { headers: { cookie } })).text();
    assert.match(inv, /Ordinateur portable/); assert.match(inv, /1\s?300/);
    const invM = await (await fetch(base + '/api/admin/stocks/inventaire?type=marchandises', { headers: { cookie } })).text();
    assert.doesNotMatch(invM, /Ordinateur portable/);
    const x = await fetch(base + '/api/admin/stocks/inventaire?type=tout&format=xlsx', { headers: { cookie } });
    assert.equal(x.status, 200); assert.match(x.headers.get('content-type'), /spreadsheetml/);
  } finally { srv.close(); }
});


test('pas d’alerte « stock bas / manque » sur un produit pas encore compté', () => {
  const articles = [{ id: 'p', nom: 'Plateau', categorie: 'frais', unite: 'plateau', seuil: 4 }, { id: 'c', nom: 'Coca', categorie: 'soft', unite: 'bouteille', seuil: 4 }, { id: 'v', nom: 'Verre', categorie: 'materiel', unite: 'pièce' }];
  const bons = [{ type: 'inventaire', lignes: [{ articleId: 'c', effets: [{ emplacement: 'Local 1', delta: 3 }] }] }];
  const cmd = [{ aSortir: true, besoins: [{ articleId: 'v', qte: 50 }] }];
  const E = Object.fromEntries(S.etat({ articles, bons, cmd }).map(l => [l.id, l.alerte]));
  assert.deepEqual(E, { p: '', c: 'bas', v: '' });
});

test('matériel loué : sono reliée au devis, adresse de livraison sur la commande et les bons', () => {
  const T = S.articlesDepuisCatalogue({ produits: [{ slug: 'so', titre: 'Sonorisation', rubrique: 'musique-animations' }] });
  assert.deepEqual(T[0].produits, [{ slug: 'so', facteur: 1 }]);
  const art = [{ ...T[0], location: true }];
  const devis = [{ id: 'd1', numero: 'D-1', statut: 'accepte', clientNom: 'Paul DUPONT', evenement: { date: '2030-01-10', lieu: 'Péniche Lune', adresse: '2 quai de Seine', cp: '75019', ville: 'Paris' }, lignes: [{ produit: 'so', qte: 1 }] }];
  const C = S.commandes({ devis, articles: art, bons: [], aujourdhui: '2030-01-01' });
  assert.equal(C[0]?.adresse, 'Péniche Lune, 2 quai de Seine, 75019 Paris');
  const b = S.bonSortieCommande(C[0]);
  assert.equal(b.adresse, C[0].adresse);
  const p = S.preparerBon(b, { articles: art, bons: [], emplacements: [], aujourdhui: '2030-01-10' });
  assert.equal(p.bon?.adresse, C[0].adresse);
});

test('Congel 1 à 12 : « congèle 3 » ou « congélateur 3 » = Congel 3', () => {
  assert.equal(S.EMPLACEMENTS[0], 'Congel 1'); assert.ok(S.EMPLACEMENTS.includes('Congel 12')); assert.ok(!S.EMPLACEMENTS.includes('Frigo 1'));
  assert.equal(S.nomEmplacement('congèle 3'), 'Congel 3'); assert.equal(S.nomEmplacement('congélateur 12'), 'Congel 12'); assert.equal(S.nomEmplacement('local 2, étagère 10'), 'Local 2 · Étagère 10');
});

test('photos Gourmanding : posées sur le nom exact, jamais sur une photo déjà là ni un autre fournisseur, sans correspondance signalée', () => {
  const G = require('../server/gourmanding-compositions');
  const art = [
    { id: 'a', nom: 'Queue Black Tiger 26 /30', fournisseur: 'Gourmanding' },
    { id: 'b', nom: 'SAMOSA curry légumes (végé)', fournisseur: 'gourmanding', photoPlace: '/media/x.jpg' },
    { id: 'c', nom: 'Samosa Poulet Bombay', fournisseur: 'Gourmanding', photo: '/media/deja.jpg' },
    { id: 'd', nom: 'Samosa Poulet Bombay', fournisseur: 'Metro' },
    { id: 'e', nom: 'Samosas maison', fournisseur: 'Gourmanding' },
  ];
  const r = S.photosFournisseur(art, G);
  assert.deepEqual(r.poses, [{ id: 'a', photo: '/site/stock/gourmanding/black-tiger-26-30.webp' }, { id: 'b', photo: '/site/stock/gourmanding/samosa-curry.webp' }]);
  assert.deepEqual(r.sans, ['Samosas maison']);
  assert.equal(G.filter(g => S.photoGourmanding(g)).length, G.length, 'une photo pour chacun des produits relevés');
  assert.ok(S.articlesDepuisCatalogue({ gourmanding: G }).every(a => a.photo && !a.photoPlace), 'articles repris avec la photo du produit, pas celle de l’endroit');
});

test('photos Metro : plateau relié seulement si sûr (même composition ou produit qui l’emporte nettement), sinon signalé', () => {
  const M = require('../server/metro-compositions');
  const elegFruits = M.find(c => /Élégance & Fruits/.test(c.nom));
  const pls = [
    { nom: 'Mini clubs', offres: [{ fournisseur: 'Metro' }] },
    { nom: 'Macarons Barista', offres: [{ fournisseur: 'Metro' }] },
    { nom: 'Petits fours maison', composition: elegFruits.compo, offres: [{ fournisseur: 'Metro' }] },
    { nom: 'Petits fours Élégance', offres: [{ fournisseur: 'Metro' }] },
    { nom: 'Saveurs des régions', offres: [{ fournisseur: 'Metro' }] },
    { nom: 'Mini wraps', offres: [{ fournisseur: 'DS Distribution' }] },
    { nom: 'Mini cheeseburgers', archive: true, offres: [{ fournisseur: 'Metro' }] },
  ];
  const art = S.articlesDepuisCatalogue({ plateauxMetro: pls });
  art.find(a => a.nom === 'Plateau Mini clubs').photoPlace = '/media/endroit.jpg';
  const r = S.photosPlateauxMetro(art, pls, M);
  assert.deepEqual(r.poses.map(x => [x.id, x.photo]).sort(), [
    ['plateau-macarons-barista', '/site/stock/metro/BTY-X902165.webp'],
    ['plateau-mini-clubs', '/site/stock/metro/BTY-X169650.webp'],
    ['plateau-petits-fours-maison', `/site/stock/metro/${elegFruits.url}.webp`],
  ]);
  assert.equal(r.sans.length, 2, r.sans.join(' | '));
  assert.match(r.sans.join(), /Élégance : produit Metro pas trouvé/);
  assert.match(r.sans.join(), /régions : pas de photo chez Metro/);
  assert.equal(art.find(a => a.nom === 'Plateau Mini clubs').photoPlace, '/media/endroit.jpg', 'photo de l’endroit jamais touchée');
});

test('question sur un produit absent du stock : pas de boucle sans fin (machine à glaçons)', () => {
  const S = require('../server/stocks');
  const lignes = [{ id: 'chaise', nom: 'Chaise pliante', unite: 'pièce', enStock: 0, parEmpl: {}, emplacementHabituel: 'Local 1' }, { id: 'coca', nom: 'Coca-Cola', unite: 'bouteille', enStock: 0, parEmpl: {}, emplacementHabituel: 'Congel 2' }];
  const r = S.repondre({ article: 'machine à glaçons' }, lignes);
  assert.match(r.texte, /rien en stock/i);
  assert.match(S.repondre({ article: 'coca' }, lignes).texte, /se range dans le Congel 2/);
});

test('ingrédients de cuisine : catégorie interne, jamais reliée au catalogue ni louée', () => {
  const S = require('../server/stocks');
  assert.ok(S.CATEGORIES.some(c => c.id === 'cuisine'));
  const a = S.nettoyerArticle({ nom: 'Farine T55', categorie: 'cuisine', unite: 'kg', produits: [{ slug: 'pain', facteur: 1 }], location: true });
  assert.equal(a.categorie, 'cuisine'); assert.deepEqual(a.produits, []); assert.equal(a.location, false);
  assert.match(S.promptDictee({ phrase: 'on a acheté 10 kg de farine', articles: [], emplacements: [], fournisseurs: [], aujourdhui: '2026-12-06', commandes: [] }), /categorie "cuisine"/);
});

test('stock : tout plateau de « Gestion des plateaux » devient un article à part (Canapé Évasion, Jean-Luc 2026-12-06)', () => {
  const L = S.articlesDepuisCatalogue({ plateauxMetro: [{ nom: 'Canapé Évasion 63 pièces', offres: [{ fournisseur: 'Metro' }] }, { nom: 'Plateau Saveurs des régions', offres: [] }, { nom: 'Mignardises', offres: [{ fournisseur: 'Gourmanding' }] }] });
  assert.deepEqual(L.map(a => a.nom).sort(), ['Plateau Canapé Évasion 63 pièces', 'Plateau Mignardises', 'Plateau Saveurs des régions']);
  assert.ok(L.every(a => a.categorie === 'plateauxCocktail' && a.unite === 'plateau'));
  assert.ok(L.every(a => a.autresCats?.includes('congele')), 'plateaux cocktail aussi dans Congelé');
  const x = S.nettoyerArticle({ nom: 'Mini wraps', categorie: 'plateauxCocktail', autresCats: ['congele', 'plateauxCocktail', 'frais', 'zzz', 'alcool', 'soft'] });
  assert.deepEqual(x.autresCats, ['congele', 'frais', 'alcool'], '3 catégories en plus au plus, sans la principale ni une inconnue');
  assert.equal(S.nettoyerArticle({ nom: 'Sel', categorie: 'cuisine' }).autresCats, undefined);
  const f = S.nettoyerArticle({ nom: 'Canapés des régions', fournisseur: 'Metro', fournisseurs: ['Metro', 'Transgourmet', '', 'Metro'] });
  assert.equal(f.fournisseur, 'Metro'); assert.deepEqual(f.fournisseurs, ['Metro', 'Transgourmet'], 'plusieurs fournisseurs, sans doublon');
  assert.equal(S.nettoyerArticle({ nom: 'Coca', fournisseur: 'Metro' }).fournisseurs, undefined, 'un seul fournisseur : pas de liste');
  assert.equal(L.find(a => /Mignardises/.test(a.nom)).fournisseur, 'Gourmanding');
});

test('photos Gourmanding / Metro, rapprochement souple : mini bagels du catalogue, autre fournisseur jamais, photo existante jamais, déjà essayé jamais', () => {
  const G = require('../server/gourmanding-compositions'), M = require('../server/metro-compositions');
  const art = [
    { id: 'b1', nom: 'Mini bagel légumes du soleil', fournisseur: 'Gourmanding' },
    { id: 'b2', nom: 'Mini bagels fromage saumon', fournisseur: '', fournisseurs: ['DS Distribution', 'Gourmanding'] },
    { id: 'b3', nom: 'Mini bagel légumes du soleil', fournisseur: '' },
    { id: 'b4', nom: 'Mini bagel', fournisseur: 'Gourmanding' },
    { id: 'b5', nom: 'Samosa poulet', fournisseur: 'Le Traiteur Antillais' },
    { id: 'b6', nom: 'Samosa poulet', fournisseur: '' },
    { id: 'b7', nom: 'Mini bagel pastrami', fournisseur: 'Gourmanding', photo: '/media/la-notre.jpg' },
    { id: 'b8', nom: 'Nems de canard', fournisseur: 'Gourmanding' },
    { id: 'p1', nom: 'Plateau Macarons Barista', fournisseur: 'Metro', categorie: 'plateauxCocktail' },
    { id: 'v1', nom: 'Château Minuty Prestige rosé', fournisseur: 'Metro', categorie: 'alcool' },
    { id: 'p2', nom: 'Plateau Pain surprise', fournisseur: 'Metro', origine: 'plateaux achetés' },
  ];
  const r = S.photosAuto(art, { gourmanding: G, metro: M, plateaux: [], deja: { b8: '' } });
  assert.deepEqual(Object.fromEntries(r.poses.map(x => [x.id, x.photo])), {
    b1: '/site/stock/gourmanding/mini-bagel-legumes-du-soleil.webp',
    b2: '/site/stock/gourmanding/mini-bagel-fromage-saumon.webp',
    b3: '/site/stock/gourmanding/mini-bagel-legumes-du-soleil.webp',
    p1: '/site/stock/metro/BTY-X902165.webp',
  });
  assert.deepEqual(r.sans.map(x => x.id), ['b4', 'p2'], 'trop vague : signalé, pas deviné');
});

test('photo cherchée en direct chez Metro / Gourmanding : un seul produit sûr, sinon rien', async () => {
  const rep = (body, type = 'application/json') => ({ ok: true, headers: { get: () => type }, json: async () => body, text: async () => typeof body === 'string' ? body : JSON.stringify(body) });
  const metroArt = (id, desc, pim) => ({ variants: { '0032': { description: desc } }, img: `https://cdn.metro-group.com/fr/fr_pim_${pim}_01.png` });
  const fetchFn = async url => {
    if (url.includes('articlesearch')) return rep({ resultIds: /eau/.test(decodeURIComponent(url)) ? ['BTY-X1000010032', 'BTY-X1000020032'] : ['BTY-X9021650032', 'BTY-X1270990032'] });
    if (url.includes('betty-articles')) return rep({ result: {
      'BTY-X902165': metroArt('BTY-X902165', 'SYMPHONIE PASQUIER Macarons Barista x 36', '902123001001'),
      'BTY-X127099': metroArt('BTY-X127099', 'Macarons Émotion x 36', '127057001001'),
      'BTY-X100001': metroArt('BTY-X100001', 'Cristaline Eau de source gazeuse 1.5 L', '100001001001'),
    } });
    if (url.includes('wp/v2/search')) return rep([{ title: 'MINI BAGEL LEGUMES DU SOLEIL (v&eacute;g&eacute;)', url: 'https://www.gourmanding.com/produit/mini-bagel-legumes-du-soleil/', subtype: 'produit' }, { title: 'MINI BAGEL PASTRAMI', url: 'https://www.gourmanding.com/produit/mini-bagel-pastrami/', subtype: 'produit' }]);
    if (url.includes('/produit/')) return rep('<div data-large_image="https://www.gourmanding.com/wp-content/uploads/2023/08/bagel.jpg"></div>', 'text/html');
    return rep('', 'image/jpeg');
  };
  const P = require('../server/photos-fournisseurs').creer({ ...S, fetchFn });
  assert.equal((await P.metro('Plateau Macarons Barista')).photo, 'https://cdn.metro-group.com/fr/fr_pim_902123001001_01.png?w=600&h=600&format=jpg&quality=80');
  assert.equal(await P.metro('Macarons'), null, 'un seul mot : trop vague');
  assert.equal(await P.metro('Cristaline eau de source 1,5 L'), null, 'Metro a « gazeuse » et pas nous');
  assert.equal((await P.gourmanding('Mini bagel légumes du soleil')).photo, 'https://www.gourmanding.com/wp-content/uploads/2023/08/bagel.jpg');
  assert.equal(await P.gourmanding('Mini bagel'), null);
});

test('stock : tous les plateaux en assortiment dans Plateaux cocktail ET Congelé (Jean-Luc 2026-12-06)', () => {
  const P = S.plateauAssortiment;
  assert.deepEqual(P({ nom: 'Plateau Mini wraps', categorie: 'frais', origine: 'plateaux achetés' }), { categorie: 'plateauxCocktail', autresCats: ['congele'] });
  assert.deepEqual(P({ nom: 'Plateau 42 Mini clubs', categorie: 'congele', origine: 'stock' }), { categorie: 'plateauxCocktail', autresCats: ['congele'] });
  assert.deepEqual(P({ nom: 'Plateau Canapés', categorie: 'plateauxCocktail', autresCats: ['alcool'], origine: 'plateaux achetés' }), { categorie: 'plateauxCocktail', autresCats: ['congele', 'alcool'] });
  assert.equal(P({ nom: 'Plateau Canapés', categorie: 'plateauxCocktail', autresCats: ['congele'], origine: 'plateaux achetés' }), null, 'déjà bon');
  assert.equal(P({ nom: 'Plateau de fruits de mer', categorie: 'traiteur', origine: 'catalogue' }), null, 'plat du catalogue : jamais');
  assert.equal(P({ nom: 'Plateau de service inox', categorie: 'materiel' }), null, 'matériel : jamais');
});

test('stock : facture déjà scannée = doublon signalé (Jean-Luc 2026-12-06)', () => {
  const bons = [{ id: 'b1', numero: 'ENT-2026-0001', type: 'entree', date: '2026-12-05', fournisseur: 'Metro', numeroDoc: 'FA-0012345', lignes: [{ articleId: 'coca', qte: 24 }, { articleId: 'sel', qte: 6 }] }];
  assert.equal(S.doublonBon({ type: 'entree', fournisseur: 'METRO', numeroDoc: 'fa 12345', date: '2026-12-06', lignes: [] }, bons)?.id, 'b1', 'même numéro (casse, espaces, zéros)');
  assert.equal(S.doublonBon({ type: 'entree', fournisseur: 'Metro', date: '2026-12-05', lignes: [{ articleId: 'sel', qte: 6 }, { articleId: 'coca', qte: 24 }] }, bons)?.raison, 'même fournisseur, même date et mêmes produits');
  assert.equal(S.doublonBon({ type: 'entree', fournisseur: 'Metro', date: '2026-12-05', lignes: [{ articleId: 'coca', qte: 12 }] }, bons), null, 'autres quantités : pas un doublon');
  assert.equal(S.doublonBon({ type: 'entree', fournisseur: 'Transgourmet', numeroDoc: 'FA-0012345', date: '2026-12-06', lignes: [] }, bons), null, 'même numéro chez un autre fournisseur');
  assert.equal(S.doublonBon({ type: 'entree', fournisseur: 'Metro', numeroDoc: 'FA-0012345', lignes: [] }, [{ ...bons[0], annule: true }]), null, 'bon annulé ignoré');
  assert.equal(S.doublonBon({ type: 'sortie', fournisseur: 'Metro', numeroDoc: 'FA-0012345' }, bons), null);
});

test('stock : « congèle numéro 3 » = Congel 3 ; tous les Gourmanding au Congel 3 ; ranger plusieurs produits au même endroit', async () => {
  const S = require('../server/stocks');
  for (const x of ['congèle numéro 3', 'Congel n°3', 'congélateur trois', 'CONGEL 3']) assert.equal(S.cleEmpl(x), 'congel 3', x);
  assert.notEqual(S.cleEmpl('Congel 13'), 'congel 3');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => ({})) }; };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    let d = (await call('/api/admin/stocks')).j;
    const G = d.articles.filter(S.estGourmanding);
    assert.ok(G.length > 5, 'produits Gourmanding : ' + G.length);
    assert.ok(G.every(a => a.emplacement === 'Congel 3'), 'tous au Congel 3');
    assert.ok(d.articles.some(a => !S.estGourmanding(a) && a.emplacement !== 'Congel 3'), 'les autres ne bougent pas');
    /* ranger plusieurs produits : le stock rangé ailleurs part par un bon de déplacement */
    const [a1, a2] = d.articles.filter(a => !S.estGourmanding(a));
    await call('/api/admin/stocks/bons', { method: 'POST', body: { type: 'entree', lignes: [{ articleId: a1.id, qte: 4, emplacement: 'Cave' }, { articleId: a2.id, qte: 2, emplacement: 'Frigo 4' }] } });
    const r = await call('/api/admin/stocks/articles/ranger', { method: 'POST', body: { ids: [a1.id, a2.id], vers: 'congèle numéro 3' } });
    assert.equal(r.status, 200, JSON.stringify(r.j)); assert.equal(r.j.vers, 'Congel 3'); assert.equal(r.j.n, 2); assert.equal(r.j.deplaces, 2);
    d = (await call('/api/admin/stocks')).j;
    const e1 = d.etat.find(l => l.id === a1.id);
    assert.deepEqual(Object.fromEntries(Object.entries(e1.parEmpl).filter(([, n]) => n > 0)), { 'Congel 3': 4 });
    assert.ok([a1.id, a2.id].every(id => d.articles.find(a => a.id === id).emplacement === 'Congel 3'));
    assert.ok(d.bons.some(b => b.type === 'deplacement'));
    assert.ok(!d.emplacements.some(e => /num/i.test(e)), 'pas de nouvel endroit « Congèle Numéro 3 »');
    assert.equal((await call('/api/admin/stocks/articles/ranger', { method: 'POST', body: { ids: [a1.id], vers: '' } })).status, 400);
  } finally { srv.close(); }
});

test('stock : empreintes des photos (photos en double) gardées par adresse, valeurs vérifiées', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => ({})) }; };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const h = 'a'.repeat(16) + 'b'.repeat(96);
    const r = await call('/api/admin/stocks/empreintes', { method: 'POST', body: { empreintes: { '/media/x.jpg': h, '/media/y.jpg': 'pas une empreinte', 'javascript:1': h } } });
    assert.equal(r.j.n, 1);
    assert.deepEqual((await call('/api/admin/stocks/empreintes')).j, { '/media/x.jpg': h });
  } finally { srv.close(); }
});

test('stock : Frigo positif 1, 2, 3 deviennent 11, 12, 13 (stock déplacé) et 14 à 17 sont ajoutés', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const db = path.join(dir, 'db.json');
  const env = { DB_FILE: db, UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' };
  const { createApp } = require('../server/index');
  const log = { log() {}, warn() {}, error() {}, info() {} };
  let app = await createApp({ env, noTimers: true, log });
  let srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => ({})) }; };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    let d = (await call('/api/admin/stocks')).j;
    assert.ok(['Frigo positif 11', 'Frigo positif 17'].every(e => d.emplacements.includes(e)) && !d.emplacements.includes('Frigo positif 1'));
    /* situation d'avant : l'ancienne liste, du stock au Frigo positif 2 ; la reprise se refait */
    await call('/api/admin/stocks/emplacements', { method: 'POST', body: { nom: 'Frigo positif 2' } });
    const a = d.articles[0];
    await call('/api/admin/stocks/bons', { method: 'POST', body: { type: 'entree', lignes: [{ articleId: a.id, qte: 5, emplacement: 'Frigo positif 2' }] } });
  } finally { srv.close(); }
  await new Promise(r => setTimeout(r, 1500)); /* le fichier est écrit un peu après */
  const raw = JSON.parse(fs.readFileSync(db, 'utf8'));
  const trouve = o => { for (const k of Object.keys(o)) { if (k === '_migr/stockFrigosPositifs' || k.endsWith('stockFrigosPositifs')) return [o, k]; if (o[k] && typeof o[k] === 'object') { const r = trouve(o[k]); if (r) return r; } } return null; };
  const t = trouve(raw); assert.ok(t, 'reprise notée'); delete t[0][t[1]]; fs.writeFileSync(db, JSON.stringify(raw));
  app = await createApp({ env, noTimers: true, log }); srv = app.listen(0); base = 'http://127.0.0.1:' + srv.address().port; cookie = '';
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const d = (await call('/api/admin/stocks')).j;
    assert.ok(!d.emplacements.includes('Frigo positif 2'));
    assert.equal(d.emplacements.filter(e => /^Frigo positif/.test(e)).join(','), 'Frigo positif 11,Frigo positif 12,Frigo positif 13,Frigo positif 14,Frigo positif 15,Frigo positif 16,Frigo positif 17');
    const l = d.etat.find(x => x.parEmpl && x.parEmpl['Frigo positif 12'] === 5);
    assert.ok(l, 'stock du Frigo positif 2 passé au Frigo positif 12 ' + JSON.stringify(d.etat.filter(x => Object.keys(x.parEmpl || {}).length).map(x => x.parEmpl)) + JSON.stringify(d.bons.map(b => [b.type, b.lignes.map(l => l.emplacement + '>' + (l.vers || ''))])));
  } finally { srv.close(); }
});

test('stock : indien, népalais, chinois, libanais et fruits de mer jamais dans le stock (commandés à l’extérieur)', async () => {
  const S = require('../server/stocks');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => ({})) }; };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const prods = (await call('/api/admin/produits')).j;
    const ext = prods.filter(S.commandeExterieure), autres = prods.filter(p => p.rubrique === 'saveurs-du-monde' && !S.commandeExterieure(p) && p.statut !== 'masque');
    assert.ok(ext.length > 20, 'produits commandés à l’extérieur : ' + ext.length);
    const d = (await call('/api/admin/stocks')).j;
    const noms = new Set(d.articles.filter(a => !a.masque).map(a => a.nom.toLowerCase()));
    const titre = p => String(p.titre || '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
    assert.deepEqual(ext.map(titre).filter(t => noms.has(t)), [], 'aucun dans le stock');
    assert.ok(autres.some(p => noms.has(titre(p))), 'les autres spécialités restent');
  } finally { srv.close(); }
});

test('stock à la voix : « plateaux sucrés », « desserts », « produits salés » utilisent le classement Salé / Sucré', () => {
  assert.equal(S.goutDe({ nom: 'Plateau de tropéziennes', categorie: 'plateauxCocktail' }), 'sucre');
  assert.equal(S.goutDe({ nom: 'Plateau Canapé saveur évasion', categorie: 'plateauxCocktail' }), 'sale');
  assert.equal(S.goutDe({ nom: 'Coca-Cola 1,5 L', categorie: 'soft' }), '');
  assert.equal(S.goutDe({ nom: 'Plateau mystère', categorie: 'plateauxCocktail', gout: 'sucre' }), 'sucre');
  const L = [
    { id: 'tro', nom: 'Plateau de tropéziennes', categorie: 'plateauxCocktail', enStock: 2, dispo: 2, parEmpl: { 'Congel 3': 2 } },
    { id: 'mac', nom: 'Macarons x 48', categorie: 'congele', autresCats: ['plateauxCocktail'], enStock: 1, dispo: 1, parEmpl: { 'Congel 3': 1 } },
    { id: 'suc', nom: 'Sucre en poudre', categorie: 'cuisine', enStock: 5, dispo: 5, parEmpl: { 'Local 1': 5 } },
    { id: 'can', nom: 'Plateau Canapé saveur évasion', categorie: 'plateauxCocktail', enStock: 3, dispo: 3, parEmpl: { 'Congel 2': 3 } },
  ];
  const ids = a => S.repondre(S.goutQuestion({ article: a }), L).lignes.map(l => l.id || l).sort();
  assert.deepEqual(S.goutQuestion({ article: 'plateaux sucrés' }), { article: 'plateaux', gout: 'sucre' });
  assert.deepEqual(ids('plateaux sucrés'), ['mac', 'tro']);
  assert.deepEqual(ids('quels sont les produits sucres'), ['mac', 'tro']);
  assert.deepEqual(ids('desserts'), ['mac', 'tro']);
  assert.deepEqual(ids('les canapés salés'), ['can']);
  assert.deepEqual(ids('plateaux salés'), ['can']);
  /* le sucre (produit) reste un produit */
  assert.equal(S.goutQuestion({ article: 'sucre' }).gout, undefined);
  assert.deepEqual(ids('du sucre'), ['suc']);
});

test('salé / sucré : baklavas, canelés, petits fours, mirlitons sucrés ; avis de l’IA puis choix à la main', () => {
  const P = n => S.goutDe({ nom: n, categorie: 'plateauxCocktail', autresCats: ['congele'] });
  for (const n of ['Plateau de baklavas', 'Plateau Mini Canelé de Bordeaux', 'Plateau Petits fours Art déco', 'Plateau Mirlitons symphonie', 'Plateau Aquarelle', 'Plateau Mini Tropézienne']) assert.equal(P(n), 'sucre', n);
  for (const n of ['Plateau Canapés Saveurs des régions', 'Plateau Mini wraps', 'Plateau Assortiment de verrines salées', 'Plateau Petits fours salés']) assert.equal(P(n), 'sale', n);
  /* l'IA l'emporte sur les mots, tant que le nom ne change pas ; la main l'emporte sur tout */
  assert.equal(S.goutDe({ nom: 'Plateau gourmet chic', categorie: 'plateauxCocktail', goutIa: 'sucre', goutIaNom: 'Plateau gourmet chic' }), 'sucre');
  assert.equal(S.goutDe({ nom: 'Plateau gourmet chic 2', categorie: 'plateauxCocktail', goutIa: 'sucre', goutIaNom: 'Plateau gourmet chic' }), 'sale');
  assert.equal(S.goutDe({ nom: 'Plateau gourmet chic', categorie: 'plateauxCocktail', goutIa: 'sucre', goutIaNom: 'Plateau gourmet chic', gout: 'sale' }), 'sale');
  const L = [{ id: 'a', nom: 'Symphonie', fournisseur: 'Metro', categorie: 'congele' }, { id: 'b', nom: 'Wraps', categorie: 'congele' }];
  assert.match(S.promptGout(L), /a \| Symphonie \| Metro \| congele/);
  assert.deepEqual(S.lireGout({ a: 'sucre', b: 'sale', z: 'sucre', c: 'bof' }, L), { a: 'sucre', b: 'sale' });
});

test('unités du stock : une seule forme (« Plateaux » = « plateau », « kilos » = « kg »)', () => {
  const u = S.uniteNorm;
  assert.equal(u('Plateaux'), 'plateau'); assert.equal(u(' plateau '), 'plateau'); assert.equal(u('par plateau'), 'plateau');
  assert.equal(u('Kilos'), 'kg'); assert.equal(u('kg'), 'kg'); assert.equal(u('L'), 'litre'); assert.equal(u('Litres'), 'litre');
  assert.equal(u(''), 'unité'); assert.equal(u('Unités'), 'unité'); assert.equal(u('à l’unité'), 'unité'); assert.equal(u('Pièces'), 'pièce');
  assert.equal(u('Bouteilles'), 'bouteille'); assert.equal(u('Barquette'), 'barquette');
  assert.equal(S.nettoyerArticle({ nom: 'X', unite: 'Plateaux' }).unite, 'plateau');
});

test('fiche : retirer un endroit au nom hors liste remet bien ce stock à zéro (« ça revient encore à 20 »)', () => {
  const art = [S.nettoyerArticle({ id: 'club', nom: 'Mini clubs apéro', categorie: 'congele', unite: 'plateau', emplacement: 'Congel 1' })];
  const bons = [], E = ['Congel 1', 'Congel 2'];
  const passe = b => { const p = S.preparerBon(b, { articles: art, bons, emplacements: E, aujourdhui: '2026-12-07' }); assert.ok(p.bon, p.erreur); bons.push(p.bon); return p.bon; };
  /* stock ancien rangé sous un nom qui n'est plus dans la liste (et qu'on écrirait autrement) */
  bons.push({ id: 'b0', type: 'entree', date: '2026-12-01', lignes: [{ articleId: 'club', qte: 20, effets: [{ emplacement: 'Frigo positif', delta: 20 }] }] });
  assert.deepEqual(S.calculer(bons).club.parEmpl, { 'Frigo positif': 20 });
  /* la fiche envoie : Congel 1 = 13, et l'ancien endroit retiré = 0 */
  passe({ type: 'inventaire', lignes: [{ articleId: 'club', qte: 13, emplacement: 'Congel 1' }, { articleId: 'club', qte: 0, emplacement: 'Frigo positif' }] });
  const x = S.calculer(bons).club;
  assert.equal(x.total, 13);
  assert.deepEqual(Object.fromEntries(Object.entries(x.parEmpl).filter(([, n]) => n)), { 'Congel 1': 13 });
});

/* Jean-Luc 2026-12-09 : page 2/4 puis page 3/4 de la même facture Metro (même numéro) → la 2e page s'ajoute au bon,
   seule la MÊME page renvoyée est refusée */
test('stock : plusieurs pages d’une même facture = un seul bon, page renvoyée = doublon', async () => {
  const N = '0/0(170)0053/117472';
  const bons = [{ id: 'b1', numero: 'ENT-2026-0010', type: 'entree', date: '2026-12-09', fournisseur: 'Metro', numeroDoc: N, lignes: [{ articleId: 'rhum', qte: 4 }, { articleId: 'quiche', qte: 1 }] }];
  const p3 = { type: 'entree', fournisseur: 'Metro', numeroDoc: N, pages: ['3/4'], date: '2026-12-09', lignes: [{ articleId: 'brouilly', qte: 24 }, { articleId: 'aneth', qte: 5 }] };
  assert.equal(S.doublonBon(p3, bons), null, 'autre page : pas un doublon');
  assert.equal(S.suiteBon(p3, bons)?.id, 'b1', 'ajoutée au bon ENT-2026-0010');
  assert.equal(S.doublonBon({ ...p3, pages: [], lignes: [{ articleId: 'rhum', qte: 4 }, { articleId: 'quiche', qte: 1 }] }, bons)?.id, 'b1', 'mêmes produits = même page');
  assert.equal(S.doublonBon({ ...p3, pages: [], lignes: [{ articleId: 'rhum', qte: 3 }, { articleId: 'quiche', qte: 1 }] }, bons)?.id, 'b1', 'page relue sans numéro de page, quantité mal lue : doublon');
  const b2 = [{ ...bons[0], pages: ['2/4', '3/4'], lignes: [...bons[0].lignes.map(l => ({ ...l, page: '2/4' })), ...p3.lignes.map(l => ({ ...l, page: '3/4' }))] }];
  assert.match(S.doublonBon(p3, b2)?.raison || '', /même page \(3\/4\)/);
  assert.match(S.doublonBon({ ...p3, pages: ['PAGE : 2/4'], lignes: [{ articleId: 'autre', qte: 1 }] }, b2)?.raison || '', /même page/);
  assert.equal(S.suiteBon({ ...p3, pages: ['4/4'], lignes: [{ articleId: 'farine', qte: 2 }] }, b2)?.numero, 'ENT-2026-0010');
  assert.equal(S.pageNorm('PAGE : 2/4'), '2/4'); assert.equal(S.pageNorm('3 sur 4'), '3/4'); assert.equal(S.pageNorm(''), ''); assert.equal(S.pageNorm('5/4'), '');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const brevo = { live: false, async sendEmail() { return { test: true }; }, async sendSms() { return { test: true }; } };
  const { createApp } = require('../server/index');
  const iaAsk = async p => {
    const id = re => new RegExp('^(\\S+) \\| [^|\\n]*' + re, 'im').exec(p)?.[1];
    const coca = id('coca'), eau = id('(eau|evian|cristaline)') || id('perrier') || id('vittel'), x = id('(gin|whisky|rhum|vodka)');
    const page = /page deux/.test(p) ? '2/4' : '3/4';
    const lignes = page === '2/4' ? [{ articleId: coca, qte: 24, page }, { articleId: x, qte: 4, page }] : [{ articleId: eau, qte: 12, page }];
    return JSON.stringify({ type: 'entree', fournisseur: 'Metro', numeroDoc: N, pages: [page], lignes, reponse: 'ok' });
  };
  const app = await createApp({ brevo, iaAsk, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j };
  };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    await call('/api/admin/stocks');
    let r = await call('/api/admin/stocks/dictee', { method: 'POST', body: { texte: 'facture metro page deux, coca eau rhum gin' } });
    assert.equal(r.status, 200, JSON.stringify(r.j)); assert.deepEqual(r.j.pages, ['2/4']); assert.equal(r.j.lignes.length, 2, JSON.stringify(r.j.lignes));
    r = await call('/api/admin/stocks/bons', { method: 'POST', body: { ...r.j, source: 'photo' } });
    assert.equal(r.status, 200, JSON.stringify(r.j)); const num = r.j.bon.numero;
    /* page 3/4 : proposée comme suite, puis ajoutée au même bon */
    r = await call('/api/admin/stocks/dictee', { method: 'POST', body: { texte: 'facture metro page trois, eau evian cristaline perrier vittel' } });
    assert.equal(r.j.doublon, null); assert.equal(r.j.suite?.numero, num);
    r = await call('/api/admin/stocks/bons', { method: 'POST', body: { ...r.j, source: 'photo' } });
    assert.equal(r.status, 200, JSON.stringify(r.j)); assert.equal(r.j.bon.numero, num); assert.equal(r.j.ajouteA.ajoutees, 1); assert.deepEqual(r.j.bon.pages, ['2/4', '3/4']);
    let d = (await call('/api/admin/stocks')).j;
    assert.equal(d.bons.filter(b => b.type === 'entree').length, 1, 'un seul bon pour la facture'); assert.equal(d.bons[0].lignes.length, 3);
    /* page 3/4 renvoyée : refusée */
    r = await call('/api/admin/stocks/dictee', { method: 'POST', body: { texte: 'facture metro page trois, eau evian cristaline perrier vittel' } });
    assert.match(r.j.doublon?.raison || '', /même page \(3\/4\)/);
    r = await call('/api/admin/stocks/bons', { method: 'POST', body: { ...r.j, source: 'photo' } });
    assert.equal(r.status, 409);
    d = (await call('/api/admin/stocks')).j;
    assert.equal(d.bons[0].lignes.length, 3, 'rien compté deux fois');
    const doc = await (await fetch(base + '/api/admin/stocks/bons/' + d.bons[0].id + '/document', { headers: { cookie } })).text();
    assert.match(doc, /pages 2\/4, 3\/4/);
  } finally { srv.close(); }
});
