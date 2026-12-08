'use strict';
/* Dix plateaux froids + bouton « Plateaux chauds / Plateaux froids » (Jean-Luc, 2026-12-02) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const M = require('../server/plateaux-froids-monde');
const CMDP = require('../server/commande-plateaux');

const silence = { log() {}, warn() {}, error() {}, info() {} };
const envDe = dir => ({ DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' });

test('dix plateaux froids : prix dans le marché, coût sous le prix, grammages, photos présentes', () => {
  assert.equal(M.PLATEAUX.length, 10);
  assert.equal(new Set(M.SLUGS).size, 10);
  for (const d of M.PLATEAUX) {
    assert.ok(d.prix >= 2190 && d.prix <= 2990, d.slug + ' prix');
    assert.ok(M.coutHt(d) > 0 && M.coutHt(d) * 1.1 < d.prix * 0.45, d.slug + ' coût');
    assert.ok(d.elements.some(e => e[0] === 'Entrée') && d.elements.some(e => e[0] === 'Plat') && d.elements.some(e => e[0] === 'Dessert'), d.slug + ' entrée, plat, dessert');
    assert.ok(d.elements.every(e => e[2] > 0 && e[3].every(i => i[1] > 0 && i[3] > 0)), d.slug + ' grammages et prix');
    for (const ph of [d.photo, d.photo2].filter(Boolean)) assert.ok(fs.existsSync(path.join(__dirname, '../public/site/c/plateaux-repas/froids', ph[0] + '.webp')), ph[0]);
  }
  /* le samedi : les plateaux du monde oui, les français non */
  const samedi = '2026-12-05';
  assert.equal(CMDP.regleJour(samedi, [{ titre: M.titre(M.PLATEAUX[0]), origine: 'norvégien' }]), '');
  assert.match(CMDP.regleJour(samedi, [{ titre: 'Plateau Terroir (français)', origine: 'français' }]), /samedi/);
});

test('page Plateaux repas : boutons chauds / froids, drapeaux, fiches techniques pré-remplies', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: envDe(dir), noTimers: true, log: silence }); await require('../server/plateaux-repas').annulerGamme8(app.locals.store); app.locals.catalogue.invalidate(); /* gamme de 8 (2026-12-03) annulée pour tester toutes les fiches */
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
    const page = (await call('/plateaux-repas')).j;
    /* filtre à droite de la mention micro-ondes (2026-12-03) : Tous / À réchauffer / Prêt à déguster / Halal / Végétarien */
    assert.match(page, /<div class="lpp-mo-l"><p class="lpp-mo">[^]*?<div class="lpp-filtre"[^>]*data-temp-barre>/);
    for (const [k, t] of [['', 'Tous'], ['chaud', 'À réchauffer'], ['froid', 'Prêt à déguster'], ['halal', 'Halal'], ['vege', 'Végétarien']]) assert.match(page, new RegExp(`data-f="${k}">(<span aria-hidden="true">[^<]*</span> )?${t}</button>`), t);
    assert.doesNotMatch(page, /Plateau froid<\/span>|Plateaux froids/);
    /* bulles Coffrets à partager / Plateaux à partager (2026-12-03) */
    assert.match(page, /data-f="coffret"><span aria-hidden="true">📦<\/span> Coffrets à partager<\/button><button type="button" aria-pressed="false" data-f="plateau"><span aria-hidden="true">🧺<\/span> Plateaux à partager<\/button>/);
    assert.match(page, /coffret-italien-mamma-mia" data-card data-partage="coffret"/);
    /* bulle Cuisines (2026-12-03) : plusieurs cuisines à cocher, seulement celles qui ont un plateau */
    assert.match(page, /data-cuis-btn>/);
    assert.match(page, /<input type="checkbox" value="chinois" data-cuis> Chinoise <small>\d+<\/small>/);
    assert.match(page, /<input type="checkbox" value="antillais" data-cuis> Antillaise/);
    assert.match(page, /plateau-repas-soleil-accras" data-card data-cuisine="antillais" data-temp="chaud"/);
    assert.match(page, /plateau-de-48-mini-wraps" data-card data-partage="plateau"/);
    assert.match(page, /<span class="card-pave">Prêt à déguster<\/span>/);
    assert.match(page, /href="\/plateaux-repas\/plateau-repas-jardin-potager" data-card( data-cuisine="[^"]+")? data-temp="froid"( data-halal="1")? data-vege="1"/);
    assert.match(page, /href="\/plateaux-repas\/plateau-repas-soleil-accras" data-card( data-cuisine="[^"]+")? data-temp="chaud" data-halal="1"/);
    assert.match(page, /href="\/plateaux-repas\/plateau-repas-case-creole" data-card( data-cuisine="[^"]+")? data-temp="chaud"( data-prix="\d+")? data-rub=/, 'boudin : pas halal');
    for (const d of M.PLATEAUX) assert.match(page, new RegExp(`href="/plateaux-repas/${d.slug}" data-card( data-cuisine="[^"]+")? data-temp="froid"`), d.slug);
    assert.match(page, /href="\/plateaux-repas\/plateau-repas-bistrot-du-chef" data-card( data-cuisine="[^"]+")? data-temp="chaud"/);
    assert.match(page, /href="\/plateaux-repas\/plateau-repas-fleur-de-kyoto" data-card( data-cuisine="[^"]+")? data-temp="froid"/);
    assert.match(page, /aria-label="drapeau norvégien"/);
    assert.match(page, /aria-label="drapeau thaïlandais"/);
    const fiche = (await call('/plateaux-repas/plateau-repas-santorin')).j;
    assert.match(fiche, /<strong>Plat<\/strong> : poulet mariné façon souvlaki \(120 g\), tzatziki et boulgour aux herbes \(290 g\)/);
    /* fiche technique enregistrée (estimations), prix d'achat = matière + emballage */
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    const ft = (await call('/api/admin/fiches-techniques/plateau-repas-fjord')).j;
    assert.equal(ft.fiche.prerempli, false);
    assert.match(ft.fiche.remarques, /ESTIMATIONS/);
    assert.match(ft.fiche.estimee, /à vérifier/);
    assert.equal(ft.fiche.elements.find(e => e.titre === 'Plat').ingredients[0].qte, 90);
    const p = (await call('/api/admin/produits/plateau-repas-fjord')).j;
    assert.equal(p.coutCents, Math.round(M.coutHt(M.PLATEAUX[0]) * 1.1));
    assert.equal(p.temperature, 'froid');
    /* le back-office peut passer un plateau en chaud */
    assert.equal((await call('/api/admin/produits/plateau-repas-fjord', { method: 'PUT', body: { ...p, temperature: 'chaud' } })).status, 200);
    assert.match((await call('/plateaux-repas')).j, /href="\/plateaux-repas\/plateau-repas-fjord" data-card( data-cuisine="[^"]+")? data-temp="chaud"/);
    /* … et le cocher halal, puis le décocher */
    const p2 = (await call('/api/admin/produits/plateau-repas-fjord')).j;
    assert.equal((await call('/api/admin/produits/plateau-repas-fjord', { method: 'PUT', body: { ...p2, halal: true } })).status, 200);
    assert.match((await call('/plateaux-repas')).j, /href="\/plateaux-repas\/plateau-repas-fjord" data-card( data-cuisine="[^"]+")? data-temp="chaud" data-halal="1"/);
    /* bulle Cuisines masquable au back-office (Catalogue › Plateaux repas) */
    const rubs = (await call('/api/admin/rubriques')).j, rub = rubs.find(x => x.slug === 'plateaux-repas');
    assert.equal((await call('/api/admin/rubriques/plateaux-repas', { method: 'PUT', body: { ...rub, filtreCuisines: 'non' } })).status, 200);
    assert.doesNotMatch((await call('/plateaux-repas')).j, /data-cuis-btn/);
    assert.equal((await call('/api/admin/rubriques/plateaux-repas', { method: 'PUT', body: { ...rub, filtreCuisines: 'oui' } })).status, 200);
    assert.match((await call('/plateaux-repas')).j, /data-cuis-btn/);
    const s = (await call('/api/admin/produits/plateau-repas-soleil-accras')).j;
    assert.ok(!s.photos.some(x => /fondant|chocolat/i.test(x.src + x.alt)), 'pas de fondant sur le Soleil des îles');
    assert.match(s.photos[0].src, /accras/);
  } finally { srv.close(); }
});

test('emballage de chaque plateau = plateau 4 € + couverts 0,60 € HT, remplace l’ancien chiffre une fois', async () => {
  const FE = require('../server/fiches-estimations'), FT = require('../server/fiches-techniques');
  assert.equal(FT.EMBALLAGE_PLATEAU, 210, 'bols kraft + sac + couverts, 2026-12-08');
  const d = M.PLATEAUX[0], db = new Map();
  const store = { get: async k => db.get(k), set: async (k, v) => { db.set(k, v); }, list: async c => [...db].filter(([k]) => k.startsWith(c + '/')).map(([k, data]) => ({ id: k.slice(c.length + 1), data })) };
  db.set('produits/' + d.slug, { slug: d.slug, rubrique: 'plateaux-repas', unite: 'plateau', coutCents: Math.round(M.coutHt(d, 150) * 1.1) });
  db.set('fichesTechniques/' + d.slug, { ...M.ficheTechnique(d, 150) });
  db.set('produits/plateau-repas-prestige', { slug: 'plateau-repas-prestige', rubrique: 'plateaux-repas', unite: 'plateau', coutCents: 2700 });
  db.set('fichesTechniques/plateau-repas-prestige', { elements: [], emballageCents: 160 });
  db.set('produits/glacons', { slug: 'glacons', rubrique: 'boissons', unite: 'paquet' });
  assert.deepEqual((await FE.emballagePlateau(store)).sort(), [d.slug, 'plateau-repas-prestige'].sort());
  assert.equal(db.get('fichesTechniques/' + d.slug).emballageCents, FT.EMBALLAGE_PLATEAU);
  assert.equal(db.get('fichesTechniques/plateau-repas-prestige').emballageCents, FT.EMBALLAGE_PLATEAU);
  assert.equal(db.get('produits/' + d.slug).coutCents, Math.round(M.coutHt(d) * 1.1), 'prix d’achat recalculé');
  assert.equal(db.get('produits/plateau-repas-prestige').coutCents, 2700, 'prix d’achat des autres plateaux inchangé');
  db.get('fichesTechniques/' + d.slug).emballageCents = 300;
  assert.deepEqual(await FE.emballagePlateau(store), [], 'une seule fois');
});

test('Soleil des îles : fondant au chocolat retiré, accras en premier ; halal pré-coché une fois (2026-12-03)', async () => {
  const PR = require('../server/plateaux-repas'), db = new Map();
  const store = { get: async k => db.get(k), set: async (k, v) => { db.set(k, v); } };
  db.set('produits/plateau-repas-soleil-accras', { slug: 'plateau-repas-soleil-accras', photos: [
    { src: '/site/c/antilles-site/colombo-de-poulet-1-20261101.webp.webp', alt: 'Colombo' }, { src: '/site/c/antilles-menus/accras-client-20261101.webp.webp', alt: 'Accras' },
    { src: '/media/tempimagejr6rtp-nqwprps.jpg', alt: '' }, { src: '/media/tempimageipn2yd-ojlgzc.jpg', alt: '' }] });
  assert.equal(await PR.soleilPhotos(store), true);
  const L = db.get('produits/plateau-repas-soleil-accras').photos.map(x => x.src);
  assert.ok(!L.some(x => /tempimagejr6rtp/.test(x)));
  assert.match(L[0], /accras/); assert.ok(L.includes('/media/tempimageipn2yd-ojlgzc.jpg')); assert.ok(L.some(x => /gateau-a-lananas/.test(x)));
  assert.equal(await PR.soleilPhotos(store), false, 'une seule fois');
  db.set('produits/plateau-repas-case-creole', { slug: 'plateau-repas-case-creole' });
  assert.deepEqual(await M.halalPlateaux(store), ['plateau-repas-soleil-accras']);
  assert.equal(db.get('produits/plateau-repas-case-creole').halal, undefined);
  db.set('produits/plateau-repas-soleil-accras', { ...db.get('produits/plateau-repas-soleil-accras'), halal: false });
  assert.deepEqual(await M.halalPlateaux(store), [], 'jamais remis');
});

test('bols kraft (2026-12-08) : emballage 4,60 € → 2,10 € HT, prix d’achat calculés baissés, fruits de mer et prix tapés gardés, une fois', async () => {
  const FE = require('../server/fiches-estimations'), FT = require('../server/fiches-techniques');
  const d = M.PLATEAUX[0], db = new Map();
  const store = { get: async k => db.get(k), set: async (k, v) => { db.set(k, v); }, list: async c => [...db].filter(([k]) => k.startsWith(c + '/')).map(([k, data]) => ({ id: k.slice(c.length + 1), data })) };
  const f = M.ficheTechnique(d, 460), mat = FT.calculs(f, {}).matiere;
  db.set('produits/' + d.slug, { slug: d.slug, rubrique: 'plateaux-repas', unite: 'plateau', tva: 10, coutCents: Math.round((mat + 460) * 1.1) });
  db.set('fichesTechniques/' + d.slug, f);
  db.set('produits/plateau-repas-prestige', { slug: 'plateau-repas-prestige', rubrique: 'plateaux-repas', unite: 'plateau', coutCents: 2700 });
  db.set('fichesTechniques/plateau-repas-prestige', { elements: [], emballageCents: 460 });
  db.set('produits/plateau-repas-palais-de-jaipur', { slug: 'plateau-repas-palais-de-jaipur', rubrique: 'plateaux-repas', unite: 'plateau', coutCents: 3141 });
  db.set('produits/plateau-fruits-de-mer-pour-2', { slug: 'plateau-fruits-de-mer-pour-2', rubrique: 'plateaux-repas', unite: 'plateau', coutCents: 5300 });
  db.set('fichesTechniques/plateau-fruits-de-mer-pour-2', { elements: [], emballageCents: 460 });
  const faits = await FE.emballageBolsKraft(store);
  assert.equal(faits.length, 3);
  assert.equal(db.get('fichesTechniques/' + d.slug).emballageCents, 210);
  assert.equal(db.get('produits/' + d.slug).coutCents, Math.round((mat + 210) * 1.1));
  assert.equal(db.get('fichesTechniques/plateau-repas-prestige').emballageCents, 210);
  assert.equal(db.get('produits/plateau-repas-prestige').coutCents, 2700, 'prix d’achat tapé gardé');
  assert.equal(db.get('produits/plateau-repas-palais-de-jaipur').coutCents, 3141 - 275);
  assert.equal(db.get('fichesTechniques/plateau-fruits-de-mer-pour-2').emballageCents, 460, 'fruits de mer : emballage à part');
  assert.deepEqual(await FE.emballageBolsKraft(store), [], 'une seule fois');
});
