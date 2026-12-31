'use strict';
/* Nettoyage (120 €) et régisseur (220 €) ajoutés pour chaque lieu qui ne les comprend pas (Jean-Luc, 2026-12-31) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const FL = require('../public/js/frais-lieu.js');
const SEC = require('../public/js/devis-sections.js');
const D = require('../server/devis'), LS = require('../server/lieu-seul'), DSEP = require('../server/devis-separes'), PREP = require('../server/prepa'), PH = require('../server/planning-heures');

const tito = { slug: 'le-loft-de-tito', nom: 'Le Loft de Tito', description: 'Un beau loft.', equipements: ['Sono'] };
const aurora = { slug: 'la-peniche-aurora', nom: 'La Péniche Aurora' };
const nicolas = { slug: 'la-peniche-de-nicolas', nom: 'Le Loft flottant de Nicolas', description: 'Tout près de Paris. Le régisseur et les frais de nettoyage sont inclus dans le tarif.' };
const lieux = [tito, aurora, nicolas];
const loc = l => ({ designation: 'Privatisation · ' + l.nom, qte: 1, unite: 'forfait', puCents: 264000, coutCents: 186000, tva: 20, produit: 'lieu-' + l.slug });
const buffet = { designation: 'Buffet', qte: 20, puCents: 2000, tva: 10, produit: 'buffet-x' };
const frais = L => L.filter(l => l.fraisLieu).map(l => l.fraisType[0] + ':' + l.fraisLieu + ':' + l.puCents);

test('compris ou non : texte de la fiche, puis choix de l’équipe', () => {
  assert.equal(FL.compris(nicolas, 'nettoyage'), true); assert.equal(FL.compris(nicolas, 'regisseur'), true);
  assert.equal(FL.compris(tito, 'nettoyage'), false);
  for (const d of ['Nettoyage non compris.', 'Frais de nettoyage en supplément.', 'Le ménage est à votre charge.', 'Notre régisseur vous attendra devant.']) { assert.equal(FL.compris({ description: d }, 'nettoyage'), false, d); assert.equal(FL.compris({ description: d }, 'regisseur'), false, d); }
  assert.equal(FL.compris({ equipements: ['Régisseur'] }, 'regisseur'), true); assert.equal(FL.compris({ equipements: ['Nettoyage non compris'] }, 'nettoyage'), false);
  assert.equal(FL.compris({ ...nicolas, regisseurInclus: 'non' }, 'regisseur'), false); assert.equal(FL.compris({ ...tito, nettoyageInclus: 'oui' }, 'nettoyage'), true);
});

test('chaque lieu a ses frais, séparément, et une seule fois', () => {
  const r = FL.poser([loc(tito), loc(nicolas), loc(aurora), buffet], { lieux });
  assert.deepEqual(frais(r.lignes), ['n:le-loft-de-tito:12000', 'r:le-loft-de-tito:22000', 'n:la-peniche-aurora:12000', 'r:la-peniche-aurora:22000']);
  const r2 = FL.poser(r.lignes, { lieux, faits: r.faits }); assert.equal(r2.lignes, r.lignes); assert.equal(r2.faits, r.faits);
  assert.deepEqual(frais(FL.poser([loc({ ...tito, nettoyageInclus: 'oui' })], { lieux: [{ ...tito, nettoyageInclus: 'oui' }] }).lignes), ['r:le-loft-de-tito:22000']);
  assert.match(r.lignes.find(l => l.fraisType === 'regisseur').detail, /^Forfait de 7 heures de prestation\. /); /* Jean-Luc, 2026-12-31 */
  /* ligne retirée à la main : ne revient pas ; lieu retiré : ses frais aussi */
  const sans = r.lignes.filter(l => l.fraisType !== 'regisseur'); assert.equal(FL.poser(sans, { lieux, faits: r.faits }).lignes, sans);
  assert.deepEqual(frais(FL.poser(r.lignes.filter(l => l.produit !== 'lieu-le-loft-de-tito'), { lieux, faits: r.faits }).lignes), ['n:la-peniche-aurora:12000', 'r:la-peniche-aurora:22000']);
});

test('pas de doublon avec un régisseur à l’heure ou un nettoyage déjà notés ; rien sans location', () => {
  const heure = { designation: 'Régisseur', qte: 5, unite: 'heure', puCents: 4320, produit: 'regisseur', personnel: true };
  assert.deepEqual(frais(FL.poser([loc(tito), heure], { lieux }).lignes), ['n:le-loft-de-tito:12000']);
  assert.deepEqual(frais(FL.poser([loc(tito), loc(aurora), heure, { designation: 'Forfait ménage', puCents: 9000, qte: 1 }], { lieux }).lignes), ['n:la-peniche-aurora:12000', 'r:la-peniche-aurora:22000']);
  const L = [buffet, { designation: 'Livraison Péniche Aurora', puCents: 100, livraison: true }]; assert.equal(FL.poser(L, { lieux }).lignes, L);
  assert.equal(frais(FL.poser([{ designation: 'Privatisation · La Péniche Aurora', puCents: 348000, qte: 1 }], { lieux }).lignes).length, 2);
  assert.equal(frais(FL.poser([{ designation: 'Cocktail à la Péniche Aurora', puCents: 348000, qte: 1 }], { lieux }).lignes).length, 0);
});

test('devis séparés, remise, verrou du prix, lieu seul, bon, heures', () => {
  const { lignes } = FL.poser([loc(tito), buffet], { lieux });
  const c = DSEP.couper(lignes, () => null); assert.equal(c.lieu.filter(l => l.fraisLieu).length, 2); assert.equal(c.traiteur.some(l => l.fraisLieu), false);
  assert.equal(D.lignesVendues([{ ...loc(tito), puCents: 0 }, ...lignes.filter(l => l.fraisLieu)]).length, 0);
  const triche = lignes.map(l => l.fraisType === 'regisseur' ? { ...l, puCents: 100 } : l);
  assert.equal(D.verrouPersonnel(null, triche, {}, {}).find(l => l.fraisType === 'regisseur').puCents, 22000);
  /* quelqu'un est à envoyer : le bon et l'agenda restent ; nettoyage seul = toujours un lieu seul */
  const seuls = FL.poser([loc(tito)], { lieux }).lignes, noms = LS.nomsLieux(lieux);
  assert.equal(LS.lieuSeul({ lignes: seuls }, { noms }), false); assert.equal(LS.lieuSeul({ lignes: seuls.filter(l => l.fraisType !== 'regisseur') }, { noms }), true);
  const bon = PREP.bonDepuis({ devis: { id: 'v', lignes: seuls, evenement: {} }, bySlug: new Map() });
  assert.match(bon.personnelDevis.join(), /Régisseur · Le Loft de Tito × 1 forfait/);
  assert.match(PREP.infosRole({ ...bon, regisseurs: [{ nom: 'Ali' }] }, 'regisseurs').join(), /1 heure avant le client/);
  const ligne = av => ({ id: 'x', type: 'devisSigne', date: '2027-01-10', heure: '19:00', heureFin: '23:00', motif: '✅ DEVIS SIGNÉ D-1 //Ana DUPONT// Anniversaire', attendus: 1, personnelBon: [{ role: 'Régisseur', nom: 'Ali Ben', ...(av ? { avance: 60 } : {}) }] });
  const min = av => PH.calculer({ lignes: [ligne(av)], du: '2027-01-10', au: '2027-01-10' }).lignes[0].personnes[0].minutes;
  assert.equal(min(false), 240); assert.equal(min(true), 300);
});

test('serveur : devis en préparation complété, copie sans doublon, devis envoyé ou signé jamais changé ; fiche Régisseur', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-fl-'));
  const { createApp } = require('../server/index');
  const silence = { log() {}, warn() {}, error() {}, info() {} };
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, log: silence });
  const store = app.locals.store;
  const lx = (await store.list('lieux')).map(x => x.data).filter(l => l.statut !== 'masque' && !FL.compris(l, 'regisseur') && !FL.compris(l, 'nettoyage'))[0];
  const srv = app.listen(0), base = `http://127.0.0.1:${srv.address().port}`;
  try {
    const H = { 'content-type': 'application/json', 'x-mg': '1', origin: base };
    const r0 = await fetch(base + '/api/auth/login', { method: 'POST', headers: H, body: JSON.stringify({ email: 'chef@magnolia.test', password: 'mot-de-passe-essai' }) }).catch(() => null);
    const cookie = (r0?.headers.getSetCookie?.() || []).map(x => x.split(';')[0]).join('; ');
    for (const statut of ['brouillon', 'envoye', 'accepte']) await store.set('devis/v_' + statut, { id: 'v_' + statut, numero: 'T-' + statut, token: 't'.repeat(24) + statut, statut, evenement: { lieu: lx.nom }, lignes: [loc(lx)] });
    const lus = async s => (await store.get('devis/v_' + s)).lignes;
    assert.equal(frais(await lus('envoye')).length, 0); assert.equal(frais(await lus('accepte')).length, 0);
    const B = await store.get('devis/v_brouillon');
    assert.equal(D.totaux(B).ttcCents, 264000 + 34000);
    assert.deepEqual(B.lignes.map(l => l.designation), ['Lieu de réception', 'Privatisation · ' + lx.nom, 'Frais de nettoyage · ' + lx.nom, 'Personnel', 'Régisseur · ' + lx.nom]);
    await store.set('devis/v_brouillon', { ...B, lignes: B.lignes.filter(l => !l.fraisLieu) }); assert.equal(frais(await lus('brouillon')).length, 0);
    assert.match((await store.get('produits/regisseur')).extrait, /interlocuteur unique/);
    if (cookie) {
      const p = await fetch(base + '/api/admin/actions/dupliquer-devis/v_envoye', { method: 'POST', headers: { ...H, cookie }, body: '{}' }), j = await p.json();
      assert.equal(p.status, 200); assert.equal(frais((await store.get('devis/' + j.id)).lignes).length, 2);
      const u = await fetch(base + '/api/admin/devis/' + j.id, { method: 'PUT', headers: { ...H, cookie }, body: JSON.stringify(await store.get('devis/' + j.id)) });
      assert.equal(u.status, 200); assert.equal(frais((await store.get('devis/' + j.id)).lignes).length, 2);
    } else assert.fail('connexion impossible');
  } finally { srv.close(); }
});

test('nettoyage et régisseur du lieu : avis du lieu (pas de question sur le repas), rubrique du bon, pastille L', () => {
  const lignes = FL.poser([loc(tito)], { lieux }).lignes;
  assert.equal(require('../server/envoi-avis').genreDe([{ lignes }]).genre, 'lieu');
  const bon = PREP.bonDepuis({ devis: { id: 'v', lignes, evenement: {} }, bySlug: new Map() });
  assert.deepEqual(bon.lignes.filter(l => l.type === 'titre').map(l => l.theme), ['sanscuisine']);
  assert.equal(SEC.typeDevis({ lignes, evenement: { lieu: tito.nom } }, () => null, lieux), 'L');
});
