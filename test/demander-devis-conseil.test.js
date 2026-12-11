'use strict';
/* « Demander un devis » à côté de « Composer » (Jean-Luc, 2026-12-10) : bouton sur l'accueil et les pages d'arrivée,
   jamais sur Plateaux repas ; demande « conseil » sans sélection, jamais de devis automatique, page d'origine notée. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

test('Demander un devis : bouton, fenêtre et demande de conseil', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  let tache = null;
  const app = await createApp({ surConseil: t => { tache = t; }, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', origin: base, cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => ({})) }; };
  const page = async u => (await fetch(base + u)).text();
  try {
    /* le bouton et la fenêtre sur l'accueil et les pages d'arrivée */
    for (const u of ['/', '/saveurs-du-monde/buffet-antillais', '/cocktails-buffets', '/personnel', '/boutique', '/contact', '/lieux']) {
      const h = await page(u);
      assert.ok(h.includes('data-conseil-ouvrir'), 'bouton sur ' + u);
      assert.equal(h.split('data-conseil-form').length - 1, 1, 'une seule fenêtre sur ' + u);
      assert.ok(h.includes('class="top-devis"'), 'en haut de ' + u);
    }
    const antil = await page('/saveurs-du-monde/buffet-antillais');
    assert.match(antil, /name="page" value="\/saveurs-du-monde\/buffet-antillais"/);
    /* jamais sur Plateaux repas */
    { const h = await page('/boutique?q=zzzqqq'); assert.ok(h.includes('Aucune prestation'), 'recherche sans résultat'); assert.equal((h.match(/class="rech-cons[" ]/g) || []).length, 2, 'fenêtre Rechercher + page de résultats'); }
    assert.match(await page('/ma-selection'), /class="rech-cons"><span>[^<]*<\/span><a class="btn btn-vert btn-conseil" href="\/#demander-un-devis"/);
    assert.match(await page('/'), /class="rech-cons"><span>Vous ne trouvez pas ?[^<]*<\/span><button[^>]*data-conseil-ouvrir/, 'sous les bulles de recherche de l’accueil');
    assert.ok(!(await page('/plateaux-repas')).includes('data-conseil-ouvrir'), 'pas sur Plateaux repas');
    assert.ok(!(await page('/ma-selection')).includes('data-conseil-ouvrir'), 'pas sur Ma sélection');

    const date = new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 10);
    const base0 = { prenom: 'claire', nomFamille: 'martin', email: 'claire@example.test', evenement: 'Mariage', date, invites: '120', budget: 'J’ai le budget nécessaire', page: '/saveurs-du-monde/buffet-antillais', pageNom: 'Buffet antillais', message: 'Cocktail puis buffet', conseil: true, lignes: [], cp: '91140' };
    assert.equal((await call('/api/demandes', { method: 'POST', body: base0 })).status, 400, 'téléphone obligatoire');
    { const r0 = await call('/api/demandes', { method: 'POST', body: { ...base0, tel: '0612345678', date: '', invites: '', evenement: '' } });
      assert.equal(r0.status, 400); assert.equal(r0.j.error, 'Merci d’indiquer le type d’événement, la date et le nombre d’invités.'); }
    { const r1 = await call('/api/demandes', { method: 'POST', body: { ...base0, tel: '0612345678', cp: '' } }); /* code postal du lieu obligatoire (Jean-Luc 2026-12-10) */
      assert.equal(r1.status, 400); assert.equal(r1.j.error, 'Merci d’indiquer le code postal du lieu (5 chiffres).'); }
    assert.equal((await call('/api/demandes', { method: 'POST', body: { ...base0, tel: '0612345678', cp: '9114' } })).status, 400, 'code postal à 5 chiffres');
    { const h = await page('/'); assert.match(h, /Code postal du lieu <i class="obl">\*<\/i><input name="cp"[^>]*required[^>]*data-lib="le code postal du lieu \(5 chiffres\)"/, 'obligatoire dans la fenêtre'); assert.match(h, /<option selected>Je verrai selon le devis<\/option>/, 'budget affiché d’office'); }
    const r = await call('/api/demandes', { method: 'POST', body: { ...base0, tel: '0612345678' } });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    assert.ok(r.j.ref); assert.ok(!r.j.devisEnvoye);
    await tache;

    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const l = (await call('/api/admin/demandes')).j;
    const items = Array.isArray(l) ? l : (l.items || l.demandes || []);
    const d = items.find(x => x.ref === r.j.ref);
    assert.ok(d, 'dans Demandes de devis');
    assert.equal(d.conseil, true);
    assert.equal(d.budget, 'J’ai le budget nécessaire');
    assert.deepEqual(d.pageOrigine, { chemin: '/saveurs-du-monde/buffet-antillais', nom: 'Buffet antillais' });
    assert.equal(d.canal, 'Site · Demander un devis');
    assert.equal(d.evenement.invites, 120);
    assert.equal(d.devisAuto?.envoye, false, 'sans IA : reste au commercial');
    assert.match(d.devisAuto.raisons.join(' '), /IA non activée/);
    assert.equal(d.contact.nom, 'Claire MARTIN');
  } finally { srv.close(); }
});

test('Demander un devis : l’IA envoie un devis estimatif (Jean-Luc, 2026-12-10)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  let tache = null, prompt = '';
  /* fausse IA : prend la première prestation avec un prix dans la liste du catalogue */
  const iaAsk = async p => { if (!/compose sa commande/.test(p)) return '{}'; prompt = p; const l = p.split('Prestations :')[1].split('\n').find(x => /\d+,\d\d\s*€/.test(x)); return JSON.stringify({ base: '', articles: [{ slug: l.split('|')[0].trim(), qte: 60, note: '', pourquoi: 'test' }] }); };
  const app = await createApp({ iaAsk, surConseil: t => { tache = t; }, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', origin: base, cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => ({})) }; };
  try {
    const date = new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 10);
    const r = await call('/api/demandes', { method: 'POST', body: { prenom: 'paul', nomFamille: 'durand', email: 'paul@example.test', tel: '0611223344', evenement: 'Mariage', date, invites: '60', budget: 'Petit budget', envies: ['Buffet', 'Antillais', 'Cuisine du monde', 'Personnel de service', 'pas dans la liste'], page: '/saveurs-du-monde/buffet-antillais', pageNom: 'Buffet antillais', message: 'Un buffet antillais avec des accras', conseil: true, lignes: [], cp: '75 015' } });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    assert.equal(r.j.devisEstimatif, true);
    await tache;
    assert.match(prompt, /page « Buffet antillais »/); assert.match(prompt, /Buffet, Antillais, Traiteur du monde, Personnel de service/); assert.match(prompt, /Antillais = notre buffet antillais/); assert.match(prompt, /accras/); assert.match(prompt, /formules les plus économiques/);
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const l = (await call('/api/admin/demandes')).j;
    const d = (Array.isArray(l) ? l : (l.items || l.demandes || [])).find(x => x.ref === r.j.ref);
    assert.ok(d, 'dans Nouvelles opportunités');
    assert.equal(d.devisAuto.envoye, true, JSON.stringify(d.devisAuto));
    assert.deepEqual(d.envies, ['Buffet', 'Antillais', 'Traiteur du monde', 'Personnel de service']);
    assert.ok(!d.priseEnCharge, 'reste dans Nouvelles opportunités, pas encore pris par un commercial');
    const v = (await call('/api/admin/devis/' + d.devisAuto.devisId)).j;
    const dv = v.devis || v;
    assert.equal(dv.estimatif, true);
    assert.equal(dv.titre, 'Devis estimatif suite à votre demande');
    assert.match(dv.intro, /devis estimatif/); assert.match(dv.intro, /Un commercial Magnolia va vous contacter/);
    assert.ok((dv.lignes || []).some(x => x.personnel), 'personnel de service ajouté');
    assert.equal(dv.statut, 'envoye');
    /* toutes les demandes du site (Jean-Luc 2026-12-10) : la page Anniversaire reçoit aussi son devis estimatif */
    const a = await call('/api/demandes', { method: 'POST', body: { prenom: 'lea', nomFamille: 'petit', email: 'lea@example.test', tel: '0622334455', evenement: '40 ans', date, invites: '35', message: 'Buffet libanais et gâteau', anniversaire: true, lignes: [] } });
    assert.equal(a.status, 200, JSON.stringify(a.j));
    await tache;
    const la = (await call('/api/admin/demandes')).j;
    const da = (Array.isArray(la) ? la : (la.items || la.demandes || [])).find(x => x.ref === a.j.ref);
    assert.equal(da.devisAuto.envoye, true, JSON.stringify(da.devisAuto));
    assert.equal((await call('/api/admin/devis/' + da.devisAuto.devisId)).j.estimatif ?? (await call('/api/admin/devis/' + da.devisAuto.devisId)).j.devis?.estimatif, true);
  } finally { srv.close(); }
});
