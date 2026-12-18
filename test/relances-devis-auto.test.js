'use strict';
/* 🤖 Relances de devis automatiques au client (Jean-Luc, 2026-12-18) : server/relances-devis-auto.js + tour dans server/index.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const RDA = require('../server/relances-devis-auto');

const H = 36e5, J = 864e5;
const NOW = Date.parse('2026-12-17T10:00:00Z'); /* jeudi 11 h à Paris */
const iso = t => new Date(t).toISOString();
const jour = t => iso(t).slice(0, 10);
const base = (o = {}) => ({ id: 'd1', numero: 'D-1', statut: 'envoye', clientId: 'c1', demandeId: 'm1', createdAt: iso(NOW - 3 * J), updatedAt: iso(NOW - 3 * J), envoyeLe: iso(NOW - 3 * J),
  envois: [{ at: iso(NOW - 3 * J) }], evenement: { date: jour(NOW + 20 * J), type: 'Anniversaire' }, lignes: [], ...o });
const dem = (o = {}) => ({ id: 'm1', statut: 'devis_envoye', ...o });
const cl = { email: 'client@exemple.fr', nom: 'Marie DUPONT' };

test('examiner : quand la relance part, et quand elle ne part pas', () => {
  assert.deepEqual(RDA.examiner(base(), { dem: dem(), client: cl, now: NOW }), { etape: 0, modele: 'relance-j3' });
  const r1 = { at: iso(NOW - 50 * H), modele: 'Relance 1' };
  assert.equal(RDA.examiner(base({ relances: [r1], updatedAt: r1.at }), { dem: dem({ statut: 'relance' }), client: cl, now: NOW }).modele, 'relance-j7');
  assert.match(RDA.examiner(base({ updatedAt: iso(NOW - 10 * H) }), { dem: dem(), client: cl, now: NOW }).raison, /48 h/, 'action récente d’un commercial');
  assert.match(RDA.examiner(base({ statut: 'accepte' }), { dem: dem(), client: cl, now: NOW }).raison, /envoyé/, 'signé');
  assert.match(RDA.examiner(base(), { dem: dem({ statut: 'discussion' }), client: cl, now: NOW }).raison, /discussion/);
  assert.match(RDA.examiner(base(), { dem: dem({ statut: 'refuse' }), client: cl, now: NOW }).raison, /fermée/);
  assert.match(RDA.examiner(base(), { dem: dem({ archive: true }), client: cl, now: NOW }).raison, /fermée/);
  assert.match(RDA.examiner(base({ envois: [{ at: iso(NOW - 3 * J), essai: 'moi@x.fr' }] }), { dem: dem(), client: cl, now: NOW }).raison, /vrai client/, 'mode essai');
  assert.match(RDA.examiner(base({ evenement: { date: jour(NOW + J) } }), { dem: dem(), client: cl, now: NOW }).raison, /2 jours/);
  assert.match(RDA.examiner(base(), { dem: dem(), client: { ...cl, desinscrit: { email: 'x' } }, now: NOW }).raison, /désinscrit/);
  assert.match(RDA.examiner(base(), { dem: dem(), client: { nom: 'x' }, now: NOW }).raison, /e-mail/);
  const trois = [1, 2, 3].map(i => ({ at: iso(NOW - (10 - i) * J), modele: 'R' + i }));
  assert.match(RDA.examiner(base({ relances: trois, updatedAt: trois[2].at }), { dem: dem(), client: cl, now: NOW }).raison, /terminées/);
  const vieux = iso(NOW - 40 * J);
  assert.match(RDA.examiner(base({ createdAt: vieux, updatedAt: vieux, envoyeLe: vieux, envois: [{ at: vieux }] }), { dem: dem(), client: cl, now: NOW }).raison, /30 jours/);
  const bySlug = new Map([['plateau-x', { slug: 'plateau-x', rubrique: 'plateaux-repas' }]]);
  assert.match(RDA.examiner(base({ lignes: [{ slug: 'plateau-x', qte: 5 }] }), { dem: dem(), client: cl, bySlug, now: NOW }).raison, /plateaux/);
});

test('créneau : 9 h – 19 h à Paris, pas le dimanche ni un jour férié', () => {
  const F = require('../server/diffusion').feries;
  assert.equal(RDA.creneauOk(NOW, F), true);
  assert.equal(RDA.creneauOk(Date.parse('2026-12-17T19:30:00Z'), F), false, '20 h 30');
  assert.equal(RDA.creneauOk(Date.parse('2026-12-17T06:30:00Z'), F), false, '7 h 30');
  assert.equal(RDA.creneauOk(Date.parse('2026-12-20T10:00:00Z'), F), false, 'dimanche');
  assert.equal(RDA.creneauOk(Date.parse('2026-12-25T10:00:00Z'), F), false, 'Noël');
});

test('tour : envoie la Relance 1 avec le modèle d’Outils, la note sur le devis, puis l’interrupteur coupe tout', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-rda-'));
  const mails = [];
  const brevo = { live: false, async sendEmail(o) { mails.push(o); return { test: true }; }, async sendSms() { return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const store = app.locals.store;
  const now = Date.now();
  const d = { ...base(), token: 'tok123', createdAt: iso(now - 3 * J), updatedAt: iso(now - 3 * J), envoyeLe: iso(now - 3 * J), envois: [{ at: iso(now - 3 * J) }], evenement: { date: jour(now + 20 * J), type: 'Anniversaire' }, clientNom: 'Marie DUPONT' };
  await store.set('clients/c1', { id: 'c1', ...cl });
  await store.set('demandes/m1', { id: 'm1', statut: 'devis_envoye', contact: { nom: 'Marie DUPONT' }, historique: [] });
  await store.set('devis/d1', d);
  const r = await app.locals.tourRelancesDevis(now, { forcer: true });
  assert.equal(r.envoyees, 1, JSON.stringify(r));
  const m = mails.find(x => x.to === 'client@exemple.fr');
  assert.ok(m, 'e-mail au client');
  assert.match(m.subject, /D-1/);
  assert.match(m.html, /Bonjour Marie/);
  assert.match(m.html, /devis\/tok123/);
  const d2 = await store.get('devis/d1');
  assert.equal(d2.relances.length, 1);
  assert.equal(d2.relances[0].par, 'IA');
  assert.match(d2.relances[0].modele, /Relance 1/);
  assert.equal((await store.get('demandes/m1')).statut, 'relance');
  /* juste après : rien (48 h pas écoulées) */
  assert.equal((await app.locals.tourRelancesDevis(now + 60e3, { forcer: true })).envoyees, 0);
  /* 3e relance → opportunité en « Refusé » */
  await store.set('devis/d1', { ...d2, relances: [d2.relances[0], { at: iso(now - 3 * J), modele: 'Relance 2' }], updatedAt: iso(now - 3 * J), derniereRelance: iso(now - 3 * J) });
  d2.relances[0].at = iso(now - 5 * J);
  await store.set('devis/d1', { ...(await store.get('devis/d1')), relances: [d2.relances[0], { at: iso(now - 3 * J), modele: 'Relance 2' }] });
  assert.equal((await app.locals.tourRelancesDevis(now, { forcer: true })).envoyees, 1);
  const dm = await store.get('demandes/m1');
  assert.equal(dm.statut, 'refuse');
  assert.match(dm.motifRefus, /3 relances/);
  /* interrupteur coupé */
  await store.set('_relancesDevis/reglages', { actif: false });
  await store.set('devis/d1', { ...d, id: 'd1' });
  await store.set('demandes/m1', { id: 'm1', statut: 'devis_envoye', historique: [] });
  assert.equal((await app.locals.tourRelancesDevis(now, { forcer: true })).coupe, true);
});
