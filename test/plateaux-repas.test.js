'use strict';
/* Plateaux repas (Jean-Luc, 2026-11-30) : vignette d'accueil, page /plateaux-repas, 10 plateaux en TTC, achat −40 %,
   et interrupteur « Affichée / Masquée » des vignettes d'univers (Catalogue › rubrique) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const P = require('../server/plateaux-repas');

const silence = { log() {}, warn() {}, error() {}, info() {} };
/* deux plateaux antillais tout composés (2026-12-03) retirés, ancien plateau à composer remis : pour tester les fiches d'avant */
async function sansAntillaisDeux(store) { const P = require('../server/plateaux-repas'); await P.annulerAntillaisDeux(store); for (const s of [P.SOLEIL_ACCRAS_SLUG, P.CASE_CREOLE_SLUG, P.MARCHE_CREOLE_SLUG]) await store.delete('produits/' + s); }
const envDe = dir => ({ DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' });

test('prix d’achat = prix de vente − 40 %', () => {
  assert.equal(P.achat(2900), 1740);
  assert.equal(P.achat(3900), 2340);
  assert.equal(P.PLATEAUX.length, 10);
});

test('vignette, page et fiches des plateaux repas ; masquer puis réafficher', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: envDe(dir), noTimers: true, log: silence }); await require('../server/plateaux-repas').annulerGamme8(app.locals.store); await sansAntillaisDeux(app.locals.store); app.locals.catalogue.invalidate(); /* gamme de 8 et deux plateaux antillais (2026-12-03) annulés pour tester toutes les fiches */
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return r;
  };
  try {
    const accueil = await (await fetch(base + '/')).text();
    assert.match(accueil, /href="\/plateaux-repas"/);
    assert.match(accueil, /class="nav-l nav-pr" href="\/plateaux-repas">Plateaux repas</, 'lien du menu du haut (ordinateur et iPad)');
    const c = await app.locals.catalogue.get();
    const rubs = c.rubriques.filter(r => !r.discret).map(r => r.slug);
    assert.equal(rubs.indexOf('plateaux-repas'), rubs.indexOf('coffrets-plateaux') + 1, 'juste après Coffrets & plateaux');
    /* plateaux froids (Jean-Luc, 2026-11-30) : seuls sur le site ; les anciens masqués, fiches gardées */
    const PRm = require('../server/plateaux-repas');
    const TOUS = c.byRub.get('plateaux-repas');
    const DJ = c.bySlug.get('plateau-repas-du-jour'); assert.equal(DJ.rangement, 'plateaux-prestige'); assert.equal(DJ.prixCents, 2300); assert.equal(DJ.coutCents, 1100); /* 23 € / achat 11 € (Jean-Luc, 2026-12-08) */ assert.equal(DJ.titre, 'Le plateau de la semaine (français)'); assert.deepEqual(DJ.groupes.map(g => g.id), ['boisson', 'alcool', 'pain', 'sac']); assert.ok(!DJ.groupes[0].libre && DJ.groupes[0].options.every(o => o.supCents === 0), 'plateau de la semaine : boisson sans alcool offerte, au choix (Jean-Luc, 2026-12-05)');
    for (const n of ['Entrée', 'Plat', 'Fromage', 'Pain', 'Dessert']) assert.ok(DJ.sousPhoto.some(l => l.startsWith('- **' + n)), 'plateau du jour : ' + n);
    const INC = ['plateau-repas-soleil-des-iles', 'plateau-repas-jardin-de-canton', 'plateau-repas-bistrot-du-chef', 'plateau-repas-palais-de-jaipur', 'plateau-repas-saveurs-de-beyrouth', 'plateau-repas-fiesta-de-valence', 'plateau-repas-fleur-de-kyoto', 'plateau-repas-panier-de-bambou', 'plateau-repas-pause-lotus'];
    assert.deepEqual(TOUS.map(p => p.slug).filter(s => !INC.includes(s) && s !== 'plateau-repas-du-jour'), ['plateau-repas-prestige', 'plateau-repas-riviera', 'plateau-repas-escale-oceane', 'plateau-repas-jardin-potager', ...require('../server/plateaux-vegetariens-froids').SLUGS, 'plateau-repas-saveurs-de-katmandou', ...require('../server/plateaux-froids-monde').SLUGS, 'plateau-fruits-de-mer-pour-2', ...require('../server/plateaux-vegetariens').SLUGS], 'Prestige puis les 3 plateaux froids, les 10 froids du 2026-12-02, le plateau de fruits de mer, puis les végétariens et végans du 2026-12-03');
    assert.equal(TOUS.length, 34, '+ Mykonos et Montmartre (2026-12-08) + Pause Lotus (2026-12-03) + 6 végétariens et végans (2026-12-03) ; les 2 incontournables rétablis + Bistrot du chef + Palais de Jaipur + Saveurs de Beyrouth + Fiesta de Valence + Fleur de Kyoto + plateau de fruits de mer + Saveurs de Katmandou + Panier de Bambou');
    { const x = c.bySlug.get('plateau-repas-fleur-de-kyoto'); assert.equal(x.titre, 'Plateau Fleur de Kyoto (japonais)'); assert.equal(x.statut, 'visible'); assert.equal(x.rangement, 'plateaux-jour'); assert.equal(x.prixCents, 2890); assert.equal(x.coutCents, 2003, '22 pièces achetées 15 € TTC (Jean-Luc, 2026-12-08)'); assert.match(x.extrait, /^22 pièces : 7 sushis saumon/); assert.deepEqual(x.groupes.find(g => g.id === 'entree').options.map(o => o.label), ['Salade de chou à la japonaise', 'Soupe miso']);
      assert.deepEqual(x.groupes.map(g => g.id), ['entree', 'dessert', 'couverts', 'boisson', 'alcool', 'sac']); assert.deepEqual(x.groupes.slice(0, 3).map(g => g.options.length), [2, 3, 2]);
      assert.ok(x.groupes[2].options.some(o => o.label === 'Baguettes') && !x.groupes[2].libre && x.groupes[2].par === 'plateau'); assert.ok(x.sousPhoto.some(l => /^- \*\*Couverts au choix/.test(l)));
      for (const s of INC.filter(y => y !== 'plateau-repas-fleur-de-kyoto')) assert.ok(!(c.bySlug.get(s).groupes || []).some(g => g.id === 'couverts'), 'baguettes seulement sur le japonais : ' + s);
      const b = x.groupes[4]; assert.equal(b.id, 'alcool'); assert.ok(b.libre && b.facultatif); assert.ok(b.options.some(o => /Asahi/.test(o.label) && o.supCents === 300)); assert.ok(!b.options.some(o => /Tsingtao/.test(o.label)));
      assert.ok(!x.groupes[3].options.some(o => /Bière/.test(o.label)), 'bières hors des boissons sans alcool');
      assert.ok(x.sousPhoto.some(l => /22 pièces : 7 sushis saumon, 4 California rolls, 7 makis saumon et 4 makis avocat, avec wasabi/.test(l)) && x.sousPhoto.some(l => /Asahi \(33 cl\) 3 € TTC/.test(l)));
      assert.match(x.extrait, /^22 pièces : 7 sushis saumon/); assert.equal(x.description[0], x.extrait); assert.ok(x.sousPhoto.some(l => /^Livré.*sauce soja sucrée/.test(l))); assert.ok(!x.sousPhoto.concat(x.extrait).some(l => /fait maison/i.test(l)));
      assert.equal(x.photos[0].src, '/site/c/plateaux-repas/tradition-francaise-v3.webp'); }
    { const x = c.bySlug.get('plateau-repas-fiesta-de-valence'); assert.equal(x.titre, 'Plateau Fiesta de Valence (espagnol)'); assert.equal(x.prixCents, 1990); assert.equal(x.coutCents, 990); assert.equal(c.bySlug.get('plateau-repas-jardin-potager').prixCents, 2190); assert.equal(c.bySlug.get('plateau-repas-jardin-potager').coutCents, 900); assert.ok(x.chaud);
      assert.deepEqual(x.groupes.map(g => g.id), ['entree', 'boisson', 'alcool', 'pain', 'sac']); assert.ok(x.groupes[0].options.every(o => /empanadas/.test(o.label)));
      assert.ok(x.sousPhoto.some(l => /paella/.test(l)) && x.sousPhoto.some(l => /tarte maison/.test(l))); assert.ok(!x.sousPhoto.concat(x.extrait).some(l => /fait maison|mozza/i.test(l)));
      assert.ok(x.allergenes.includes('Crustacés') && x.allergenes.includes('Gluten')); assert.ok(x.photos.concat(x.photosOrigine).every(ph => fs.existsSync(path.join(__dirname, '..', 'public', ph.src)))); }
    { const x = c.bySlug.get('plateau-repas-saveurs-de-beyrouth'); assert.equal(x.titre, 'Plateau Saveurs de Beyrouth (libanais)'); assert.equal(x.prixCents, 2890); assert.equal(x.coutCents, 1500); assert.ok(x.chaud);
      assert.deepEqual(x.groupes.map(g => g.id), ['entree', 'plat', 'accompagnement', 'dessert', 'boisson', 'alcool', 'pain', 'sac']); assert.deepEqual(x.groupes.slice(0, 4).map(g => g.options.length), [4, 3, 2, 2]);
      assert.ok(x.groupes.slice(0, 4).every(g => g.par === 'plateau' && !g.libre)); assert.ok(x.groupes[4].libre && x.groupes[4].options.every(o => o.supCents === 150), 'softs 1,50 € (2026-12-08)');
      assert.ok(!x.sousPhoto.some(l => /Tsingtao|boisson comprise/i.test(l))); assert.ok(x.sousPhoto.some(l => /pita/.test(l)) && x.sousPhoto.some(l => /houmous et taboulé/.test(l)));
      assert.ok(x.allergenes.includes('Sésame') && x.allergenes.includes('Gluten')); assert.ok(x.photos.concat(x.photosOrigine).every(ph => fs.existsSync(path.join(__dirname, '..', 'public', ph.src)))); assert.match(x.photos[0].src, /\/bols-kraft\//, 'photo en bol kraft (2026-12-07)'); }
    { const x = c.bySlug.get('plateau-repas-palais-de-jaipur'); assert.deepEqual(x.groupes.map(g => g.id), ['entree', 'plat', 'accompagnement', 'dessert', 'boisson', 'alcool', 'pain', 'sac']); assert.deepEqual(x.groupes.slice(0, 4).map(g => g.options.length), [3, 2, 3, 3], 'riz pulao ajouté (2026-12-03)'); assert.equal(x.coutCents, 3141 - 275, "prix d’achat réel du plateau le plus cher (2026-12-07)"); assert.ok(!x.sousPhoto.some(l => /Tsingtao|boisson comprise/i.test(l))); }
    { const b = c.bySlug.get('plateau-repas-bistrot-du-chef'); assert.equal(b.coutCents, 1374); assert.ok(b.chaud); assert.match(b.extrait, /^À réchauffer 2 min(utes)? au micro-ondes/); assert.deepEqual(b.groupes.map(g => g.id), ['boisson', 'alcool', 'pain', 'sac']); assert.ok(b.photos.every(x => fs.existsSync(path.join(__dirname, '..', 'public', x.src)))); }
    for (const s of INC) { const x = c.bySlug.get(s); assert.equal(x.statut, 'visible'); assert.ok(!x.redirigeVers); assert.equal(x.rangement, 'plateaux-jour'); assert.match(x.titre, /^Plateau (de )?[A-Z]/); assert.doesNotMatch(x.titre, /Plateau repas/); assert.equal(x.prixCents, { 'plateau-repas-bistrot-du-chef': 2390, 'plateau-repas-palais-de-jaipur': 4090, 'plateau-repas-saveurs-de-beyrouth': 2890, 'plateau-repas-fiesta-de-valence': 1990, 'plateau-repas-fleur-de-kyoto': 2890, 'plateau-repas-pause-lotus': 2290 }[x.slug] || 2390); }
    assert.equal(c.bySlug.get('plateau-repas-tradition-francaise').statut, 'masque');
    for (const sl of INC.filter(x => x !== 'plateau-repas-fleur-de-kyoto')) assert.ok(c.bySlug.get(sl).sousPhoto.some(l => l.includes(PRm.MENTION_MICRO_ONDES)), 'mention micro-ondes : ' + sl);
    for (const x of TOUS.filter(y => !y.bientot)) { const g = x.groupes.find(y => y.id === (x.slug === 'plateau-repas-prestige' ? 'boisson' : 'alcool')); assert.ok(g.options.some(o => (['plateau-repas-palais-de-jaipur', 'plateau-repas-saveurs-de-katmandou'].includes(x.slug) ? /Kingfisher/ : /Heineken/).test(o.label)), 'bière au choix : ' + x.slug); }
    /* plateau indien : bière indienne Kingfisher 3 € (achat 1,50 €) à la place de la Heineken (Jean-Luc, 2026-12-02) */
    { const a = c.bySlug.get('plateau-repas-palais-de-jaipur').groupes.find(y => y.id === 'alcool'); assert.ok(!a.options.some(o => /Heineken/.test(o.label)));
      const k = a.options.find(o => /Kingfisher/.test(o.label)); assert.equal(k.supCents, 300); assert.equal(k.coutCents, 150);
      assert.ok(c.bySlug.get('plateau-repas-palais-de-jaipur').sousPhoto.some(l => /Kingfisher \(33 cl\) 3 € TTC/.test(l)) && !c.bySlug.get('plateau-repas-palais-de-jaipur').sousPhoto.some(l => /Heineken/.test(l)));
      const f = c.bySlug.get('biere-indienne-kingfisher-33-cl'); assert.equal(f.rubrique, 'boissons'); assert.equal(f.prixCents, 300); assert.equal(f.coutCents, 150); }
    /* boissons alcoolisées séparées (Jean-Luc, 2026-12-02) : bières + 4 bouteilles 75 cl + glaçons, mention abus d'alcool */
    for (const x of TOUS.filter(p => p.slug !== 'plateau-repas-prestige' && p.slug !== 'plateau-repas-du-jour' /* plateau de la semaine : boisson offerte, alcool hors présentation (2026-12-05, test/stock-plateaux.test.js) */ && !p.bientot)) { const s = x.groupes.find(y => y.id === 'boisson'), a = x.groupes.find(y => y.id === 'alcool');
      assert.equal(s.titre, 'Boissons sans alcool'); assert.ok(!s.options.some(o => /biere/.test(o.id)), x.slug); assert.equal(a.titre, 'Boissons alcoolisées'); assert.match(a.aide, /abus d’alcool est dangereux/);
      for (const id of ['bouteille-vin-rouge', 'bouteille-vin-blanc', 'bouteille-vin-rose', 'bouteille-champagne-andre-diligent']) { const o = a.options.find(y => y.id === id); assert.ok(o && o.supCents > 0 && o.tva === 20 && o.unite === 'bouteille', x.slug + ' ' + id); }
      const gl = a.options.find(y => y.id === 'paquet-glacons-1-kg'); assert.equal(gl.supCents, 200); assert.equal(gl.coutCents, 50);
      assert.ok(x.sousPhoto.some(l => /abus d’alcool/.test(l)) && x.sousPhoto.some(l => /^- \*\*Boissons alcoolisées en supplément/.test(l)), x.slug); }
    { const gl = c.bySlug.get('paquet-de-glacons-1-kg'); assert.equal(gl.rubrique, 'boissons'); assert.equal(gl.prixCents, 200); assert.equal(gl.coutCents, 50); assert.equal(gl.statut, 'visible'); }
    for (const x of TOUS.filter(p => !INC.includes(p.slug) && p.slug !== 'plateau-repas-du-jour' && p.slug !== 'plateau-fruits-de-mer-pour-2' && p.slug !== 'plateau-repas-saveurs-de-katmandou' && !require('../server/plateaux-froids-monde').SLUGS.includes(p.slug) && !require('../server/plateaux-vegetariens-froids').SLUGS.includes(p.slug) && !require('../server/plateaux-vegetariens').SLUGS.includes(p.slug) && !p.bientot)) { assert.ok(x.coutCents > 0 && x.coutCents <= Math.round(x.prixCents * 0.6), "achat inchangé, prix monté le 2026-12-03"); assert.ok(x.froid); assert.deepEqual(x.groupes.map(g => g.id), x.slug === 'plateau-repas-prestige' ? ['entree', 'plat', 'boisson', 'pain', 'sac'] : ['boisson', 'alcool', 'pain', 'sac']);
      assert.ok(fs.existsSync(path.join(__dirname, '..', 'public', x.photos[0].src)), x.slug); assert.ok(x.sousPhoto.some(l => /^- \*\*Fromage\*\*/.test(l)) && x.sousPhoto.some(l => /^- \*\*Dessert\*\*/.test(l))); }
    assert.equal(c.bySlug.get('plateau-repas-prestige').prixCents, 4500);
    { const g = c.bySlug.get('plateau-repas-prestige').groupes; assert.deepEqual(g.slice(0, 2).map(y => y.options.length), [2, 2]); assert.ok(g[0].options.some(o => /[Ss]aumon/.test(o.label))); assert.deepEqual(g[1].options.map(o => o.label.split(' :')[0]), ['Viande', 'Poisson']);
      const b = g[2]; assert.equal(b.id, 'boisson'); assert.ok(!b.libre && !b.facultatif); assert.ok(b.options.every(o => !o.supCents), 'boisson incluse'); assert.equal(b.options.filter(o => /^Demi-bouteille de vin (rouge|blanc|rosé)/.test(o.label)).length, 3);
      for (const sl of ['demi-bouteille-vin-rouge-37-5-cl', 'demi-bouteille-vin-blanc-37-5-cl', 'demi-bouteille-vin-rose-37-5-cl']) { const d = c.bySlug.get(sl); assert.equal(d.rubrique, 'boissons'); assert.equal(d.prixCents, /rouge/.test(sl) ? 1290 : /blanc/.test(sl) ? 990 : 890); assert.ok(fs.existsSync(path.join(__dirname, '..', 'public', d.photos[0].src)), sl); }
      assert.ok(c.bySlug.get('plateau-repas-prestige').sousPhoto.some(l => /^- \*\*Boisson incluse/.test(l)) && !c.bySlug.get('plateau-repas-prestige').sousPhoto.some(l => /supplément/.test(l))); } assert.equal(c.bySlug.get('plateau-repas-prestige').photosOrigine[0].src, '/site/c/plateaux-repas/prestige-belle-epoque.webp', 'photo de Jean-Luc'); assert.match(c.bySlug.get('plateau-repas-prestige').photos.map(x => x.src).join(' '), /bols-kraft/, 'brouillon : même photo pour tous les plateaux (2026-12-01)'); assert.equal(c.bySlug.get('plateau-repas-du-jour').photos[0].src, '/site/c/plateaux-repas/bols-kraft/plateau-du-jour-volaille-bol-kraft.webp', 'photo de Jean-Luc du 2026-12-08'); assert.equal(c.bySlug.get('plateau-repas-prestige').rangement, 'plateaux-froids'); assert.ok(c.bySlug.get('plateau-repas-prestige').chaud); assert.equal(c.bySlug.get('plateau-repas-prestige').titre, 'Plateau Prestige (français)'); assert.equal(c.bySlug.get('plateau-repas-riviera').titre, 'Plateau Riviera (français)'); assert.equal(c.bySlug.get('plateau-repas-jardin-potager').regime, 'vegetarien');
    for (const x of TOUS.filter(p => !INC.includes(p.slug) && p.slug !== 'plateau-repas-du-jour' && p.slug !== 'plateau-fruits-de-mer-pour-2' && p.slug !== 'plateau-repas-saveurs-de-katmandou' && !require('../server/plateaux-vegetariens').SLUGS.includes(p.slug) && !p.bientot)) assert.equal(x.rangement, 'plateaux-froids');
    const ANC = c.produits.filter(p => p.rubrique === 'plateaux-repas' && !require('../server/plateaux-froids-monde').SLUGS.includes(p.slug) && !require('../server/plateaux-vegetariens').SLUGS.includes(p.slug) && !require('../server/plateaux-vegetariens-froids').SLUGS.includes(p.slug) && !PRm.FROIDS_SLUGS.includes(p.slug) && p.slug !== PRm.BISTROT_SLUG && p.slug !== PRm.INDIEN_SLUG && p.slug !== PRm.LIBANAIS_SLUG && p.slug !== PRm.ESPAGNOL_SLUG && p.slug !== PRm.JAPONAIS_SLUG && p.slug !== PRm.NEPALAIS_SLUG && p.slug !== 'plateau-repas-panier-de-bambou' && p.slug !== 'plateau-repas-pause-lotus' && p.slug !== PRm.DU_JOUR_SLUG && p.slug !== 'plateau-fruits-de-mer-pour-2' && !p.bientot && !PRm.horsDuMois(p));
    assert.equal(ANC.length, 7); for (const x of ANC.filter(p => !INC.includes(p.slug))) { assert.equal(x.statut, 'masque', x.slug); assert.equal(x.redirigeVers, '/plateaux-repas'); }
    const L = ANC;
    assert.equal(L[0].slug, 'plateau-repas-soleil-des-iles', 'le plateau antillais en premier');
    assert.equal(L[1].slug, 'plateau-repas-jardin-de-canton', 'puis le plateau chinois');
    for (const x of L.slice(0, 2)) { assert.equal(x.prixCents, 2390); assert.equal(x.coutCents, 880); if (!['plateau-repas-soleil-des-iles', 'plateau-repas-jardin-de-canton'].includes(x.slug)) assert.equal(x.photos[0].src, '/site/c/plateaux-repas/plateau-du-jour.webp'); }
    for (const x of L.slice(2)) if (x.slug !== 'plateau-repas-tradition-francaise') assert.match((x.photosOrigine || x.photos)[0].src, /-v2\.webp$/, 'photo de Jean-Luc : ' + x.slug);
    for (const x of L) { const g = (x.groupes || []).find(y => y.id === 'boisson'), a = (x.groupes || []).find(y => y.id === 'alcool'); assert.ok(g && a, 'boissons : ' + x.slug); assert.equal(g.options.length, 5); assert.equal(a.options.length, x.slug === 'plateau-repas-jardin-de-canton' ? 7 : 6); assert.ok(a.options.some(o => o.label === 'Bière Heineken (canette 33 cl)' && o.supCents === 300 && o.coutCents === 150), 'bière + 3 € : ' + x.slug); assert.equal(a.options.some(o => /Tsingtao/.test(o.label) && o.supCents === 300), x.slug === 'plateau-repas-jardin-de-canton', 'Tsingtao seulement sur le chinois : ' + x.slug); assert.equal(x.sousPhoto.some(l => /Tsingtao/.test(l)), x.slug === 'plateau-repas-jardin-de-canton'); assert.ok(g.options.every(o => o.supCents === 150), 'softs + 1,50 € (2026-12-08) : ' + x.slug); assert.ok(g.facultatif && g.libre && a.facultatif && a.libre); assert.ok(!/boisson au choix|boisson comprise/i.test(x.extrait || ''), 'extrait : ' + x.slug); assert.ok(x.sousPhoto.some(l => /^- \*\*Boissons alcoolisées.*Heineken/.test(l)), 'ligne boisson : ' + x.slug); assert.equal(g.mode, 'quantites'); assert.equal(g.par, 'plateau'); assert.ok(x.sousPhoto.some(l => /^- \*\*Boissons sans alcool en supplément\*\* : 1,50 € TTC/.test(l))); }
    { const a = L[0]; assert.deepEqual(a.groupes.map(g => g.id), ['entree', 'plat', 'dessert', 'boisson', 'alcool', 'pain', 'sac'], 'antillais : entrée, plat, dessert, boisson au choix');
      for (const g of a.groupes.slice(0, 4)) { assert.equal(g.mode, 'quantites'); assert.equal(g.par, 'plateau'); if (g.id !== 'boisson') assert.ok(g.options.every(o => !o.supCents)); }
      assert.equal(a.groupes[0].options.length, 4); assert.equal(a.groupes[1].options.length, 4); /* 2026-12-03 : « 2 samoussas » retiré, poulet boucané ajouté */ assert.equal(a.groupes[2].options.length, 3); assert.equal(a.prixCents, 2390);
      for (const t of ['Entrée au choix', 'Plat au choix', 'Pain', 'Dessert au choix', 'Boissons sans alcool en supplément', 'Boissons alcoolisées en supplément']) assert.ok(a.sousPhoto.some(l => l.startsWith('- **' + t + '**')), t);
      assert.ok(a.sousPhoto.join(' ').includes('rougail saucisse')); }
    for (const x of L) { const g = x.groupes.find(y => y.id === 'pain'); assert.ok(g && g.libre && g.facultatif, 'petit pain en supplément : ' + x.slug); assert.equal(g.options[0].supCents, 100); }
    for (const x of L) { const g = x.groupes.find(y => y.id === 'sac'); assert.ok(g && g.libre && g.facultatif && g.parN === 6, 'sac isotherme : ' + x.slug); assert.equal(g.options[0].supCents, 1500); assert.equal(g.options[0].coutCents, 500); }
    { const ch = c.bySlug.get('plateau-repas-jardin-de-canton'), fr = c.bySlug.get('plateau-repas-tradition-francaise');
      assert.deepEqual(ch.groupes.map(g => g.id), ['entree', 'plat', 'accompagnement', 'dessert', 'boisson', 'alcool', 'pain', 'sac'], 'chinois à composer');
      assert.deepEqual(fr.groupes.map(g => g.id), ['entree', 'plat', 'dessert', 'boisson', 'alcool', 'pain', 'sac'], 'français à composer');
      assert.equal(ch.groupes[0].options.length, 4); assert.equal(ch.groupes[1].options.length, 4); assert.ok(ch.groupes[3].options.some(o => /Litchis/.test(o.label)));
      assert.equal(fr.groupes[1].options.length, 3); assert.ok(fr.groupes[2].options.some(o => o.label === '4 petits fours'));
      assert.equal(ch.prixCents, 2390); assert.equal(fr.prixCents, 3000);
      assert.ok(ch.sousPhoto.some(l => /Entrée au choix/.test(l))); assert.ok(fr.sousPhoto.some(l => /cabillaud/.test(l))); assert.ok(!fr.sousPhoto.includes('Sans gluten.')); }
    for (const [sl, f] of [['soleil-des-iles', 'soleil-des-iles-table'], ['jardin-de-canton', 'jardin-de-canton-blanc'], ['tradition-francaise', 'tradition-francaise-v3']]) assert.equal((c.bySlug.get('plateau-repas-' + sl).photosOrigine || c.bySlug.get('plateau-repas-' + sl).photos)[0].src, `/site/c/plateaux-repas/${f}.webp`, 'photo de Jean-Luc : ' + sl);
    { const sac = c.bySlug.get('sac-isotherme-magnolia-6-plateaux'); assert.ok(sac, 'sac isotherme au catalogue location'); assert.equal(sac.rubrique, 'mobilier-a-la-location'); assert.equal(sac.prixCents, 1500); assert.equal(sac.coutCents, 500); }
    assert.match(accueil, /data-vignette="\/site\/v\/accueil\/plateaux-repas\.mp4/);
    for (const p of L.slice(2)) {
      assert.equal(p.min, 1); assert.equal(p.delaiCommande, 'la veille avant midi pour le lendemain'); assert.equal(p.minCommandeCents, 10000); assert.ok(p.coutCents > 0 && p.coutCents <= Math.round(p.prixCents * 0.6));
      assert.ok(p.photos[0].src.startsWith('/site/c/plateaux-repas/') && fs.existsSync(path.join(__dirname, '..', 'public', p.photos[0].src)), p.slug);
    }
    const r = await fetch(base + '/plateaux-repas');
    assert.equal(r.status, 200);
    const page = await r.text();
    assert.match(page, /Les plateaux repas/);
    assert.doesNotMatch(page, /À partir de <b>/, 'plus de « À partir de 19,90 € » dans le bandeau (2026-12-01)'); assert.match(page, /partage-plateaux-case-creole\.jpg\?v=/); assert.doesNotMatch(page, /Dès 19,90/); assert.doesNotMatch(page, /boisson comprise/i); assert.doesNotMatch(page, /Nos plateaux du mois|Nos incontournables/, 'une seule grille « Nos plateaux repas » (2026-12-01)'); assert.match(page, /<span class="card-pave">Prêt à déguster<\/span>/); assert.match(page, /<span class="card-pave">Plat à réchauffer<\/span>/); assert.match(page, /Commander mon plateau de la semaine/);
    { const iP = page.indexOf('id="plateaux-prestige"'), iF = page.indexOf('id="plateaux-jour"');
      assert.ok(iP > 0 && iF > iP, 'plateau du jour puis plateaux du mois'); assert.ok(page.indexOf('Plateau Prestige') > iF, 'Prestige dans les plateaux repas'); assert.match(page, /<h2>Nos plateaux repas<\/h2><div class="lpp-mo-l"><p class="lpp-mo">[^<]*<span[^>]*>🔥<\/span>[^<]*2 minutes de chauffe[^<]*<\/p>(<div class="lpp-filtre"[^]*?<\/div>)?<\/div>(<p class="lpp-f-vide"[^]*?<\/p>)?<div class="cards/, 'pastille 2 minutes de chauffe gardée, puis la grille');
      for (const n of ['Plateau Riviera', 'Plateau Escale océane', 'Plateau Jardin potager', 'Plateau Prestige', 'Le plateau de la semaine']) assert.ok(page.includes(n), n);
      assert.doesNotMatch(page, /Tradition française|Nos plateaux de /, 'anciens plateaux retirés');
      assert.ok(page.indexOf('Soleil des îles') > iF && page.indexOf('Soleil des îles') < page.indexOf('Plateau Riviera'), 'plateaux du mois à la suite des autres');
      assert.doesNotMatch(page, /Entrée, plat, fromage et dessert dans un plateau individuel/, 'phrase retirée du bandeau'); }
    { const rr = await fetch(base + '/plateaux-repas/plateau-repas-soir-de-fete', { redirect: 'manual' }); assert.equal(rr.status, 301); assert.equal(rr.headers.get('location'), '/plateaux-repas'); }
    assert.doesNotMatch(page, /\bHT\b/);
    assert.match(page, /<b>entre 10\sh et 11\sh<\/b>, ou <b>entre 11\sh et 12\sh<\/b> \(sans rendez-vous\)/); assert.doesNotMatch(page, /[89]\sh\s30/); assert.match(page, /De 8 à 15 km<\/b> : livraison <b>15 € TTC/); assert.doesNotMatch(page, /nous consulter/i); assert.match(page, /<b>caisses frigorifiques<\/b>/); assert.doesNotMatch(page, /forfait livraison/i);
    const fiche = await (await fetch(base + '/plateaux-repas/plateau-repas-prestige')).text();
    assert.match(fiche, /class="pr-matin"/, 'encadré livraison du matin sur la fiche');
    { const lp = await (await fetch(base + '/plateaux-repas')).text();
      assert.match(lp, /<h1>Les plateaux repas Magnolia Traiteur<\/h1>/, 'grand titre');
      assert.match(lp, /<title>Plateau repas Essonne \(91\)/); assert.match(lp, /Villebon, Massy, Palaiseau, Saclay, Courtab/);
      assert.match(lp, /lpp-atouts/); assert.ok(lp.indexOf('lp-defile') < lp.indexOf('Ils nous confient les déjeuners') && lp.indexOf('Ils nous confient les déjeuners') < lp.indexOf('lpp-atouts'), 'logos clients sous la bande orange'); assert.match(lp, /FAQPage/); assert.match(lp, /id="coffrets-a-partager"/); assert.match(lp, /id="zone-de-livraison"/);
      assert.ok(lp.indexOf('id="plateaux-jour"') < lp.indexOf('id="coffrets-a-partager"'), 'coffrets sous les plateaux froids');
      assert.doesNotMatch(lp, /2 500/); }
    assert.match(fiche, /data-livr-plateaux/); assert.doesNotMatch(fiche, /2 500/, 'pas de « offerte au-delà de 2 500 € » sur les plateaux');
    assert.match(fiche, /foie gras/);
    assert.match(fiche, /dès 3 plateaux ou 100 €/); /* 3 plateaux OU 100 € (Jean-Luc, 2026-12-03) */ assert.match(fiche, /minCmd(&quot;|")?:10000/); assert.match(page, /100 € de commande/); assert.match(page, /Zone de livraison de nos plateaux repas/); assert.match(page, /data-zp-map/); assert.match(page, /zone-plateaux\.js/); assert.match(page, /Vérifier mon adresse/); assert.match(page, /Au-delà de 25 km<\/b> : sur devis/); assert.match(fiche, /San Pellegrino/); assert.match(fiche, /Boisson/); assert.doesNotMatch(fiche + page, /plateaus/i, 'pluriel en x');

    /* interrupteur : masquée → plus de vignette, plus de page, plus de fiches ; réaffichée → tout revient */
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    const rub = await (await call('/api/admin/rubriques')).json().then(l => l.find(x => x.slug === 'plateaux-repas'));
    assert.equal((await call('/api/admin/rubriques/plateaux-repas', { method: 'PUT', body: { ...rub, statut: 'masque' } })).status, 200);
    assert.doesNotMatch(await (await fetch(base + '/')).text(), /href="\/plateaux-repas"/);
    assert.equal((await fetch(base + '/plateaux-repas')).status, 404);
    assert.equal((await fetch(base + '/plateaux-repas/plateau-repas-riviera')).status, 404);
    assert.doesNotMatch(await (await fetch(base + '/boutique?q=stracciatella')).text(), /plateau-repas-soir-de-fete/);
    assert.equal((await call('/api/admin/rubriques/plateaux-repas', { method: 'PUT', body: { ...rub, statut: 'visible' } })).status, 200);
    assert.match(await (await fetch(base + '/')).text(), /href="\/plateaux-repas"/);
    assert.equal((await fetch(base + '/plateaux-repas/plateau-repas-riviera')).status, 200);

    /* vignette Lieux masquée : les pages Lieux ne sont plus accessibles */
    const lieux = await (await call('/api/admin/rubriques')).json().then(l => l.find(x => x.slug === 'lieux'));
    if (lieux) {
      await call('/api/admin/rubriques/lieux', { method: 'PUT', body: { ...lieux, statut: 'masque' } });
      assert.equal((await fetch(base + '/lieux')).status, 404);
    }
  } finally { srv.close(); }
});

test('anciens noms renommés une fois : nouvelle adresse, minimum 3, commande 48 h', async () => {
  const docs = new Map();
  const store = {
    async get(k) { return docs.get(k) ?? null; }, async set(k, v) { docs.set(k, v); }, async delete(k) { docs.delete(k); },
    async list(pre) { return [...docs].filter(([k]) => k.startsWith(pre + '/')).map(([k, data]) => ({ id: k.slice(pre.length + 1), data })); },
  };
  /* état laissé par la première version : anciens noms, minimum 5, commande la veille */
  await store.set('_migr/plateauxRepas1', { at: 'x' });
  await store.set('rubriques/plateaux-repas', { ...P.RUBRIQUE, chapo: 'Entrée, plat, fromage et dessert dans un joli plateau en bois : le déjeuner de réunion livré prêt à déguster, 7 j/7.', photoAccueil: '/site/c/plateaux-repas/table-francaise.webp' });
  await store.set('produits/plateau-repas-escale-nordique', { id: 'plateau-repas-escale-nordique', rubrique: 'plateaux-repas', slug: 'plateau-repas-escale-nordique', titre: 'Plateau repas · Escale nordique', min: 5, prixCents: 3200,
    photos: [{ src: '/site/c/plateaux-repas/escale-nordique.webp' }], sousPhoto: ['x', 'À commander au plus tard la veille avant 16 h. Minimum 5 plateaux.'] });
  await P.initPlateauxRepas(store);
  assert.equal(await store.get('produits/plateau-repas-escale-nordique'), null);
  const n = await store.get('produits/plateau-repas-cap-au-nord');
  assert.equal(n.titre, 'Plateau repas · Cap au Nord'); assert.equal(n.min, 1); assert.equal(n.delaiCommande, 'la veille avant midi pour le lendemain');
  assert.equal(n.photosOrigine[0].src, '/site/c/plateaux-repas/cap-au-nord-v2.webp'); assert.equal(n.photos[0].src, '/site/c/plateaux-repas/tradition-francaise-v3.webp');
  assert.match(n.sousPhoto.join(' '), /la veille avant midi pour le lendemain/);
  const r = await store.get('rubriques/plateaux-repas');
  assert.match(r.chapo, /veille avant midi pour le lendemain.*100 €/); assert.equal(r.photoAccueilOrigine, '/site/c/plateaux-repas/tradition-francaise.webp'); assert.equal(r.photoAccueil, '/site/c/plateaux-repas/tradition-francaise-v3.webp');
});

test('plateau antillais déjà créé à 29 € : passe à 19,90 € (achat 8 € HT) ; plateau chinois ajouté', async () => {
  const docs = new Map();
  const store = { async get(k) { return docs.get(k) ?? null; }, async set(k, v) { docs.set(k, v); }, async delete(k) { docs.delete(k); }, async list() { return []; } };
  for (const m of ['plateauxRepas1', 'plateauxRepas2', 'plateauRepasAntillais1']) await store.set('_migr/' + m, { at: 'x' });
  await store.set('produits/' + P.ANTILLAIS.slug, { slug: P.ANTILLAIS.slug, prixCents: 2900, coutCents: null });
  await P.initPlateauxRepas(store);
  const a = await store.get('produits/' + P.ANTILLAIS.slug);
  assert.equal(a.prixCents, 1990); assert.equal(a.coutCents, 880);
  assert.equal((await store.get('produits/' + P.CHINOIS.slug)).prixCents, 1990);
});

test('livraison des plateaux offerte à moins de 8 km du laboratoire', () => {
  const L = require('../public/js/livraison-paliers');
  assert.equal(L.ZONE_PLATEAUX.rayonKm, 8);
  assert.ok(L.plateauxOfferts(16)); assert.ok(L.plateauxOfferts(21)); assert.ok(!L.plateauxOfferts(22)); assert.ok(!L.plateauxOfferts(0));
});

test('plateaux du mois : 3 fixes, titre du mois, plateaux hors de leurs mois retirés du site', async () => {
  const PR = require('../server/plateaux-repas');
  assert.equal(PR.moisLibelle('2027-01'), 'janvier 2027');
  assert.ok(PR.horsDuMois({ moisPlateau: ['2026-12'] }, '2027-01')); assert.ok(!PR.horsDuMois({ moisPlateau: [] }, '2027-01')); assert.ok(!PR.horsDuMois({ moisPlateau: ['2027-01'] }, '2027-01'));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: envDe(dir), noTimers: true, log: silence }); await require('../server/plateaux-repas').annulerGamme8(app.locals.store); await sansAntillaisDeux(app.locals.store); app.locals.catalogue.invalidate(); /* gamme de 8 et deux plateaux antillais (2026-12-03) annulés pour tester toutes les fiches */
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const store = app.locals.store || require('../server/store');
    let c = await app.locals.catalogue.get();
    /* depuis les plateaux froids (2026-11-30), les plateaux du jour et du mois sont tous masqués, adresse redirigée */
    const L = c.produits.filter(p => p.rubrique === 'plateaux-repas');
    for (const p of L.filter(p => ['plateaux-jour', 'plateaux-repas'].includes(p.rangement) && !['plateau-repas-soleil-des-iles', 'plateau-repas-jardin-de-canton', 'plateau-repas-bistrot-du-chef', 'plateau-repas-palais-de-jaipur', 'plateau-repas-saveurs-de-beyrouth', 'plateau-repas-fiesta-de-valence', 'plateau-repas-fleur-de-kyoto', 'plateau-repas-saveurs-de-katmandou', 'plateau-repas-panier-de-bambou', 'plateau-repas-pause-lotus', ...require('../server/plateaux-vegetariens').SLUGS].includes(p.slug))) assert.equal(p.statut, 'masque', p.slug);
    const page = await (await fetch(base + '/plateaux-repas')).text();
    assert.doesNotMatch(page, new RegExp('Nos plateaux de ' + PR.moisLibelle())); assert.doesNotMatch(page, /Nos trois plateaux standard/);
    assert.equal(c.byRub.get('plateaux-repas').length, 34); /* + Mykonos et Montmartre (2026-12-08), + Pause Lotus, + 6 végétariens et végans (2026-12-03) */
  } finally { srv.close(); }
});

test('plateaux composés un par un : totaux par plat pour la cuisine sur le bon de préparation', () => {
  const PREP = require('../server/prepa');
  const l = (n, e, p) => ({ type: 'produit', produit: 'plateau-repas-jardin-de-canton', designation: 'Plateau repas · Jardin de Canton', qteDevis: 1, note: 'Plateau ' + n, items: [{ groupe: 'Entrée', nom: e, n: 1 }, { groupe: 'Plat', nom: p, n: 1 }] });
  const h = PREP.totauxDoc([l(1, '3 nems aux légumes', 'Poulet au curry'), l(2, '3 raviolis aux légumes', 'Poulet au curry'), l(3, '3 nems aux légumes', 'Porc aigre-doux')]);
  assert.match(h, /Totaux pour la cuisine/); assert.match(h, /3 plateaux/); assert.match(h, /2 × 3 nems aux légumes/); assert.match(h, /2 × Poulet au curry/); assert.match(h, /1 × Porc aigre-doux/);
  assert.equal(PREP.totauxDoc([l(1, 'a', 'b')]), '', 'un seul plateau : pas de totaux');
});

test('plateau de fruits de mer pour 2 : fiche, prix, section, livré le samedi', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: envDe(dir), noTimers: true, log: silence });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const c = await app.locals.catalogue.get();
    const p = c.bySlug.get('plateau-fruits-de-mer-pour-2');
    assert.equal(p.prixCents, 9500); assert.equal(p.coutCents, 5300); assert.ok(p.sousPhoto.includes('- **Crevettes roses** : 6 crevettes roses cuites') && p.sousPhoto.includes('- **Bulots** : 300 g de bulots cuits')); assert.ok(p.sousPhoto.some(l => /6 crevettes roses/.test(l)) && p.sousPhoto.some(l => /300 g de bulots/.test(l)) && p.sousPhoto.some(l => /90 g/.test(l)) && p.sousPhoto.some(l => /pain de seigle/.test(l)));
    { const ps = c.bySlug.get('pain-de-seigle'); assert.equal(ps.prixCents, 400); assert.equal(ps.coutCents, 200); assert.equal(ps.rubrique, 'grand-large'); } assert.ok(p.sousPhoto.some(l => /tarama au saumon/.test(l)) && p.sousPhoto.some(l => /beurre salé/.test(l)) && /tarama/.test(p.extrait)); assert.equal(p.photos[0].src, '/site/c/plateaux-repas/fruits-de-mer/dome-cristal.webp'); assert.ok(!p.photos.some(ph => /fruits-de-mer\/plateau\.webp/.test(ph.src))); assert.equal(p.minCommandeCents, 9500); assert.equal(p.rangement, 'plateaux-mer');
    assert.equal(p.titre, 'Plateau de fruits de mer pour 2 (français)'); assert.equal(p.samedi, true);
    assert.ok(!p.sousPhoto.some(l => /[Hh]omard|[Bb]igorneaux|[Pp]alourdes/.test(l)) && p.sousPhoto.some(l => /12 huîtres de pleine mer/.test(l)) && !p.sousPhoto.some(l => /[Ll]angoustines/.test(l)) && p.sousPhoto.some(l => /crevettes grises/.test(l)) && p.sousPhoto.some(l => /bulots/.test(l)));
    assert.ok(p.sousPhoto.some(l => /rince-doigts/.test(l)) && p.sousPhoto.some(l => /caisse isotherme/.test(l)));
    const CMDP = require('../server/commande-plateaux');
    assert.equal(CMDP.regleJour('2026-12-05', [p]), '', 'samedi : livré');
    assert.match(CMDP.regleJour('2026-12-06', [p]), /dimanche/);
    assert.match(CMDP.regleJour('2026-12-05', [c.bySlug.get('plateau-repas-riviera')]), /samedi/);
    const page = await (await fetch(base + '/plateaux-repas')).text();
    assert.doesNotMatch(page, /id="plateaux-mer"/, 'plus de section à part : avec les coffrets à partager (2026-12-08)');
    { const i = page.indexOf('id="coffrets-a-partager"'), j = page.indexOf('href="/plateaux-repas/plateau-fruits-de-mer-pour-2"'); assert.ok(i > 0 && j > i, 'plateau de fruits de mer dans « Nos coffrets à partager »'); }
    const fiche = await (await fetch(base + '/plateaux-repas/plateau-fruits-de-mer-pour-2')).text();
    assert.match(fiche, /du lundi au samedi \(pas le dimanche\)/);
  } finally { srv.close(); }
});

/* Jean-Luc (2026-12-02) : spécialité népalaise ajoutée en « Bientôt disponible », contenu à venir */
test('plateau népalais : drapeau, photo, ouvert à la commande (entrée, plat, dessert au choix)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: envDe(dir), noTimers: true, log: silence }); await require('../server/plateaux-repas').annulerGamme8(app.locals.store); await sansAntillaisDeux(app.locals.store); app.locals.catalogue.invalidate(); /* gamme de 8 et deux plateaux antillais (2026-12-03) annulés pour tester toutes les fiches */
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const c = await app.locals.catalogue.get();
    const p = c.bySlug.get('plateau-repas-saveurs-de-katmandou');
    assert.ok(p && !p.bientot && p.statut === 'visible' && p.prixCents === 4490 && p.coutCents === 3439 - 275 /* emballage bols kraft 2,10 € (2026-12-08) */ && p.origine === 'népalais');
    assert.deepEqual(p.groupes.slice(0, 3).map(g => g.id), ['entree', 'plat', 'dessert']);
    assert.ok(p.groupes.find(g => g.id === 'plat').options.some(o => /Bhutuwa/.test(o.label)));
    assert.ok(require('../server/commande-plateaux').livreSamedi(p), 'plateau du monde : livré le samedi');
    const page = await (await fetch(base + '/plateaux-repas')).text();
    assert.ok(page.includes('Saveurs de Katmandou') && page.includes('drapeau népalais'));
    const f = await (await fetch(base + '/plateaux-repas/plateau-repas-saveurs-de-katmandou')).text();
    assert.ok(!f.includes('class="bientot"') && f.includes('momos-vapeur.webp'));
    for (const ph of p.photos) assert.ok(fs.existsSync(path.join(__dirname, '../public', ph.src)), ph.src);
    /* la page Spécialités népalaises : plats sortis du Buffet indien, prix carte −15 %, marge de 45 % du prix de vente */
    const nep = c.produits.filter(x => x.sous === 'specialites-nepalaises');
    assert.equal(nep.length, 13);
    assert.equal(c.bySlug.get('momos-indien').prixCents, 1550);
    assert.ok(c.bySlug.get('halwa-maison-indien').autresSous.includes('specialites-nepalaises'));
    const sp = await (await fetch(base + '/saveurs-du-monde/specialites-nepalaises')).text();
    assert.ok(sp.includes('Spécialités népalaises') && sp.includes('Bhutuwa') && sp.includes('Halwa maison'));
    const ind = await (await fetch(base + '/saveurs-du-monde/buffet-indien')).text();
    assert.ok(!/Momos|Bhutuwa|Chow chow/.test(ind));
  } finally { srv.close(); }
});

test('vins des plateaux repris de La cave : Brouilly, Jarras, Pink Flamingo, au prix de leur fiche (Jean-Luc, 2026-12-02)', async () => {
  const PR = require('../server/plateaux-repas');
  const db = new Map();
  const store = { get: async k => db.get(k) ?? null, set: async (k, v) => { db.set(k, v); }, list: async col => [...db].filter(([k]) => k.startsWith(col + '/')).map(([k, data]) => ({ id: k.slice(col.length + 1), data })) };
  const alcool = { id: 'alcool', titre: 'Boissons alcoolisées', options: [{ id: 'biere-heineken-canette-33-cl', label: 'Bière Heineken (canette 33 cl)', supCents: 100 },
    { id: 'bouteille-vin-rouge', label: 'Vin rouge X (bouteille 75 cl)', supCents: 1590 }, { id: 'bouteille-vin-blanc', label: 'Vin blanc Y (bouteille 75 cl)', supCents: 1590 },
    { id: 'bouteille-vin-rose', label: 'Vin rosé Z (bouteille 75 cl)', supCents: 1590 }, { id: 'bouteille-champagne-andre-diligent', label: 'Champagne André Diligent (bouteille 75 cl)', supCents: 2850 }] };
  await store.set('produits/plateau-repas-x', { slug: 'plateau-repas-x', rubrique: 'plateaux-repas', groupes: [alcool],
    sousPhoto: ['- **Boissons alcoolisées en supplément** : bière Heineken (canette 33 cl) 1 € TTC ; bouteilles de 75 cl à partager : vin rouge X 15,90 €, vin blanc Y 15,90 €, vin rosé Z 15,90 €, Champagne André Diligent 28,50 € TTC ; paquet de glaçons 1 kg 2 € TTC'] });
  await store.set('produits/chardonnay-bio-du-domaine-royal-de-jarras', { slug: 'chardonnay-bio-du-domaine-royal-de-jarras', rubrique: 'boissons', titre: 'Chardonnay bio du Domaine Royal de Jarras', prixCents: 1890, coutCents: 1200, photos: [{ src: '/a.webp' }] });
  await store.set('produits/pink-flamingo-origine-gris-de-camargue-bio', { slug: 'pink-flamingo-origine-gris-de-camargue-bio', rubrique: 'boissons', titre: 'Pink Flamingo Origine, gris de Camargue bio', prixCents: null });
  await PR.vinsPlateaux(store);
  let p = await store.get('produits/plateau-repas-x');
  let o = p.groupes[0].options;
  assert.equal(o[2].label, 'Vin blanc Chardonnay bio du Domaine Royal de Jarras (bouteille 75 cl)'); assert.equal(o[2].supCents, 1890); assert.equal(o[2].coutCents, 1200); assert.equal(o[2].tva, 20);
  assert.equal(o[1].label, 'Vin rouge X (bouteille 75 cl)', 'pas de Brouilly : rouge inchangé'); assert.equal(o[3].supCents, 1590, 'Flamingo sans prix : rosé inchangé');
  assert.match(p.sousPhoto[0], /bouteilles à partager : vin rouge X \(75 cl\) 15,90 €, vin blanc Chardonnay bio du Domaine Royal de Jarras \(75 cl\) 18,90 €, vin rosé Z \(75 cl\) 15,90 €, Champagne André Diligent \(75 cl\) 28,50 € TTC ; paquet de glaçons/);
  /* le Brouilly créé plus tard au back-office, le Flamingo reçoit son prix : remplacés au démarrage suivant */
  await store.set('produits/brouilly-aoc', { slug: 'brouilly-aoc', rubrique: 'boissons', titre: 'Brouilly AOC, vin rouge', prixCents: 1990, statut: 'visible' });
  await store.set('produits/pink-flamingo-origine-gris-de-camargue-bio', { ...(await store.get('produits/pink-flamingo-origine-gris-de-camargue-bio')), prixCents: 1750 });
  await PR.vinsPlateaux(store);
  p = await store.get('produits/plateau-repas-x'); o = p.groupes[0].options;
  assert.equal(o[1].label, 'Vin rouge Brouilly AOC (bouteille 75 cl)'); assert.equal(o[1].coutCents, 1592); assert.equal(o[3].label, 'Vin rosé Pink Flamingo Origine, gris de Camargue bio (bouteille 75 cl)'); assert.equal(o[3].supCents, 1750);
  assert.equal(o[2].supCents, 1890); assert.match(p.sousPhoto[0], /vin rouge Brouilly AOC \(75 cl\) 19,90 €/);
  /* prix corrigé ensuite dans La cave : reporté sur les plateaux */
  await store.set('produits/brouilly-aoc', { ...(await store.get('produits/brouilly-aoc')), prixCents: 2190 });
  await PR.vinsPlateaux(store);
  p = await store.get('produits/plateau-repas-x');
  assert.equal(p.groupes[0].options[1].supCents, 2190); assert.match(p.sousPhoto[0], /vin rouge Brouilly AOC \(75 cl\) 21,90 €/);
});

test('fiches Brouilly, Jarras, Pink Flamingo mises en place dans La cave et sur les plateaux (Jean-Luc, 2026-12-02)', async () => {
  const PR = require('../server/plateaux-repas');
  const db = new Map();
  const store = { get: async k => db.get(k) ?? null, set: async (k, v) => { db.set(k, v); }, list: async col => [...db].filter(([k]) => k.startsWith(col + '/')).map(([k, data]) => ({ id: k.slice(col.length + 1), data })) };
  await store.set('produits/chardonnay-bio-du-domaine-royal-de-jarras', { slug: 'chardonnay-bio-du-domaine-royal-de-jarras', rubrique: 'boissons', titre: 'Chardonnay bio du Domaine Royal de Jarras', prixCents: null, prixTexte: 'Sur devis', statut: 'masque', masqueCave: true });
  await store.set('produits/pink-flamingo-origine-gris-de-camargue-bio', { slug: 'pink-flamingo-origine-gris-de-camargue-bio', rubrique: 'boissons', titre: 'Pink Flamingo Origine, gris de Camargue bio', prixCents: null, statut: 'masque' });
  await store.set('produits/jean-des-valanges-chardonnay-blanc', { slug: 'jean-des-valanges-chardonnay-blanc', rubrique: 'boissons', titre: 'Jean des Valanges Chardonnay, vin blanc', prixCents: 1590, coutCents: 1000 });
  await store.set('produits/plateau-repas-x', { slug: 'plateau-repas-x', rubrique: 'plateaux-repas', groupes: [{ id: 'alcool', options: [
    { id: 'bouteille-vin-rouge', label: 'Vin rouge X (bouteille 75 cl)', supCents: 1590 }, { id: 'bouteille-vin-blanc', label: 'Vin blanc Jean des Valanges Chardonnay (bouteille 75 cl)', supCents: 1590 }, { id: 'bouteille-vin-rose', label: 'Vin rosé Z (bouteille 75 cl)', supCents: 1590 }] }] });
  await PR.initPlateauxRepas(store);
  const j = await store.get('produits/chardonnay-bio-du-domaine-royal-de-jarras');
  assert.equal(j.statut, 'visible'); assert.equal(j.prixCents, 1590); assert.equal(j.coutCents, 1000); assert.equal(j.prixTexte, null); assert.equal(j.rangement, 'vins-blancs');
  const b = await store.get('produits/brouilly-vin-rouge');
  assert.equal(b.statut, 'visible'); assert.equal(b.prixCents, 1590); assert.equal(b.rangement, 'vins-rouges');
  const o = (await store.get('produits/plateau-repas-x')).groupes.find(g => g.id === 'alcool').options;
  assert.deepEqual(o.map(x => x.label), ['Vin rouge Fernand Laroche Maison Aujoux Brouilly AOP (bouteille 75 cl)', 'Vin blanc Chardonnay bio du Domaine Royal de Jarras (bouteille 75 cl)', 'Vin rosé Pink Flamingo Origine, gris de Camargue bio (bouteille 75 cl)']);
});

test('Jarras et Pink Flamingo supprimés du catalogue : nouvelles fiches, et photo de bouteille du Brouilly (Jean-Luc, 2026-12-02)', async () => {
  const PR = require('../server/plateaux-repas');
  const db = new Map();
  const store = { get: async k => db.get(k) ?? null, set: async (k, v) => { db.set(k, v); }, list: async col => [...db].filter(([k]) => k.startsWith(col + '/')).map(([k, data]) => ({ id: k.slice(col.length + 1), data })) };
  await store.set('produits/plateau-repas-x', { slug: 'plateau-repas-x', rubrique: 'plateaux-repas', groupes: [{ id: 'alcool', options: [
    { id: 'bouteille-vin-rouge', label: 'Vin rouge X (bouteille 75 cl)', supCents: 1590 }, { id: 'bouteille-vin-blanc', label: 'Vin blanc Y (bouteille 75 cl)', supCents: 1590 }, { id: 'bouteille-vin-rose', label: 'Vin rosé Z (bouteille 75 cl)', supCents: 1590 }] }] });
  await PR.initPlateauxRepas(store);
  assert.equal((await store.get('produits/chardonnay-bio-domaine-royal-de-jarras-vin-blanc')).prixCents, 1590);
  assert.equal((await store.get('produits/pink-flamingo-gris-de-camargue-bio-vin-rose')).statut, 'visible');
  assert.equal((await store.get('produits/brouilly-vin-rouge')).photos[0].src, '/site/c/cave/rouge-brouilly.webp');
  const o = (await store.get('produits/plateau-repas-x')).groupes.find(g => g.id === 'alcool').options;
  assert.deepEqual(o.map(x => x.label), ['Vin rouge Fernand Laroche Maison Aujoux Brouilly AOP (bouteille 75 cl)', 'Vin blanc Chardonnay bio du Domaine Royal de Jarras (bouteille 75 cl)', 'Vin rosé Pink Flamingo, gris de Camargue bio (bouteille 75 cl)']);
  assert.equal(o[0].photos[0], '/site/c/cave/rouge-brouilly.webp');
  /* une ancienne fiche Brouilly avec la photo du verre reçoit la bouteille */
  const db2 = new Map(); const st2 = { ...store, get: async k => db2.get(k) ?? null, set: async (k, v) => { db2.set(k, v); }, list: async col => [...db2].filter(([k]) => k.startsWith(col + '/')).map(([k, data]) => ({ id: k.slice(col.length + 1), data })) };
  await st2.set('_migr/vinsFichesCave', { at: 'x' });
  await st2.set('produits/brouilly-vin-rouge', { slug: 'brouilly-vin-rouge', rubrique: 'boissons', titre: 'Brouilly, vin rouge', prixCents: 1590, photos: [{ src: 'https://images.pexels.com/photos/312080/a.jpeg' }] });
  await PR.initPlateauxRepas(st2);
  assert.deepEqual((await st2.get('produits/brouilly-vin-rouge')).photos.map(f => f.src), ['/site/c/cave/rouge-brouilly.webp']);
});

test('demi-bouteille de vin rouge = Brouilly 2022 Château des Ravatys, 12,90 € TTC, achat 8,90 € (Jean-Luc, 2026-12-02)', async () => {
  const PR = require('../server/plateaux-repas');
  const db = new Map();
  const store = { get: async k => db.get(k) ?? null, set: async (k, v) => { db.set(k, v); }, list: async col => [...db].filter(([k]) => k.startsWith(col + '/')).map(([k, data]) => ({ id: k.slice(col.length + 1), data })) };
  await PR.initPlateauxRepas(store);
  const d = await store.get('produits/demi-bouteille-vin-rouge-37-5-cl');
  assert.equal(d.titre, 'Demi-bouteille Brouilly 2022, Château des Ravatys (37,5 cl)');
  assert.equal(d.prixCents, 1290); assert.equal(d.coutCents, 890); assert.equal(d.photos[0].src, '/site/c/cave/demi-rouge-brouilly-ravatys.webp');
  assert.match(d.extrait, /37,5 cl/);
});

test('demi-bouteille de vin blanc = Chablis 2023 Union des Viticulteurs de Chablis, 9,90 € TTC, achat 6,50 € (Jean-Luc, 2026-12-07)', async () => {
  const PR = require('../server/plateaux-repas');
  const db = new Map();
  const store = { get: async k => db.get(k) ?? null, set: async (k, v) => { db.set(k, v); }, list: async col => [...db].filter(([k]) => k.startsWith(col + '/')).map(([k, data]) => ({ id: k.slice(col.length + 1), data })) };
  await PR.initPlateauxRepas(store);
  const d = await store.get('produits/demi-bouteille-vin-blanc-37-5-cl');
  assert.match(d.titre, /Chablis 2023/);
  assert.equal(d.prixCents, 990); assert.equal(d.coutCents, 650); assert.equal(d.photos[0].src, '/site/c/cave/demi-blanc-chablis-uvc-v2.webp');
  assert.ok(d.sousPhoto.some(l => /^- \*\*Service\*\* : à 12 °C/.test(l)));
  assert.ok(fs.existsSync(path.join(__dirname, '..', 'public', d.photos[0].src)));
});

test('plateaux indien et népalais jamais vendus à perte (2026-12-07)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: envDe(dir), noTimers: true, log: silence });
  const store = app.locals.store;
  for (const id of Object.keys(P.SANS_PERTE)) {
    const p = await store.get('produits/' + id);
    assert.equal(p.prixCents, P.SANS_PERTE[id].prixCents, id);
    assert.equal(p.coutCents, P.SANS_PERTE[id].coutCents - 275, id + ' (emballage bols kraft 2,10 € au lieu de 4,60 € HT, 2026-12-08)');
    assert.ok(p.prixCents >= p.coutCents * 1.3, id + ' : au moins +30 % sur le plateau le plus cher');
  }
  /* un prix monté à la main n'est pas baissé */
  await store.delete('_migr/plateauxIndNepSansPerte');
  const p = await store.get('produits/' + P.INDIEN_SLUG);
  await store.set('produits/' + P.INDIEN_SLUG, { ...p, prixCents: 4590 });
  await P.indienNepalaisSansPerte(store);
  assert.equal((await store.get('produits/' + P.INDIEN_SLUG)).prixCents, 4590);
});

test('deux plateaux végétariens froids de plus (2026-12-08) : Mykonos et Montmartre, 19-23 €, 550-600 g, en bols kraft', async () => {
  const V = require('../server/plateaux-vegetariens'), F = require('../server/plateaux-vegetariens-froids');
  for (const d of F.PLATEAUX) { assert.ok(d.prix >= 1900 && d.prix <= 2300); const p = V.poidsTotal(d); assert.ok(p >= 550 && p <= 600, d.nom + ' ' + p); assert.equal(d.temperature, 'froid'); assert.equal(d.regime, 'vegetarien'); }
  const M = new Map(), st = { get: async k => M.get(k), set: async (k, v) => { M.set(k, v); } };
  assert.deepEqual(await F.creer(st), F.SLUGS);
  const m = await st.get('produits/plateau-repas-mykonos');
  assert.equal(m.titre, 'Plateau Mykonos (grec)'); assert.equal(m.prixCents, 2190); assert.ok(m.froid); assert.equal(m.rangement, 'plateaux-froids');
  assert.equal(m.photos[0].src, '/site/c/plateaux-repas/bols-kraft/bol-kraft-salade.webp');
  assert.ok(m.coutCents > 0 && m.coutCents < m.prixCents / 2);
  assert.ok(await st.get('fichesTechniques/plateau-repas-montmartre'));
  assert.deepEqual(await F.creer(st), [], 'une seule fois');
});
