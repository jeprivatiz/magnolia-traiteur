'use strict';
/* Pièces jointes d'une opportunité (Jean-Luc, 2026-12-31) : server/pieces-opp.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');

test('pièces jointes : envoi, droits, types refusés, regroupement, corbeille', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-pj-'));
  const brevo = { live: false, async sendEmail() { return { test: true }; }, async sendSms() { return { test: true }; } };
  const app = await require('../server/index').createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port, store = app.locals.store, disque = () => fs.readdirSync(path.join(dir, 'prive', 'opportunites'));
  const client = () => { let cookie = ''; return async (u, method = 'GET', body) => {
    const form = body instanceof FormData;
    const r = await fetch(base + u, { method, headers: { 'x-mg': '1', cookie, ...(form ? {} : { 'content-type': 'application/json' }) }, body: form ? body : body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j, h: r.headers };
  }; };
  const chef = client(), com = client(), anonyme = client(), X = '/api/admin/actions/pieces/';
  const fic = (contenu, nom) => { const f = new FormData(); f.append('fichier', new File([contenu], nom)); return f; };
  try {
    assert.equal((await chef('/api/auth/login', 'POST', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' })).status, 200);
    const modele = (await store.list('_users'))[0].data, champ = Object.keys(modele).find(k => /^\$2/.test(String(modele[k])));
    await store.set('_users/com', { ...modele, id: 'com', email: 'romain@magnolia.test', name: 'Romain TEST', role: 'collab', droits: { diffusion: true }, [champ]: require('bcryptjs').hashSync('mot-de-passe-essai', 4) });
    await store.set('_useremail/' + require('../server/util').sha('romain@magnolia.test'), { id: 'com' });
    assert.equal((await com('/api/auth/login', 'POST', { email: 'romain@magnolia.test', password: 'mot-de-passe-essai' })).status, 200);
    for (const [id, commercial] of [['a', 'Romain TEST'], ['b', 'Autre PERSONNE']]) await store.set('demandes/' + id, { id, ref: 'R-' + id, type: 'devis', contact: { nom: 'Client ' + id }, commercial, priseEnCharge: { at: '2026-12-31' }, statut: 'discussion', evenement: {}, createdAt: '2026-12-31T08:00:00.000Z' });

    /* PDF : nom accentué gardé, chemin interne jamais donné, ouvert dans le navigateur */
    const r = await com(X + 'a', 'POST', fic('%PDF-1.4 plan', 'plan été.pdf')); assert.equal(r.status, 200, JSON.stringify(r.j));
    assert.equal(r.j.piece.nom, 'plan été.pdf'); assert.equal(r.j.piece.fichier, undefined); assert.equal(r.j.piece.par, 'Romain TEST');
    const u = X + 'a/' + r.j.piece.id, g = await com(u);
    assert.equal(g.status, 200); assert.equal(g.j, '%PDF-1.4 plan'); assert.match(g.h.get('content-disposition'), /^inline/); assert.match((await com(u + '?dl=1')).h.get('content-disposition'), /^attachment/);
    /* Word : accepté, toujours téléchargé */
    const w = await com(X + 'a', 'POST', fic('PK..', 'menu.docx')); assert.equal(w.status, 200);
    assert.match((await com(X + 'a/' + w.j.piece.id)).h.get('content-disposition'), /^attachment/);
    /* refusés : page web, programme, faux PDF, document vide */
    for (const [c, n] of [['<script>', 'x.html'], ['<svg>', 'x.svg'], ['MZ', 'x.exe'], ['<html>', 'x.pdf'], ['', 'vide.txt'], ['rien', 'sans-extension']]) assert.equal((await chef(X + 'a', 'POST', fic(c, n))).status, 400, n);
    assert.equal(disque().length, 2);

    /* droits : anonyme refusé ; un commercial ne touche pas aux dossiers des autres ; une pièce ne s'ouvre que par SON opportunité */
    assert.equal((await anonyme(u)).status, 401); assert.equal((await anonyme(X + 'a', 'POST', fic('%PDF-', 'a.pdf'))).status, 401);
    assert.equal((await com(X + 'b')).status, 404); assert.equal((await com(X + 'b', 'POST', fic('%PDF-', 'a.pdf'))).status, 404);
    const b = await chef(X + 'b', 'POST', fic('%PDF-b', 'b.pdf')); assert.equal(b.status, 200);
    assert.equal((await com(X + 'b/' + b.j.piece.id)).status, 404); assert.equal((await com(X + 'a/' + b.j.piece.id)).status, 404); assert.equal((await com(X + 'a/' + b.j.piece.id, 'DELETE')).status, 404);
    assert.deepEqual((await com(X + 'resume')).j, { a: 2 }); assert.deepEqual((await chef(X + 'resume')).j, { a: 2, b: 1 });

    /* opportunités regroupées : la gardée montre tout */
    await store.set('demandes/a', { ...await store.get('demandes/a'), jointes: [{ id: 'b' }] }); await store.delete('demandes/b');
    assert.equal((await com(X + 'a')).j.pieces.length, 3); assert.equal((await com(X + 'a/' + b.j.piece.id)).status, 200); assert.deepEqual((await com(X + 'resume')).j, { a: 3 });

    /* suppression → corbeille → restaurée ; effacée définitivement : plus de document */
    const S = '/api/admin/actions/supprimes', cle = async () => (await chef(S)).j.liste.find(x => x.coll === 'piecesOpp');
    assert.equal((await com(u, 'DELETE')).status, 200); assert.equal((await com(u)).status, 404);
    let c = await cle(); assert.match(c.titre, /plan été\.pdf · Client a/);
    assert.equal((await chef(S + '/restaurer', 'POST', { type: 'corbeille', cle: c.cle })).status, 200); assert.equal((await com(u)).status, 200);
    assert.equal((await com(u, 'DELETE')).status, 200); c = await cle();
    assert.equal((await chef(S + '/effacer', 'POST', { items: [{ type: 'corbeille', cle: c.cle }] })).j.efface, 1);
    assert.ok(!disque().some(f => f.startsWith(r.j.piece.id)));
  } finally { srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
