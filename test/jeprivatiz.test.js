'use strict';
/* demandes traiteur envoyées par JEPRIVATIZ (Jean-Luc, 2026-12-29) : 10 % seulement si jeprivatiz.fr confirme la demande */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const JPZ = require('../server/jeprivatiz');
const { horsRemise, totaux } = require('../server/devis');

const C = { oui: 'a'.repeat(24), non: 'b'.repeat(24), autre: 'c'.repeat(24), panne: 'd'.repeat(24) };
const L = 'e'.repeat(24), M = '1'.repeat(24), F = '2'.repeat(24);
const mail = { ok: true, remise: true, email: JPZ.sha('paul@client.test') };
const rep = (status, j) => ({ status, ok: status === 200, json: async () => j });
const appels = [];
const jpzFetch = async u => {
  appels.push(u); const c = u.split('/').pop();
  if (c === C.panne) throw new Error('coupé');
  if (c === C.oui) return rep(200, { ok: true, remise: true, taux: 90, email: JPZ.sha('paul@client.test'), demande: 'D1' });
  if (c === C.non) return rep(200, { ok: true, remise: false, email: JPZ.sha('paul@client.test'), demande: 'D2' });
  if (c === C.autre) return rep(200, { ok: true, remise: true, email: JPZ.sha('marie@client.test'), demande: 'D3' });
  if (c === L) return rep(200, { ...mail, demande: 'D5', lieu: { nb: 3, refs: ['217292700', '249477100', '3'], ville: '', cp: '', dept: 'Hauts-de-Seine', chezVous: false } });
  if (c === M) return rep(200, { ...mail, demande: 'D6', lieu: { nb: 1, refs: ['88'], ville: 'Paris 15e', cp: '75015', dept: 'Paris', chezVous: true } });
  if (c === F) return rep(200, { ...mail, demande: 'D7' });
  return rep(404, { ok: false });
};

test('code JEPRIVATIZ : seul le site JEPRIVATIZ décide', async () => {
  const v = (x, mail = 'Paul@client.test') => JPZ.verifier(x, mail, { fetch: jpzFetch });
  assert.equal(await v('Réduction : OUI, 10 % JEPRIVATIZ'), null, 'sans code : rien');
  assert.deepEqual(await v('Code JEPRIVATIZ : JPZ-' + C.oui), { ok: true, remise: true, demande: 'D1', lieu: { nb: 0, refs: [], ville: '', cp: '', dept: '', chezNous: false } });
  assert.equal(appels.at(-1), 'https://jeprivatiz.fr/api/traiteur/code/' + C.oui);
  assert.equal((await v('JPZ-' + C.non)).remise, false);
  assert.match((await v('JPZ-' + 'f'.repeat(24))).raison, /inconnu/);
  assert.match((await v('JPZ-' + C.autre)).raison, /ne correspond pas/);
  assert.match((await v('JPZ-' + C.panne)).raison, /injoignable/);
});

test('10 % toujours fixes, hors livraison et hors personnel', () => {
  const lignes = [{ puCents: 1000, qte: 30 }, { puCents: 100, qte: 40, unite: 'km', livraison: true }, { puCents: 4000, qte: 4, personnel: true }, { type: 'titre' }];
  assert.deepEqual(JPZ.remise(lignes, horsRemise), { remiseCents: 3000, remisePct: 10, remiseMotif: 'Client JEPRIVATIZ' });
  assert.deepEqual(JPZ.remise([], horsRemise), {});
});

test('boîte mail : devis de la demande JEPRIVATIZ avec ou sans les 10 %, e-mail imité retenu', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-')), { createApp } = require('../server/index');
  const date = new Date(Date.now() + 90 * 86400e3).toISOString().slice(0, 10);
  let produit;
  const iaAsk = async p => (/Tu tries la boîte mail/.test(p)
    ? JSON.stringify({ categorie: 'devis', resume: 'Buffet', portail: '', aRepondre: true, client: { prenom: 'Paul', nom: 'Essai', email: 'paul@client.test' }, evenement: { type: 'Anniversaire', date, invites: 30 }, lieu: 'Maison / domaine, Hauts-de-Seine (réf. 217292700) ; Espace de réception, Meaux (réf. 249477100)', prestations: 'un buffet' })
    : JSON.stringify({ articles: [{ slug: produit.slug, qte: 30, demande: 'un buffet' }], introuvables: /AVEC-AUTRE/.test(p) ? ['Autre', 'Location de mobilier'] : /RACLETTE/.test(p) ? ['appareil à raclette'] : [] }));
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaAsk, jpzFetch, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; const t = await r.text(); try { return JSON.parse(t); } catch { return t; } };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    produit = (await app.locals.catalogue.get()).produits.find(p => p.statut !== 'masque' && p.prixCents > 0 && p.rubrique === 'cocktails-buffets');
    const cle = (await call('/api/admin/boite/reglages')).url.split('/').pop();
    const recevoir = async (id, code, plus = '') => {
      await call('/api/boite/recevoir/' + cle, { method: 'POST', body: { items: [{ MessageId: `<${id}@jeprivatiz.fr>`, From: { Name: 'JEPRIVATIZ', Address: 'contact@jeprivatiz.fr' }, ReplyTo: { Address: 'paul@client.test' }, To: [{ Address: 'ia.contact.magnolia@gmail.com' }], Subject: 'Demande traiteur ' + id, RawTextBody: `Demande traiteur JEPRIVATIZ\nE-mail : paul@client.test\nRéduction : OUI, 10 %\n${plus}${code ? 'Code JEPRIVATIZ : JPZ-' + code : ''}` }] } });
      const t0 = (await call('/api/admin/boite?seg=tous')).liste.find(x => x.sujet === 'Demande traiteur ' + id);
      for (let i = 0; i < 100; i++) { const t = await call('/api/admin/boite/' + t0.id); if (!t.enCours) return { r: t.ia.devis, d: await call('/api/admin/devis/' + t.ia.devis.devisId) }; await new Promise(z => setTimeout(z, 50)); }
      throw new Error('analyse trop longue');
    };
    const a = await recevoir('oui', C.oui);
    assert.equal(a.r.envoye, true, (a.r.raisons || []).join(' | ')); assert.equal(a.d.remisePct, 10); assert.equal(a.d.remiseMotif, 'Client JEPRIVATIZ'); assert.match(a.d.intro, /réduction de 10 %/); assert.equal(a.d.canal, 'JEPRIVATIZ');
    const T = totaux(a.d); assert.ok(T.remiseCents > 0 && T.ttcCents === T.brutCents - T.remiseCents);
    const n = await recevoir('non', C.non); assert.equal(n.r.envoye, true, (n.r.raisons || []).join(' | ')); assert.ok(!n.d.remiseCents); assert.ok(!/réduction/.test(n.d.intro));
    const f = await recevoir('faux', 'f'.repeat(24)); assert.equal(f.r.envoye, false); assert.ok(!f.d.remiseCents); assert.match(f.r.raisons.join(), /code JEPRIVATIZ inconnu/);
    /* leur site ne répond pas : devis retenu, mais la demande compte bien dans « Je Privatise » */
    const p = await recevoir('panne', C.panne); assert.equal(p.r.envoye, false); assert.equal(p.d.canal, 'JEPRIVATIZ'); assert.ok(!p.d.remiseCents); assert.match(p.r.raisons.join(), /injoignable/);
    assert.ok((await call('/api/admin/sources')).sources.includes('JEPRIVATIZ'));
    /* identique à l'essai de Jean-Luc, D-2026-0454 : plusieurs lieux JEPRIVATIZ, aucun chez Magnolia → le devis part, livraison à confirmer */
    const l = await recevoir('lieux', L, 'Secteur : Hauts-de-Seine\nLieu : pas encore choisi, 3 lieux en vue chez JEPRIVATIZ\nOptions : AVEC-AUTRE\n');
    assert.equal(l.d.remisePct, 10); assert.equal(l.r.envoye, true, (l.r.raisons || []).join(' | ')); assert.ok(l.d.lignes.some(x => x.note && /Frais de livraison : à confirmer selon le lieu/.test(x.designation))); assert.ok(['« Autre »', 'Location de mobilier : '].every(t => l.d.lignes.some(x => x.note && x.designation.includes(t))));
    assert.deepEqual(JPZ.trier(['autre chose précise', 'Location de vaisselle dorée']).reste, ['autre chose précise', 'Location de vaisselle dorée']);
    assert.ok(!l.d.lignes.some(x => x.livraison || x.unite === 'km')); assert.ok(!l.d.evenement.lieu); assert.ok(!/Meaux|Hauts-de-Seine/.test(JSON.stringify([l.d.evenement, l.d.intro])));
    /* lieu Magnolia : pas de livraison, rien d'écrit au client, l'équipe le voit */
    const m = await recevoir('chez-nous', M); assert.equal(m.r.envoye, true, (m.r.raisons || []).join(' | ')); assert.ok(!m.d.lignes.some(x => /livraison/i.test(x.designation || ''))); assert.ok(!/chezNous|lieu Magnolia/.test(JSON.stringify(m.d)));
    /* « Plateau de fruits de mer » : notre plateau pour 2, un pour deux invités, à son prix, même page Plateaux repas masquée */
    { const st = app.locals.store, R = await st.get('rubriques/plateaux-repas'); await st.set('rubriques/plateaux-repas', { ...R, statut: 'masque' }); app.locals.catalogue.invalidate?.();
      const P = (await app.locals.catalogue.get()).bySlug.get('plateau-fruits-de-mer-pour-2'); assert.ok(P.prixCents > 0);
      const z = await recevoir('mer', F, 'Buffet souhaité : Plateau de fruits de mer\n'), ln = z.d.lignes.find(x => x.produit === P.slug);
      assert.equal(z.r.envoye, true, (z.r.raisons || []).join(' | ')); assert.equal(ln.qte, 15); assert.equal(ln.puCents, P.prixCents); }
    /* une vraie demande introuvable continue d'attendre une personne */
    const q = await recevoir('raclette', C.non, 'RACLETTE\n'); assert.equal(q.r.envoye, false); assert.match(q.r.raisons.join(), /raclette/);
    { let s = ''; for (let i = 0; i < 40 && !s.includes('à terminer pour'); i++) { await new Promise(z => setTimeout(z, 25)); s = JSON.stringify(await app.locals.store.list('_outbox')); } assert.ok(s.includes(`JEPRIVATIZ : devis ${q.d.numero} à terminer pour`), 'équipe prévenue'); assert.ok(!s.includes(`JEPRIVATIZ : devis ${a.d.numero} à terminer`)); }
    /* payée après coup : nouveau devis préparé avec les 10 %, une personne l'envoie à la place du premier */
    const b = await recevoir('encore', C.oui); assert.equal(b.r.envoye, false); assert.equal(b.d.remisePct, 10); assert.match(b.r.raisons.join(), new RegExp(a.d.numero + ' est déjà parti'));
  } finally { srv.close(); }
});

test('plateau de fruits de mer : seulement sur la ligne du choix, retenu si indisponible', () => {
  const p = { slug: 'plateau-fruits-de-mer-pour-2', prixCents: 9500, statut: 'masque', rubriqueMasquee: true }, m = x => new Map([[p.slug, { ...p, ...x }]]), v = () => ({ articles: [{ slug: 'huitres-pleine-mer', demande: 'Plateau de fruits de mer' }, { slug: 'couscous', demande: 'Couscous party' }], manquants: [] });
  const t = 'Buffet souhaité : Couscous party, Plateau de fruits de mer', a = JPZ.plateauMer(t, 49, m(), v());
  assert.deepEqual(a.articles.map(x => [x.slug, x.qte]), [['couscous', undefined], [p.slug, 25]]); assert.deepEqual(a.manquants, []);
  for (const x of [{ rupture: true }, { prixCents: null }, { rubriqueMasquee: false }]) assert.deepEqual(JPZ.plateauMer(t, 49, m(x), v()).manquants, ['Plateau de fruits de mer']);
  const n = v(); assert.equal(JPZ.plateauMer('Message : allergique, pas de plateau de fruits de mer', 49, m(), n).articles, n.articles);
});

test('origine : visite venue de jeprivatiz.fr', () => {
  const { provenance } = require('../server/sources');
  assert.equal(provenance({ referent: 'www.jeprivatiz.fr' }), 'JEPRIVATIZ');
  assert.equal(provenance({ utm_source: 'jeprivatiz' }), 'JEPRIVATIZ');
});
