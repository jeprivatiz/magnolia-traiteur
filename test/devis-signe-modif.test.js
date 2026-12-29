'use strict';
/* Modifier un devis signé : version signée gardée, accord du client, factures (Jean-Luc, 2026-12-29) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const AVN = require('../server/devis-avenant');

test('changements : seulement ce qui concerne le client', () => {
  const a = { lignes: [{ designation: 'Buffet', qte: 60, unite: 'personne', puCents: 3000, tva: 10, coutCents: 900 }, { designation: 'Serveur', qte: 2, puCents: 20000, tva: 20 }], remiseCents: 0 };
  assert.deepEqual(AVN.changements(a, { ...a, acomptePct: null, conditions: '', lignes: [{ type: 'titre', designation: 'Buffets' }, a.lignes[1], { ...a.lignes[0], coutCents: 1000 }] }), [], 'ordre, titres et prix d’achat ne comptent pas');
  const c = AVN.changements(a, { ...a, remiseCents: 5000, lignes: [{ ...a.lignes[0], qte: 70 }, { designation: 'DJ', qte: 1, puCents: 50000, tva: 20 }] }).join('|').replace(/[\u00a0\u202f]/g, ' ');
  assert.match(c, /Buffet : 60 personnes → 70 personnes/); assert.match(c, /Ajouté : DJ, 1 \(500,00 € TTC\)/); assert.match(c, /Retiré : Serveur, 2/); assert.match(c, /Remise sur le total/);
});

test('devis signé modifié : validation du client en ligne ou accord noté, facture à jour', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-')), mails = [], sms = [];
  const brevo = { live: false, async sendEmail(m) { mails.push(m); return { test: true }; }, async sendSms(m) { sms.push(m); return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body, anonyme } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', ...(anonyme ? {} : { cookie }) }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc && !anonyme) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, j };
  };
  const post = (u, body, o) => call(u, { method: 'POST', body, ...o }), put = (u, body) => call(u, { method: 'PUT', body });
  try {
    await post('/api/auth/login', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' });
    const c = (await post('/api/admin/clients', { nom: 'Claire MARTIN', prenom: 'Claire', nomFamille: 'MARTIN', email: 'claire@example.test', tel: '0612345678' })).j;
    const id = (await post('/api/admin/actions/devis-vierge', { clientId: c.id })).j.id, U = '/api/admin/devis/' + id, X = '/api/admin/actions/avenant-devis/' + id;
    let d = (await call(U)).j;
    const buffet = { designation: 'Buffet', qte: 60, unite: 'personne', puCents: 3000, tva: 10 };
    await put(U, { ...d, evenement: { type: 'Mariage', date: '2027-06-12', invites: 60, adresse: '8 rue Velpeau', cp: '92160', ville: 'Antony' }, lignes: [buffet] });
    await post('/api/admin/actions/envoyer-devis/' + id, { canaux: ['email'] });
    d = (await call(U)).j;
    assert.equal((await post(`/api/devis/${d.token}/accepter`, { nom: 'Claire MARTIN' }, { anonyme: true })).status, 200);
    const rg = (await post('/api/admin/actions/reglement-devis/' + id, { montantCents: 90000, date: '2026-12-29', moyen: 'Virement' })).j;
    d = (await call(U)).j;
    const opp = d.demandeId && (await call('/api/admin/demandes/' + d.demandeId)).j.statut;
    /* prix d'achat seul : rien à valider */
    await put(U, { ...d, lignes: [{ ...d.lignes[0], coutCents: 1000 }] }); d = (await call(U)).j; assert.equal(d.avenant, undefined);
    /* modification */
    await put(U, { ...d, lignes: [{ ...d.lignes[0], qte: 70 }] }); d = (await call(U)).j;
    assert.equal(d.statut, 'accepte'); assert.equal(d.avenant.ttcAvant, 180000); assert.equal(d.avenant.ttcApres, 210000); assert.equal(d.signature.nom, 'Claire MARTIN');
    let page = (await call('/devis/' + d.token, { anonyme: true })).j;
    assert.match(page, /Votre devis a été modifié : à valider/); assert.match(page, /Modification à valider<\/span>/); assert.match(page, /data-avn-form/);
    assert.match((await call(`/devis/${d.token}/version/0`, { anonyme: true })).j, /Version signée du devis/);
    assert.equal((await call(`/devis/${d.token}/version/4`, { anonyme: true })).status, 404);
    let f = (await call('/api/admin/actions/facture/' + rg.id)).j; assert.equal(f.etat.ttcCents, 180000, 'facture inchangée avant l’accord');
    /* renvoi au client : il est prévenu de la modification, l'opportunité ne recule pas */
    mails.length = 0; await post('/api/admin/actions/envoyer-devis/' + id, { canaux: ['email', 'sms'] });
    assert.match(mails[0].subject, /a été modifié : merci de le valider/); assert.match(mails[0].html, /60 personnes → 70 personnes/); assert.match(sms.at(-1).content, /a été modifié/);
    if (opp) assert.equal((await call('/api/admin/demandes/' + d.demandeId)).j.statut, opp);
    /* un onglet resté ouvert n'efface pas la modification ; version périmée refusée */
    d = (await call(U)).j; const vieux = d.avenant.at;
    const { avenant, ...sans } = d; await put(U, sans); assert.equal((await call(U)).j.avenant.at, vieux, 'même contenu : même demande d’accord');
    await new Promise(r => setTimeout(r, 5));
    await put(U, { ...d, lignes: [{ ...d.lignes[0], qte: 80 }] }); d = (await call(U)).j;
    assert.equal(d.avenant.ttcAvant, 180000, 'toujours comparé à la version signée'); assert.match(d.avenant.changements[0], /60 personnes → 80 personnes/);
    const V = `/api/devis/${d.token}/valider-modification`;
    assert.equal((await post(V, { nom: 'Claire MARTIN', version: vieux }, { anonyme: true })).status, 409);
    assert.equal((await post(V, { nom: '', version: d.avenant.at }, { anonyme: true })).status, 400);
    const ok = await post(V, { nom: 'Claire MARTIN', version: d.avenant.at }, { anonyme: true }); assert.equal(ok.status, 200, JSON.stringify(ok.j));
    d = (await call(U)).j; assert.equal(d.avenant, undefined); assert.equal(d.avenants[0].accord.nom, 'Claire MARTIN');
    f = (await call('/api/admin/actions/facture/' + rg.id)).j; assert.equal(f.etat.ttcCents, 240000); assert.equal(f.etat.resteCents, 150000);
    page = (await call('/devis/' + d.token, { anonyme: true })).j.replace(/[\u00a0\u202f]/g, ' ');
    assert.match(page, /validée en ligne par <b>Claire MARTIN/); assert.match(page, /1 500,00 €/); assert.doesNotMatch(page, /data-avn-form/);
    /* retour à la version acceptée */
    await put(U, { ...d, lignes: [{ ...d.lignes[0], qte: 90 }] }); assert.equal((await post(X, { action: 'annuler' })).status, 200);
    d = (await call(U)).j; assert.equal(d.lignes[0].qte, 80); assert.equal(d.avenant, undefined);
    /* facture envoyée : elle ne bouge plus, accord noté par l'équipe */
    await post('/api/admin/actions/envoyer-facture/' + rg.id, { canaux: ['email'] });
    await put(U, { ...d, lignes: [...d.lignes, { designation: 'DJ', qte: 1, unite: 'forfait', puCents: 50000, tva: 20 }] });
    assert.equal((await post(X, { action: 'valider' })).status, 400);
    const r = await post(X, { action: 'valider', comment: 'Accord par téléphone' }); assert.equal(r.status, 200, JSON.stringify(r.j));
    assert.match(r.j.alertes.join('|'), /déjà partie chez le client/); assert.equal((await call('/api/admin/actions/facture/' + rg.id)).j.etat.ttcCents, 240000);
    d = (await call(U)).j; assert.equal(d.avenants.length, 2); assert.equal(d.avenants[1].accord.comment, 'Accord par téléphone');
  } finally { srv.close(); }
});
