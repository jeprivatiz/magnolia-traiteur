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
  const iaAsk = async p => { if (!/compose sa commande/.test(p)) return '{}'; prompt = p; const l = p.split('Prestations :')[1].split('\n').find(x => /\d+,\d\d\s*€/.test(x) && /^buffet-antillais/.test(x)); return JSON.stringify({ base: '', articles: [{ slug: l.split('|')[0].trim(), qte: 60, note: '', pourquoi: 'test', demande: 'buffet antillais' }] }); };
  const app = await createApp({ iaAsk, surConseil: t => { tache = t; }, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', origin: base, cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => ({})) }; };
  try {
    const date = new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 10);
    const r = await call('/api/demandes', { method: 'POST', body: { prenom: 'paul', nomFamille: 'durand', email: 'paul@example.test', tel: '0611223344', evenement: 'Mariage', date, invites: '60', budget: 'Petit budget', envies: ['Buffet', 'Antillais', 'Cuisine du monde', 'Personnel de service', 'pas dans la liste'], page: '/saveurs-du-monde/buffet-antillais', pageNom: 'Buffet antillais', message: 'Un buffet antillais avec des accras', conseil: true, lignes: [], cp: '75 015' } });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    assert.equal(r.j.devisEstimatif, true);
    await tache;
    assert.match(prompt, /page « Buffet antillais »/); assert.match(prompt, /Buffet, Antillais, Traiteur du monde, Personnel de service/); assert.match(prompt, /Antillais = notre buffet antillais/); assert.match(prompt, /accras/); assert.match(prompt, /formule la plus économique/);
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
    assert.match(dv.intro, /devis estimatif/); assert.match(dv.intro, /N’hésitez pas à nous contacter au 0[\d ]+ pour l’ajuster ensemble/); assert.doesNotMatch(dv.intro, /commercial/);
    assert.ok((dv.lignes || []).some(x => x.personnel), 'personnel de service ajouté');
    assert.equal(dv.statut, 'envoye');
    /* un seul e-mail au client : celui du devis, sans accusé de réception avant (Jean-Luc, 2026-12-16), et un seul SMS */
    await new Promise(ok => setTimeout(ok, 200));
    const envois = (await call('/api/admin/actions/envois')).j.envois;
    const aPaul = envois.filter(e => e.kind === 'email' && e.payload.to?.[0]?.email === 'paul@example.test');
    assert.equal(aPaul.length, 1, aPaul.map(e => e.payload.subject).join(' | '));
    assert.match(aPaul[0].payload.subject, /devis estimatif/);
    assert.match(aPaul[0].payload.htmlContent, /Merci d’avoir pensé à Magnolia Traiteur/); assert.match(aPaul[0].payload.htmlContent, /retravailler ensemble/); assert.match(aPaul[0].payload.htmlContent, /N’hésitez pas à nous contacter au 0[\d ]+ : nous ferons le point/); assert.doesNotMatch(aPaul[0].payload.htmlContent, /vous appellera|vous contactera/);
    assert.equal(envois.filter(e => e.kind === 'sms' && /611223344$/.test(e.payload.recipient) && !e.equipe).length, 1, 'un seul SMS au client');
    /* le SMS invite le client à nous contacter, sans promettre un appel (Jean-Luc, 2027-01-02) */
    const smsPaul = envois.find(e => e.kind === 'sms' && /611223344$/.test(e.payload.recipient) && !e.equipe).payload.content;
    assert.match(smsPaul, /^Magnolia Traiteur : suite à votre demande de devis, votre devis estimatif \S+ \(.+ TTC\) est prêt\. N'hésitez pas à nous contacter au 0[\d ]+\. Consultez votre devis : https?:\/\/\S+\/devis\/\S+$/);
    assert.doesNotMatch(smsPaul, /commercial/);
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

test('Produit demandé introuvable : pas de devis, l’équipe rappelle (Jean-Luc 2026-12-15, Marina TEP)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  let tache = null, reponse = null;
  const iaAsk = async p => { if (!/compose sa commande/.test(p)) return '{}'; const l = p.split('Prestations :')[1].split('\n').find(x => /\d+,\d\d\s*€/.test(x) && /^buffet-/.test(x)); return JSON.stringify(reponse(l.split('|')[0].trim())); };
  const app = await createApp({ iaAsk, surConseil: t => { tache = t; }, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', origin: base, cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => ({})) }; };
  const date = new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 10);
  const demande = async (rep, extra = {}) => {
    reponse = rep;
    const r = await call('/api/demandes', { method: 'POST', body: { prenom: 'marina', nomFamille: 'tep', email: 'marina@example.test', tel: '0611223344', evenement: 'Anniversaire', date, invites: '20', message: 'Je voudrais un appareil à raclette', conseil: true, lignes: [], cp: '91140', ...extra } });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    await tache;
    const l = (await call('/api/admin/demandes')).j;
    return (Array.isArray(l) ? l : (l.items || l.demandes || [])).find(x => x.ref === r.j.ref);
  };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    /* l'IA signale l'appareil à raclette introuvable (même si elle a trouvé autre chose) : rien n'est envoyé */
    const d1 = await demande(slug => ({ articles: [{ slug, qte: 20 }], introuvables: ['appareil à raclette'] }));
    assert.equal(d1.devisAuto.envoye, false, JSON.stringify(d1.devisAuto));
    assert.ok(!d1.devisAuto.devisId, 'aucun devis créé');
    assert.match(d1.devisAuto.raisons.join(' '), /introuvable dans notre catalogue : « appareil à raclette »/);
    /* l'IA ne trouve rien et le client a coché « Personnel de service » : toujours pas d'envoi */
    const d2 = await demande(() => ({ articles: [{ slug: 'n-existe-pas', qte: 1 }], introuvables: ['appareil à raclette'] }), { envies: ['Personnel de service'] });
    assert.equal(d2.devisAuto.envoye, false);
    /* l'IA ne propose rien : jamais un devis avec la seule livraison */
    const d3 = await demande(() => ({ articles: [] }));
    assert.equal(d3.devisAuto.envoye, false);
    assert.ok(!d3.devisAuto.devisId);
    /* une vraie prestation trouvée, rien d'introuvable : le devis estimatif part comme avant */
    const d4 = await demande(slug => ({ articles: [{ slug, qte: 20, demande: 'un buffet pour 20' }], introuvables: [] }), { message: 'Un buffet pour 20' });
    assert.equal(d4.devisAuto.envoye, true, JSON.stringify(d4.devisAuto));
  } finally { srv.close(); }
});

test('lignesVendues : la livraison, les titres, les cadeaux et les lignes à 0 € ne comptent pas', () => {
  const { lignesVendues } = require('../server/devis');
  assert.equal(lignesVendues([{ designation: 'Livraison et reprise', unite: 'km', qte: 30, puCents: 100, livraison: true }, { type: 'titre', designation: 'Entrées' }, { designation: 'Cadeau', puCents: 0, qte: 1, cadeau: true }, { designation: 'Livraison étuve', puCents: 9000, qte: 1, livraisonProduit: 'etuve' }, { designation: 'Offre', puCents: -2000, qte: 1 }, { designation: 'Gratuit', puCents: 0, qte: 3 }]).length, 0);
  assert.equal(lignesVendues([{ designation: 'Buffet', puCents: 2500, qte: 20, produit: 'buffet' }, { designation: 'Livraison', unite: 'km', qte: 30, puCents: 100, livraison: true }]).length, 1);
  assert.equal(lignesVendues([{ designation: 'Personnel de service', puCents: 4188, qte: 4, personnel: true }]).length, 1);
});

test('promptProduits demande la liste des produits introuvables', () => {
  const IA = require('../server/ia');
  const p = IA.promptProduits({}, 'appareil à raclette', { texte: '' }, {}, []);
  assert.match(p, /"introuvables":\[\]/); assert.match(p, /Ne le remplace JAMAIS/);
  assert.deepEqual(IA.introuvables({ introuvables: [' appareil à raclette ', 'appareil à raclette', '', { nom: 'fontaine' }] }), ['appareil à raclette', 'fontaine']);
  assert.deepEqual(IA.introuvables([]), []);
});

/* D-2026-0055 (Jean-Luc, 2026-12-16) : « juste un devis de couscous pour 50 » était devenu entrées, plats libanais, falafels,
   pâtisseries, animation culinaire, pièce montée, boissons alcoolisées et softs. RÈGLE : le devis ne contient QUE ce que le
   client a demandé ; les autres idées vont seulement dans le texte de l'e-mail. */
test('Devis estimatif : seulement les produits demandés, jamais de devis à tiroirs (D-2026-0055, couscous pour 50)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  let tache = null, prompt = '';
  /* fausse IA « bavarde » : met le couscous demandé + 5 prestations que le client n'a jamais demandées, et des suggestions */
  const iaAsk = async p => {
    if (!/compose sa commande/.test(p)) return '{}';
    prompt = p;
    const lignes = p.split('Prestations :')[1].split('\n').filter(x => /\d+,\d\d\s*€/.test(x)).map(x => x.split('|')[0].trim());
    const extras = lignes.filter(x => /falafel|samboussek|piece-montee|patisseries|coca|champagne|animation|carottes/.test(x)).slice(0, 5);
    assert.equal(extras.length, 5, 'des prestations non demandées à glisser dans la réponse');
    return JSON.stringify({ base: '', articles: [{ slug: 'couscous-une-viande', qte: 50, note: 'viandes : agneau', pourquoi: 'couscous demandé', demande: 'un couscous pour 50 personnes' },
      ...extras.map(slug => ({ slug, qte: 50, note: '', pourquoi: 'pour compléter', demande: '' }))], introuvables: [], suggestions: extras.slice(0, 2) });
  };
  const app = await createApp({ iaAsk, surConseil: t => { tache = t; }, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', origin: base, cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => ({})) }; };
  try {
    const date = new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 10);
    const r = await call('/api/demandes', { method: 'POST', body: { prenom: 'sonia', nomFamille: 'ben', email: 'sonia@example.test', tel: '0611223399', evenement: 'Anniversaire', date, invites: '50', cp: '91140',
      budget: 'J’ai le budget nécessaire', page: '/saveurs-du-monde/couscous-party', pageNom: 'Couscous party', envies: ['Couscous'], message: 'Bonjour, je voudrais un devis pour un couscous pour 50 personnes.', conseil: true, lignes: [] } });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    await tache;
    /* ce qu'on dit à l'IA : plus de « réception complète » ni de « réception généreuse… boissons » */
    assert.match(prompt, /RÈGLE ABSOLUE/); assert.match(prompt, /à tiroirs/);
    assert.doesNotMatch(prompt, /réception complète/); assert.doesNotMatch(prompt, /généreuse/); assert.doesNotMatch(prompt, /options utiles/);
    assert.match(prompt, /Message du client \(c’est SA demande\) : Bonjour, je voudrais un devis pour un couscous pour 50 personnes\./);
    assert.match(prompt, /Cases déjà cochées par la page \(contexte seulement, il a dit lui-même ce qu’il veut\) : Couscous\./);
    assert.match(prompt, /n’ajoute AUCUNE autre prestation/);
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const l = (await call('/api/admin/demandes')).j;
    const d = (Array.isArray(l) ? l : (l.items || l.demandes || [])).find(x => x.ref === r.j.ref);
    assert.equal(d.devisAuto.envoye, true, JSON.stringify(d.devisAuto));
    const v = (await call('/api/admin/devis/' + d.devisAuto.devisId)).j, dv = v.devis || v;
    const produits = (dv.lignes || []).filter(x => x.produit).map(x => x.produit);
    assert.deepEqual(produits, ['couscous-une-viande'], 'seulement le couscous demandé : ' + produits.join(', '));
    assert.equal(dv.lignes.find(x => x.produit === 'couscous-une-viande').qte, 50);
    assert.ok(!(dv.lignes || []).some(x => x.personnel), 'pas de personnel non demandé');
    /* les idées de l'IA vont seulement dans le texte de l'e-mail */
    await new Promise(ok => setTimeout(ok, 200));
    const mail = (await call('/api/admin/actions/envois')).j.envois.find(e => e.kind === 'email' && e.payload.to?.[0]?.email === 'sonia@example.test');
    assert.ok(mail, 'e-mail du devis envoyé');
    assert.match(mail.payload.htmlContent, /nous pouvons aussi vous proposer/);
  } finally { srv.close(); }
});

/* D-2026-0056 (Jean-Luc, 2026-12-16) : seulement la case « Plateaux de fruits de mer », sans message → rôti de bœuf, fromages,
   animation, boissons… Une case cochée d'office par la page ne vaut pas plus qu'UNE prestation, même si l'IA prétend le contraire. */
test('Devis estimatif : une seule case « Plateaux de fruits de mer » = un seul produit (D-2026-0056)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  let tache = null, prompt = '', plateau = '';
  /* pire cas : l'IA rattache tout à la case cochée */
  const iaAsk = async p => {
    if (!/compose sa commande/.test(p)) return '{}';
    prompt = p;
    const lignes = p.split('Prestations :')[1].split('\n').filter(x => /\d+,\d\d\s*€/.test(x)).map(x => x.split('|')[0].trim());
    plateau = lignes.find(x => x === 'plateau-fruits-de-mer-pour-2') || lignes.find(x => /fruits-de-mer/.test(x));
    const extras = lignes.filter(x => /roti|fromage|animation|champagne|eau|coca/.test(x)).slice(0, 5);
    assert.ok(plateau, 'un plateau de fruits de mer au catalogue'); assert.equal(extras.length, 5);
    return JSON.stringify({ articles: [plateau, ...extras].map(slug => ({ slug, qte: 1, demande: 'Plateaux de fruits de mer' })), introuvables: [], suggestions: [] });
  };
  const app = await createApp({ iaAsk, surConseil: t => { tache = t; }, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', origin: base, cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => ({})) }; };
  try {
    const date = new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 10);
    const r = await call('/api/demandes', { method: 'POST', body: { prenom: 'jean', nomFamille: 'essai', email: 'jean@example.test', tel: '0611223388', evenement: 'Anniversaire', date, invites: '49', cp: '91140',
      budget: 'J’ai le budget nécessaire', page: '/grand-large', pageNom: 'Plateaux de fruits de mer', envies: ['Plateaux de fruits de mer'], message: '', conseil: true, lignes: [] } });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    await tache;
    assert.match(prompt, /sans message, c’est sa seule demande : UNE prestation/);
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const l = (await call('/api/admin/demandes')).j;
    const d = (Array.isArray(l) ? l : (l.items || l.demandes || [])).find(x => x.ref === r.j.ref);
    assert.equal(d.devisAuto.envoye, true, JSON.stringify(d.devisAuto));
    const v = (await call('/api/admin/devis/' + d.devisAuto.devisId)).j, dv = v.devis || v;
    assert.deepEqual((dv.lignes || []).filter(x => x.produit).map(x => x.produit), [plateau]);
    assert.ok(!(dv.lignes || []).some(x => x.personnel), 'pas de personnel');
    /* la composition de la fiche est écrite sous la ligne (Jean-Luc : « on ne sait pas ce qu'il y a dans les 95 € ») */
    assert.equal(plateau, 'plateau-fruits-de-mer-pour-2');
    assert.equal(dv.lignes.find(x => x.produit === plateau).qte, 25, '25 plateaux pour 2 pour 49 invités');
    assert.match(dv.lignes.find(x => x.produit === plateau).detail, /12 huîtres de pleine mer, 6 crevettes roses/);
  } finally { srv.close(); }
});

/* 2026-12-16 08:24 (Jean-Luc) : « plateau de fruits de mer », 56 invités, type d'événement « Cocktail » → l'IA a envoyé
   « Cocktail Premium 15 pièces ». Le type d'événement n'est JAMAIS un produit ; produit demandé absent → aucun devis, rappel. */
test('Devis estimatif : le type d’événement « Cocktail » ne devient jamais un cocktail (plateau de fruits de mer, 56 invités)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  let tache = null, prompt = '', choix = null;
  const iaAsk = async p => {
    if (!/compose sa commande/.test(p)) return '{}';
    prompt = p;
    const lignes = p.split('Prestations :')[1].split('\n').filter(x => /\d+,\d\d\s*€/.test(x)).map(x => x.split('|')[0].trim());
    const cocktail = lignes.find(x => /^cocktail-premium/.test(x)), plateau = 'plateau-fruits-de-mer-pour-2';
    assert.ok(cocktail && lignes.includes(plateau));
    return JSON.stringify({ articles: choix({ cocktail, plateau }).map(slug => ({ slug, qte: 56, demande: slug === cocktail ? 'Cocktail' : 'plateau de fruits de mer' })), introuvables: [] });
  };
  const app = await createApp({ iaAsk, surConseil: t => { tache = t; }, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', origin: base, cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => ({})) }; };
  const date = new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 10);
  const essai = async (ch, form) => {
    choix = ch;
    const r = await call('/api/demandes', { method: 'POST', body: { prenom: 'jean', nomFamille: 'luc', email: 'jl@example.test', tel: '0658226969', evenement: 'Cocktail', date, invites: '56', cp: '94140',
      budget: 'Je verrai selon le devis', conseil: true, lignes: [], message: '', ...form } });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    await tache;
    const l = (await call('/api/admin/demandes')).j;
    const d = (Array.isArray(l) ? l : (l.items || l.demandes || [])).find(x => x.ref === r.j.ref);
    const v = d.devisAuto?.devisId ? (await call('/api/admin/devis/' + d.devisAuto.devisId)).j : null;
    return { d, produits: v ? ((v.devis || v).lignes || []).filter(x => x.produit).map(x => x.produit) : null };
  };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const formes = [
      { page: '/grand-large', pageNom: 'Plateaux de fruits de mer', envies: ['Plateaux de fruits de mer'] }, /* case cochée d'office par la page */
      { page: '/', pageNom: 'Accueil', envies: ['Plateaux de fruits de mer'] }, /* case cochée par le client */
      { page: '/', pageNom: 'Accueil', envies: [], message: 'Un plateau de fruits de mer svp' }, /* écrit dans le message */
      { page: '/grand-large', pageNom: 'Plateaux de fruits de mer', envies: ['Plateaux de fruits de mer'], message: 'plateaux de fruits de mer' },
    ];
    for (const f of formes) {
      /* l'IA ne propose QUE le cocktail (pris dans le type d'événement) : aucun devis ne part, l'équipe rappelle */
      const a = await essai(({ cocktail }) => [cocktail], f);
      assert.equal(a.d.devisAuto.envoye, false, JSON.stringify(f) + ' ' + JSON.stringify(a.d.devisAuto));
      assert.equal(a.produits, null, 'aucun devis');
      /* l'IA propose le cocktail ET le plateau : seul le plateau reste */
      const b = await essai(({ cocktail, plateau }) => [cocktail, plateau], f);
      assert.equal(b.d.devisAuto.envoye, true, JSON.stringify(f));
      assert.deepEqual(b.produits, ['plateau-fruits-de-mer-pour-2'], JSON.stringify(f));
    }
    assert.match(prompt, /TYPE d'événement .* n'est JAMAIS un produit/);
    assert.match(prompt, /"typeEvenement_PAS_un_produit":"Cocktail"/);
    /* rien coché, rien écrit : la demande est refusée (Jean-Luc 2026-12-17 : jamais de demande vide, le type « Cocktail » seul ne suffit pas) */
    const z = await call('/api/demandes', { method: 'POST', body: { prenom: 'jean', nomFamille: 'luc', email: 'jl@example.test', tel: '0658226969', evenement: 'Cocktail', date, invites: '56', cp: '94140', conseil: true, lignes: [], message: '', page: '/', envies: [] } });
    assert.equal(z.status, 400); assert.match(z.j.error, /cochez au moins une case/);
  } finally { srv.close(); }
});

/* Jean-Luc 2026-12-16 (devis libanais à 1 500 €) : « le client ne peut pas signer sans savoir ce qu'on va lui donner ».
   Formule à choix vendue sans les choix → ce qu'elle comprend sous la ligne + bandeau « votre commercial vous rappellera… »
   sur la page du devis et dans l'e-mail. */
test('Formule à choix sans les choix : détail sous la ligne + bandeau « cochez vos choix »', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  let tache = null;
  const iaAsk = async p => /compose sa commande/.test(p) ? JSON.stringify({ articles: [{ slug: 'buffet-libanais-6-mezzes-1-plat', qte: 40, note: '', demande: 'buffet libanais' }], introuvables: [] }) : '{}';
  const app = await createApp({ iaAsk, surConseil: t => { tache = t; }, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', origin: base, cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; return { status: r.status, j: await r.json().catch(() => ({})) }; };
  try {
    const date = new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 10);
    const r = await call('/api/demandes', { method: 'POST', body: { prenom: 'nadia', nomFamille: 'karam', email: 'nadia@example.test', tel: '0611220000', evenement: 'Mariage', date, invites: '40', cp: '91140', budget: 'Je verrai selon le devis', page: '/', pageNom: 'Accueil', envies: [], message: 'Un buffet libanais pour 40 personnes', conseil: true, lignes: [] } });
    assert.equal(r.status, 200, JSON.stringify(r.j));
    await tache;
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const l = (await call('/api/admin/demandes')).j;
    const d = (Array.isArray(l) ? l : (l.items || l.demandes || [])).find(x => x.ref === r.j.ref);
    assert.equal(d.devisAuto.envoye, true, JSON.stringify(d.devisAuto));
    const v = (await call('/api/admin/devis/' + d.devisAuto.devisId)).j, dv = v.devis || v;
    const ligne = dv.lignes.find(x => x.produit === 'buffet-libanais-6-mezzes-1-plat');
    assert.equal(ligne.choixAFaire, true);
    assert.match(ligne.detail, /À choisir avec vous : 6 mezzés au choix \(parmi \d+\)/);
    const page = await (await fetch(base + '/devis/' + dv.token)).text();
    assert.match(page, /class="devis-choix fc-band"/); assert.match(page, /Avant de signer : cochez vos choix/); assert.match(page, /data-fc="buffet-libanais-6-mezzes-1-plat#0"/); /* 2026-12-18 : le client coche lui-même (server/choix-client.js) */
    assert.match(page, /6 mezzés au choix/);
    await new Promise(ok => setTimeout(ok, 200));
    const mail = (await call('/api/admin/actions/envois')).j.envois.find(e => e.kind === 'email' && e.payload.to?.[0]?.email === 'nadia@example.test');
    assert.match(mail.payload.htmlContent, /Choisissez vos entrées, plats et desserts directement sur votre devis en ligne/);
  } finally { srv.close(); }
});
