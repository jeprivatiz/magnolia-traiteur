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

test('locations sans animateur et textes au vrai tarif', () => {
  const { corrigeTexte } = require('../server/animateurs-animations');
  assert.strictEqual(personneAProposer({ slug: 'animation-pop-corn', rubrique: 'douceurs', rangement: 'animations', prixCents: 12000 }), null);
  assert.strictEqual(personneAProposer({ slug: 'bar-a-foie-gras', rubrique: 'animations-salees', prixCents: 1090 }), null);
  assert.strictEqual(corrigeTexte('Personnel à 34,90 € HT/heure et livraison en supplément.', 'crepes-a-volonte', 3990, 4), 'Animateur ou animatrice à 39,90 € TTC/heure (4 heures minimum) et livraison en supplément.');
  assert.strictEqual(corrigeTexte('Animateur : 34,90 € HT/heure, minimum 2 heures, livraison', 'animation-barbe-a-papa-a-volonte', 3990, 4), 'Animateur ou animatrice : 39,90 € TTC/heure, minimum 4 heures, livraison');
  assert.strictEqual(corrigeTexte('Animateur et livraison en supplément selon zone.', 'candy-bar-a-la-location', 3990, 4), 'Livraison en supplément selon zone.');
});
