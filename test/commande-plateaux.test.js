'use strict';
/* sacs individuels (2026-12-08) : un prénom par plateau, obligatoire pour une commande de plateaux en ligne */
const sacs = b => b && b.plateaux && Array.isArray(b.lignes) && !b.sansSacs ? { ...b, lignes: b.lignes.map(l => l && !l.prenoms ? { ...l, prenoms: Array.from({ length: Math.max(0, Math.round(+l.qte || 0)) }, (_, i) => 'Invité ' + (i + 1)) } : l) } : b;
/* Commande directe des plateaux repas (Jean-Luc, 2026-12-01) : pas de demande de devis ; adresse complète, livraison entre 9 h et
   midi, commande la veille avant midi, paiement par virement (carte dès qu'un lien est branché) ; la cuisine est prévenue. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const CMDP = require('../server/commande-plateaux');

test('date minimale : demain avant midi, après-demain après midi (heure de Paris)', () => {
  assert.equal(CMDP.dateMin(Date.parse('2026-12-01T10:30:00Z')), '2026-12-02'); /* 11 h 30 à Paris */
  assert.equal(CMDP.dateMin(Date.parse('2026-12-01T11:30:00Z')), '2026-12-03'); /* 12 h 30 à Paris */
});

test('commande de plateaux repas : commande validée, page de règlement, cuisine prévenue, sans devis à signer', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const envois = [];
  const brevo = { live: false, async sendEmail(o) { envois.push({ k: 'email', ...o }); return { test: true }; }, async sendSms(o) { envois.push({ k: 'sms', ...o }); return { test: true }; } };
  const { createApp } = require('../server/index');
  const app = await createApp({ brevo, env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  const post = async (u, body) => { const r = await fetch(base + u, { method: 'POST', headers: { 'content-type': 'application/json', 'x-mg': '1' }, body: JSON.stringify(sacs(body)) }); return { status: r.status, j: await r.json() }; };
  const store = app.locals.store;
  try {
    const c = await app.locals.catalogue.get();
    const p = c.bySlug.get('plateau-repas-riviera');
    /* gamme de 8 plateaux (Jean-Luc, 2026-12-03) : les autres masqués, fruits de mer inchangé ; + le Panier de Bambou (vapeur), créé après */
    const vis = c.produits.filter(x => x.rubrique === 'plateaux-repas' && x.statut !== 'masque' && x.rangement !== 'plateaux-mer').map(x => x.slug).sort();
    assert.deepEqual(vis, ['plateau-repas-bistrot-du-chef', 'plateau-repas-du-jour', 'plateau-repas-jardin-de-canton', 'plateau-repas-jardin-potager', 'plateau-repas-palais-de-jaipur', 'plateau-repas-panier-de-bambou', 'plateau-repas-prestige', 'plateau-repas-riviera', 'plateau-repas-soleil-accras', 'plateau-repas-case-creole', 'plateau-repas-marche-creole', 'plateau-repas-pause-lotus', ...require('../server/plateaux-vegetariens').SLUGS, ...require('../server/plateaux-vegetariens-froids').SLUGS].sort()); /* + 4 végétariens et 2 végans (2026-12-03) */
    /* deux plateaux antillais tout composés (2026-12-03) : l'ancien à composer masqué, gardé, son adresse mène au nouveau */
    assert.equal(c.bySlug.get('plateau-repas-soleil-des-iles').statut, 'masque'); assert.equal(c.bySlug.get('plateau-repas-soleil-des-iles').redirigeVers, '/plateaux-repas/plateau-repas-soleil-accras');
    for (const sl of ['plateau-repas-soleil-accras', 'plateau-repas-case-creole']) { const x = c.bySlug.get(sl); assert.equal(x.prixCents, 2390); assert.ok(!(x.groupes || []).some(g => ['entree', 'plat', 'dessert'].includes(g.id)), 'sans choix : ' + sl); }
    assert.ok(c.bySlug.get('plateau-repas-case-creole').allergenes.includes('Poissons'), 'accras de morue à la place des boudins (2026-12-08)');
    /* 2026-12-03 : plateau Marché créole (rougail saucisse) ; plateau à composer : « 2 samoussas » retiré, poulet boucané ajouté, photos des choix */
    assert.equal(c.bySlug.get('plateau-repas-marche-creole').prixCents, 2390);
    for (const sl of ['plateau-repas-case-creole', 'plateau-repas-marche-creole']) assert.ok(!c.bySlug.get(sl).photos.some(x => /gateau-a-lananas/.test(x.src)), 'pas de gâteau entier : ' + sl); { const ph = c.bySlug.get('plateau-repas-case-creole').photos.map(x => x.src); assert.equal(ph[0], '/site/c/antilles-vraies/colombo-poulet-2.webp'); assert.ok(!ph.some(x => /ananas|gateau|2-boudins/.test(x)), 'Case créole : ni gâteau ni retouche'); }
    { const g = c.bySlug.get('plateau-repas-soleil-des-iles').groupes; const e = g.find(x => x.id === 'entree'), pl = g.find(x => x.id === 'plat');
      assert.ok(!e.options.some(o => o.label === '2 samoussas')); assert.ok(pl.options.some(o => o.label === 'Cuisse de poulet boucané et son riz'));
      for (const o of [...e.options, ...pl.options]) assert.ok(o.photos?.length && fs.existsSync(path.join(__dirname, '..', 'public', o.photos[0])), 'photo : ' + o.label); }
    assert.equal(c.bySlug.get('plateau-repas-fjord').redirigeVers, '/plateaux-repas'); assert.notEqual(c.bySlug.get('plateau-fruits-de-mer-pour-2').statut, 'masque');
    assert.equal(p.minCommandeCents, 10000, 'minimum 100 €');
    let date = CMDP.dateMin(); while ([0, 6].includes(CMDP.jourSemaine(date))) date = new Date(Date.parse(date + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10); /* plateaux français : pas livrés le samedi ni le dimanche */
    const ligne = { slug: p.slug, titre: p.titre, qte: 6, choix: {}, unite: 'plateau' };
    const base0 = { nom: 'marie dupont', email: 'marie@example.test', tel: '0611223344', societe: 'ACME', cp: '91140', ville: 'Villebon-sur-Yvette', km: 6, date, plateaux: true, lignes: [ligne] };
    /* plateaux repas et carte événementielle : jamais sur une même demande (Jean-Luc, 2026-12-08), avec ou sans commande directe */
    { const evt = c.produits.find(x => x.rubrique !== 'plateaux-repas' && x.statut !== 'masque' && x.prixCents > 0 && !CMDP.estCoffret(x));
      const lEvt = { slug: evt.slug, titre: evt.titre, qte: evt.min || 10, choix: {} };
      for (const pl of [true, false]) { const r = await post('/api/demandes', { ...base0, plateaux: pl, sansSacs: true, lignes: [{ ...ligne, prenoms: Array(6).fill('Marie') }, lEvt], adresse: '12 avenue de la Baltique', paiement: 'virement', cgv: true });
        assert.equal(r.status, 400, 'mélange refusé'); assert.match(r.j.error, /séparément/); }
      assert.ok(!CMDP.mixte([[lEvt, evt], [lEvt, evt]]) && !CMDP.mixte([[ligne, p], [ligne, p]]) && CMDP.mixte([[ligne, p], [lEvt, evt]])); }
    assert.equal((await post('/api/demandes', { ...base0, adresse: '' , paiement: 'virement', cgv: true })).status, 400, 'adresse obligatoire');
    assert.equal((await post('/api/demandes', { ...base0, adresse: '12 avenue de la Baltique', paiement: 'virement', cgv: false })).status, 400, 'CGV à accepter');
    assert.equal((await post('/api/demandes', { ...base0, adresse: '12 avenue de la Baltique', paiement: 'carte', cgv: true })).status, 400, 'pas de carte sans lien de paiement');
    const veille = new Date(Date.now()).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
    assert.equal((await post('/api/demandes', { ...base0, date: veille, adresse: '12 avenue de la Baltique', paiement: 'virement', cgv: true })).status, 400, 'pas de livraison le jour même');
    /* sacs individuels (Jean-Luc, 2026-12-08) : un prénom par plateau, obligatoire */
    const sansP = await post('/api/demandes', { ...base0, sansSacs: true, lignes: [{ ...ligne, prenoms: ['Marie', '', 'Paul'] }], adresse: '12 avenue de la Baltique', paiement: 'virement', cgv: true });
    assert.equal(sansP.status, 400, 'prénoms obligatoires'); assert.match(sansP.j.error, /prénom de chaque personne/);
    const r = await post('/api/demandes', { ...base0, lignes: [{ ...ligne, prenoms: ['marie', 'paul', 'Léa', 'Tom', 'Inès', 'jean-luc'] }], adresse: '12 avenue de la Baltique', complement: 'Bâtiment B, 2e étage', paiement: 'virement', cgv: true, creneau: 'Livraison entre 11 h et 12 h' });
    assert.equal(r.status, 200, JSON.stringify(r.j)); assert.ok(r.j.commande); assert.match(r.j.lien, /^\/devis\//);
    const dv = (await store.list('devis')).map(x => x.data).find(d => d.commandeDirecte);
    assert.equal(dv.statut, 'accepte'); assert.equal(dv.evenement.type, 'Plateau repas'); assert.equal(dv.evenement.invites, 6);
    assert.match(dv.lignes.find(l => l.produit === p.slug).detail, /Sacs au prénom de : Marie, Paul, Léa, Tom, Inès, Jean-Luc/, 'prénoms sur le devis');
    assert.equal(dv.evenement.horaire, 'Livraison entre 11 h et 12 h', 'créneau choisi (Jean-Luc, 2026-12-03)'); assert.match(dv.conditions, /entre 11 h et 12 h/); assert.match(dv.evenement.adresse, /Baltique · Bâtiment B/);
    assert.ok(dv.lignes.some(l => l.livraison && l.puCents === 0), 'livraison offerte dans les 8 km');
    const page = await (await fetch(base + r.j.lien)).text();
    assert.match(page, /Commande validée/); assert.match(page, /Règlement de votre commande/); assert.match(page, /Référence à indiquer/); assert.doesNotMatch(page, /Signer le devis/);
    assert.ok(envois.some(e => e.k === 'email' && e.to === 'marie@example.test' && /commande de plateaux repas/.test(e.subject)), 'confirmation au client');
    const dm = (await store.list('demandes')).map(x => x.data).find(d => d.commandePlateaux);
    assert.equal(dm.statut, 'commande'); assert.equal(dm.evenement.type, 'Plateau repas');
    /* espèces à la livraison (Jean-Luc, 2026-12-01) : appoint demandé, montant à encaisser pour le livreur, 1 000 € au plus */
    const trop = await post('/api/demandes', { ...base0, email: 'gros@example.test', lignes: [{ ...ligne, qte: 60 }], adresse: '1 rue A', paiement: 'especes', cgv: true });
    assert.equal(trop.status, 400, 'espèces limitées à 1 000 €'); assert.match(trop.j.error, /espèces/);
    const r2 = await post('/api/demandes', { ...base0, email: 'paul@example.test', adresse: '3 rue des Lilas', paiement: 'especes', cgv: true });
    assert.equal(r2.status, 200, JSON.stringify(r2.j));
    const d2 = (await store.list('devis')).map(x => x.data).find(d => d.commandeDirecte?.paiement === 'especes');
    assert.ok(d2.paiementDemande.especesCents > 0); assert.ok(d2.paiementDemande.sansCaution);
    const page2 = await (await fetch(base + r2.j.lien)).text();
    assert.match(page2, /Paiement en espèces à la livraison/); assert.match(page2, /appoint/); assert.doesNotMatch(page2, /Référence à indiquer/);
    assert.ok(envois.some(e => e.k === 'sms' && /especes au livreur/.test(e.content) && /appoint/.test(e.content)), 'SMS au client');
    /* frais fixes par zone (Jean-Luc, 2026-12-03) : 8-15 km 15 €, 15-25 km 29 € (min 200 €), au-delà sur devis */
    const liv = async rep => (await store.list('devis')).map(x => x.data).find(d => d.numero === rep.j.numero)?.lignes.find(l => l.livraison);
    /* minimum : 3 plateaux OU 100 € (Jean-Luc, 2026-12-03) : 3 plateaux à 71,70 € passent, 2 plateaux non */
    const m2 = await post('/api/demandes', { ...base0, email: 'm2@example.test', lignes: [{ ...ligne, qte: 2 }], adresse: '1 rue M', paiement: 'virement', cgv: true });
    assert.equal(m2.status, 400); assert.match(m2.j.error, /3 plateaux ou 100 €/);
    const m3 = await post('/api/demandes', { ...base0, email: 'm3@example.test', lignes: [{ ...ligne, qte: 3 }], adresse: '1 rue M', paiement: 'virement', cgv: true });
    assert.equal(m3.status, 200, JSON.stringify(m3.j));
    const z1 = await post('/api/demandes', { ...base0, email: 'z1@example.test', km: 30, adresse: '1 rue Z1', paiement: 'virement', cgv: true });
    assert.equal(z1.status, 200, JSON.stringify(z1.j));
    const l1 = await liv(z1); assert.equal(l1.puCents, 1500); assert.equal(l1.qte, 1); assert.equal(l1.unite, 'livraison'); assert.doesNotMatch(l1.detail + l1.designation, /forfait/i); assert.match(l1.detail, /de 8 à 15 km/);
    /* minimum 100 € aussi de 15 à 25 km (Jean-Luc, 2026-12-03 : démarrage à 100 € partout) */
    const z2 = await post('/api/demandes', { ...base0, email: 'z2@example.test', km: 50, lignes: [{ ...ligne, qte: 5 }], adresse: '1 rue Z2', paiement: 'virement', cgv: true });
    assert.equal(z2.status, 200, JSON.stringify(z2.j)); assert.equal((await liv(z2)).puCents, 2900);
    const z3 = await post('/api/demandes', { ...base0, email: 'z3@example.test', km: 70, adresse: '1 rue Z3', paiement: 'virement', cgv: true });
    assert.equal(z3.status, 400, 'au-delà de 25 km : sur devis'); assert.match(z3.j.error, /sur devis/);
    const PCMD = require('../server/plateaux-commandes');
    const cmd = PCMD.commandeDepuis({ devis: d2, bySlug: c.bySlug });
    /* interrupteur du back-office : espèces désactivées → le choix disparaît et le site refuse */
    assert.match(await (await fetch(base + '/ma-selection')).text(), /value="especes"/);
    await store.set('site/reglages', { ...((await store.get('site/reglages')) || {}), especesPlateaux: false }); app.locals.catalogue.invalidate();
    assert.doesNotMatch(await (await fetch(base + '/ma-selection')).text(), /value="especes"/);
    assert.equal((await post('/api/demandes', { ...base0, email: 'zoe@example.test', adresse: '5 rue B', paiement: 'especes', cgv: true })).status, 400, 'espèces désactivées');
    /* paiement client en compte : même interrupteur (Jean-Luc, 2026-12-05) */
    assert.match(await (await fetch(base + '/ma-selection')).text(), /value="compte"/);
    await store.set('site/reglages', { ...((await store.get('site/reglages')) || {}), comptePlateaux: false }); app.locals.catalogue.invalidate();
    assert.doesNotMatch(await (await fetch(base + '/ma-selection')).text(), /value="compte"|data-pl-code/);
    { const rc = await post('/api/demandes', { ...base0, email: 'cpt@example.test', adresse: '5 rue C', paiement: 'compte', codeCompte: 'ABCDEF', cgv: true }); assert.equal(rc.status, 400); assert.match(rc.j.error, /client en compte n’est plus proposé/); }
    await store.set('site/reglages', { ...((await store.get('site/reglages')) || {}), comptePlateaux: true }); app.locals.catalogue.invalidate();
    { const rc = await post('/api/demandes', { ...base0, email: 'cpt@example.test', adresse: '5 rue C', paiement: 'compte', codeCompte: 'ABCDEF', cgv: true }); assert.equal(rc.status, 400); assert.match(rc.j.error, /code « client en compte » n’est pas reconnu/, 'réservé aux clients en compte'); }
    /* rupture de stock (CRM › Plateaux repas) : le plateau disparaît de la page et ne peut plus être commandé */
    const pid = (await store.list('produits')).find(x => x.data?.slug === p.slug).id;
    assert.match(await (await fetch(base + '/plateaux-repas')).text(), /plateau-repas-riviera/);
    await store.set('produits/' + pid, { ...(await store.get('produits/' + pid)), rupture: true }); app.locals.catalogue.invalidate();
    assert.doesNotMatch(await (await fetch(base + '/plateaux-repas')).text(), /plateau-repas-riviera/);
    const rp = await post('/api/demandes', { ...base0, email: 'rupt@example.test', adresse: '7 rue C', paiement: 'virement', cgv: true });
    assert.equal(rp.status, 400); assert.match(rp.j.error, /plus disponible/);
    assert.equal((await fetch(base + '/plateaux-repas/plateau-repas-riviera', { redirect: 'manual' })).status, 302);
    await store.set('produits/' + pid, { ...(await store.get('produits/' + pid)), rupture: false }); app.locals.catalogue.invalidate();
    assert.equal(cmd.paiement, 'especes'); assert.match(PCMD.smsTexte(cmd, 'livraison'), /A ENCAISSER EN ESPECES/); assert.match(PCMD.corpsHtml(cmd, 'livraison'), /À encaisser en espèces/);
  } finally { srv.close(); }
});
