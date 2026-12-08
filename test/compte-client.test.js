'use strict';
/* sacs individuels (2026-12-08) : un prénom par plateau, obligatoire pour une commande de plateaux en ligne */
const sacs = b => b && b.plateaux && Array.isArray(b.lignes) && !b.sansSacs ? { ...b, lignes: b.lignes.map(l => l && !l.prenoms ? { ...l, prenoms: Array.from({ length: Math.max(0, Math.round(+l.qte || 0)) }, (_, i) => 'Invité ' + (i + 1)) } : l) } : b;
/* Demande d'ouverture de compte client (Jean-Luc, 2026-12-02) : lettre + formulaire en ligne, réponse dans le CRM,
   plafond = caution ; paiement « client en compte » des plateaux sur le site avec un code. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const CPT = require('../server/compte-client');
const PCMD = require('../server/plateaux-commandes');

const jourOuvre = n => { let t = Date.now(), k = 0; while (k < n) { t += 864e5; const j = new Date(t).getUTCDay(); if (j > 0 && j < 6) k++; } return new Date(t).toISOString().slice(0, 10); };
const siret = (() => { for (let i = 0; i < 10; i++) { const s = '1234567890001' + i; if (CPT.siretValide(s)) return s; } })();
const PNG = 'data:image/png;base64,' + 'A'.repeat(2000);

test('SIRET : clé de Luhn', () => {
  assert.ok(siret);
  assert.equal(CPT.siretValide('12345678900011'), CPT.siretValide('12345678900011'));
  assert.equal(CPT.siretValide('123'), false);
  assert.equal(CPT.siretValide(siret.slice(0, 13) + ((+siret[13] + 1) % 10)), false);
});

test('lettre : prénom, entreprise et montant remplacés ; e-mail avec bouton vers le formulaire', () => {
  const t = CPT.lettreTexte('', { responsable: 'Claire MARTIN', entreprise: 'ACME', plafondCents: 150000 });
  assert.match(t, /^Bonjour Claire,/); assert.match(t, /pour ACME/); assert.match(t, /1\s500\s€/); assert.match(t, /non|n'encaissons pas/);
  const h = CPT.emailHtml({ d: { responsable: 'Claire MARTIN', entreprise: 'ACME' }, lien: 'https://x.test/compte-client/abc' });
  assert.match(h, /compte-client\/abc/); assert.match(h, /Remplir et signer/);
});

test('demande envoyée → formulaire rempli et signé → compte ouvert (plafond = caution, code) → commande en compte sur le site', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const envois = [];
  const brevo = { live: false, async sendEmail(o) { envois.push({ k: 'email', ...o }); return { test: true }; }, async sendSms(o) { envois.push({ k: 'sms', ...o }); return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body, anonyme } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', ...(anonyme ? {} : { cookie }) }, body: body ? JSON.stringify(sacs(body)) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc && !anonyme) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, j };
  };
  try {
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    /* aperçu puis envoi */
    const ap = await call('/api/admin/comptes-demandes', { method: 'POST', body: { entreprise: 'ACME Conseil', responsable: 'claire martin', email: 'claire@acme.test', apercu: true } });
    assert.equal(ap.status, 200); assert.match(ap.j.html, /Bonjour Claire/);
    assert.equal((await call('/api/admin/comptes-demandes', { method: 'POST', body: { entreprise: 'ACME', responsable: 'x', email: 'pas-un-mail' } })).status, 400);
    const env = await call('/api/admin/comptes-demandes', { method: 'POST', body: { entreprise: 'ACME Conseil', responsable: 'claire martin', tel: '06 12 34 56 78', email: 'Claire@acme.test', site: 'www.acme.test', plafondCents: 150000 } });
    assert.equal(env.status, 200, JSON.stringify(env.j));
    const dem = env.j.demande; assert.equal(dem.statut, 'envoyee'); assert.equal(dem.responsable, 'Claire MARTIN');
    const mail = envois.find(e => e.k === 'email' && e.to === 'claire@acme.test');
    assert.ok(mail); assert.match(mail.html, new RegExp('/compte-client/' + dem.token)); assert.match(mail.subject, /compte client/);

    /* le formulaire en ligne, pré-rempli */
    const tok = dem.token;
    const pg = await call('/compte-client/' + tok, { anonyme: true });
    assert.equal(pg.status, 200); assert.match(pg.j, /ACME Conseil/); assert.match(pg.j, /Claire MARTIN/); assert.match(pg.j, /indemnité forfaitaire pour frais de recouvrement de 40/); assert.match(pg.j, /chèque de caution/);
    assert.equal((await call('/compte-client/' + 'x'.repeat(24), { anonyme: true })).status, 404);

    const rep = { raisonSociale: 'ACME Conseil', forme: 'SAS', siret, tva: 'FR12' + siret.slice(0, 9), siegeAdresse: '1 rue de la Paix', siegeCp: '75002', siegeVille: 'Paris', responsable: 'claire martin', fonction: 'Office manager', tel: '0612345678', email: 'claire@acme.test',
      factIdentique: true, emailFactures: 'factures@acme.test', comptaNom: 'Paul Compta', comptaEmail: 'compta@acme.test', reglement: 'Virement bancaire', bonCommande: 'Non', plafond: '150000', signNom: 'Claire Martin', signQualite: 'Directrice', accepte: true, habilite: true, signature: PNG };
    let r = await call('/api/compte-client/' + tok, { method: 'POST', anonyme: true, body: { ...rep, siret: '12345678900000' } });
    assert.equal(r.status, 400); assert.match(r.j.error, /SIRET/);
    r = await call('/api/compte-client/' + tok, { method: 'POST', anonyme: true, body: { ...rep, plafond: 'autre', plafondAutre: '500' } });
    assert.equal(r.status, 400); assert.match(r.j.error, /au moins/);
    r = await call('/api/compte-client/' + tok, { method: 'POST', anonyme: true, body: { ...rep, signature: '' } });
    assert.equal(r.status, 400); assert.match(r.j.error, /Signez/);
    r = await call('/api/compte-client/' + tok, { method: 'POST', anonyme: true, body: { ...rep, accepte: false } });
    assert.equal(r.status, 400);
    r = await call('/api/compte-client/' + tok, { method: 'POST', anonyme: true, body: rep });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    assert.equal((await call('/api/compte-client/' + tok, { method: 'POST', anonyme: true, body: rep })).status, 409);
    assert.ok(envois.some(e => /Demande d’ouverture de compte signée/.test(e.subject || '')), 'le commercial est prévenu');
    /* la page montre maintenant le document signé */
    const pg2 = await call('/compte-client/' + tok, { anonyme: true });
    assert.match(pg2.j, /signée/); assert.match(pg2.j, /123 456 789/); assert.doesNotMatch(pg2.j, /id="pad"/);

    /* dans le CRM */
    let L = (await call('/api/admin/comptes-demandes')).j.demandes;
    assert.equal(L[0].statut, 'remplie'); assert.equal(L[0].reponse.plafondCents, 150000); assert.equal(L[0].reponse.signature, undefined);
    assert.equal((await call(`/api/admin/comptes-demandes/${dem.id}/ouvrir`, { method: 'POST', body: { cautionCents: 50000 } })).status, 400);
    const ouv = await call(`/api/admin/comptes-demandes/${dem.id}/ouvrir`, { method: 'POST', body: { cautionCents: 150000, cheque: '1234567', banque: 'BNP' } });
    assert.equal(ouv.status, 200, JSON.stringify(ouv.j)); assert.ok(ouv.j.entrepriseId);
    const cl = await app.locals.store.get('clients/' + ouv.j.clientId);
    assert.equal(cl.enCompte, true); assert.equal(cl.compte.cautionCents, 150000); assert.match(cl.compte.code, /^[A-Z2-9]{6}$/);
    assert.equal(cl.adresse, '1 rue de la Paix'); assert.equal(cl.nom, 'Claire MARTIN');
    const ent = await app.locals.store.get('entreprises/' + ouv.j.entrepriseId);
    assert.equal(ent.siret, siret); assert.equal(ent.compte.emailFactures, 'factures@acme.test');
    assert.ok(envois.some(e => e.to === 'claire@acme.test' && /est ouvert/.test(e.subject) && e.text.includes(cl.compte.code)), 'code envoyé au client');
    const ec = (await call(`/api/admin/clients/${ouv.j.clientId}/en-compte`)).j;
    assert.equal(ec.plafondCents, 150000, 'plafond = caution'); assert.equal(ec.minimum, undefined);
    assert.equal((await call('/api/admin/plateaux/comptes')).j.entreprises[0].plafondCents, 150000);

    /* le site : paiement client en compte avec le code */
    const c = await app.locals.catalogue.get();
    const p = c.produits.find(x => PCMD.estPlateau(x) && x.statut !== 'masque' && x.prixCents >= 2000 && !(x.groupes || []).some(g => !g.facultatif));
    const sel = await call('/ma-selection', { anonyme: true });
    assert.match(sel.j, /Paiement client en compte/); assert.match(sel.j, /Comment devenir client en compte/); assert.match(sel.j, /mandat de prélèvement SEPA/); assert.doesNotMatch(sel.j, /20 plateaux/);
    const date = jourOuvre(4);
    const cmd = (code, qte = 10, email = 'jean@acme.test') => call('/api/demandes', { method: 'POST', anonyme: true, body: { plateaux: true, nom: 'Jean Dupont', email, tel: '0612345678', societe: 'ACME Conseil', date, adresse: '1 rue de la Paix', cp: '91140', ville: 'Villebon-sur-Yvette', km: 2, paiement: 'compte', codeCompte: code, cgv: true, rgpd: 'on', lignes: [{ slug: p.slug, qte }] } });
    r = await cmd('ZZZZZZ'); assert.equal(r.status, 400); assert.match(r.j.error, /pas reconnu/);
    r = await cmd(cl.compte.code.toLowerCase(), 200); assert.equal(r.status, 400); assert.match(r.j.error, /dépasse le montant autorisé/);
    r = await cmd(cl.compte.code.toLowerCase());
    assert.equal(r.status, 200, JSON.stringify(r.j)); assert.equal(r.j.commande, true);
    const dv = (await app.locals.store.list('devis')).map(x => x.data).find(x => x.numero === r.j.numero);
    assert.equal(dv.clientId, ouv.j.clientId, 'la commande va sur le compte de l’entreprise'); assert.equal(dv.commandeDirecte.paiement, 'compte');
    const page = await call('/devis/' + dv.token, { anonyme: true });
    assert.match(page.j, /Client en compte/);
    const ec2 = (await call(`/api/admin/clients/${ouv.j.clientId}/en-compte`)).j;
    assert.ok(ec2.encoursCents > 0); assert.equal(ec2.plateaux, undefined, 'plus de règle des 20 plateaux');
  } finally { srv.close(); }
});
