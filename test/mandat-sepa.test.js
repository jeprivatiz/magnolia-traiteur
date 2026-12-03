'use strict';
/* Mandat de prélèvement SEPA (Jean-Luc, 2026-12-03) : deuxième façon de devenir client en compte (avec le chèque de caution) ;
   les anciennes règles « 20 commandes » / « 20 plateaux » disparaissent partout. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const SEPA = require('../server/mandat-sepa');
const CPT = require('../server/compte-client');
const CMDP = require('../server/commande-plateaux');

const IBAN = 'FR7630006000011234567890189', siret = (() => { for (let i = 0; i < 10; i++) { const s = '1234567890001' + i; if (CPT.siretValide(s)) return s; } })();
const PNG = 'data:image/png;base64,' + 'A'.repeat(2000);

test('IBAN, BIC, RUM, ICS et mentions CORE / B2B', () => {
  assert.equal(SEPA.ibanValide(IBAN), true); assert.equal(SEPA.ibanValide('fr76 3000 6000 0112 3456 7890 189'), true);
  assert.equal(SEPA.ibanValide('FR7630006000011234567890188'), false, 'mauvaise clé'); assert.equal(SEPA.ibanValide('US7630006000011234567890189'), false, 'hors SEPA');
  assert.equal(SEPA.ibanMasque(IBAN), 'FR76 •••• •••• •••• 0189'); assert.equal(SEPA.ibanJoli(IBAN), 'FR76 3000 6000 0112 3456 7890 189');
  assert.equal(SEPA.bicValide('AGRIFRPP'), true); assert.equal(SEPA.bicValide('AGRIFRPP882'), true); assert.equal(SEPA.bicValide('AGRI'), false);
  assert.match(SEPA.rum(new Date('2026-12-03T10:00:00Z')), /^MAGNOLIA-20261203-[A-Z2-9]{5}$/); assert.ok(SEPA.rum().length <= 35);
  assert.equal(SEPA.icsValide('FR12 ZZZ 123456'), true); assert.equal(SEPA.icsValide('abc'), false);
  assert.match(SEPA.mentions('CORE', 'Magnolia Traiteur').join(' '), /8 semaines/);
  assert.match(SEPA.mentions('B2B', 'Magnolia Traiteur').join(' '), /interentreprises/); assert.doesNotMatch(SEPA.mentions('B2B', 'M').join(' '), /8 semaines/);
  const base = { raisonSociale: 'ACME', adresse: '1 rue', cp: '75002', ville: 'Paris', pays: 'France', titulaire: 'ACME', iban: IBAN, bic: 'agrifrpp', signNom: 'Claire', signQualite: 'DAF', lieu: 'Paris', autorise: true, habilite: true, signature: PNG };
  assert.match(SEPA.lireReponse({ ...base, iban: 'FR7630006000011234567890188' }).erreur, /IBAN/);
  assert.match(SEPA.lireReponse({ ...base, bic: 'XX' }).erreur, /BIC/);
  assert.match(SEPA.lireReponse({ ...base, autorise: false }).erreur, /autorise/);
  assert.match(SEPA.lireReponse(base, { type: 'B2B' }).erreur, /banque/);
  const ok = SEPA.lireReponse(base).reponse; assert.equal(ok.bic, 'AGRIFRPP'); assert.equal(ok.iban, IBAN);
  /* règles affichées sur le site : SEPA ou caution, plus de 20 commandes / 20 plateaux */
  const info = CMDP.COMPTE_INFO.join(' ');
  assert.match(info, /prélèvement SEPA/); assert.match(info, /chèque de caution/); assert.doesNotMatch(info, /20 commandes|20 plateaux/);
  const cgv = fs.readFileSync(path.join(__dirname, '..', 'data', 'cgv-traiteur.txt'), 'utf8');
  assert.match(cgv, /mandat de prélèvement SEPA/); assert.doesNotMatch(cgv, /20 commandes|20 plateaux/);
  assert.doesNotMatch(CPT.conditions({}).map(x => x.join(' ')).join(' '), /20 commandes|20 plateaux/);
  assert.match(CPT.LETTRE_DEFAUT, /prélèvement SEPA/);
});

test('mandat envoyé → signé en ligne → client en compte grâce au mandat ; ouverture de compte avec garantie SEPA', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const envois = [];
  const brevo = { live: false, async sendEmail(o) { envois.push({ k: 'email', ...o }); return { test: true }; }, async sendSms(o) { envois.push({ k: 'sms', ...o }); return { test: true }; } };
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
  try {
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    /* CGV en ligne : la mise à jour unique a retiré les 20 commandes / 20 plateaux */
    const cgv = await call('/cgv', { anonyme: true });
    assert.match(cgv.j, /mandat de prélèvement SEPA/); assert.doesNotMatch(cgv.j, /20 plateaux/);

    /* sans ICS : aperçus possibles, envoi refusé, pas de choix SEPA sur le formulaire d'ouverture */
    let D = (await call('/api/admin/mandats-sepa')).j; assert.equal(D.ics, '');
    const ap = await call('/api/admin/mandats-sepa', { method: 'POST', body: { entreprise: 'ACME', responsable: 'claire martin', email: 'claire@acme.test', apercu: 'mandat' } });
    assert.equal(ap.status, 200); assert.match(ap.j.html, /Référence unique du mandat/); assert.match(ap.j.html, /8 semaines/);
    let r = await call('/api/admin/mandats-sepa', { method: 'POST', body: { entreprise: 'ACME', responsable: 'claire martin', email: 'claire@acme.test' } });
    assert.equal(r.status, 400); assert.match(r.j.error, /ICS/);
    const e0 = await call('/api/admin/comptes-demandes', { method: 'POST', body: { entreprise: 'Beta SA', responsable: 'paul durand', email: 'paul@beta.test' } });
    assert.doesNotMatch((await call('/compte-client/' + e0.j.demande.token, { anonyme: true })).j, /name="garantie"/);

    /* l'ICS dans Mon entreprise */
    const site = (await call('/api/admin/site')).j;
    assert.equal((await call('/api/admin/site', { method: 'PUT', body: { entreprise: { ...(site.entreprise || {}), ics: 'FR12ZZZ123456' } } })).status, 200);
    D = (await call('/api/admin/mandats-sepa')).j; assert.equal(D.ics, 'FR12ZZZ123456'); assert.equal(D.icsValide, true);

    /* un client existant (entreprise + SIRET), pas encore en compte */
    const cl0 = await call('/api/admin/clients', { method: 'POST', body: { nom: 'Claire MARTIN', email: 'claire@acme.test', societe: 'ACME Conseil', siret } });
    assert.equal(cl0.status, 200, JSON.stringify(cl0.j)); const cid = cl0.j.id;
    let ec = (await call(`/api/admin/clients/${cid}/en-compte`)).j; assert.equal(ec.possible, false); assert.equal(ec.sepa, null);
    const fiche = await app.locals.store.get('clients/' + cid);
    r = await call('/api/admin/clients/' + cid, { method: 'PUT', body: { ...fiche, enCompte: true } });
    assert.equal(r.status, 400); assert.match(r.j.error, /mandat de prélèvement SEPA/);

    /* envoi du mandat */
    r = await call('/api/admin/mandats-sepa', { method: 'POST', body: { entreprise: 'ACME Conseil', responsable: 'claire martin', email: 'Claire@acme.test', type: 'CORE', adresse: '1 rue de la Paix', cp: '75002', ville: 'Paris' } });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    const m = r.j.mandat; assert.equal(m.statut, 'envoye'); assert.equal(m.clientId, cid, 'relié à la fiche par l’e-mail'); assert.match(m.rum, /^MAGNOLIA-/);
    const mail = envois.find(x => /Mandat de prélèvement SEPA/.test(x.subject || ''));
    assert.ok(mail); assert.match(mail.html, new RegExp('/mandat-sepa/' + m.token)); assert.match(mail.html, /IBAN et le BIC/);
    const pg = await call('/mandat-sepa/' + m.token, { anonyme: true });
    assert.match(pg.j, /FR12ZZZ123456/); assert.match(pg.j, new RegExp(m.rum)); assert.match(pg.j, /ACME Conseil/); assert.match(pg.j, /id="pad"/);
    const rep = { raisonSociale: 'ACME Conseil', adresse: '1 rue de la Paix', cp: '75002', ville: 'Paris', pays: 'France', titulaire: 'ACME Conseil', iban: 'FR76 3000 6000 0112 3456 7890 189', bic: 'AGRIFRPP', signNom: 'Claire Martin', signQualite: 'DAF', lieu: 'Paris', autorise: true, habilite: true, signature: PNG };
    r = await call('/api/mandat-sepa/' + m.token, { method: 'POST', anonyme: true, body: { ...rep, iban: 'FR7630006000011234567890188' } });
    assert.equal(r.status, 400); assert.match(r.j.error, /IBAN/);
    r = await call('/api/mandat-sepa/' + m.token, { method: 'POST', anonyme: true, body: rep });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    assert.equal((await call('/api/mandat-sepa/' + m.token, { method: 'POST', anonyme: true, body: rep })).status, 409);
    assert.ok(envois.some(x => /Mandat de prélèvement SEPA signé/.test(x.subject || '')), 'le commercial est prévenu');
    const pub = (await call('/mandat-sepa/' + m.token, { anonyme: true })).j;
    assert.match(pub, /FR76 •••• •••• •••• 0189/, 'IBAN masqué pour le public'); assert.doesNotMatch(pub, /id="pad"/); assert.match(pub, /Imprimer \/ PDF/);
    assert.match((await call('/mandat-sepa/' + m.token)).j, /FR76 3000 6000 0112 3456 7890 189/, 'IBAN complet pour l’équipe');

    /* le client peut maintenant passer en compte, sans caution */
    ec = (await call(`/api/admin/clients/${cid}/en-compte`)).j; assert.equal(ec.possible, true); assert.equal(ec.sepa.rum, m.rum);
    r = await call('/api/admin/clients/' + cid, { method: 'PUT', body: { ...(await app.locals.store.get('clients/' + cid)), enCompte: true } });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    assert.equal((await app.locals.store.get('clients/' + cid)).enCompte, true);

    /* suivi : Qonto, export CSV, révocation */
    assert.equal((await call(`/api/admin/mandats-sepa/${m.id}/etape`, { method: 'POST', body: { etape: 'banque' } })).status, 200);
    D = (await call('/api/admin/mandats-sepa')).j; assert.ok(D.mandats[0].banque); assert.equal(D.mandats[0].reponse.signature, undefined); assert.equal(D.mandats[0].reponse.iban, 'FR7630006000011234567890189');
    const csv = await fetch(base + '/api/admin/mandats-sepa.csv', { headers: { cookie } }).then(x => x.text());
    assert.match(csv, new RegExp(m.rum)); assert.match(csv, /FR7630006000011234567890189/);
    assert.equal((await call(`/api/admin/mandats-sepa/${m.id}`, { method: 'DELETE' })).status, 400, 'un mandat signé est gardé');
    assert.equal((await call(`/api/admin/mandats-sepa/${m.id}/etape`, { method: 'POST', body: { etape: 'revoquer' } })).status, 200);
    assert.equal((await call(`/api/admin/clients/${cid}/en-compte`)).j.sepa, null);

    /* demande d'ouverture de compte : l'entreprise choisit le prélèvement SEPA, signe le mandat dans la foulée */
    const env = await call('/api/admin/comptes-demandes', { method: 'POST', body: { entreprise: 'Gamma', responsable: 'lea petit', email: 'lea@gamma.test', plafondCents: 200000 } });
    const tok = env.j.demande.token;
    const form = (await call('/compte-client/' + tok, { anonyme: true })).j;
    assert.match(form, /name="garantie" value="sepa"/); assert.match(form, /Chèque de caution/);
    const dc = { raisonSociale: 'Gamma', forme: 'SAS', siret, siegeAdresse: '2 rue Neuve', siegeCp: '91140', siegeVille: 'Villebon-sur-Yvette', responsable: 'lea petit', fonction: 'Office manager', tel: '0612345678', email: 'lea@gamma.test',
      factIdentique: true, emailFactures: 'factures@gamma.test', comptaNom: 'Compta', comptaEmail: 'compta@gamma.test', reglement: 'Virement bancaire', bonCommande: 'Non', plafond: '200000', garantie: 'sepa', signNom: 'Léa Petit', signQualite: 'Gérante', accepte: true, habilite: true, signature: PNG };
    r = await call('/api/compte-client/' + tok, { method: 'POST', anonyme: true, body: dc });
    assert.equal(r.status, 200, JSON.stringify(r.j)); assert.match(r.j.mandat, /^\/mandat-sepa\//);
    const L = (await call('/api/admin/comptes-demandes')).j.demandes, dem = L.find(x => x.token === tok);
    assert.equal(dem.reponse.garantie, 'sepa'); assert.equal(dem.mandat.signe, false);
    r = await call(`/api/admin/comptes-demandes/${dem.id}/ouvrir`, { method: 'POST', body: { garantie: 'sepa', plafondCents: 200000 } });
    assert.equal(r.status, 400); assert.match(r.j.error, /pas encore signé/);
    const mtok = r0 => r0.split('/').pop();
    const pgM = (await call(r0Path(dem), { anonyme: true })).j; assert.match(pgM, /Gamma/); assert.match(pgM, /2 rue Neuve/);
    function r0Path(d) { return '/mandat-sepa/' + d.mandat.token; }
    assert.equal((await call('/api/mandat-sepa/' + mtok(r0Path(dem)), { method: 'POST', anonyme: true, body: { ...rep, raisonSociale: 'Gamma', titulaire: 'Gamma' } })).status, 200);
    assert.match((await call('/compte-client/' + tok, { anonyme: true })).j, /Mandat de prélèvement SEPA signé/);
    r = await call(`/api/admin/comptes-demandes/${dem.id}/ouvrir`, { method: 'POST', body: { garantie: 'sepa', plafondCents: 200000 } });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    const cl = await app.locals.store.get('clients/' + r.j.clientId);
    assert.equal(cl.enCompte, true); assert.equal(cl.compte.garantie, 'sepa'); assert.equal(cl.compte.plafondCents, 200000); assert.equal(cl.compte.cautionCents || 0, 0);
    assert.equal((await call(`/api/admin/clients/${r.j.clientId}/en-compte`)).j.plafondCents, 200000, 'plafond = montant choisi');
    assert.ok(envois.some(x => x.to === 'lea@gamma.test' && /est ouvert/.test(x.subject) && /prélevées/.test(x.text)));
  } finally { srv.close(); }
});
