'use strict';
/* Copie complète sur l'ordinateur (2026-12-31) : vraies archives .tar ouvertes avec tar, puis remise en place identique. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const express = require('express');
const { createSauvegarde } = require('../server/sauvegarde');
const { createCopieOrdi } = require('../server/copie-ordi');
const { FileStore } = require('../server/store');
const { restaurer, dossierLocal } = require('../scripts/restaurer-sauvegarde');

test('parties, noms longs et accentués, taille annoncée, remise en place, fichier disparu', async () => {
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-ordi-')), dbFile = path.join(racine, 'db.json'), store = new FileStore(dbFile);
  await store.set('clients/a', { nom: 'Zoé & l’été' }); await store.set('_sessions/x', { uid: 'u' });
  const F = { 'uploads/photo été (1).jpg': Buffer.alloc(700000, 'a'), ['uploads/' + 'long-'.repeat(35) + '.jpg']: Buffer.from('LONG'), 'uploads/vide.txt': Buffer.alloc(0), 'uploads/rond.bin': Buffer.alloc(1024, 7), 'prive/boite/t1/a&b.pdf': Buffer.from('PDF') };
  for (const [r, b] of Object.entries(F)) { fs.mkdirSync(path.dirname(path.join(racine, r)), { recursive: true }); fs.writeFileSync(path.join(racine, r), b); }
  await store.flush();
  const sauvegarde = createSauvegarde({ store, env: {}, dbFile, dirs: { racine, uploadDir: path.join(racine, 'uploads'), boiteDir: path.join(racine, 'prive/boite') } });
  const C = createCopieOrdi({ store, sauvegarde, partieMax: 300000 });
  const app = express(); let erreur = '';
  app.get('/:id/:n', (req, res) => C.envoyer(req.params.id, +req.params.n, res).then(ok => ok || res.sendStatus(410), e => { erreur = e.message; }));
  const srv = app.listen(0); await new Promise(r => srv.once('listening', r));
  const url = 'http://127.0.0.1:' + srv.address().port;
  try {
    const plan = C.preparer(), ouvert = path.join(racine, '..', path.basename(racine) + '-ouvert'); fs.mkdirSync(ouvert);
    assert.ok(plan.parties.length > 1); assert.equal(plan.parties.reduce((t, p) => t + p.fichiers, 0), 5);
    for (let n = 1; n <= plan.parties.length; n++) {
      const r = await fetch(`${url}/${plan.id}/${n}`), b = Buffer.from(await r.arrayBuffer());
      assert.equal(b.length, +r.headers.get('content-length'));
      const f = path.join(ouvert, '..', path.basename(ouvert) + n + '.tar'); fs.writeFileSync(f, b);
      execFileSync('tar', ['-xf', f, '-C', ouvert]);
    }
    await new Promise(r => setTimeout(r, 50));
    const e = await C.etat(); assert.equal(e.faites.length, e.total); assert.equal(e.docs, 1);
    const vers = path.join(racine, '..', path.basename(racine) + '-remis');
    assert.equal((await restaurer({ s3: dossierLocal(ouvert), vers })).fichiers, 5);
    for (const [r, b] of Object.entries(F)) assert.ok(fs.readFileSync(path.join(vers, r)).equals(b), r);
    const remis = new FileStore(path.join(vers, 'db.json'));
    assert.deepEqual(await remis.get('clients/a'), { nom: 'Zoé & l’été' }); assert.equal(await remis.get('_sessions/x'), null);
    assert.equal((await fetch(`${url}/inconnu/1`)).status, 410);
    /* un fichier disparu : téléchargement en échec, jamais une archive fausse notée comme faite */
    const p2 = C.preparer(); fs.unlinkSync(path.join(racine, 'prive/boite/t1/a&b.pdf'));
    await assert.rejects(fetch(`${url}/${p2.id}/1`).then(r => r.arrayBuffer()));
    assert.match(erreur, /ENOENT/); assert.equal((await C.etat()).id, plan.id);
  } finally { srv.close(); }
});
