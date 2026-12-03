'use strict';
/* CGV, article 4 « Conditions de paiement » (Jean-Luc, 2026-12-03) : carte, virement, espèces, facture à 30 jours. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ANCIEN_ART4 = "Article 4 · Paiement\nPour toute commande d'un montant inférieur à 800 € TTC, la totalité est réglée à la signature du devis.\nLes paiements se font par carte bancaire (lien de paiement sécurisé), virement ou tout autre moyen accepté par Magnolia Traiteur. La date n'est réservée qu'à réception du paiement demandé à la signature.\nArticle 5 · Nombre d'invités et modifications\nTexte 5.";

test('CGV : les 4 moyens de paiement en ligne, mise à jour unique sans écraser les retouches', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const brevo = { live: false, async sendEmail() { return { test: true }; }, async sendSms() { return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const store = app.locals.store, { slugify } = require('../server/util'), { initSousRubriques: seed } = require('../server/seed');
  const pid = 'pages/' + slugify('/cgv');
  const srv = app.listen(0);
  try {
    /* installation neuve : déjà la nouvelle clause, affichée sur /cgv */
    const html = await (await fetch('http://127.0.0.1:' + srv.address().port + '/cgv')).text();
    for (const m of ['Article 4 · Conditions de paiement', 'Carte bancaire :', 'Virement bancaire :', 'Espèces :', 'Paiement sur facture à 30 jours :', 'acompte de 50 %']) assert.ok(html.includes(m), m);
    assert.equal(((await store.get(pid)).texte.match(/Paiement sur facture à 30 jours/g) || []).length, 1);

    /* ancien texte intact : la phrase est remplacée, le titre renommé */
    const sauve = async texte => { await store.set(pid, { ...(await store.get(pid)), texte }); const R = await store.get('site/reglages'); delete R.cgvPaiement4; await store.set('site/reglages', R); await seed(store, { log: { log() {}, warn() {}, error() {}, info() {} } }); return (await store.get(pid)).texte; };
    let t = await sauve(ANCIEN_ART4);
    assert.match(t, /^Article 4 · Conditions de paiement$/m);
    assert.ok(!t.includes('tout autre moyen accepté'));
    assert.ok(t.indexOf('Espèces :') < t.indexOf('Article 5'));
    assert.ok(t.includes('Texte 5.'));

    /* article 4 retouché : rien n'est effacé, la clause s'ajoute avant l'article 5 */
    t = await sauve(ANCIEN_ART4.replace('Les paiements se font', 'Nous acceptons les paiements'));
    assert.ok(t.includes('Nous acceptons les paiements'));
    assert.ok(t.indexOf('Paiement sur facture à 30 jours') < t.indexOf('Article 5'));

    /* une seule fois */
    const avant = (await store.get(pid)).texte; await seed(store, { log: { log() {}, warn() {}, error() {}, info() {} } });
    assert.equal((await store.get(pid)).texte, avant);
  } finally { srv.close(); }
});
