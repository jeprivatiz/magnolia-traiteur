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
    for (let i = 0; i < 100; i++) { const l = (await call('/api/admin/boite?seg=cloture')).liste || []; if (l.length) { t = await call('/api/admin/boite/' + l[0].id); if (!t.enCours) break; } await new Promise(r => setTimeout(r, 50)); }
    assert.ok(t, 'e-mail rangé dans les clôturés');
    assert.equal(t.statut, 'cloture'); assert.equal(t.suspens, false); assert.equal(t.categorie, 'notification');
    assert.ok(!t.demandeId);
    assert.match(t.messages.at(-1).texte, /Simple relance/);
    assert.equal(analyses, 0, 'pas d’analyse IA');
    assert.equal((await call('/api/admin/demandes')).length, 0, 'aucune opportunité');
    assert.equal((await call('/api/admin/devis')).length, 0, 'aucun devis');
  } finally { srv.close(); }
});
