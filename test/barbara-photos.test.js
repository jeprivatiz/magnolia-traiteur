'use strict';
/* Barbara trouve les photos des produits (Jean-Luc 2026-12-25) : elle voit les images, la carte les montre, rien n'est copié avant le oui,
   source gardée, jamais de doublon, fiche existante complétée. IA et banques d'images simulées. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const JPG = n => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(300, n)]);
const pex = id => ({ id, url: 'https://www.pexels.com/photo/' + id + '/', photographer: 'Auteur ' + id, alt: 'Chicken curry ' + id, src: { original: `https://images.pexels.com/photos/${id}/p.jpeg`, medium: `https://images.pexels.com/photos/${id}/p.jpeg?h=350` } });
const rep = (corps, status = 200) => new Response(Buffer.isBuffer(corps) ? corps : JSON.stringify(corps), { status });

async function lancer(env, fetchPhotos) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const T = { scenario: null, dir };
  T.app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '', ...env }, iaChat: async ({ messages }) => T.scenario(messages), fetchPhotos, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  T.srv = T.app.listen(0); const base = 'http://127.0.0.1:' + T.srv.address().port; const jar = { c: '' };
  T.call = async (u, { method = 'GET', body } = {}, j = jar) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie: j.c }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) j.c = sc.split(';')[0]; const t = await r.text(); let x; try { x = JSON.parse(t); } catch { x = t; } return { status: r.status, j: x }; };
  /* l'IA simulée appelle ces outils l'un après l'autre ; T.vus = ce que chaque outil lui a rendu */
  T.parle = async (outils, j) => {
    let n = 0; T.vus = [];
    T.scenario = msgs => { if (n) T.vus.push(msgs[msgs.length - 1].content[0].content); const o = outils[n++]; return o ? { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't' + n, name: o[0], input: o[1] }] } : { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Très bien.' }] }; };
    const r = await T.call('/api/admin/barbara', { method: 'POST', body: { message: 'Photos' } }, j); assert.equal(r.status, 200, JSON.stringify(r.j)); return r.j;
  };
  assert.equal((await T.call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
  return T;
}

test('Pexels : recherche vue par l’IA, carte, copie au oui, fiche existante', async () => {
  const appels = [];
  const T = await lancer({ PEXELS_API_KEY: 'cle-essai' }, async (url, o) => {
    appels.push(url);
    if (url.startsWith('https://api.pexels.com/')) assert.equal(o.headers.Authorization, 'cle-essai'); else assert.equal(o.headers.Authorization, undefined, 'la clé ne part que chez Pexels');
    if (url.includes('/v1/search')) return rep({ photos: /page=2/.test(url) ? [pex(5)] : [pex(1), pex(2), pex(3), pex(4), { ...pex(9), src: { original: 'https://ailleurs.test/x.jpg', medium: 'https://ailleurs.test/x.jpg' } }] });
    const m = /\/v1\/photos\/(\d+)/.exec(url); if (m) return m[1] === '404' ? rep({}, 404) : rep(pex(+m[1]));
    return /photos\/4\//.test(url) ? rep(Buffer.from('<html>pas une image</html>')) : rep(JPG(7));
  });
  try {
    const S = T.app.locals.store, fiche = { nom: 'Colombo de poulet Zed', rubrique: 'buffet antillais', prixTTC: 12.5, unite: 'portion' };
    /* sans photo : l'outil réclame la recherche, puis la carte refaite remplace la première */
    let r = await T.parle([['proposer_nouveau_produit', { produits: [fiche] }], ['chercher_photos', { produit: fiche.nom, recherches: ['chicken colombo', 'chicken curry'] }], ['proposer_nouveau_produit', { produits: [{ ...fiche, statut: 'visible', photosTrouvees: ['pexels:2', 'pexels:1', 'pexels:3', 'pexels:77'] }] }]]);
    assert.deepEqual(JSON.parse(T.vus[0]).photosAChercher, [fiche.nom]);
    const vus = T.vus[1]; assert.equal(vus.filter(b => b.type === 'image').length, 3, 'les images sont montrées, celle illisible et celle d’un autre site écartées');
    assert.equal(vus.find(b => b.type === 'image').source.media_type, 'image/jpeg'); assert.equal(vus[1].text, 'pexels:1');
    assert.equal(r.propositions.length, 1); const l = r.propositions[0].produits[0];
    assert.deepEqual(l.photos.map(p => p.ref), ['pexels:2', 'pexels:1', 'pexels:3']); assert.equal(l.fiche.statut, 'visible'); assert.equal(l.photos[0].auteur, 'Auteur 2');
    assert.equal((await S.list('_assets')).length, 0, 'rien n’est copié avant le oui');
    /* question suivante : les photos retenues restent ; « autres photos » = d'autres */
    r = await T.parle([['proposer_nouveau_produit', { produits: [{ ...fiche, prixTTC: 13 }] }]]); assert.equal(r.propositions[0].produits[0].photos.length, 3);
    r = await T.parle([['chercher_photos', { produit: fiche.nom, recherches: ['chicken colombo'], autres: true }]]); assert.deepEqual(JSON.parse(T.vus[0][0].text).photos.map(p => p.ref), ['pexels:5']);

    /* oui : copie avec la source et le nom, une seule fois */
    const c = await T.call('/api/admin/barbara/photo-web', { method: 'POST', body: { ref: 'pexels:2', titre: fiche.nom } });
    assert.equal(c.status, 200, JSON.stringify(c.j)); assert.match(c.j.url, /^\/media\/colombo-de-poulet-zed-.*\.jpg$/); assert.ok(appels.some(u => /photos\/2\/p\.jpeg\?.*w=1600/.test(u)));
    assert.equal((await T.call('/api/admin/barbara/photo-web', { method: 'POST', body: { ref: 'pexels:2', titre: 'x' } })).j.url, c.j.url);
    const A = (await S.list('_assets')).map(d => d.data); assert.equal(A.length, 1); assert.equal(A[0].source.banque, 'Pexels'); assert.equal(A[0].source.page, 'https://www.pexels.com/photo/2/');
    assert.equal((await S.get('site/medias')).noms[c.j.url], fiche.nom);
    assert.equal((await T.call('/api/admin/actions/medias')).j.envoyes[0].source.auteur, 'Auteur 2');
    for (const [ref, code] of [['https://ailleurs.test/x.jpg', 400], ['media:/media/../db.json', 404], ['pexels:404', 502], ['pexels:4', 415]]) assert.equal((await T.call('/api/admin/barbara/photo-web', { method: 'POST', body: { ref, titre: 'x' } })).status, code, ref);

    /* fiche existante sans photo ; la photo déjà dans la médiathèque est proposée d'abord */
    const p = (await S.list('produits')).map(d => ({ id: d.id, ...d.data })).find(x => x.titre && !x.fusionneDans); await S.set('produits/' + p.id, { ...(await S.get('produits/' + p.id)), titre: fiche.nom, photos: [] });
    T.app.locals.cat?.invalidate?.();
    r = await T.parle([['chercher_photos', { produit: fiche.nom, recherches: ['chicken curry'] }], ['proposer_photos_produit', { produitId: p.id, photosTrouvees: ['media:' + c.j.url, 'pexels:1'] }]]);
    assert.equal(JSON.parse(T.vus[0][0].text).photos[0].banque, 'Magnolia');
    const q = r.propositions[0]; assert.equal(q.type, 'photos_produit'); assert.equal(q.enPremier, true); assert.equal(q.photos[0].src, c.j.url); assert.equal(q.photos.length, 2);
    r = await T.parle([['proposer_photos_produit', { produitId: p.id, photosTrouvees: ['pexels:99'] }]]); assert.equal(r.propositions.length, 0); assert.match(T.vus[0], /chercher_photos/);

    /* sans le droit « Gérer les produits » : rien */
    assert.equal((await T.call('/api/admin/actions/equipe', { method: 'POST', body: { email: 'paul@magnolia.test', prenom: 'Test', nomFamille: 'ESSAI', password: 'mot-de-passe-3-essai', droits: { diffusion: true } } })).status, 200);
    const paul = { c: '' }; await T.call('/api/auth/login', { method: 'POST', body: { email: 'paul@magnolia.test', password: 'mot-de-passe-3-essai' } }, paul);
    await T.parle([['chercher_photos', { produit: 'x', recherches: ['y'] }]], paul); assert.match(T.vus[0], /Gérer les produits/);
    assert.equal((await T.call('/api/admin/barbara/photo-web', { method: 'POST', body: { ref: 'pexels:1' } }, paul)).status, 403);
  } finally { T.srv.close(); }
});

test('sans clé : Openverse, domaine public seulement ; panne dite clairement', async () => {
  const id = '11111111-2222-3333-4444-555555555555'; let panne = 0;
  const T = await lancer({}, async url => {
    assert.ok(url.startsWith('https://api.openverse.org/')); if (panne) return rep({}, panne);
    if (url.includes('/thumb/')) return rep(JPG(3));
    const o = { id, license: 'cc0', title: 'Accras', creator: 'Zed', foreign_landing_url: 'https://exemple.test/1' };
    if (url.includes('?')) { assert.match(url, /license=cc0%2Cpdm/); return rep({ results: [o, { ...o, id: id.replace('1', '9'), license: 'by' }] }); }
    return rep(o);
  });
  try {
    await T.parle([['chercher_photos', { produit: 'Accras Zed', recherches: ['accras'] }]]);
    assert.deepEqual(JSON.parse(T.vus[0][0].text).photos.map(p => p.ref), ['openverse:' + id]);
    assert.equal((await T.call('/api/admin/barbara/photo-web', { method: 'POST', body: { ref: 'openverse:' + id, titre: 'Accras Zed' } })).status, 200);
    for (const [code, dit] of [[500, /ne répond pas/], [429, /Banque de photos de Barbara/]]) { panne = code; await T.parle([['chercher_photos', { produit: 'Autre', recherches: ['other', 'again'] }]]); assert.match(T.vus[0], dit); }
  } finally { T.srv.close(); }
});

test('compte Openverse créé du back-office : inscription, e-mail à confirmer, jeton, réservé au propriétaire', async () => {
  let verifie = false, jetons = 0; const recu = [];
  const T = await lancer({}, async (url, o = {}) => {
    recu.push([url, o]);
    if (url.endsWith('/auth_tokens/register/')) { const b = JSON.parse(o.body); return b.email === 'refus@zed.test' ? rep({}, 400) : rep({ client_id: 'id-1', client_secret: 'secret-1', name: b.name }, 201); }
    if (url.endsWith('/auth_tokens/token/')) { jetons++; assert.match(o.body, /client_secret=secret-1/); return rep({ access_token: 'jeton-1', expires_in: 36000 }); }
    assert.equal(o.headers.Authorization, 'Bearer jeton-1');
    if (url.includes('/rate_limit/')) return rep({ verified: verifie, rate_limit_model: 'standard' });
    return url.includes('/thumb/') ? rep(JPG(3)) : rep({ results: [{ id: '11111111-2222-3333-4444-555555555555', license: 'pdm', title: 'Accras' }] });
  });
  const banque = (body, j) => T.call('/api/admin/barbara-banque-photos', body ? { method: 'POST', body } : {}, j);
  try {
    assert.equal((await banque()).j.etat, 'sans_compte');
    assert.equal((await banque({ email: 'pas-un-email' })).status, 400); assert.equal((await banque({ email: 'refus@zed.test' })).status, 502); assert.equal((await banque()).j.etat, 'sans_compte');
    const r = await banque({ email: 'zed@zed.test' }); assert.equal(r.j.etat, 'a_confirmer'); assert.doesNotMatch(JSON.stringify(r.j), /secret-1|id-1/);
    assert.doesNotMatch(recu.find(x => x[0].endsWith('/register/'))[1].body, /magnolia/i);
    assert.equal((await banque()).j.etat, 'a_confirmer'); verifie = true; assert.equal((await banque()).j.etat, 'ok');
    await T.parle([['chercher_photos', { produit: 'Accras Zed', recherches: ['accras', 'fritters'] }]]);
    assert.equal(JSON.parse(T.vus[0][0].text).photos.length, 1); assert.equal(recu.filter(x => x[0].includes('images/?')).length, 2); assert.equal(jetons, 1, 'le jeton est gardé');
    assert.equal((await T.call('/api/admin/actions/equipe', { method: 'POST', body: { email: 'paul@magnolia.test', prenom: 'Test', nomFamille: 'ESSAI', password: 'mot-de-passe-3-essai', droits: { admin: true } } })).status, 200);
    const paul = { c: '' }; await T.call('/api/auth/login', { method: 'POST', body: { email: 'paul@magnolia.test', password: 'mot-de-passe-3-essai' } }, paul);
    assert.equal((await banque(null, paul)).status, 403); assert.equal((await banque({ email: 'zed@zed.test' }, paul)).status, 403);
  } finally { T.srv.close(); }
});

test('recherche élargie : photos de chaque recherche mêlées, séries limitées, photos proches annoncées et fiche masquée', async () => {
  const id = n => '11111111-2222-3333-4444-' + String(n).padStart(12, '0'), im = (n, title, creator) => ({ id: id(n), license: 'cc0', title, creator });
  const T = await lancer({}, async url => {
    if (url.includes('/thumb/')) return rep(JPG(3));
    if (url.includes('/auth_tokens/token/')) return rep({ access_token: 'j', expires_in: 36000 });
    const q = new URL(url).searchParams.get('q');
    return rep({ results: q === 'macaroni ham' ? Array.from({ length: 15 }, (_, i) => im(i + 1, 'DSC_' + (3500 + i), 'Armée')) : q === 'macaroni' ? [im(50, 'Vieille gravure', 'A'), im(51, 'Macaroni gratin', 'B')] : [] });
  });
  try {
    await T.app.locals.store.set('_secret/openverse', { client_id: 'a', client_secret: 'b' });
    const nom = 'Coquillettes Zed', carte = { nom, rubrique: 'buffet antillais', prixTTC: 8, unite: 'portion', statut: 'visible', photosTrouvees: ['openverse:' + id(51)], photosEcart: 'Macaronis au fromage, sans jambon' };
    const r = await T.parle([['chercher_photos', { produit: nom, recherches: ['macaroni ham', 'elbow macaroni', 'mac and cheese', 'macaroni'] }], ['proposer_nouveau_produit', { produits: [carte] }]]);
    assert.deepEqual(JSON.parse(T.vus[0][0].text).photos.slice(0, 4).map(p => p.ref), [1, 51, 2, 50].map(n => 'openverse:' + id(n)));
    const l = r.propositions[0].produits[0]; assert.equal(l.ecart, carte.photosEcart); assert.equal(l.fiche.statut, 'masque', 'jamais en ligne d’office avec des photos d’un plat proche');
    assert.match(JSON.stringify(JSON.parse(T.vus[1]).aDire), /ne montrent pas exactement/);
  } finally { T.srv.close(); }
});
