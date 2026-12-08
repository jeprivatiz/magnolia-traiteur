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
 *
 * Bols kraft (Jean-Luc, 2026-12-08) : les plateaux repas sont servis en bols kraft. Chaque dépôt, reprise ou comptage
 * se saisit en bols par contenance (`bols: { 500, 750, 1000 }`, `nombre` = le total). Une commande de N plateaux
 * consomme N × « bols par plateau » de chaque taille (réglable par restaurateur, par défaut 2 × 500 ml + 1 × 750 ml :
 * entrée et plat en 500, accompagnement en 750, dessert en barquette). Les anciennes lignes en plateaux (sans `bols`)
 * restent dans l'historique, marquées « avant les bols kraft », mais ne comptent plus dans le stock.
 */
const { rid, nomPropre } = require('./util');

const TYPES = [
  ['livraison', '🚚 Bols kraft déposés chez lui'],
  ['comptage', '🔍 Comptage sur place'],
  ['reprise', '↩ Bols kraft repris'],
];
const PRIX_DEFAUT_CENTS = 400; /* ~4 € HT le plateau vide (Jean-Luc) : anciennes lignes en plateaux */
/* bols kraft : contenances, bols utilisés par plateau repas, prix HT d'un bol vide (le même que dans le contrat de dépôt) */
const TAILLES = ['500', '750', '1000'];
const TAILLE_TXT = { 500: '500 ml', 750: '750 ml', 1000: '1 000 ml' };
const USAGE_DEFAUT = { 500: 2, 750: 1, 1000: 0 };
const PRIX_BOLS_DEFAUT = { 500: 25, 750: 30, 1000: 35 };
/* le même jour : nos commandes d'abord (remplies le matin), puis les mouvements dans l'ordre où ils ont été saisis */
const ORDRE = { commande: 0, livraison: 1, reprise: 1, comptage: 1 };

const s = (v, n = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const estDate = d => /^\d{4}-\d\d-\d\d$/.test(String(d || ''));
const norm = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const totalBols = b => TAILLES.reduce((t, k) => t + (Number(b?.[k]) || 0), 0);
const bolsTxt = b => TAILLES.filter(k => Number(b?.[k]) > 0).map(k => `${b[k]} × ${TAILLE_TXT[k]}`).join(', ');
/* { 500, 750, 1000 } d'entiers ≥ 0 ; null si un nombre est faux */
function lireBols(o, max = 100000) {
  if (!o || typeof o !== 'object') return null;
  const r = {};
  for (const k of TAILLES) {
    const v = String(o?.[k] ?? '').trim(), n = v === '' ? 0 : Number(v.replace(/\s/g, '').replace(',', '.'));
    if (!Number.isInteger(n) || n < 0 || n > max) return null;
    r[k] = n;
  }
  return r;
}
const usageDe = p => ({ ...USAGE_DEFAUT, ...(lireBols(p?.usage, 20) || {}) });
const prixBolsDe = p => ({ ...PRIX_BOLS_DEFAUT, ...(lireBols(p?.prixBols, 100000) || {}) });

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
    usage: (b.usage && lireBols(b.usage, 20)) || usageDe(avant),
    prixBols: (b.prixBols && lireBols(b.prixBols)) || prixBolsDe(avant),
    note: s(b.note ?? avant.note, 500),
    mouvements: Array.isArray(avant.mouvements) ? avant.mouvements : [],
    creeLe: avant.creeLe || new Date().toISOString(),
  };
}

/* un mouvement saisi ; renvoie { erreur } si incomplet.
   En bols kraft (b.bols) ; une ancienne ligne en plateaux (ancien: true) se corrige encore en « nombre ». */
function nettoyerMouvement(b = {}, { par = '', aujourdhui = '', ancien = false } = {}) {
  const type = TYPES.some(([k]) => k === b.type) ? b.type : '';
  if (!type) return { erreur: 'Choisissez ce que vous enregistrez (dépôt, comptage ou reprise).' };
  const date = estDate(b.date) ? b.date : '';
  if (!date) return { erreur: 'Indiquez la date.' };
  if (aujourdhui && date > aujourdhui) return { erreur: 'La date ne peut pas être dans le futur.' };
  const base = { id: 'mv' + rid(8), type, date, livreur: s(b.livreur, 80), note: s(b.note, 300), par: s(par, 80), at: new Date().toISOString() };
  if (!ancien || (b.bols && typeof b.bols === 'object')) {
    const bols = lireBols(b.bols);
    if (!bols) return { erreur: 'Le nombre de bols doit être un nombre entier (0 si aucun).' };
    const n = totalBols(bols);
    if (type !== 'comptage' && n === 0) return { erreur: 'Indiquez le nombre de bols kraft (au moins une contenance).' };
    return { ...base, nombre: n, bols };
  }
  const n = Number(String(b.nombre ?? '').replace(',', '.'));
  if (!Number.isInteger(n) || n < 0 || n > 100000 || (type !== 'comptage' && n === 0)) return { erreur: type === 'comptage' ? 'Indiquez le nombre de plateaux vides comptés (0 si aucun).' : 'Indiquez le nombre de plateaux.' };
  return { ...base, nombre: n };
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
 * L'état d'un restaurateur, en bols kraft par contenance (totaux = somme des contenances).
 *   commandes : [{ devisId, numero, statut, date, client, plateaux: [{ slug, qte }] }] (toutes les commandes de plateaux)
 *   slugs     : les plateaux qu'il prépare
 */
function etat(part, commandes = [], { slugs = [], aujourdhui = '' } = {}) {
  const S = new Set(slugs), U = usageDe(part), PX = prixBolsDe(part);
  const tous = (part.mouvements || []).filter(m => m && estDate(m.date));
  const mv = tous.filter(m => m.bols), anciens = tous.filter(m => !m.bols).map(m => ({ ...m, ancien: true }));
  const depots = mv.filter(m => m.type === 'livraison');
  const debut = depots.reduce((m, x) => !m || x.date < m ? x.date : m, '');
  const cmds = [];
  if (debut && S.size) for (const c of commandes) {
    if (c.statut !== 'accepte' || !estDate(c.date) || c.date < debut) continue;
    const pl = (c.plateaux || []).filter(x => S.has(x.slug)).reduce((t, x) => t + (Number(x.qte) || 0), 0);
    const bols = Object.fromEntries(TAILLES.map(k => [k, pl * U[k]])), n = totalBols(bols);
    if (n > 0) cmds.push({ type: 'commande', date: c.date, plateaux: pl, bols, nombre: n, devisId: c.devisId, numero: c.numero || '', client: c.client?.societe || c.client?.nom || '', avenir: !!aujourdhui && c.date > aujourdhui });
  }
  const lignes = [...mv.map(m => ({ ...m })), ...cmds.filter(c => !c.avenir)]
    .sort((a, b) => a.date.localeCompare(b.date) || ORDRE[a.type] - ORDRE[b.type] || String(a.at || '').localeCompare(String(b.at || '')));
  const z = () => Object.fromEntries(TAILLES.map(k => [k, 0]));
  let st = z(), dernierComptage = null;
  const T = { deposes: z(), repris: z(), utilises: z(), disparus: z(), surplus: z() };
  for (const l of lignes) {
    const b = l.bols;
    if (l.type === 'livraison') for (const k of TAILLES) { st[k] += b[k]; T.deposes[k] += b[k]; }
    else if (l.type === 'reprise') for (const k of TAILLES) { st[k] -= b[k]; T.repris[k] += b[k]; }
    else if (l.type === 'commande') for (const k of TAILLES) { st[k] -= b[k]; T.utilises[k] += b[k]; }
    else if (l.type === 'comptage') {
      l.attendus = { ...st }; l.ecarts = Object.fromEntries(TAILLES.map(k => [k, st[k] - b[k]])); /* > 0 : il en manque */
      const manq = TAILLES.reduce((t, k) => t + Math.max(0, l.ecarts[k]), 0), plus = TAILLES.reduce((t, k) => t + Math.max(0, -l.ecarts[k]), 0);
      l.attendu = totalBols(st); l.ecart = manq > 0 ? manq : -plus;
      for (const k of TAILLES) { if (l.ecarts[k] > 0) T.disparus[k] += l.ecarts[k]; else T.surplus[k] -= l.ecarts[k]; }
      st = { ...b }; dernierComptage = l;
    }
    l.soldes = { ...st }; l.solde = totalBols(st);
  }
  const avenir = cmds.filter(c => c.avenir).sort((a, b) => a.date.localeCompare(b.date));
  /* jour où le stock d'une contenance ne suffira plus pour nos commandes déjà validées */
  const reste = { ...st }, manqueParTaille = z(), aVenirParTaille = z();
  let manqueLe = '';
  for (const c of avenir) for (const k of TAILLES) { aVenirParTaille[k] += c.bols[k]; reste[k] -= c.bols[k]; if (reste[k] < 0 && !manqueLe) manqueLe = c.date; }
  for (const k of TAILLES) manqueParTaille[k] = Math.max(0, -reste[k]);
  const solde = totalBols(st), negatif = TAILLES.some(k => st[k] < 0);
  const joursDepuisComptage = dernierComptage && aujourdhui ? Math.round((Date.parse(aujourdhui) - Date.parse(dernierComptage.date)) / 864e5) : null;
  let statut = 'ok';
  if (!debut) statut = 'vide';
  else if (dernierComptage && dernierComptage.ecart > 0) statut = 'manque';
  else if (negatif) statut = 'negatif';
  else if (!dernierComptage || joursDepuisComptage > 30) statut = 'verifier';
  const parTaille = Object.fromEntries(TAILLES.map(k => [k, { deposes: T.deposes[k], repris: T.repris[k], utilises: T.utilises[k], solde: st[k], aVenir: aVenirParTaille[k], manque: manqueParTaille[k], disparus: T.disparus[k] }]));
  return {
    debut, deposes: totalBols(T.deposes), repris: totalBols(T.repris), utilises: totalBols(T.utilises), solde, soldes: { ...st },
    aVenir: totalBols(aVenirParTaille), manque: totalBols(manqueParTaille), manques: manqueParTaille, manqueLe,
    disparus: totalBols(T.disparus), surplus: totalBols(T.surplus),
    valeurDisparusCents: TAILLES.reduce((t, k) => t + T.disparus[k] * PX[k], 0),
    dernierComptage: dernierComptage ? { date: dernierComptage.date, nombre: dernierComptage.nombre, bols: dernierComptage.bols, attendu: dernierComptage.attendu, attendus: dernierComptage.attendus, ecart: dernierComptage.ecart, ecarts: dernierComptage.ecarts } : null,
    joursDepuisComptage, statut, parTaille, usage: U, prixBols: PX,
    historique: [...lignes, ...anciens].sort((a, b) => b.date.localeCompare(a.date) || (ORDRE[b.type] ?? 1) - (ORDRE[a.type] ?? 1) || String(b.at || '').localeCompare(String(a.at || ''))),
    anciens: anciens.length, avenir,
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
  return t.replace(/^Magnolia Traiteur : /, 'Magnolia Traiteur, CORRECTION : ').replace(/(\d+ plateaux? repas vides|\d+ bols? kraft vides(?: \([^)]*\))?)/, `$1${avant}`);
}
function smsBase(m, { tel = '', attendu = null, ecart = null } = {}) {
  const qui = m.livreur ? `${m.livreur}${tel ? ' (' + tel + ')' : ''}` : '';
  if (m.bols) {
    const b = x => `${x} bol${Math.abs(x) > 1 ? 's' : ''} kraft`, det = bolsTxt(m.bols) ? ` (${bolsTxt(m.bols)})` : '';
    if (m.type === 'livraison') return `Magnolia Traiteur : le ${jourTxt(m.date)}, vous avez reçu ${b(m.nombre)} vides${det}${qui ? `, livrés par ${qui}` : ''}. Ils sont réservés aux commandes Magnolia.${attendu != null ? ` Vous devez en avoir ${attendu} en stock.` : ''} Merci !`;
    if (m.type === 'reprise') return `Magnolia Traiteur : le ${jourTxt(m.date)}, nous avons repris ${b(m.nombre)} vides${det} chez vous${qui ? ` (${qui})` : ''}.${attendu != null ? ` Il doit vous en rester ${attendu}.` : ''} Merci !`;
    return `Magnolia Traiteur : le ${jourTxt(m.date)}, ${b(m.nombre)} vides${det} comptés chez vous${qui ? ` par ${qui}` : ''}.${ecart > 0 ? ` Il en manque ${ecart} par rapport au stock attendu. Merci de nous rappeler.` : ecart < 0 ? ` C'est ${-ecart} de plus que prévu.` : ecart === 0 ? ' Le compte est bon, merci !' : ''}`;
  }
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
  const out = { texte: String(texte || '').slice(0, 500), partenaireId: '', type: 'livraison', date: '', nombre: null, bols: null, livreur: '' };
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
  /* bols par contenance : « 200 bols de 500, 100 de 750 et 50 de 1000 » (« 1 litre » = 1 000 ml) */
  let sansDate = (dm ? t.replace(dm[0], ' ') : t).replace(/\b1 000\b/g, '1000').replace(/\b(un|1) litres?\b/g, '1000');
  const reB = /\b(\d{1,5})\s+(?:bols?\s+)?(?:kraft\s+)?(?:de\s+|en\s+)?(500|750|1000)\b(?:\s*(?:ml|millilitres?))?/g;
  let mb, vuB = false; const bols = { 500: 0, 750: 0, 1000: 0 };
  while ((mb = reB.exec(sansDate))) { bols[mb[2]] += Number(mb[1]); vuB = true; }
  if (vuB) { out.bols = bols; out.nombre = totalBols(bols); sansDate = sansDate.replace(reB, ' '); }
  /* nombre : « 4 plateaux », « quatre plateaux », sinon un nombre seul qui n'est ni le jour ni l'année */
  const nb = sansDate.match(/\b(\d{1,5})\s+(?:plateaux?|boites?|contenants?|bols?)\b/);
  if (vuB) { /* déjà lu par contenance */ }
  else if (nb) out.nombre = Number(nb[1]);
  else {
    const mots = sansDate.split(' '), i = mots.findIndex(w => /^(plateaux?|boites?|contenants?|bols?)$/.test(w));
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

module.exports = { analyserDictee, smsTexte, TYPES, PRIX_DEFAUT_CENTS, TAILLES, TAILLE_TXT, USAGE_DEFAUT, PRIX_BOLS_DEFAUT, totalBols, bolsTxt, lireBols, nettoyerPartenaire, nettoyerMouvement, plateauxAuto, etat, norm };
