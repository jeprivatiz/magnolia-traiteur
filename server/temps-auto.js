'use strict';
/*
 * Temps passé sur le site, ajouté tout seul au « Suivi du temps » (demande du 2027-01-01) : SEULEMENT pour le compte du responsable (ADMIN_EMAIL).
 * Pour toute l'équipe, rien ne change : chacun note ses heures lui-même, et le Journal d'activité reste un compteur séparé.
 * Rien n'est enregistré : ces fiches sont calculées à la lecture d'après les signes de vie (_presence). Ce qu'il note lui-même
 * (fiche ou chronomètre) passe toujours avant : le temps du site lui laisse la place, rien n'est compté deux fois.
 * Une fiche par jour et par type de travail ; `minutes` = temps cumulé, `plages` = les moments de la journée.
 */
const { minuteParis } = require('./presence-courbe');
const DEPUIS = '2026-12-31'; /* la rubrique minute par minute n'est connue en entier que depuis ce jour */
const GESTION = 'Gestion du site et du back-office';
/* rubrique du back-office → type de travail (noms de server/temps-types.js) et sa famille */
const TYPES = [
  ['Nouvelles demandes et premier e-mail', 'Commercial et devis', ['demandes']],
  ['Création et envoi de devis', 'Commercial et devis', ['devis', 'crm', 'validees', 'tarifs']],
  ['Relances clients', 'Commercial et devis', ['suivi']],
  ['Traitement des e-mails', 'Commercial et devis', ['boite', 'gmail']],
  ['Appels et rendez-vous clients', 'Commercial et devis', ['appel', 'appels-ecoutes']],
  ['Fiches clients et entreprises', 'Commercial et devis', ['clients', 'recherche']],
  ['Envois groupés e-mail ou SMS', 'Commercial et devis', ['envois', 'promos', 'bons', 'remarketing', 'anniversaires']],
  ['Bons de commande', 'Organisation', ['prepa', 'gplateaux', 'plateaux']],
  ['Envoi des déroulés', 'Organisation', ['deroules']],
  ['Planning : gérer le personnel', 'Organisation', ['planning']],
  ['Planning et agenda', 'Organisation', ['agenda']],
  ['Mise à jour des tâches', 'Organisation', ['taches']],
  ['Inventaire (stock, cave, matériel)', 'Entrepôt et stock', ['stocks']],
  ['Factures et règlements', 'Administratif', ['factures', 'depenses']],
  ['Fiches produits', 'Site internet et communication', ['catalogue', 'produits-teamleader', 'achats']],
  ['Fiches lieux', 'Site internet et communication', ['lieux']],
  ['Photos et textes du site', 'Site internet et communication', ['site', 'pages', 'medias', 'photos']],
  ['Reportages du blog', 'Site internet et communication', ['blog']],
  ['Récolte des avis et témoignages', 'Site internet et communication', ['avis']],
  [GESTION, 'Administratif', []], /* tableau de bord, équipe, réglages, statistiques, et tout ce qui n'a pas de rubrique */
];
const typeDe = z => TYPES.find(t => t[2].includes(z)) || TYPES[TYPES.length - 1];
const hm = m => { const x = Math.min(1439, Math.max(0, Math.floor(m))); return String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0'); };
/* minute de la journée à Paris, avec les secondes */
const minute = t => minuteParis(t) + (t % 60e3) / 60e3;

/* plages de présence en [début, fin, rubrique], chaque plage gardant la minute de son dernier signe (même calcul que le Journal) */
function morceaux(doc) {
  const out = [], S = (doc?.segs || []).filter(s => Array.isArray(s) && s[1] >= s[0]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  for (const p of (doc?.plages || []).filter(x => Array.isArray(x) && x[1] >= x[0]).sort((a, b) => a[0] - b[0])) {
    const fin = p[1] + 60e3; let t = p[0], z = 'autre';
    for (const [a, b, r] of S) {
      if (b < p[0] || a > p[1]) continue;
      if (a > t) { out.push([t, a, 'autre']); t = a; }
      if (b > t) { out.push([t, b, r]); t = b; }
      z = r;
    }
    out.push([t, fin, t < p[1] ? 'autre' : z]);
  }
  return out.map(([a, b, z]) => { const d = minute(a); return [d, Math.min(1440, d + (b - a) / 60e3), z]; }).filter(([a, b]) => b > a);
}
/* retire de [a, b] les moments déjà notés à la main */
function hors([a, b, z], pris) {
  let L = [[a, b]];
  for (const [c, d] of pris) L = L.flatMap(([x, y]) => d <= x || c >= y ? [[x, y]] : [[x, c], [d, y]].filter(([u, v]) => v - u > 1e-6));
  return L.map(([x, y]) => [x, y, z]);
}
/* fiches d'une journée ; `pris` = [[début, fin]] en minutes, déjà notés par la personne */
function journee({ uid, nom, jour, doc, pris = [] }) {
  const T = new Map();
  for (const [a, b, z] of morceaux(doc).flatMap(m => hors(m, pris))) { const t = typeDe(z), L = T.get(t) || []; L.push([a, b]); T.set(t, L); }
  /* arrondi sur le cumul : le total du jour reste juste à la minute */
  let cumul = 0, rendu = 0;
  return [...T].map(([t, L]) => {
    cumul += L.reduce((s, [a, b]) => s + b - a, 0);
    const minutes = Math.round(cumul) - rendu; if (minutes < 1) return null;
    rendu += minutes;
    const P = []; for (const [a, b] of L.sort((x, y) => x[0] - y[0])) { const d = P[P.length - 1]; if (d && a - d[1] < 1) d[1] = Math.max(d[1], b); else P.push([a, b]); }
    const plages = P.map(([a, b]) => ({ debut: hm(a), fin: hm(Math.max(b, a + 1)) })).filter(p => p.fin > p.debut);
    return { id: `auto-${jour}-${TYPES.indexOf(t)}`, uid, nom, date: jour, debut: hm(P[0][0]), fin: hm(P[P.length - 1][1]), plages, minutes, taches: [t[0]], famille: t[1], quoi: t[0], precision: '', depuis: 'auto' };
  }).filter(Boolean);
}

function creer({ store, email, bornes }) {
  const jourSuivant = j => { const d = new Date(j + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
  const jourDe = t => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
  const numero = j => Date.parse(j + 'T00:00:00Z') / 60e3;
  /* fiches automatiques du responsable entre deux dates ; `notees` = toutes les fiches écrites à la main */
  async function fiches(du, au, notees, now = Date.now()) {
    const em = String(email || '').trim().toLowerCase(), auj = jourDe(now); if (!em) return [];
    const u = (await store.list('_users')).find(d => String(d.data?.email || '').toLowerCase() === em); if (!u) return [];
    const a = du > DEPUIS ? du : DEPUIS, b = au < auj ? au : auj, jours = []; for (let j = a; j <= b; j = jourSuivant(j)) jours.push(j);
    if (!jours.length) return [];
    const docs = jours.length <= 45 ? await Promise.all(jours.map(j => store.get(`_presence/${u.id}_${j}`))) : (await store.list('_presence')).map(d => d.data).filter(d => d?.uid === u.id && d.jour >= a && d.jour <= b);
    const abs = notees.filter(x => x.uid === u.id).flatMap(bornes), c = await store.get('tempsChrono/' + u.id);
    if (c?.debut) { const fin = c.fin ? Date.parse(c.fin) : now, t = Date.parse(c.debut), d = numero(jourDe(t)) + minute(t); abs.push([d, d + Math.max(0, fin - t) / 60e3]); }
    return docs.filter(Boolean).flatMap(doc => { const o = numero(doc.jour); return journee({ uid: u.id, nom: u.data.name || u.data.email, jour: doc.jour, doc, pris: abs.map(([x, y]) => [x - o, y - o]).filter(([x, y]) => y > 0 && x < 1440) }); });
  }
  return { fiches };
}

module.exports = { creer, journee, typeDe, TYPES, DEPUIS };
