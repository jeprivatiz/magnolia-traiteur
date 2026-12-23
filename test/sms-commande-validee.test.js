'use strict';
/* SMS « Une commande a été validée » (Jean-Luc, 2026-12-23) : part quand le client accepte son devis en ligne, jamais s'il refuse ;
   numéro modifiable (réglage commandeSms), vide = aucun ; pas de doublon avec les alertes de l'équipe ou des plateaux repas. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('SMS à chaque commande validée par le client', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const envois = [];
  const brevo = { live: false, async sendEmail() { return { test: true }; }, async sendSms(o) { envois.push(o); return {}; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port, store = app.locals.store;
  let cookie = '';
  const call = async (u, method, body) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: JSON.stringify(body) });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return r.status;
  };
  let n = 0;
  const devis = async lignes => {
    const id = 'v_sms' + ++n;
    await store.set('devis/' + id, { id, numero: 'D-TEST-' + n, token: 'jetonessaisms' + n, statut: 'envoye', clientId: 'c_sms', evenement: { type: 'Anniversaire', date: '2027-06-12', invites: 40, adresse: '12 rue de la Paix', cp: '91140', ville: 'Villebon-sur-Yvette' }, lignes: lignes || [{ designation: 'Buffet', qte: 40, puCents: 2500, tva: 10 }], createdAt: new Date().toISOString() });
    await store.set('_devistoken/' + require('crypto').createHash('sha256').update('jetonessaisms' + n).digest('hex'), { id });
    return id;
  };
  const repondre = async (action, lignes) => {
    await devis(lignes); envois.length = 0;
    assert.equal(await call(`/api/devis/jetonessaisms${n}/${action}`, 'POST', { nom: 'Marie Dupont' }), 200);
    await new Promise(r => setTimeout(r, 150));
    return envois.map(e => ({ to: String(e.to).replace(/\D/g, ''), t: e.content, equipe: e.equipe }));
  };
  try {
    await store.set('clients/c_sms', { id: 'c_sms', nom: 'Marie DUPONT', email: 'marie@example.test', tel: '06 11 22 33 44' });
    assert.equal(await call('/api/auth/login', 'POST', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' }), 200);
    /* numéro par défaut */
    let L = await repondre('accepter');
    assert.equal(L.length, 1); assert.equal(L[0].to, '0658226969'); assert.equal(L[0].equipe, true);
    assert.match(L[0].t, /une commande a été validée ! Marie DUPONT a accepté le devis D-TEST-1 : 1 000,00 € TTC, 40 pers\. le 12 juin 2027\. Tél\. client : 06 11 22 33 44\. http\S+\/admin#\/devis\/v_sms1$/);
    /* une deuxième acceptation est refusée : pas de second SMS */
    envois.length = 0; assert.equal(await call('/api/devis/jetonessaisms1/accepter', 'POST', { nom: 'Marie Dupont' }), 400); assert.equal(envois.length, 0);
    /* refus : rien */
    assert.equal((await repondre('refuser')).length, 0);
    /* numéro changé, deux numéros, dont un déjà dans les alertes de l'équipe : un seul SMS chacun */
    assert.equal(await call('/api/admin/site', 'PUT', { commandeSms: '0600000001, 0600000002', alertes: { emails: '', sms: '06 00 00 00 02' } }), 200);
    L = await repondre('accepter');
    assert.deepEqual(L.map(x => x.to).sort(), ['0600000001', '0600000002']);
    for (const x of L) assert.match(x.t, /une commande a été validée/);
    /* plateaux repas : la personne déjà prévenue par « Qui prévenir » n'a pas de second SMS */
    await store.set('plateauxAlertes/reglages', { actif: true, personnes: [{ id: 'p1', nom: 'Jean LUC', tel: '06 00 00 00 01', email: '', canaux: ['sms'], contenu: 'tout', plateaux: [], recap: false, actif: true }] });
    const p = (await app.locals.catalogue.get()).bySlug.get('plateau-repas-riviera');
    L = await repondre('accepter', [{ produit: p.slug, designation: p.titre, qte: 6, puCents: p.prixCents, tva: 10 }]);
    assert.deepEqual(L.map(x => x.to).sort(), ['0600000001', '0600000002']);
    assert.match(L.find(x => x.to === '0600000001').t, /Plateaux repas/);
    /* case vide : aucun SMS */
    assert.equal(await call('/api/admin/site', 'PUT', { commandeSms: '', alertes: { emails: '', sms: '' } }), 200);
    await store.set('plateauxAlertes/reglages', { actif: true, personnes: [] });
    assert.equal((await repondre('accepter')).length, 0);
  } finally { srv.close(); }
});
