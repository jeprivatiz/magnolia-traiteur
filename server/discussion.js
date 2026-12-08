'use strict';
/* « Où en êtes-vous avec votre client ? » (Jean-Luc, 2026-12-08) : au clic sur « En discussion », le commercial écrit ou dicte
 * une observation ; si elle parle d'un rappel (« je le rappelle mardi à 14 h »), on lui propose le rendez-vous tout prêt
 * pour son agenda. Lecture de la date : l'IA si elle est branchée, sinon (ou si elle échoue) cette lecture simple en français. */

const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MOIS = ['janv', 'fevr', 'mars', 'avr', 'mai', 'juin', 'juil', 'aout', 'sept', 'oct', 'nov', 'dec'];
const sansAccents = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’']/g, ' ');
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/* aujourd'hui à Paris, en date « murale » (année, mois, jour) */
const auj = now => { const [y, m, j] = new Date(now).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }).split('-').map(Number); return new Date(y, m - 1, j, 12); };

/* la partie de la note qui parle du rappel (« … il faut que je le rappelle mardi à 14 h ») : on lit après le dernier mot de rappel */
const MOTS_RAPPEL = /(rappel\w*|recontact\w*|rdv|rendez vous|visio|reappel\w*|appeler|telephoner|repasser|revoir|relancer)/g;

function lireHeure(t) {
  if (/\bmidi\b/.test(t)) return '12:00';
  const m = t.match(/\b(\d{1,2})\s*(?:h|heures?|:)\s*(\d{2})?\b/);
  if (!m) return '';
  const h = +m[1], mn = +(m[2] || 0);
  if (h > 23 || mn > 59) return '';
  return `${String(h).padStart(2, '0')}:${String(mn).padStart(2, '0')}`;
}
function lireDate(t, base) {
  const d = new Date(base);
  if (/apres demain/.test(t)) { d.setDate(d.getDate() + 2); return d; }
  if (/\bdemain\b/.test(t)) { d.setDate(d.getDate() + 1); return d; }
  if (/\baujourd hui\b|\bce (matin|midi|soir)\b|\bcet apres midi\b/.test(t)) return d;
  let m = t.match(/\bdans (\d{1,2}|un|une|deux|trois|quatre|cinq) (jours?|semaines?)\b/);
  if (m) { const n = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5 }[m[1]] || +m[1]; d.setDate(d.getDate() + n * (/semaine/.test(m[2]) ? 7 : 1)); return d; }
  m = t.match(/\b(\d{1,2})\s*\/\s*(\d{1,2})(?:\s*\/\s*(\d{2,4}))?\b/);
  if (m) { const y = m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : d.getFullYear(); const x = new Date(y, +m[2] - 1, +m[1], 12); if (!m[3] && x < d) x.setFullYear(y + 1); return x; }
  m = t.match(/\b(\d{1,2}|1er)\s+(janv|fevr|mars|avr|mai|juin|juil|aout|sept|oct|nov|dec)\w*\b/);
  if (m) { const x = new Date(d.getFullYear(), MOIS.indexOf(m[2]), parseInt(m[1], 10) || 1, 12); if (x < d) x.setFullYear(x.getFullYear() + 1); return x; }
  if (/semaine prochaine/.test(t) && !JOURS.some(j => t.includes(j))) { d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7)); return d; }
  m = t.match(new RegExp(`\\b(${JOURS.join('|')})\\b`));
  if (m) { const k = JOURS.indexOf(m[1]); const n = (k - d.getDay() + 7) % 7 || 7; d.setDate(d.getDate() + n); return d; }
  m = t.match(/\ble (\d{1,2}|1er)\b/);
  if (m) { const j = parseInt(m[1], 10) || 1, x = new Date(d.getFullYear(), d.getMonth(), j, 12); if (x <= d) x.setMonth(x.getMonth() + 1); return x; }
  return null;
}
/* { date: 'AAAA-MM-JJ', heure: 'HH:MM' (vide si non dite), type } ou null */
function lireRappel(texte, now = Date.now()) {
  const t0 = sansAccents(texte);
  let i = -1, m; MOTS_RAPPEL.lastIndex = 0;
  while ((m = MOTS_RAPPEL.exec(t0))) i = m.index;
  const t = i >= 0 ? t0.slice(i) : t0;
  const base = auj(now), d = lireDate(t, base);
  if (!d) return null;
  const heure = lireHeure(t);
  if (iso(d) < iso(base)) return null;
  return { date: iso(d), heure, type: /\bvisio\b/.test(t) ? 'visio' : 'appel' };
}

function promptRappel(texte, now = Date.now()) {
  const jour = new Date(now).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return `Nous sommes le ${jour} (heure de Paris). Un commercial d'un traiteur a noté ceci après un échange avec son client :
"""${String(texte).slice(0, 2000)}"""
Le commercial prévoit-il de rappeler, recontacter ou revoir le client à un moment précis (à venir) ? Ignore les dates passées (appel déjà eu) et la date de l'événement du client.
Réponds UNIQUEMENT en JSON : {"rappel": true|false, "date": "AAAA-MM-JJ", "heure": "HH:MM" (vide si non dite), "type": "appel"|"visio", "motif": "phrase courte (moins de 80 caractères) : pourquoi rappeler"}`;
}
function nettoyerRappel(j, now = Date.now()) {
  if (!j || !j.rappel || !/^\d{4}-\d{2}-\d{2}$/.test(j.date || '')) return null;
  if (j.date < iso(auj(now))) return null;
  return { date: j.date, heure: /^\d{2}:\d{2}$/.test(j.heure || '') ? j.heure : '', type: j.type === 'visio' ? 'visio' : 'appel', motif: String(j.motif || '').slice(0, 120) };
}

module.exports = { lireRappel, promptRappel, nettoyerRappel };
