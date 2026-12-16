'use strict';
/* Jamais de sodas, eaux, jus ou autres bouteilles dans les photos d'un devis ; seul le champagne est permis
   (Jean-Luc, 2026-12-16 : « ça fait très cheap »). Les photos de plats passent avant. */
const test = require('node:test');
const assert = require('node:assert/strict');
const DP = require('../server/devis-photos');

const prod = (slug, rubrique, src, extra = {}) => ({ slug, titre: slug, rubrique, autresRubriques: [], photos: [{ src }], ...extra });
const c = { produits: [
  prod('coca-cola-1-5-l', 'boissons', '/site/c/cave/coca-cola-1-5-l.webp', { rangement: 'sodas' }),
  prod('evian-1-5-l', 'boissons', '/site/c/cave/evian-1-5-l.webp', { rangement: 'eaux' }),
  prod('jus-orange', 'boissons', 'https://images.pexels.com/photos/1/jus.jpeg', { rangement: 'jus' }),
  prod('vin-rouge', 'boissons', 'https://images.pexels.com/photos/8473211/vin.jpeg', { rangement: 'vins-rouges' }),
  prod('champagne-andre-diligent', 'boissons', '/site/c/cave/andre-diligent-seau.webp', { rangement: 'champagne' }),
  prod('plateau-brouilly', 'plateaux-repas', '/site/c/cave/rouge-brouilly.webp'),
  prod('colombo-poulet', 'antillais', '/site/c/antilles/colombo.webp'),
  prod('accras', 'antillais', '/site/c/antilles/accras.webp'),
] };
const L = (slug, puCents) => ({ produit: slug, qte: 10, puCents });

test('aucune bouteille de soda, eau, jus ou vin dans les photos du devis ; champagne permis', () => {
  // Les boissons sont les lignes les plus chères : elles ne doivent quand même jamais être montrées.
  const lignes = [L('coca-cola-1-5-l', 90000), L('evian-1-5-l', 80000), L('jus-orange', 70000), L('vin-rouge', 60000),
    L('plateau-brouilly', 50000), L('colombo-poulet', 1000), L('accras', 500), L('champagne-andre-diligent', 400)];
  const srcs = DP.photosDuDevis(c, { lignes }).map(x => x.src);
  assert.deepEqual(srcs, ['/site/c/antilles/colombo.webp', '/site/c/antilles/accras.webp', '/site/c/cave/andre-diligent-seau.webp']);
  const cand = DP.candidats(c, lignes).map(x => x.src);
  assert.ok(!cand.some(s => /coca|evian|jus|vin\.jpeg|brouilly/.test(s)), cand.join(' '));
  // même un choix enregistré ne peut plus montrer un Coca
  const choisi = DP.photosDuDevis(c, { lignes, photosDevis: { choix: ['/site/c/cave/coca-cola-1-5-l.webp'] } }).map(x => x.src);
  assert.ok(!choisi.some(s => /coca/.test(s)));
  // un devis avec seulement des sodas : pas de bloc photos plutôt qu'une bouteille
  assert.deepEqual(DP.photosDuDevis(c, { lignes: [L('coca-cola-1-5-l', 900), L('evian-1-5-l', 900)] }), []);
});
