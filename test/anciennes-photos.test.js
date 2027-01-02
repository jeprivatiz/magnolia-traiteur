'use strict';
/* Photos de l'ancien WordPress (2027-01-02) : tri, copie dans le stockage, reprise, contrôle final, accès réservé. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createAnciennesPhotos, routes, lireIndex, trier } = require('../server/anciennes-photos');
const { FileStore } = require('../server/store');

const muet = { log() {}, warn() {}, error() {} };
const index = l => '<a href="?C=N;O=D">Name</a><a href="/wp-content/">Parent Directory</a>' + l.map(n => `<a href="${n.split('/').map(encodeURIComponent).join('/')}">x</a>`).join('\n');
function monde() {
  const F = { '2021/07/Péniche n°1.jpg': 'ORIGINAL', '2021/07/Péniche n°1-300x200.jpg': 'mini', '2021/07/Péniche n°1-1024x700.jpg': 'moyen', '2021/07/Péniche n°1.jpg.webp': 'webp',
    '2023/10/film.mp4': 'VIDEO', '2023/10/contrat.pdf': 'PDF', '2023/10/page.html': '<script>1</script>', '2023/10/coupe.jpg': 'COUPE-COUPE' };
  const D = { '': ['2021/', '2023/', 'backup/'], '2021/': ['07/'], '2023/': ['10/'] };
  const M = { couper: true, lus: [], puts: [] }, objets = new Map([['base/secret.gz', Buffer.from('SECRET')]]);
  const fetchFn = async u => {
    const p = decodeURIComponent(u.replace('http://vieux/', '')); M.lus.push(p);
    const dossier = D[p] || (/^\d{4}\/\d\d\/$/.test(p) && Object.keys(F).filter(f => f.startsWith(p)).map(f => f.slice(p.length)));
    if (dossier) return new Response(index(dossier));
    if (p === '2023/10/coupe.jpg' && M.couper) return new Response('COUPE', { headers: { 'content-length': '11' } });
    return p in F ? new Response(F[p], { headers: { 'content-length': String(Buffer.byteLength(F[p])) } }) : new Response('', { status: 404 });
  };
  const S = { async envoyer(k, b) { M.puts.push(k); objets.set(k, b); }, async lire(k) { return objets.get(k); }, async lister(pre) { return [...objets].filter(([k]) => k.startsWith(pre)).map(([cle, b]) => ({ cle, octets: b.length })); } };
  const store = new FileStore(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mg-ap-')), 'db.json'));
  const AP = createAnciennesPhotos({ store, s3: () => S, configuree: () => true, log: muet, source: 'http://vieux/', fetchFn, pause: 1 });
  return { F, M, objets, store, S, AP };
}

test('tri : originaux gardés, miniatures WordPress écartées seulement si leur original existe', () => {
  const l = trier(['a/x.jpg', 'a/x-300x200.jpg', 'a/x-150x150.jpg', 'a/x.jpg.webp', 'a/x-300x200.jpg.webp', 'a/seule-640x480.jpg', 'a/g-scaled.jpg', 'a/g-300x169.jpg', 'a/r-e1555223239546.jpg', 'a/r-300x100.jpg', 'a/doc.pdf']);
  assert.deepEqual(l, [{ p: 'a/doc.pdf' }, { p: 'a/g-scaled.jpg', v: 'a/g-300x169.jpg' }, { p: 'a/r-e1555223239546.jpg', v: 'a/r-300x100.jpg' }, { p: 'a/seule-640x480.jpg' }, { p: 'a/x.jpg', v: 'a/x-300x200.jpg' }]);
  assert.deepEqual(lireIndex(index(['é&a.jpg', '07/', '.DS_Store'])), { dossiers: ['07/'], fichiers: ['é&a.jpg'] });
});

test('copie, fichier coupé jamais compté, reprise sans tout refaire, contrôle final', async () => {
  const W = monde();
  await W.AP.tour();
  let e = await W.AP.chercher();
  assert.equal(e.fini, null); assert.match(e.erreur.message, /1 fichier/); assert.equal(e.copies, 4); assert.equal(e.total, 5);
  assert.ok(!W.objets.has('ancien-site/originaux/2023/10/coupe.jpg'));
  W.M.couper = false; W.M.puts.length = 0; await W.AP.tour();
  assert.deepEqual(W.M.puts, ['ancien-site/originaux/2023/10/coupe.jpg']);
  e = await W.AP.chercher(); assert.ok(e.fini); assert.equal(e.copies, 5);
  assert.ok(W.objets.has('ancien-site/vignettes/2021/07/Péniche n°1-300x200.jpg'));
  assert.ok(![...W.objets.keys()].some(k => /originaux.*(300x200|1024x700|webp)/.test(k)));
  W.M.lus.length = 0; assert.equal(await W.AP.tour(), null); assert.equal(W.M.lus.length, 0, 'finie : l’ancien site n’est plus lu');
  assert.equal((await W.AP.chercher({ q: 'PENICHE' })).trouves, 1);
  assert.equal((await W.AP.chercher({ annee: '2023', type: 'video' })).items[0].p, '2023/10/film.mp4');
});

test('contrôle final : un fichier perdu dans le stockage est repris', async () => {
  const W = monde(); W.M.couper = false;
  const lister = W.S.lister; W.S.lister = async p => (await lister(p)).filter(x => !x.cle.endsWith('film.mp4'));
  await W.AP.tour(); let e = await W.AP.chercher(); assert.equal(e.fini, null); assert.match(e.erreur.message, /manquant/);
  W.S.lister = lister; W.M.puts.length = 0; await W.AP.tour();
  assert.deepEqual(W.M.puts, ['ancien-site/originaux/2023/10/film.mp4']); assert.ok((await W.AP.chercher()).fini);
});

test('accès : administrateur seulement, rien d’autre du stockage n’est lisible, page web jamais affichée', async () => {
  const W = monde(); W.M.couper = false; await W.AP.tour();
  const express = require('express'), app = express(); let admin = true; const ranges = [];
  routes(app, { AP: W.AP, sameSite: (q, r, n) => n(), json: express.json(), peut: () => (q, r, n) => (admin ? n() : r.sendStatus(403)), wrap: f => (q, r, n) => f(q, r, n).catch(n), audit() {}, rangerMedia: async (c, f) => { ranges.push(f); return { url: '/media/x.jpg' }; } });
  const srv = app.listen(0); await new Promise(r => srv.once('listening', r));
  const base = `http://127.0.0.1:${srv.address().port}/actions/anciennes-photos`, lire = (p, plus = '') => fetch(`${base}/fichier?p=${encodeURIComponent(p)}${plus}`);
  const ajouter = p => fetch(base + '/mediatheque', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ p }) });
  try {
    assert.equal(await (await lire('2021/07/Péniche n°1.jpg')).text(), 'ORIGINAL');
    assert.equal(await (await lire('2021/07/Péniche n°1.jpg', '&v=1')).text(), 'mini');
    for (const p of ['../../base/secret.gz', 'base/secret.gz', '']) assert.equal((await lire(p)).status, 404);
    const h = await lire('2023/10/page.html'); assert.match(h.headers.get('content-disposition'), /^attachment/); assert.equal(h.headers.get('content-type'), 'application/octet-stream');
    assert.equal((await ajouter('2021/07/Péniche n°1.jpg')).status, 200); assert.equal(ranges[0].octets.toString(), 'ORIGINAL');
    assert.equal((await ajouter('2023/10/contrat.pdf')).status, 415);
    admin = false; assert.equal((await fetch(base)).status, 403); assert.equal((await lire('2023/10/contrat.pdf')).status, 403); assert.equal((await ajouter('2023/10/film.mp4')).status, 403);
  } finally { srv.close(); }
});
