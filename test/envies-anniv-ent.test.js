'use strict';
/* Pages Anniversaire et Entreprises (Jean-Luc 2026-12-17, demande R-2026-0076 arrivée vide) :
   le client doit dire ce qu'il veut (au moins une envie cochée) ; accusé de réception terminé par le bloc avis. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('envies obligatoires sur Anniversaire et Entreprises + bloc avis des e-mails', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '' }, noTimers: true, log: { log() {}, warn() {}, error() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, redirect: 'manual', headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, j };
  };
  try {
    for (const [page, extra] of [['/anniversaire', 'Lieu de réception'], ['/entreprises', 'Petit-déjeuner ou pause café']]) {
      const h = (await call(page)).j;
      assert.ok(h.includes('data-envies') && h.includes('Que souhaitez-vous') && h.includes('Cochez au moins une case'), page + ' : question obligatoire');
      assert.ok(h.includes(`value="${extra}"`) && h.includes('name="budget"') && h.includes('Composer ma sélection'), page + ' : envies, budget, lien boutique');
    }
    const date = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
    const anniv = { prenom: 'camille', nomFamille: 'martin', email: 'camille@example.test', tel: '0611223344', evenement: '30 ans', date, invites: '40', anniversaire: true, lignes: [] };
    // rien coché, pas de message : refusé avec un message clair
    const vide = await call('/api/demandes', { method: 'POST', body: anniv });
    assert.equal(vide.status, 400);
    assert.match(vide.j.error, /cochez au moins une case/);
    assert.equal((await call('/api/demandes', { method: 'POST', body: { ...anniv, envies: ['Envie inventée'] } })).status, 400, 'envie inconnue ignorée');
    const ok = await call('/api/demandes', { method: 'POST', body: { ...anniv, envies: ['Buffet', 'Antillais', 'Gâteau et desserts'], budget: 'Au prix du marché' } });
    assert.equal(ok.status, 200, JSON.stringify(ok.j));
    // entreprise : idem
    const ent = { entreprise: true, societe: 'Société Test', prenom: 'paul', nomFamille: 'durand', email: 'paul@societe.test', tel: '0612345678', evenement: 'Séminaire', date, invites: 80, lignes: [] };
    assert.equal((await call('/api/demandes', { method: 'POST', body: ent })).status, 400);
    assert.equal((await call('/api/demandes', { method: 'POST', body: { ...ent, envies: ['Petit-déjeuner ou pause café'] } })).status, 200);
    // un vrai message suffit aussi
    assert.equal((await call('/api/demandes', { method: 'POST', body: { ...ent, message: 'Déjeuner buffet pour notre séminaire' } })).status, 200);

    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    const dem = (await call('/api/admin/demandes')).j;
    const a = dem.find(d => d.contact?.email === 'camille@example.test');
    assert.deepEqual(a.envies, ['Buffet', 'Antillais', 'Gâteau et desserts']);
    assert.equal(a.budget, 'Au prix du marché');
    assert.match(a.message, /^Envies : Buffet, Antillais, Gâteau et desserts\nBudget : Au prix du marché/);
    assert.ok(!a.conseil, 'reste une demande Anniversaire');
    assert.deepEqual(dem.find(d => d.envies?.includes('Petit-déjeuner ou pause café'))?.entreprise, true);
  } finally { srv.close(); }

  // bloc avis : note Google seule, les « plus de 650 » avis sont ceux du site (jamais « avis Google »)
  const views = require('../server/views');
  const c = { reglages: { avisGoogle: { note: '4,9' } }, avis: Array.from({ length: 660 }, (_, i) => ({ statut: i < 3 ? 'vedette' : 'publie', texte: 'Prestation parfaite, buffet délicieux et équipe très professionnelle, merci !', auteur: 'Client ' + i })) };
  const html = views.avisMailHtml(c, 'https://magnoliatraiteur.fr');
  assert.ok(html.includes('Plus de 650 avis de nos clients') && html.includes('4,9') && html.includes('Note Google') && html.includes('/temoignages'));
  assert.ok(!/650 avis Google/.test(html));
  const GA = require('../server/gestion-alertes');
  const m = GA.emailClient({ modele: { objet: 'Demande reçue', corps: 'Bonjour' }, v: {}, corpsHtml: t => `<p>${t}</p>`, site: '', apres: html });
  assert.ok(m.html.indexOf('<!--pied-->') < m.html.indexOf('Plus de 650 avis'), 'avis après la signature, à la fin');
});
