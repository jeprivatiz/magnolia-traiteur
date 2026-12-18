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

test('réglages : nettoyés, coupés par défaut, relance 2 par défaut', () => {
  assert.deepEqual(P4.conf({}), { actif: false, etape: 2, dureeH: null, minCents: null });
  assert.deepEqual(P4.nettoyer({ actif: 'oui', etape: '3', dureeH: '72', minEuros: '300' }), { actif: true, etape: 3, dureeH: 72, minCents: 30000 });
  assert.equal(P4.nettoyer({ actif: 'non', etape: '9', dureeH: '' }).etape, 2);
});

test('aProposer : seulement la relance choisie, particulier, 1 € à 4 500 €, Stripe + Klarna', () => {
  const conf = { quatreFois: { actif: true, etape: 2, dureeH: 72 } };
  const d = { statut: 'envoye' }, cl = { nom: 'Marie DUPONT', email: 'm@x.fr' };
  const o = { cl, conf, etape: 1, ttcCents: 120000, stripe: true, klarna: true };
  assert.equal(P4.aProposer(d, o).ok, true);
  assert.match(P4.aProposer(d, { ...o, etape: 0 }).raison, /relance choisie/);
  assert.match(P4.aProposer(d, { ...o, conf: { quatreFois: { ...conf.quatreFois, actif: false } } }).raison, /coupé/);
  assert.match(P4.aProposer(d, { ...o, stripe: false }).raison, /Stripe/);
  assert.match(P4.aProposer(d, { ...o, klarna: false }).raison, /Klarna/);
  assert.equal(P4.aProposer(d, { ...o, klarna: null }).ok, true, 'Klarna inconnu (clé restreinte) : on propose');
  assert.match(P4.aProposer(d, { ...o, cl: { ...cl, societe: 'ACME' } }).raison, /entreprise/);
  assert.match(P4.aProposer(d, { ...o, cl: { ...cl, entrepriseId: 'e1' } }).raison, /entreprise/);
  assert.match(P4.aProposer(d, { ...o, ttcCents: 450001 }).raison, /4 500/);
  assert.match(P4.aProposer(d, { ...o, conf: { quatreFois: { ...conf.quatreFois, minCents: 200000 } } }).raison, /minimum/);
  assert.match(P4.aProposer({ ...d, offre4x: { at: 'x' } }, o).raison, /déjà/);
});

test('valable : pendant l’offre, ou signé pendant l’offre', () => {
  const offre4x = { at: iso(NOW - H), jusqua: iso(NOW + 10 * H) };
  assert.equal(P4.valable({ statut: 'envoye', offre4x }, NOW), true);
  assert.equal(P4.valable({ statut: 'envoye', offre4x }, NOW + 11 * H), false, 'offre finie');
  assert.equal(P4.valable({ statut: 'accepte', offre4x, signature: { at: iso(NOW + 2 * H) } }, NOW + 50 * H), true, 'signé à temps : bouton gardé');
  assert.equal(P4.valable({ statut: 'accepte', offre4x, signature: { at: iso(NOW + 20 * H) } }, NOW + 50 * H), false, 'signé trop tard');
  assert.equal(P4.valable({ statut: 'envoye' }, NOW), false, 'jamais sans offre');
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

test('tour + page devis + paiement Klarna : de la relance au règlement', async () => {
  const vrai = globalThis.fetch, sessions = {};
  let klarnaDispo = true;
  globalThis.fetch = async (u, o = {}) => {
    const url = String(u);
    if (!url.startsWith('https://api.stripe.com/')) return vrai(u, o);
    if (url.includes('payment_method_configurations')) return new Response(JSON.stringify({ data: [{ id: 'pmc_1', active: true, is_default: true, klarna: { available: klarnaDispo } }] }), { status: 200 });
    if (o.method === 'POST') {
      const p = new URLSearchParams(o.body), id = 'cs_test_k' + (Object.keys(sessions).length + 1);
      sessions[id] = { id, payment_status: 'paid', amount_total: +p.get('line_items[0][price_data][unit_amount]'), payment_intent: 'pi_k', pmt: p.get('payment_method_types[0]'), metadata: { type: p.get('metadata[type]'), id: p.get('metadata[id]'), numero: p.get('metadata[numero]'), mode: p.get('metadata[mode]') || undefined } };
      return new Response(JSON.stringify({ ...sessions[id], url: 'https://checkout.stripe.com/c/pay/' + id }), { status: 200 });
    }
    const id = url.split('/').pop(); return new Response(JSON.stringify(sessions[id] || {}), { status: sessions[id] ? 200 : 404 });
  };
  const { app, srv, call, mails, store } = await demarrer();
  try {
    /* réglage : refusé sans durée, puis en marche sur la Relance 2 */
    assert.equal((await call('/api/admin/relances-devis-auto', { method: 'PUT', body: { quatreFois: { actif: 'oui', etape: '2', dureeH: '' } } })).status, 400);
    assert.equal((await call('/api/admin/relances-devis-auto', { method: 'PUT', body: { quatreFois: { actif: 'oui', etape: '2', dureeH: '72' } } })).status, 200);
    const g = (await call('/api/admin/relances-devis-auto')).j;
    assert.equal(g.quatreFois.actif, true); assert.equal(g.stripe, true); assert.equal(g.klarna, true);

    const now = Date.now();
    const r1 = { at: iso(now - 3 * J), modele: 'Relance 1', auto: true, par: 'IA' };
    const d = { id: 'd1', numero: 'D-2026-901', token: 'tok4x', statut: 'envoye', clientId: 'c1', demandeId: 'm1', createdAt: iso(now - 6 * J), updatedAt: r1.at, envoyeLe: iso(now - 6 * J), envois: [{ at: iso(now - 6 * J) }], relances: [r1],
      evenement: { date: iso(now + 30 * J).slice(0, 10), type: 'Anniversaire' }, lignes: [{ designation: 'Colombo de poulet', qte: 60, unite: 'portion', puCents: 2000, tva: 10 }] };
    await store.set('clients/c1', { id: 'c1', nom: 'Marie DUPONT', email: 'marie@example.test' });
    await store.set('demandes/m1', { id: 'm1', statut: 'relance', historique: [] });
    await store.set('devis/d1', d);
    /* entreprise : pas d'offre */
    await store.set('clients/c2', { id: 'c2', nom: 'Paul MARTIN', email: 'paul@example.test', societe: 'ACME' });
    await store.set('demandes/m2', { id: 'm2', statut: 'relance', historique: [] });
    await store.set('devis/d2', { ...d, id: 'd2', numero: 'D-2026-902', token: 'tok4y', clientId: 'c2', demandeId: 'm2' });
    const sha = t => require('crypto').createHash('sha256').update(t).digest('hex');
    await store.set('_devistoken/' + sha('tok4x'), { id: 'd1' }); await store.set('_devistoken/' + sha('tok4y'), { id: 'd2' });

    const r = await app.locals.tourRelancesDevis(now, { forcer: true });
    assert.equal(r.envoyees, 2, JSON.stringify(r));
    assert.equal(r.liste.find(x => x.id === 'd1').quatreFois, true);
    assert.equal(r.liste.find(x => x.id === 'd2').quatreFois, false, 'entreprise : Klarna refuse le B2B');
    const m = mails.find(x => x.to === 'marie@example.test');
    assert.match(m.subject, /^Payez en plusieurs fois sans frais · /);
    assert.match(m.text, /en plusieurs fois sans frais \(3 ou 4 fois\) avec Klarna/);
    assert.doesNotMatch(mails.find(x => x.to === 'paul@example.test').text, /Klarna/);
    const d1 = await store.get('devis/d1');
    assert.ok(d1.offre4x && Date.parse(d1.offre4x.jusqua) - now === 72 * H);
    assert.match(d1.relances.at(-1).modele, /plusieurs fois/);
    assert.equal((await store.get('demandes/m1')).statut, 'relance', 'Relance 2 : pas de « Refusé »');

    /* page du devis pendant l'offre : annonce, pas encore de bouton */
    let page = (await call('/devis/tok4x')).j;
    assert.match(page, /Offre spéciale : payez en plusieurs fois sans frais/);
    assert.doesNotMatch(page, /mode=klarna/);
    assert.doesNotMatch((await call('/devis/tok4y')).j, /plusieurs fois sans frais/);
    /* le client signe : bouton pour la totalité */
    assert.equal((await call('/api/devis/tok4x/accepter', { method: 'POST', body: { nom: 'Marie Dupont' } })).status, 200);
    page = (await call('/devis/tok4x')).j;
    assert.match(page, /href="\/payer\/devis\/tok4x\?mode=klarna"/);
    assert.match(page, /réglez la totalité, soit <b>1[\s\u202f\u00a0]?200,00/);
    const go = await call('/payer/devis/tok4x?mode=klarna', { redirect: 'manual' });
    assert.equal(go.status, 303); assert.match(go.loc, /checkout\.stripe\.com/);
    const s = Object.values(sessions)[0];
    assert.equal(s.pmt, 'klarna'); assert.equal(s.amount_total, 120000, 'la totalité, pas l’acompte'); assert.equal(s.metadata.mode, 'klarna');
    /* sans offre (devis de l'entreprise) : mode=klarna ignoré, paiement carte normal (acompte) */
    await call('/api/devis/tok4y/accepter', { method: 'POST', body: { nom: 'Paul Martin' } });
    await call('/payer/devis/tok4y?mode=klarna', { redirect: 'manual' });
    const s2 = Object.values(sessions)[1];
    assert.equal(s2.pmt, null, 'carte : pas de Klarna'); assert.equal(s2.amount_total, 60000, 'acompte 50 %');
    /* retour : règlement enregistré, noté Klarna */
    await call('/payer/retour?session_id=' + s.id, { redirect: 'manual' });
    const fs1 = (await call('/api/admin/factures')).j.filter(f => f.devisId === 'd1');
    assert.equal(fs1.length, 1); assert.equal(fs1[0].reglements[0].montantCents, 120000);
    assert.match(fs1[0].reglements[0].note || '', /Klarna/);
    assert.doesNotMatch((await call('/devis/tok4x')).j, /mode=klarna/, 'tout est réglé : plus de bouton');
  } finally { srv.close(); globalThis.fetch = vrai; }
});

test('Klarna pas activé dans Stripe : l’offre ne part pas', async () => {
  const vrai = globalThis.fetch;
  globalThis.fetch = async (u, o = {}) => String(u).includes('payment_method_configurations') ? new Response(JSON.stringify({ data: [{ id: 'pmc_1', active: true, is_default: true, klarna: { available: false } }] }), { status: 200 }) : vrai(u, o);
  const { app, srv, call, mails, store } = await demarrer();
  try {
    await call('/api/admin/relances-devis-auto', { method: 'PUT', body: { quatreFois: { actif: 'oui', etape: '1', dureeH: '48' } } });
    assert.equal((await call('/api/admin/relances-devis-auto')).j.klarna, false);
    const now = Date.now();
    await store.set('clients/c1', { id: 'c1', nom: 'Marie DUPONT', email: 'marie@example.test' });
    await store.set('demandes/m1', { id: 'm1', statut: 'devis_envoye', historique: [] });
    await store.set('devis/d1', { id: 'd1', numero: 'D-1', token: 't1', statut: 'envoye', clientId: 'c1', demandeId: 'm1', createdAt: iso(now - 3 * J), updatedAt: iso(now - 3 * J), envoyeLe: iso(now - 3 * J), envois: [{ at: iso(now - 3 * J) }], evenement: { date: iso(now + 30 * J).slice(0, 10) }, lignes: [{ designation: 'x', qte: 10, puCents: 2000, tva: 10 }] });
    const r = await app.locals.tourRelancesDevis(now, { forcer: true });
    assert.equal(r.envoyees, 1); assert.equal(r.liste[0].quatreFois, false);
    assert.doesNotMatch(mails[0].text, /Klarna/);
  } finally { srv.close(); globalThis.fetch = vrai; }
});

test('choix de Jean-Luc : Relance 2 en plusieurs fois, remise en % coupée, une seule fois', async () => {
  const mem = new Map(), store = { async get(k) { return mem.get(k) ?? null; }, async set(k, v) { mem.set(k, v); } };
  mem.set('_relancesDevis/reglages', { actif: true, offre: { actif: true, maxPct: 20, margeMinPct: 12, dureeH: 72 } });
  assert.equal(await P4.relance2SansRemise(store), true);
  const r = mem.get('_relancesDevis/reglages');
  assert.equal(r.offre.actif, false); assert.equal(r.offre.maxPct, 20, 'réglages de la remise gardés');
  assert.deepEqual(P4.conf(r), { actif: true, etape: 2, dureeH: 72, minCents: null });
  assert.equal(r.actif, true);
  mem.set('_relancesDevis/reglages', { ...r, quatreFois: { ...r.quatreFois, actif: false } });
  assert.equal(await P4.relance2SansRemise(store), false, 'une seule fois : un changement fait ensuite dans Outils est gardé');
  assert.equal(mem.get('_relancesDevis/reglages').quatreFois.actif, false);
});
