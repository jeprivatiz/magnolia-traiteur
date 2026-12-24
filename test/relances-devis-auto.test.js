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
  const r1 = { at: iso(NOW - 50 * H), modele: 'Relance 1', auto: true, par: 'IA' };
  assert.equal(RDA.examiner(base({ relances: [r1] }), { dem: dem({ statut: 'relance' }), client: cl, now: NOW }).modele, 'relance-j7');
  assert.match(RDA.examiner(base({ relances: [{ ...r1, at: iso(NOW - 30 * H) }] }), { dem: dem({ statut: 'relance' }), client: cl, now: NOW }).raison, /48 h/, 'Relance 2 : 48 h après la Relance 1');
  /* Relance 3 : 72 h après la Relance 2 (Jean-Luc, 2026-12-23) */
  const r2a = { at: iso(NOW - 4 * J), modele: 'Relance 1', auto: true, par: 'IA' };
  assert.match(RDA.examiner(base({ relances: [r2a, { ...r2a, at: iso(NOW - 60 * H) }] }), { dem: dem({ statut: 'relance' }), client: cl, now: NOW }).raison, /72 h/);
  assert.equal(RDA.examiner(base({ relances: [r2a, { ...r2a, at: iso(NOW - 73 * H) }] }), { dem: dem({ statut: 'relance' }), client: cl, now: NOW }).modele, 'relance-derniere');
  /* Relance 1 : 24 h après l'envoi (Jean-Luc, 2026-12-23) */
  const e25 = iso(NOW - 25 * H), e20 = iso(NOW - 20 * H);
  assert.equal(RDA.examiner(base({ createdAt: e25, updatedAt: e25, envoyeLe: e25, envois: [{ at: e25 }] }), { dem: dem(), client: cl, now: NOW }).modele, 'relance-j3');
  assert.match(RDA.examiner(base({ createdAt: e20, updatedAt: e20, envoyeLe: e20, envois: [{ at: e20 }] }), { dem: dem(), client: cl, now: NOW }).raison, /24 h/);
  {
  /* un commercial suit l'opportunité : une vraie action de l'équipe après l'envoi arrête les relances (pas un simple report) */
  const apres = iso(NOW - 2 * J), dem = (o = {}) => ({ id: 'm1', statut: 'devis_envoye', commercial: 'Romain GOUJON', ...o });
  assert.match(RDA.examiner(base({ modifieLe: apres }), { dem: dem(), client: cl, now: NOW }).raison, /devis modifié/);
  assert.match(RDA.examiner(base({ relances: [{ at: apres, modele: 'Relance 1', par: 'Liam BERNARD' }] }), { dem: dem(), client: cl, now: NOW }).raison, /à la main/);
  assert.match(RDA.examiner(base(), { dem: dem(), client: { ...cl, journal: [{ at: apres, type: 'note', texte: 'Rappelée', par: 'Romain GOUJON' }] }, now: NOW }).raison, /fiche client/);
  assert.match(RDA.examiner(base(), { dem: dem(), client: { ...cl, modifieLe: apres }, now: NOW }).raison, /fiche client modifiée/);
  assert.match(RDA.examiner(base(), { dem: dem({ modifieLe: apres }), client: cl, now: NOW }).raison, /opportunité modifiée/);
  assert.match(RDA.examiner(base(), { dem: dem({ historique: [{ at: apres, statut: 'relance', par: 'Stéphanie' }] }), client: cl, now: NOW }).raison, /étape/);
  assert.match(RDA.examiner(base({ commentaires: [{ at: apres, texte: 'ok' }] }), { dem: dem(), client: cl, now: NOW }).raison, /commentaire/);
  /* ce qui ne compte pas : fiche seulement ouverte / enregistrée sans changement (updatedAt), écritures de l'IA */
  assert.equal(RDA.examiner(base({ updatedAt: apres }), { dem: dem({ updatedAt: apres, historique: [{ at: apres, statut: 'relance', par: 'IA (relance automatique)' }] }), client: { ...cl, updatedAt: apres }, now: NOW }).modele, 'relance-j3');
  assert.match(RDA.examiner(base({ statut: 'accepte' }), { dem: dem(), client: cl, now: NOW }).raison, /envoyé/, 'signé');
  assert.match(RDA.examiner(base(), { dem: dem({ statut: 'discussion' }), client: cl, now: NOW }).raison, /discussion/);
  assert.match(RDA.examiner(base(), { dem: dem({ statut: 'refuse' }), client: cl, now: NOW }).raison, /fermée/);
  assert.match(RDA.examiner(base(), { dem: dem({ archive: true }), client: cl, now: NOW }).raison, /fermée/);
  assert.match(RDA.examiner(base({ envois: [{ at: iso(NOW - 3 * J), essai: 'moi@x.fr' }] }), { dem: dem(), client: cl, now: NOW }).raison, /vrai client/, 'mode essai');
  assert.match(RDA.examiner(base({ evenement: { date: jour(NOW + J) } }), { dem: dem(), client: cl, now: NOW }).raison, /2 jours/);
  assert.match(RDA.examiner(base(), { dem: dem(), client: { ...cl, desinscrit: { email: 'x' } }, now: NOW }).raison, /désinscrit/);
  assert.match(RDA.examiner(base(), { dem: dem(), client: { nom: 'x' }, now: NOW }).raison, /e-mail/);
  const trois = [1, 2, 3].map(i => ({ at: iso(NOW - (10 - i) * J), modele: 'R' + i, auto: true }));
  assert.match(RDA.examiner(base({ relances: trois, updatedAt: trois[2].at }), { dem: dem(), client: cl, now: NOW }).raison, /terminées/);
  const vieux = iso(NOW - 40 * J);
  assert.match(RDA.examiner(base({ createdAt: vieux, updatedAt: vieux, envoyeLe: vieux, envois: [{ at: vieux }] }), { dem: dem(), client: cl, now: NOW }).raison, /30 jours/);
  const bySlug = new Map([['plateau-x', { slug: 'plateau-x', rubrique: 'plateaux-repas' }]]);
  assert.match(RDA.examiner(base({ lignes: [{ slug: 'plateau-x', qte: 5 }] }), { dem: dem(), client: cl, bySlug, now: NOW }).raison, /plateaux/);
  }
});

test('créneau : 9 h – 19 h à Paris, pas le dimanche ni un jour férié', () => {
  const F = require('../server/diffusion').feries;
  assert.equal(RDA.creneauOk(NOW, F), true);
  assert.equal(RDA.creneauOk(Date.parse('2026-12-17T19:30:00Z'), F), false, '20 h 30');
  assert.equal(RDA.creneauOk(Date.parse('2026-12-17T06:30:00Z'), F), false, '7 h 30');
  assert.equal(RDA.creneauOk(Date.parse('2026-12-20T10:00:00Z'), F), false, 'dimanche');
  assert.equal(RDA.creneauOk(Date.parse('2026-12-25T10:00:00Z'), F), false, 'Noël');
});

test('frise : dates réelles des relances à venir, ou raison de l’arrêt', () => {
  const feries = require('../server/diffusion').feries, C = { dem: dem(), client: cl, feries };
  const envoye = t => base({ createdAt: t, updatedAt: t, envoyeLe: t, envois: [{ at: t }], evenement: { date: '2027-03-20' } });
  /* devis envoyé jeudi 24 décembre à 15 h 30 : + 24 h = Noël → samedi 26 à 9 h ; + 48 h = lundi 28 à 9 h ; + 72 h = jeudi 31 à 9 h */
  const p = RDA.planRelances(envoye('2026-12-24T14:30:00Z'), { ...C, now: Date.parse('2026-12-24T15:00:00Z') });
  assert.deepEqual(p, [{ n: 1, prevue: '2026-12-26T08:00:00.000Z' }, { n: 2, prevue: '2026-12-28T08:00:00.000Z' }, { n: 3, prevue: '2026-12-31T08:00:00.000Z' }]);
  assert.equal(RDA.prochainCreneau(Date.parse('2026-12-17T06:10:00Z'), feries), Date.parse('2026-12-17T08:00:00Z'), 'tôt le matin → 9 h');
  assert.equal(RDA.prochainCreneau(Date.parse('2026-12-17T18:20:00Z'), feries), Date.parse('2026-12-18T08:00:00Z'), 'le soir → 9 h le lendemain');
  assert.equal(RDA.prochainCreneau(Date.parse('2026-12-19T23:30:00Z'), feries), Date.parse('2026-12-21T08:00:00Z'), 'samedi minuit passé → lundi');
  assert.equal(RDA.prochainCreneau(Date.parse('2027-03-27T19:00:00Z'), feries), Date.parse('2027-03-30T07:00:00Z'), 'week-end de Pâques et heure d’été');
  assert.equal(RDA.prochainCreneau(NOW, feries), NOW);
  /* ce qui est annoncé part vraiment à cette heure-là */
  const t1 = Date.parse(p[0].prevue);
  assert.equal(RDA.creneauOk(t1, feries), true);
  assert.equal(RDA.examiner(envoye('2026-12-24T14:30:00Z'), { ...C, now: t1 }).modele, 'relance-j3');
  /* 1re envoyée : il reste la 2e et la 3e */
  const r1 = base({ relances: [{ at: iso(NOW - H), modele: 'Relance 1', auto: true }], evenement: { date: '2027-03-20' } });
  assert.deepEqual(RDA.planRelances(r1, { ...C, dem: dem({ statut: 'relance' }), now: NOW }).map(x => x.n), [2, 3]);
  /* arrêts : action de l'équipe, interrupteur coupé, événement trop proche pour la dernière seulement */
  assert.deepEqual(RDA.planRelances(base({ modifieLe: iso(NOW - J) }), { ...C, dem: dem({ commercial: 'Romain GOUJON' }), now: NOW }).map(x => x.non), Array(3).fill('devis modifié'));
  assert.match(RDA.planRelances(base(), { ...C, now: NOW, actif: false })[0].non, /arrêtées/);
  const proche = RDA.planRelances({ ...base(), evenement: { date: '2026-12-23' } }, { ...C, now: NOW });
  assert.ok(proche[0].prevue && proche[1].prevue);
  assert.equal(proche[2].non, 'événement trop proche');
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

/* 🎁 Dernière offre de la Relance 3 (Jean-Luc, 2026-12-18) : chiffres d'essai, les vrais sont dans le back-office */
const { marge, totaux } = require('../server/devis');
const CONF = { offre: { maxPct: 30, margeMinPct: 10, minPct: 5, dureeH: 48 } };
const bySlugO = new Map([['colombo', { slug: 'colombo', rubrique: 'cocktails-buffets' }], ['champagne', { slug: 'champagne', rubrique: 'boissons' }], ['serveur', { slug: 'serveur', rubrique: 'personnel' }], ['lieu-x', { slug: 'lieu-x', rubrique: 'lieux', lieu: true }]]);
const L = (produit, pu, cout, qte = 10, tva = 10, o = {}) => ({ designation: produit, produit, puCents: pu, coutCents: cout, qte, tva, ...o });

test('dernière offre : remise calculée pour garder la marge minimum, sur nourriture et boissons seulement', () => {
  /* forte marge : plafond (30 %) */
  let o = RDA.calculOffre({ lignes: [L('colombo', 2000, 600)] }, { bySlug: bySlugO, conf: CONF, marge });
  assert.equal(o.pct, 30);
  assert.equal(o.cents, 6000);
  /* marge moyenne : arrondie aux 5 % du dessous, marge après remise ≥ 10 % */
  const dv = { lignes: [L('colombo', 2000, 1700), L('champagne', 3000, 2700, 2, 20), L('serveur', 4188, 3000, 4, 20, { personnel: true }), { designation: 'Livraison', livraison: true, puCents: 5000, coutCents: 2000, qte: 1, tva: 20 }] };
  o = RDA.calculOffre(dv, { bySlug: bySlugO, conf: CONF, marge });
  assert.ok(o.pct > 0 && o.pct < 30 && o.pct % 5 === 0, JSON.stringify(o));
  assert.equal(o.lignes.length, 2, 'une ligne par taux de TVA (10 % et 20 %)');
  const apres = { ...dv, lignes: [...dv.lignes, ...RDA.lignesOffre(o, 'lundi')] };
  assert.ok(marge(apres).pct >= 10, 'marge après remise ' + marge(apres).pct);
  const plus = { ...dv, lignes: [...dv.lignes, ...RDA.lignesOffre({ ...o, pct: o.pct + 5, lignes: o.lignes.map(x => ({ ...x, cents: Math.round(x.cents * (o.pct + 5) / o.pct) })) }, 'lundi')] };
  assert.ok(marge(plus).pct < 10, '5 % de plus ferait passer sous la marge minimum');
  assert.equal(totaux(apres).ttcCents, totaux(dv).ttcCents - o.cents);
  /* jamais de remise sur personnel, livraison, lieu */
  assert.match(RDA.calculOffre({ lignes: [L('serveur', 4188, 1000, 4, 20, { personnel: true }), L('lieu-x', 100000, 10000, 1, 20)] }, { bySlug: bySlugO, conf: CONF, marge }).raison, /nourriture/);
  /* marge trop faible */
  assert.match(RDA.calculOffre({ lignes: [L('colombo', 2000, 1750)] }, { bySlug: bySlugO, conf: CONF, marge }).raison, /marge trop faible/);
  /* prix d'achat manquant */
  assert.match(RDA.calculOffre({ lignes: [L('colombo', 2000, null)] }, { bySlug: bySlugO, conf: CONF, marge }).raison, /prix d’achat/);
  /* réglages vides : pas d'offre */
  assert.match(RDA.calculOffre({ lignes: [L('colombo', 2000, 600)] }, { bySlug: bySlugO, conf: {}, marge }).raison, /réglages/);
  assert.match(RDA.calculOffre({ lignes: [L('colombo', 2000, 600)] }, { bySlug: bySlugO, conf: { offre: { ...CONF.offre, actif: false } }, marge }).raison, /coupée/);
});

test('tour : Relance 3 avec dernière offre, « Refusé » seulement à la fin de l’offre', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-rdo-'));
  const mails = [];
  const brevo = { live: false, async sendEmail(o) { mails.push(o); return { test: true }; }, async sendSms() { return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const store = app.locals.store;
  const now = Date.now();
  const p = (await store.list('produits')).map(x => x.data).find(x => x && x.rubrique === 'cocktails-buffets' && x.slug);
  assert.ok(p, 'un produit traiteur du catalogue');
  const rel = [1, 2].map(i => ({ at: iso(now - (i === 1 ? 6 : 3.5) * J), modele: 'Relance ' + i, auto: true, par: 'IA' }));
  const d = { ...base(), token: 'tok9', createdAt: iso(now - 8 * J), updatedAt: iso(now - 3 * J), envoyeLe: iso(now - 8 * J), envois: [{ at: iso(now - 8 * J) }], relances: rel, evenement: { date: jour(now + 20 * J), type: 'Mariage' }, clientNom: 'Marie DUPONT',
    lignes: [{ designation: p.titre, produit: p.slug, puCents: 2000, coutCents: 600, qte: 50, tva: 10 }] };
  await store.set('clients/c1', { id: 'c1', ...cl });
  await store.set('demandes/m1', { id: 'm1', statut: 'relance', historique: [] });
  await store.set('devis/d1', d);
  await store.set('_relancesDevis/reglages', { actif: true, ...CONF });
  const r = await app.locals.tourRelancesDevis(now, { forcer: true });
  assert.equal(r.envoyees, 1, JSON.stringify(r));
  assert.equal(r.liste[0].offre, 30);
  const m = mails.at(-1);
  assert.match(m.subject, /Dernière offre : −30 % pendant 48 h/);
  assert.match(m.html, /−30 % sur la nourriture et les boissons/);
  assert.match(m.html, /300,00 €/, 'montant de la remise');
  const d2 = await store.get('devis/d1');
  assert.equal(d2.offreDerniere.pct, 30);
  assert.equal(d2.lignes.filter(l => l.derniereOffre).length, 1);
  assert.equal((await store.get('demandes/m1')).statut, 'relance', 'pas encore « Refusé » pendant l’offre');
  /* 48 h plus tard, pas signé : remise retirée, « Refusé » */
  await app.locals.tourRelancesDevis(now + 49 * H, { forcer: true });
  const d3 = await store.get('devis/d1');
  assert.equal(d3.lignes.filter(l => l.derniereOffre).length, 0, 'remise retirée');
  assert.ok(d3.offreDerniere.finie);
  const dm = await store.get('demandes/m1');
  assert.equal(dm.statut, 'refuse');
  assert.match(dm.motifRefus, /3 relances/);
  /* relance faite à la main (Jean-Luc, 2026-12-23) : plus aucune relance automatique, l'opportunité reste ouverte */
  await store.set('devis/d1', { ...d, relances: [rel[0], { ...rel[1], auto: false, par: 'Liam BERNARD' }] });
  await store.set('demandes/m1', { id: 'm1', statut: 'relance', commercial: 'Liam BERNARD', historique: [] });
  const r2 = await app.locals.tourRelancesDevis(now, { forcer: true });
  assert.equal(r2.envoyees, 0);
  assert.equal((await store.get('demandes/m1')).statut, 'relance');
});

test('fiche ouverte puis enregistrée sans changement : pas une action ; vraie modification : action', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-rdm-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base0 = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base0 + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j };
  };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const store = app.locals.store;
    await store.set('clients/c9', { id: 'c9', nom: 'Marie DUPONT', email: 'm@exemple.fr', tel: '', modifieLe: '2026-01-01T00:00:00.000Z' });
    const c = (await call('/api/admin/clients/c9')).j;
    const r1 = await call('/api/admin/clients/c9', { method: 'PUT', body: { ...c, tel: '' } });
    assert.equal(r1.status, 200, JSON.stringify(r1.j));
    assert.equal((await store.get('clients/c9')).modifieLe, '2026-01-01T00:00:00.000Z', 'enregistré sans changement');
    await call('/api/admin/clients/c9', { method: 'PUT', body: { ...c, tel: '0612345678' } });
    assert.notEqual((await store.get('clients/c9')).modifieLe, '2026-01-01T00:00:00.000Z', 'vraie modification');
  } finally { srv.close(); }
});

test('Relance 3 avec magnum : « Avant de classer votre dossier… » puis « nous classerons » (Jean-Luc, 2026-12-23)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-rdmg-'));
  const mails = [];
  const brevo = { live: false, async sendEmail(o) { mails.push(o); return { test: true }; }, async sendSms() { return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const store = app.locals.store, now = Date.now();
  const rel = [{ at: iso(now - 6 * J), modele: 'Relance 1', auto: true, par: 'IA' }, { at: iso(now - 3.5 * J), modele: 'Relance 2', auto: true, par: 'IA' }];
  await store.set('clients/c1', { id: 'c1', ...cl });
  await store.set('demandes/m1', { id: 'm1', statut: 'relance', historique: [] });
  await store.set('devis/d1', { ...base(), token: 'tk', createdAt: iso(now - 8 * J), envoyeLe: iso(now - 8 * J), envois: [{ at: iso(now - 8 * J) }], relances: rel, evenement: { date: jour(now + 20 * J), type: 'Mariage' }, lignes: [{ designation: 'Colombo', puCents: 2000, coutCents: 900, qte: 50, tva: 10 }] });
  await store.set('_relancesDevis/reglages', { actif: true, offre: { actif: true, type: 'magnum', dureeH: 72 } });
  const r = await app.locals.tourRelancesDevis(now, { forcer: true });
  assert.equal(r.liste[0].magnum, true, JSON.stringify(r));
  const t = mails.at(-1).text;
  assert.doesNotMatch(t, /Nous classons donc/);
  const a = t.indexOf('Avant de classer votre dossier'), b = t.indexOf('nous classerons votre dossier');
  assert.ok(a > 0 && b > a, t);
  assert.match(mails.at(-1).subject, /magnum de champagne offert si vous signez sous 72 h/);
  assert.equal((await store.get('demandes/m1')).statut, 'relance', '« Refusé » seulement à la fin de l’offre');
});

/* ---------- un client = une seule relance par étape (Jean-Luc, 2026-12-24) ---------- */
async function appli(nom) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-rdg-' + nom));
  const mails = [];
  const brevo = { live: false, async sendEmail(o) { mails.push(o); return { test: true }; }, async sendSms(o) { mails.push({ sms: o }); return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const store = app.locals.store, now = Date.now();
  const mettre = async (n, { il = 3, client = 'c1', demande = 'm' + n, ...o } = {}) => {
    const t = iso(now - il * J);
    if (!(await store.get('demandes/' + demande))) await store.set('demandes/' + demande, { id: demande, statut: 'devis_envoye', historique: [] });
    await store.set('devis/d' + n, { ...base(), id: 'd' + n, numero: 'D-' + n, token: 'tok' + n, clientId: client, demandeId: demande, createdAt: t, updatedAt: t, envoyeLe: t, envois: [{ at: t }], evenement: { date: jour(now + 30 * J), type: 'Mariage' }, lignes: [{ designation: 'Colombo', puCents: 2000, coutCents: 900, qte: 50, tva: 10 }], ...o });
  };
  await store.set('clients/c1', { id: 'c1', ...cl });
  return { store, mails, now, mettre, tour: t => app.locals.tourRelancesDevis(t, { forcer: true }) };
}

test('un client = un seul e-mail, avec tous ses devis en attente, même sur plusieurs demandes et deux fiches', async () => {
  const { store, mails, now, mettre, tour } = await appli('a');
  await store.set('clients/c2', { id: 'c2', nom: 'Marie DUPONT', email: 'Client@Exemple.fr' });
  await store.set('clients/c3', { id: 'c3', nom: 'Paul MARTIN', email: 'paul@exemple.fr' });
  await mettre(1); await mettre(2, { demande: 'm1' }); await mettre(3, { client: 'c2' });
  await mettre(4, { statut: 'accepte' }); await mettre(5, { statut: 'refuse' });
  await store.set('demandes/m6', { id: 'm6', statut: 'devis_envoye', archive: true }); await mettre(6);
  await mettre(7, { client: 'c3' }); await store.set('clients/c8', { id: 'c8', nom: 'Léa PETIT', email: 'lea@exemple.fr' });
  await mettre(8, { client: 'c8', evenement: { date: jour(now + 30 * J), type: 'Autre' } });
  assert.equal((await tour(now)).envoyees, 3, 'un e-mail par client');
  assert.match(mails.find(x => x.to === 'lea@exemple.fr').text, /pour votre événement du/);
  const m = mails.find(x => /client@exemple\.fr/i.test(x.to));
  assert.equal(m.subject, 'Vos devis Magnolia D-1, D-2 et D-3');
  assert.match(m.text, /consulter vos devis D-1, D-2 et D-3 pour votre mariage du/);
  for (const n of [1, 2, 3]) { assert.match(m.html, new RegExp('Consulter le devis D-' + n + '<')); assert.match(m.text, new RegExp(`• Devis D-${n}.* TTC : \\S+/devis/tok${n}`)); }
  assert.doesNotMatch(m.text, /D-[4567]|tok[4567]|\{/);
  const seul = mails.find(x => x.to === 'paul@exemple.fr');
  assert.match(seul.text, /votre devis D-7 pour votre mariage/, 'un seul devis : texte inchangé');
  assert.match(seul.html, />Consulter mon devis</);
  for (const n of [1, 2, 3, 7]) assert.equal((await store.get('devis/d' + n)).relances.length, 1);
  for (const n of [4, 5, 6]) assert.equal((await store.get('devis/d' + n)).relances, undefined);
  assert.equal((await tour(now + 36e5)).envoyees, 0);
  assert.equal((await tour(now + 49 * H)).envoyees, 3, 'Relance 2 : encore un seul e-mail par client');
});

test('un second devis ne redéclenche pas une relance déjà reçue ; il rejoint l’étape suivante', async () => {
  const { store, mails, now, mettre, tour } = await appli('b');
  await mettre(1, { il: 1.1 });
  assert.equal((await tour(now)).envoyees, 1);
  await mettre(2, { il: -0.1 }); /* second devis, 2 h 24 après la Relance 1 */
  assert.equal((await tour(now + 30 * H)).envoyees, 0, 'pas de deuxième Relance 1 le lendemain');
  const r = await tour(now + 49 * H);
  assert.deepEqual(r.liste.map(x => x.devis), [['D-1', 'D-2']]);
  assert.match(r.liste[0].modele, /Relance 2/);
  assert.match(mails.at(-1).text, /il suffit d’accepter vos devis en ligne :\n• Devis D-1/);
  const d2 = await store.get('devis/d2');
  assert.equal(d2.relances[0].etape, 1);
  /* frise du second devis : seule la dernière reste à venir */
  const dv = await Promise.all([1, 2].map(n => store.get('devis/d' + n)));
  const client = await store.get('clients/c1'), dems = await Promise.all(dv.map(d => store.get('demandes/' + d.demandeId)));
  const t = now + 50 * H, G = RDA.groupes(dv.map((d, i) => ({ d, dem: dems[i], client })), { now: t });
  const p = RDA.planRelances(d2, { dem: dems[1], client, now: t, groupe: G.get('d2') });
  assert.ok(p[0].prevue); assert.match(p[1].non, /autre devis/);
});

test('client déjà arrivé à la Relance 3 : plus rien, même avec un autre devis en attente', async () => {
  const { now, mettre, tour, mails } = await appli('c');
  await mettre(1, { il: 8, relances: [{ at: iso(now - 2 * H), modele: 'Relance 3 · dernière (72 h après la relance 2) + dernière offre : magnum offert', auto: true, par: 'IA' }] });
  await mettre(2, { il: 2 });
  for (const h of [0, 24, 48, 72, 200]) await tour(now + h * H);
  assert.equal(mails.length, 0);
});

test('Relance 3 à plusieurs devis : un seul e-mail, un seul magnum par client', async () => {
  const { store, mails, now, mettre, tour } = await appli('d');
  await store.set('_relancesDevis/reglages', { actif: true, offre: { actif: true, type: 'magnum', dureeH: 72 } });
  const relances = [{ at: iso(now - 6 * J), modele: 'Relance 1', auto: true, par: 'IA' }, { at: iso(now - 3.5 * J), modele: 'Relance 2', auto: true, par: 'IA' }];
  await mettre(1, { il: 8, relances }); await mettre(2, { il: 8, relances, evenement: { date: jour(now + 60 * J), type: 'Cocktail' } });
  assert.equal((await tour(now)).envoyees, 1);
  const t = mails[0].text;
  assert.match(mails[0].subject, /^Vos événements : un magnum/);
  assert.match(t, /l’un de vos devis d’ici le/); assert.match(t, /un magnum par client/);
  assert.match(t, /vos devis restent consultables ici :\n• Devis D-1 .*mariage du/);
  assert.ok(t.indexOf('Avant de classer') < t.indexOf('nous classerons votre dossier'));
  const magnum = async n => (await store.get('devis/d' + n)).lignes.filter(l => l.derniereOffre).length;
  assert.deepEqual([await magnum(1), await magnum(2)], [1, 1]);
  await store.set('devis/d1', { ...(await store.get('devis/d1')), statut: 'accepte' });
  await tour(now + H);
  assert.deepEqual([await magnum(1), await magnum(2)], [1, 0], 'retiré de l’autre dès la signature');
  assert.equal(mails.length, 1);
});

/* ---------- sans nom de commercial sur l'opportunité, la relance part quand même (Jean-Luc, 2026-12-24) ---------- */
test('sans commercial : fiche ou opportunité modifiée, note, étape… n’arrêtent rien ; le client qui répond, si', () => {
  const apres = iso(NOW - 2 * J), ex = (d, m, c = {}, x = {}) => RDA.examiner(base(d), { dem: dem(m), client: { ...cl, ...c }, now: NOW, ...x });
  const note = { journal: [{ at: apres, type: 'note', texte: 'Vue', par: 'Romain GOUJON' }] };
  for (const [m, c] of [[{ modifieLe: apres }, {}], [{}, { modifieLe: apres }], [{}, note], [{ historique: [{ at: apres, statut: 'relance', par: 'Taylor' }] }, {}]]) {
    assert.equal(ex({}, m, c).modele, 'relance-j3');
    assert.equal(ex({}, { ...m, commercial: 'IA' }, c).modele, 'relance-j3', 'l’IA n’est pas un commercial');
    assert.ok(ex({}, { ...m, commercial: 'Taylor MOKEKOLA' }, c).raison, 'avec un nom : arrêt');
  }
  assert.equal(ex({}, { commercial: 'Taylor MOKEKOLA' }).modele, 'relance-j3', 'un nom sans action : la relance part');
  assert.match(ex({ modifieLe: apres }).raison, /pas encore renvoyé/);
  const e = [{ at: iso(NOW - 5 * J) }, { at: apres, par: 'Romain GOUJON' }];
  assert.equal(ex({ envois: e, modifieLe: iso(NOW - 2 * J - H) }).modele, 'relance-j3', 'modifié puis renvoyé');
  assert.match(ex({ commentaires: [{ at: apres }] }).raison, /commentaire/);
  assert.match(ex({ rappels: [{ at: apres }] }).raison, /rappelé/);
  assert.match(ex({}, {}, {}, { clientEcrit: NOW - 2 * J }).raison, /répondu par e-mail/);
  assert.equal(ex({}, {}, {}, { clientEcrit: NOW - 4 * J }).modele, 'relance-j3', 'e-mail d’avant le devis');
  /* une relance faite à la main compte comme une étape : la suivante est la 2, 48 h après */
  assert.match(ex({ relances: [{ at: iso(NOW - 40 * H), modele: 'Relance 1', par: 'Liam BERNARD' }] }).raison, /48 h/);
  assert.equal(ex({ relances: [{ at: iso(NOW - 50 * H), modele: 'Relance 1', par: 'Liam BERNARD' }] }).modele, 'relance-j7');
});

test('mise en route : les devis déjà arrêtés sont retenus une fois, les suivants partent ; e-mail du client = arrêt', async () => {
  const { store, mails, now, mettre, tour } = await appli('e');
  await store.set('clients/c2', { id: 'c2', nom: 'Paul MARTIN', email: 'paul@exemple.fr' });
  await store.set('demandes/m1', { id: 'm1', statut: 'devis_envoye', historique: [], modifieLe: iso(now - J) });
  await mettre(1);
  assert.equal((await tour(now)).envoyees, 0);
  assert.deepEqual((await store.get('_relancesDevis/retenus')).liste.map(x => x.numero), ['D-1']);
  await store.set('demandes/m2', { id: 'm2', statut: 'devis_envoye', historique: [], modifieLe: iso(now - J) });
  await mettre(2, { client: 'c2' });
  assert.deepEqual((await tour(now)).liste.map(x => x.numero), ['D-2']);
  await store.set('tickets/t1', { id: 't1', messages: [{ sens: 'entrant', at: iso(now + H), de: { email: 'Paul@exemple.fr' }, texte: 'Merci, je réfléchis' }] });
  assert.equal((await tour(now + 60 * H)).envoyees, 0);
  assert.equal(mails.length, 1);
});

test('opportunité rangée dans « Déjà traitées » : jamais relancée', () => {
  assert.match(RDA.examiner(base(), { dem: dem({ classee: true }), client: cl, now: NOW }).raison, /Déjà traitées/);
});
