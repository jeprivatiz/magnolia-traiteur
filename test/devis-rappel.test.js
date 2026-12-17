'use strict';
/* « 📞 Rappelez-moi » sur la page du devis (2026-12-08) : demande gardée, commercial prévenu, bandeau jusqu'au « ✔ Rappelé ». */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('« Rappelez-moi » → commercial prévenu, bandeau « Le client demande à être rappelé » jusqu’au ✔ Rappelé', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const envois = [];
  const brevo = { live: false, async sendEmail(o) { envois.push({ k: 'email', ...o }); return { test: true }; }, async sendSms(o) { envois.push({ k: 'sms', ...o }); return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body, anonyme } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', ...(anonyme ? {} : { cookie }) }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc && !anonyme) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, j };
  };
  try {
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    await call('/api/admin/site', { method: 'PUT', body: { alertes: { personnes: [{ nom: 'Jean-Luc Bernard', tel: '0600000000', email: 'jl@example.test' }, { nom: 'Romain Goujon', tel: '0611111111', email: 'romain@example.test' }] } } });
    const cl = await call('/api/admin/clients', { method: 'POST', body: { nom: 'sophie durand', email: 'sophie@example.test', tel: '0699999999' } });
    const id = (await call('/api/admin/actions/devis-vierge', { method: 'POST', body: { clientId: cl.j.id } })).j.id;
    const d = (await call('/api/admin/devis/' + id)).j;
    await call('/api/admin/devis/' + id, { method: 'PUT', body: { ...d, commercial: { nom: 'Romain Goujon', tel: '0611111111' }, lignes: [{ designation: 'Colombo de poulet', qte: 10, unite: 'portion', puCents: 1250, tva: 10 }] } });
    assert.equal((await call(`/api/devis/${d.token}/rappel`, { method: 'POST', body: {}, anonyme: true })).status, 404, 'brouillon : rien');
    assert.equal((await call('/api/admin/actions/envoyer-devis/' + id, { method: 'POST', body: { canaux: ['email'] } })).status, 200);
    let page = (await call('/devis/' + d.token, { anonyme: true })).j;
    assert.match(page, /data-rappel>📞 Rappelez-moi pour en parler/);
    assert.match(page, /Je ne donne pas suite/);
    envois.length = 0;
    const r = await call(`/api/devis/${d.token}/rappel`, { method: 'POST', body: {}, anonyme: true });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    const mail = envois.find(e => e.k === 'email'), sms = envois.find(e => e.k === 'sms');
    assert.equal(mail?.to, 'romain@example.test'); assert.match(mail.subject, /Sophie DURAND demande à être rappelé/);
    assert.equal(sms?.to, '0611111111'); assert.match(sms.content, /demande à être rappelé.*06 99 99 99 99/);
    // la demande de rappel est aussi une opportunité (Jean-Luc, 2026-12-17) : devis fait à la main → opportunité créée, au nom du commercial
    let dem = (await call('/api/admin/demandes')).j.filter(x => x.source === 'Devis · 📞 Rappelez-moi');
    assert.equal(dem.length, 1, 'une opportunité créée');
    assert.equal(dem[0].clientId, cl.j.id); assert.equal(dem[0].commercial, 'Romain Goujon'); assert.ok(dem[0].priseEnCharge, 'dans Opportunités en cours');
    assert.equal(dem[0].totalEstimeCents, 12500);
    assert.equal((await call('/api/admin/devis/' + id)).j.demandeId, dem[0].id, 'devis relié à l’opportunité');
    // deuxième clic : pas de second envoi
    envois.length = 0;
    assert.equal((await call(`/api/devis/${d.token}/rappel`, { method: 'POST', body: {}, anonyme: true })).j.deja, true);
    assert.equal(envois.length, 0);
    page = (await call('/devis/' + d.token, { anonyme: true })).j;
    assert.doesNotMatch(page, /data-rappel>/); assert.match(page, /votre conseiller vous rappelle très vite/);
    // back-office : liste des rappels + fiche client
    let l = (await call('/api/admin/actions/rappels')).j;
    assert.equal(l.length, 1); assert.equal(l[0].nom, 'Sophie DURAND'); assert.equal(l[0].numero, d.numero);
    let h = (await call('/api/admin/actions/historique-client/' + cl.j.id)).j;
    assert.ok(h.devis.find(x => x.id === id).rappel, 'la fiche sait que le client attend un rappel');
    assert.ok(JSON.stringify(h.events).includes('demande à être rappelé'));
    // un enregistrement du back-office ne l'efface pas (ni le lien vers l'opportunité, même depuis un onglet ouvert avant)
    await call('/api/admin/devis/' + id, { method: 'PUT', body: { ...d, commercial: { nom: 'Romain Goujon', tel: '0611111111' }, lignes: [{ designation: 'Colombo de poulet', qte: 10, unite: 'portion', puCents: 1250, tva: 10 }], statut: 'envoye' } });
    assert.equal((await call('/api/admin/devis/' + id)).j.demandeId, dem[0].id);
    const apres = (await call('/api/admin/devis/' + id)).j;
    await call('/api/admin/devis/' + id, { method: 'PUT', body: { ...apres, rappels: [], titre: 'Mariage' } });
    assert.equal((await call('/api/admin/actions/rappels')).j.length, 1);
    // 💬 SMS tout prêt : un seul SMS, prénom du client, adresse du site
    const D = require('../server/diffusion');
    const pr = (await call('/api/admin/actions/rappel-sms/' + id)).j;
    assert.match(pr.texte, /^Bonjour Sophie, /); assert.match(pr.texte, /magnoliatraiteur\.fr/); assert.match(pr.texte, /0611111111/, 'numéro du commercial pour répondre');
    assert.equal(D.comptage(pr.texte).sms, 1, pr.texte + ' : ' + JSON.stringify(D.comptage(pr.texte)));
    envois.length = 0;
    const rs = await call('/api/admin/actions/rappel-sms/' + id, { method: 'POST', body: { texte: pr.texte } });
    assert.equal(rs.status, 200, JSON.stringify(rs.j)); assert.equal(rs.j.sms, 1);
    const smsC = envois.find(e => e.k === 'sms'); assert.equal(smsC?.to, '06 99 99 99 99'); assert.equal(smsC.content.match(/magnoliatraiteur\.fr/g).length, 1, 'adresse du site une seule fois');
    assert.ok(JSON.stringify((await call('/api/admin/actions/historique-client/' + cl.j.id)).j.events).includes('SMS envoyé au client pour le rappeler'));
    assert.equal((await call('/api/admin/actions/rappels')).j.length, 1, 'le SMS ne ferme pas la demande');
    // ✔ Rappelé
    assert.equal((await call('/api/admin/actions/rappel-traite/' + id, { method: 'POST' })).status, 200);
    assert.equal((await call('/api/admin/actions/rappels')).j.length, 0);
    h = (await call('/api/admin/actions/historique-client/' + cl.j.id)).j;
    assert.equal(h.devis.find(x => x.id === id).rappel, null);
    assert.ok(JSON.stringify(h.events).includes('Client rappelé'));
    page = (await call('/devis/' + d.token, { anonyme: true })).j;
    assert.match(page, /data-rappel>/, 'le client peut redemander un rappel');
  } finally { srv.close(); }
});

test('« Rappelez-moi » sur un devis sans commercial → « Nouvelles opportunités » ; opportunité archivée → elle ressort', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const brevo = { live: false, async sendEmail() { return { test: true }; }, async sendSms() { return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body, anonyme } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', ...(anonyme ? {} : { cookie }) }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc && !anonyme) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, j };
  };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const cl = await call('/api/admin/clients', { method: 'POST', body: { nom: 'paul martin', email: 'paul@example.test', tel: '0688888888' } });
    const id = (await call('/api/admin/actions/devis-vierge', { method: 'POST', body: { clientId: cl.j.id } })).j.id;
    const d = (await call('/api/admin/devis/' + id)).j;
    await call('/api/admin/devis/' + id, { method: 'PUT', body: { ...d, commercial: null, lignes: [{ designation: 'Colombo de poulet', qte: 10, unite: 'portion', puCents: 1250, tva: 10 }] } });
    await call('/api/admin/actions/envoyer-devis/' + id, { method: 'POST', body: { canaux: ['email'] } });
    assert.equal((await call(`/api/devis/${d.token}/rappel`, { method: 'POST', body: {}, anonyme: true })).status, 200);
    const dem = (await call('/api/admin/demandes')).j.find(x => x.source === 'Devis · 📞 Rappelez-moi');
    assert.ok(dem, 'opportunité créée'); assert.ok(!dem.priseEnCharge, 'pas encore prise'); assert.equal(dem.remiseNouvelle?.rappel, true, 'dans Nouvelles opportunités');
    assert.equal(dem.remiseNouvelle.devis, d.numero);
    // ✔ Rappelé, puis l'opportunité est archivée ; le client redemande un rappel → elle ressort, sans doublon
    await call('/api/admin/actions/rappel-traite/' + id, { method: 'POST' });
    const s = app.locals.store, x = await s.get('demandes/' + dem.id);
    await s.set('demandes/' + dem.id, { ...x, archive: { at: new Date().toISOString() }, priseEnCharge: { at: 'x', par: 'Romain' } });
    assert.equal((await call(`/api/devis/${d.token}/rappel`, { method: 'POST', body: {}, anonyme: true })).status, 200);
    const l = (await call('/api/admin/demandes')).j.filter(y => y.source === 'Devis · 📞 Rappelez-moi');
    assert.equal(l.length, 1, 'pas de doublon');
    assert.ok(!(await s.get('demandes/' + dem.id)).archive, 'sortie des archives');
  } finally { srv.close(); }
});
