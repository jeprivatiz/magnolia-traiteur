'use strict';
/* Sauvegarde de chaque nuit (2026-12-27) : faux stockage S3 local, signature, copie, relecture, garde, échecs, remise en place. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { createS3, signer } = require('../server/s3');
const { createSauvegarde, aEffacer } = require('../server/sauvegarde');
const { FileStore } = require('../server/store');
const { restaurer } = require('../scripts/restaurer-sauvegarde');

const muet = { log() {}, warn() {}, error() {}, info() {} };
/* faux S3 : vérifie la signature, garde les objets en mémoire, listes par pages de 2 */
async function fauxS3({ verrou = false } = {}) {
  const objets = new Map(), M = { panne: false, abimer: false, puts: [], entetes: {} };
  const srv = http.createServer((req, res) => {
    const bouts = []; req.on('data', b => bouts.push(b)); req.on('end', () => {
      const u = new URL(req.url, 'http://x'), rep = (c, t = '', h = {}) => { res.writeHead(c, h); res.end(t); };
      if (M.panne) return rep(403, '<Error><Code>InvalidAccessKeyId</Code></Error>');
      const noms = /SignedHeaders=([^,]+)/.exec(req.headers.authorization)[1].split(';').filter(n => !/^x-amz-(date|content-sha256)$/.test(n));
      const d = req.headers['x-amz-date'], quand = new Date(d.replace(/(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z/, '$1-$2-$3T$4:$5:$6Z'));
      const s = signer({ methode: req.method, chemin: u.pathname, query: Object.fromEntries(u.searchParams), entetes: Object.fromEntries(noms.map(n => [n, req.headers[n]])), corpsSha: req.headers['x-amz-content-sha256'], acces: 'A', secret: 'S', region: 'eu-test', quand });
      if (s.entetes.authorization !== req.headers.authorization) return rep(403, '<Error><Code>SignatureDoesNotMatch</Code></Error>');
      const cle = decodeURIComponent(u.pathname).replace(/^\/seau\/?/, '');
      if (req.method === 'PUT') { M.puts.push(cle); M.entetes[cle] = req.headers; objets.set(cle, Buffer.concat(bouts)); return rep(200, '', { 'x-amz-version-id': 'v1' }); }
      if (req.method === 'DELETE') { objets.delete(cle); return rep(204); }
      if (u.searchParams.has('object-lock')) return verrou ? rep(200, '<ObjectLockConfiguration><ObjectLockEnabled>Enabled</ObjectLockEnabled></ObjectLockConfiguration>') : rep(404, '<Error><Code>ObjectLockConfigurationNotFoundError</Code></Error>');
      if (!cle) {
        const l = [...objets.keys()].filter(k => k.startsWith(u.searchParams.get('prefix'))).sort(), i = +(u.searchParams.get('continuation-token') || 0), x = l.slice(i, i + 2);
        return rep(200, `<R><IsTruncated>${i + 2 < l.length}</IsTruncated><NextContinuationToken>${i + 2}</NextContinuationToken>${x.map(k => `<Contents><Key>${k.replace(/&/g, '&amp;')}</Key><Size>${objets.get(k).length}</Size></Contents>`).join('')}</R>`);
      }
      const o = objets.get(cle); return o ? rep(200, M.abimer ? o.subarray(0, 20) : o) : rep(404, '<Error><Code>NoSuchKey</Code></Error>');
    });
  });
  await new Promise(r => srv.listen(0, r));
  const s3 = createS3({ adresse: 'http://127.0.0.1:' + srv.address().port, conteneur: 'seau', acces: 'A', secret: 'S', region: 'eu-test', pause: 1 });
  return { srv, s3, objets, M };
}
async function site() {
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-sauv-')), dbFile = path.join(racine, 'db.json'), store = new FileStore(dbFile);
  await store.set('clients/a', { nom: 'Zoé & l’été' }); await store.set('devis/d1', { ttcCents: 1200 }); await store.set('_sessions/x', { uid: 'u' });
  fs.mkdirSync(path.join(racine, 'uploads')); fs.mkdirSync(path.join(racine, 'prive/boite/t1'), { recursive: true });
  fs.writeFileSync(path.join(racine, 'uploads/photo été (1).jpg'), 'IMAGE'); fs.writeFileSync(path.join(racine, 'prive/boite/t1/a&b.pdf'), 'PDF'); fs.writeFileSync(path.join(racine, 'uploads/x.tmp'), 'tmp');
  await store.flush();
  return { racine, dbFile, store, dirs: { racine, uploadDir: path.join(racine, 'uploads'), boiteDir: path.join(racine, 'prive/boite') } };
}

test('signature : exemple officiel AWS (GET Object, 2013-05-24)', () => {
  const s = signer({ methode: 'GET', chemin: '/test.txt', entetes: { host: 'examplebucket.s3.amazonaws.com', range: 'bytes=0-9' }, corpsSha: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', acces: 'AKIAIOSFODNN7EXAMPLE', secret: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY', region: 'us-east-1', quand: new Date('2013-05-24T00:00:00Z') });
  assert.match(s.entetes.authorization, /Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41$/);
});
test('région lue dans l’adresse OVH', () => assert.equal(createS3({ adresse: 's3.eu-west-par.io.cloud.ovh.net' }).region, 'eu-west-par'));

test('une sauvegarde par nuit, fichiers envoyés une seule fois, puis remise en place identique', async () => {
  const F = await fauxS3({ verrou: true }), W = await site();
  let t = Date.parse('2026-12-27T12:00:00Z');
  const S = createSauvegarde({ ...W, env: {}, s3: F.s3, log: muet, maintenant: () => t });
  try {
    const r = await S.tour();
    assert.equal(r.docs, 2); assert.equal(r.fichiers, 2); assert.equal(r.envoyes, 2);
    const cle = F.M.puts.find(k => k.startsWith('base/'));
    assert.equal(F.M.entetes[cle]['x-amz-object-lock-mode'], 'COMPLIANCE');
    assert.equal(await S.tour(), null, 'déjà faite ce jour');
    t = Date.parse('2026-12-28T01:30:00Z'); assert.equal(await S.tour(), null, '2 h 30 à Paris : trop tôt');
    t = Date.parse('2026-12-28T02:05:00Z'); assert.equal((await S.tour()).envoyes, 0, 'fichiers déjà copiés');
    /* fichier effacé du site : gardé 90 jours dans la sauvegarde */
    fs.unlinkSync(path.join(W.racine, 'uploads/photo été (1).jpg'));
    t += 86400e3; await S.tour(); t += 60 * 86400e3; await S.tour();
    assert.ok(F.objets.has('fichiers/uploads/photo été (1).jpg'));
    const vers = path.join(W.racine, '..', path.basename(W.racine) + '-remis');
    const x = await restaurer({ s3: F.s3, vers });
    assert.equal(x.fichiers, 2);
    const remis = new FileStore(path.join(vers, 'db.json'));
    assert.deepEqual(await remis.get('clients/a'), { nom: 'Zoé & l’été' });
    assert.equal(await remis.get('_sessions/x'), null);
    assert.equal(remis.docs.get('devis/d1').updatedAt, W.store.docs.get('devis/d1').updatedAt, 'dates gardées');
    assert.equal(fs.readFileSync(path.join(vers, 'prive/boite/t1/a&b.pdf'), 'utf8'), 'PDF');
    await assert.rejects(restaurer({ s3: F.s3, vers }), /pas vide/);
    t += 91 * 86400e3; await S.tour();
    assert.ok(!F.objets.has('fichiers/uploads/photo été (1).jpg'));
  } finally { F.srv.close(); }
});

test('échec : message clair, nouvel essai après une heure, équipe prévenue au 3e ; copie abîmée refusée', async () => {
  const F = await fauxS3(), W = await site(), alertes = [];
  let t = Date.parse('2026-12-27T12:00:00Z');
  const S = createSauvegarde({ ...W, env: {}, s3: F.s3, log: muet, maintenant: () => t, alerter: async (s, x) => alertes.push(x) });
  try {
    F.M.panne = true;
    await assert.rejects(S.tour(), /SAUVEGARDE_ACCES/);
    assert.equal(await S.tour(), null, 'pas de nouvel essai tout de suite');
    for (let i = 0; i < 3; i++) { t += 3601e3; await assert.rejects(S.tour()); }
    assert.equal(alertes.length, 1);
    F.M.panne = false; F.M.abimer = true; t += 3601e3;
    await assert.rejects(S.tour(), /différente/); assert.equal((await S.etat()).dernierOk, null);
    F.M.abimer = false; t += 3601e3; await S.tour();
    const e = await S.etat(); assert.equal(e.erreur, null); assert.ok(e.dernierOk); assert.equal(e.verrou, false);
  } finally { F.srv.close(); }
});

test('garde : 30 jours, puis la première du mois pendant un an, jamais la dernière', () => {
  const now = Date.parse('2027-12-31T03:00:00Z'), copies = [];
  for (let i = 0; i <= 500; i++) copies.push({ cle: 'k' + i, at: new Date(now - i * 86400e3).toISOString() });
  const partis = new Set(aEffacer(copies, now).map(c => c.cle)), restent = copies.filter(c => !partis.has(c.cle));
  assert.equal(restent.filter(c => now - Date.parse(c.at) <= 30 * 86400e3).length, 31);
  assert.ok(restent.length >= 41 && restent.length <= 43, String(restent.length));
  assert.equal(aEffacer([{ cle: 'seule', at: '2020-01-01T00:00:00Z' }], now).length, 0);
});

test('sans réglages : rien ne part, l’écran dit ce qui manque', async () => {
  const W = await site(), S = createSauvegarde({ ...W, env: { SAUVEGARDE_ADRESSE: 's3.eu-west-par.io.cloud.ovh.net' }, log: muet });
  assert.equal(await S.tour(), null);
  const e = await S.etat(); assert.equal(e.configuree, false); assert.deepEqual(e.manque, ['SAUVEGARDE_CONTENEUR', 'SAUVEGARDE_ACCES', 'SAUVEGARDE_SECRET']);
});
