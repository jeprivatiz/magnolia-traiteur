'use strict';
/* 💳 Paiement en plusieurs fois sans frais (Klarna) proposé en promotion avec une relance (Jean-Luc, 2026-12-18) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const P4 = require('../server/paiement-4fois');

const H = 36e5, J = 864e5;
const iso = t => new Date(t).toISOString();
const NOW = Date.parse('2026-12-17T10:00:00Z');

test('réglages : en marche par défaut, montant minimum', () => {
  assert.deepEqual(P4.conf({}), { actif: true, minCents: null });
  assert.deepEqual(P4.nettoyer({ actif: 'non', minEuros: '300' }), { actif: false, minCents: 30000 });
  assert.deepEqual(P4.nettoyer({ actif: 'oui', minEuros: '' }), { actif: true, minCents: null });
});

test('pourDevis : particulier, 1 € à 4 500 €, Stripe + Klarna, jamais une commande directe', () => {
  const PC = require('../server/paiement-carte');
  PC.configurer({ cle: 'sk_test_x', site: 'https://m.test' });
  P4.regler({});
  const d = { statut: 'envoye' }, cl = { nom: 'Marie DUPONT' };
  assert.equal(P4.pourDevis(d, { cl, ttcCents: 120000 }).ok, true);
  assert.equal(P4.pourDevis({ statut: 'accepte' }, { cl, ttcCents: 120000 }).ok, true);
  assert.match(P4.pourDevis({ statut: 'brouillon' }, { cl, ttcCents: 120000 }).raison, /ni envoyé/);
  assert.match(P4.pourDevis(d, { cl: { ...cl, societe: 'ACME' }, ttcCents: 120000 }).raison, /entreprise/);
  assert.match(P4.pourDevis(d, { cl, ttcCents: 450001 }).raison, /4 500/);
  assert.match(P4.pourDevis({ ...d, commandeDirecte: {} }, { cl, ttcCents: 5000 }).raison, /directe/);
  P4.regler({ quatreFois: { minCents: 200000 } });
  assert.match(P4.pourDevis(d, { cl, ttcCents: 120000 }).raison, /minimum/);
  P4.regler({ quatreFois: { actif: false } });
  assert.equal(P4.site('fiche'), '', 'caché');
  P4.regler({});
  assert.match(P4.site('fiche'), /3 ou 4 fois sans frais/);
  PC.configurer({});
  assert.equal(P4.site('fiche'), '', 'sans Stripe : rien');
});

async function demarrer() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-p4-'));
  const mails = [];
  const brevo = { live: false, async sendEmail(o) { mails.push(o); return { test: true }; }, async sendSms() { return { test: true }; } };
  delete require.cache[require.resolve('../server/index')];
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '', STRIPE_SECRET_KEY: 'sk_test_magnolia123', SITE_URL: 'https://magnolia.test' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body, redirect = 'follow' } = {}) => {
    const r = await fetch(base + u, { method, redirect, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, j, loc: r.headers.get('location') };
  };
  assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
  return { app, srv, call, mails, store: app.locals.store };
}

function stripeFaux(sessions, dispo = () => true) {
  const vrai = globalThis.fetch;
  globalThis.fetch = async (u, o = {}) => {
    const url = String(u);
    if (!url.startsWith('https://api.stripe.com/')) return vrai(u, o);
    if (url.includes('payment_method_configurations')) return new Response(JSON.stringify({ data: [{ id: 'pmc_1', active: true, is_default: true, klarna: { available: dispo() } }] }), { status: 200 });
    if (o.method === 'POST') {
      const p = new URLSearchParams(o.body), id = 'cs_test_k' + (Object.keys(sessions).length + 1);
      sessions[id] = { id, payment_status: 'paid', amount_total: +p.get('line_items[0][price_data][unit_amount]'), payment_intent: 'pi_k', pmt: p.get('payment_method_types[0]'), metadata: { type: p.get('metadata[type]'), id: p.get('metadata[id]'), numero: p.get('metadata[numero]'), mode: p.get('metadata[mode]') || undefined } };
      return new Response(JSON.stringify({ ...sessions[id], url: 'https://checkout.stripe.com/c/pay/' + id }), { status: 200 });
    }
    const id = url.split('/').pop(); return new Response(JSON.stringify(sessions[id] || {}), { status: sessions[id] ? 200 : 404 });
  };
  return () => { globalThis.fetch = vrai; };
}
const sha = t => require('crypto').createHash('sha256').update(t).digest('hex');

test('partout : site, devis des particuliers, paiement Klarna de la totalité', async () => {
  const sessions = {}, remettre = stripeFaux(sessions);
  const { srv, call, store, app } = await demarrer();
  try {
    await new Promise(r => setTimeout(r, 50)); /* lecture de l'état Klarna au démarrage */
    const g = (await call('/api/admin/relances-devis-auto')).j;
    assert.equal(g.quatreFois.actif, true, 'en marche après la reprise'); assert.equal(g.klarna, true);
    assert.equal(g.offre.type, 'magnum', 'dernière offre = magnum'); assert.equal(g.offre.dureeH, 72);
    /* site */
    const acc = (await call('/')).j;
    assert.match(acc, /class="hero-4x"/); assert.match(acc, /top-bar-4x/);
    const p = (await store.list('produits')).map(x => x.data).find(x => x && x.slug && x.prixCents > 0 && x.rubrique === 'cocktails-buffets' && x.statut !== 'masque');
    if (p) assert.match((await call('/produit/' + p.slug)).j + (await call('/' + p.slug)).j, /fiche-4x/);
    assert.doesNotMatch((await call('/entreprises')).j, /top-bar-4x/, 'pas pour les entreprises');
    /* devis */
    const now = Date.now(), iso2 = t => new Date(t).toISOString();
    const d = { id: 'd1', numero: 'D-2026-901', token: 'tok4x', statut: 'envoye', clientId: 'c1', createdAt: iso2(now), envoyeLe: iso2(now), envois: [{ at: iso2(now) }], evenement: { date: iso2(now + 30 * J).slice(0, 10) }, lignes: [{ designation: 'Colombo de poulet', qte: 60, unite: 'portion', puCents: 2000, tva: 10 }] };
    await store.set('clients/c1', { id: 'c1', nom: 'Marie DUPONT', email: 'marie@example.test' });
    await store.set('clients/c2', { id: 'c2', nom: 'Paul MARTIN', email: 'paul@example.test', societe: 'ACME' });
    await store.set('devis/d1', d); await store.set('devis/d2', { ...d, id: 'd2', numero: 'D-2026-902', token: 'tok4y', clientId: 'c2' });
    await store.set('_devistoken/' + sha('tok4x'), { id: 'd1' }); await store.set('_devistoken/' + sha('tok4y'), { id: 'd2' });
    let page = (await call('/devis/tok4x')).j;
    assert.match(page, /Payez en 3 ou 4 fois sans frais/); assert.doesNotMatch(page, /mode=klarna/);
    assert.doesNotMatch((await call('/devis/tok4y')).j, /class="p4x"/, 'entreprise : rien');
    assert.equal((await call('/api/devis/tok4x/accepter', { method: 'POST', body: { nom: 'Marie Dupont', adresse: '12 rue de la Paix', cp: '91140', ville: 'Villebon-sur-Yvette' } })).status, 200);
    page = (await call('/devis/tok4x')).j;
    assert.match(page, /href="\/payer\/devis\/tok4x\?mode=klarna"/);
    const go = await call('/payer/devis/tok4x?mode=klarna', { redirect: 'manual' });
    assert.equal(go.status, 303);
    const s = Object.values(sessions)[0];
    assert.equal(s.pmt, 'klarna'); assert.equal(s.amount_total, 120000, 'la totalité'); assert.equal(s.metadata.mode, 'klarna');
    await call('/api/devis/tok4y/accepter', { method: 'POST', body: { nom: 'Paul Martin', adresse: '12 rue de la Paix', cp: '91140', ville: 'Villebon-sur-Yvette' } });
    await call('/payer/devis/tok4y?mode=klarna', { redirect: 'manual' });
    const s2 = Object.values(sessions)[1];
    assert.equal(s2.pmt, null, 'entreprise : carte'); assert.equal(s2.amount_total, 60000, 'acompte 50 %');
    await call('/payer/retour?session_id=' + s.id, { redirect: 'manual' });
    const f = (await call('/api/admin/factures')).j.filter(x => x.devisId === 'd1');
    assert.equal(f[0].reglements[0].montantCents, 120000); assert.match(f[0].reglements[0].note || '', /Klarna/);
    assert.doesNotMatch((await call('/devis/tok4x')).j, /mode=klarna/, 'tout réglé');
    void app;
  } finally { srv.close(); remettre(); }
});

test('dernière relance : magnum André Diligent offert avec sa photo, retiré à la fin de l’offre', async () => {
  const remettre = stripeFaux({});
  const { app, srv, mails, store } = await demarrer();
  try {
    const now = Date.now(), iso2 = t => new Date(t).toISOString();
    const rel = [1, 2].map(i => ({ at: iso2(now - (i === 1 ? 6 : 3.5) * J), modele: 'Relance ' + i, auto: true, par: 'IA' }));
    const d = { id: 'd1', numero: 'D-1', token: 't1', statut: 'envoye', clientId: 'c1', demandeId: 'm1', createdAt: iso2(now - 8 * J), updatedAt: iso2(now - 3 * J), envoyeLe: iso2(now - 8 * J), envois: [{ at: iso2(now - 8 * J) }], relances: rel, evenement: { date: iso2(now + 20 * J).slice(0, 10) }, lignes: [{ designation: 'x', qte: 10, puCents: 2000, tva: 10 }] };
    await store.set('clients/c1', { id: 'c1', nom: 'Marie DUPONT', email: 'marie@example.test' });
    await store.set('demandes/m1', { id: 'm1', statut: 'relance', historique: [] });
    await store.set('devis/d1', d);
    const r = await app.locals.tourRelancesDevis(now, { forcer: true });
    assert.equal(r.envoyees, 1); assert.equal(r.liste[0].magnum, true);
    const m = mails.at(-1);
    assert.match(m.subject, /magnum de champagne offert (pendant|si vous signez sous) 72 h/);
    assert.match(m.text, /magnum de champagne André Diligent/);
    assert.match(m.html, /<img src="[^"]*(andre-diligent|magnum)[^"]*"/i, 'photo dans l’e-mail');
    assert.doesNotMatch(m.text, /Klarna/, 'plus de 4 fois dans les relances');
    const d2 = await store.get('devis/d1');
    assert.equal(d2.lignes.filter(l => l.derniereOffre && l.cadeau).length, 1);
    assert.equal(d2.offreDerniere.magnum, true);
    assert.equal((await store.get('demandes/m1')).statut, 'relance', 'pas encore « Refusé »');
    await app.locals.tourRelancesDevis(now + 73 * H, { forcer: true });
    assert.equal((await store.get('devis/d1')).lignes.filter(l => l.derniereOffre).length, 0, 'magnum retiré');
    assert.equal((await store.get('demandes/m1')).statut, 'refuse');
  } finally { srv.close(); remettre(); }
});

test('relance 3 envoyée à la main : magnum offert comme l’automatique, une seule fois (Jean-Luc, 2026-12-25)', async () => {
  const remettre = stripeFaux({});
  const { app, srv, call, mails, store } = await demarrer();
  try {
    const now = Date.now(), iso2 = t => new Date(t).toISOString();
    const rel = [1, 2].map(i => ({ at: iso2(now - (i === 1 ? 6 : 3.5) * J), modele: 'Relance ' + i, auto: true, par: 'IA' }));
    const d = { id: 'd1', numero: 'D-1', token: 't1', statut: 'envoye', clientId: 'c1', demandeId: 'm1', createdAt: iso2(now - 8 * J), envoyeLe: iso2(now - 8 * J), envois: [{ at: iso2(now - 8 * J) }], relances: rel, evenement: { type: 'Mariage', date: iso2(now + 20 * J).slice(0, 10) }, lignes: [{ designation: 'x', qte: 10, puCents: 2000, tva: 10 }] };
    await store.set('clients/c1', { id: 'c1', nom: 'Edith DAN', email: 'edith@example.test' });
    await store.set('demandes/m1', { id: 'm1', statut: 'relance', clientId: 'c1', contact: { nom: 'Edith DAN' }, historique: [] });
    await store.set('devis/d1', d);
    /* la fenêtre arrive avec le magnum déjà dans le texte */
    const g = (await call('/api/admin/actions/relance-modeles-demande/m1')).j;
    const m3 = g.modeles.find(x => x.id === 'relance-derniere');
    assert.ok(m3.offre?.jusqua, 'offre annoncée'); assert.equal(g.offreFaite, null);
    assert.match(m3.texte, /Avant de classer votre dossier, une dernière attention/);
    assert.match(m3.sujet, /un magnum de champagne offert si vous signez sous 72 h/);
    assert.equal(g.modeles.find(x => x.id === 'relance-j3').offre, undefined, 'seulement la relance 3');
    /* aperçu = vrai e-mail, photo comprise, rien d'enregistré */
    const ap = (await call('/api/admin/actions/relancer-demande/m1', { method: 'POST', body: { modele: 'relance-derniere', sujet: m3.sujet, texte: m3.texte, offreJusqua: m3.offre.jusqua, apercu: true } })).j;
    assert.match(ap.html, /<img src="[^"]*(andre-diligent|magnum)[^"]*"/i);
    assert.equal((await store.get('devis/d1')).offreDerniere, undefined);
    /* envoi : ligne cadeau, fin de l'offre = celle vue dans la fenêtre, pas « Refusé » tout de suite */
    const r = (await call('/api/admin/actions/relancer-demande/m1', { method: 'POST', body: { modele: 'relance-derniere', sujet: m3.sujet, texte: m3.texte, offreJusqua: m3.offre.jusqua } })).j;
    assert.ok(r.magnum); assert.notEqual(r.refuse, true);
    const d2 = await store.get('devis/d1');
    assert.equal(d2.lignes.filter(l => l.derniereOffre && l.cadeau).length, 1);
    assert.equal(d2.offreDerniere.jusqua, m3.offre.jusqua); assert.ok(d2.offreDerniere.main, 'qui l’a offert');
    assert.match(d2.relances.at(-1).modele, /magnum offert/);
    assert.match(mails.at(-1).html, /<img src="[^"]*(andre-diligent|magnum)/i);
    assert.equal((await store.get('demandes/m1')).statut, 'relance');
    /* texte effacé par le commercial : le magnum est remis par le serveur */
    await store.set('devis/d3', { ...d, id: 'd3', numero: 'D-3', clientId: 'c3', demandeId: 'm3' });
    await store.set('clients/c3', { id: 'c3', nom: 'Paul MARTIN', email: 'paul@example.test' });
    assert.equal((await call('/api/admin/actions/relancer/d3', { method: 'POST', body: { modele: 'relance-derniere' } })).status, 200);
    assert.match(mails.at(-1).text, /magnum de champagne André Diligent/); assert.match(mails.at(-1).subject, /magnum/);
    /* déjà offert : la fenêtre le dit et n'en propose pas un second */
    const g2 = (await call('/api/admin/actions/relance-modeles-demande/m1')).j;
    assert.equal(g2.offreFaite.numero, 'D-1'); assert.equal(g2.modeles.find(x => x.id === 'relance-derniere').offre, undefined);
    /* fin des 72 h sans signature : magnum retiré, « Refusé » */
    await app.locals.tourRelancesDevis(now + 73 * H, { forcer: true });
    assert.equal((await store.get('devis/d1')).lignes.filter(l => l.derniereOffre).length, 0);
    assert.equal((await store.get('demandes/m1')).statut, 'refuse');
  } finally { srv.close(); remettre(); }
});
