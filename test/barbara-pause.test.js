'use strict';
/* Pause dans la conversation avec Barbara (Jean-Luc 2026-12-15) : « attends, je cherche » → elle attend sans changer de sujet ;
   au retour elle demande « Est-ce qu'on a terminé ? … » et ne lance rien d'autre (rappels) pendant un échange. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const src = fs.readFileSync(path.join(__dirname, '../public/admin/barbara.js'), 'utf8');
const extrait = nom => { const i = src.indexOf('  function ' + nom + '('); assert.ok(i > 0, nom); const j = src.indexOf('\n  }\n', i); return src.slice(i, j + 4); };
const norm = src.match(/ {2}var norm = [^\n]+/)[0];
const ctx = vm.createContext({});
vm.runInContext(norm + extrait('nPause') + extrait('demandePause') + extrait('reponseRetour'), ctx);

test('phrases de pause reconnues, vraies questions laissées à Barbara', () => {
  for (const t of ['Attends', 'attends je cherche l’info', 'Une seconde', 'un instant s’il vous plaît', 'Laisse-moi chercher', 'Je reviens', 'deux minutes je regarde', 'Pause', 'je vais vérifier dans mes mails'])
    assert.equal(ctx.demandePause(t), true, t);
  for (const t of ['Combien de devis en attente ?', 'Je reviens sur le devis Dupont', 'attends le client veut 50 personnes', 'Quels sont mes rendez-vous de la semaine', 'Est-ce que tu peux attendre ?', 'je regarde les devis de cette semaine'])
    assert.equal(ctx.demandePause(t), false, t);
});

test('réponses à « Est-ce qu’on a terminé ? »', () => {
  assert.equal(ctx.reponseRetour('Oui c’est terminé'), 'fini');
  assert.equal(ctx.reponseRetour('on passe à autre chose'), 'fini');
  assert.equal(ctx.reponseRetour('non pas encore'), 'attendre');
  assert.equal(ctx.reponseRetour('attends'), 'attendre');
  assert.equal(ctx.reponseRetour('j’ai quelque chose à vous dire'), 'dire');
  assert.equal(ctx.reponseRetour('le client veut finalement cinquante personnes au lieu de quarante'), '');
});

test('les rappels ne coupent pas une conversation ; le retour de pause est signalé à l’IA', () => {
  assert.match(extrait('rappelsTaches'), /if \(echangeEnCours\(\)\) return;/);
  assert.match(src, /o\.reprise \? '\[Retour de pause\] ' \+ texte : texte/);
  const { systeme } = require('../server/barbara');
  const p = systeme({ qui: { nom: 'Jean-Luc BERNARD' } });
  assert.match(p, /PAS DE CHEVAUCHEMENT/);
  assert.match(p, /\[Retour de pause\]/);
  assert.match(p, /Est-ce qu’on a terminé \?/);
});
