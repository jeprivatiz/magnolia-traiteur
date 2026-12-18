'use strict';
/* Prix d'achat repris tout seuls sur les devis (Jean-Luc 2026-12-18 : « quand Stéphanie demande à Barbara des plateaux (Gestion des
   plateaux) ou des produits du catalogue, la case prix d'achat reste vide… Barbara ne peut pas compléter le prix d'achat sur un devis
   déjà fait… ce n'est pas elle qui gère cette partie, c'est l'outil »). IA simulée. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const D = require('../server/devis');

const PLATEAUX = [
  { id: 'p1', nom: 'Trésor cube foie gras', pieces: 40, offres: [{ fournisseur: 'Gourmanding', prixCents: 3584 }] },
  { id: 'p2', nom: 'Verrine de saumon', pieces: 6, offres: [{ fournisseur: 'Auchan', prixCents: 749 }] },
  { id: 'p3', nom: 'Canapés marins', pieces: 30, offres: [{ fournisseur: 'DS', prixCents: 3700 }], archive: true },
  { id: 'p4', nom: 'Canapés marins', pieces: 30, offres: [{ fournisseur: 'DS', prixCents: 2495 }] },
  { id: 'p5', nom: 'Doublon', pieces: 10, offres: [{ prixCents: 100 }] }, { id: 'p6', nom: 'Doublon', pieces: 10, offres: [{ prixCents: 200 }] },
];

test('lignes sans prix d’achat : plateau (au plateau ou à la pièce), fiche du catalogue ; jamais un prix déjà là', () => {
  const cat = { bySlug: new Map([['sorbet', { slug: 'sorbet', titre: 'Sorbet coco', prixCents: 2200, coutCents: 539, tva: 10 }], ['sans', { slug: 'sans', titre: 'Sans', prixCents: 100, coutCents: null }]]), reglages: {}, plateaux: PLATEAUX };
  const L = D.completerAchatLibres([
    { designation: 'Trésor cube foie gras', qte: 1, unite: 'plateau', puCents: 5489, coutCents: null, tva: 10, libre: true },
    { designation: 'Verrine de saumon', qte: 30, unite: 'pièce', puCents: 275, coutCents: null, tva: 10, libre: true },
    { designation: 'Canapés marins', qte: 1, unite: 'plateau', puCents: 5000, tva: 10 },
    { designation: 'Doublon', qte: 1, unite: 'plateau', puCents: 500, coutCents: null, tva: 10 },
    { designation: 'Sorbet coco', produit: 'sorbet', qte: 2, puCents: 2200, coutCents: null, tva: 10 },
    { designation: 'Sans', produit: 'sans', qte: 2, puCents: 100, coutCents: null, tva: 10 },
    { designation: 'Verrine de saumon', qte: 1, unite: 'pièce', puCents: 275, coutCents: 120, tva: 10 },
    { designation: 'Plateau choisi', plateauMetro: 'p2', qte: 2, unite: 'plateau', puCents: 1500, coutCents: null, tva: 10, libre: true },
  ], cat);
  assert.equal(L[0].coutCents, Math.round(3584 * 1.1), 'vendu au plateau : prix du plateau');
  assert.equal(L[1].coutCents, Math.round(749 * 1.1 / 6), 'vendu à la pièce : prix du plateau ÷ pièces');
  assert.equal(L[2].coutCents, Math.round(2495 * 1.1), 'un plateau archivé du même nom ne gêne pas');
  assert.equal(L[3].coutCents, null, 'deux plateaux du même nom : on ne devine pas');
  assert.equal(L[4].coutCents, 539, 'ligne du catalogue : prix d’achat de la fiche');
  assert.equal(L[5].coutCents, null);
  assert.equal(L[6].coutCents, 120, 'prix d’achat déjà tapé : jamais remplacé');
  assert.equal(L[7].coutCents, Math.round(749 * 1.1), 'plateau reconnu par son identifiant');
});

test('l’enregistrement d’un devis et Barbara reprennent le prix d’achat des fiches et des plateaux', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mg-'));
  const { createApp } = require('../server/index');
  let scenario = null;
  const app = await createApp({ env: { DB_FILE: path.join(dir, 'db.json'), UPLOAD_DIR: path.join(dir, 'up'), ADMIN_EMAIL: 'chef@magnolia.test', ADMIN_PASSWORD: 'mot-de-passe-essai', BREVO_API_KEY: '', DB_HOST: '', ANTHROPIC_API_KEY: '' }, iaChat: async ({ messages }) => scenario(messages), noTimers: true, log: { log() {}, warn() {}, error() {}, info() {} } });
  const srv = app.listen(0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  let cookie = '';
  const call = async (u, { method = 'GET', body } = {}) => { const r = await fetch(base + u, { method, headers: { 'content-type': 'application/json', 'x-mg': '1', cookie }, body: body ? JSON.stringify(body) : undefined }); const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0]; const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; } return { status: r.status, j }; };
  let retour = null;
  const outil = (name, input) => { let n = 0; return msgs => { if (++n === 1) return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name, input }] }; retour = JSON.parse(msgs[msgs.length - 1].content[0].content); return { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Voilà.' }] }; }; };
  const parle = async (message, sc) => { scenario = sc; const r = await call('/api/admin/barbara', { method: 'POST', body: { message } }); assert.equal(r.status, 200, JSON.stringify(r.j)); return r.j; };
  try {
    assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'chef@magnolia.test', password: 'mot-de-passe-essai' } })).status, 200);
    /* prix d'achat HT du plateau Saveurs des régions (40 pièces) */
    const m0 = (await call('/api/admin/metro')).j;
    const pl = m0.plateaux.find(x => x.id === 'saveurs-regions');
    assert.ok(pl);
    const L = m0.plateaux.map(x => x.id === 'saveurs-regions' ? { ...x, offres: [{ fournisseur: 'Metro', prixCents: 3200, pieces: null }] } : x);
    assert.equal((await call('/api/admin/metro', { method: 'PUT', body: { plateaux: L } })).status, 200);
    /* un produit du catalogue avec un prix d'achat */
    const prods = (await call('/api/admin/produits')).j;
    const p = prods.find(x => x.prixCents > 0 && x.coutCents > 0 && !x.groupes?.length && x.rubrique !== 'personnel');
    assert.ok(p, 'un produit avec prix d’achat');

    /* 1. devis enregistré avec un plateau et un produit en lignes libres, sans prix d'achat (ce que faisait Barbara) */
    const v = (await call('/api/admin/actions/devis-vierge', { method: 'POST', body: {} })).j;
    const d0 = (await call('/api/admin/devis/' + v.id)).j;
    d0.lignes = [
      { designation: pl.nom, qte: 2, unite: 'plateau', puCents: 6000, coutCents: null, tva: 10, libre: true },
      { designation: String(p.titre).replace(/\*\*/g, ''), qte: 3, unite: p.unite || 'unité', puCents: p.prixCents, coutCents: null, tva: p.tva ?? 10, libre: true },
      { designation: 'Chose inconnue', qte: 1, unite: 'forfait', puCents: 1000, coutCents: null, tva: 10, libre: true },
    ];
    delete d0._maj;
    assert.equal((await call('/api/admin/devis/' + v.id, { method: 'PUT', body: d0 })).status, 200);
    let d1 = (await call('/api/admin/devis/' + v.id)).j;
    assert.equal(d1.lignes.find(l => l.designation === pl.nom).coutCents, 3520, 'plateau : 32 € HT → 35,20 € TTC');
    assert.equal(d1.lignes.find(l => l.designation === String(p.titre).replace(/\*\*/g, '')).coutCents, p.coutCents, 'produit : prix d’achat de sa fiche');
    assert.equal(d1.lignes.find(l => l.designation === 'Chose inconnue').coutCents, null);

    /* 2. devis déjà fait : ligne enregistrée avant que le plateau ait un prix d'achat → reprise dès que le prix d'achat est tapé */
    const L2 = (await call('/api/admin/metro')).j.plateaux.map(x => x.id === 'saveurs-regions' ? { ...x, offres: [{ fournisseur: 'Metro', prixCents: null }] } : x);
    assert.equal((await call('/api/admin/metro', { method: 'PUT', body: { plateaux: L2 } })).status, 200);
    d1.lignes = d1.lignes.map(l => l.designation === pl.nom ? { ...l, coutCents: null } : l); delete d1._maj;
    assert.equal((await call('/api/admin/devis/' + v.id, { method: 'PUT', body: d1 })).status, 200);
    assert.equal((await call('/api/admin/devis/' + v.id)).j.lignes.find(l => l.designation === pl.nom).coutCents, null);
    assert.equal((await call('/api/admin/metro/plateaux/maj', { method: 'POST', body: { lignes: [{ id: 'saveurs-regions', champs: { achatCents: 3200 } }] } })).status, 200);
    let rempli = null;
    for (let i = 0; i < 40 && rempli == null; i++) { await new Promise(ok => setTimeout(ok, 50)); rempli = (await call('/api/admin/devis/' + v.id)).j.lignes.find(l => l.designation === pl.nom).coutCents; }
    assert.equal(rempli, 3520, 'devis déjà fait : prix d’achat repris du plateau');

    /* 3. Barbara ajoute un plateau en ligne libre sur un devis déjà fait : la carte porte déjà le prix d'achat */
    let r = await parle('Ajoute un plateau saveurs des régions à 60 €', outil('proposer_modif_devis', { devisId: v.id, lignesLibres: [{ designation: pl.nom, qte: 1, unite: 'plateau', prixTTC: 60 }] }));
    const prop = r.propositions.find(x => x.type === 'devis_modif');
    assert.ok(prop, JSON.stringify(retour));
    assert.equal(prop.lignes[prop.lignes.length - 1].coutCents, 3520);

    /* 4. « complète les prix d'achat » : Barbara dit ce qui n'a ni fiche ni plateau, sans rien demander */
    r = await parle('Complète les prix d’achat de ce devis', outil('proposer_modif_devis', { devisId: v.id, consigne: 'complète les prix d’achat', prixAchat: true }));
    assert.match(retour.erreur, /Chose inconnue/);
    assert.ok(!r.propositions?.some(x => x.type === 'devis_modif'));
  } finally { srv.close(); }
});
