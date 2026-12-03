'use strict';
/*
 * Mise à disposition de plateaux chez les restaurateurs (Jean-Luc, 2026-12-03) — Back-office › CRM › Plateaux repas.
 * Magnolia dépose des plateaux vides (contenants) chez ses restaurateurs partenaires pour qu'ils les remplissent quand
 * on leur passe commande. Pour chaque restaurateur on note chaque mouvement :
 *   - « livraison » : plateaux vides déposés chez lui (date, nombre, livreur) ;
 *   - « reprise »   : plateaux vides repris ;
 *   - « comptage »  : plateaux vides comptés sur place (le stock réel ce jour-là).
 * L'état compare les plateaux déposés aux plateaux qu'on lui a fait remplir (nos commandes validées de SES plateaux,
 * à partir du premier dépôt) : ce qui devrait encore être chez lui, et, à chaque comptage, l'écart = plateaux disparus
 * (utilisés pour ses propres clients ?). Après un comptage, le stock compté devient la référence.
 * Données : `plateauxPrets/<id>` (une fiche par restaurateur, jamais lue par les pages du site).
 */
const { rid, nomPropre } = require('./util');

const TYPES = [
  ['livraison', '🚚 Plateaux déposés chez lui'],
  ['comptage', '🔍 Comptage sur place'],
  ['reprise', '↩ Plateaux repris'],
];
const PRIX_DEFAUT_CENTS = 400; /* ~4 € HT le plateau vide (Jean-Luc) */
/* le même jour : nos commandes d'abord (remplies le matin), puis les mouvements dans l'ordre où ils ont été saisis */
const ORDRE = { commande: 0, livraison: 1, reprise: 1, comptage: 1 };

const s = (v, n = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const estDate = d => /^\d{4}-\d\d-\d\d$/.test(String(d || ''));
const norm = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function nettoyerPartenaire(b = {}, avant = {}) {
  const prix = Math.round(Number(String(b.prixCents ?? avant.prixCents ?? PRIX_DEFAUT_CENTS).replace(',', '.')));
  return {
    ...avant,
    id: avant.id || s(b.id, 20) || 'rp' + rid(8),
    nom: s(b.nom ?? avant.nom, 120),
    contact: nomPropre(s(b.contact ?? avant.contact, 80)),
    tel: s(b.tel ?? avant.tel, 30),
    email: s(b.email ?? avant.email, 160).toLowerCase(),
    plateaux: [...new Set((Array.isArray(b.plateaux) ? b.plateaux : avant.plateaux || []).map(x => s(x, 120)).filter(Boolean))].slice(0, 80),
    prixCents: Number.isFinite(prix) && prix >= 0 && prix < 100000 ? prix : PRIX_DEFAUT_CENTS,
    note: s(b.note ?? avant.note, 500),
    mouvements: Array.isArray(avant.mouvements) ? avant.mouvements : [],
    creeLe: avant.creeLe || new Date().toISOString(),
  };
}

/* un mouvement saisi ; renvoie { erreur } si incomplet */
function nettoyerMouvement(b = {}, { par = '', aujourdhui = '' } = {}) {
  const type = TYPES.some(([k]) => k === b.type) ? b.type : '';
  if (!type) return { erreur: 'Choisissez ce que vous enregistrez (dépôt, comptage ou reprise).' };
  const date = estDate(b.date) ? b.date : '';
  if (!date) return { erreur: 'Indiquez la date.' };
  if (aujourdhui && date > aujourdhui) return { erreur: 'La date ne peut pas être dans le futur.' };
  const n = Number(String(b.nombre ?? '').replace(',', '.'));
  if (!Number.isInteger(n) || n < 0 || n > 100000 || (type !== 'comptage' && n === 0)) return { erreur: type === 'comptage' ? 'Indiquez le nombre de plateaux vides comptés (0 si aucun).' : 'Indiquez le nombre de plateaux.' };
  return { id: 'mv' + rid(8), type, date, nombre: n, livreur: s(b.livreur, 80), note: s(b.note, 300), par: s(par, 80), at: new Date().toISOString() };
}

/* plateaux du catalogue que ce restaurateur prépare, trouvés d'après les fiches produits (fournisseur) ou « Qui prévenir » */
function plateauxAuto(nom, produits = [], personnes = []) {
  const n = norm(nom); if (!n) return [];
  const out = new Set();
  for (const p of produits) if ((p.fournisseurs || []).concat(p.fournisseur ? [p.fournisseur] : []).some(f => norm(f) === n)) out.add(p.slug);
  for (const pe of personnes) if (norm(pe.nom) === n) for (const x of pe.plateaux || []) out.add(x);
  return [...out];
}

/*
 * L'état d'un restaurateur.
 *   commandes : [{ devisId, numero, statut, date, client, plateaux: [{ slug, qte }] }] (toutes les commandes de plateaux)
 *   slugs     : les plateaux qu'il prépare
 */
function etat(part, commandes = [], { slugs = [], aujourdhui = '' } = {}) {
  const S = new Set(slugs);
  const mv = (part.mouvements || []).filter(m => m && estDate(m.date));
  const depots = mv.filter(m => m.type === 'livraison');
  const debut = depots.reduce((m, x) => !m || x.date < m ? x.date : m, '');
  const cmds = [];
  if (debut && S.size) for (const c of commandes) {
    if (c.statut !== 'accepte' || !estDate(c.date) || c.date < debut) continue;
    const n = (c.plateaux || []).filter(x => S.has(x.slug)).reduce((t, x) => t + (Number(x.qte) || 0), 0);
    if (n > 0) cmds.push({ type: 'commande', date: c.date, nombre: n, devisId: c.devisId, numero: c.numero || '', client: c.client?.societe || c.client?.nom || '', avenir: !!aujourdhui && c.date > aujourdhui });
  }
  const lignes = [...mv.map(m => ({ ...m })), ...cmds.filter(c => !c.avenir)]
    .sort((a, b) => a.date.localeCompare(b.date) || ORDRE[a.type] - ORDRE[b.type] || String(a.at || '').localeCompare(String(b.at || '')));
  let solde = 0, deposes = 0, repris = 0, utilises = 0, disparus = 0, surplus = 0, dernierComptage = null;
  for (const l of lignes) {
    if (l.type === 'livraison') { solde += l.nombre; deposes += l.nombre; }
    else if (l.type === 'reprise') { solde -= l.nombre; repris += l.nombre; }
    else if (l.type === 'commande') { solde -= l.nombre; utilises += l.nombre; }
    else if (l.type === 'comptage') {
      l.attendu = solde; l.ecart = solde - l.nombre; /* > 0 : il en manque ; < 0 : il y en a plus que prévu */
      if (l.ecart > 0) disparus += l.ecart; else surplus -= l.ecart;
      solde = l.nombre; dernierComptage = l;
    }
    l.solde = solde;
  }
  const avenir = cmds.filter(c => c.avenir).sort((a, b) => a.date.localeCompare(b.date));
  const aVenir = avenir.reduce((t, c) => t + c.nombre, 0);
  /* jour où le stock ne suffira plus pour nos commandes déjà validées */
  let reste = solde, manqueLe = '', manque = 0;
  for (const c of avenir) { reste -= c.nombre; if (reste < 0 && !manqueLe) manqueLe = c.date; }
  if (reste < 0) manque = -reste;
  const joursDepuisComptage = dernierComptage && aujourdhui ? Math.round((Date.parse(aujourdhui) - Date.parse(dernierComptage.date)) / 864e5) : null;
  let statut = 'ok';
  if (!debut) statut = 'vide';
  else if (dernierComptage && dernierComptage.ecart > 0) statut = 'manque';
  else if (solde < 0) statut = 'negatif';
  else if (!dernierComptage || joursDepuisComptage > 30) statut = 'verifier';
  return {
    debut, deposes, repris, utilises, solde, aVenir, manque, manqueLe, disparus, surplus,
    valeurDisparusCents: disparus * (part.prixCents ?? PRIX_DEFAUT_CENTS),
    dernierComptage: dernierComptage ? { date: dernierComptage.date, nombre: dernierComptage.nombre, attendu: dernierComptage.attendu, ecart: dernierComptage.ecart } : null,
    joursDepuisComptage, statut,
    historique: [...lignes].reverse(), avenir,
  };
}

/* SMS au restaurateur à chaque mouvement (Jean-Luc, 2026-12-03) : une trace datée de ce qu'il a reçu, compté ou rendu.
   m : le mouvement ; tel : portable du livreur ; attendu : plateaux qui devraient être chez lui juste après ; ecart : au comptage */
const jourTxt = d => estDate(d) ? new Date(d + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }) : '';
function smsTexte(m, opts = {}) {
  const t = smsBase(m, opts), c = (m.corrections || []).slice(-1)[0];
  /* après une correction (Jean-Luc, 2026-12-03) : « CORRECTION … (et non 10) » */
  if (!opts.correction || !c) return t;
  const avant = c.avant?.nombre !== m.nombre ? ` (et non ${c.avant.nombre})` : '';
  return t.replace(/^Magnolia Traiteur : /, 'Magnolia Traiteur, CORRECTION : ').replace(/(\d+ plateaux? repas vides)/, `$1${avant}`);
}
function smsBase(m, { tel = '', attendu = null, ecart = null } = {}) {
  const qui = m.livreur ? `${m.livreur}${tel ? ' (' + tel + ')' : ''}` : '';
  const n = x => `${x} plateau${Math.abs(x) > 1 ? 'x' : ''}`;
  if (m.type === 'livraison') return `Magnolia Traiteur : le ${jourTxt(m.date)}, vous avez reçu ${n(m.nombre)} repas vides${qui ? `, livrés par ${qui}` : ''}. Ils sont réservés aux commandes Magnolia.${attendu != null ? ` Vous devez en avoir ${attendu} en stock.` : ''} Merci !`;
  if (m.type === 'reprise') return `Magnolia Traiteur : le ${jourTxt(m.date)}, nous avons repris ${n(m.nombre)} repas vides chez vous${qui ? ` (${qui})` : ''}.${attendu != null ? ` Il doit vous en rester ${attendu}.` : ''} Merci !`;
  return `Magnolia Traiteur : le ${jourTxt(m.date)}, ${n(m.nombre)} repas vides comptés chez vous${qui ? ` par ${qui}` : ''}.${ecart > 0 ? ` Nous en attendions ${m.nombre + ecart} : il en manque ${ecart}. Merci de nous rappeler.` : ecart < 0 ? ` Nous en attendions ${m.nombre + ecart}.` : ecart === 0 ? ' Le compte est bon, merci !' : ''}`;
}

module.exports = { smsTexte, TYPES, PRIX_DEFAUT_CENTS, nettoyerPartenaire, nettoyerMouvement, plateauxAuto, etat, norm };
