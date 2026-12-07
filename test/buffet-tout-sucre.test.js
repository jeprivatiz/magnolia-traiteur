'use strict';
/* Buffet tout sucré (Jean-Luc, 2026-12-04) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const B = require('../server/buffet-tout-sucre');

const silence = { log() {}, warn() {}, error() {}, info() {} };
const envDe = dir => ({ DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' });

test('Buffet tout sucré : 23,90 €, 10 personnes, 8 pièces, 4 animations, photos locales présentes', () => {
  assert.equal(B.PRIX, 2390);
  assert.equal(B.MIN, 10);
  assert.equal(B.PIECES, 8);
  assert.deepEqual(B.ANIMATIONS.map(a => a[1]), ['Fontaine à chocolat', 'Barbe à papa', 'Churros', 'Gaufres']);
  for (const p of B.PHOTOS_DEBUT) assert.ok(fs.existsSync(path.join(__dirname, '../public', p.src)), p.src);
});

test('Buffet tout sucré : dans Cocktails & buffets ET Animations sucrées, liste déroulante, jamais pris comme repas', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: envDe(dir), noTimers: true, log: silence });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const get = async u => (await fetch(base + u)).text();
    /* 2026-12-07 : seulement dans Animations sucrées, plus dans Cocktails & buffets ; ancienne adresse redirigée */
    assert.doesNotMatch(await get('/cocktails-buffets'), /buffet-tout-sucre/);
    assert.match(await get('/douceurs'), /href="\/douceurs\/buffet-tout-sucre"/);
    const r301 = await fetch(base + '/cocktails-buffets/buffet-tout-sucre', { redirect: 'manual' });
    assert.equal(r301.status, 301); assert.equal(r301.headers.get('location'), '/douceurs/buffet-tout-sucre');
    const fiche = await get('/douceurs/buffet-tout-sucre');
    assert.match(fiche, /Buffet tout sucré avec une animation/);
    assert.match(fiche, /buffet-sucre.mp4/);
    assert.doesNotMatch(fiche, /pexels-photo-36361401/); /* churros.mp4 reste possible dans les cartes « à découvrir » (fiche Stand de churros) */
    assert.match(fiche, /23,90/);
    assert.doesNotMatch(fiche, /23,90 € – 23,90 €/);
    const js = fs.readFileSync(path.join(__dirname, '../public/js/site.js'), 'utf8');
    assert.match(js, /select data-gsel/);
    /* le compositeur ne propose jamais un buffet de desserts comme repas */
    const CF = require('../server/composer-francais');
    const L = [{ slug: B.SLUG, titre: B.NOM, prixCents: B.PRIX, unite: 'personne', statut: 'visible', dessertSeul: true, ordre: 1 },
      { slug: 'buffet-des-traditions', titre: 'Buffet des traditions', prixCents: 3289, unite: 'personne', statut: 'visible', ordre: 2 }];
    const c = { byRub: new Map([['cocktails-buffets', L]]) };
    assert.deepEqual(CF.formules(c, 'buffet').map(p => p.slug), ['buffet-des-traditions']);
  } finally { srv.close(); }
});

test('Buffet tout sucré : la fiche vide créée par « Créer la formule » est complétée, une fiche avec prix jamais réécrite', async () => {
  const mem = () => { const m = new Map(); return { m, get: async k => m.get(k) ?? null, set: async (k, v) => { m.set(k, v); } }; };
  const s1 = mem();
  await s1.set('produits/' + B.SLUG, { id: B.SLUG, slug: B.SLUG, titre: 'Buffet tout sucré', rubrique: 'cocktails-buffets', prixCents: null, statut: 'masque', photos: [{ src: '/x.webp' }] });
  assert.equal(await B.creerBuffetToutSucre(s1), true);
  const f = s1.m.get('produits/' + B.SLUG);
  assert.equal(f.prixCents, 2390); assert.equal(f.statut, 'visible'); assert.equal(f.photos.at(-1).src, '/x.webp');
  const s2 = mem();
  await s2.set('produits/' + B.SLUG, { slug: B.SLUG, prixCents: 1990, statut: 'visible' });
  await B.creerBuffetToutSucre(s2);
  assert.equal(s2.m.get('produits/' + B.SLUG).prixCents, 1990);
});

test('Buffet tout sucré : animateur à ajouter, proposé et coché, prix dans la description', async () => {
  const m = new Map(), st = { get: async k => m.get(k) ?? null, set: async (k, v) => { m.set(k, v); } };
  await st.set('produits/' + B.ANIMATEUR, { slug: B.ANIMATEUR, prixCents: 3990, min: 4 });
  await B.creerBuffetToutSucre(st);
  await B.animateurBuffetToutSucre(st);
  const f = m.get('produits/' + B.SLUG);
  assert.ok(f.sousPhoto.some(l => /39,90 € TTC de l’heure, 4 heures minimum/.test(l)));
  assert.ok(!f.sousPhoto.some(l => /Animateur et livraison/.test(l)));
  assert.deepEqual(f.propositions.map(b => [b.slugs[0], b.coche]), [[B.ANIMATEUR, true]]);
});

test('Buffet tout sucré : fiche déjà en ligne renommée, vidéo churros en premier, macarons ajoutés', async () => {
  const m = new Map(), st = { get: async k => m.get(k) ?? null, set: async (k, v) => { m.set(k, v); } };
  await st.set('produits/' + B.SLUG, { slug: B.SLUG, titre: 'Buffet tout sucré', prixCents: 2390, video: null, photos: [{ src: '/a.webp' }, { src: '/b.webp' }], seoTitre: 'Buffet tout sucré – mignardises et animation | Magnolia' });
  await B.videoBuffetToutSucre(st);
  const f = m.get('produits/' + B.SLUG);
  assert.equal(f.titre, 'Buffet tout sucré avec une animation');
  assert.equal(f.video.src, '/site/v/animations/churros.mp4');
  assert.deepEqual(f.photos.map(x => x.src), ['/a.webp', '/site/c/douceurs/pyramide-macarons-2.webp', '/b.webp']);
  assert.ok(f.seoTitre.length <= 60);
});

test('Buffet tout sucré : fiche réécrite au back-office, on remet photos, vidéo, liste, animateur sans toucher ses textes', async () => {
  const m = new Map(), st = { get: async k => m.get(k) ?? null, set: async (k, v) => { m.set(k, v); } };
  await st.set('produits/' + B.ANIMATEUR, { slug: B.ANIMATEUR, prixCents: 3990, min: 4 });
  const sp = ['Son texte', '- Barbe à papa'];
  await st.set('produits/' + B.SLUG, { slug: B.SLUG, titre: 'Buffet tout sucré avec une animation ', extrait: 'Son extrait', prixCents: 2390, photos: [], video: null, groupes: [], sousPhoto: sp });
  await B.completerBuffetToutSucre(st);
  const f = m.get('produits/' + B.SLUG);
  assert.equal(f.extrait, 'Son extrait'); assert.equal(f.titre, 'Buffet tout sucré avec une animation ');
  assert.deepEqual(f.sousPhoto.slice(0, 2), sp); assert.match(f.sousPhoto.at(-1), /39,90 €/);
  assert.ok(f.photos.length >= 6); assert.equal(f.video.src, '/site/v/animations/churros.mp4');
  assert.equal(f.groupes[0].id, 'animation'); assert.equal(f.groupes[0].liste, true);
  assert.equal(f.propositions[0].coche, true);
});

test('Ordre sur le site : le buffet tout sucré en dernier dans Cocktails & buffets, ordre enregistrable au back-office', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: envDe(dir), noTimers: true, log: silence });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', origin: base, cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j };
  };
  try {
    const c = await app.locals.catalogue.get();
    const L = c.byRub.get('cocktails-buffets');
    assert.ok(!L.some(p => p.slug === B.SLUG)); /* sorti de Cocktails & buffets (2026-12-07) */
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const slugs = [...L.map(p => p.slug)].reverse();
    const r = await call('/api/admin/actions/ordre-rubrique', { method: 'POST', body: { rubrique: 'cocktails-buffets', slugs } });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    const c2 = await app.locals.catalogue.get();
    assert.equal(c2.byRub.get('cocktails-buffets')[0].slug, slugs[0]);
  } finally { srv.close(); }
});

test('Buffet tout sucré (2026-12-07) : fiche en ligne déplacée dans Animations sucrées, vidéo différente de celle des churros', async () => {
  const m = new Map(), st = { get: async k => m.get(k) ?? null, set: async (k, v) => { m.set(k, v); } };
  await st.set('produits/' + B.SLUG, { slug: B.SLUG, titre: 'Buffet tout sucré avec une animation au choix', rubrique: 'cocktails-buffets', autresRubriques: ['douceurs'],
    rangements: { douceurs: 'animations' }, ordres: { 'cocktails-buffets': 12 }, video: { src: '/site/v/animations/churros.mp4' },
    photos: [{ src: '/a.webp' }, { src: 'https://images.pexels.com/photos/36361401/pexels-photo-36361401.jpeg?w=1600' }] });
  assert.equal(await B.douceursBuffetToutSucre(st), true);
  const f = m.get('produits/' + B.SLUG);
  assert.equal(f.rubrique, 'douceurs'); assert.deepEqual(f.autresRubriques, []); assert.equal(f.rangement, 'animations');
  assert.deepEqual(f.ordres, {}); assert.equal(f.titre, 'Buffet tout sucré avec une animation au choix');
  assert.equal(f.video.src, B.VIDEO2.src); assert.deepEqual(f.photos.map(x => x.src), ['/a.webp']);
  for (const x of [B.VIDEO2.src, B.VIDEO2.poster]) assert.ok(fs.existsSync(path.join(__dirname, '../public', x)), x);
  assert.equal(await B.douceursBuffetToutSucre(st), false);
});

test('Buffet tout sucré (2026-12-07) : une phrase sur la vignette si l\'extrait est vide, jamais sur un texte tapé', async () => {
  const m = new Map(), st = { get: async k => m.get(k) ?? null, set: async (k, v) => { m.set(k, v); } };
  await st.set('produits/' + B.SLUG, { slug: B.SLUG, extrait: '' });
  assert.equal(await B.phraseBuffetToutSucre(st), true);
  assert.equal(m.get('produits/' + B.SLUG).extrait, B.PHRASE_VIGNETTE);
  assert.ok(B.PHRASE_VIGNETTE.length <= 110);
  const m2 = new Map(), st2 = { get: async k => m2.get(k) ?? null, set: async (k, v) => { m2.set(k, v); } };
  await st2.set('produits/' + B.SLUG, { slug: B.SLUG, extrait: 'Son texte' });
  await B.phraseBuffetToutSucre(st2);
  assert.equal(m2.get('produits/' + B.SLUG).extrait, 'Son texte');
});
