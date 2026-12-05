'use strict';
/* 3 nouveaux buffets antillais (Jean-Luc, 2026-12-05) + interrupteur Affiché / Masqué du Catalogue */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const AF = require('../server/antillais-formules');

const silence = { log() {}, warn() {}, error() {}, info() {} };
const envDe = dir => ({ DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' });

test('3 buffets antillais : prix, minimum 10, prix d’achat, photos locales, apéro créole sans toast ni boudin crevette', () => {
  assert.deepEqual(AF.FORMULES.map(f => [f.slug, f.prixCents]), [['buffet-antillais-apero-creole', 1090], ['buffet-antillais-boucane', 2190], ['buffet-antillais-creole-prestige', 3990]]);
  for (const f of AF.FORMULES) {
    assert.ok(f.coutCents > 0 && f.coutCents < f.prixCents, f.slug);
    for (const [src] of f.photos) assert.ok(fs.existsSync(path.join(__dirname, '../public', src)), src);
    for (const g of f.groupes) for (const o of g.options) for (const src of o.photos || []) assert.ok(fs.existsSync(path.join(__dirname, '../public', src)), src);
  }
  assert.doesNotMatch(JSON.stringify(AF.FORMULES), /sauce chien/i);
  const apero = JSON.stringify(AF.FORMULES[0]);
  assert.doesNotMatch(apero, /toast|boudin à la crevette|samoussa au bœuf/i);
  assert.match(apero, /1 samoussa au poulet et 1 samoussa aux légumes/);
  assert.equal(AF.FORMULES[0].groupes.length, 1); assert.match(apero, /mini bokit garni au poulet/); assert.match(apero, /mini pâté antillais au bœuf/); assert.doesNotMatch(apero, /Au choix/);
});

test('les 3 buffets sont dans « Nos buffets » de la page antillaise, se commandent, et l’interrupteur du Catalogue les masque', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: envDe(dir), noTimers: true, log: silence });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  try {
    const get = async u => (await fetch(base + u)).text();
    const page = await get('/saveurs-du-monde/buffet-antillais');
    const i = page.indexOf('Nos buffets'), j = page.indexOf('entrées à l’unité');
    for (const f of AF.FORMULES) { const k = page.indexOf(`/saveurs-du-monde/${f.slug}"`); assert.ok(k > i && k < j, f.slug); }
    assert.match(page, /Escale créole<span class="formule">Entrée \+ plat ou plat \+ dessert/);
    assert.match(page, /Festin créole<span class="formule">Entrée \+ plat \+ dessert/);
    const bk = await get('/saveurs-du-monde/mini-bokit-garni-poulet');
    assert.match(bk, /3,50/); assert.doesNotMatch(bk, /2,50 €/);
    const c = await app.locals.catalogue.get();
    const pl = c.produits.find(p => p.slug === 'plateau-de-20-mini-bokits'); if (pl) { assert.equal(pl.prixCents, 6500); assert.doesNotMatch(JSON.stringify([pl.extrait, pl.seoDescription, pl.sousPhoto]), /85 €/); }
    for (const sl of ['mini-bokit-jambon-noel', 'mini-bokit-poulet-fume', 'mini-bokit-crevettes-morue']) { const x = c.produits.find(p => p.slug === sl); if (x) assert.equal(x.prixCents, 350, sl); }
    const fiche = await get('/saveurs-du-monde/buffet-antillais-creole-prestige');
    assert.match(fiche, /equipe-3-serveurs-mt\.webp/);
    const ap = await get('/saveurs-du-monde/buffet-antillais-apero-creole');
    assert.match(ap, /5 personnes minimum/); assert.doesNotMatch(ap, /10 personnes/);
    assert.match(ap, /À savoir/); assert.match(ap, /pas un repas ni un cocktail dînatoire/); assert.match(ap, /L’apéritif des îles/); assert.doesNotMatch(ap, /Le cocktail dînatoire des îles/);
    /* compositeur « Nous composons votre buffet antillais » : l'apéro créole dit qu'il ne nourrit pas les invités */
    const { composerFrancais } = require('../server/composer-francais');
    let vu = 0;
    for (let essai = 0; essai < 6; essai++) {
      const res = composerFrancais(c, { spe: 'buffet-antillais', type: 'buffet', invites: 20, essai });
      const l = res.lignes.find(x => x.slug === 'buffet-antillais-apero-creole'); if (!l) continue; vu++;
      assert.match(l.conseil, /Apéritif seulement/); assert.match(res.messages.join(' '), /pas un repas ni un cocktail dînatoire/); assert.match(res.messages.join(' '), /Escale créole|Festin créole|boucané/i);
    }
    assert.ok(vu, 'apéro créole proposé par le compositeur');
    const pb = composerFrancais(c, { spe: 'buffet-antillais', type: 'buffet', invites: 20, budgetCents: 22000, budgetTotal: true });
    if (pb.lignes.some(x => x.slug === 'buffet-antillais-apero-creole')) assert.match(pb.messages.join(' '), /apéritif, pas un repas/);
    assert.match(ap, /gal-kb/); assert.match(ap, /data-gal-auto/);
    const carteApero = page.slice(page.indexOf('/saveurs-du-monde/buffet-antillais-apero-creole"'), page.indexOf('/saveurs-du-monde/buffet-antillais-boucane"'));
    assert.match(carteApero, /data-diapo/); assert.match(carteApero, /accras-client/);
    assert.match(fiche, /39,90/); assert.match(fiche, /Colombo de cabri/); assert.match(fiche, /Animation sorbet coco/);

    /* back-office : connexion, fiche avec prix d'achat, puis masquage comme le fait l'interrupteur */
    const r = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-mg': '1' }, body: JSON.stringify({ email: 'chef@magnolia.test', password: 'mot-de-passe-essai' }) });
    const cookie = (r.headers.get('set-cookie') || '').split(';')[0];
    const call = async (u, o = {}) => { const x = await fetch(base + u, { method: o.method || 'GET', headers: { cookie, 'content-type': 'application/json', 'x-mg': '1' }, body: o.body ? JSON.stringify(o.body) : undefined }); return x.json(); };
    const p = await call('/api/admin/produits/buffet-antillais-boucane');
    assert.equal(p.coutCents, 1424); assert.equal(p.min, 10); assert.equal(p.statut, 'visible');
    await call('/api/admin/produits/buffet-antillais-boucane', { method: 'PUT', body: { ...p, statut: 'masque' } });
    assert.doesNotMatch(await get('/saveurs-du-monde/buffet-antillais'), /buffet-antillais-boucane"/);
    const js = fs.readFileSync(path.join(__dirname, '../public/admin/admin.js'), 'utf8');
    assert.match(js, /data-pvis=/);
  } finally { srv.close(); }
});
