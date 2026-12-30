'use strict';
/* Une seule adresse de livraison : opportunité, devis (même signés), bon de commande / bon de livraison (Jean-Luc, 2026-12-30) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('changée à un endroit, l’adresse de livraison change partout', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const brevo = { live: false, async sendEmail() { return { test: true }; }, async sendSms() { return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  const session = () => { let cookie = ''; return async (method, u, body) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j };
  }; };
  const adr = e => [e?.adresse, e?.cp, e?.ville].join(' | ');
  try {
    const C = session(), A = '/api/admin/'; await C('POST', '/api/auth/login', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' });
    const pr = (await C('GET', A + 'produits')).j.find(p => p.prixCents && p.statut !== 'masque'), lieu = (await C('GET', A + 'lieux')).j.find(l => l.nom && l.nom.length > 8);
    const ia = (await C('POST', A + 'actions/commande-ia', { fiche: { prenom: 'Paul', nom: 'DURAND', email: 'paul@example.test', tel: '0612345678', date: '2027-06-12', invites: 60, cp: '92160', ville: 'Antony', adresse: '8 rue Velpeau' }, articles: [{ slug: pr.slug, qte: 60 }], km: 30 })).j;
    const O = A + 'demandes/' + ia.demandeId, D = A + 'devis/' + ia.devisId, B = A + 'prepa/' + ia.devisId, E = A + 'actions/evenement-demande/' + ia.demandeId;
    const d2 = (await C('POST', A + 'actions/devis-depuis-demande/' + ia.demandeId, {})).j.id, D2 = A + 'devis/' + d2;
    const dl = (await C('POST', A + 'actions/devis-depuis-demande/' + ia.demandeId, {})).j.id, DL = A + 'devis/' + dl;
    { const v = (await C('GET', DL)).j; await C('PUT', DL, { ...v, evenement: { ...v.evenement, lieu: lieu.nom, adresse: '', cp: '', ville: 'Paris' } }); }
    const partout = async (x, msg) => { for (const [n, u] of [['opportunité', O], ['devis', D], ['autre devis', D2]]) assert.equal(adr((await C('GET', u)).j.evenement), x, `${msg} : ${n}`); assert.equal(adr((await C('GET', B)).j.bon.evenement), x, `${msg} : bon`); assert.equal((await C('GET', DL)).j.evenement.ville, 'Paris', `${msg} : notre lieu garde son adresse`); };
    await partout('8 rue Velpeau | 92160 | Antony', 'départ');
    let bon = (await C('GET', B)).j.bon; await C('PUT', B, bon);

    /* devis pas signé : opportunité, bon, devis */
    await C('POST', E, { adresse: '1 rue de l’Opportunité' }); await partout('1 rue de l’Opportunité | 92160 | Antony', 'opportunité');
    bon = (await C('GET', B)).j.bon;
    let r = await C('PUT', B, { ...bon, evenement: { ...bon.evenement, adresse: '2 rue du Bon', cp: '91300', ville: 'Massy' } });
    assert.match(r.j.adresse.faits.join(), /opportunité/); await partout('2 rue du Bon | 91300 | Massy', 'bon');
    let v = (await C('GET', D)).j; r = await C('PUT', D, { ...v, evenement: { ...v.evenement, adresse: '3 rue du Devis' } });
    assert.ok(r.j.adressePartout); await partout('3 rue du Devis | 91300 | Massy', 'devis');

    /* signé */
    v = (await C('GET', D)).j; await C('PUT', D, { ...v, lignes: [{ designation: 'Buffet', qte: 60, unite: 'personne', puCents: 3000, tva: 10 }] });
    await C('POST', A + 'actions/envoyer-devis/' + ia.devisId, { canaux: ['email'] }); v = (await C('GET', D)).j;
    assert.equal((await session()('POST', `/api/devis/${v.token}/accepter`, { nom: 'Paul DURAND' })).status, 200);
    r = await C('POST', E, { adresse: '4 rue Signée', cp: '91400', ville: 'Orsay', facturation: { adresse: '5 rue de Rome', cp: '75008', ville: 'Paris' } });
    assert.equal(r.j.signesMaj.length, 1, JSON.stringify(r.j)); assert.deepEqual(r.j.signes, []); await partout('4 rue Signée | 91400 | Orsay', 'opportunité, devis signé');
    v = (await C('GET', D)).j; assert.equal(v.statut, 'accepte'); assert.equal(v.facturation.cp, '75008'); assert.ok(!v.avenant); assert.ok(v.modifsEvenement.at(-1).signe);
    const vieux = bon; bon = (await C('GET', B)).j.bon;
    await C('PUT', B, { ...bon, evenement: { ...bon.evenement, adresse: '6 rue du Livreur' } }); await partout('6 rue du Livreur | 91400 | Orsay', 'bon, devis signé');
    await C('POST', A + 'actions/adresses-devis/' + ia.devisId, { adresse: '7 rue du Bouton' }); await partout('7 rue du Bouton | 91400 | Orsay', 'bouton du devis signé');
    /* la date d'un devis signé ne suit pas l'opportunité */
    r = await C('POST', E, { date: '2027-06-19' }); assert.equal(r.j.signes.length, 1); assert.equal((await C('GET', D)).j.evenement.date, '2027-06-12');

    /* écrans restés ouverts avant le changement : l'ancienne adresse ne revient pas */
    await C('PUT', B, { ...vieux, adresseVue: vieux.evenement, remarques: 'Sonner deux fois' });
    v = (await C('GET', D2)).j; await C('PUT', D2, { ...v, evenement: { ...v.evenement, adresse: '1 rue de l’Opportunité', cp: '92160', ville: 'Antony' }, adresseVue: { adresse: '1 rue de l’Opportunité', cp: '92160', ville: 'Antony' } });
    await partout('7 rue du Bouton | 91400 | Orsay', 'écran ancien'); assert.equal((await C('GET', B)).j.bon.remarques, 'Sonner deux fois');

    /* sans le droit « Modifier un devis signé » : rien ne change nulle part, le reste du bon est gardé */
    await C('POST', A + 'actions/equipe', { prenom: 'Luc', nomFamille: 'AUTRE', email: 'luc@magnolia.test', password: 'mot-de-passe-luc', droits: { diffusion: true, stock: true, toutes: true } });
    const L = session(); await L('POST', '/api/auth/login', { email: 'luc@magnolia.test', password: 'mot-de-passe-luc' });
    assert.equal((await L('POST', E, { adresse: '9 rue Interdite' })).status, 403);
    bon = (await L('GET', B)).j.bon; r = await L('PUT', B, { ...bon, remarques: 'Digicode', evenement: { ...bon.evenement, adresse: '9 rue Interdite' } });
    assert.match(r.j.adresse.refus, /droit/); v = (await L('GET', D2)).j; assert.equal((await L('PUT', D2, { ...v, evenement: { ...v.evenement, adresse: '9 rue Interdite' } })).status, 403);
    await partout('7 rue du Bouton | 91400 | Orsay', 'sans le droit'); assert.equal((await C('GET', B)).j.bon.remarques, 'Digicode');
  } finally { srv.close(); }
});
