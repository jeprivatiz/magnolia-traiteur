'use strict';
/* Détail des cocktails et buffets sous leur ligne de devis (Jean-Luc, 2026-12-18) */
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../server/devis-compo');

test('composition reprise des sections de la fiche, sans prix ni personnel', () => {
  const p = { rubrique: 'cocktails-buffets', titre: 'Cocktail 14 pièces', sections: [
    { titre: 'Canapés', items: ['Saumon-citron', 'Chèvre-ananas'] },
    { titre: 'Pièces chaudes', items: ['Mini-croque truffe'], apres: 'Le personnel de service et le pack traiteur sont à prévoir en supplément.' },
    { titre: 'Pour votre réception', paragraphes: ['Une phrase commerciale.'] }],
    sousPhoto: ['14 pièces par personne.', '**CE QUI EST COMPRIS**', '- **11 pièces salées** : canapés', '**INFOS CLÉS**', '- **Tarif** : 19,90 € TTC par personne'] };
  const b = C.composition(p);
  assert.deepEqual(b.map(x => x.titre), ['Canapés', 'Pièces chaudes']);
  assert.deepEqual(b[1].notes, []);
  const h = C.html(p);
  assert.match(h, /Ce que contient ce cocktail/);
  assert.doesNotMatch(h, /€|Tarif|personnel/i);
});

test('description sous le prix quand elle est plus détaillée : titres en majuscules mis en phrase, prix et minimum retirés', () => {
  const p = { rubrique: 'cocktails-buffets', titre: 'Grand Cocktail Magnolia', sections: [{ titre: 'X', items: ['22 pièces'] }],
    sousPhoto: ['**COCKTAIL STREET FOOD**', '**Pour un minimum de 10 personnes**', '**CANAPÉS GOURMANDS :**', '- foie gras/framboise,', '- saumon/citron.', '**INFOS CLÉS**', '- **Tarif** : 40,59 € TTC'] };
  const b = C.composition(p);
  assert.equal(b[0].titre, 'Canapés gourmands');
  assert.deepEqual(b[0].items, ['Foie gras/framboise', 'Saumon/citron.']);
  assert.ok(!JSON.stringify(b).includes('minimum') && !JSON.stringify(b).includes('€'));
});

test('pas de détail : plat à l’unité, boisson, fiche sans liste', () => {
  assert.equal(C.composition({ rubrique: 'saveurs-du-monde', rangement: 'plats', sections: [{ titre: 'a', items: ['b', 'c'] }] }), null);
  assert.equal(C.composition({ rubrique: 'boissons', sections: [{ titre: 'a', items: ['b', 'c'] }] }), null);
  assert.equal(C.composition({ rubrique: 'saveurs-du-monde', sousPhoto: ['Des acras croustillants.'] }), null);
  assert.equal(C.html(null), '');
});

test('page devis : une ligne de détail sous le cocktail, rien sur la facture', () => {
  const V = require('../server/views');
  const p = { slug: 'ck', rubrique: 'cocktails-buffets', titre: 'Cocktail', sections: [{ titre: 'Canapés', items: ['Saumon', 'Chèvre'] }] };
  const d = { lignes: [{ produit: 'ck', designation: 'Cocktail', qte: 20, unite: 'personne', puCents: 1990, tva: 10 }, { designation: 'Libre', qte: 1, unite: 'forfait', puCents: 100, tva: 20 }] };
  const c = { bySlug: new Map([['ck', p]]) };
  const h = V.devisLignesHtml(d, c);
  assert.equal((h.match(/<tr class="compo">/g) || []).length, 1);
  assert.match(h, /<li>Saumon<\/li>/);
  assert.doesNotMatch(V.devisLignesHtml(d), /compo/);
});
