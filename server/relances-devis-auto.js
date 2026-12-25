'use strict';
/*
 * Relances de devis AUTOMATIQUES au client (Jean-Luc, 2026-12-18 : « oui je le veux ! ») :
 * un devis envoyé sans réponse ni action de l'équipe reçoit tout seul la relance suivante,
 * avec les modèles d'Outils › Modèles d'e-mails et de relance :
 *   Relance 1 (relance-j3) → 24 h après le devis (Jean-Luc, 2026-12-23 ; 48 h avant), Relance 2 (relance-j7) → 48 h après la Relance 1,
 *   Relance 3 · dernière (relance-derniere) → 72 h après la Relance 2 (« nous classons votre dossier »). Délais comptés depuis la dernière action sur le devis.
 * RÈGLE (Jean-Luc, 2026-12-23) : dès que l'équipe a fait quelque chose sur le dossier après l'envoi du devis, les relances
 * automatiques s'arrêtent pour ce devis (voir actionApresEnvoi) : c'est le commercial qui suit le client.
 * SANS COMMERCIAL (Jean-Luc, 2026-12-24) : tant qu'aucun nom de commercial n'est sur l'opportunité, une fiche ouverte, modifiée,
 * une note… n'arrêtent rien : la relance part. Il faut un nom pour que l'action de l'équipe compte (voir nomCommercial).
 * ATTRIBUTION GROUPÉE (Jean-Luc, 2026-12-25) : attribuer d'un coup plusieurs opportunités sans commercial n'arrête rien ; ce que
 * l'équipe avait fait AVANT (quand il n'y avait pas de nom) ne compte toujours pas, seule une action APRÈS compte (`attributionLot`).
 * Le client qui répond (commentaire, « Rappelez-moi », e-mail reçu dans la boîte) arrête toujours les relances.
 * UN CLIENT = UNE SEULE RELANCE PAR ÉTAPE (Jean-Luc, 2026-12-24) : tous ses devis en attente sont dans le même e-mail, et un
 * second devis ne redéclenche pas une étape déjà reçue (voir groupes). Client = même adresse e-mail, même sur deux fiches.
 *
 * Jamais de relance automatique quand :
 *  - l'interrupteur est coupé (Outils › Modèles, `_relancesDevis/reglages`) ;
 *  - le devis n'est plus « envoyé » (signé, refusé, brouillon…) ou n'a jamais vraiment été envoyé au client
 *    (envoi de la boîte mail en mode essai, devis repris de l'ancien CRM) ;
 *  - l'opportunité est archivée, rangée par l'équipe dans « Déjà traitées » (Jean-Luc, 2026-12-24 : un devis archivé n'est pas relancé) ou n'est plus à « Devis envoyé » / « Relancé » (en discussion, accord, réservé, refusé, terminé) ;
 *  - l'équipe a agi après l'envoi du devis : devis modifié ou renvoyé, relance à la main, note / appel / rendez-vous / information
 *    sur la fiche client ou l'opportunité, étape changée ; ou le client a laissé un commentaire sur son devis ;
 *  - plateaux repas (server/sans-relance.js), date de l'événement passée ou dans moins de 2 jours ;
 *  - client sans e-mail, « ne pas contacter » ou désinscrit des e-mails ;
 *  - 3 relances déjà faites, ou plus de 30 jours sans nouvelle (dossier abandonné).
 * Envois seulement de 9 h à 19 h (heure de Paris), du lundi au samedi, hors jours fériés.
 */
const { derniereAction } = require('./relances');
const SR = require('./sans-relance');

const H48 = 48 * 36e5, J30 = 30 * 864e5;
const DELAIS_H = [24, 48, 72]; /* délai avant chaque relance, depuis l'étape précédente (Jean-Luc, 2026-12-23 : 24 h, 48 h, 72 h) */
const NB = 3;
const ETAPES = ['relance-j3', 'relance-j7', 'relance-derniere'];
const OUVERTES = new Set(['devis_envoye', 'relance']);
const PAR_TOUR = 25; /* garde-fou : au plus 25 relances par passage (toutes les 15 min) */

const FMT_PARIS = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: 'numeric', hour12: false, weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit' });
function heureParis(now) {
  const p = Object.fromEntries(FMT_PARIS.formatToParts(new Date(now)).map(x => [x.type, x.value]));
  return { h: parseInt(p.hour, 10), dimanche: /^dim/i.test(p.weekday || ''), jour: `${p.year}-${p.month}-${p.day}` };
}
/* créneau d'envoi : 9 h – 19 h, lundi → samedi, hors jours fériés */
function creneauOk(now, feries = () => []) {
  const t = heureParis(now);
  if (t.dimanche || t.h < 9 || t.h >= 19) return false;
  return !feries(+t.jour.slice(0, 4)).includes(t.jour);
}
/* premier moment où l'envoi est permis à partir de `t` : dans la journée, sinon le prochain jour ouvert à 9 h */
function prochainCreneau(t, feries = () => []) {
  for (let i = 0; i < 20 && !creneauOk(t, feries); i++) {
    const { h } = heureParis(t), avant = h % 24 < 9 && creneauOk(t + (9 - h % 24) * 36e5, feries);
    t = t - t % 36e5 + (avant ? 9 - h % 24 : 33 - h % 24) * 36e5; /* 9 h aujourd'hui, ou 9 h le lendemain */
  }
  return t;
}

const vraiEnvoi = d => (d.envois || []).some(e => e && e.at && !e.essai);
/* relances qui comptent : celles du devis + celles notées sur l'opportunité, depuis sa dernière réactivation */
function nbRelances(d, dem) {
  const apres = x => !dem?.reactiveeLe || String(x?.at) > dem.reactiveeLe;
  return (d.relances || []).filter(apres).length + (dem?.relancesNotees || []).filter(r => r && r.modele && apres(r)).length;
}

/* première action humaine sur le dossier APRÈS le premier vrai envoi du devis (texte) ou '' (Jean-Luc, 2026-12-23 :
   « s'il y a une action sur la fiche du client, une information mise…, le mail de relance ne part pas »).
   Les écritures de l'IA (relances automatiques, « IA … ») ne comptent pas ; 2 min de marge après l'envoi. */
/* même contenu, à l'ordre des clés et aux cases vides près (dates de modification ignorées). Le formulaire du back-office
   complète une fiche ancienne à son premier enregistrement (cases vides, 0, « genre », prénom / NOM tirés du nom) :
   ce n'est pas une modification faite par l'équipe. */
const IGNORE = new Set(['updatedAt', 'modifieLe']);
const DEDUITS = new Set(['genre', 'prenom', 'nomFamille']); /* remplis tout seuls par le formulaire quand ils manquaient */
function net(v) {
  if (Array.isArray(v)) { const a = v.map(net).filter(x => x !== undefined); return a.length ? a : undefined; }
  if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v).sort()) { if (IGNORE.has(k)) continue; const x = net(v[k]); if (x !== undefined) o[k] = x; } return Object.keys(o).length ? o : undefined; }
  if (v === null || v === undefined || v === '' || v === false || v === 0) return undefined;
  return typeof v === 'number' ? v : String(v);
}
function memeContenu(a, b) {
  const A = net(a) || {}, B = net(b) || {};
  for (const k of DEDUITS) if (!(k in A)) delete B[k];
  return JSON.stringify(A) === JSON.stringify(B);
}
const estIa = par => /^ia\b/i.test(String(par || '').trim());
/* nom du commercial qui suit l'opportunité ('' si personne ; l'IA, le site et le client ne sont pas des commerciaux) */
function nomCommercial(d, dem) {
  const x = dem ? dem.commercial : d?.commercial, n = String((x && typeof x === 'object' ? x.nom : x) || '').trim();
  return /^((ia|site|client)\b|non attribu)/i.test(n) ? '' : n;
}
const dernierEnvoi = d => (d.envois || []).filter(x => x && !x.essai).map(x => Date.parse(x.at)).filter(x => !isNaN(x)).sort((a, b) => b - a)[0];
/* `clientEcrit` : date (ms) du dernier e-mail reçu de ce client dans la boîte partagée */
function actionApresEnvoi(d, dem, client, { clientEcrit = 0 } = {}) {
  const e = (d.envois || []).filter(x => x && x.at && !x.essai).map(x => Date.parse(x.at)).filter(x => !isNaN(x)).sort((a, b) => a - b)[0];
  if (!e) return '';
  const apres = at => { const t = Date.parse(at || ''); return !isNaN(t) && t > e + 2 * 6e4; };
  /* 1. le client s'est manifesté : toujours un arrêt */
  if ((d.commentaires || []).some(c => apres(c?.at))) return 'commentaire du client';
  if ((d.rappels || []).some(r => apres(r?.at))) return 'le client a demandé à être rappelé';
  if (clientEcrit > e + 2 * 6e4) return 'le client a répondu par e-mail';
  if ((client?.journal || []).some(j => /^client\b/i.test(j?.par || '') && apres(j.at))) return 'le client a modifié ses coordonnées';
  /* 2. personne sur l'opportunité : l'action de l'équipe n'arrête rien. Seule exception : un devis modifié et pas renvoyé,
        car le lien de la relance montrerait au client une version qu'on ne lui a jamais envoyée */
  const nonRenvoye = Date.parse(d.modifieLe || '') > dernierEnvoi(d) + 2 * 6e4 ? 'devis modifié, pas encore renvoyé au client' : '';
  if (!nomCommercial(d, dem)) return nonRenvoye;
  const lot = Date.parse(dem?.attributionLot?.at || '') || 0;
  if (lot && nonRenvoye) return nonRenvoye;
  /* 3. un commercial suit l'opportunité : c'est lui qui s'occupe du client (attribution groupée : à partir de ce moment-là) */
  const suivi = at => apres(at) && Date.parse(at) > lot;
  if ((d.relances || []).some(r => r && !r.auto && suivi(r.at))) return 'relance faite à la main';
  if ((d.envois || []).some(x => x && !x.essai && !x.ia && !estIa(x.par) && suivi(x.at))) return 'devis renvoyé';
  if (suivi(d.modifieLe)) return 'devis modifié';
  if (dem) {
    if ((dem.relancesNotees || []).some(r => r && suivi(r.at))) return 'relance notée sur l’opportunité';
    if ((dem.historique || []).some(h => h && !estIa(h.par) && suivi(h.at))) return 'étape de l’opportunité changée';
    if (suivi(dem.modifieLe)) return 'opportunité modifiée';
  }
  if (client) {
    if ((client.journal || []).some(j => j && !estIa(j.par) && suivi(j.at))) return 'note, appel ou rendez-vous sur la fiche client';
    if (suivi(client.modifieLe)) return 'fiche client modifiée';
  }
  return '';
}

/* ce qui empêche toute relance, sans tenir compte des délais : { raison, court } (court = texte de la frise) ou null */
function blocage(d, { dem, client, bySlug = new Map(), now = Date.now(), clientEcrit, retenu } = {}) {
  if (!d || d.statut !== 'envoye') return { raison: 'devis pas à l’état « envoyé »', court: 'devis pas en attente' };
  if (d.complementaire) return { raison: 'péniche en complément : la relance part sur le devis demandé', court: 'péniche en complément' };
  if (!vraiEnvoi(d)) return { raison: 'jamais envoyé au vrai client', court: 'devis pas envoyé au client par le site' };
  if (dem && (dem.archive || !OUVERTES.has(dem.statut))) return { raison: 'opportunité fermée ou en cours de discussion', court: dem.archive ? 'opportunité archivée' : 'opportunité fermée ou en discussion' };
  if (dem?.classee) return { raison: 'opportunité archivée dans « Déjà traitées »', court: 'opportunité archivée (« Déjà traitées »)' };
  if (SR.devisSansRelance(d, bySlug, now)) return { raison: 'plateaux repas', court: 'plateaux repas' };
  if (tropProche(d, now)) return { raison: 'événement passé ou dans moins de 2 jours', court: 'événement trop proche' };
  if (!client?.email) return { raison: 'pas d’e-mail', court: 'pas d’e-mail' };
  if (client.nePasContacter || client.desinscrit?.email) return { raison: 'client désinscrit', court: 'client désinscrit' };
  if (nbRelances(d, dem) >= NB) return { raison: 'relances terminées', court: 'relances terminées' };
  const act = actionApresEnvoi(d, dem, client, { clientEcrit });
  if (act) return { raison: 'action de l’équipe après l’envoi (' + act + ') : relances automatiques arrêtées', court: act };
  if (retenu) return { raison: 'retenu : accord de Jean-Luc attendu', court: 'en attente de votre accord' };
  return null;
}
function tropProche(d, now) {
  const date = String(d.evenement?.date || '');
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && date <= SR.jourParis(now + 2 * 864e5);
}
/* délai compté depuis l'envoi du devis, puis depuis la relance précédente (automatique ou à la main) */
const depart = d => [...(d.envois || []).filter(x => x && !x.essai).map(x => x.at), ...(d.relances || []).filter(Boolean).map(r => r.at), d.envoyeLe]
  .filter(Boolean).map(x => Date.parse(x)).filter(x => !isNaN(x)).sort((a, b) => b - a)[0];

/* ---------- un client = une seule relance par étape ---------- */
const cleClient = (d, client) => String(client?.email || '').trim().toLowerCase() || 'fiche:' + (d?.clientId || d?.id || '');
/* étape d'une relance déjà faite (0, 1, 2), ou null si on ne sait pas la dire (SMS, modèle à soi) : `etape` depuis le 2026-12-24,
   avant : « Relance 2 (48 h après…) » ou « Dernière relance » dans le nom du modèle */
function etapeDe(r, i = 0) {
  if (Number.isInteger(r?.etape)) return r.etape;
  const m = /relance\s*([123])\b/i.exec(String(r?.modele || ''));
  if (m) return +m[1] - 1;
  if (/derni[èe]re relance/i.test(String(r?.modele || ''))) return NB - 1;
  return r?.auto ? Math.min(i, NB - 1) : null;
}
/* où en est chaque CLIENT, tous devis et toutes demandes confondus. `liste` = [{ d, dem, client }] (tous les devis, pas seulement
   ceux en attente : une relance reçue pour un devis depuis signé compte aussi). Rend Map id du devis → { n: prochaine étape,
   du: moment où elle est due, ids: devis à mettre dedans }. Seules les relances des 30 derniers jours comptent. */
function groupes(liste, { bySlug = new Map(), now = Date.now() } = {}) {
  const parCle = new Map(), out = new Map();
  for (const x of liste) { const k = cleClient(x.d, x.client); if (!parCle.has(k)) parCle.set(k, []); parCle.get(k).push(x); }
  for (const L of parCle.values()) {
    let n = 0, derniere = 0;
    for (const { d, dem } of L) (d.relances || []).forEach((r, i) => {
      const t = Date.parse(r?.at || '');
      if (isNaN(t) || now - t > J30 || (dem?.reactiveeLe && String(r.at) <= dem.reactiveeLe)) return;
      derniere = Math.max(derniere, t);
      const e = etapeDe(r, i); if (e !== null) n = Math.max(n, e + 1);
    });
    for (const { dem } of L) for (const r of dem?.relancesNotees || []) { const t = Date.parse(r?.at || ''); if (t && now - t <= J30) derniere = Math.max(derniere, t); }
    const ok = L.filter(x => !blocage(x.d, { ...x, bySlug, now }) && depart(x.d) && now - depart(x.d) <= J30);
    for (const { d, dem } of ok) n = Math.max(n, nbRelances(d, dem));
    /* délai depuis la dernière relance reçue par le client, et jamais moins de 24 h après l'envoi du plus récent de ses devis */
    let du = derniere ? derniere + (DELAIS_H[n] ?? 48) * 36e5 : 0;
    for (const { d } of ok) du = Math.max(du, (dernierEnvoi(d) || depart(d)) + DELAIS_H[0] * 36e5, derniere ? 0 : depart(d) + (DELAIS_H[n] ?? 48) * 36e5);
    const g = { n, du, ids: ok.map(x => x.d.id) };
    for (const { d } of L) out.set(d.id, g);
  }
  return out;
}

/* texte d'un modèle, mis au pluriel quand la relance porte sur plusieurs devis (« votre devis D-1 » → « vos devis D-1 et D-2 ») ;
   `dates` : les devis n'ont pas tous la même date d'événement. Appliqué au modèle, AVANT de remplir {numero}, {date}, {lien}. */
function auPluriel(t, { dates = false } = {}) {
  let x = String(t || '');
  if (dates) x = x.replace(/\b(v)otre \{evenement\} du \{date\}/gi, (_, v) => v + 'os événements').replace(/\b(v)otre date du \{date\}/gi, (_, v) => v + 'os dates');
  return x.replace(/\b(v)otre devis\b/gi, (_, v) => v + 'os devis').replace(/\b(l)e devis\b/gi, (_, l) => (l === 'L' ? 'V' : 'v') + 'os devis')
    .replace(/(vos devis )reste consultable\b/gi, '$1restent consultables').replace(/pour l[’']ajuster/gi, 'pour les ajuster')
    .replace(/[ \t]*:?[ \t]*\{lien\}/g, ' :\n{lien}');
}

/* raison de ne pas relancer (texte) ou null si la relance peut partir ; `etape` = index du modèle à envoyer */
function examiner(d, { dem, client, bySlug = new Map(), now = Date.now(), groupe, clientEcrit, retenu } = {}) {
  const b = blocage(d, { dem, client, bySlug, now, clientEcrit, retenu });
  if (b) return { raison: b.raison };
  if (groupe) {
    if (groupe.n >= NB) return { raison: 'client déjà relancé jusqu’à la dernière étape' };
    if (now < groupe.du) return { raison: 'client relancé, ou devis envoyé, trop récemment' };
    if (now - depart(d) > J30) return { raison: 'plus de 30 jours sans nouvelle' };
    return { etape: groupe.n, modele: ETAPES[groupe.n] };
  }
  const n = nbRelances(d, dem), t = depart(d);
  const delai = (DELAIS_H[n] ?? 48) * 36e5;
  if (!t || now - t < delai) return { raison: `action de moins de ${DELAIS_H[n] ?? 48} h` };
  if (now - t > J30) return { raison: 'plus de 30 jours sans nouvelle' };
  return { etape: n, modele: ETAPES[n] };
}

/* relances encore à venir, pour la frise des opportunités (Jean-Luc, 2026-12-23) : pour chaque numéro restant, la vraie date
   d'envoi prévue (`prevue`, 9 h – 19 h, ni dimanche ni jour férié) ou la raison pour laquelle elle ne partira pas (`non`).
   Mêmes règles que l'envoi (blocage, délais) : la frise ne peut pas annoncer autre chose que ce qui part. */
function planRelances(d, { dem, client, bySlug = new Map(), now = Date.now(), feries = () => [], actif = true, groupe, clientEcrit, retenu } = {}) {
  const out = [];
  let non = actif ? blocage(d, { dem, client, bySlug, now, clientEcrit, retenu })?.court || '' : 'relances automatiques arrêtées', t = depart(d);
  if (!non && !t) non = 'date d’envoi inconnue';
  /* `n` = rang de la relance sur ce devis ; `e` = étape du client (plus avancée si un autre devis a déjà été relancé) */
  const fait = nbRelances(d, dem), avance = Math.max(0, (groupe?.n || 0) - fait);
  for (let n = fait; n < NB; n++) {
    const e = n + avance;
    if (!non && e >= NB) non = 'client déjà relancé pour un autre devis';
    if (!non) {
      const du = prochainCreneau(Math.max(now, groupe && n === fait ? groupe.du : t + DELAIS_H[e] * 36e5), feries);
      if (du - t > J30) non = 'plus de 30 jours sans nouvelle';
      else if (tropProche(d, du)) non = 'événement trop proche';
      else { out.push({ n: n + 1, prevue: new Date(du).toISOString() }); t = du; continue; }
    }
    out.push({ n: n + 1, non });
  }
  return out;
}

/* ---------- Dernière offre sur la Relance 3 (Jean-Luc, 2026-12-18) ----------
 * Remise sur la NOURRITURE et les BOISSONS seulement (jamais livraison, personnel, lieux, matériel, musique),
 * calculée devis par devis : la plus grande possible jusqu'au plafond, arrondie aux 5 % du dessous, tant que la marge HT
 * du devis APRÈS remise reste au moins égale à la marge minimum. Plafond, marge minimum, remise la plus petite et durée
 * sont des réglages du back-office (Outils), jamais écrits ici. Pas d'offre si un prix d'achat manque (marge invérifiable),
 * si une relance a été faite à la main (l'équipe s'en occupe) ou si le devis a déjà une offre. */
const NON_ALIM = new Set(['personnel', 'musique-animations', 'lieux', 'indispensables']); /* même liste que server/allergenes.js */
const ID_OFFRE = 'derniere-offre';
const num = v => (v === '' || v == null || isNaN(+v) ? null : +v);
function confOffre(c = {}) {
  const o = c.offre || {};
  return { actif: o.actif !== false, type: o.type === 'magnum' ? 'magnum' : 'pct', maxPct: num(o.maxPct), margeMinPct: num(o.margeMinPct), minPct: num(o.minPct) ?? 5, dureeH: num(o.dureeH) };
}
function ligneAlim(l, bySlug) {
  if (!l || l.type === 'titre' || l.promo || l.cadeau || l.personnel || l.livraison || l.unite === 'km' || !(+l.puCents > 0) || !(+l.qte > 0)) return false;
  const slug = String(l.produit || l.slug || '');
  if (!slug || /^lieu-/.test(slug)) return false;
  const p = bySlug.get(slug);
  return !!p && !NON_ALIM.has(p.rubrique) && !p.lieu;
}
function calculOffre(d, { bySlug = new Map(), conf = {}, marge } = {}) {
  const C = confOffre(conf);
  if (!C.actif) return { raison: 'dernière offre coupée' };
  if ((d.lignes || []).some(l => l?.promo?.id === ID_OFFRE)) return { raison: 'offre déjà faite' };
  /* magnum de champagne André Diligent offert (Jean-Luc, 2026-12-18 : à la place de la remise en %) */
  if (C.type === 'magnum') return C.dureeH == null ? { raison: 'durée de la dernière offre à remplir (Outils)' } : { magnum: true, dureeH: C.dureeH };
  if (C.maxPct == null || C.margeMinPct == null || C.dureeH == null) return { raison: 'réglages de la dernière offre à remplir (Outils)' };
  const m = marge(d);
  if (!m.venteHtCents || (m.manquants || []).length) return { raison: 'prix d’achat manquant : marge invérifiable' };
  const parTaux = new Map(); let alimHt = 0;
  for (const l of d.lignes || []) {
    if (!ligneAlim(l, bySlug)) continue;
    const ttc = Math.round(l.puCents * l.qte), taux = Number(l.tva ?? 10);
    parTaux.set(taux, (parTaux.get(taux) || 0) + ttc);
    alimHt += ttc / (1 + taux / 100);
  }
  if (!alimHt) return { raison: 'pas de nourriture ni de boissons' };
  const k = C.margeMinPct / 100;
  /* marge après remise p : (V − p·E − A) / (V − p·E) ≥ k  ⇔  p ≤ (V(1−k) − A) / (E(1−k)) */
  const pMax = (m.venteHtCents * (1 - k) - m.achatHtCents) / (alimHt * (1 - k)) * 100;
  const pct = Math.floor(Math.min(C.maxPct, pMax) / 5) * 5;
  if (!(pct >= C.minPct) || pct <= 0) return { raison: 'marge trop faible pour une remise' };
  const lignes = [...parTaux].map(([tva, ttc]) => ({ tva, cents: Math.round(ttc * pct / 100) })).filter(x => x.cents > 0);
  return { pct, cents: lignes.reduce((a, x) => a + x.cents, 0), lignes, dureeH: C.dureeH };
}
/* lignes négatives ajoutées au devis (hors remise globale, prix d'achat 0 → comptées dans la marge) ; magnum : une ligne cadeau à 0 € */
const NOM_MAGNUM = 'Magnum de champagne André Diligent (1,5 L)';
function lignesOffre(o, jusquaTexte) {
  if (o.magnum) return [{ designation: `🍾 ${NOM_MAGNUM} · offert`, detail: `Dernière offre : cadeau si vous signez avant le ${jusquaTexte}`, qte: 1, unite: 'cadeau', puCents: 0, coutCents: null, tva: 20, cadeau: true, promo: { id: ID_OFFRE, nom: 'Dernière offre : magnum offert' }, derniereOffre: true }];
  return o.lignes.map(x => ({ designation: `Dernière offre : −${o.pct} % sur la nourriture et les boissons`, detail: `Valable jusqu’au ${jusquaTexte}${o.lignes.length > 1 ? ` (TVA ${x.tva} %)` : ''}`, qte: 1, unite: 'forfait', puCents: -x.cents, coutCents: 0, tva: x.tva, promo: { id: ID_OFFRE, nom: `Dernière offre −${o.pct} %` }, derniereOffre: true }));
}
const sansOffre = d => ({ ...d, lignes: (d.lignes || []).filter(l => l?.promo?.id !== ID_OFFRE) });

module.exports = { nomCommercial, blocage, depart, cleClient, etapeDe, groupes, auPluriel, memeContenu, actionApresEnvoi, examiner, planRelances, prochainCreneau, creneauOk, nbRelances, vraiEnvoi, ETAPES, NB, PAR_TOUR, H48, DELAIS_H, calculOffre, lignesOffre, sansOffre, confOffre, ligneAlim, ID_OFFRE, NOM_MAGNUM };
