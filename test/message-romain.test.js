'use strict';
/* Jean-Luc, 2026-12-27 : e-mail de Romain aux clients restés sans réponse (server/message-romain.js). */
const test = require('node:test');
const assert = require('node:assert/strict');
const MR = require('../server/message-romain');

const memStore = () => {
  const m = new Map();
  return {
    async get(p) { return m.has(p) ? structuredClone(m.get(p)) : null; },
    async set(p, d) { m.set(p, structuredClone(d)); },
    async list(par) { return [...m].filter(([k]) => k.startsWith(par + '/') && k.split('/').length === par.split('/').length + 1).map(([k, v]) => ({ id: k.split('/').pop(), data: structuredClone(v) })); },
  };
};
const cibles = [{ ticket: 't1' }, { demande: 'd1' }, { demande: 'd2', sansPrenom: true }, { demande: 'd3' }, { demande: 'd4' }, { demande: 'd5' }, { demande: 'absente' }];
const now = new Date('2026-12-27T15:00:00Z');
async function monde() {
  const store = memStore(), partis = [];
  await store.set('tickets/t1', { messages: [{ sens: 'entrant', a: ['Ada@Exemple.fr'], texte: 'Bonjour&nbsp;Ada ,Merci pour votre confiance.' }] });
  await store.set('demandes/d1', { contact: { nom: 'Jean-Paul ESSAI', email: 'jp@exemple.fr' } });
  await store.set('demandes/d2', { contact: { nom: 'Antoine ESSAI', email: 'asso@exemple.fr' } });
  await store.set('demandes/d3', { contact: { nom: 'Stop ESSAI', email: 'stop@exemple.fr' } });
  await store.set('demandes/d4', { contact: { nom: 'Bis ESSAI', email: 'ada@exemple.fr' } });
  await store.set('demandes/d5', { contact: { nom: 'Rien ESSAI', email: 'rien@exemple.fr' } });
  const fiches = { 'stop@exemple.fr': { desinscrit: { email: true } }, 'rien@exemple.fr': { nePasContacter: true } };
  const secret = { ia: { resume: 'Texte interne', at: '2026-12-15T10:00:00Z' } };
  await store.set(MR.SOURCE_CLE, secret);
  const chiffre = MR.chiffrer({ email: 'zoe@exemple.fr', nom: 'Zoé ESSAI', prenom: 'Zoé' }, secret);
  const brevo = { sendEmail: async a => { partis.push(a); return a.to === 'asso@exemple.fr' ? { error: 'refus' } : { messageId: 'm' }; } };
  return { store, partis, args: { store, brevo, parEmail: async e => fiches[e] || null, portable: '06 00 00 00 00', cibles: [...cibles, { chiffre }], log: {}, now } };
}

test('message de Romain : un e-mail par client, une seule fois, rien aux désinscrits', async () => {
  const { store, partis, args } = await monde();
  const r = await MR.envoyer(args);
  assert.deepEqual(partis.map(x => x.to), ['ada@exemple.fr', 'jp@exemple.fr', 'asso@exemple.fr', 'zoe@exemple.fr']);
  const de = a => partis.find(x => x.to === a).text;
  assert.match(de('ada@exemple.fr'), /^Bonjour Ada,\n/);
  assert.match(de('jp@exemple.fr'), /^Bonjour Jean-Paul,\n/);
  assert.match(de('asso@exemple.fr'), /^Bonjour,\n/, 'prénom douteux : pas de prénom');
  assert.match(de('zoe@exemple.fr'), /^Bonjour Zoé,\n/);
  assert.match(de('jp@exemple.fr'), /dès demain, lundi 28 décembre, au 06 00 00 00 00\./);
  assert.ok(partis.every(x => x.signature === 'Romain GOUJON' && /^Romain GOUJON/.test(x.fromName) && !x.cc && !x.bcc));
  assert.equal(r.d1.envoye, true);
  assert.deepEqual(r.d2, { envoye: false, raison: 'refus' });
  assert.equal(r.d3.saute, 'désinscrit des e-mails');
  assert.equal(r.d4.saute, 'déjà dans la liste');
  assert.equal(r.d5.saute, 'ne plus rien envoyer');
  assert.equal(r.absente.saute, 'pas d’e-mail');
  assert.deepEqual((await store.get(MR.CLE)).refs, r);
  assert.equal(await MR.envoyer(args), null, 'jamais deux fois');
  assert.equal(partis.length, 4);
});

test('message de Romain : rien sans son portable, ni un autre jour', async () => {
  const { store, partis, args } = await monde();
  assert.equal(await MR.envoyer({ ...args, portable: '' }), null);
  assert.equal(await MR.envoyer({ ...args, now: new Date('2026-12-27T23:30:00Z') }), null, 'déjà le 28 à Paris');
  assert.equal(partis.length, 0);
  assert.equal(await store.get(MR.CLE), null);
});
