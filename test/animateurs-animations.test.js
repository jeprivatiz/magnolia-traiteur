'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { personneAProposer, ANIMATEUR } = require('../server/animateurs-animations');

test('animateur proposé seulement quand il n’est pas compris dans le prix', () => {
  const crepes = { slug: 'crepes-a-volonte', rubrique: 'douceurs', rangement: 'animations', prixCents: 690, description: ['Personnel à 34,90 € HT/heure et livraison en supplément.'] };
  assert.strictEqual(personneAProposer(crepes), ANIMATEUR);
  assert.strictEqual(personneAProposer({ slug: 'pizzaiolo-a-domicile', rubrique: 'animations-salees', prixCents: 1690 }), 'pizzaiolo-personnel');
  assert.strictEqual(personneAProposer({ slug: 'animation-barbecue', rubrique: 'animations-salees', prixCents: 1199 }), 'grilladin');
  assert.strictEqual(personneAProposer({ slug: 'chef-sushi-a-domicile', rubrique: 'animations-salees', prixCents: 4500 }), null);
  assert.strictEqual(personneAProposer({ slug: 'x', rubrique: 'douceurs', rangement: 'animations', prixCents: 29900, description: ['Matériel et une personne inclus.'] }), null);
  assert.strictEqual(personneAProposer({ slug: 'y', rubrique: 'douceurs', rangement: 'desserts', prixCents: 4840 }), null);
  assert.strictEqual(personneAProposer({ slug: 'z', rubrique: 'animations-salees', prixCents: null }), null);
});
