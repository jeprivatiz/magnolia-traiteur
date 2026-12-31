'use strict';
/* Devis signés dans le Planning des prestations (Jean-Luc, 2026-12-14) : « dès la signature et la validation d'un devis,
   voir la prestation sur le planning, même si c'est à 3 mois, 6 mois, 1 semaine, 15 jours ».
   Même règle que l'écran Bon de commande : devis accepté (signé en ligne ou accord du commercial), facturé, ou demande
   en accord / réservée / terminée ; jamais un devis refusé ou annulé (il disparaît du planning tout seul).
   Heures : celles du bon de commande (début / fin du service, sinon livraison), sinon l'horaire de la demande. */
/* Suite (Jean-Luc, 2026-12-25) :
   - UNE seule case par opportunité et par jour, même avec plusieurs devis signés ;
   - pas de doublon avec l'agenda repris de Teamleader : `rapprocher` retrouve la ligne du même client le même jour ;
   - toute information ajoutée à l'opportunité signée (adresse, accès, horaire, notes…) se lit aussitôt dans l'agenda : rien n'est
     recopié, tout est relu à chaque affichage. Pour chaque champ, la correction la plus récente gagne : `evenementMaj` (devis, bon de
     commande, posé par `noterMaj`), `modifsEvenement` (« Modifier l'événement » de l'opportunité), `livraisonLe` (fiche client). */
const LC = require('./livraison-client');
const FLIEU = require('../public/js/frais-lieu.js');
const FAC = require('./factures');
const { totaux } = require('./devis');
const { norm } = require('./util');
const { genreDe, estCC } = require('../public/js/planning-creneaux');

const heure = v => { const m = /(\d{1,2})\s*(?:h|:)\s*(\d{2})?/i.exec(String(v || '')); if (!m || +m[1] > 23) return ''; return `${String(+m[1]).padStart(2, '0')}:${m[2] || '00'}`; };
const s = (v, n = 160) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const txt = (v, n = 800) => String(v ?? '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, n);
const estJour = d => /^\d{4}-\d\d-\d\d$/.test(String(d || ''));

/* ---------- date de la dernière correction de chaque champ ---------- */
const CHAMPS = ['type', 'date', 'invites', 'lieu', 'adresse', 'cp', 'ville', 'horaire', 'livreurs'];
function noterMaj(avant, apres, maj = {}, at = new Date().toISOString()) {
  const o = { ...maj };
  for (const k of CHAMPS) if (String(avant?.[k] ?? '') !== String(apres?.[k] ?? '')) o[k] = { at, avant: avant?.[k] ?? '' };
  return o;
}
/* « Modifier l'événement » de l'opportunité ne touche pas un devis signé : ce qui est changé après la signature passe devant */
function majDemande(dem, signeLe) {
  const o = {};
  for (const m of dem?.modifsEvenement || []) if (String(m.at) > signeLe) for (const k of m.champs || []) o[k] = { at: m.at, avant: m.avant?.[k] ?? '' };
  return o;
}
/* sources par ordre de priorité ; la correction la plus récente passe devant, une case vide ne compte jamais */
function choisir(k, sources) {
  return sources.map(([e, maj]) => ({ v: e?.[k], at: maj?.[k]?.at || '' })).filter(x => String(x.v ?? '').trim()).sort((a, b) => b.at.localeCompare(a.at))[0] || { v: '', at: '' };
}

/* où en est l'argent du dossier, sans montant */
function reglement(ds, dem, facDe) {
  let total = 0, paye = 0;
  for (const d of ds) { const t = totaux(d).ttcCents; total += t; paye += d.regle || d.commandeDirecte?.payeLe ? t : Math.min(t, FAC.payeRepris(d) + (facDe.get(d.id) || []).reduce((n, f) => n + FAC.etat(f).regleCents, 0)); }
  if (total > 0 && paye >= total) return '✅ Tout est réglé';
  if (paye > 0) return '💶 Acompte reçu';
  if (dem?.chorus || ds.some(d => FAC.estChorus(d))) return '🏛 Paiement après la prestation, par Chorus';
  if (ds.some(d => d.payeApres)) return '🧾 Paiement après la livraison';
  return '⏳ Signé, aucun règlement noté';
}

/* ---------- les dossiers signés : un par opportunité et par jour ---------- */
/* Lieu seul (Jean-Luc, 2026-12-30) : rien à préparer, à livrer ni personne à envoyer → pas de case ajoutée toute seule à l'agenda
   (estLieuSeul = server/lieu-seul.js). Une ligne déjà dans l'agenda reste, complétée par son dossier. */
function dossiersSignes({ devis, bons, demandes, factures, clients, estPlateaux }) {
  const bonDe = new Map((bons || []).map(b => [b.id, b.data || {}])), demDe = new Map((demandes || []).map(x => [x.data?.id || x.id, { ...(x.data || {}), id: x.data?.id || x.id }])), facDe = new Map();
  for (const f of (factures || []).map(x => x.data)) if (f?.devisId && f.type !== 'avoir' && !f.annuleeParAvoir) facDe.set(f.devisId, [...(facDe.get(f.devisId) || []), f]);
  const fini = dem => dem && ['refuse', 'annule'].includes(dem.statut), accord = dem => ['accord', 'reserve', 'termine'].includes(dem?.statut);
  const parOpp = new Map(), avecDevis = new Set();
  for (const x of devis || []) {
    const d = { ...(x.data || {}), id: x.data?.id || x.id }, dem = demDe.get(d.demandeId);
    if (d.demandeId) avecDevis.add(d.demandeId);
    if (['refuse', 'annule'].includes(d.statut) || fini(dem)) continue;
    const cle = dem ? 'o:' + dem.id : 'd:' + d.id;
    if (!parOpp.has(cle)) parOpp.set(cle, { dem, l: [] });
    parOpp.get(cle).l.push(d);
  }
  /* opportunité acceptée sans aucun devis : on la note quand même */
  for (const dem of demDe.values()) if (['accord', 'reserve'].includes(dem.statut) && dem.type !== 'contact' && !avecDevis.has(dem.id)) parOpp.set('o:' + dem.id, { dem, l: [] });
  const out = [], ancien = (a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
  for (const { dem, l } of parOpp.values()) {
    let signes = l.filter(d => d.statut === 'accepte' || facDe.has(d.id)).sort(ancien);
    /* accord noté sur l'opportunité sans devis accepté : le dernier devis envoyé (sinon le dernier fait), jamais tous */
    if (!signes.length && accord(dem)) { const r = l.slice().sort(ancien).reverse(); signes = [r.find(d => d.statut === 'envoye') || r[0]].filter(Boolean); }
    if (!signes.length && l.length) continue;
    if (!signes.length && !accord(dem)) continue;
    const groupes = new Map();
    for (const d of signes.length ? signes : [null]) {
      const b = (d && bonDe.get(d.id)) || {}, signeLe = String(d?.signature?.at || d?.accordManuel?.at || (dem?.historique || []).filter(h => h.statut === 'accord').pop()?.at || d?.createdAt || '');
      const mD = majDemande(dem, signeLe), sources = [[b.evenement, b.evenementMaj], [d?.evenement, d?.evenementMaj], [dem?.evenement, mD]];
      const dates = [[b.evenement, b.evenementMaj], [d?.evenement, d?.evenementMaj], [dem?.evenement, mD]].map(([e, m]) => [estJour(e?.date) ? e : null, m]);
      const date = choisir('date', dates).v;
      if (!date) continue;
      const plat = !!(d && estPlateaux(d)), cle = date + (plat ? '|p' : '');
      const anciennes = sources.map(([, m]) => m?.date).filter(x => estJour(x?.avant) && x.avant !== date);
      if (!groupes.has(cle)) groupes.set(cle, { dem, date, plat, ds: [], b, sources, client: (clients || new Map()).get(d?.clientId || dem?.clientId) || null, anciennes });
      const g = groupes.get(cle);
      if (d) g.ds.push(d);
      if (!g.b.id && b.id) { g.b = b; g.sources = sources; }
    }
    for (const g of groupes.values()) out.push({ ...g, bonsG: g.ds.map(d => bonDe.get(d.id)).filter(Boolean), facDe });
  }
  return out;
}

/* 🎩 noms mis sur le déroulé du client (Jean-Luc, 2026-12-30 : « le nom ira automatiquement dans le planning ») ; le bon de commande et le
   déroulé se complètent, et pour le régisseur c'est le dernier enregistré des deux qui compte */
function gensDuDeroule(deroules, ds, bonsG) {
  const ids = new Set(ds.map(d => d.id)), out = [];
  const L = (deroules || []).map(x => ({ at: x.data?.majLe || x.data?.createdAt || '', ...(x.data || {}) })).filter(e => ids.has(e.devisId) && e.statut !== 'annule');
  if (!L.length) return { gens: out, regDeroule: false };
  const t = v => Date.parse(v) || 0, e = L.sort((a, b) => t(b.at) - t(a.at))[0];
  const regs = s(e.regisseur, 200).split(/\s*[,;/]\s*/).filter(Boolean), majBon = Math.max(0, ...bonsG.map(b => t(b.updatedAt)));
  const bonReg = bonsG.some(b => (b.regisseurs || []).some(p => p?.nom)), regDeroule = regs.length > 0 && (!bonReg || t(e.at) > majBon);
  if (regDeroule) for (const nom of regs) out.push({ role: 'Régisseur', nom, tel: regs.length === 1 ? s(e.telRegisseur, 30) : '', deroule: true });
  for (const p of e.equipe || []) if (p?.nom && !/r[ée]gisseur/i.test(p.role || '')) out.push({ role: /livr/i.test(p.role || '') ? 'Livreur' : 'Personnel', nom: s(p.nom, 80), tel: s(p.tel, 30), deroule: true });
  return { gens: out, regDeroule };
}
function enCase({ dem, date, plat, ds, b, sources, client, anciennes, bonsG, facDe, deroules, estLieuSeul }) {
  const p = ds[0] || {}, h = b.horaires || {}, val = k => choisir(k, sources), societe = s(p.teamleader?.societe || client?.societe || dem?.contact?.societe, 80);
  const horaire = s(val('horaire').v, 80), debut = heure(h.debut) || heure(h.livraison) || heure(horaire), fin = heure(h.debut) ? heure(h.fin) : '';
  const nom = s(b.client?.nom || p.clientNom || dem?.contact?.nom || 'Client', 80), invites = val('invites').v;
  const quoi = [s(val('type').v, 60), invites ? invites + ' pers.' : ''].filter(Boolean).join(' · ');
  /* adresse du dossier ; celle de la fiche client seulement si c'est la même commune (un client peut faire une autre fête ailleurs) */
  const cp = s(val('cp').v, 5), aCl = client ? LC.adresseLivraison(client) : {}, memeVille = !cp || !aCl.cp || aCl.cp === cp;
  const adr = val('adresse'), adresse = s(adr.v || (memeVille ? aCl.adresse : ''), 200), ville = s(val('ville').v || (memeVille ? aCl.ville : ''), 80);
  const rue = s([adresse, [cp || (memeVille ? aCl.cp : ''), ville].filter(Boolean).filter(x => !norm(adresse).includes(norm(x))).join(' ')].filter(Boolean).join(', '), 240);
  const salle = s(val('lieu').v), lieu = s([salle && !norm(rue).includes(norm(salle)) ? salle : '', rue].filter(Boolean).join(', '), 300);
  const adresseLe = ['lieu', 'adresse', 'cp', 'ville'].map(k => val(k).at).sort().pop();
  /* accès et consignes pour les livreurs : la dernière version écrite (bon de commande, devis ou fiche client) */
  const e = (sources[1] || [])[0] || {}, acces = [[b.acces, b.evenementMaj?.acces?.at], [e.livreurs, p.evenementMaj?.livreurs?.at], [memeVille ? LC.infosLivreurs(client?.livraison) : '', client?.livraisonLe]]
    .map(([v, at]) => ({ v: txt(v), at: at || '' })).filter(x => x.v).sort((x, y) => y.at.localeCompare(x.at))[0]?.v || '';
  const signeLe = String(p.signature?.at || p.accordManuel?.at || p.createdAt || '');
  const lignes = [
    ['💼', 'Paiement', ds.length ? reglement(ds, dem, facDe) : dem?.chorus ? '🏛 Paiement après la prestation, par Chorus' : ''],
    ['🕒', 'Horaire', [horaire && 'demandé : ' + horaire, h.livraison && h.livraison !== horaire && 'livraison : ' + s(h.livraison, 60), h.reprise && 'reprise : ' + s(h.reprise, 60)].filter(Boolean).join(' · ')],
    ['🚪', 'Accès et livraison', acces],
    ['👤', 'Contact sur place', acces.includes(s(b.contactSurPlace)) ? '' : s(b.contactSurPlace)],
    ['📞', 'Téléphone du client', s(b.client?.tel || client?.tel || dem?.contact?.tel, 40)],
    ['⚠', 'Allergies', txt(b.allergies)],
    ['📝', 'Remarques du bon de commande', txt(b.remarques, 1500)],
    ['🗒', 'Notes internes', txt(dem?.notes, 1500)],
    ['💬', 'Observations', (dem?.observations || []).filter(o => String(o.at) >= signeLe).slice(-5).map(o => txt(o.texte, 500)).filter(Boolean).join('\n')],
    ['💬', 'Commentaire du client', ds.flatMap(d => d.commentaires || []).filter(c => String(c.at || '') >= signeLe).slice(-3).map(c => txt(c.texte, 500)).filter(Boolean).join('\n')],
  ].filter(x => x[2]).map(([ico, lab, texte]) => ({ ico, lab, texte }));
  const numeros = ds.map(d => s(d.numero, 30)).filter(Boolean), lien = p.id ? '#/devis/' + p.id : '#/demandes/' + dem.id;
  const dossier = { devisId: p.id || '', demandeId: dem?.id || '', numeros, client: nom, lien, lieu, adresseLe, acces: acces.split('\n').join(' · ').slice(0, 160), lignes };
  /* titre au format Teamleader (« CODE //CLIENT// détail ») : le planning sait le lire (genre, client en gras) */
  const motif = `${plat ? 'LIV ' : ''}✅ ${ds.length ? 'DEVIS SIGNÉ ' + numeros.join(' + ') : 'ACCORD CLIENT ' + s(dem?.ref, 30)}`.trim() + ` //${nom}// ${quoi}`.trimEnd();
  const DR = gensDuDeroule(deroules, ds, bonsG);
  const gens = [['regisseurs', 'Régisseur'], ['personnel', 'Personnel'], ['livreurs', 'Livreur']].flatMap(([k, role]) => bonsG.flatMap(x => (x[k] || []).filter(y => y?.nom).map(y => ({ role, nom: s(y.nom, 80), tel: s(y.tel, 30) })))).filter(y => !(DR.regDeroule && y.role === 'Régisseur')).concat(DR.gens);
  /* régisseur au forfait d'un lieu : sur place 1 heure avant le client (Jean-Luc, 2026-12-31) */
  if (ds.some(d => (d.lignes || []).some(FLIEU.estRegisseur))) for (const g of gens) if (g.role === 'Régisseur') g.avance = 60;
  const personnelBon = gens.filter((x, i) => gens.findIndex(y => y.role === x.role && norm(y.nom) === norm(x.nom)) === i), liv = personnelBon.find(x => x.role === 'Livreur');
  /* personnes prévues au devis (« 3 pers. × 5 h ») et équipe de la récupération : pour le tableau des heures (server/planning-heures.js) */
  const attendus = ds.flatMap(d => d.lignes || []).filter(l => l?.personnel).reduce((n, l) => n + (+(/(\d+)\s*pers/i.exec(l.detail || '') || [])[1] || 1), 0);
  const recup = bonsG.flatMap(x => (x.recuperateurs || []).filter(y => y?.nom).map(y => ({ nom: s(y.nom, 80), tel: s(y.tel, 30) }))), hr = heure(h.reprise) || heure(b.recuperation?.heure);
  const recupBon = recup.length ? { noms: recup, date: estJour(b.recuperation?.date) ? b.recuperation.date : date, heure: hr } : null;
  return { id: p.id ? 'devis-' + p.id : 'opp-' + dem.id, type: 'devisSigne', devisId: p.id || '', demandeId: dem?.id || '', ids: ds.map(d => 'devis-' + d.id), societe, anciennes, calendrier: 'Planning des PRESTATIONS', date, heure: debut, heureFin: fin,
    titre: (debut ? debut + ' · ' : '') + motif, motif, detail: [quoi, lieu ? '📍 ' + lieu : ''].filter(Boolean).join('\n'), description: texteDossier(dossier), lieu, participants: [...new Set(gens.map(x => x.nom))], typeImport: plat ? 'Livraison' : 'Rendez-vous',
    ...(ds.length && ds.every(d => estLieuSeul(d)) && !gens.length && !recup.length ? { lieuSeul: true } : {}),
    statut: 'signe', commerciaux: [], personnelBon, attendus, ...(recupBon ? { recupBon } : {}), dossier, lien, ...(liv ? { livreurBon: { nom: liv.nom, tel: liv.tel } } : {}) };
}
const texteDossier = d => d.lignes.map(l => `${l.ico} ${l.lab} : ${l.texte}`).join('\n');

function prestationsSignees({ devis, bons, demandes, factures, clients, deroules = [], estPlateaux = () => false, estLieuSeul = () => false }) {
  return dossiersSignes({ devis, bons, demandes, factures, clients, estPlateaux }).map(g => enCase({ ...g, deroules, estLieuSeul }));
}

/* ---------- rapprochement avec les lignes déjà au planning (import Teamleader, lignes ajoutées à la main) ----------
   Même jour + nom du client ou de la société. Le nom compte entre // // ; ailleurs dans le titre (« LIV 16H DURAND 91 ») il doit faire
   4 lettres. Le prénom seul ne suffit que si // // ne contient rien d'autre. Les tâches de préparation (RECUP, RECEPT°, ACHETER…) ne
   remplacent jamais la prestation. Une ligne ne sert qu'à un dossier : dans le doute, on montre une case de trop plutôt que d'en perdre une. */
const VIDES = new Set('de du des le la les un une et ou d l m mr mme mlle ben el al sarl sas sasu eurl sa sci scp asso association societe groupe group entreprise agence services service ville mairie fondation hopital cabinet maison france paris club comite cse ce traiteur mariage anniversaire famille'.split(' '));
const mots = t => norm(t).split(/[^a-z0-9]+/).filter(Boolean);
const utiles = (t, n = 2) => mots(t).filter(m => m.length >= n && !VIDES.has(m));
const titreDe = r => String(r.motif || r.titre || '').split('\n')[0];
const entreBarres = t => { const m = /\/\/(.+?)\/\//.exec(t); return m ? m[1] : ''; };
function ecart(a, b) { let v = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const w = [i]; for (let j = 1; j <= b.length; j++) w[j] = Math.min(v[j] + 1, w[j - 1] + 1, v[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); v = w; } return v[b.length]; }
/* « Prénom NOM » : le nom de famille est en majuscules (règle des fiches) */
const nomFamille = nom => { const w = String(nom || '').split(/[\s()]+/).filter(x => /\p{Lu}/u.test(x) && x === x.toLocaleUpperCase('fr-FR') && x.replace(/[^\p{L}]/gu, '').length > 1); return utiles(w.join(' ') || nom); };
function correspond(x, r, { proche = false } = {}) {
  const t = titreDe(r), nom = x.dossier.client, soc = utiles(x.societe, 3), fam = [...nomFamille(nom), ...soc], barres = entreBarres(t);
  if (proche) return !!barres && utiles(barres, 5).some(m => fam.some(f => f.length >= 5 && f[0] === m[0] && ecart(f, m) <= 1));
  if (barres) { const B = utiles(barres), tous = new Set([...utiles(nom), ...soc]); return B.some(m => fam.includes(m)) || (B.length > 0 && B.every(m => tous.has(m))); }
  const ville = new Set(mots(x.lieu.split(',').pop())), T = new Set(mots(t));
  return fam.some(f => f.length >= 4 && !ville.has(f) && T.has(f));
}
const PREPARATION = /\b(recept|recup|recuperation|acheter|prepa|com|demontage)\b/;
const estPrestation = r => /prestation/i.test(r.calendrier || '') && (estCC(r) || (!PREPARATION.test(norm(titreDe(r).split('//')[0]).replace(/°/g, ' ')) && ['prestation', 'livraison', 'materiel'].includes(genreDe(r))));
function rapprocher(cases, rdvs) {
  const parJour = new Map(), pris = new Set(), liens = new Map();
  for (const r of rdvs) if (r?.date && estPrestation(r)) parJour.set(r.date, [...(parJour.get(r.date) || []), r]);
  const principale = L => (L || []).some(r => entreBarres(titreDe(r)));
  /* 1er tour : nom exact ; 2e tour : une lettre d'écart (« EXEMPLR » pour EXEMPLOR), pour les dossiers sans ligne principale */
  for (const proche of [false, true]) for (const x of cases) {
    const deja = liens.get(x) || [];
    if (principale(deja)) continue;
    /* date changée depuis l'import : la ligne est encore à l'ancienne date */
    for (const j of deja.length ? [deja[0].date] : [x.date, ...(x.anciennes || []).map(a => a.avant)]) {
      const L = (parJour.get(j) || []).filter(r => !pris.has(r) && correspond(x, r, { proche }));
      if (!L.length) continue;
      L.forEach(r => pris.add(r));
      liens.set(x, [...deja, ...L].sort((a, b) => !!entreBarres(titreDe(b)) - !!entreBarres(titreDe(a)) || String(a.heure || '').localeCompare(String(b.heure || ''))));
      break;
    }
  }
  return liens;
}
/* les lignes de l'agenda, complétées par leur dossier ; plus les dossiers qui n'y étaient pas */
function fusionner(cases, rdvs) {
  const liens = rapprocher(cases, rdvs), nouvelles = new Map();
  for (const [x, L] of liens) L.forEach((r, i) => {
    const o = { ...r, date: x.date }, vue = String(r.majLigne || r.majLe || r.createdAt || ''); /* le dossier a changé de date après l'import : la ligne suit */
    if (i === 0) {
      o.dossier = x.dossier;
      if (x.lieu && (!r.lieu || x.dossier.adresseLe > vue)) o.lieu = x.lieu; /* adresse absente, ou corrigée depuis dans l'opportunité */
      if (x.personnelBon.length) o.personnelBon = x.personnelBon;
      if (x.livreurBon) o.livreurBon = x.livreurBon;
      if (x.recupBon) o.recupBon = x.recupBon;
      if (x.lieuSeul) o.lieuSeul = true;
      o.attendus = x.attendus; o.ids = x.ids;
    }
    nouvelles.set(r, o);
  });
  return [...rdvs.map(r => nouvelles.get(r) || r), ...cases.filter(x => !liens.has(x) && !x.lieuSeul)];
}
module.exports = { prestationsSignees, rapprocher, fusionner, noterMaj, heure };
