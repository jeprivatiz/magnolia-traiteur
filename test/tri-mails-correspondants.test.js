'use strict';
/* Règle Jean-Luc 2026-12-13 : la réponse de Grégoire (freelance Google Ads, mise en place du nouveau site) rangée en « pub ».
   Une réponse à un échange, ou un correspondant connu (équipe, CRM, déjà écrit), ne doit JAMAIS finir en prospection / spam. */
const test = require('node:test');
const assert = require('node:assert/strict');
const BM = require('../server/boite-mail');
const G = require('../server/gmail');

test('boîte partagée : réponse ou correspondant connu jamais en pub', () => {
  assert.equal(BM.estReponse({ sujet: 'Re: Mise en place Google Ads nouveau site' }), true);
  assert.equal(BM.estReponse({ sujet: 'RE : devis', references: '' }), true);
  assert.equal(BM.estReponse({ sujet: 'Tr: infos' , references: '<a@b>' }), true);
  assert.equal(BM.estReponse({ sujet: 'Soldes de Noël' }), false);
  const pub = { categorie: 'prospection', resume: 'Offre Google Ads', aRepondre: false };
  assert.equal(BM.proteger(pub, { reponse: true }).categorie, 'autre');
  assert.equal(BM.proteger(pub, { reponse: true }).aRepondre, true);
  assert.equal(BM.proteger({ ...pub, categorie: 'spam' }, { connu: true }).categorie, 'autre');
  assert.equal(BM.proteger(pub, {}).categorie, 'prospection', 'une vraie pub inconnue reste une pub');
  assert.equal(BM.proteger({ categorie: 'devis' }, { reponse: true }).categorie, 'devis');
  const p = BM.promptAnalyse({ de: { nom: 'Grégoire Boniek', email: 'gregoire@freelance.fr' }, a: '', sujet: 'Re: Google Ads', texte: 'Voici le point', portail: '', aujourdhui: '2026-12-13', connu: 'réponse à un échange en cours' });
  assert.match(p, /réponse à un échange en cours/);
});

function monter({ dejaEcrit = false, iaRep = 'prospection' } = {}) {
  const db = new Map(), modeles = [];
  const store = { get: async k => db.get(k) ?? null, set: async (k, v) => { db.set(k, v); }, list: async c => [...db].filter(([k]) => k.startsWith(c + '/')).map(([k, v]) => ({ id: k.slice(c.length + 1), data: v })) };
  const env = { GOOGLE_CLIENT_ID: 'cid', GOOGLE_CLIENT_SECRET: 'sec-123' };
  db.set('_gmail/u1', { email: 'jl@magnoliatraiteur.fr', jeton: G.chiffrer('refresh-1', 'sec-123') });
  db.set('_users/u1', { email: 'jl@magnoliatraiteur.fr', name: 'Jean-Luc BERNARD' });
  db.set('_users/u2', { email: 'romain@magnoliatraiteur.fr', name: 'Romain GOUJON' });
  const fetchFn = async (url) => {
    const u = String(url), rep = j => ({ ok: true, status: 200, json: async () => j, text: async () => JSON.stringify(j) });
    if (u.startsWith('https://oauth2.googleapis.com/token')) return rep({ access_token: 'acc', expires_in: 3600 });
    if (u.includes('in%3Asent')) return rep({ messages: dejaEcrit ? [{ id: 's1' }] : [] });
    return rep({});
  };
  const ia = { actif: true, demander: async (prompt, o) => { modeles.push(o.modele); return JSON.stringify({ categorie: iaRep, resume: 'Point sur la campagne Google Ads du nouveau site', aRepondre: iaRep !== 'prospection' }); } };
  const gm = G.createGmail({ store, env, ia, log: { warn() {}, info() {}, log() {} }, fetchFn, connuDe: async e => e === 'client@exemple.fr' ? { id: 'c1' } : null });
  return { gm, modeles };
}
const mail = o => ({ de: { nom: 'Grégoire Boniek', email: 'gregoire@freelance-ads.fr' }, a: ['jl@magnoliatraiteur.fr'], sujet: 'Re: Mise en place du nouveau site', texte: 'Bonjour Jean-Luc, voici le point sur les campagnes.', extrait: 'Bonjour Jean-Luc', liste: true, references: '<x@magnolia>', ...o });

test('Gmail : la réponse de Grégoire (avec lien de désinscription) n’est pas une pub, même si l’IA se trompe', async () => {
  const { gm, modeles } = monter({ iaRep: 'prospection' });
  const an = await gm.analyser(mail(), 'u1');
  assert.notEqual(an.categorie, 'prospection');
  assert.equal(an.aRepondre, true);
  assert.ok(an.protege);
  assert.equal(modeles[0], 'claude-sonnet-5-5', 'tri par Sonnet, plus par Haiku');
});

test('Gmail : correspondant à qui on a déjà écrit, sans « Re: », protégé', async () => {
  const { gm } = monter({ dejaEcrit: true });
  const an = await gm.analyser(mail({ sujet: 'Nouvelles campagnes', references: '' }), 'u1');
  assert.notEqual(an.categorie, 'prospection');
});

test('Gmail : client du CRM et collègue protégés ; vraie newsletter inconnue reste en pub', async () => {
  const { gm } = monter();
  assert.notEqual((await gm.analyser(mail({ de: { nom: 'Client', email: 'client@exemple.fr' }, sujet: 'Infos', references: '' }), 'u1')).categorie, 'prospection');
  assert.notEqual((await gm.analyser(mail({ de: { nom: 'Romain', email: 'romain@magnoliatraiteur.fr' }, sujet: 'Infos', references: '' }), 'u1')).categorie, 'prospection');
  const pub = await gm.analyser(mail({ de: { nom: 'Boutique', email: 'news@boutique.fr' }, sujet: 'Soldes', references: '' }), 'u1');
  assert.equal(pub.categorie, 'prospection');
});
