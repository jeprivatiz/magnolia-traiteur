'use strict';
const test = require('node:test');
const assert = require('node:assert');
const L = require('../server/lieux-opportunite');

const lieux = [{ slug: 'loft-de-tito', nom: 'Le Loft de Tito' }, { slug: 'peniche-x', nom: 'La Péniche Marcounet' }];

test('lieu choisi depuis la sélection du site (ligne lieu-<slug>)', () => {
  assert.deepStrictEqual(L.lieuxChoisis({ lignes: [{ slug: 'lieu-loft-de-tito', titre: 'Loft' }, { slug: 'accras' }] }, [], lieux), ['Le Loft de Tito']);
});
test('lieu demandé par e-mail (1001 Salles) reconnu ou gardé tel quel', () => {
  assert.deepStrictEqual(L.lieuxChoisis({ lieuDemande: 'loft de tito' }, [], lieux), ['Le Loft de Tito']);
  assert.deepStrictEqual(L.lieuxChoisis({ lieuIntrouvable: { nomLu: 'Salle Inconnue' } }, [], lieux), ['Salle Inconnue']);
});
test('lieu remplacé : on montre celui que le client avait choisi', () => {
  assert.deepStrictEqual(L.lieuxChoisis({ lieuRemplace: { de: 'Appartement des Champs-Élysées', par: 'Le Loft de Tito' } }, [{ ticketId: 't', evenement: { lieu: 'Le Loft de Tito' } }], lieux), ['Appartement des Champs-Élysées']);
});
test('anciennes demandes e-mail : lieu repris du devis de l’IA, pas des devis premiers prix', () => {
  assert.deepStrictEqual(L.lieuxChoisis({}, [{ ticketId: 't', premierPrix: true, evenement: { lieu: 'La Péniche Marcounet' } }], lieux), []);
  assert.deepStrictEqual(L.lieuxChoisis({}, [{ ticketId: 't', evenement: { lieu: 'La Péniche Marcounet' } }], lieux), ['La Péniche Marcounet']);
  assert.deepStrictEqual(L.lieuxChoisis({}, [{ evenement: { lieu: 'Mairie' } }], lieux), []);
});
test('sans doublon', () => {
  assert.deepStrictEqual(L.lieuxChoisis({ lieuDemande: 'Le Loft de Tito', evenement: { lieu: 'le loft de tito' } }, [], lieux), ['Le Loft de Tito']);
});
