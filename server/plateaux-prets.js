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

/* ---------- dictée (Jean-Luc, 2026-12-03) : « Au Grand Large, le 3 décembre, 4 plateaux déposés par Liam Bernard » ----------
   Lecture sans IA : restaurateur (nom le plus proche), date, nombre, type, livreur. Ce qui manque reste vide : l'équipe vérifie avant d'enregistrer. */
const MOIS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
const NOMBRES = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16, vingt: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60, cent: 100 };
const VIDES = new Set(['au', 'aux', 'a', 'le', 'la', 'les', 'l', 'de', 'du', 'des', 'chez', 'restaurant', 'traiteur', 'et', 'd']);
const motsDe = t => norm(t).split(' ').filter(w => w && !VIDES.has(w));
/* un nombre écrit en lettres simples (« vingt-cinq », « trente deux ») */
function lettres(mots) {
  let n = 0, vu = false;
  for (const w of mots) { if (w in NOMBRES) { n += NOMBRES[w]; vu = true; } else if (vu) break; }
  return vu ? n : null;
}
function analyserDictee(texte, { partenaires = [], livreurs = [], aujourdhui = '' } = {}) {
  const t = norm(texte), auj = estDate(aujourdhui) ? aujourdhui : new Date().toISOString().slice(0, 10);
  const out = { texte: String(texte || '').slice(0, 500), partenaireId: '', type: 'livraison', date: '', nombre: null, livreur: '' };
  if (!t) return out;
  /* type */
  if (/\b(compt|inventaire|reste|il y en a)/.test(t)) out.type = 'comptage';
  else if (/\b(repris|reprise|recupere|rendu|retour)/.test(t)) out.type = 'reprise';
  /* date */
  const an = Number(auj.slice(0, 4));
  if (/\bavant hier\b/.test(t)) out.date = new Date(Date.parse(auj) - 2 * 864e5).toISOString().slice(0, 10);
  else if (/\bhier\b/.test(t)) out.date = new Date(Date.parse(auj) - 864e5).toISOString().slice(0, 10);
  else if (/\baujourd ?hui\b|\bce matin\b|\bcet apres midi\b/.test(t)) out.date = auj;
  const dm = t.match(new RegExp(`\\b(1er|\\d{1,2}|premier)\\s+(${MOIS.join('|')})(?:\\s+(\\d{4}))?\\b`));
  if (dm) {
    const j = /^(1er|premier)$/.test(dm[1]) ? 1 : Number(dm[1]), m = MOIS.indexOf(dm[2]) + 1;
    let a = dm[3] ? Number(dm[3]) : an;
    let d = `${a}-${String(m).padStart(2, '0')}-${String(j).padStart(2, '0')}`;
    if (!dm[3] && d > auj) d = `${a - 1}${d.slice(4)}`; /* « le 30 décembre » dit en janvier = l'an passé */
    out.date = d;
  }
  const num = t.match(/\b(\d{1,2})\s*\/\s*(\d{1,2})(?:\s*\/\s*(\d{2,4}))?\b/);
  if (!out.date && num) { const a = num[3] ? (num[3].length === 2 ? 2000 + Number(num[3]) : Number(num[3])) : an; out.date = `${a}-${num[2].padStart(2, '0')}-${num[1].padStart(2, '0')}`; }
  if (!out.date) out.date = auj;
  /* nombre : « 4 plateaux », « quatre plateaux », sinon un nombre seul qui n'est ni le jour ni l'année */
  const sansDate = dm ? t.replace(dm[0], ' ') : t;
  const nb = sansDate.match(/\b(\d{1,5})\s+(?:plateaux?|boites?|contenants?)\b/);
  if (nb) out.nombre = Number(nb[1]);
  else {
    const mots = sansDate.split(' '), i = mots.findIndex(w => /^(plateaux?|boites?|contenants?)$/.test(w));
    if (i > 0) { let k = i - 1; while (k > 0 && mots[k - 1] in NOMBRES) k--; out.nombre = lettres(mots.slice(k, i)); }
    if (out.nombre == null) { const seul = sansDate.match(/\b(\d{1,5})\b/); if (seul) out.nombre = Number(seul[1]); }
  }
  /* livreur : après « par » (ou « livré par »), le plus proche dans la liste */
  const par = texte && norm(texte).match(/\bpar\s+(.+)$/);
  if (par) {
    const dit = motsDe(par[1]).filter(w => !/^\d+$/.test(w)).slice(0, 4);
    let best = null, score = 0;
    for (const nom of livreurs) { const m = motsDe(nom), s = dit.filter(w => m.includes(w)).length; if (s > score) { score = s; best = nom; } }
    out.livreur = best || dit.map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
  }
  /* restaurateur : celui dont le plus de mots du nom sont dits */
  let best = null, score = 0;
  const tm = motsDe(par ? t.slice(0, t.lastIndexOf(' par ')) : t);
  for (const p of partenaires) { const m = motsDe(p.nom); if (!m.length) continue; const s = m.filter(w => tm.includes(w)).length / m.length; if (s > score) { score = s; best = p; } }
  if (best && score >= 0.5) out.partenaireId = best.id;
  return out;
}

module.exports = { analyserDictee, smsTexte, TYPES, PRIX_DEFAUT_CENTS, nettoyerPartenaire, nettoyerMouvement, plateauxAuto, etat, norm };
