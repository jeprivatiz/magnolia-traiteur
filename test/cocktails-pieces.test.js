'use strict';
/* Nombre de pièces sous le nom de tous les cocktails (Jean-Luc, 2026-12-31) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { cocktailsPieces, NOMS } = require('../server/cocktails-pieces');
const { coupeTitre, titreHtml, titreTexte } = require('../server/util');

const fauxStore = o => { const m = new Map(Object.entries(o)); return { m, get: async k => m.get(k) || null, set: async (k, v) => void m.set(k, v), list: async c => [...m].filter(([k]) => k.startsWith(c + '/')).map(([k, data]) => ({ id: k.slice(c.length + 1), data })) }; };

test('chaque cocktail : nom sur une ligne, nombre de pièces en dessous', () => {
  for (const t of Object.values(NOMS)) {
    const [nom, pieces] = coupeTitre(t);
    assert.match(pieces, /^\d+ pièces( salées)? par personne/, t);
    assert.doesNotMatch(nom, /pièces|—/, t);
  }
  assert.equal(titreHtml('Cocktail Premium — 15 pièces par personne'), 'Cocktail Premium<span class="formule">15 pièces par personne</span>');
  assert.equal(titreTexte('Grand Cocktail Magnolia — 22 pièces par personne'), 'Grand Cocktail Magnolia (22 pièces par personne)');
  assert.deepEqual(coupeTitre('Cocktail Mojito — 1 L'), ['Cocktail Mojito — 1 L', '']);
});

test('même découpage sur le site et au back-office', () => {
  const re = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').match(/\/\^\(\(\?:Buffets.*?\$\/u/)[0];
  assert.equal(re('public/js/site.js'), re('server/util.js'));
  assert.equal(re('public/admin/admin.js'), re('server/util.js'));
});

test('reprise : une seule fois, ancien nom gardé et toujours reconnu', async () => {
  const s = fauxStore({ 'produits/a': { slug: 'cocktail-premium-15-pieces', titre: 'Cocktail Premium 15 pièces', prixCents: 2490, coutCents: 1595 }, 'produits/b': { slug: 'buffet-des-traditions', titre: 'Buffet des traditions' } });
  assert.equal(await cocktailsPieces(s), true);
  const p = s.m.get('produits/a');
  assert.equal(p.titre, 'Cocktail Premium — 15 pièces par personne');
  assert.deepEqual(p.anciensTitres, ['Cocktail Premium 15 pièces']);
  assert.equal(p.prixCents, 2490);
  assert.equal(s.m.get('produits/b').titre, 'Buffet des traditions');
  s.m.set('produits/a', { ...p, titre: 'Autre nom' });
  assert.equal(await cocktailsPieces(s), false);
  assert.equal(s.m.get('produits/a').titre, 'Autre nom');
  const D = require('../server/devis');
  assert.equal(D.achatLigneLibre({ designation: 'Cocktail Premium 15 pièces' }, { bySlug: new Map([[p.slug, p]]) }), 1595);
});

test('en ligne : page Cocktails & buffets et fiche', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const app = await require('../server/index').createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const page = await (await fetch(base + '/cocktails-buffets')).text();
    const titres = [...page.matchAll(/<h3>((?:Petit |Grand )?[Cc]ocktail .*?)<\/h3>/g)].map(m => m[1]);
    assert.ok(titres.length >= 15, String(titres.length));
    for (const t of titres) assert.match(t, /<span class="formule">\d+ pièces/, t);
    const f = await (await fetch(base + '/cocktails-buffets/cocktail-corporate-magnolia')).text();
    assert.match(f, /<h1>Cocktail Corporate Magnolia<span class="formule">15 pièces par personne<\/span><\/h1>/);
    /* Petit Cocktail Apéritif 7 pièces : que du salé, fiche et brochure ; le 8 pièces garde ses 3 sucrées */
    const a = await (await fetch(base + '/cocktails-buffets/petit-cocktail-aperitif')).text();
    assert.match(a, /<span class="formule">7 pièces salées par personne<\/span><\/h1>/);
    assert.match(a, /7 pièces, uniquement salées/);
    const b = await (await fetch(base + '/brochure?impression')).text();
    const pg = b.split('<section').find(x => /<h2>Petit Cocktail Apéritif<\/h2>/.test(x));
    assert.match(pg, /7 pièces salées par personne/);
    assert.doesNotMatch(pg, /sucr|douceurs/i);
    assert.match(await (await fetch(base + '/cocktails-buffets/petit-cocktail-aperitif-8-pieces')).text(), /5 salées et 3 sucrées/);
  } finally { srv.close(); }
});
