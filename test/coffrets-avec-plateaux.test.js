'use strict';
const test = require('node:test'), assert = require('node:assert');
const CMDP = require('../server/commande-plateaux');
const PCMD = require('../server/plateaux-commandes');

test('coffrets à partager commandés avec les plateaux repas', () => {
  const coffret = { slug: 'c', rubrique: 'coffrets-plateaux', prixCents: 3990, unite: 'plateau', titre: 'Plateau de 48 mini wraps' };
  const plateau = { slug: 'p', rubrique: 'plateaux-repas', prixCents: 1990, minCommandeCents: 10000 };
  assert.ok(CMDP.coffretAvecPlateaux(coffret));
  assert.ok(!CMDP.coffretAvecPlateaux({ ...coffret, statut: 'masque' }));
  assert.ok(!CMDP.coffretAvecPlateaux({ slug: 'dj', rubrique: 'musique-animations', prixCents: 50000 }));
  assert.strictEqual(CMDP.minCmdLigne({ avecPlateaux: true }, coffret), 10000);
  assert.strictEqual(CMDP.minCmdLigne({}, coffret), 0); /* vu ailleurs : parcours devis inchangé */
  assert.strictEqual(CMDP.minCmdLigne({}, plateau), 10000);
  assert.strictEqual(CMDP.quoiCommande(3, 2), '3 plateaux repas et 2 coffrets à partager');
  assert.strictEqual(CMDP.quoiCommande(0, 1), '1 coffret à partager');
  assert.ok(CMDP.livreSamedi({ ...coffret, titre: 'Coffret italien « Mamma Mia ! »' }));
  assert.ok(!CMDP.livreSamedi({ ...coffret, titre: 'Coffret fromages de nos régions' }));
  assert.ok(PCMD.estCommandePlateaux({ commandeDirecte: { at: 'x' }, lignes: [{ produit: 'c' }] }, new Map([['c', coffret]])));
});
