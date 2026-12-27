'use strict';
/* Relance anniversaire (Jean-Luc, 2026-11-30) : clients dont l'anniversaire revient (fête chez nous l'an dernier, date de naissance),
   e-mail « Bientôt votre anniversaire » + 10 % offerts, délais réglables, envoi automatique ou à la main, désinscription, historique. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const DIF = require('../server/diffusion');
const RA = require('../server/relance-anniv');
const { sha } = require('../server/util');

test('calcul : date retenue, âge, exclusions', () => {
  const R = RA.normaliser({});
  assert.equal(R.actif, false, 'arrêté tant que Jean-Luc ne l’active pas');
  assert.deepEqual(R.etapes.map(e => [e.actif, e.delaiJ, e.canaux]), [[true, 30, 'email'], [true, 10, 'email']]);
  assert.deepEqual([R.offre.type, R.offre.valeur], ['pct', 10]);
  const clients = new Map([
    ['a', { nom: 'Alexandra MARTIN', email: 'a@x.fr' }],
    ['b', { nom: 'Paul DURAND', email: 'p@x.fr', naissance: '1980-01-20' }],
    ['c', { nom: 'Zoé ROUX', email: 'z@x.fr', nePasContacter: true }],
    ['d', { nom: 'Luc BLANC', email: 'l@x.fr' }],
    ['e', { nom: 'Eve NOIR', email: 'e@x.fr' }],
  ]);
  const affaires = [
    { clientId: 'a', evenement: 'Anniversaire', statut: 'gagnee', dateEvt: '2022-01-08', age: '40' },
    { clientId: 'a', evenement: 'Anniversaire', statut: 'gagnee', dateEvt: '2025-01-11', age: '' },
    { clientId: 'b', evenement: 'Anniversaire', statut: 'gagnee', dateEvt: '2024-01-27' },
    { clientId: 'c', evenement: 'Anniversaire', statut: 'gagnee', dateEvt: '2024-01-15' },
    { clientId: 'd', evenement: 'Anniversaire', statut: 'gagnee', dateEvt: '2024-01-18' },
    { clientId: 'd', evenement: 'Mariage', statut: 'gagnee', dateEvt: '2027-06-01' },
    { clientId: 'e', evenement: 'Mariage', statut: 'gagnee', dateEvt: '2024-01-18' },
  ];
  const L = RA.calculer({ clients, affaires, R, aujourdHui: '2026-12-01' });
  const by = Object.fromEntries(L.map(x => [x.id, x]));
  assert.equal(by.e, undefined, 'un mariage n’est pas un anniversaire');
  assert.equal(by.a.date, '2027-01-11', 'dernière fête connue'); assert.equal(by.a.dans, 41); assert.equal(by.a.age, 45, '40 ans en 2022 → 45 en 2027'); assert.equal(by.a.fetes, 2);
  assert.equal(by.b.date, '2027-01-20', 'la date de naissance passe avant la fête'); assert.equal(by.b.age, 47); assert.equal(by.b.source, 'Date de naissance');
  assert.equal(by.c.bloque, 'Ne pas contacter');
  assert.match(by.d.bloque, /Événement prévu/);
  /* délais : relance 1 (30 j) due entre 30 et 23 jours avant, relance 2 (10 j) entre 10 et 3 jours avant */
  assert.equal(RA.etapeDue({ dans: 41 }, R), null);
  assert.equal(RA.etapeDue({ dans: 30 }, R).i, 0);
  assert.equal(RA.etapeDue({ dans: 20 }, R), null, 'trop tard pour la relance 1, trop tôt pour la 2');
  assert.equal(RA.etapeDue({ dans: 9, suivi: { envois: { 0: { emailAt: 'x' } } } }, R).i, 1);
  assert.equal(RA.etapeDue({ dans: 1 }, R), null, 'jamais « bientôt votre anniversaire » la veille');
  assert.deepEqual(RA.prochaineRelance({ dans: 41, date: '2027-01-11' }, R), { etape: 1, le: '2026-12-12', due: false });
  /* textes */
  const m = RA.message(R.etapes[0], { ...by.a, prenom: 'Alexandra' }, { offre: { type: 'pct', valeur: 10 }, lien: 'https://x/a/ABC', finOffre: '2027-01-15T21:59:59Z' });
  assert.equal(m.email.objet, 'Alexandra, bientôt votre anniversaire 🎂');
  assert.match(m.email.corps, /Vous aviez fêté votre anniversaire avec Magnolia Traiteur en janvier 2025/);
  assert.match(m.email.corps, /\(lundi 11 janvier\)/); assert.match(m.email.corps, /\*\*−10 % sur votre commande\*\*, jusqu’au vendredi 15 janvier/);
  assert.match(m.sms, /-10 % sur votre commande/); assert.match(m.sms, /https:\/\/x\/a\/ABC/);
  assert.equal(RA.prochaineDate('2024-02-29', '2027-01-01').date, '2027-02-28');
});

test('parcours : liste, essai, envoi à la main, lien de l’offre, demande avec −10 %, historique, désinscription, envoi auto', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const env = { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' };
  const log = { log() {}, warn() {}, error() {}, info() {} };
  const { createApp } = require('../server/index');
  const app = await createApp({ env, noTimers: true, log });
  const srv = app.listen(0); const base = 'http://127.0.0.1:' + srv.address().port; let cookie = '';
  const call = async (u, { method = 'GET', body, sansCookie } = {}) => { const r = await fetch(base + u, { method, redirect: 'manual', headers: { 'content-type': 'application/json', 'x-mg': '1', cookie: sansCookie ? '' : cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc && !sansCookie) cookie = sc.split(';')[0]; return { status: r.status, j: await r.clone().json().catch(() => ({})), r }; };
  const store = app.locals.store, ra = app.locals.relanceAnniv;
  const outbox = async () => (await store.list('_outbox')).map(x => x.data).filter(x => (x.payload?.tags || []).includes('relance-anniversaire') || x.payload?.tag === 'relance-anniversaire');
  const jour = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  const ilYa = (n, ans) => { const d = new Date(Date.now() + n * 864e5); d.setUTCFullYear(d.getUTCFullYear() - ans); return d.toISOString().slice(0, 10); };
  try {
    await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } });
    await store.set('clients/c_alex', { id: 'c_alex', nom: 'Alexandra MARTIN', email: 'alex@exemple.fr', tel: '06 12 34 56 78' });
    await store.set('clients/c_paul', { id: 'c_paul', nom: 'Paul DURAND', email: 'paul@exemple.fr' });
    await store.set('_clientemail/' + sha('alex@exemple.fr'), { id: 'c_alex' });
    await store.set('affaires/a1', { id: 'a1', clientId: 'c_alex', evenement: 'Anniversaire', statut: 'gagnee', dateEvt: ilYa(28, 1), age: '40' });
    await store.set('affaires/a2', { id: 'a2', clientId: 'c_paul', evenement: 'Anniversaire', statut: 'gagnee', dateEvt: ilYa(29, 2) });
    let d = (await call('/api/admin/relance-anniv')).j;
    assert.equal(d.candidats.length, 2); assert.equal(d.reglages.actif, false);
    const alex = d.candidats.find(x => x.id === 'c_alex');
    assert.equal(alex.age, 41); assert.equal(alex.prochaine.due, true);
    /* envoi automatique arrêté : rien ne part */
    await ra.tour(Date.now()); assert.equal((await outbox()).length, 0);
    /* aperçu + essai (seulement à moi) */
    const ap = (await call('/api/admin/relance-anniv/apercu', { method: 'POST', body: { i: 0, reglages: d.reglages } })).j;
    assert.match(ap.html, /Bientôt votre anniversaire/); assert.match(ap.html, /fete-confettis\.jpg/); assert.doesNotMatch(ap.html, /Norvège|Villebon/, 'pas d’adresse postale (Jean-Luc 2026-12-01)'); assert.match(ap.html, /www\.magnoliatraiteur\.fr/); assert.match(ap.html, /Livraison 7 j\/7 sur Paris et toute l’Île-de-France/); assert.match(ap.sms.texte, /STOP au 36173$/);
    const es = (await call('/api/admin/relance-anniv/essai', { method: 'POST', body: { i: 0, reglages: d.reglages, email: 'moi@magnolia.test' } })).j;
    assert.equal(es.email, 'envoyé');
    let ob = await outbox(); assert.equal(ob.length, 1); assert.equal(ob[0].payload.to[0].email, 'moi@magnolia.test'); assert.match(ob[0].payload.subject, /^\[ESSAI\]/);
    assert.equal(((await store.get('clients/c_alex')).journal || []).length, 0, 'un essai ne touche pas les fiches');
    /* envoi à la main à Alexandra */
    const env1 = (await call('/api/admin/relance-anniv/envoyer', { method: 'POST', body: { ids: ['c_alex'], etape: 0 } })).j;
    assert.equal(env1.envoyes, 1); assert.equal(env1.emails, 1);
    ob = await outbox(); assert.equal(ob.length, 2);
    const mail = ob.find(x => x.payload.to[0].email === 'alex@exemple.fr').payload;
    assert.equal(mail.subject, 'Alexandra, bientôt votre anniversaire 🎂');
    assert.match(mail.htmlContent, /−10 % sur votre commande/); assert.match(mail.headers['List-Unsubscribe'], /\/desinscription\?c=c_alex/);
    const code = mail.htmlContent.match(/\/a\/(A[\w-]+)/)[1];
    const fiche = await store.get('clients/c_alex');
    assert.match(fiche.journal[0].texte, /Relance anniversaire 1 envoyée par e-mail : −10 %/); assert.equal(fiche.journal[0].type, 'anniv');
    const hist = (await call('/api/admin/actions/historique-client/c_alex')).j;
    assert.ok(JSON.stringify(hist).includes('Relance anniversaire'));
    /* pas deux fois la même relance */
    assert.equal((await call('/api/admin/relance-anniv/envoyer', { method: 'POST', body: { ids: ['c_alex'], etape: 0 } })).j.envoyes, 0);
    /* lien de l'offre → accueil avec ?offre=, reprise : offre anniversaire + coordonnées */
    const red = await call('/a/' + code, { sansCookie: true });
    assert.equal(red.status, 302); assert.equal(red.r.headers.get('location'), '/?offre=' + code);
    const rep = (await call('/api/paniers/reprise/' + code, { sansCookie: true })).j;
    assert.equal(rep.offre.type, 'pct'); assert.equal(rep.offre.valeur, 10); assert.equal(rep.offre.anniversaire, true); assert.equal(rep.contact.email, 'alex@exemple.fr');
    /* demande envoyée avec le code : −10 % appliqués */
    const c = await app.locals.catalogue.get();
    const p = c.produits.find(x => x.prixCents > 0 && x.statut !== 'masque' && !x.aCompleter && !(x.groupes || []).length && x.rubrique !== 'personnel' && x.rubrique !== 'lieux');
    const qte = Math.max(20, p.min || 1);
    const ligne = { key: p.slug, slug: p.slug, titre: p.titre, qte, min: p.min, unite: p.unite, prixCents: p.prixCents };
    const dem = await call('/api/demandes', { method: 'POST', sansCookie: true, body: { nom: 'Alexandra Martin', email: 'alex@exemple.fr', tel: '0612345678', evenement: 'Anniversaire', date: jour(28), invites: 30, cp: '91140', ville: 'Villebon-sur-Yvette', rgpd: 'on', lignes: [ligne], reprise: code } });
    assert.equal(dem.status, 200);
    const dm = (await store.list('demandes')).map(x => x.data).find(x => x.contact?.email === 'alex@exemple.fr');
    const base0 = dm.lignes.reduce((t, l) => t + l.totalCents, 0);
    assert.equal(dm.promoMontants.find(x => x.id === 'relance').cents, Math.round(base0 * 0.1)); assert.equal(dm.relance.panierId, 'anniv:c_alex');
    d = (await call('/api/admin/relance-anniv')).j;
    assert.equal(d.stats.demandes, 1); assert.equal(d.stats.clics, 1); assert.equal(d.stats.relances, 1);
    assert.equal(d.candidats.find(x => x.id === 'c_alex').bloque, 'Événement prévu le ' + jour(28), 'elle a fait sa demande : plus de relance');
    /* désinscription de Paul : plus d'e-mail */
    const jt = DIF.jeton((await store.get('_secret/desinscription')).v, 'c_paul');
    await fetch(base + '/desinscription?c=c_paul&t=' + jt, { method: 'POST' });
    const env2 = (await call('/api/admin/relance-anniv/envoyer', { method: 'POST', body: { ids: ['c_paul'], etape: 0 } })).j;
    assert.equal(env2.envoyes, 0); assert.match(env2.ignores[0], /désinscrit/);
    /* « Ne pas relancer ce client » puis reprise */
    await call('/api/admin/relance-anniv/client/c_paul', { method: 'POST', body: { quoi: 'stop' } });
    assert.equal((await call('/api/admin/relance-anniv')).j.candidats.find(x => x.id === 'c_paul').bloque, 'Relance arrêtée pour ce client');
    await call('/api/admin/relance-anniv/client/c_paul', { method: 'POST', body: { quoi: 'reprendre' } });
    /* « Ne plus relancer » les clients cochés (Jean-Luc, 2026-12-27) */
    const nbAvant = (await outbox()).length;
    await store.set('clients/c_mal', { id: 'c_mal', nom: 'Marc PETIT', email: 'marc@exemple.fr' });
    await store.set('affaires/a9', { id: 'a9', clientId: 'c_mal', evenement: 'Anniversaire', statut: 'gagnee', ajouteLe: '2025-01-10', dateEvt: ilYa(28, 1) });
    assert.equal((await call('/api/admin/relance-anniv/retirer', { method: 'POST', body: { ids: [] } })).status, 400);
    assert.equal((await call('/api/admin/relance-anniv/retirer', { method: 'POST', body: { ids: ['c_mal', 'c_mal', 'inconnu'] } })).j.retires, 1);
    const mal = await store.get('clients/c_mal');
    assert.equal(mal.nom, 'Marc PETIT', 'la fiche client reste'); assert.equal(mal.relanceAnnivStop, true); assert.match(mal.journal[0].texte, /Retiré des relances anniversaire/);
    assert.equal((await call('/api/admin/relance-anniv/envoyer', { method: 'POST', body: { ids: ['c_mal'], etape: 0 } })).j.envoyes, 0);
    const ua = (await call('/api/admin/relance-un-an?mois=2025-01')).j.personnes.find(x => x.id === 'c_mal');
    assert.equal(ua.arrete, true); assert.equal(ua.bloque, 'Relance arrêtée pour ce client');
    assert.equal((await call('/api/admin/relance-un-an/envoyer', { method: 'POST', body: { mois: '2025-01', ids: ['c_mal'] } })).j.envoyes, 0);
    assert.equal((await outbox()).length, nbAvant, 'aucun message parti');
    /* envoi automatique en marche : un nouveau client à 30 jours reçoit la relance 1, une seule fois */
    await store.set('clients/c_lea', { id: 'c_lea', nom: 'Léa PETIT', email: 'lea@exemple.fr' });
    await store.set('affaires/a3', { id: 'a3', clientId: 'c_lea', evenement: 'ANNIVERSAIRE', statut: 'gagnee', dateEvt: ilYa(30, 1) });
    assert.equal((await call('/api/admin/relance-anniv/reglages', { method: 'PUT', body: { ...d.reglages, actif: true } })).status, 200);
    const midi = (() => { for (let t = Date.now(); ; t += 15 * 6e4) { const h = DIF.heureParis(new Date(t)).heure; if (h >= 10 && h < 19 && DIF.heureParis(new Date(t)).jour === DIF.heureParis().jour) return t; if (t > Date.now() + 864e5) return null; } })();
    if (midi) {
      const n0 = (await outbox()).length;
      await ra.tour(midi);
      const nouveaux = (await outbox()).slice(n0);
      assert.deepEqual(nouveaux.map(x => x.payload.to[0].email), ['lea@exemple.fr'], 'Paul est désinscrit, Alexandra a fait sa demande');
      await ra.tour(midi + 30 * 6e4);
      assert.equal((await outbox()).length, n0 + 1, 'pas de doublon');
    }
  } finally { srv.close(); }
});
