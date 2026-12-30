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
test('bon simplifié (Erplain) : pas de définition des cocktails, seulement le contenu d’un pack ou un texte tapé à la main', () => {
  const b = PREP.bonDepuis({ devis: { id: 'd', lignes: [{ produit: 'ck', designation: CK.titre, qte: 20 }, { produit: PACK.slug, designation: PACK.titre, qte: 20, detail: PACK.extrait }, { designation: 'Pack inconnu', qte: 1 }, { designation: 'Inconnu', qte: 1 }] }, bySlug });
  b.lignes = D.ajouter(b.lignes, { bySlug });
  const h = PREP.documentHtml(b, { bySlug }), v = PREP.documentHtml(b, { bySlug, liv: true }), e = PREP.emailHtml(b);
  for (const x of [h, v, e]) { assert.doesNotMatch(x, /Saumon-citron/); assert.match(x, /assiettes en porcelaine/); assert.doesNotMatch(x, /6,60/); }
  assert.equal((h.match(/Contenu du pack à compléter/g) || []).length, 1); assert.doesNotMatch(v, /à compléter/);
  b.lignes = D.ajouter(b.lignes.map(l => l.produit === 'ck' ? { ...l, defMain: true, definition: '- 2 fontaines' } : l), { bySlug });
  assert.match(PREP.documentHtml(b, { bySlug }), /<li>2 fontaines<\/li>/);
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
test('nombre de plateaux : sur le bon en haut, et pour un cocktail Teamleader relié à sa formule', () => {
  const PM = require('../server/plateaux-metro'), pub = x => ({ statut: 'publie', unite: 'personne', rubrique: 'cocktails-buffets', ...x });
  const m = new Map([pub({ slug: 'street', titre: 'Cocktail Street Food', extrait: '17 pièces' }), pub({ slug: 'grand', titre: 'Grand Cocktail Magnolia', extrait: '22 pièces' })].map(p => [p.slug, p]));
  const aj = (l, o = {}) => D.ajouter([{ type: 'produit', liste: '', ...l }], { bySlug: m, ...o })[0];
  const a = aj({ designation: 'Cocktail street food 17 pièces' }); assert.equal(a.formule, 'street'); assert.equal(a.formuleAVerifier, true);
  assert.equal(aj({ designation: 'Cocktail Saint Sylvestre 22 pcs' }).formuleAChoisir, true);
  for (const d of ['Bar à cocktails', 'Barman pour bar à cocktail', 'Buffet chinois', 'Livraison']) { const x = aj({ designation: d }); assert.ok(!x.formule && !x.formuleAChoisir, d); }
  assert.equal(aj({ produit: 'grand', designation: 'Grand Cocktail Magnolia' }).formule, undefined);
  /* choix gardé avec le bon, repris sur les autres bons du même produit */
  const n = PREP.nettoyer({ lignes: [{ type: 'produit', designation: 'Cocktail Saint Sylvestre 22 pcs', formule: 'grand', formuleMain: true }, { type: 'produit', designation: 'Cocktail X', formule: 'street' }] }, {}, m);
  assert.equal(n.lignes[0].formule, 'grand'); assert.equal(n.lignes[1].formule, undefined);
  assert.equal(aj({ designation: 'COCKTAIL SAINT SYLVESTRE 22 PCS' }, { choisies: D.formulesChoisies([n]) }).formule, 'grand');
  const g = { grand: { piecesParPers: 22, plateaux: [{ nom: 'Mini wraps', pieces: 48, parPers: 3 }, { nom: 'Mini clubs', pieces: 42, parPers: 2 }] } };
  const b = PREP.bonDepuis({ devis: { id: 'd', lignes: [{ designation: 'Cocktail Saint Sylvestre 22 pcs', qte: 15 }] }, bySlug: m }); b.lignes = b.lignes.map(l => l.type === 'titre' ? l : { ...l, formule: 'grand', formuleMain: true }); b.metro = PM.pourBon(b.lignes, g);
  const h = PREP.documentHtml(b, { bySlug: m }); assert.match(h, /1 produit · 2 plateaux/);
  assert.match(PREP.documentHtml({ ...b, lignes: b.lignes.map(l => ({ ...l, formule: undefined, formuleAChoisir: true })), metro: PM.pourBon([], {}) }, { bySlug: m }), /choisir la formule/);
});
test('une ligne par plateau : carré, nom, quantité à droite, observation propre au bon', () => {
  const PM = require('../server/plateaux-metro');
  const g = { ck: { piecesParPers: 9, plateaux: [{ id: 'aa', nom: 'Mini wraps', pieces: 48, parPers: 3 }, { id: 'bb', nom: 'Verrines', pieces: 16, parPers: 2 }] }, k2: { piecesParPers: 3, plateaux: [{ id: 'aa', nom: 'Mini wraps', pieces: 48, parPers: 1 }] } };
  const base = { client: {}, evenement: {}, horaires: {}, lignes: [{ id: 'l1', type: 'produit', produit: 'ck', designation: 'Cocktail', qteDevis: 15, plateauxBon: { bb: { n: '0' }, aa: { obs: '  retirer le <saumon> ' }, 'x!': { obs: 'non' }, cc: { n: '', obs: '' } } }, { id: 'l2', type: 'produit', produit: 'k2', designation: 'Petit cocktail', qteDevis: 2 }] };
  const b = { ...PREP.nettoyer(base, {}, bySlug), personnelDevis: [], consignes: PREP.consignesDevis({ lignes: [{ type: 'titre', note: true, designation: 'Les verrines ne sont pas à inclure' }, { type: 'titre', note: true, designation: 'Frais de livraison : ils seront ajoutés' }] }) };
  assert.deepEqual(b.lignes[0].plateauxBon, { bb: { n: 0 }, aa: { obs: 'retirer le <saumon>' } });
  b.metro = PM.pourBon(b.lignes, g);
  const V = [...b.metro.parLigne.values()];
  assert.deepEqual(V.map(L => L.map(x => [x.nom, x.auto, x.n])), [[['Mini wraps', 1, 1], ['Verrines', 2, 0]], [['Mini wraps', 0, 0]]]); /* 45 + 2 pièces = 1 seul plateau de 48 */
  assert.equal(V[1][0].compris, true);
  const h = PREP.documentHtml(b, { bySlug }), v = PREP.documentHtml(b, { bySlug, liv: true }), r = PREP.documentHtml({ ...b, lignes: b.lignes.map(l => ({ ...l, recup: true })) }, { bySlug, recup: true });
  assert.match(h, /class="cb cbd" data-k="plateau l1 aa"[^>]*><\/span><span>Mini wraps <i>× 48<\/i><\/span><\/div><p class="obs">➜ retirer le &lt;saumon&gt;<\/p><\/td><td class="q">1<\/td>/);
  assert.match(h, /Observation du devis :<\/b> Les verrines ne sont pas à inclure</); assert.match(h, /2 produits · 1 plateau</);
  assert.match(v, /Mini wraps/); assert.doesNotMatch(v, /saumon|Verrines|verrines/); assert.doesNotMatch(r, /Mini wraps/);
  assert.match(PREP.emailHtml(b), /<b>1<\/b> × Mini wraps[\s\S]*retirer le &lt;saumon&gt;/);
});
