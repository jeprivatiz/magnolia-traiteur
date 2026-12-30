'use strict';
/* Plateau retiré du bon et remplacé par un autre d'au moins autant de pièces (Jean-Luc et Stéphanie, 2026-12-30) */
const test = require('node:test');
const assert = require('node:assert/strict');
const PM = require('../server/plateaux-metro'), RP = require('../server/remplacants'), PREP = require('../server/prepa');

const liste = PM.netteListe([
  { id: 'clubs', nom: 'Mini clubs', type: 'sale', famille: 'plateau', pieces: 42, allergenes: ['Gluten'] },
  { id: 'wraps', nom: 'Mini wraps', type: 'sale', famille: 'plateau', pieces: 48, allergenes: ['Gluten'] },
  { id: 'broch', nom: 'Brochettes', type: 'sale', famille: 'plateau', pieces: 45, allergenes: ['Lait'] },
  { id: 'mini', nom: 'Mini pitas', type: 'sale', famille: 'plateau', pieces: 24, allergenes: ['Gluten', 'Sésame'] },
  { id: 'salade', nom: 'Salade grecque', type: 'sale', famille: 'salade', pieces: 42, allergenes: ['Moutarde'] },
  { id: 'vieux', nom: 'Plateau archivé', type: 'sale', famille: 'plateau', pieces: 42, archive: true },
  { id: 'macar', nom: 'Macarons', type: 'sucre', famille: 'plateau', pieces: 42 },
]);
const prop = o => RP.proposer({ retire: liste[0], pieces: 42, n: 1, deja: ['wraps'], liste, ...o });

test('remplaçant : autant de pièces au moins, même type, même sorte, pas archivé', () => {
  const r = prop();
  assert.equal(r.propose, 'broch');
  assert.deepEqual(r.choix.map(x => x.id).sort(), ['broch', 'mini', 'salade', 'wraps']);
  assert.ok(r.choix.every(x => x.n * x.pieces >= 42)); assert.equal(r.choix.find(x => x.id === 'mini').n, 2);
});
test('remplaçant : jamais proposé d’office contre une allergie signalée', () => {
  const r = prop({ texte: '1 allergie au lait' });
  assert.notEqual(r.propose, 'broch'); assert.equal(r.choix.find(x => x.id === 'broch').etat, 'non'); assert.equal(r.choix.at(-1).id, 'broch');
  assert.equal(prop({ texte: 'sans gluten et sans lactose' }).propose, '');
  assert.deepEqual(RP.besoinsTexte('allergie aux fruits de mer').allergenes, ['Crustacés', 'Mollusques']);
  assert.deepEqual(RP.besoinsTexte('allergie aux fruits à coque, pas de porc'), { allergenes: ['Fruits à coque'], regimes: ['sans_porc'], aliments: [] });
});
test('bon : plateau retiré grisé, remplaçant compté, pièces retrouvées, plateau partagé recalculé', () => {
  const g = { a: PM.grille({ plateaux: [{ id: 'clubs', parPers: 2 }, { id: 'wraps', parPers: 3 }] }, liste), c: PM.grille({ plateaux: [{ id: 'clubs', parPers: 1 }] }, liste) };
  const b = { ...PREP.nettoyer({ client: {}, evenement: {}, horaires: {}, lignes: [
    { id: 'l1', type: 'produit', produit: 'a', designation: 'Cocktail', qteDevis: 15, plateauxBon: { clubs: { off: true, rep: 'mini' }, r_clubs: { obs: 'sans oignon' }, wraps: { off: 'oui', rep: 'x' } } },
    { id: 'l2', type: 'produit', produit: 'c', designation: 'Petit', qteDevis: 10 }] }, {}, new Map()), personnelDevis: [], allergenesProduits: ['Gluten'] };
  assert.deepEqual(b.lignes[0].plateauxBon, { clubs: { off: true, rep: 'mini' }, r_clubs: { obs: 'sans oignon' } });
  b.metro = PM.pourBon(b.lignes, g, liste);
  assert.deepEqual([...b.metro.parLigne.values()].map(L => L.map(x => [x.nom, x.n])), [[['Mini clubs', 0], ['Mini pitas', 2], ['Mini wraps', 1]], [['Mini clubs', 1]]]);
  const h = PREP.documentHtml(b), v = PREP.documentHtml(b, { liv: true }), e = PREP.emailHtml(b);
  assert.match(h, /<s>Mini clubs<\/s> <i>retiré de la commande<\/i><\/td><td class="q">0/); assert.match(h, /Mini pitas <i>× 24<\/i> <i>remplace Mini clubs<\/i>[\s\S]*?sans oignon[\s\S]*?<td class="q">2</);
  assert.match(h, /2 produits · 4 plateaux/); assert.match(h, /Allergènes présents dans la commande :<\/b> Gluten, Sésame/);
  assert.match(v, /Mini pitas/); assert.doesNotMatch(v, /remplace|retiré|<s>/); assert.match(e, /<b>2<\/b> × Mini pitas/);
  b.lignes[0].plateauxBon.clubs.rep = 'aucun';
  assert.deepEqual(PM.plateauxParLigne(b.lignes, g, liste).get(b.lignes[0]).map(x => x.nom), ['Mini clubs', 'Mini wraps']);
});
