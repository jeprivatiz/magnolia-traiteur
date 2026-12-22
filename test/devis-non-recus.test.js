'use strict';
/* « 📭 Demandes de devis dont le client n'a rien reçu » (Jean-Luc 2026-12-16, demandes ABC Salles / 1001 Salles sans devis) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const DNR = require('../server/devis-non-recus');

test('état d’un ticket : essai, bloqué par un interrupteur, bloqué pour une vraie raison, déjà reçu', () => {
  const cl = { nom: 'Claire DUPONT', email: 'claire@client.test', tel: '0611223344' };
  const t = r => ({ id: 't1', numero: 1, createdAt: '2026-12-16T10:00:00Z', portail: 'ABC salles', statut: 'attente', ia: { devis: r }, messages: [] });
  const dv = [{ id: 'd1', numero: 'D-2026-0100', envois: [{ essai: 'infos@magnoliatraiteur.fr' }] }];
  let e = DNR.etatTicket(t({ envoye: true, essai: 'infos@magnoliatraiteur.fr', devisId: 'd1' }), { devis: dv, client: cl });
  assert.equal(e.cas, 'essai'); assert.equal(e.envoyable, true);
  e = DNR.etatTicket(t({ envoye: false, devisId: 'd1', raisons: ['réponse automatique coupée dans la Boîte mail'] }), { devis: [{ id: 'd1', numero: 'D' }], client: cl });
  assert.equal(e.cas, 'bloque'); assert.equal(e.envoyable, true);
  e = DNR.etatTicket(t({ envoye: false, devisId: 'd1', raisons: ['réponse automatique coupée dans la Boîte mail', 'le lieu « X » n’a pas de tarif'] }), { devis: [{ id: 'd1', numero: 'D' }], client: cl });
  assert.equal(e.envoyable, false);
  assert.equal(DNR.etatTicket(t({ envoye: true, devisId: 'd1' }), { devis: [{ id: 'd1', envois: [{}] }], client: cl }), null, 'vraiment envoyé');
  assert.equal(DNR.etatTicket(t({ envoye: true, essai: 'x@y.z', devisId: 'd1' }), { devis: [{ id: 'd1', envois: [{ essai: 'x' }, { par: 'Romain' }] }], client: cl }), null, 'renvoyé ensuite par un commercial');
  e = DNR.etatTicket({ id: 't2', portail: '1001 salles', categorie: 'question', statut: 'nouveau', ia: {}, messages: [] }, {});
  assert.equal(e.cas, 'aucun'); assert.ok(e.refaire);
  assert.equal(DNR.etatTicket({ id: 't3', portail: '1001 salles', categorie: 'notification', ia: {}, messages: [] }, {}), null);
});

test('Boîte mail : devis ABC Salles préparé (réponse auto coupée) → listé, puis envoyé au client en un clic', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-dnr-'));
  const { createApp } = require('../server/index');
  const dans3mois = new Date(Date.now() + 90 * 86400e3).toISOString().slice(0, 10);
  let buf = null;
  const iaAsk = async p => {
    if (/Tu tries la boîte mail/.test(p)) return JSON.stringify({ categorie: 'devis', resume: 'Loft de Tito', portail: 'ABC Salles', aRepondre: true, client: { prenom: 'claire', nom: 'dupont', email: 'claire@client.test', tel: '06 11 22 33 44' }, evenement: { type: 'Anniversaire', date: dans3mois, invites: 40 }, lieu: 'Loft de Tito', prestations: '' });
    return JSON.stringify({ articles: [{ slug: buf.slug, qte: 40, demande: 'cocktail' }] });
  };
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaAsk, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, j };
  };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const c = await app.locals.catalogue.get();
    buf = c.produits.find(p => p.rubrique === 'cocktails-buffets' && p.prixCents > 0 && p.statut !== 'masque' && !(p.coutCents > p.prixCents));
    const tito = c.lieux.find(l => /tito/i.test(l.slug));
    const tv = (await call('/api/admin/lieux/' + tito.slug)).j;
    await call('/api/admin/lieux/' + tito.slug, { method: 'PUT', body: { ...tv, prixTexte: 'À partir de 2 640 € TTC', capacite: 80, statut: 'visible' } });
    const cle = (await call('/api/admin/boite/reglages')).j.url.split('/').pop();
    assert.equal((await call('/api/admin/boite/reglages', { method: 'POST', body: { auto: false, essai: false } })).status, 200);
    const item = { MessageId: '<z1@abc.test>', From: { Name: 'ABC Salles', Address: 'noreply@abcsalles.com' }, To: [{ Address: 'infos@magnoliatraiteur.fr' }], Subject: 'Nouvelle demande pour Loft de Tito', RawTextBody: 'Nouvelle demande ABC Salles\nLieu : Loft de Tito\nClaire Dupont, claire@client.test\nAnniversaire, 40 personnes', Attachments: [] };
    await call('/api/boite/recevoir/' + cle, { method: 'POST', body: { items: [item] } });
    let L;
    for (let i = 0; i < 100; i++) { L = (await call('/api/admin/boite-non-recus')).j.liste; if (L?.length) break; await new Promise(r => setTimeout(r, 50)); }
    assert.equal(L.length, 1, JSON.stringify(L));
    assert.equal(L[0].cas, 'bloque'); assert.equal(L[0].envoyable, true, JSON.stringify(L[0]));
    assert.equal(L[0].devis.length, 1, 'le lieu seul (plus de devis traiteur indicatif, 2026-12-17)');
    const r = await call(`/api/admin/boite-non-recus/${L[0].ticketId}/envoyer`, { method: 'POST', body: {} });
    assert.equal(r.status, 200, JSON.stringify(r.j)); assert.equal(r.j.a, 'claire@client.test');
    const mails = (await app.locals.store.list('_outbox')).map(x => x.data).filter(o => o.kind === 'email' && /Votre devis/.test(o.payload.subject) && !/ESSAI/.test(o.payload.subject));
    assert.equal(mails.length, 1);
    assert.equal((await call('/api/admin/boite-non-recus')).j.liste.length, 0, 'plus dans la liste une fois envoyé');
    assert.equal((await call(`/api/admin/boite-non-recus/${L[0].ticketId}/envoyer`, { method: 'POST', body: {} })).status, 409, 'pas deux fois');
  } finally { srv.close(); }
});

test('rangé à la main (clôturé, archivé, indésirable) → quitte la liste ; rangement automatique ou « non lu » → y reste (Jean-Luc 2026-12-22)', async () => {
  const essai = { id: 'e', portail: 'ABC salles', statut: 'cloture', ia: { devis: { envoye: true, essai: 'x@y.z', devisId: 'd1' } }, messages: [] };
  const ctx = { devis: [{ id: 'd1', envois: [{ essai: 'x@y.z' }] }], client: { nom: 'C', email: 'c@c.test' } };
  assert.ok(DNR.etatTicket({ ...essai, archive: true, archiveAuto: '2026-12-17' }, ctx), 'archivé tout seul : le client attend toujours');
  assert.equal(DNR.etatTicket({ ...essai, classeMain: '2026-12-22' }, ctx), null);
  assert.equal(DNR.etatTicket({ ...essai, archive: true }, ctx), null, 'archivé à la main avant cette version');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-dnr2-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, body) => {
    const r = await fetch(base + u, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    return r.json();
  };
  try {
    await call('/api/auth/login', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' });
    const now = new Date().toISOString();
    for (const id of ['a', 'b', 'c', 'd', 'e']) await app.locals.store.set('tickets/' + id, { id, numero: id, createdAt: now, updatedAt: now, statut: 'nouveau', sujet: 'Vous avez 5 demande(s)', de: { email: 'noreply@1001salles.com' }, portail: '1001 salles', categorie: 'autre', ia: {}, messages: [], taches: [], ...(id === 'e' ? { archive: true, archiveAuto: now } : {}) });
    const ids = async () => (await call('/api/admin/boite-non-recus')).liste.map(x => x.ticketId).sort().join('');
    assert.equal(await ids(), 'abcde');
    assert.equal((await call('/api/admin/boite/lot', { ids: ['a', 'e'], quoi: 'archiver' })).n, 2);
    assert.equal(await ids(), 'bcd');
    await call('/api/admin/boite/lot', { ids: ['b'], quoi: 'statut', valeur: 'cloture' });
    await call('/api/admin/boite/lot', { ids: ['c'], quoi: 'spam' });
    await call('/api/admin/boite/lot', { ids: ['d'], quoi: 'nonlu' });
    const L = (await call('/api/admin/boite-non-recus')).liste;
    assert.equal(L.length, 1); assert.equal(L[0].nonLu, true);
    await call('/api/admin/boite/lot', { ids: ['a'], quoi: 'desarchiver' });
    assert.equal(await ids(), 'ad', 'sorti des archives : revient');
  } finally { srv.close(); }
});
