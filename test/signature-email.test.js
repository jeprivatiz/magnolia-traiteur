'use strict';
/* Signature commune des e-mails aux clients (Jean-Luc, 2026-12-12) : Prénom NOM + portable du commercial, logo cliquable vers le site */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const SIG = require('../server/signature');

test('bloc de signature : nom, portable, logo en adresse complète cliquable vers le site', () => {
  const R = { telephone: '07 63 66 98 92', entreprise: { site: 'magnoliatraiteur.fr' } };
  const h = SIG.blocHtml({ nom: 'Romain GOUJON', portable: '+33611111111' }, { R, siteUrl: 'https://exemple.test' });
  assert.match(h, /Romain GOUJON/);
  assert.match(h, /06 11 11 11 11/);
  assert.match(h, /<a href="https:\/\/www\.magnoliatraiteur\.fr"[^>]*><img src="https:\/\/exemple\.test\/brand\/monogramme-or\.png"/);
  const e = SIG.blocHtml(null, { R, siteUrl: 'https://exemple.test' });
  assert.match(e, /L’équipe Magnolia Traiteur/); assert.match(e, /07 63 66 98 92/);
  /* l'ancienne signature d'équipe est remplacée, une seule signature */
  const m = SIG.inserer('<html><body><p>Bonjour,</p><p>Belle journée,<br>L’équipe Magnolia Traiteur<br>07 63 66 98 92</p></body></html>', h);
  assert.doesNotMatch(m, /L’équipe Magnolia Traiteur/);
  assert.ok(m.indexOf('Romain GOUJON') < m.indexOf('</body>'));
  assert.equal(SIG.inserer(m, h), m, 'jamais deux fois');
  assert.match(SIG.insererTexte('Bonjour\n\nL’équipe Magnolia Traiteur\n07 63 66 98 92', SIG.blocTexte({ nom: 'Romain GOUJON', portable: '0611111111' }, { R })), /Bonjour\n\n--\nRomain GOUJON\nMagnolia Traiteur\n06 11 11 11 11\nhttps:\/\/www\.magnoliatraiteur\.fr$/);
});

test('e-mails réels : anniversaire signé par la personne, alertes équipe sans signature', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '', SITE_URL: 'https://magnolia.exemple' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => ({})) }; };
  const store = app.locals.store;
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const moi = (await store.list('_users')).find(x => x.data.email === 'chef@magnolia.test');
    await store.set('_users/' + moi.id, { ...moi.data, prenom: 'Jean-Luc', nomFamille: 'BERNARD', name: 'Jean-Luc BERNARD', portable: '0600000001' });
    const cl = (await call('/api/admin/clients', { method: 'POST', body: { nom: 'Alice Martin', email: 'alice@example.test' } })).j;
    const r = await call('/api/admin/actions/anniversaire/' + cl.id, { method: 'POST', body: { canal: 'email' } });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    const mail = (await store.list('_outbox')).map(d => d.data).find(o => o.kind === 'email' && o.payload.to[0].email === 'alice@example.test');
    const h = mail.payload.htmlContent;
    assert.match(h, /Jean-Luc BERNARD/); assert.match(h, /06 00 00 00 01/);
    assert.match(h, /<a href="https:\/\/www\.magnoliatraiteur\.fr"[^>]*><img src="https:\/\/magnolia\.exemple\/brand\/monogramme-or\.png"/);
    assert.doesNotMatch(h, /L’équipe Magnolia Traiteur<br>/, 'plus de double signature');
    assert.match(mail.payload.textContent, /Jean-Luc BERNARD\nMagnolia Traiteur\n06 00 00 00 01/);
  } finally { srv.close(); }
});

test('accusé de réception Standard : premier devis déjà parti ou en préparation', () => {
  const GA = require('../server/gestion-alertes'), DIF = require('../server/diffusion');
  const mod = GA.MODELES_DEFAUT.emails.find(m => m.id === 'e-standard');
  const d = { contact: { nom: 'Marie DUPONT' }, evenement: {} };
  const a = GA.emailClient({ modele: mod, v: GA.valeurs(d, { lien: 'https://x.test/espace' }), corpsHtml: DIF.corpsHtml, site: 'https://x.test' });
  assert.match(a.text, /Bonjour Marie,\n\nMerci d’avoir pensé à Magnolia Traiteur[\s\S]*Vous avez dû recevoir votre premier devis[\s\S]*vous appellera très prochainement[\s\S]*https:\/\/x\.test\/espace\n\nÀ très bientôt,$/);
  assert.match(a.html, /<!--pied-->/);
  const b = GA.valeurs(d, { devisEnvoye: false });
  assert.match(b.devis, /Nous préparons votre premier devis/);
});
