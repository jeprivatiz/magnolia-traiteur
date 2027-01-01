'use strict';
/* Bilan de la semaine par e-mail (2027-01-01) : camembert, conseils, ton bienveillant, une seule fois par semaine. */
const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('zlib');
const M = require('../server/temps-mail');
const { DEFAUT } = require('../server/temps-bilan');
const at = s => new Date(s + '+01:00'), f = (date, h, ...taches) => ({ uid: 'a1', date, minutes: h * 60, taches });
const SEM = [f('2027-01-04', 7, 'Planning'), f('2027-01-05', 10, 'Création et envoi de devis'), f('2027-01-06', 8, 'Mails', 'Planning'), f('2027-01-09', 5, 'Livraison')];
const base = { nom: 'Alice ESSAI', lun: '2027-01-04', auj: '2027-01-11', R: DEFAUT, SITE: 'https://x.test' };

test('camembert : parts exactes, image PNG, rien de personnel dans l’adresse', () => {
  const P = M.partsDe(SEM); assert.equal(P.reduce((s, p) => s + p.minutes, 0), 1800); assert.equal(P.find(p => p.nom === 'Planning').minutes, 660);
  const beaucoup = M.partsDe(Array.from({ length: 9 }, (_, i) => f('2027-01-04', i + 1, 'T' + i))); assert.equal(beaucoup.length, 7); assert.equal(beaucoup[6].nom, 'Autres travaux'); assert.equal(beaucoup[6].minutes, 360);
  const b = M.image('500-300-200x'); assert.equal(b.subarray(1, 4).toString(), 'PNG'); assert.equal(zlib.inflateSync(b.subarray(41, 41 + b.readUInt32BE(33))).length, 440 * (440 * 3 + 1));
  for (const v of ['', '0', 'a', '1-2-3-4-5-6-7', '1-2-3-4-5-6-7-8x', '99999', '1--2']) assert.equal(M.image(v), null, v);
});

test('e-mail : heures, conseils tirés de la semaine, invitation à parler, aucun reproche', () => {
  const m = M.composer({ ...base, fiches: SEM, moisMin: 30 * 60 });
  assert.equal(m.sujet, 'Votre semaine du 4 janvier au 10 janvier : 30 h'); assert.match(m.html, /Bonjour Alice,/); assert.match(m.html, /x\.test\/camembert\/[\d-]+\.png/);
  assert.match(m.text, /respecté vos 35 h/); assert.match(m.text, /mardi a été longue \(10 h\)/); assert.match(m.text, /trop de travail \? Parlez-en/); assert.match(m.text, /janvier, vous avez noté 30 h sur 151 h 40/);
  const t = M.composer({ ...base, fiches: [...SEM, f('2027-01-07', 9, 'Planning')], moisMin: 39 * 60 }); assert.match(t.text, /39 h, pour 35 h prévues/); assert.match(t.text, /arrêter à 35 h, soit environ 7 h par jour/);
  assert.doesNotMatch(t.text, /SMS|dépassement|attention/i); assert.ok(t.text.split('Conseils :')[1].match(/^- /gm).length <= 3);
  assert.equal(M.composer({ ...base, fiches: [] }), null);
});

test('envoi : le lundi dès 8 h, personnes cochées seulement, jamais deux fois, réessai après un échec', async () => {
  const D = new Map(), out = []; let panne = true, R = { ...DEFAUT, alertes: { a1: true } };
  const store = { get: async k => D.get(k) || null, set: async (k, v) => { D.set(k, v); } };
  const H = { tout: async () => [...SEM, { ...SEM[0], uid: 'b2' }], estExt: () => false, toutesPers: async () => ['a1', 'b2'].map(id => ({ id, data: { name: id, prenom: 'Alice', email: id + '@x.test' } })) };
  const m = M.creer({ store, H, SITE: '', destinataire: 'chef@x.test', reglages: async () => R, brevo: { sendEmail: async o => { if (panne) return { error: 'x' }; out.push(o); return {}; } } });
  assert.equal(await m.tour(at('2027-01-11T07:59')), 0); assert.equal(await m.tour(at('2027-01-13T09:00')), 0, 'mercredi : trop tard');
  assert.equal(await m.tour(at('2027-01-11T08:00')), 0); panne = false;
  assert.equal(await m.tour(at('2027-01-11T08:15')), 1); assert.equal(await m.tour(at('2027-01-12T08:15')), 0);
  assert.equal(out.length, 1); assert.equal(out[0].to, 'a1@x.test'); assert.equal(out[0].replyTo, 'chef@x.test');
  assert.equal(await m.tour(at('2027-01-18T09:00')), 0, 'semaine sans heures : pas d’e-mail');
  R = { ...R, bilanMail: false }; D.clear(); assert.equal(await m.tour(at('2027-01-11T09:00')), 0);
  assert.match((await m.apercu('a1', 'Alice', at('2027-03-01T09:00'))).html, /heures inventées/);
});

test('production : conseils du terrain, bilan possible sans aucune alerte', async () => {
  const P = [f('2027-01-04', 5, 'Courses à Metro'), f('2027-01-05', 4, 'Courses à Auchan'), f('2027-01-06', 10, 'Service sur l’événement', 'Livraison'), f('2027-01-07', 3, 'Planning')];
  const m = M.composer({ ...base, fiches: P, moisMin: 22 * 60, metier: 'production' });
  assert.match(m.text, /Les courses : 9 h dans la semaine/); assert.match(m.text, /avancez la veille/); assert.match(m.text, /trop de travail \? Parlez-en/);
  assert.doesNotMatch(M.composer({ ...base, fiches: P, moisMin: 22 * 60 }).text, /retourner au magasin/);
  const { bilanDe, suivi } = require('../server/temps-bilan');
  const R = { ...DEFAUT, alertes: { a1: true, c3: true }, bilans: { b2: 'production', c3: '' } };
  assert.deepEqual(['a1', 'b2', 'c3', 'd4'].map(u => bilanDe(R, u)), ['bureau', 'production', '', '']); assert.equal(suivi(R, 'b2'), false);
  const out = [], D = new Map();
  const c = M.creer({ store: { get: async k => D.get(k) || null, set: async (k, v) => { D.set(k, v); } }, H: { tout: async () => P.map(x => ({ ...x, uid: 'b2' })), estExt: () => false, toutesPers: async () => [{ id: 'b2', data: { prenom: 'Bob', email: 'b2@x.test' } }] }, SITE: '', destinataire: 'chef@x.test', reglages: async () => R, brevo: { sendEmail: async o => { out.push(o); return {}; } } });
  assert.equal(await c.tour(at('2027-01-11T08:15')), 1); assert.match(out[0].text, /Les courses : 9 h/);
});

test('démarrage : rien le lundi 4 ni le mardi 5 janvier 2027, même avec des heures notées ; premier envoi le lundi 11', async () => {
  const out = [], D = new Map(), T = [f('2026-12-29', 40, 'Planning'), f('2027-01-02', 5, 'Livraison'), f('2027-01-05', 7, 'Planning')];
  const R = { ...DEFAUT, alertes: { a1: true }, bilans: { a1: 'bureau', b2: 'production' } };
  const c = M.creer({ store: { get: async k => D.get(k) || null, set: async (k, v) => { D.set(k, v); } }, H: { tout: async () => [...T, ...T.map(x => ({ ...x, uid: 'b2' }))], estExt: () => false, toutesPers: async () => ['a1', 'b2'].map(id => ({ id, data: { prenom: id, email: id + '@x.test' } })) }, SITE: '', destinataire: '', reglages: async () => R, brevo: { sendEmail: async o => { out.push(o); return {}; } } });
  for (const t of ['2027-01-04T08:00', '2027-01-04T12:00', '2027-01-04T18:45', '2027-01-05T09:00']) assert.equal(await c.tour(at(t)), 0, t);
  assert.equal(out.length, 0); assert.equal(await c.tour(at('2027-01-11T08:00')), 2);
  const B = require('../server/temps-bilan'); assert.deepEqual(B.messages(T.slice(0, 2), R, at('2027-01-04T09:00')), []);
});
