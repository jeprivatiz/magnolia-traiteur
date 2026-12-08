'use strict';
/*
 * Le plateau du jour (Jean-Luc, 2026-12-01) — Back-office › CRM › Plateaux repas › Plateau du jour.
 * Sa composition change d'un jour à l'autre : une composition « habituelle » (par défaut) et, pour chaque date de livraison,
 * ce qui change (entrée, plat, fromage, pain, dessert ; case vide = composition habituelle).
 * - Le site montre la composition du prochain jour de livraison (fiche produit et carré de la page Plateaux repas),
 *   et, dans Ma sélection, celle de la date choisie.
 * - Chaque commande garde la composition de SA date de livraison, figée quand elle est validée (ligne de devis `menuJour`) :
 *   c'est elle qu'on voit en cliquant sur le plateau du jour dans CRM › Plateaux repas, dans les SMS et sur la fiche imprimable.
 * Données : `plateauDuJour/menus` { defaut: {entree, plat, fromage, pain, dessert}, jours: { 'AAAA-MM-JJ': {…} } }.
 */
const { DU_JOUR_SLUG } = require('./plateaux-repas');

const CHAMPS = [['entree', 'Entrée'], ['plat', 'Plat, à réchauffer 2 minutes, en remuant à mi-chauffe'], ['fromage', 'Fromage'], ['pain', 'Pain'], ['dessert', 'Dessert']];
const COURT = { entree: 'Entrée', plat: 'Plat', fromage: 'Fromage', pain: 'Pain', dessert: 'Dessert' };
/* composition d'origine de la fiche (server/plateaux-repas.js, plateauDuJour) */
const DEFAUT = {
  entree: 'quiche lorraine individuelle et sa salade de jeunes pousses',
  plat: 'suprême de volaille, sauce crème aux champignons (200 g), et son flan de légumes (300 g)', /* grammages : Jean-Luc, 2026-12-03 */
  fromage: 'brie de Meaux',
  pain: 'petit pain individuel',
  dessert: 'tarte fine aux pommes',
};
const s = (v, n = 160) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const estDate = d => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''));

function nettoyerMenu(m = {}) { const o = {}; for (const [k] of CHAMPS) { const v = s(m?.[k]); if (v) o[k] = v; } return o; }
function nettoyer(b = {}, auj = '') {
  const defaut = { ...DEFAUT, ...nettoyerMenu(b.defaut) };
  const jours = {};
  for (const [d, m] of Object.entries(b.jours || {}).slice(0, 400)) {
    if (!estDate(d) || (auj && d < auj)) continue;
    const x = nettoyerMenu(m);
    for (const k of Object.keys(x)) if (x[k] === defaut[k]) delete x[k];
    if (Object.keys(x).length) jours[d] = x;
  }
  return { defaut, jours };
}
async function lire(store) { const d = await store.get('plateauDuJour/menus'); return { defaut: { ...DEFAUT, ...nettoyerMenu(d?.defaut) }, jours: d?.jours || {}, majLe: d?.majLe || '', majPar: d?.majPar || '' }; }
/* composition pour une date de livraison */
function menuPour(doc, date) {
  const j = (estDate(date) && doc?.jours?.[date]) || {};
  return { ...DEFAUT, ...(doc?.defaut || {}), ...nettoyerMenu(j), date: estDate(date) ? date : '', special: !!Object.keys(nettoyerMenu(j)).length };
}
const majuscule = t => t ? t[0].toUpperCase() + t.slice(1) : '';
const texte = m => CHAMPS.filter(([k]) => m?.[k]).map(([k]) => `${COURT[k]} : ${m[k]}`).join(' · ');
/* groupe « Menu du jour » ajouté aux choix du plateau dans les messages (une ligne par plat) */
const groupe = m => ({ titre: 'Au menu', menu: true, items: CHAMPS.filter(([k]) => m?.[k]).map(([k]) => ({ label: `${COURT[k]} : ${m[k]}`, n: 0 })) });

const jourParis = (n = 0, now = Date.now()) => new Date(now + n * 864e5).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
const jourCourt = d => new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Paris' });
/* les jours (7 prochains) dont la composition change : ce qui change seulement */
function prochains(doc, now = Date.now()) {
  const out = [];
  for (let i = 1; i <= 7; i++) { const d = jourParis(i, now), j = nettoyerMenu(doc?.jours?.[d]); if (Object.keys(j).length) out.push({ date: d, change: j }); }
  return out;
}
/* la fiche produit, avec la composition d'un jour à la place des lignes « - **Entrée** : … » */
const RE = { entree: /^- \*\*Entrée/, plat: /^- \*\*Plat/, fromage: /^- \*\*Fromage/, pain: /^- \*\*Pain/, dessert: /^- \*\*Dessert/ };
function appliquer(p, m, suite = []) {
  if (!p || p.slug !== DU_JOUR_SLUG) return p;
  let sp = (p.sousPhoto || []).map(l => { for (const [k, re] of Object.entries(RE)) if (re.test(l) && m[k]) { const t = (l.match(/^- \*\*(.+?)\*\*/) || [])[1] || COURT[k]; return `- **${t}** : ${m[k]}`; } return l; });
  if (suite.length) {
    const i = sp.findIndex(l => /^Livré dans/.test(l));
    const bloc = ['**Les prochains jours, ce qui change :**', ...suite.map(x => `- **${majuscule(jourCourt(x.date))}** : ${CHAMPS.filter(([k]) => x.change[k]).map(([k]) => `${COURT[k].toLowerCase()} ${x.change[k]}`).join(' ; ')}`), ''];
    sp = i >= 0 ? [...sp.slice(0, i), ...bloc, ...sp.slice(i)] : [...sp, '', ...bloc];
  }
  const extrait = CHAMPS.filter(([k]) => m[k] && k !== 'pain').map(([k]) => majuscule(m[k])).join(' · ') + ' · Pain.';
  return { ...p, sousPhoto: sp, extrait, description: [extrait], menuJour: m };
}

module.exports = { CHAMPS, DEFAUT, DU_JOUR_SLUG, nettoyer, nettoyerMenu, lire, menuPour, texte, groupe, jourParis, prochains, appliquer };
