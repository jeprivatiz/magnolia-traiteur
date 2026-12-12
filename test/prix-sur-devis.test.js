'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { initPrixSurDevis, LIGNES, sansSurDevis } = require('../server/prix-sur-devis');

const faux = () => {
  const docs = new Map();
  return { docs, get: async k => docs.get(k) ?? null, set: async (k, v) => { docs.set(k, v); } };
};

test('pièce montée : 3 formats, prix de base 30 parts, achats TTC à la TVA de la fiche', async () => {
  const s = faux();
  s.docs.set('produits/piece-montee-bella-rosa', { slug: 'piece-montee-bella-rosa', titre: 'Pièce montée Bella Rosa', prixCents: null, prixTexte: 'Sur devis, à partir de 231,00 € TTC', coutCents: 15990, tva: 10, unite: 'prestation', min: 1, minimumTexte: 'Quantité et conditions à confirmer',
    extrait: 'Pièce montée à partir de 231,00 € TTC. Composition et nombre de parts à confirmer avec notre équipe.', description: ['Pièce montée à partir de 231,00 € TTC. Composition et nombre de parts à confirmer avec notre équipe.'], groupes: [] });
  s.docs.set('produits/billard', { slug: 'billard', titre: 'Billard', prixCents: null, prixTexte: 'Sur devis', tva: 20, extrait: 'Tarif sur devis. Un vrai billard.', description: ['Tarif sur devis. Un vrai billard.'] });
  s.docs.set('produits/mini-bar-a-bonbons-sur-presentoir', { slug: 'mini-bar-a-bonbons-sur-presentoir', prixCents: 9000, coutCents: 6000, tva: 10 });
  const b = await initPrixSurDevis(s);
  const p = s.docs.get('produits/piece-montee-bella-rosa');
  assert.equal(p.prixCents, 23100);
  assert.equal(p.coutCents, 13338);
  assert.equal(p.prixTexte, null);
  assert.equal(p.minimumTexte, null);
  const g = p.groupes[0];
  assert.equal(g.radio, true);
  assert.deepEqual(g.options.map(o => [o.label, o.supCents, o.coutCents]), [['30 parts · 231 € TTC', 0, 0], ['50 parts · 308 € TTC', 7700, 4171], ['80 parts · 385 € TTC', 15400, 9175]]);
  assert.ok(!/devis|confirmer/i.test(p.extrait + p.description.join(' ')));
  const bi = s.docs.get('produits/billard');
  assert.equal(bi.prixCents, 46800);
  assert.equal(bi.coutCents, 26880);
  assert.equal(bi.extrait, 'Un vrai billard.');
  assert.equal(s.docs.get('produits/mini-bar-a-bonbons-sur-presentoir').prixCents, 9000, 'prix fixé depuis : jamais écrasé');
  assert.ok(b.dejaPrix.includes('mini-bar-a-bonbons-sur-presentoir'));
  assert.equal(await initPrixSurDevis(s), null, 'une seule fois');
});

test('chanteurs à 5,5 %, achats manquants laissés vides, aucun nom de fournisseur ni pourcentage', async () => {
  const s = faux();
  s.docs.set('produits/chanteurs-et-chanteuses', { slug: 'chanteurs-et-chanteuses', prixCents: null, tva: 20 });
  s.docs.set('produits/ambiance-lumiere-et-sonorisation', { slug: 'ambiance-lumiere-et-sonorisation', prixCents: null, tva: 20 });
  await initPrixSurDevis(s);
  const c = s.docs.get('produits/chanteurs-et-chanteuses');
  assert.equal(c.tva, 5.5);
  assert.equal(c.prixCents, 72795);
  assert.equal(c.coutCents, 52750);
  const a = s.docs.get('produits/ambiance-lumiere-et-sonorisation').groupes[0].options;
  assert.equal(a.find(o => o.id === 'son-250').coutCents, null);
  const prix = a.map(o => o.supCents);
  assert.deepEqual(prix, [...prix].sort((x, y) => x - y), 'ordre de prix croissant');
  const src = require('fs').readFileSync(require.resolve('../server/prix-sur-devis'), 'utf8');
  assert.ok(!/romainville|transgourmet|teamleader|\d+\s?%\s*(de )?marge/i.test(src));
  for (const [, r] of LIGNES) if (/^(pièce|portion)$/.test(r.unite || '')) assert.ok(r.min >= 5);
});

test('sansSurDevis retire seulement les phrases « sur devis »', () => {
  assert.equal(sansSurDevis('Tarif sur devis. Une ambiance adaptée.'), 'Une ambiance adaptée.');
  assert.equal(sansSurDevis('Rien à retirer.'), 'Rien à retirer.');
});
