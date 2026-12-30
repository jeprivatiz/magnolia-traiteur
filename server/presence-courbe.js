'use strict';
/* Courbe des heures de travail d'une personne (Jean-Luc, 2026-12-30) : d'après les signes de vie (_presence),
   une ligne par jour avec la première et la dernière activité, les plages et les trous de la journée.
   Heures en minutes depuis minuit, heure de Paris. */
const TROU = 30; /* minutes sans activité à partir desquelles on montre un trou */
const EN_COURS = 11 * 60e3;
const HM = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const minuteParis = t => { const p = Object.fromEntries(HM.formatToParts(t).map(x => [x.type, +x.value])); return p.hour * 60 + p.minute; };
const jourSuivant = j => { const d = new Date(j + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };

function journee(jour, doc, minutes, maintenant) {
  const brutes = (doc?.plages || []).filter(p => Array.isArray(p) && p[1] >= p[0]).sort((a, b) => a[0] - b[0]);
  if (!brutes.length) return { jour, minutes: 0, debut: null, fin: null, plages: [], trous: [], zones: {}, segs: [], enCours: false };
  const plages = brutes.map(([a, b]) => { const d = minuteParis(a); return [d, Math.min(1440, Math.max(d, minuteParis(b)) + 1)]; });
  const trous = [];
  for (let i = 1; i < plages.length; i++) if (plages[i][0] - plages[i - 1][1] >= TROU) trous.push([plages[i - 1][1], plages[i][0]]);
  /* rubriques : minutes par rubrique (depuis le 6 décembre 2026), et leur place dans la journée (depuis le 30 décembre 2026) */
  const zones = Object.fromEntries(Object.entries(doc.zones || {}).map(([z, ms]) => [z, Math.round(ms / 6e3) / 10]).filter(([, m]) => m > 0));
  const fins = new Set(brutes.map(p => p[1]));
  const segs = (doc.segs || []).map(([a, b, z]) => { const d = minuteParis(a); return [d, Math.min(1440, Math.max(d, minuteParis(b)) + (fins.has(b) ? 1 : 0)), z]; }).filter(([a, b]) => b > a);
  return { jour, minutes, debut: plages[0][0], fin: plages[plages.length - 1][1], plages, trous, zones, segs, enCours: maintenant - brutes[brutes.length - 1][1] <= EN_COURS };
}

/* docs : journées de présence de la personne ; minutesDe : même calcul que le tableau « Temps passé ».
   Les jours d'avant son tout premier signe ne sont pas des trous (rien n'était compté) : ils ne sont pas renvoyés. */
function courbe(docs, { du = '', au = '', aujourdhui, maintenant = Date.now(), minutesDe }) {
  const parJour = new Map(docs.filter(d => d?.jour).map(d => [d.jour, d]));
  const depuis = [...parJour.keys()].sort()[0] || '';
  const jours = [];
  if (depuis) {
    const fin = au && au < aujourdhui ? au : aujourdhui;
    for (let j = du > depuis ? du : depuis; j <= fin; j = jourSuivant(j)) { const d = parJour.get(j); jours.push(journee(j, d, d ? minutesDe(d) : 0, maintenant)); }
  }
  return { depuis, jours };
}
module.exports = { courbe, minuteParis, TROU };
