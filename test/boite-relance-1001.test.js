'use strict';
/* Relances 1001 Salles « Nous vous rappelons que vous avez reçu un message… » (Jean-Luc, 2026-12-15) :
   classées d'office dans la Boîte mail partagée, jamais d'opportunité ni de devis */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const BM = require('../server/boite-mail');

const RELANCE = 'Nous vous rappelons que vous avez reçu un message de la part de Emilie Bourgeois pour un(e) Anniversaire prévu(e) pour le 27/02/2027. Nous vous invitons à vous rendre sur votre espace afin de consulter ce message.';

test('reconnaît une relance de portail', () => {
  assert.equal(BM.estRelancePortail(RELANCE), true);
  assert.equal(BM.estRelancePortail('Message non consulté depuis plus de 24 h sur l’espace 1001 Salles'), true);
  assert.equal(BM.estRelancePortail('Nouvelle demande de Emilie Bourgeois pour un anniversaire de 40 personnes au Loft de Tito'), false);
});

test('relance reçue : e-mail clôturé, aucune opportunité', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const d3 = new Date(Date.now() + 90 * 86400e3).toISOString().slice(0, 10);
  let analyses = 0;
  const iaAsk = async p => { if (/Tu tries la boîte mail/.test(p)) { analyses++; return JSON.stringify({ categorie: 'devis', resume: 'Demande', portail: '1001 Salles', aRepondre: true, client: { prenom: 'Emilie', nom: 'Bourgeois' }, evenement: { date: d3, type: 'Anniversaire' }, lieu: 'Le Loft de Tito' }); } return JSON.stringify({ articles: [] }); };
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaAsk, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; const t = await r.text(); try { return JSON.parse(t); } catch { return t; } };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const cle = (await call('/api/admin/boite/reglages')).url.split('/').pop();
    await call('/api/boite/recevoir/' + cle, { method: 'POST', body: { items: [{ MessageId: '<r1@1001>', From: { Name: '1001 Salles', Address: 'noreply@1001salles.com' }, To: [{ Address: 'ia.contact.magnolia@gmail.com' }], Subject: 'Rappel : message non lu', RawTextBody: RELANCE }] } });
    let t;
    for (let i = 0; i < 100; i++) { const l = (await call('/api/admin/boite?seg=archives')).liste || []; if (l.length) { t = await call('/api/admin/boite/' + l[0].id); if (!t.enCours) break; } await new Promise(r => setTimeout(r, 50)); }
    assert.ok(t, 'e-mail rangé dans les clôturés');
    assert.equal(t.archive, true, 'archivé (Jean-Luc 2026-12-17)');
    assert.equal(t.statut, 'cloture'); assert.equal(t.suspens, false); assert.equal(t.categorie, 'notification');
    assert.ok(!t.demandeId);
    assert.match(t.messages.at(-1).texte, /Simple relance/);
    assert.equal(analyses, 0, 'pas d’analyse IA');
    assert.equal((await call('/api/admin/demandes')).length, 0, 'aucune opportunité');
    assert.equal((await call('/api/admin/devis')).length, 0, 'aucun devis');
  } finally { srv.close(); }
});

test('chronomètre de traitement d’un e-mail de la boîte', () => {
  const e = at => ({ sens: 'entrant', at }), s = at => ({ sens: 'sortant', at });
  assert.deepEqual(BM.chronoTicket({ statut: 'nouveau', suspens: true, messages: [e('2026-12-15T10:00:00Z')] }), { depuis: '2026-12-15T10:00:00Z' });
  assert.deepEqual(BM.chronoTicket({ statut: 'en_cours', messages: [e('2026-12-15T10:00:00Z'), s('2026-12-15T10:20:00Z')] }), { de: '2026-12-15T10:00:00Z', a: '2026-12-15T10:20:00Z' });
  assert.deepEqual(BM.chronoTicket({ statut: 'en_cours', suspens: true, messages: [e('2026-12-15T10:00:00Z'), s('2026-12-15T10:20:00Z'), e('2026-12-15T11:00:00Z')] }), { depuis: '2026-12-15T11:00:00Z' }, 'nouveau message du client : nouveau tour');
  assert.deepEqual(BM.chronoTicket({ statut: 'cloture', messages: [e('2026-12-15T10:00:00Z'), { sens: 'systeme', par: 'Jean-Luc', texte: 'Jean-Luc : statut « Clôturé »', at: '2026-12-15T10:05:00Z' }] }), { de: '2026-12-15T10:00:00Z', a: '2026-12-15T10:05:00Z' });
  assert.equal(BM.chronoTicket({ statut: 'cloture', categorie: 'notification', messages: [e('2026-12-15T10:00:00Z'), { sens: 'systeme', texte: '🔕 Simple relance', at: '2026-12-15T10:00:01Z' }] }), null, 'classé tout seul : pas de chronomètre');
  assert.deepEqual(BM.chronoTicket({ statut: 'attente', messages: [e('2026-12-15T10:00:00Z'), { sens: 'systeme', devis: { numero: 'D-1' }, texte: '✨ L’IA a construit le devis D-1 et l’a envoyé au client', at: '2026-12-15T10:01:00Z' }] }), { de: '2026-12-15T10:00:00Z', a: '2026-12-15T10:01:00Z' });
});

/* Rappels « Demande en attente d'être statuée - 1001 Salles » (Jean-Luc, 2026-12-17) : archivés d'office, rien d'envoyé */
const RAPPEL = 'La Petite Péniche du 92,\n\n\n\nNous vous rappelons que vous avez reçu une demande pour un(e) Anniversaire prévu(e) pour le 24/04/2027 il y a 72 heures.\n\n\nNous vous invitons à vous rendre sur votre espace afin de changer le statut de cette demande.\n\nVoir la demande';

test('reconnaît un rappel « en attente d’être statuée »', () => {
  assert.equal(BM.estRappelAStatuer(RAPPEL), true);
  assert.equal(BM.estRappelAStatuer('', 'Demande en attente d\'être statuée - 1001 Salles'), true);
  assert.equal(BM.estRappelAStatuer('', 'Demande en attente d’être statuée - 1001 Salles'), true);
  assert.equal(BM.estRappelAStatuer('Nouvelle demande de Emilie Bourgeois pour un anniversaire de 40 personnes', 'Nouvelle demande - 1001 Salles'), false);
  assert.equal(BM.estRappelAStatuer(RELANCE, 'Vous avez un nouveau message - 1001 Salles'), false);
});

test('rappel « en attente d’être statuée » reçu : archivé, aucune IA, aucune opportunité, aucun envoi', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  let analyses = 0;
  const iaAsk = async p => { if (/Tu tries la boîte mail/.test(p)) analyses++; return JSON.stringify({ categorie: 'autre', aRepondre: true, client: {}, evenement: {} }); };
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaAsk, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; const t = await r.text(); try { return JSON.parse(t); } catch { return t; } };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const cle = (await call('/api/admin/boite/reglages')).url.split('/').pop();
    await call('/api/boite/recevoir/' + cle, { method: 'POST', body: { items: [{ MessageId: '<s1@1001>', From: { Name: 'Service client 1001 Salles', Address: 'service.client@1001salles.com' }, To: [{ Address: 'contact@jlbevent.com' }], Subject: 'Demande en attente d\'être statuée - 1001 Salles', RawTextBody: RAPPEL }] } });
    let t;
    for (let i = 0; i < 100; i++) { const l = (await call('/api/admin/boite?seg=archives')).liste || []; if (l.length) { t = await call('/api/admin/boite/' + l[0].id); if (!t.enCours) break; } await new Promise(r => setTimeout(r, 50)); }
    assert.ok(t, 'e-mail rangé dans les archives');
    assert.equal(t.archive, true); assert.equal(t.suspens, false); assert.equal(t.statut, 'cloture'); assert.equal(t.categorie, 'notification');
    assert.ok(!t.demandeId); assert.ok(!t.clientEmail);
    assert.match(t.messages.at(-1).texte, /archivé automatiquement/);
    assert.equal(analyses, 0, 'pas d’analyse IA');
    assert.equal(((await call('/api/admin/boite')).liste || []).length, 0, 'absent de la liste principale');
    assert.equal((await call('/api/admin/demandes')).length, 0, 'aucune opportunité');
    assert.equal((await call('/api/admin/devis')).length, 0, 'aucun devis');
  } finally { srv.close(); }
});
