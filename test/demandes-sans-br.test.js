'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const BM = require('../server/boite-mail'), SB = require('../server/demandes-sans-br');

const vides = '    <br />\r\n'.repeat(150);
const ABC = `<br />\r\n<br />\r\n    Nouvelle demande de réservation - ABC Salles<br />\r\n${vides}      #outlook a { padding:0; }<br />\r\n      p { display:block;margin:13px 0; }<br />\r\n${vides}
@import url(https://fonts.googleapis.com/css2?family=Alan+Sans:wght@400;600;700&display=swap);<br />\r\n${vides}
@media only screen and (max-width:479px) {<br />\r\n      table.mj-full-width-mobile { width: 100% !important; }<br />\r\n    }<br />\r\n${vides}
Organisateur : Anne Exemple<br />\r\nDurée : 1 jour<br />\r\n${vides}Informations complémentaires : Bonjour,<br />\r\n<br />\r\nNous cherchons un lieu.<br />\r\n${vides}Email : anne@exemple.fr<br />\r\n`;
const PROPRE = /^Nouvelle demande de réservation - ABC Salles\n+Organisateur : Anne Exemple\nDurée : 1 jour\nInformations complémentaires : Bonjour,\nNous cherchons un lieu\.\nEmail : anne@exemple\.fr$/;

test('les <br /> et la mise en page disparaissent, le texte du client reste', () => {
  assert.match(BM.texteNet(ABC), PROPRE);
  assert.equal(BM.texteNet('a &lt;br /&gt;\n&lt;br /&gt;\nb'), 'a\nb');
  assert.equal(BM.texteNet('a<br><br>b'), 'a\n\nb');
  assert.equal(BM.texteNet('600;700&display=swap);<br />\n<br />\nBonjour'), 'Bonjour');
  assert.equal(BM.texteNet('Bonjour,\n\nJean <jean@exemple.fr>\n1 < 2'), 'Bonjour,\n\nJean <jean@exemple.fr>\n1 < 2');
});

test('reprise : demandes et e-mails déjà reçus, fin du message retrouvée, dates inchangées', async () => {
  const D = { 'tickets/t1': { updatedAt: 'x', messages: [{ sens: 'entrant', texte: ABC, html: '<br />' }, { sens: 'note', texte: 'ok' }] },
    'demandes/d1': { ticketId: 't1', updatedAt: 'y', message: 'Note IA.\n\nDemande reçue par e-mail (ABC salles) : ' + ABC.slice(0, 3000).trim() },
    'demandes/d2': { message: 'Bonjour', jointes: [{ id: 'd3', message: 'Note.\n\nDemande reçue par e-mail (ABC salles) : <br />\r\n<br />' }, { id: 'd4', message: 'ok' }] },
    'demandesJointes/d3': { ticketId: 't1', message: 'Note.\n\nDemande reçue par e-mail (ABC salles) : <br />\n<br />\nNouvelle' } };
  const store = { get: async k => D[k], set: async (k, v) => { D[k] = v; }, list: async c => Object.keys(D).filter(k => k.startsWith(c + '/')).map(k => ({ id: k.split('/')[1], data: D[k] })) };
  assert.deepEqual(await SB.reprendre({ store }), { tickets: 1, demandes: 2, jointes: 1 });
  const [avant, apres] = D['demandes/d1'].message.split('(ABC salles) : ');
  assert.equal(avant, 'Note IA.\n\nDemande reçue par e-mail '); assert.match(apres, PROPRE);
  assert.match(D['tickets/t1'].messages[0].texte, PROPRE); assert.equal(D['tickets/t1'].messages[0].html, '<br />');
  assert.equal(D['tickets/t1'].updatedAt, 'x'); assert.equal(D['demandes/d1'].updatedAt, 'y'); assert.equal(D['demandes/d2'].message, 'Bonjour');
  assert.match(D['demandesJointes/d3'].message.split('(ABC salles) : ')[1], PROPRE);
  assert.equal(D['demandes/d2'].jointes[0].message, D['demandesJointes/d3'].message); assert.equal(D['demandes/d2'].jointes[1].message, 'ok');
  assert.deepEqual(await SB.reprendre({ store }), { tickets: 0, demandes: 0, jointes: 0 });
});
