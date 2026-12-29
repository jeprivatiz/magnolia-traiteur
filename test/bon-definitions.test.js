'use strict';
/* Définition des produits sur le bon de commande (Jean-Luc, 2026-12-29) */
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../server/definitions'), PREP = require('../server/prepa');

const PACK = { slug: 'grand-pack-traiteur-vaisselle-en-dur', rubrique: 'indispensables', titre: 'Grand Pack Traiteur · vaisselle en dur', extrait: '6,60 € TTC par personne. Verres en verre, assiettes en porcelaine, couverts en inox. Minimum : 6 personnes.' };
const CK = { slug: 'ck', rubrique: 'cocktails-buffets', titre: 'Cocktail 14 pièces', extrait: 'Le cocktail complet de vos réceptions.', sections: [{ titre: 'Canapés', items: ['Saumon-citron', 'Chèvre-ananas'] }], groupes: [{ id: 'g', titre: 'Vos pièces', options: [{ id: 'a', label: 'Mini-croque' }] }] };
const bySlug = new Map([PACK, CK].map(p => [p.slug, p]));
const lig = (l, o = {}) => D.ajouter([{ type: 'produit', ...l }], { bySlug, ...o })[0];

test('pack traiteur : contenu sans prix ni minimum, avec ou sans lien vers la fiche', () => {
  const attendu = 'Verres en verre, assiettes en porcelaine, couverts en inox.';
  assert.equal(lig({ produit: PACK.slug, designation: PACK.titre }).definition, attendu);
  assert.equal(lig({ designation: 'Grand pack traiteur' }).definition, attendu);
  const l = lig({ produit: PACK.slug, designation: PACK.titre, detail: PACK.extrait + ' — Note : à déposer le matin' });
  assert.equal(l.detailBon, 'Note : à déposer le matin');
});
test('cocktail : composition en liste ; produit Teamleader par son nom ou par la ligne du devis', () => {
  assert.equal(lig({ produit: 'ck', designation: CK.titre }).definition, 'CANAPÉS\n- Saumon-citron\n- Chèvre-ananas');
  const tl = [{ nom: 'Buffet LIBANAIS 1 litre', descriptif: 'BUFFET\n- 8 mezzés\n- 39,49 € par personne' }];
  assert.equal(lig({ designation: 'Buffet libanais 1L' }, { tl }).definition, 'BUFFET\n- 8 mezzés');
  assert.equal(lig({ designation: 'X' }, { devis: { lignes: [{ designation: 'X', descriptif: '- 2 plateaux' }] } }).definition, '- 2 plateaux');
});
test('élément retiré pour allergie : absent de la définition', () => {
  const devis = { lignes: [{ produit: 'ck', designation: CK.titre, adaptations: [{ texte: 'sans poisson', retraits: [{ nom: 'Saumon-citron', par: '' }] }] }] };
  assert.doesNotMatch(lig({ produit: 'ck', designation: CK.titre }, { devis }).definition, /Saumon/);
});
test('introuvable : signalé, sauf livraison ; tapé à la main : gardé', () => {
  assert.equal(lig({ designation: 'Cocktail street food 17 pièces' }).defManque, true);
  assert.ok(!lig({ designation: 'FRAIS DE LIVRAISON' }).defManque);
  const n = PREP.nettoyer({ lignes: [{ type: 'produit', designation: 'Cocktail street food', definition: '- 3 mini burgers', defMain: true }, { type: 'produit', produit: 'ck', designation: 'Cocktail', definition: 'auto' }] }, {}, bySlug);
  assert.equal(n.lignes[0].definition, '- 3 mini burgers'); assert.equal(n.lignes[1].definition, undefined);
  assert.equal(lig(n.lignes[0]).definition, '- 3 mini burgers');
});
test('imprimée sur le bon de préparation et de livraison, sans prix', () => {
  const b = PREP.bonDepuis({ devis: { id: 'd', lignes: [{ produit: 'ck', designation: CK.titre, qte: 20 }, { produit: PACK.slug, designation: PACK.titre, qte: 20, detail: PACK.extrait }, { designation: 'Inconnu', qte: 1 }] }, bySlug });
  b.lignes = D.ajouter(b.lignes, { bySlug });
  const h = PREP.documentHtml(b, { bySlug }), v = PREP.documentHtml(b, { bySlug, liv: true });
  for (const x of [h, v]) { assert.match(x, /<li>Saumon-citron<\/li>/); assert.match(x, /assiettes en porcelaine/); assert.doesNotMatch(x, /6,60/); }
  assert.match(h, /Définition à compléter/); assert.doesNotMatch(v, /Définition à compléter/);
  assert.match(PREP.emailHtml(b), /Saumon-citron/);
});
test('nom écrit autrement : même produit retrouvé et source indiquée, jamais un autre', () => {
  const tl = [{ nom: 'Planteur 10 L', descriptif: '- 10 litres de planteur' }, { nom: 'BARMAN POUR BAR À COCKTAIL', descriptif: 'Un barman' }, { nom: 'Samoussas au poulet', descriptif: 'Poulet' }];
  const l = lig({ designation: '100% OFFERT Planteur 10 litres avec fontaine' }, { tl });
  assert.equal(l.definition, '- 10 litres de planteur'); assert.equal(l.defSource, 'Planteur 10 L');
  for (const n of ['Planteur 15 L avec fontaine', 'Bar à cocktails', 'Samoussas poulet coco']) assert.equal(lig({ designation: n }, { tl }).definition, '', n);
  const ck = { ...CK, slug: 'g', titre: 'Grand Cocktail Magnolia', extrait: '22 pièces par personne' }, m = new Map([['g', ck]]);
  const g = q => D.ajouter([{ type: 'produit', designation: `P - GRAND COCKTAIL MAGNOLIA ${q} PIECES/PERS.` }], { bySlug: m })[0];
  assert.equal(g(22).defSource, 'Grand Cocktail Magnolia'); assert.equal(g(30).definition, '');
});
test('définition tapée une fois, reprise sur les autres bons', () => {
  const tl = D.dejaTapees([{ lignes: [{ designation: 'Pack traiteur prestige', defMain: true, definition: '- nappes' }, { designation: 'Y', definition: 'auto' }] }]);
  assert.equal(lig({ designation: 'PACK TRAITEUR PRESTIGE' }, { tl }).definition, '- nappes'); assert.equal(tl.length, 1);
});

test('un carré à cocher devant chaque tête de rubrique', () => {
  const n = h => (h.match(/class="cb cbd"/g) || []).length;
  const h = D.rangs('22 PIÈCES PAR PERSONNE\n16 salées et 6 sucrées\nVERRINES\n- Caramel\n- Chocolat\nPETITS FOURS MIRLITON\n- Noix de coco\nPRATIQUE', '', 'Cocktail');
  assert.equal(n(h), 2); assert.match(h, /data-k="cocktail verrines"[^>]*><\/span><span>VERRINES/); assert.doesNotMatch(h, /<li>[^<]*<span class="cb/);
  assert.equal(n(D.rangs('BUFFET\nLe menu comprend :\n- 1 plat\nNos plats :\n1 par personne\n- Moussaka\nDesserts :\n- Baklawa')), 2);
  assert.equal(n(D.rangs('Verres en verre, assiettes.')), 0);
  assert.equal((D.texteCases('VERRINES\n- Caramel', '<i></i>').match(/<i>/g) || []).length, 1);
});
