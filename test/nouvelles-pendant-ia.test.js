'use strict';
/* Jean-Luc, 2026-12-15 (Yolanda Diaz) : pendant que l'IA prépare et envoie le devis, la demande ne doit JAMAIS passer
   dans « Opportunités en cours » : elle reste dans « Nouvelles opportunités » jusqu'à « 👤 Je prends ce client ».
   Et l'IA n'est jamais notée comme commercial. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { aTraiter } = require('../server/teamleader');

test('demande à devis automatique : reste dans Nouvelles opportunités à chaque instant', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' };
  const log = { log() {}, warn() {}, error() {}, info() {} };
  const { createApp } = require('../server/index');
  const app = await createApp({ env, noTimers: true, log });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => null) }; };
  const store = app.locals.store;
  /* chaque écriture d'une demande est vérifiée avec les devis du moment */
  const vus = []; const set0 = store.set.bind(store);
  store.set = async (k, v) => { const r = await set0(k, v); if (String(k).startsWith('demandes/') && v) { const dv = (await store.list('devis')).map(x => x.data).filter(Boolean); vus.push({ aTraiter: aTraiter(v, dv), prise: !!v.priseEnCharge, commercial: v.commercial || '', statut: v.statut }); } return r; };
  try {
    const c = await app.locals.catalogue.get();
    const p = c.produits.find(x => x.prixCents > 0 && x.statut !== 'masque' && !x.aCompleter && !(x.groupes || []).length);
    const date = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
    const r = await call('/api/demandes', { method: 'POST', body: { tel: '06 12 34 56 78', evenement: 'Anniversaire', date, invites: 40, cp: '91140', ville: 'Villebon-sur-Yvette', km: 24, nom: 'Yolanda Diaz', email: 'yolanda@example.test', lignes: [{ slug: p.slug, qte: Math.max(40, p.min || 1) }] } });
    assert.equal(r.status, 200); assert.equal(r.j.devisEnvoye, true);
    assert.ok(vus.length >= 2, 'la demande a bien été écrite plusieurs fois');
    for (const [i, v] of vus.entries()) {
      assert.equal(v.prise, false, `écriture ${i} (${v.statut}) : pas de prise en charge par l'IA`);
      assert.ok(!/^IA\b/.test(v.commercial), `écriture ${i} : l'IA n'est pas commercial`);
      assert.equal(v.aTraiter, true, `écriture ${i} (${v.statut}) : toujours dans Nouvelles opportunités`);
    }
    /* « Je prends ce client » : passe dans Opportunités en cours, au nom de celui qui clique */
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const d = (await call('/api/admin/demandes')).j.find(x => x.contact.nom === 'Yolanda DIAZ' || /Yolanda/.test(x.contact.nom));
    assert.equal((await call('/api/admin/actions/prendre-demande/' + d.id, { method: 'POST' })).status, 200);
    const d2 = await store.get('demandes/' + d.id), dv = (await store.list('devis')).map(x => x.data);
    assert.ok(d2.priseEnCharge); assert.ok(d2.commercial && !/^IA\b/.test(d2.commercial));
    assert.equal(aTraiter(d2, dv), false);
  } finally { srv.close(); }
});
