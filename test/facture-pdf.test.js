'use strict';
/* Vrai PDF de la facture, aussi après annulation, et partage du lien client (Jean-Luc, 2026-12-27). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { facturePdf, nomFichier } = require('../server/facture-pdf');
const { totaux } = require('../server/devis');

const R = { sousNom: 'Traiteur', adresse: '15 avenue de Norvège, 91140 Villebon', telephone: '07 00 00 00 00', email: 'infos@example.test', tarifs: {}, paiement: {} };
const I = { nom: 'Magnolia Traiteur', mentions: 'Magnolia Traiteur · SIREN 000 000 000' };
const pages = b => (b.toString('latin1').match(/\/Type \/Page\b/g) || []).length;

test('PDF : une page, plusieurs pages, textes difficiles', () => {
  const f = { numero: 'F-2026-0009', token: 't', type: 'totale', date: '2026-12-20', client: { nom: 'Zoë ŁUKASZ 🎉', adresse: '1 rue A\n75001 Paris' }, objet: 'Fête', lignes: [{ type: 'titre', designation: 'Buffet' }, { designation: 'Œufs mimosa', qte: 10, unite: 'personne', puCents: 1250, tva: 10, coutCents: 777 }], reglements: [] };
  const b = facturePdf(R, I, f, totaux(f));
  assert.equal(b.subarray(0, 5).toString(), '%PDF-'); assert.equal(pages(b), 1);
  const long = { ...f, lignes: Array.from({ length: 90 }, (_, i) => ({ designation: 'Pièce ' + i, detail: 'détail '.repeat(i === 40 ? 900 : 12), qte: 2, unite: 'pièce', puCents: 300, tva: 10 })) };
  assert.ok(pages(facturePdf(R, I, long, totaux(long))) > 3);
  assert.ok(facturePdf({}, { nom: 'M' }, { numero: 'A-1', type: 'avoir', lignes: [] }, totaux({ lignes: [] })).length > 500, 'fiche presque vide');
  assert.equal(nomFichier(f), 'Facture-F-2026-0009-Magnolia-Traiteur.pdf');
});

test('PDF en ligne : client, équipe, prestation annulée, droits', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const brevo = { live: false, async sendEmail() { return { test: true }; }, async sendSms() { return { test: true }; } };
  const app = await require('../server/index').createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port, store = app.locals.store;
  let cookie = '';
  const call = async (u, method = 'GET', body, ck = cookie) => fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie: ck }, body: body ? JSON.stringify(body) : undefined });
  try {
    cookie = (await call('/api/auth/login', 'POST', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' })).headers.get('set-cookie').split(';')[0];
    await store.set('clients/c', { id: 'c', nom: 'Client Test', email: 'c@example.test' });
    await store.set('demandes/d', { id: 'd', ref: 'R-1', type: 'devis', clientId: 'c', contact: { nom: 'Client Test' }, evenement: { date: '2027-03-01' }, statut: 'accord' });
    await store.set('devis/v', { id: 'v', numero: 'D-1', token: 'tokv', demandeId: 'd', clientId: 'c', clientNom: 'Client Test', statut: 'accepte', evenement: { date: '2027-03-01' }, lignes: [{ designation: 'Buffet', qte: 1, puCents: 100000, tva: 10 }] });
    const fid = (await (await call('/api/admin/actions/reglement-devis/v', 'POST', { montantCents: 100000 })).json()).id;
    const pdf = async (u, ck) => { const r = await call(u, 'GET', undefined, ck), b = Buffer.from(await r.arrayBuffer()); return { r, b, ok: r.status === 200 && b.subarray(0, 5).toString() === '%PDF-' }; };
    const f = await store.get('factures/' + fid);
    const a = await pdf('/facture/' + f.token + '/pdf', '');
    assert.ok(a.ok); assert.equal(a.r.headers.get('content-type'), 'application/pdf'); assert.match(a.r.headers.get('content-disposition'), /^attachment; filename="Facture-F-/);
    assert.match((await pdf('/facture/' + f.token + '/pdf?voir=1', '')).r.headers.get('content-disposition'), /^inline/);
    assert.equal((await pdf('/facture/inconnu/pdf', '')).r.status, 404);
    assert.ok(!(await pdf('/api/admin/factures/' + fid + '/pdf', '')).ok, 'réservé à l’équipe');
    /* la page vue par l'équipe partage le lien du client, jamais celui du back-office */
    const page = await (await call('/api/admin/factures/' + fid + '/apercu')).text();
    assert.ok(page.includes(`data-doclien="/facture/${f.token}"`)); assert.match(page, /Télécharger le PDF/); assert.match(page, /data-docpartage/);
    /* annulée sans remboursement, puis remboursée avec avoir : la facture et l'avoir restent téléchargeables */
    const n = (await call('/api/admin/actions/annuler-opportunite/d', 'POST', { motif: 'Événement annulé par le client' })); assert.equal(n.status, 200);
    assert.ok((await store.get('factures/' + fid)).annulation); assert.ok((await pdf('/api/admin/factures/' + fid + '/pdf')).ok);
    assert.equal((await store.get('demandes/d')).annulee.factures[0].id, fid);
    const av = await (await call('/api/admin/actions/annuler-opportunite/d', 'POST', { rembourse: true, montantCents: 100000, moyen: 'Virement', date: '2026-12-27' })).json();
    assert.equal(av.avoirs.length, 1);
    assert.ok((await pdf('/api/admin/factures/' + fid + '/pdf')).ok);
    assert.match((await pdf('/api/admin/factures/' + av.avoirs[0].id + '/pdf')).r.headers.get('content-disposition'), /Avoir-A-/);
  } finally { srv.close(); }
});
