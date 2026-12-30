'use strict';
/* Plateau retiré d'un bon de commande → plateaux qui peuvent le remplacer (Jean-Luc et Stéphanie, 2026-12-30) :
   « si je supprime le mini club, 42 pièces, il faut que tu me trouves 42 pièces ailleurs ». Règle :
   - au moins autant de pièces que le plateau retiré, avec le moins de surplus possible ;
   - salé remplacé par salé, sucré par sucré ; le plateau proposé est de la même sorte (jamais une salade pour des canapés) ;
   - un plateau contraire aux allergies ou régimes signalés n'est jamais proposé d'office ; il reste dans la liste avec la raison ;
   - de préférence un plateau pas encore dans la commande. */
const PM = require('./plateaux-metro'), RG = require('./regimes');

/* besoins lus dans un texte libre (« 2 invités sans gluten, 1 allergie aux arachides ») ; dans le doute, on garde le besoin */
const MOTS_REGIME = [['vegan', /\b(vegan\w*|vegetalien\w*)\b/], ['vegetarien', /\b(vegetarien\w*|vege)\b/], ['halal', /\bhalal\b/], ['casher', /\b(casher|kasher)\b/], ['sans_porc', /\bporc\b/], ['sans_alcool', /\bsans alcool\b/]];
function besoinsTexte(texte) {
  const t = RG.cle(texte), regimes = MOTS_REGIME.filter(([, re]) => re.test(t)).map(([k]) => k), al = [], aliments = [];
  const mots = t.split(' ');
  mots.forEach((m, i) => { for (const x of [m, m + ' ' + (mots[i + 1] || ''), [m, mots[i + 1], mots[i + 2]].join(' ')]) if (RG.besoins({ allergenes: [x] }).allergenes.length) al.push(x); });
  for (const m of t.matchAll(/\b(?:allergi\w*|intoleran\w*) (?:au|aux|a la|a l|a) (\w{3,})/g)) aliments.push(m[1]);
  for (const m of t.matchAll(/\bsans (\w{3,})/g)) if (!/^(porc|alcool|allergi\w*)$/.test(m[1])) aliments.push(m[1]);
  if (/\bfruits? de mer\b/.test(t)) al.push('crustace', 'mollusque');
  return RG.besoins({ allergenes: al, regimes, aliments: aliments.filter(x => !/^fruits?$/.test(x)) });
}

const GROUPE = x => { const f = PM.familleDe(x); return f === 'pieces' ? 'plateau' : f; };
const VEGE = /veget|legume/;

/* retire = plateau de la liste ; pieces = pièces à retrouver ; n = nombre de plateaux retirés ; deja = ids déjà dans la commande */
function proposer({ retire, pieces, n = 1, deja = [], texte = '', liste = [] }) {
  const but = +pieces > 0 ? +pieces : 0, bes = besoinsTexte(texte), pris = new Set(deja), type = PM.typeDe(retire), vege = VEGE.test(RG.cle(retire.nom));
  const L = PM.avecPieces(liste).filter(x => !x.archive && x.id !== retire.id && x.pieces > 0 && PM.typeDe(x) === type).map(x => {
    const j = RG.vide(bes) ? { etat: 'ok', raisons: [] } : RG.juger({ nom: x.nom, composition: x.composition, ...RG.infoFiche(x) }, bes);
    const nb = Math.max(1, Math.ceil(but / x.pieces - 1e-9)), meme = GROUPE(x) === GROUPE(retire);
    const cout = nb * x.pieces - but + 15 * Math.max(0, nb - Math.max(1, n)) + (pris.has(x.id) ? 40 : 0) + (x.aVerifier ? 10 : 0) + (j.etat === 'a_verifier' ? 25 : 0) + (vege && !VEGE.test(RG.cle(x.nom)) ? 60 : 0);
    return { id: x.id, nom: x.nom, pieces: x.pieces, n: nb, etat: j.etat, raisons: j.raisons, meme, cout };
  }).sort((a, b) => (a.etat === 'non') - (b.etat === 'non') || b.meme - a.meme || a.cout - b.cout || a.nom.localeCompare(b.nom, 'fr'));
  const p = but ? L.find(x => x.etat !== 'non' && x.meme) : null;
  return { propose: p ? p.id : '', besoins: RG.texteBesoins(bes), choix: L.map(({ cout, ...x }) => x) };
}

module.exports = { besoinsTexte, proposer };
