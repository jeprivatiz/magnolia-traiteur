'use strict';
/* Délai de 4 jours du traiteur et adresse complète de livraison (Jean-Luc, 2026-12-23) */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const D = require('../server/regles-traiteur');

const buffet = { slug: 'buffet', rubrique: 'cocktails-buffets' }, dj = { slug: 'dj', rubrique: 'musique-animations' }, plateau = { slug: 'plateau', rubrique: 'plateaux-repas' };
const bySlug = new Map([buffet, dj, plateau].map(p => [p.slug, p]));

test('règle : 4 jours pour le traiteur, heure de Paris, plateaux repas et DJ à part', () => {
  const now = Date.parse('2026-12-21T23:30:00Z'); /* déjà le 22 à Paris */
  assert.equal(D.dateMin({}, now), '2026-12-26');
  assert.equal(D.tropTard('2026-12-25', {}, now), true);
  assert.equal(D.tropTard('2026-12-26', {}, now), false);
  assert.equal(D.aDuTraiteur(['dj', 'plateau', 'inconnu'], bySlug), false);
  assert.equal(D.aDuTraiteur(['dj', 'buffet'], bySlug), true);
  assert.match(D.message({}, '07 63 66 98 92', now), /au moins 4 jours : première date possible le samedi 26 décembre.*07 63 66 98 92/);
  /* signature : bloquée, sauf si l'équipe a envoyé le devis alors que la date était déjà aussi proche */
  const d = { evenement: { date: '2026-12-24' }, lignes: [{ produit: 'buffet' }], envois: [{ at: '2026-12-01T10:00:00Z', par: 'Liam' }] };
  assert.equal(D.signatureTropTard(d, bySlug, {}, now), true);
  assert.equal(D.signatureTropTard({ ...d, envois: [{ at: '2026-12-21T10:00:00Z', ia: true }] }, bySlug, {}, now), true, 'envoi par l’IA');
  assert.equal(D.signatureTropTard({ ...d, envois: [...d.envois, { at: '2026-12-21T10:00:00Z', par: 'Liam' }] }, bySlug, {}, now), false, 'accord de l’équipe');
  assert.equal(D.signatureTropTard({ ...d, lignes: [{ produit: 'plateau' }] }, bySlug, {}, now), false);
  /* minimum 300 € : avant remise, hors livraison, tout ce qui accompagne le traiteur compte */
  const l = (slug, totalCents, surDevis = false) => ({ slug, totalCents, surDevis });
  assert.equal(D.manqueCents([l('buffet', 25000)], bySlug, {}), 5000);
  assert.equal(D.manqueCents([l('buffet', 25000), l('dj', 5000)], bySlug, {}), 0);
  assert.equal(D.manqueCents([l('dj', 5000)], bySlug, {}), 0, 'pas de traiteur');
  assert.equal(D.manqueCents([l('plateau', 5000)], bySlug, {}), 0, 'plateaux repas : leur règle');
  assert.equal(D.manqueCents([l('buffet', 5000), l('dj', 0, true)], bySlug, {}), 0, 'sur devis : total inconnu');
  const v = { createdAt: '2026-12-24T10:00:00Z', envois: [{ ia: true }], lignes: [{ produit: 'buffet', qte: 10, puCents: 2250, puBaseCents: 2500 }, { designation: 'Livraison', unite: 'km', livraison: true, qte: 100, puCents: 100 }] };
  assert.equal(D.manqueDevis(v, bySlug, {}), 5000);
  assert.equal(D.manqueDevis({ ...v, lignes: [...v.lignes, { designation: 'Bon', bon: true, qte: 1, puCents: -5000 }] }, bySlug, {}), 0, 'bon d’achat : pas de minimum');
  assert.equal(D.manqueDevis({ ...v, lignes: [...v.lignes, { designation: 'Bon', bon: true, avecMin: true, qte: 1, puCents: -5000 }] }, bySlug, {}), 5000, 'bon des avis : minimum normal');
  assert.equal(D.manqueDevis({ ...v, envois: [{ par: 'Liam' }] }, bySlug, {}), 0);
  assert.equal(D.manqueDevis({ ...v, createdAt: '2026-12-20T10:00:00Z' }, bySlug, {}), 0);
  assert.match(D.messageMin({}, 5000), /300 € TTC.*hors frais de livraison.*50 €/);
  /* entreprises : 150 € */
  assert.equal(D.manqueCents([l('buffet', 10000)], bySlug, {}, true), 5000); assert.equal(D.manqueCents([l('buffet', 15000)], bySlug, {}, true), 0);
  assert.equal(D.manqueCents([l('plateau', 5000)], bySlug, {}, true), 0, 'plateaux repas : leur règle');
  assert.match(D.messageMin({}, 5000, undefined, true), /150 € TTC.*entreprises/);
  for (const x of ['', ' ', '-', 'non', 'Aucune', 'Particulier', null]) assert.equal(D.estPro(x), false, String(x));
  for (const x of ['Dupont SARL', 'EDF', '3M', 'Privé Conseil']) assert.equal(D.estPro(x), true, x);
  assert.match(D.blocageSignature({ ...v, evenement: { date: '2099-01-01' } }, bySlug, {}), /300 €/);
  assert.equal(D.blocageSignature({ ...v, evenement: { date: '2099-01-01' } }, bySlug, {}, { societe: 'EDF' }), '');
  /* textes des fiches */
  assert.equal(D.corrige('Commande à passer 72 h minimum à l’avance. Minimum 5 portions.'), 'Commande à passer au moins 4 jours à l’avance. Minimum 5 portions.');
  assert.equal(D.corrige('Commande à prévoir 48 h à l’avance.'), 'Commande à prévoir 4 jours à l’avance.');
});

test('site : date trop proche refusée, adresse gardée, adresse demandée à la signature', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-dt-'));
  const { createApp } = require('../server/index');
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0), base = 'http://127.0.0.1:' + srv.address().port, store = app.locals.store;
  const post = async (u, body) => { const r = await fetch(base + u, { method: 'POST', headers: { 'content-type': 'application/json', 'x-mg': '1' }, body: JSON.stringify(body) }); return { status: r.status, j: await r.json().catch(() => ({})) }; };
  const jour = n => { const d = new Date(D.dateMin({ delaiTraiteurJours: 0 }) + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  try {
    const c = await app.locals.catalogue.get();
    const p = c.produits.find(x => x.rubrique === 'cocktails-buffets' && x.prixCents > 0 && x.statut !== 'masque' && !x.aCompleter && !(x.groupes || []).length);
    const m = c.produits.find(x => x.rubrique === 'musique-animations' && x.statut !== 'masque');
    const qte = Math.max(40, p.min || 1, Math.ceil(30000 / p.prixCents));
    const corps = { prenom: 'Alice', nomFamille: 'Essai', nom: 'Alice Essai', email: 'alice@example.test', tel: '06 12 34 56 78', evenement: 'Anniversaire', invites: 40, cp: '91140', ville: 'Villebon-sur-Yvette', km: 24, lignes: [{ slug: p.slug, qte }] };
    const tard = await post('/api/demandes', { ...corps, date: jour(3) });
    assert.equal(tard.status, 400); assert.equal(tard.j.delai, true); assert.equal(tard.j.dateMin, jour(4)); assert.match(tard.j.error, /4 jours/);
    assert.equal((await store.list('demandes')).filter(x => x.data.contact?.email === 'alice@example.test').length, 0);
    assert.equal((await post('/api/demandes', { ...corps, email: 'dj@example.test', date: jour(3), lignes: [{ slug: m.slug, qte: 1 }] })).status, 200, 'DJ seul : pas concerné');
    const petit = await post('/api/demandes', { ...corps, date: jour(10), lignes: [{ slug: p.slug, qte: Math.max(1, Math.floor(29900 / p.prixCents)) }] });
    assert.equal(petit.status, 400); assert.equal(petit.j.minimum, true); assert.match(petit.j.error, /300 €/);
    const n150 = Math.max(p.min || 1, Math.ceil(15000 / p.prixCents));
    if (n150 * p.prixCents < 30000) {
      const corpsPro = { ...corps, email: 'pro@example.test', date: jour(10), lignes: [{ slug: p.slug, qte: n150 }] };
      assert.equal((await post('/api/demandes', corpsPro)).j.minimum, true, 'particulier : 300 €');
      assert.equal((await post('/api/demandes', { ...corpsPro, societe: 'Essai SARL' })).status, 200, 'entreprise : 150 €');
    }
    /* 4 jours pile : devis exact, adresse sur la demande, le devis et la fiche client */
    const ok = await post('/api/demandes', { ...corps, date: jour(4), adresse: '12 rue de la Paix', complement: 'Bât. B' });
    assert.equal(ok.status, 200); assert.equal(ok.j.devisEnvoye, true);
    const devis = async mail => { const dm = (await store.list('demandes')).map(x => x.data).find(x => x.contact?.email === mail); return (await store.list('devis')).map(x => x.data).find(x => x.demandeId === dm.id); };
    const d1 = await devis('alice@example.test');
    assert.equal(d1.evenement.adresse, '12 rue de la Paix · Bât. B');
    assert.equal((await store.get('clients/' + d1.clientId)).livraison.adresse, '12 rue de la Paix · Bât. B');
    assert.doesNotMatch(await (await fetch(base + '/devis/' + d1.token)).text(), /name="adresse"/);
    assert.equal((await post(`/api/devis/${d1.token}/accepter`, { nom: 'Alice Essai' })).status, 200);
    /* devis sans adresse : demandée à la signature */
    await post('/api/demandes', { ...corps, email: 'bob@example.test', nom: 'Bob Essai', date: jour(20) });
    const d2 = await devis('bob@example.test');
    assert.match(await (await fetch(base + '/devis/' + d2.token)).text(), /name="adresse" required/);
    const sans = await post(`/api/devis/${d2.token}/accepter`, { nom: 'Bob Essai' });
    assert.equal(sans.status, 400); assert.equal(sans.j.adresse, true);
    /* la date approche : plus de signature en ligne, le téléphone à la place */
    await store.set('devis/' + d2.id, { ...d2, evenement: { ...d2.evenement, date: jour(2) } });
    const page = await (await fetch(base + '/devis/' + d2.token)).text();
    assert.match(page, /data-bloque>/); assert.doesNotMatch(page, /Signer le devis<\/button>/); assert.match(page, /data-rappel>/);
    assert.equal((await post(`/api/devis/${d2.token}/accepter`, { nom: 'Bob Essai', adresse: '3 rue des Lilas' })).j.bloque, true);
    await store.set('devis/' + d2.id, d2);
    assert.equal((await post(`/api/devis/${d2.token}/accepter`, { nom: 'Bob Essai', adresse: '3 rue des Lilas' })).status, 200);
    const s2 = await store.get('devis/' + d2.id);
    assert.equal(s2.statut, 'accepte'); assert.equal(s2.evenement.adresse, '3 rue des Lilas'); assert.equal(s2.evenement.cp, '91140');
    assert.equal((await store.get('demandes/' + d2.demandeId)).evenement.adresse, '3 rue des Lilas');
    /* devis d'un de nos lieux : pas d'adresse à donner */
    const views = require('../server/views'), l = c.lieux.find(x => x.statut !== 'masque');
    assert.equal(views.adresseADemander(c, { evenement: {}, lignes: [{ produit: 'lieu-' + l.slug, designation: l.nom }] }), false);
    assert.equal(views.adresseADemander(c, { separe: 'traiteur', evenement: { lieu: l.nom }, lignes: [] }), false);
  } finally { srv.close(); }
});
