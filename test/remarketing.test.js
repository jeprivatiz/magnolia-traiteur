'use strict';
/* Remarketing (Jean-Luc, 2026-11-29) : sélection commencée sur le site sans être envoyée → enregistrée, relancée le lendemain,
   puis 3 jours après avec une offre ; lien de reprise ; offre appliquée à la demande ; désinscription. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const DIF = require('../server/diffusion');
const RMK = require('../server/remarketing');

/* premier instant après `debut` où un SMS publicitaire peut partir (8 h – 21 h, pas dimanche ni férié) */
const creneau = debut => { let t = debut; for (let k = 0; k < 400; k++, t += 15 * 6e4) { const h = DIF.heureParis(new Date(t)); if (DIF.creneauSms(new Date(t)).ok && h.heure >= 8 && h.heure < 21) return t; } throw new Error('pas de créneau'); };

test('textes : offre, événement, prénom', () => {
  assert.equal(RMK.texteOffre({ type: 'pct', valeur: 5 }), '−5 % sur votre commande');
  assert.equal(RMK.texteOffre({ type: 'pct', valeur: 5 }, true), '-5 % sur votre commande');
  assert.match(RMK.texteOffre({ type: 'eur', valeur: 2000, minCents: 30000 }), /20,00 € offerts sur votre commande dès 300,00 €/);
  assert.equal(RMK.texteOffre({ type: 'livraison' }), 'la livraison offerte');
  const R = RMK.normaliser({});
  assert.equal(R.actif, false, 'arrêté tant que Jean-Luc ne l’active pas');
  assert.deepEqual(R.etapes.map(e => [e.actif, e.delaiH, e.offre.type]), [[true, 24, 'aucune'], [true, 72, 'pct'], [false, 168, 'pct']]);
  const m = RMK.message(R.etapes[1], { contact: { nom: 'Alexandra MARTIN' }, evenement: { type: 'Mariage', date: '2027-06-12' }, resume: [{ titre: 'Buffet antillais', qte: 30, unite: 'personnes' }], totalCents: 74500 }, { site: 'https://x', lien: 'https://x/r/ABC', finOffre: '2026-12-07T10:00:00Z' });
  assert.match(m.email.objet, /^Alexandra, un petit cadeau/);
  assert.match(m.email.corps, /pour votre mariage du samedi 12 juin/);
  assert.match(m.email.corps, /lundi 7 décembre/);
  assert.match(m.email.corps, /- Buffet antillais : 30 personnes/);
  assert.match(m.sms, /vous offre -10 % sur votre commande jusqu’au lundi 7 décembre/); assert.match(m.sms, /https:\/\/x\/r\/ABC/);
});

test('parcours : sélection abandonnée, deux relances, reprise avec l’offre, demande, désinscription', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' };
  const log = { log() {}, warn() {}, error() {}, info() {} };
  const { createApp } = require('../server/index');
  const app = await createApp({ env, noTimers: true, log });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, { method = 'GET', body, sansCookie } = {}) => { const r = await fetch(base + u, { method, redirect: 'manual', headers: { 'content-type': 'application/json', 'x-mg': '1', cookie: sansCookie ? '' : cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc && !sansCookie) cookie = sc.split(';')[0]; return { status: r.status, j: await r.clone().json().catch(() => ({})), r }; };
  const store = app.locals.store, rmk = app.locals.remarketing;
  const outbox = async () => (await store.list('_outbox')).map(x => x.data).filter(x => x.payload?.tag === 'remarketing' || (x.payload?.tags || []).includes('remarketing'));
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    const c = await app.locals.catalogue.get();
    const p = c.produits.find(x => x.prixCents > 0 && x.statut !== 'masque' && !x.aCompleter && !(x.groupes || []).length && x.rubrique !== 'personnel' && x.rubrique !== 'lieux' && x.rubrique !== 'boissons' && !require('../server/sans-relance').estLignePlateau({}, x));
    const qte = Math.max(20, p.min || 1);
    const ligne = { key: p.slug, slug: p.slug, titre: p.titre, qte, min: p.min, unite: p.unite, prixCents: p.prixCents };
    /* sans e-mail ni portable : rien n'est gardé */
    assert.equal((await call('/api/paniers', { method: 'POST', body: { cle: 'abcdefghijkl1', nom: 'x', lignes: [ligne] }, sansCookie: true })).j.ok, false);
    const cle = 'cle-essai-123456';
    const r1 = await call('/api/paniers', { method: 'POST', body: { cle, nom: 'alexandra martin', email: 'alex@exemple.fr', tel: '06 12 34 56 78', evenement: 'Anniversaire', date: '2027-06-12', invites: 30, cp: '91140', offres: true, lignes: [ligne] }, sansCookie: true });
    assert.equal(r1.j.ok, true);
    let liste = (await call('/api/admin/remarketing')).j;
    assert.equal(liste.paniers.length, 1);
    const pa = liste.paniers[0];
    assert.equal(pa.contact.nom, 'Alexandra MARTIN', 'fiche en « Prénom NOM »');
    assert.equal(pa.statut, 'ouvert'); assert.equal(pa.totalCents, p.prixCents * qte); assert.equal(pa.consentement, true);
    assert.equal(liste.stats.enregistres, 1);
    /* relances arrêtées : rien ne part */
    const t0 = Date.parse((await store.get('paniers/' + pa.id)).majLe);
    await rmk.tour(creneau(t0 + 25 * 36e5));
    assert.equal((await outbox()).length, 0);
    /* activation */
    const reg = { ...liste.reglages, actif: true };
    assert.equal((await call('/api/admin/remarketing/reglages', { method: 'PUT', body: reg })).status, 200);
    /* trop tôt (2 h après) : rien */
    await rmk.tour(t0 + 2 * 36e5);
    assert.equal((await outbox()).length, 0);
    /* le lendemain : e-mail + SMS (case cochée) */
    const t1 = creneau(t0 + 24 * 36e5 + 60e3);
    await rmk.tour(t1);
    let ob = await outbox();
    assert.equal(ob.filter(x => x.kind === 'email').length, 1); assert.equal(ob.filter(x => x.kind === 'sms').length, 1);
    const sms1 = ob.find(x => x.kind === 'sms').payload;
    assert.equal(sms1.type, 'marketing'); assert.match(sms1.content, /Alexandra/); assert.match(sms1.content, /\/r\/\w+/); assert.match(sms1.content, /STOP au \[STOP_CODE\]$/);
    const mail1 = ob.find(x => x.kind === 'email').payload;
    assert.match(mail1.subject, /Alexandra, votre sélection Magnolia vous attend/);
    assert.match(mail1.headers['List-Unsubscribe'], /\/relance\/stop\?p=/);
    /* pas de doublon au passage suivant */
    await rmk.tour(t1 + 20 * 6e4);
    assert.equal((await outbox()).length, 2);
    /* 3 jours après : relance 2 avec −10 % (Jean-Luc, 2026-12-06) */
    const t2 = creneau(Math.max(t0 + 72 * 36e5 + 60e3, t1 + 12 * 36e5));
    await rmk.tour(t2);
    ob = await outbox();
    assert.equal(ob.length, 4);
    assert.match(ob.filter(x => x.kind === 'email').map(x => x.payload.htmlContent).join(''), /−10 % sur votre commande/);
    const doc = await store.get('paniers/' + pa.id);
    assert.equal(doc.offre.type, 'pct'); assert.equal(doc.offre.valeur, 10);
    /* lien de la relance → page Ma sélection, avec la sélection et l'offre */
    const red = await call('/r/' + doc.code, { sansCookie: true });
    assert.equal(red.status, 302); assert.equal(red.r.headers.get('location'), '/ma-selection?reprise=' + doc.code);
    const rep = (await call('/api/paniers/reprise/' + doc.code, { sansCookie: true })).j;
    assert.equal(rep.lignes[0].slug, p.slug); assert.equal(rep.offre.type, 'pct'); assert.equal(rep.cle, cle);
    /* la demande envoyée avec le lien : −10 % appliqués et figés, sélection marquée « demande reçue après relance » */
    const dem = await call('/api/demandes', { method: 'POST', sansCookie: true, body: { nom: 'Alexandra Martin', email: 'alex@exemple.fr', tel: '0612345678', evenement: 'Anniversaire', date: '2027-06-12', invites: 30, cp: '91140', ville: 'Villebon-sur-Yvette', rgpd: 'on', lignes: [ligne], panier: cle, reprise: doc.code } });
    assert.equal(dem.status, 200);
    const d = (await store.list('demandes')).map(x => x.data).find(x => x.contact?.email === 'alex@exemple.fr');
    const m = d.promoMontants.find(x => x.id === 'relance');
    assert.equal(m.cents, Math.round(p.prixCents * qte * 0.10)); assert.equal(d.relance.offre.type, 'pct');
    const apres = await store.get('paniers/' + pa.id);
    assert.equal(apres.statut, 'converti'); assert.equal(apres.apresRelance, true); assert.equal(apres.demandeId, d.id);
    liste = (await call('/api/admin/remarketing')).j;
    assert.equal(liste.stats.demandesApres, 1); assert.equal(liste.stats.relances, 1); assert.equal(liste.stats.taux, 100);
    /* PROMOTIONS NON CUMULABLES (Jean-Luc 2026-12-17) : offre promo du site + offre de la relance → la plus avantageuse seule */
    const auj = new Date().toISOString().slice(0, 10), fin = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
    const pr15 = await call('/api/admin/promos', { method: 'POST', body: { type: 'pct', valeur: '15', portee: 'tout', cibles: [], debut: auj, fin, statut: 'active' } });
    assert.equal(pr15.status, 200, JSON.stringify(pr15.j));
    const corpsD = email => ({ nom: 'Alexandra Martin', email, tel: '0612345678', evenement: 'Anniversaire', date: '2027-06-12', invites: 30, cp: '91140', ville: 'Villebon-sur-Yvette', rgpd: 'on', lignes: [ligne], reprise: doc.code });
    assert.equal((await call('/api/demandes', { method: 'POST', sansCookie: true, body: corpsD('cumul1@exemple.fr') })).status, 200);
    const dc1 = (await store.list('demandes')).map(x => x.data).find(x => x.contact?.email === 'cumul1@exemple.fr');
    assert.equal(dc1.lignes[0].promo?.pct, 15, '−15 % du site, plus avantageux');
    assert.ok(!(dc1.promoMontants || []).some(x => x.id === 'relance'), 'jamais les −10 % de la relance en plus');
    assert.ok(dc1.offreEcartee && !dc1.relance, JSON.stringify(dc1.offreEcartee));
    assert.equal((await call('/api/admin/promos', { method: 'POST', body: { id: pr15.j.id, type: 'pct', valeur: '5', portee: 'tout', cibles: [], debut: auj, fin, statut: 'active' } })).status, 200);
    assert.equal((await call('/api/demandes', { method: 'POST', sansCookie: true, body: corpsD('cumul2@exemple.fr') })).status, 200);
    const dc2 = (await store.list('demandes')).map(x => x.data).find(x => x.contact?.email === 'cumul2@exemple.fr');
    assert.ok(!dc2.lignes[0].promo, 'pas de −5 % du site');
    assert.equal(dc2.promoMontants.find(x => x.id === 'relance').cents, Math.round(p.prixCents * qte * 0.10), '−10 % de la relance seuls');
    /* aperçu et essai depuis le back-office */
    const ap = (await call('/api/admin/remarketing/apercu', { method: 'POST', body: { i: 1, etape: liste.reglages.etapes[1] } })).j;
    assert.match(ap.html, /Alexandra/); assert.match(ap.sms.texte, /STOP au 36173$/);
    /* deuxième visiteur sans la case des offres : e-mail oui, SMS non ; puis « ne plus recevoir » */
    await call('/api/paniers', { method: 'POST', sansCookie: true, body: { cle: 'cle-deux-1234567', nom: 'Paul Durand', email: 'paul@exemple.fr', tel: '0700000001', lignes: [ligne] } });
    const id2 = (await call('/api/admin/remarketing')).j.paniers.find(x => x.contact.email === 'paul@exemple.fr').id;
    const r2 = await call('/api/admin/remarketing/' + id2 + '/action', { method: 'POST', body: { quoi: 'relancer' } });
    assert.equal(r2.j.email, 'envoyé'); assert.equal(r2.j.sms, 'case des offres non cochée');
    const jt = DIF.jeton(await (async () => (await store.get('_secret/desinscription')).v)(), 'panier|' + id2);
    const pg = await fetch(base + '/relance/stop?p=' + id2 + '&t=' + jt).then(x => x.text());
    assert.match(pg, /Ne plus recevoir de rappel/);
    await fetch(base + '/relance/stop?p=' + id2 + '&t=' + jt, { method: 'POST' });
    assert.equal((await store.get('paniers/' + id2)).statut, 'stop');
    assert.equal((await call('/api/admin/remarketing/' + id2 + '/action', { method: 'POST', body: { quoi: 'relancer' } })).status, 400);
    /* remise choisie pour UNE relance d'UN client depuis la liste + marge + « Voir son devis » (Jean-Luc, 2026-12-07) */
    await call('/api/paniers', { method: 'POST', sansCookie: true, body: { cle: 'cle-gros-devis-123', nom: 'Marie Gros', email: 'marie@exemple.fr', tel: '0622222222', offres: true, date: '2027-09-01', lignes: [{ ...ligne, qte: qte * 10 }] } });
    let lg = (await call('/api/admin/remarketing')).j.paniers.find(x => x.contact.email === 'marie@exemple.fr');
    assert.deepEqual(lg.aVenir.map(a => [a.etape, a.nom, a.perso]), [[1, 'Simple rappel, sans remise', false], [2, '−10 %', false]]);
    if (p.coutCents != null) { assert.ok(lg.marge.connu); assert.equal(typeof lg.marge.pct, 'number'); }
    assert.equal((await call('/api/admin/remarketing/' + lg.id + '/offre', { method: 'POST', body: { i: 1, offre: { type: 'pct', valeur: 33 } } })).status, 400, 'remise hors liste refusée');
    assert.equal((await call('/api/admin/remarketing/' + lg.id + '/offre', { method: 'POST', body: { i: 1, offre: { type: 'pct', valeur: 50 } } })).j.nom, '−50 %');
    assert.equal((await call('/api/admin/remarketing/' + lg.id + '/offre', { method: 'POST', body: { i: 0, offre: { type: 'pct', valeur: 15 } } })).j.nom, '−15 %');
    lg = (await call('/api/admin/remarketing')).j.paniers.find(x => x.contact.email === 'marie@exemple.fr');
    assert.deepEqual(lg.aVenir.map(a => [a.nom, a.perso]), [['−15 %', true], ['−50 %', true]]);
    const tg = Date.parse((await store.get('paniers/' + lg.id)).majLe), nAv = (await outbox()).length;
    await rmk.tour(creneau(tg + 25 * 36e5));
    const mails = (await outbox()).slice(nAv).filter(x => x.kind === 'email');
    assert.equal(mails.length, 1); assert.match(mails[0].payload.htmlContent, /−15 % sur votre commande/, 'le simple rappel devient une relance avec la remise choisie');
    assert.equal((await call('/api/admin/remarketing/' + lg.id + '/offre', { method: 'POST', body: { i: 0, offre: null } })).status, 400, 'relance déjà partie : plus modifiable');
    assert.equal((await call('/api/admin/remarketing/' + lg.id + '/offre', { method: 'POST', body: { i: 1, offre: null } })).j.nom, '−10 %', 'retour au réglage général');
    const dv = await call('/api/admin/remarketing/' + lg.id + '/devis');
    const dvh = await dv.r.text();
    assert.equal(dv.status, 200); assert.match(dvh, /Devis estimé de Marie GROS/); assert.match(dvh, /Remise −50 %/); assert.match(dvh, /Marge HT/);
    assert.equal((await fetch(base + '/api/admin/remarketing/' + lg.id + '/devis')).status, 401, 'interne : connexion obligatoire');
    /* plateaux repas : jamais de relance, ni automatique ni à la main (Jean-Luc, 2026-12-06) */
    const SR = require('../server/sans-relance');
    const pl = c.produits.find(x => x.statut !== 'masque' && x.prixCents > 0 && SR.estLignePlateau({}, x) && x.rubrique === 'plateaux-repas');
    assert.ok(pl, 'un plateau repas au catalogue');
    await call('/api/paniers', { method: 'POST', sansCookie: true, body: { cle: 'cle-plateaux-12345', nom: 'Jean Test', email: 'jean@exemple.fr', tel: '0611111111', offres: true, date: '2027-06-12', lignes: [{ slug: pl.slug, qte: 10 }] } });
    const lp = (await call('/api/admin/remarketing')).j.paniers.find(x => x.contact.email === 'jean@exemple.fr');
    assert.equal(lp.type, 'plateaux'); assert.equal(lp.prochaine, null); assert.match(lp.sansRelance, /Plateaux repas/);
    const pourJean = async () => (await outbox()).filter(x => JSON.stringify(x.payload).match(/jean@exemple|611111111/)).length;
    const avantPl = await pourJean(), tp = Date.parse((await store.get('paniers/' + lp.id)).majLe);
    await rmk.tour(creneau(tp + 25 * 36e5)); await rmk.tour(creneau(tp + 73 * 36e5));
    assert.equal(await pourJean(), avantPl, 'aucun e-mail ni SMS pour des plateaux repas');
    assert.equal((await call('/api/admin/remarketing/' + lp.id + '/action', { method: 'POST', body: { quoi: 'relancer' } })).status, 400);
    /* page Confidentialité : paragraphe RGPD */
    assert.match(await fetch(base + '/confidentialite').then(x => x.text()), /Sélections non envoyées et rappels/);
    /* effacée après 90 jours */
    await rmk.tour(Date.now() + 91 * 864e5);
    assert.equal((await store.list('paniers')).length, 0);
  } finally { srv.close(); }
});
