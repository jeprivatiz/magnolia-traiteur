'use strict';
/* Paiement par carte avec le montant déjà rempli (Jean-Luc, 2026-12-03) : sans clé Stripe, lien complété + « Montant à saisir » ;
   avec la clé STRIPE_SECRET_KEY, page Stripe Checkout au montant exact et règlement enregistré tout seul au retour. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const PC = require('../server/paiement-carte');

test('lien Stripe complété (n° et e-mail), autres liens inchangés', () => {
  PC.configurer({});
  const l = PC.lien({ base: 'https://buy.stripe.com/5kQ00ifLZ4HZ8AE4Pr0Jq00', token: 'tok', ref: 'D-2026-0027', email: 'a@b.fr' });
  assert.match(l, /^https:\/\/buy\.stripe\.com\/5kQ00ifLZ4HZ8AE4Pr0Jq00\?/);
  assert.match(l, /client_reference_id=D-2026-0027/); assert.match(l, /prefilled_email=a%40b\.fr/);
  assert.equal(PC.lien({ base: 'https://pay.sumup.com/b2c/X', ref: 'D-1' }), 'https://pay.sumup.com/b2c/X');
  assert.match(PC.rappelMontant(9560), /Montant à saisir/); assert.match(PC.rappelMontant(9560), /data-copier="95,60"/);
  PC.configurer({ cle: 'sk_test_abc', site: 'https://x.fr/' });
  assert.equal(PC.lien({ base: 'https://buy.stripe.com/x', token: 'tok', ref: 'D-1' }), '/payer/devis/tok');
  assert.equal(PC.rappelMontant(9560), '', 'montant déjà rempli : pas de rappel');
  PC.configurer({});
});

async function demarrer(envPlus = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  delete require.cache[require.resolve('../server/index')];
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '', ...envPlus }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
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
  const cl = await call('/api/admin/clients', { method: 'POST', body: { nom: 'Sophie Durand', email: 'sophie@example.test', tel: '06 12 34 56 78' } });
  const id = (await call('/api/admin/actions/devis-vierge', { method: 'POST', body: { clientId: cl.j.id } })).j.id;
  const d = (await call('/api/admin/devis/' + id)).j;
  await call('/api/admin/devis/' + id, { method: 'PUT', body: { ...d, evenement: { date: '2027-06-12', type: 'Mariage' }, lignes: [{ designation: 'Colombo de poulet', qte: 100, unite: 'portion', puCents: 1500, tva: 10 }] } });
  await call('/api/admin/site', { method: 'PUT', body: { paiement: { lien: 'https://buy.stripe.com/test_5kQ00if', titulaire: 'MAGNOLIA TRAITEUR', iban: 'FR76 3000 4000 0500 0012 3456 789' } } });
  const r = await call('/api/admin/actions/envoyer-paiement/' + id, { method: 'POST', body: { moyens: ['carte', 'virement'], montantCents: 75000, canaux: ['email'] } });
  assert.equal(r.status, 200, JSON.stringify(r.j));
  return { srv, call, id, token: (await call('/api/admin/devis/' + id)).j.token };
}

test('sans clé Stripe : montant à saisir + lien complété', async () => {
  const { srv, call, token } = await demarrer();
  try {
    const page = (await call('/devis/' + token)).j;
    assert.match(page, /Montant à saisir sur la page de paiement/); assert.match(page, /data-copier="750,00"/);
    assert.match(page, /buy\.stripe\.com\/test_5kQ00if\?client_reference_id=D-[0-9-]+&amp;prefilled_email=sophie%40example\.test/);
  } finally { srv.close(); }
});

test('avec la clé Stripe : montant exact, règlement enregistré une seule fois', async () => {
  const vrai = globalThis.fetch, sessions = {};
  globalThis.fetch = async (u, o = {}) => {
    const url = String(u);
    if (!url.startsWith('https://api.stripe.com/')) return vrai(u, o);
    assert.equal(o.headers.authorization, 'Bearer sk_test_magnolia123');
    if (o.method === 'POST') {
      const p = new URLSearchParams(o.body), id = 'cs_test_s' + (Object.keys(sessions).length + 1);
      sessions[id] = { id, payment_status: 'paid', status: 'complete', amount_total: +p.get('line_items[0][price_data][unit_amount]'), payment_intent: 'pi_1', client_reference_id: p.get('client_reference_id'), customer_email: p.get('customer_email'), success_url: p.get('success_url'), metadata: { type: p.get('metadata[type]'), id: p.get('metadata[id]'), numero: p.get('metadata[numero]') } };
      return new Response(JSON.stringify({ ...sessions[id], url: 'https://checkout.stripe.com/c/pay/' + id }), { status: 200 });
    }
    const id = url.split('/').pop(); return new Response(JSON.stringify(sessions[id] || {}), { status: sessions[id] ? 200 : 404 });
  };
  const { srv, call, id, token } = await demarrer({ STRIPE_SECRET_KEY: 'sk_test_magnolia123', SITE_URL: 'https://magnolia.test' });
  try {
    const page = (await call('/devis/' + token)).j;
    assert.match(page, new RegExp('href="/payer/devis/' + token + '"')); assert.doesNotMatch(page, /Montant à saisir/);
    const go = await call('/payer/devis/' + token, { redirect: 'manual' });
    assert.equal(go.status, 303); assert.equal(go.loc, 'https://checkout.stripe.com/c/pay/cs_test_s1');
    const s = sessions.cs_test_s1;
    assert.equal(s.amount_total, 75000); assert.match(s.client_reference_id, /^D-/); assert.equal(s.customer_email, 'sophie@example.test');
    assert.equal(s.success_url, 'https://magnolia.test/payer/retour?session_id={CHECKOUT_SESSION_ID}');
    const ret = await call('/payer/retour?session_id=cs_test_s1', { redirect: 'manual' });
    assert.equal(ret.status, 303); assert.equal(ret.loc, '/devis/' + token + '?paye=1#bon');
    await call('/payer/retour?session_id=cs_test_s1', { redirect: 'manual' }); /* rechargement */
    await call('/api/stripe/webhook', { method: 'POST', body: { type: 'checkout.session.completed', data: { object: { id: 'cs_test_s1' } } } });
    const d = (await call('/api/admin/devis/' + id)).j;
    assert.equal(d.statut, 'accepte', 'payé = accord');
    const fs1 = (await call('/api/admin/factures')).j.filter(f => f.devisId === id);
    assert.equal(fs1.length, 1); assert.equal(fs1[0].reglements.length, 1, 'un seul règlement');
    assert.equal(fs1[0].reglements[0].montantCents, 75000); assert.equal(fs1[0].reglements[0].moyen, 'Carte bancaire');
    assert.match((await call('/devis/' + token + '?paye=1')).j, /Votre paiement par carte est bien reçu/);
    /* déjà réglé : plus de nouvelle page de paiement */
    const re = await call('/payer/devis/' + token, { redirect: 'manual' });
    assert.equal(re.loc, '/devis/' + token + '?paye=1#bon'); assert.equal(Object.keys(sessions).length, 1);
    /* webhook non vérifiable : ignoré */
    assert.equal((await call('/api/stripe/webhook', { method: 'POST', body: { type: 'checkout.session.completed', data: { object: { id: 'faux' } } } })).j.ignore, true);
  } finally { srv.close(); globalThis.fetch = vrai; }
});
