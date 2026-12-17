'use strict';
/* « Ces lieux pourraient aussi vous plaire » (Jean-Luc, 2026-12-17) : demande 1001 Salles / ABC Salles pour un de nos lieux →
   dans l'e-mail du devis, 2 ou 3 lieux du même genre, assez grands et moins chers. Pas de devis en plus. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const LS = require('../server/lieux-similaires');

test('choix : même genre, assez grand, moins cher, jamais masqué / indisponible / sans prix', () => {
  const L = [
    { slug: 'demande', nom: 'Péniche demandée', type: 'Péniche à quai', capacite: 130, prixTexte: '10 450 € TTC' },
    { slug: 'p1', nom: 'P1', type: 'Péniche à quai', capacite: 200, prixTexte: '2 388 € TTC' },
    { slug: 'p2', nom: 'P2', type: 'Péniche à quai', capacite: 180, prixTexte: '3 480 € TTC' },
    { slug: 'petite', nom: 'Trop petite', type: 'Péniche à quai', capacite: 50, prixTexte: '1 490 € TTC' },
    { slug: 'proche', nom: 'Un peu plus chère', type: 'Péniche à quai', capacite: 300, prixTexte: '12 000 € TTC' },
    { slug: 'chere', nom: 'Bien plus chère', type: 'Péniche à quai', capacite: 300, prixTexte: '14 000 € TTC' },
    { slug: 'masque', nom: 'Masquée', type: 'Péniche à quai', capacite: 200, prixTexte: '2 000 € TTC', statut: 'masque' },
    { slug: 'indispo', nom: 'Indisponible', type: 'Péniche à quai', capacite: 200, prixTexte: '2 000 € TTC', remplacePar: 'p1' },
    { slug: 'sansprix', nom: 'Sans prix', type: 'Péniche à quai', capacite: 200, prixTexte: 'Sur devis' },
    { slug: 'nav', nom: 'Navigante', type: 'Bateau navigant', capacite: 200, prixTexte: '1 000 € TTC' },
    { slug: 'loft', nom: 'Loft', type: 'Loft', capacite: 200, prixTexte: '900 € TTC' },
  ];
  assert.deepEqual(LS.choisir(L, L[0], { invites: 130 }).map(l => l.slug), ['p1', 'p2', 'proche', 'nav'], 'même type d’abord (jusqu’à +25 %), puis bateau navigant ; jamais le loft ni la bien plus chère');
  assert.deepEqual(LS.choisir(L, L[0], { invites: 130, exclure: ['p1'] }).map(l => l.slug), ['p2', 'proche', 'nav']);
  assert.deepEqual(LS.choisir(L, L[1], { invites: 130 }).map(l => l.slug), ['nav'], 'même tarif ou moins cher (+25 % au plus)');
  assert.deepEqual(LS.choisir(L, { ...L[0], prixTexte: 'Sur devis' }, { invites: 130 }), [], 'lieu demandé sans prix : rien');
  assert.deepEqual(LS.choisir(L, { ...L[0], type: '' }, { invites: 130 }), [], 'lieu sans type : rien');
  assert.equal(LS.html([], 'https://x.fr'), '');
  const h = LS.html(LS.choisir(L, L[0], { invites: 130 }), 'https://x.fr');
  /* ancien devis ABC Salles sans champ similaires : calculé d'après sa ligne de lieu */
  const c = { lieux: L };
  assert.deepEqual(LS.duDevis(c, [{ canal: 'ABC salles', statut: 'envoye', evenement: { invites: 130 }, lignes: [{ produit: 'lieu-demande' }] }]).map(l => l.slug), ['p1', 'p2', 'proche', 'nav']);
  assert.deepEqual(LS.duDevis(c, [{ canal: 'Site', statut: 'envoye', evenement: { invites: 130 }, lignes: [{ produit: 'lieu-demande' }] }]), [], 'pas les demandes du site');
  assert.deepEqual(LS.duDevis(c, [{ canal: 'ABC salles', statut: 'accepte', evenement: { invites: 130 }, lignes: [{ produit: 'lieu-demande' }] }]), [], 'pas un devis signé');
  assert.deepEqual(LS.duDevis(c, [{ canal: '1001 Salles', separe: 'traiteur', lignes: [{ produit: 'lieu-demande' }] }]), [], 'pas le devis traiteur');
  assert.match(h, /Ces lieux pourraient aussi vous plaire/);
  assert.match(h, /https:\/\/x\.fr\/lieux\/p1/);
  assert.match(h, /À partir de <b>2 388 € TTC<\/b>/);
});

test('Boîte mail : ABC Salles pour une péniche → cadre des péniches moins chères dans l’e-mail du devis', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-ls-'));
  const { createApp } = require('../server/index');
  const dans3mois = new Date(Date.now() + 90 * 86400e3).toISOString().slice(0, 10);
  let nomLieu = '';
  const iaAsk = async p => {
    if (/Tu tries la boîte mail/.test(p)) return JSON.stringify({ categorie: 'devis', resume: 'Demande de péniche', portail: 'ABC Salles', aRepondre: true, client: { prenom: 'claire', nom: 'dupont', email: 'claire@client.test', tel: '06 11 22 33 44' }, evenement: { type: 'Anniversaire', date: dans3mois, invites: 60 }, lieu: nomLieu, prestations: '' });
    return JSON.stringify({ articles: [] });
  };
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaAsk, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, j };
  };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const c = await app.locals.catalogue.get();
    const pen = c.lieux.filter(l => l.type === 'Péniche à quai' && l.statut !== 'masque' && !l.remplacePar);
    const loft = c.lieux.find(l => l.type === 'Loft' && l.statut !== 'masque' && !l.remplacePar);
    assert.ok(pen.length >= 5 && loft, 'péniches et loft dans les données de départ');
    const poser = async (l, champs) => { const v = (await call('/api/admin/lieux/' + l.slug)).j; assert.equal((await call('/api/admin/lieux/' + l.slug, { method: 'PUT', body: { ...v, statut: 'visible', ...champs } })).status, 200); };
    await poser(pen[0], { prixTexte: 'À partir de 9 000 € TTC', capacite: 150 });  /* demandé */
    await poser(pen[1], { prixTexte: 'À partir de 2 400 € TTC', capacite: 100 });
    await poser(pen[2], { prixTexte: 'À partir de 3 500 € TTC', capacite: 80 });
    await poser(pen[3], { prixTexte: 'À partir de 1 500 € TTC', capacite: 35 });     /* trop petite pour 60 */
    await poser(pen[4], { prixTexte: 'À partir de 4 000 € TTC', capacite: 200 });
    for (const l of pen.slice(5)) await poser(l, { prixTexte: 'À partir de 12 000 € TTC' }); /* plus chères */
    for (const l of c.lieux.filter(l => l.type === 'Bateau navigant')) await poser(l, { prixTexte: 'À partir de 12 900 € TTC' });
    await poser(loft, { prixTexte: 'À partir de 1 000 € TTC', capacite: 200 });       /* moins cher mais pas une péniche */
    nomLieu = pen[0].nom;
    const reg = (await call('/api/admin/boite/reglages')).j, cle = reg.url.split('/').pop();
    const item = { MessageId: '<peniche@abcsalles.com>', From: { Name: 'ABC Salles', Address: 'noreply@abcsalles.com' }, To: [{ Address: 'ia.contact.magnolia@gmail.com' }], Subject: 'Nouvelle demande pour ' + nomLieu, RawTextBody: `Nouvelle demande ABC Salles\nLieu : ${nomLieu}\nClient : Claire Dupont, claire@client.test\nAnniversaire, 60 personnes`, Attachments: [] };
    assert.equal((await call('/api/boite/recevoir/' + cle, { method: 'POST', body: { items: [item] } })).status, 200);
    let t = null;
    for (let i = 0; i < 100; i++) { const L = (await call('/api/admin/boite?seg=tous')).j; t = L.liste?.[0] && (await call('/api/admin/boite/' + L.liste[0].id)).j; if (t && !t.enCours && t.ia?.devis) break; await new Promise(r => setTimeout(r, 50)); }
    assert.equal(t.ia.devis.envoye, true, JSON.stringify(t.ia.devis));
    const dv = (await call('/api/admin/devis/' + t.ia.devis.devisId)).j;
    assert.deepEqual(dv.similaires, [pen[1].slug, pen[2].slug, pen[4].slug], 'les 3 péniches moins chères assez grandes, de la moins chère à la plus chère');
    const devis = (await app.locals.store.list('devis')).map(x => x.data);
    assert.equal(devis.length, 1, 'aucun devis en plus');
    const mails = (await app.locals.store.list('_outbox')).map(x => x.data).filter(o => o.kind === 'email' && /\[ESSAI/.test(o.payload.subject));
    assert.equal(mails.length, 1, 'un seul e-mail');
    const h = mails[0].payload.htmlContent;
    assert.match(h, /Ces lieux pourraient aussi vous plaire/);
    for (const l of [pen[1], pen[2], pen[4]]) assert.ok(h.includes('/lieux/' + l.slug), l.nom);
    for (const l of [pen[3], loft, ...pen.slice(5)]) assert.ok(!h.includes('/lieux/' + l.slug + '"'), 'jamais ' + l.nom);
    assert.match(h, /À partir de <b>2 400 € TTC<\/b>/);
    assert.match(mails[0].payload.textContent || '', /Ces lieux pourraient aussi vous plaire/);
    if (process.env.MG_CAPTURE) fs.writeFileSync(process.env.MG_CAPTURE, h);
    /* page du devis : vignettes cliquables, aussi pour un devis fait avant la règle (sans champ similaires) */
    const page = await (await fetch(base + '/devis/' + dv.token)).text();
    assert.match(page, /Ces lieux pourraient aussi vous plaire/);
    for (const l of [pen[1], pen[2], pen[4]]) assert.ok(page.includes('href="/lieux/' + l.slug + '"'), l.nom);
    if (process.env.MG_CAPTURE) fs.writeFileSync(process.env.MG_CAPTURE + '-page.html', page);
    const brut = await app.locals.store.get('devis/' + dv.id); delete brut.similaires; await app.locals.store.set('devis/' + dv.id, brut);
    assert.match(await (await fetch(base + '/devis/' + dv.token)).text(), /Ces lieux pourraient aussi vous plaire/, 'ancien devis : calculé à la volée');
    await app.locals.store.set('devis/' + dv.id, { ...brut, similaires: dv.similaires });
    /* enregistrement du devis au back-office : le cadre reste */
    assert.equal((await call('/api/admin/devis/' + dv.id, { method: 'PUT', body: { ...dv, similaires: undefined } })).status, 200);
    assert.deepEqual((await call('/api/admin/devis/' + dv.id)).j.similaires, dv.similaires);
  } finally { srv.close(); }
});
