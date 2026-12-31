'use strict';
/* La Petite Péniche en Bas des Champs → péniche de Nicolas (Jean-Luc, 2026-12-22) : le client est prévenu qu'elle a été déplacée à Boulogne
   et reçoit le devis du Loft flottant de Nicolas : 1001 Salles, petit budget, formulaire du site, et reprise des demandes en suspens. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const LR = require('../server/lieu-remplace'), BM = require('../server/boite-mail');

test('outils : annonce sans la phrase du devis, lieu nommé dans un message', () => {
  const a = LR.annonce({ texte: 'Bonjour. Elle a été déplacée à Boulogne. Nous joignons son devis. Fin.' });
  assert.equal(a, 'Bonjour. Elle a été déplacée à Boulogne.');
  const L = [{ slug: 'x', nom: 'La Petite Péniche en Bas des Champs', autresNoms: 'Champs' }];
  assert.equal(BM.lieuNomme(L, 'Bonjour, je veux la petite peniche en bas des Champs-Élysées svp')?.slug, 'x');
  assert.equal(BM.lieuNomme(L, 'un buffet dans les champs'), null, 'jamais sur un seul mot');
});

test('péniche en bas des Champs : devis de Nicolas partout', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-pc-'));
  const { createApp } = require('../server/index');
  const date = new Date(Date.now() + 90 * 864e5).toISOString().slice(0, 10);
  let budget = '', invites = 50, tache = null;
  const iaAsk = async p => /Tu tries la boîte mail/.test(p) ? JSON.stringify({ categorie: 'devis', resume: 'Demande', portail: '1001 Salles', aRepondre: true, client: { prenom: 'Zoé', nom: 'Essai', email: 'zoe@client.test', tel: '06 11 22 33 44' }, evenement: { type: 'Mariage', date, invites }, lieu: 'La Petite Péniche en Bas des Champs', prestations: 'cocktail', budget }) : JSON.stringify({ articles: [], introuvables: [] });
  const app = await createApp({ surConseil: t => { tache = t; }, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaAsk, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const S = app.locals.store, srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => {
    const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j };
  };
  const mails = async () => (await S.list('_outbox')).map(x => x.data).filter(o => o.kind === 'email' && (o.payload.to || []).some(t => t.email === 'zoe@client.test'));
  const recevoir = async (cle, id) => {
    await call('/api/boite/recevoir/' + cle, { method: 'POST', body: { items: [{ MessageId: `<${id}@1001salles.com>`, From: { Name: '1001 Salles', Address: 'noreply@1001salles.com' }, To: [{ Address: 'x@gmail.com' }], Subject: 'Nouvelle demande ' + id, RawTextBody: 'Zoé Essai vient d’envoyer une demande de devis à La Petite Péniche en Bas des Champs sur 1001 Salles.\nzoe@client.test', Attachments: [] }] } });
    for (let i = 0; i < 100; i++) { const t = (await S.list('tickets')).map(x => x.data).find(x => x?.sujet === 'Nouvelle demande ' + id); if (t && !t.enCours && t.ia?.devis) return t; await new Promise(r => setTimeout(r, 50)); }
    throw new Error('analyse trop longue');
  };
  const DEPLACEE = /cette péniche a été déplacée : elle se trouve maintenant à Boulogne/;
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const fiche = await S.get('lieux/' + LR.SLUG_CHAMPS);
    assert.equal(fiche.statut, 'masque'); assert.equal(fiche.remplacePar, 'la-peniche-de-nicolas');
    assert.equal((await S.get('lieux/la-peniche-de-nicolas')).ville, 'Boulogne-Billancourt');
    assert.equal((await call('/lieux/' + LR.SLUG_CHAMPS)).status, 404, 'jamais sur le site');
    assert.ok(!(await call('/lieux')).j.includes('Bas des Champs'));
    assert.ok(!(await call('/sitemap.xml')).j.includes(LR.SLUG_CHAMPS));
    const cle = (await call('/api/admin/boite/reglages')).j.url.split('/').pop();
    await call('/api/admin/boite/reglages', { method: 'POST', body: { essai: false, auto: true } });

    /* 1) demande restée « introuvable » (comme avant la règle), puis reprise */
    await S.set('lieux/' + LR.SLUG_CHAMPS, { ...fiche, nom: 'zzz', autresNoms: '' }); app.locals.catalogue.invalidate();
    const t0 = await recevoir(cle, 'p1');
    assert.equal(t0.ia.devis.lieuIntrouvable, true); assert.equal((await mails()).length, 0);
    await S.set('lieux/' + LR.SLUG_CHAMPS, fiche); app.locals.catalogue.invalidate();
    const d0 = await S.get('demandes/' + t0.demandeId), nb = (await S.list('demandes')).length;
    /* prise par un commercial, avec un brouillon vide : le devis part quand même et la demande reste à lui */
    await S.set('demandes/' + d0.id, { ...d0, commercial: 'Romain GOUJON', priseEnCharge: { par: 'Romain GOUJON', quoi: 'devis créé' } });
    await S.set('devis/v_vide', { id: 'v_vide', demandeId: d0.id, statut: 'brouillon', lignes: [] });
    assert.equal(await app.locals.renvoyerPenicheChamps([]), null, 'aucune référence choisie : rien');
    const r = await app.locals.renvoyerPenicheChamps([d0.ref]);
    assert.equal(r[d0.ref].envoye, true, JSON.stringify(r));
    assert.equal(await app.locals.renvoyerPenicheChamps([d0.ref]), null, 'jamais deux fois');
    assert.equal((await S.list('demandes')).length, nb, 'même demande, pas de doublon');
    const d1 = await S.get('demandes/' + d0.id), dv = await S.get('devis/' + d1.devisAuto.devisId);
    assert.equal(d1.priseEnCharge.par, 'Romain GOUJON'); assert.equal(d1.commercial, 'Romain GOUJON'); assert.equal((await S.get('devis/v_vide')).statut, 'brouillon');
    assert.ok(!d1.lieuIntrouvable); assert.equal(d1.ref, d0.ref); assert.equal(d1.lieuRemplace.parSlug, 'la-peniche-de-nicolas');
    assert.deepEqual(dv.lignes.filter(l => l.type !== 'titre').map(l => [l.produit || l.fraisType, l.puCents]), [['lieu-la-peniche-de-nicolas', 149000], ['nettoyage', 12000], ['regisseur', 22000]]);
    let M = await mails(); assert.equal(M.length, 1);
    assert.match(M[0].payload.htmlContent, DEPLACEE); assert.match(M[0].payload.htmlContent, /1.830,00.€ TTC/);
    if (process.env.MG_CAPTURE) fs.writeFileSync(process.env.MG_CAPTURE, M[0].payload.htmlContent);
    const t1 = await S.get('tickets/' + t0.id); assert.equal(t1.statut, 'cloture'); assert.equal(t1.suspens, false);

    /* 2) nouvelle demande 1001 Salles : tout seul */
    const t2 = await recevoir(cle, 'p2');
    assert.equal(t2.ia.devis.envoye, true, JSON.stringify(t2.ia.devis));
    M = await mails(); assert.equal(M.length, 2); assert.match(M[1].payload.htmlContent, DEPLACEE);

    /* 3) petit budget : prévenu aussi, avant les devis indicatifs */
    budget = 600; invites = 40;
    const t3 = await recevoir(cle, 'p3');
    assert.equal(t3.ia.devis.petitBudget.devisIndicatifs.length, 2);
    M = await mails(); const h3 = M.at(-1).payload.htmlContent;
    assert.match(h3, DEPLACEE); assert.ok(h3.indexOf('déplacée') < h3.indexOf('premiers prix') && h3.indexOf('premiers prix') < h3.indexOf('Voir ce devis'));

    /* 4) formulaire « Demander un devis » du site */
    const f = { conseil: true, prenom: 'Zoé', nomFamille: 'Essai', email: 'zoe@client.test', tel: '0611223344', evenement: 'Mariage', date, invites: 40, cp: '75008', page: '/', pageNom: '', message: 'Je voudrais la petite péniche en bas des Champs', lignes: [] };
    const r4 = await call('/api/demandes', { method: 'POST', body: f }); assert.equal(r4.status, 200, JSON.stringify(r4.j)); await tache;
    const d4 = (await S.list('demandes')).map(x => x.data).find(d => d.ref === r4.j.ref);
    assert.equal(d4.devisAuto.envoye, true, JSON.stringify(d4.devisAuto)); assert.equal(d4.lieuRemplace.parSlug, 'la-peniche-de-nicolas');
    assert.match((await mails()).at(-1).payload.htmlContent, DEPLACEE);
    const v4 = await S.get('devis/' + d4.devisAuto.devisId); assert.ok(v4.lignes.some(l => l.produit === 'lieu-la-peniche-de-nicolas'));
  } finally { srv.close(); }
});
