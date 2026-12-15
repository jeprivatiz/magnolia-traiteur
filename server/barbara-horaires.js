'use strict';
/* Pause automatique de Barbara par personne (Jean-Luc, 2026-12-15, pour faire des économies) :
   ex. Stéphanie coupée chaque jour de 19 h à 9 h le lendemain, Barbara revient toute seule.
   Réglage _barbaraHoraires = { <uid>: { jours: 'tous' | 'semaine' | 'weekend', de: 'HH:MM', a: 'HH:MM' } }, heure de Paris.
   Les jours sont ceux où la pause COMMENCE : « du lundi au vendredi, de 19 h à 9 h » = du lundi soir au samedi 9 h.
   Le propriétaire n'est jamais mis en pause (vérifié dans server/index.js). */

const JOURS = { tous: [0, 1, 2, 3, 4, 5, 6], semaine: [1, 2, 3, 4, 5], weekend: [6, 0] };
const JOURS_TXT = { tous: 'tous les jours', semaine: 'du lundi au vendredi', weekend: 'le samedi et le dimanche' };
const HEURE = /^([01]\d|2[0-3]):([0-5]\d)$/;

const minutes = h => { const m = HEURE.exec(String(h || '')); return m ? +m[1] * 60 + +m[2] : null; };
/* « 9 h », « 19 h 30 » */
const heureTxt = h => { const m = minutes(h); if (m == null) return ''; const mm = m % 60; return Math.floor(m / 60) + ' h' + (mm ? ' ' + String(mm).padStart(2, '0') : ''); };

/* réglage propre ou null (pause retirée) */
function nettoyer(p) {
  if (!p || !JOURS[p.jours]) return null;
  const de = minutes(p.de), a = minutes(p.a);
  if (de == null || a == null || de === a) return null;
  return { jours: p.jours, de: p.de, a: p.a };
}

/* jour de la semaine (0 = dimanche) et minutes depuis minuit, à Paris */
function paris(date) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date);
  const v = t => f.find(x => x.type === t)?.value;
  return { jour: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(v('weekday')), min: +v('hour') * 60 + +v('minute') };
}

/* null si Barbara est ouverte ; sinon { retour: '9 h', message } */
function pauseEnCours(p, date = new Date()) {
  p = nettoyer(p); if (!p) return null;
  const de = minutes(p.de), a = minutes(p.a), J = JOURS[p.jours], { jour, min } = paris(date);
  const veille = (jour + 6) % 7;
  const coupee = de < a ? J.includes(jour) && min >= de && min < a
    : (J.includes(jour) && min >= de) || (J.includes(veille) && min < a);
  if (!coupee) return null;
  const retour = heureTxt(p.a);
  return { retour, message: `Barbara est en pause pour votre compte en ce moment. Elle revient à ${retour}.` };
}

/* phrase pour l'écran de Jean-Luc : « Pause tous les jours de 19 h à 9 h le lendemain » */
function resume(p) {
  p = nettoyer(p); if (!p) return '';
  return `Pause ${JOURS_TXT[p.jours]} de ${heureTxt(p.de)} à ${heureTxt(p.a)}${minutes(p.a) < minutes(p.de) ? ' le lendemain' : ''}`;
}

module.exports = { JOURS, nettoyer, pauseEnCours, resume, heureTxt };
