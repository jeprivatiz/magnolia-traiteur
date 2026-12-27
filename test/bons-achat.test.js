'use strict';
/* Bons d'achat offerts (Jean-Luc, 2026-12-18) : montant, rubriques cochées, tout offert / livraison seule / %,
   pas de rendu de monnaie, durée, lettres types ; appliqué à la demande du site puis au devis, une seule fois. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const B = require('../server/bons-achat');
const { totaux, controleMarge } = require('../server/devis');

test('calcul : montant plafonné, livraison offerte seulement en « tout offert », pourcentage, rubriques cochées', () => {
  const prods = [{ slug: 'a', rubrique: 'cocktails', prixCents: 1000 }, { slug: 'b', rubrique: 'saveurs-du-monde', sous: 'buffet-antillais', prixCents: 2000 }];
  const c = { produits: prods, bySlug: new Map(prods.map(p => [p.slug, p])), rubriques: [{ slug: 'cocktails', nom: 'Cocktails' }, { slug: 'saveurs-du-monde', nom: 'Saveurs du monde', sous: [{ slug: 'buffet-antillais', nom: 'Buffet antillais' }] }] };
  const L = [{ slug: 'a', qte: 10, prixCents: 1000 }, { slug: 'b', qte: 10, prixCents: 2000 }];
  const base = { rubriques: [], specialites: [], montantCents: 20000 };
  assert.deepEqual(B.calculer({ ...base, mode: 'offert' }, L, c, {}, 3000), { assietteCents: 30000, produitsCents: 20000, livraisonCents: 0, totalCents: 20000 }, 'plafond : la différence est à payer');
  assert.equal(B.calculer({ ...base, mode: 'offert', montantCents: 50000 }, L, c, {}, 3000).totalCents, 33000, 'tout offert, livraison comprise');
  assert.equal(B.calculer({ ...base, mode: 'livraison', montantCents: 50000 }, L, c, {}, 3000).totalCents, 30000, 'livraison à payer');
  assert.equal(B.calculer({ ...base, mode: 'pct', pct: 40, montantCents: 0 }, L, c, {}, 3000).totalCents, 12000);
  assert.equal(B.calculer({ ...base, mode: 'offert', specialites: ['buffet-antillais'] }, L, c, {}, 0).assietteCents, 20000, 'seulement la spécialité cochée');
  assert.equal(B.calculer({ ...base, mode: 'offert', rubriques: ['cocktails'] }, L, c, {}, 0).totalCents, 10000, 'monnaie non rendue');
  assert.equal(B.codePropre('mag x7k2 pq9d'), 'MAG-X7K2-PQ9D');
  assert.match(B.nouveauCode(), /^MAG-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  const x = { ...base, mode: 'offert', message: B.LETTRES_TYPES[0].texte, evenement: 'mariage', dateEvenement: '2026-11-14', fin: '2027-12-18', beneficiaire: { prenom: 'Marie' } };
  assert.match(B.messageRendu(x), /votre mariage du 14 novembre 2026\..*valeur de 200 €, à utiliser jusqu’au 18 décembre 2027/s);
  assert.match(B.pageHtml(x, c, { etatBon: 'valable' }), /ne rend pas la monnaie/);
});

test('bon créé au back-office : page du bon, appliqué à la demande puis au devis, une seule fois', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' };
  const log = { log() {}, warn() {}, error() {}, info() {} };
  const { createApp } = require('../server/index');
  const app = await createApp({ env, noTimers: true, log });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => ({})) }; };
  const store = app.locals.store;
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const c = await app.locals.catalogue.get();
    const p = c.produits.find(x => x.prixCents > 0 && x.statut !== 'masque' && !x.aCompleter && !(x.groupes || []).length && x.rubrique !== 'personnel' && !(x.minCmd > 0) && !x.minCommandeSpeCents && !/plateau/i.test(x.unite || ''));
    const liste0 = (await call('/api/admin/bons')).j;
    assert.ok(liste0.lettres.length >= 2 && liste0.durees.length);
    assert.equal((await call('/api/admin/bons', { method: 'POST', body: { mode: 'offert', beneficiaire: { prenom: 'Zoé' } } })).status, 400, 'montant obligatoire');
    const cr = await call('/api/admin/bons', { method: 'POST', body: { mode: 'offert', montant: '5000', rubriques: [p.rubrique], dureeMois: 12, beneficiaire: { prenom: 'Zoé', nomFamille: 'Bon', email: 'zoe@example.test', tel: '06 11 22 33 44' }, lettre: 'merci', message: B.LETTRES_TYPES[0].texte, evenement: 'mariage' } });
    assert.equal(cr.status, 200, JSON.stringify(cr.j));
    const code = cr.j.bon.code;
    const env1 = await call('/api/admin/bons/' + cr.j.id + '/envoyer', { method: 'POST', body: {} });
    assert.equal(env1.status, 200);
    /* page du bon et vérification du code */
    const page = await (await fetch(base + '/bon/' + code)).text();
    assert.match(page, /5\s000 €/); assert.match(page, /ne rend pas la monnaie/); assert.match(page, /votre mariage/);
    const v = await call('/api/bons/' + code.toLowerCase());
    assert.equal(v.status, 200); assert.ok(v.j.bon.slugs.includes(p.slug));
    assert.equal((await call('/api/bons/MAG-AAAA-AAAA')).status, 404);
    /* demande avec le bon : tout offert (livraison comprise) */
    const qte = Math.max(10, p.min || 1, Math.ceil(30000 / p.prixCents));
    const d = await call('/api/demandes', { method: 'POST', body: { nom: 'Zoé BON', email: 'zoe@example.test', tel: '06 11 22 33 44', evenement: 'Anniversaire', date: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10), invites: qte, cp: '91140', ville: 'Villebon-sur-Yvette', km: 24, lignes: [{ slug: p.slug, qte }], bon: code } });
    assert.equal(d.status, 200, JSON.stringify(d.j));
    const dem = (await store.list('demandes')).map(x => x.data).find(x => x.bonAchat);
    assert.equal(dem.bonAchat.code, code);
    assert.ok(dem.promoMontants.some(m => m.bon));
    const dv = (await store.list('devis')).map(x => x.data).find(x => x.demandeId === dem.id);
    if (dv) {
      assert.ok(dv.lignes.some(l => l.bon && l.puCents < 0), 'ligne bon d’achat en négatif');
      assert.deepEqual(controleMarge(dv), [], 'le cadeau ne bloque pas le devis');
      if (totaux(dv).ttcCents <= 0) assert.match(await (await fetch(base + '/devis/' + dv.token)).text(), /Rien à régler/);
    }
    /* utilisé : plus valable */
    assert.equal((await call('/api/bons/' + code)).status, 410);
    const d2 = await call('/api/demandes', { method: 'POST', body: { nom: 'Zoé BON', email: 'zoe@example.test', tel: '06 11 22 33 44', evenement: 'Anniversaire', date: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10), invites: qte, cp: '91140', ville: 'Villebon-sur-Yvette', km: 24, lignes: [{ slug: p.slug, qte }], bon: code } });
    assert.equal(d2.status, 400);
    const l2 = (await call('/api/admin/bons')).j.bons[0];
    assert.equal(l2.infos.etat, 'utilise'); assert.equal(l2.utilise.demandeId, dem.id);
  } finally { srv.close(); }
});

test('lettre rédigée par l’IA d’après des idées en vrac : repères gardés, rien d’enregistré ni d’envoyé', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-')), prompts = [];
  let rep = { lettre: 'Bonjour Marie,\n\nMerci pour votre {evenement}{date_evenement}.\n\nVoici un bon de {montant}, à utiliser jusqu’au {fin}.' };
  const log = { log() {}, warn() {}, error() {}, info() {} };
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log, iaAsk: async p => { prompts.push(p); return JSON.stringify(rep); } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, body) => { const r = await fetch(base + u, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => ({})) }; };
  try {
    const b = { mode: 'offert', montant: '200', fin: '2099-12-18', evenement: 'mariage', dateEvenement: '2026-11-14', beneficiaire: { prenom: 'Marie' }, idees: 'merci mariage, désolés du retard' };
    assert.equal((await call('/api/admin/bons/lettre-ia', b)).status, 401, 'réservé au back-office');
    await call('/api/auth/login', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' });
    assert.equal((await call('/api/admin/bons/lettre-ia', { ...b, idees: ' ' })).status, 400);
    const r = await call('/api/admin/bons/lettre-ia', b);
    assert.equal(r.status, 200, JSON.stringify(r.j));
    assert.match(r.j.lettre, /^Merci pour votre \{evenement\}/, 'le « Bonjour » est ajouté par l’e-mail');
    assert.match(prompts.at(-1), /désolés du retard/); assert.match(prompts.at(-1), /200 €/);
    assert.equal((await call('/api/admin/bons')).j.bons.length, 0, 'rien d’enregistré');
    rep = { lettre: 'Une lettre avec un repère inconnu {nom_du_chien}, qui ne serait jamais rempli.' };
    assert.equal((await call('/api/admin/bons/lettre-ia', b)).status, 502);
    const cr = await call('/api/admin/bons', { ...b, message: r.j.lettre });
    assert.equal(cr.j.bon.idees, b.idees, 'idées gardées avec le bon');
    const page = await (await fetch(base + '/bon/' + cr.j.bon.code)).text();
    assert.match(page, /votre mariage du 14 novembre 2026/); assert.doesNotMatch(page, /désolés du retard/, 'les idées ne sont jamais montrées au client');
  } finally { srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('rubriques classées par marge : manquants, estimés, calculés et ventes à perte signalés', () => {
  const { classer } = require('../server/marges-rubriques');
  const p = (slug, rubrique, prix, cout, plus = {}) => ({ id: slug, slug, titre: slug, rubrique, prixCents: prix, coutCents: cout, ...plus });
  const prods = [
    p('a1', 'a', 1000, 700), p('a2', 'a', 1000, 600), p('a3', 'a', 1000, 1200),
    p('b1', 'b', 1000, 400), p('b2', 'b', 1000, 500), p('b3', 'b', 1000, 10, { statut: 'masque' }),
    p('c1', 'c', 1000, 100, { sous: 's1' }), p('c2', 'c', 1000, null, { sous: 's1' }), p('c3', 'c', 1000, null, { sous: 's1' }),
    ...Array.from({ length: 10 }, (_, i) => p('d' + i, 'd', 1000 + i * 100, Math.round((1000 + i * 100) * 0.8), { sous: 's2' })),
  ];
  const r = classer([{ slug: 'a', nom: 'A' }, { slug: 'c', nom: 'C', sous: [{ slug: 's1', nom: 'S1' }] }, { slug: 'b', nom: 'B' }, { slug: 'd', nom: 'D', sous: [{ slug: 's2', nom: 'S2' }] }, { slug: 'l', nom: 'Lieux' }], prods, new Set(['b1']));
  assert.deepEqual(r.rubriques.map(x => x.slug), ['b', 'a', 'd', 'c', 'l'], 'meilleure marge d’abord ; peu fiable ou inconnue à la fin');
  const m = Object.fromEntries(r.rubriques.map(x => [x.slug, x.marge]));
  assert.equal(m.b.pct, 55); assert.equal(m.b.estimes, 1);
  assert.equal(m.a.pct, 35); assert.deepEqual(m.a.perte, ['a3']);
  assert.equal(m.c.fiable, false); assert.equal(m.c.sansAchat, 2);
  assert.equal(m.d.calcules, 10);
  assert.deepEqual(r.meilleures.map(x => x.nom), ['B', 'A', 'S2']);
});

test('la lettre, l’e-mail et la page correspondent toujours au bon : rubriques et livraison', async () => {
  const c = { rubriques: [{ slug: 'boissons', nom: 'La cave de Magnolia' }, { slug: 'saveurs-du-monde', nom: 'Saveurs du monde' }] };
  const vieille = 'Merci pour ce repas. Voici ce bon d’achat, utilisable sur toute notre carte jusqu’au {fin}. Vous n’aurez rien à régler, livraison comprise.';
  const bon = o => ({ code: 'MAG-TEST-TEST', ...B.normaliser({ mode: 'livraison', montant: '50', fin: '2027-12-27', rubriques: ['boissons', 'saveurs-du-monde'], beneficiaire: { prenom: 'Liam', email: 'l@example.test' }, message: vieille, ...o }) });
  assert.equal(B.ecarts(bon(), c).length, 2, 'rubriques et livraison signalées');
  assert.deepEqual(B.ecarts(bon({ mode: 'offert', rubriques: [] }), c), [], 'la même lettre est juste sur un bon tout offert');
  assert.equal(B.ecarts(bon({ mode: 'offert', rubriques: [], message: 'Un bon de 50 €, la livraison reste à votre charge.' }), c).length, 1);
  assert.equal(B.ecarts(bon({ message: 'Un bon d’une valeur de 80 €, valable jusqu’au 1er janvier 2027.' }), c).length, 2, 'montant et date');
  for (const l of B.LETTRES_TYPES) assert.deepEqual(B.ecarts(bon({ message: l.texte }), c), [], l.nom);
  const bonne = 'Merci pour ce repas. Voici ce bon de {montant}, utilisable {sur_quoi} ({livraison}) jusqu’au {fin}.';
  assert.equal(B.lettreValide(vieille), '', 'l’IA ne peut plus écrire ces phrases en toutes lettres'); assert.equal(B.lettreValide(bonne), bonne);
  const dit = x => [B.emailHtml(x, c, { lien: '#' }), B.pageHtml(x, c, { etatBon: 'valable' })];
  for (const h of dit(bon({ message: bonne }))) { assert.match(h, /utilisable sur La cave de Magnolia et Saveurs du monde \(livraison à payer\)/); assert.match(h, /<b>Livraison à payer<\/b>/); assert.doesNotMatch(h, /livraison offerte|toute la carte/i); }
  for (const h of dit(bon({ message: bonne, mode: 'offert', rubriques: [] }))) { assert.match(h, /utilisable sur toute la carte \(livraison offerte\)/); assert.match(h, /<b>Livraison offerte<\/b>/); assert.doesNotMatch(h, /livraison à payer/i); }

  assert.equal(B.libellePortee({ rubriques: ['saveurs-du-monde'], specialites: ['x'] }, { rubriques: [{ slug: 'saveurs-du-monde', nom: 'Saveurs du monde', sous: [{ slug: 'x', nom: 'X' }] }] }), 'sur Saveurs du monde');

  /* ligne « Corbeille de fruits frais » : seulement les corbeilles, quelle que soit leur rubrique */
  const corb = bon({ rubriques: [], specialites: ['corbeilles-fruits-frais'], message: bonne });
  assert.ok(B.concerne(corb, { titre: 'Corbeille exotique', rubrique: 'saveurs-du-monde' })); assert.ok(B.concerne(corb, { titre: 'Corbeille Love', rubrique: 'douceurs' }));
  assert.ok(!B.concerne(corb, { titre: 'Brownie', rubrique: 'douceurs' })); assert.ok(!B.concerne(corb, { titre: 'Corbeille de pain', rubrique: 'douceurs' }));
  for (const h of dit(corb)) assert.match(h, /utilisable sur les corbeilles de fruits frais/);
  assert.match(B.pageHtml(corb, c, { etatBon: 'valable' }), /href="\/boutique\?q=corbeille&amp;bon=MAG-TEST-TEST"/);

  /* envoi bloqué, sans créer de bon ; correction par l'IA */
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-')), prompts = [], log = { log() {}, warn() {}, error() {}, info() {} };
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log, iaAsk: async p => { prompts.push(p); return JSON.stringify({ lettre: prompts.length === 1 ? vieille : bonne }); } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, body) => { const r = await fetch(base + u, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => ({})) }; };
  try {
    await call('/api/auth/login', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' });
    const b = { mode: 'livraison', montant: '50', fin: '2099-12-27', rubriques: ['boissons'], beneficiaire: { prenom: 'Liam', email: 'l@example.test' }, message: vieille };
    assert.equal((await call('/api/admin/bons', { ...b, envoi: true })).status, 400);
    assert.equal((await call('/api/admin/bons')).j.bons.length, 0);
    const g = await call('/api/admin/bons', b); assert.equal(g.status, 200, 'enregistrer sans envoyer reste possible');
    assert.equal((await call('/api/admin/bons/' + g.j.id + '/envoyer', {})).status, 400);
    const r = await call('/api/admin/bons/lettre-ia', { ...b, corriger: true });
    assert.equal(r.j.lettre, bonne); assert.equal(prompts.length, 2, 'deuxième essai après une lettre refusée'); assert.match(prompts[0], /Lettre actuelle, à corriger/);
    assert.equal((await call('/api/admin/bons', { ...b, id: g.j.id, message: r.j.lettre, envoi: true })).status, 200);
    assert.equal((await call('/api/admin/bons/' + g.j.id + '/envoyer', {})).status, 200);
  } finally { srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test('lien du bon : tout droit sur la page des produits offerts, les autres en un clic', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-')), log = { log() {}, warn() {}, error() {}, info() {} };
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, body) => { const r = await fetch(base + u, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => ({})) }; };
  const va = async code => (await fetch(`${base}/bon/${code}/choisir`, { redirect: 'manual' })).headers.get('location');
  try {
    await call('/api/auth/login', { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' });
    const b = { mode: 'livraison', montant: '50', fin: '2099-12-27', beneficiaire: { prenom: 'Tara', email: 't@example.test' }, message: '' };
    const creer = async plus => (await call('/api/admin/bons', { ...b, ...plus })).j;
    const envoi = async plus => (await call('/api/admin/bons/apercu-envoi', { ...b, ...plus })).j;
    /* paëlla + coffrets à partager : arrivée sur les coffrets, la paëlla à un clic */
    const deux = { rubriques: ['coffrets-plateaux'], specialites: ['paella-party'] }, g = await creer(deux), code = g.bon.code;
    assert.equal(await va(code), '/coffrets-plateaux?bon=' + code);
    const { bon } = (await call('/api/bons/' + code)).j;
    assert.deepEqual(bon.pages.map(p => p.lien), ['/coffrets-plateaux', '/saveurs-du-monde/paella-party']);
    for (const p of bon.pages) assert.equal((await fetch(base + p.lien + '?bon=' + code, { redirect: 'manual' })).status, 200, p.lien);
    const e = await envoi(deux);
    assert.match(e.email, /\/bon\/MAG-XXXX-XXXX\/choisir"/); assert.match(e.sms, /\/choisir$/);
    assert.match(e.page, /Où voulez-vous choisir/);
    assert.equal((await call('/api/admin/bons/apercu', { ...b, ...deux })).j.arrivee.length, 2);
    /* le lien déjà envoyé suit le bon corrigé */
    await creer({ id: g.id, rubriques: [], specialites: ['corbeilles-fruits-frais'] });
    assert.equal(await va(code), '/boutique?q=corbeille&bon=' + code);
    /* champagne André Diligent : les trois formats, arrivée sur la fiche */
    await creer({ id: g.id, rubriques: [], specialites: ['champagne-andre-diligent'] });
    assert.equal(await va(code), '/boissons/champagne-andre-diligent?bon=' + code);
    assert.deepEqual((await call('/api/bons/' + code)).j.bon.slugs.sort(), ['champagne-andre-diligent', 'jeroboam-champagne-andre-diligent', 'magnum-champagne-andre-diligent']);
    assert.equal((await call('/api/admin/bons')).j.familles.find(f => f.slug === 'champagne-andre-diligent').nb, 3);
    /* une seule bouteille avec le bon : pas de minimum ; sans bon, ou bon qui ne sert pas : 300 € */
    const dem = (slug, plus) => call('/api/demandes', { nom: 'Tara ESSAI', email: 't@example.test', tel: '06 11 22 33 44', evenement: 'Anniversaire', date: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10), invites: 2, cp: '91140', ville: 'Villebon-sur-Yvette', km: 10, lignes: [{ slug, qte: 1 }], ...plus });
    assert.match((await dem('champagne-andre-diligent')).j.error, /300 €/);
    const pas = await dem('corbeille-love', { bon: code }); assert.equal(pas.j.minimum, true, JSON.stringify(pas.j));
    const une = await dem('champagne-andre-diligent', { bon: code }); assert.equal(une.status, 200, JSON.stringify(une.j));
    await call(`/api/admin/bons/${g.id}/statut`, { statut: 'actif' });
    /* bon annulé : sa page l'explique ; bon sur tout le site : page du bon, comme avant */
    await call(`/api/admin/bons/${g.id}/statut`, { statut: 'annule' });
    assert.equal(await va(code), '/bon/' + code);
    assert.doesNotMatch((await envoi({})).email, /\/choisir/);
  } finally { srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
