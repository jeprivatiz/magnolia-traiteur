'use strict';
/* règle Jean-Luc (2026-12-25) : dès qu'il y a du personnel sur un devis, il a sa rubrique « Personnel », jamais dans Options */
const test = require('node:test');
const assert = require('node:assert');
const S = require('../public/js/devis-sections.js');
const IA = require('../server/ia.js');
const { createStore } = require('../server/store');
const { createApp } = require('../server/index.js');

const T = t => ({ type: 'titre', designation: t });
const P = { 'maitre-d-hotel': { rubrique: 'personnel' }, 'bain-marie': { rubrique: 'indispensables' }, buffet: { rubrique: 'cocktails-buffets' }, hermine: { rubrique: 'musique-animations', autresRubriques: ['personnel'] } };
const F = s => P[s];
const noms = l => l.map(x => x.designation);
const buffet = { designation: 'Buffet', produit: 'buffet' }, bain = { designation: 'Bain-marie', produit: 'bain-marie' };
const service = { designation: 'Personnel de service polyvalent', unite: 'heure' }, maitre = { designation: 'Maître d’hôtel', produit: 'maitre-d-hotel', personnel: true };
const note = { type: 'titre', note: true, designation: 'Frais de livraison à venir' };

test('personnel rangé dans Options : rubrique Personnel créée avant Options, observation laissée à sa place', () => {
  const r = S.personnelEnRubrique([T('Buffet & cocktail'), buffet, T('Options'), bain, service, maitre, note], F);
  assert.deepStrictEqual(noms(r), ['Buffet & cocktail', 'Buffet', 'Personnel', 'Personnel de service polyvalent', 'Maître d’hôtel', 'Options', 'Bain-marie', 'Frais de livraison à venir']);
  assert.strictEqual(S.personnelEnRubrique(r, F), r, 'déjà rangé : rien ne change');
});
test('Options ne contenait que du personnel : son titre disparaît ; section écrite à la main gardée', () => {
  assert.deepStrictEqual(noms(S.personnelEnRubrique([T('Buffet & cocktail'), buffet, T('Options'), maitre, note], F)), ['Buffet & cocktail', 'Buffet', 'Personnel', 'Maître d’hôtel', 'Frais de livraison à venir']);
  assert.deepStrictEqual(noms(S.personnelEnRubrique([T('Soirée sur la péniche'), maitre, buffet], F)), ['Soirée sur la péniche', 'Buffet', 'Personnel', 'Maître d’hôtel']);
});
test('rubriques écrites à la main (Plats, Accompagnements, Sauces) : jamais défaites', () => {
  const plat = { designation: 'Yassa', produit: 'buffet' }, riz = { designation: 'Riz', produit: 'buffet' }, sauce = { designation: 'Sauce chien', produit: 'buffet' };
  const r = S.personnelEnRubrique([T('Plats'), plat, T('Accompagnements'), riz, T('Sauces'), sauce, T('Options'), bain, service, maitre, note], F);
  assert.deepStrictEqual(noms(r), ['Plats', 'Yassa', 'Accompagnements', 'Riz', 'Sauces', 'Sauce chien', 'Personnel', 'Personnel de service polyvalent', 'Maître d’hôtel', 'Options', 'Bain-marie', 'Frais de livraison à venir']);
  assert.strictEqual(S.personnelEnRubrique(r, F), r);
});
test('devis sans titres : rangé en sections ; devis sans personnel : intact', () => {
  assert.deepStrictEqual(noms(S.personnelEnRubrique([service, buffet], F)), ['Buffet & cocktail', 'Buffet', 'Personnel', 'Personnel de service polyvalent']);
  const a = [buffet, bain]; assert.strictEqual(S.personnelEnRubrique(a, F), a);
});
test('métiers tapés à la main reconnus, les plats du chef non', () => {
  for (const d of ['2 serveurs', 'Maître d’hôtel', 'Hôtesse d’accueil', 'Barman', '3 x cuisiniers', 'Vigile']) assert.strictEqual(S.sectionDe({ designation: d }, F), 'personnel', d);
  for (const d of ['Repas servi à table, élaboré par le chef', 'Bar à huîtres', 'Service de table']) assert.notStrictEqual(S.sectionDe({ designation: d }, F), 'personnel', d);
  assert.strictEqual(S.sectionDe({ designation: 'Hermine', produit: 'hermine' }, F), 'personnel');
});
test('IA « modifier ce devis » : le personnel ajouté est marqué personnel', () => {
  const r = IA.appliquerModif({ operations: [{ op: 'personnel', serveurs: 2, heures: 5 }] }, { lignes: [T('Options'), bain], evenement: {} }, { bySlug: new Map() }, [], {});
  assert.strictEqual(r.lignes.at(-1).personnel, true);
});
test('serveur : brouillon enregistré → rubrique Personnel ; devis déjà envoyé laissé tel quel', async () => {
  const quiet = { info() {}, log() {}, error: console.error, warn() {} };
  const store = createStore({ DATA_DIR: require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'mg-pers-')) });
  await createApp({ store, log: quiet, env: { ADMIN_EMAIL: 'admin@test.fr', ADMIN_PASSWORD: 'Test-2026!', SESSION_SECRET: 'x'.repeat(40) } });
  const lignes = [T('Buffet & cocktail'), { designation: 'Buffet' }, T('Options'), service];
  await store.set('devis/b1', { id: 'b1', statut: 'brouillon', lignes });
  await store.set('devis/e1', { id: 'e1', statut: 'envoye', lignes });
  assert.deepStrictEqual(noms((await store.get('devis/b1')).lignes), ['Buffet & cocktail', 'Buffet', 'Personnel', 'Personnel de service polyvalent']);
  assert.deepStrictEqual(noms((await store.get('devis/e1')).lignes), noms(lignes));
});
