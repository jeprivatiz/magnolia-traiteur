'use strict';
/*
 * « Opps validées » (Jean-Luc, 2026-12-24) : toutes les opportunités signées dont l'événement est à venir, celles du site
 * comme celles reprises de Teamleader, avec date, client, montant, acompte et reste dû ; puis celles qui attendent l'acompte.
 *
 * Reprise de Teamleader : chaque affaire devient un vrai devis (donc bon de commande, planning, déroulé…) qui porte `teamleader`
 * { numero, lot, payeCents, reglements, encaissePar, note }. Règles :
 *  - la reprise n'envoie RIEN, ni au client ni à l'équipe, et aucun envoi automatique ne part ensuite pour ces devis (sansRepris) ;
 *  - elle ne prend aucun numéro de facture : l'argent reçu est noté sur le devis (certains acomptes ont été encaissés par JLB Event,
 *    ils ne doivent pas devenir une facture de Magnolia) ;
 *  - ces devis ne comptent ni dans le chiffre d'affaires signé du site ni dans les primes (déjà comptés dans l'historique Teamleader) ;
 *  - tout le lot s'annule d'un clic, sauf les dossiers retouchés depuis.
 */
const { rid, sha, nomPropre, norm } = require('./util');
const { totaux } = require('./devis');
const FAC = require('./factures');
const IC = require('./import-clients');

const estJour = d => /^\d{4}-\d\d-\d\d$/.test(String(d || ''));
const s = (v, n = 160) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const { estRepris, payeRepris } = FAC;
/* cases cochables de la liste → champ de prepasEtat/<devisId> */
const CASES = { facture: { nom: 'facture', fait: 'factureOk' }, bon: { nom: 'bon de commande', afaire: 'demande', fait: 'commande' }, deroule: { nom: 'déroulé client', afaire: 'deroule', fait: 'derouleFait' } };
const SOCIETES = { magnolia: 'Magnolia Traiteur', jlb: 'JLB Event' };

/* même magasin, sans les devis repris : donné à tout ce qui envoie tout seul ou compte le chiffre d'affaires du site */
function sansRepris(store) {
  return new Proxy(store, { get(cible, cle) {
    if (cle === 'list') return async (coll, ...a) => { const l = await cible.list(coll, ...a); return coll === 'devis' ? l.filter(x => !estRepris(x.data)) : l; };
    const v = cible[cle];
    return typeof v === 'function' ? v.bind(cible) : v;
  } });
}

/* ---------- où en est le dossier : facture, bon de commande, déroulé client (Jean-Luc, 2026-12-24) ----------
   Cases dans prepasEtat/<devisId> : factureOk, demande (bon à faire), commande (bon préparé), deroule (déroulé à envoyer), derouleFait.
   « Fait » se coche tout seul quand la facture ou le déroulé est parti du site, ou quand le bon est rempli sans rien qui manque. */
/* lieu seul (Jean-Luc, 2026-12-30) : bon et déroulé « sans » = pas besoin, sauf s'ils sont demandés ou faits à la main */
function avancement(signes, { facDe, etatDe, bonDe, drDe, manques, estLieuSeul = () => false }) {
  const L = signes.map(d => ({ d, e: etatDe.get(d.id) || {}, b: bonDe.get(d.id), fs: facDe.get(d.id) || [], dr: drDe.get(d.id) }));
  if (!L.length) return { facture: { etat: '' }, bon: { etat: '' }, deroule: { etat: '' } };
  const partie = f => !!f.envoyeeLe || (f.envois || []).length > 0;
  const auto = x => { const p = x.fs.filter(partie); return p.some(f => ['totale', 'solde'].includes(f.type)) || (p.length > 0 && p.reduce((n, f) => n + FAC.etat(f).ttcCents, 0) >= totaux(x.d).ttcCents); };
  const facture = L.every(x => x.e.factureOk || auto(x)) ? { etat: 'fait', manuel: !L.every(auto) } : L.some(x => x.fs.some(partie)) ? { etat: 'partie' } : L.some(x => x.fs.length) ? { etat: 'afaire' } : { etat: '' };
  const M = L.filter(x => x.b || x.e.demande || x.e.commande || !estLieuSeul(x.d, x.b)), seul = L.every(x => estLieuSeul(x.d, x.b));
  const manque = M.flatMap(x => x.b && !x.e.commande ? manques(x.b, x.d) : []);
  const bon = !M.length ? { etat: 'sans' } : M.every(x => x.e.commande || (x.b && !manques(x.b, x.d).length)) ? { etat: 'fait', manuel: M.some(x => x.e.commande) }
    : manque.length ? { etat: 'incomplet', manque: manque.slice(0, 6).map(m => s(m?.texte || m, 120)) } : M.some(x => x.b || x.e.demande || x.e.commande) ? { etat: 'afaire', manuel: !M.some(x => x.b) } : { etat: '' };
  const parti = L.find(x => x.dr && x.dr.statut !== 'annule'); /* un seul déroulé par événement */
  const deroule = parti ? { etat: 'fait', envoye: true, accepte: parti.dr.statut === 'accepte' } : L.some(x => x.e.derouleFait) ? { etat: 'fait', manuel: true } : L.some(x => x.e.deroule) ? { etat: 'afaire', manuel: true } : { etat: seul ? 'sans' : '' };
  return { facture, bon, deroule };
}

/* ---------- « Validé par » : le site ou un commercial (Jean-Luc, 2026-12-24) ----------
   Site = le client a payé en ligne sans qu'un membre de l'équipe soit intervenu avant ce paiement ; un devis envoyé par l'IA compte comme le site.
   Un commercial qui prend le dossier APRÈS le paiement n'y change rien. Le moyen est celui du premier règlement, seulement s'il est connu. */
const AUTOMATE = /^(?:ia\b|site\b|client\b|commande en ligne|automatique)/i;
const humain = par => !!String(par || '').trim() && !AUTOMATE.test(String(par).trim());
const enLigne = r => /^client \(paiement par carte en ligne\)/i.test(r.par || '') || /\bStripe (?:pi|cs)_/.test(r.note || '');
function validePar(signes, dem, facDe) {
  if (signes.some(estRepris)) { const r = signes.filter(d => !(d.teamleader?.payeCents > 0)).flatMap(d => d.teamleader?.reglements || []).sort((a, b) => String(a.at).localeCompare(String(b.at)))[0]; return { qui: 'commercial', moyen: r?.moyen || '' }; }
  const regs = signes.flatMap(d => (facDe.get(d.id) || []).flatMap(f => f.reglements?.length ? f.reglements : f.payee && f.moyen ? [{ moyen: f.moyen, at: f.payeeLe }] : []));
  const quand = r => String(r.at || r.date || ''), r = regs.sort((a, b) => quand(a).localeCompare(quand(b)))[0];
  const web = !!r && enLigne(r), direct = signes.some(d => d.commandeDirecte), moyen = !r ? '' : web ? (/klarna/i.test(r.note || '') ? 'Klarna, sur le site' : 'Carte bancaire, sur le site') : r.moyen || '';
  if (!web && !direct) return { qui: 'commercial', moyen };
  const limite = web ? quand(r) : signes.map(d => d.commandeDirecte?.at || '').filter(Boolean).sort()[0] || '';
  const avant = at => !at || String(at) < limite, p = dem?.priseEnCharge;
  const touche = signes.some(d => humain(d.creePar) || [...(d.envois || []), ...(d.relances || [])].some(e => !e.ia && humain(e.par) && avant(e.at)) || (humain(d.accordManuel?.par) && avant(d.accordManuel.at)))
    || (p === true ? true : humain(p?.par) && avant(p.at)) || (dem?.historique || []).some(h => humain(h.par) && avant(h.at));
  return { qui: touche ? 'commercial' : 'site', moyen };
}

/* ---------- Chorus (Jean-Luc, 2026-12-24) : le client paie par Chorus Pro, donc après la prestation ----------
   Un seul réglage : `chorus` sur l'opportunité, repris sur ses devis dans `payeApres` (moyen « chorus »), le champ que lisent déjà
   Bon de commande et Plateaux repas (« Paiement après la livraison »). Un devis sans opportunité ne porte que `payeApres`.
   Coché : signé suffit pour passer dans Opps validées, et le dossier y reste après l'événement tant qu'il n'est pas payé. */
const { estChorus } = FAC;
async function poserChorus(store, { dem, devis }, on, par) {
  const marque = { at: new Date().toISOString(), par };
  if (dem) { const { chorus: _c, ...d } = await store.get('demandes/' + dem.id); await store.set('demandes/' + dem.id, on ? { ...d, chorus: marque } : d); }
  for (const { id } of devis) {
    const d = await store.get('devis/' + id), p = d?.payeApres;
    if (!d || on === (p?.moyen === 'chorus')) continue;
    /* « Il paie après la livraison » déjà coché avant Chorus : on le retrouve en décochant */
    await store.set('devis/' + id, { ...d, payeApres: on ? { ...(p || marque), ...(p ? { avant: true } : {}), moyen: 'chorus' } : p.avant ? { at: p.at, par: p.par } : null });
  }
}

const REGLE_REGLEMENT = '2026-12-24T07:38:00.000Z';
const signeLe = (d, dem) => String(d.signature?.at || d.accordManuel?.at || (dem.historique || []).filter(h => h.statut === 'accord').pop()?.at || d.updatedAt || d.createdAt || '');
/* ---------- la liste (fonction pure, testée) ---------- */
/* signé = même règle que le planning et le bon de commande : devis accepté, facturé, ou demande en accord / réservée ; jamais refusé, annulé ni archivé */
function lister({ devis = [], demandes = [], factures = [], bons = [], etats = [], deroules = [], archives = [], manques = () => [], estLieuSeul = () => false, auj }) {
  const etatDe = new Map(etats.map(e => [e.id, e])), archDe = new Map(archives.map(a => [a.id, a])), drDe = new Map();
  for (const e of deroules.filter(e => e?.devisId).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))) if (e.statut !== 'annule' || !drDe.has(e.devisId)) drDe.set(e.devisId, e);
  const demDe = new Map(demandes.map(d => [d.id, d])), bonDe = new Map(bons.map(b => [b.id, b])), facDe = new Map();
  for (const f of factures) if (f?.devisId && f.type !== 'avoir' && !f.annuleeParAvoir) facDe.set(f.devisId, [...(facDe.get(f.devisId) || []), f]);
  const nomDe = c => s(typeof c === 'string' ? c : c?.nom, 80);
  const groupes = new Map();
  for (const d of devis) {
    if (!d || ['refuse', 'annule'].includes(d.statut)) continue;
    const dem = demDe.get(d.demandeId);
    if (dem && (['refuse', 'annule'].includes(dem.statut) || dem.archive || dem.annulee)) continue;
    const cle = dem ? 'o:' + dem.id : 'd:' + d.id;
    if (!groupes.has(cle)) groupes.set(cle, { dem, l: [] });
    groupes.get(cle).l.push(d);
  }
  /* fiche réservée sans aucun devis : on la montre quand même */
  for (const dem of demandes) if (dem && ['accord', 'reserve'].includes(dem.statut) && !dem.archive && !dem.annulee && !groupes.has('o:' + dem.id) && !devis.some(d => d?.demandeId === dem.id)) groupes.set('o:' + dem.id, { dem, l: [] });
  const out = [];
  for (const { dem, l } of groupes.values()) {
    let signes = l.filter(d => d.statut === 'accepte' || facDe.has(d.id)), attente = false;
    const parDate = (a, b) => String(b.createdAt).localeCompare(String(a.createdAt));
    if (!signes.length && ['accord', 'reserve'].includes(dem?.statut)) { const m = l.filter(d => d.statut === 'envoye').sort(parDate)[0] || l.slice().sort(parDate)[0]; signes = m ? [m] : []; }
    else if (!signes.length) { signes = l.filter(d => estRepris(d) && d.teamleader.attente && d.statut === 'envoye'); attente = true; if (!signes.length) continue; }
    const p = signes[0] || {}, b = bonDe.get(p.id) || {}, be = b.evenement || {}, e = p.evenement || {}, de = dem?.evenement || {}, tl = estRepris(p) ? p.teamleader : null;
    const date = [be.date, e.date, de.date].find(estJour) || '';
    const cle = dem?.id || p.id, archive = archDe.get(cle) || null;
    const chorus = !attente && (dem ? !!dem.chorus : signes.some(d => estChorus(d))), passe = !!date && date < auj;
    if (!date || (passe && !archive && !chorus)) continue; /* une opportunité archivée reste retrouvable après l'événement */
    let total = 0, paye = 0, reste = 0;
    for (const d of signes) {
      const t = totaux(d).ttcCents, fs = facDe.get(d.id) || [];
      const regle = d.regle || d.commandeDirecte?.payeLe ? t : Math.min(t, payeRepris(d) + fs.reduce((x, f) => x + FAC.etat(f).regleCents, 0));
      total += t; paye += regle; reste += Math.max(0, t - regle);
    }
    if (passe && !archive && (!reste || dem?.cloture)) continue; /* Chorus : visible après l'événement tant que ce n'est pas payé */
    /* règle de Jean-Luc (2026-12-24) : une opportunité passe ici dès le premier règlement reçu ; signée sans règlement, elle reste dans « Opps en cours ».
       Exceptions pour ne perdre aucun dossier : déjà réservée à la main, devis sans opportunité, reprise de Teamleader, signée avant la règle.
       Chorus coché : signé suffit, le client ne paie qu'après (Jean-Luc, 2026-12-24 : « oui, fais comme ça »). */
    if (dem && !paye && !chorus && !tl && !archive && !['reserve', 'termine'].includes(dem.statut) && signeLe(p, dem) >= REGLE_REGLEMENT) continue;
    const suivi = avancement(signes, { facDe, etatDe, bonDe, drDe, manques, estLieuSeul });
    out.push({ id: cle, valide: validePar(signes, dem, facDe), suivi, archive: archive ? { at: archive.at, par: archive.par || '' } : null, pret: !attente && total > 0 && reste === 0 && ['fait', 'sans'].includes(suivi.bon.etat) && ['fait', 'sans'].includes(suivi.deroule.etat), devisId: p.id || '', devisIds: signes.map(d => d.id), demandeId: dem?.id || '', clientId: p.clientId || dem?.clientId || '', numeros: signes.map(d => d.numero).filter(Boolean), date,
      client: s(b.client?.nom || p.clientNom || dem?.contact?.nom || 'Client', 80), societe: s(tl?.societe || dem?.contact?.societe, 80), type: s(e.type || de.type, 80), invites: be.invites || e.invites || de.invites || '',
      lieu: s([be.lieu || e.lieu, be.ville || e.ville || de.ville].filter((x, i, a) => x && a.indexOf(x) === i).join(', ')), commercial: nomDe(p.commercial) || nomDe(dem?.commercial),
      totalCents: total, payeCents: paye, resteCents: reste, attente, chorus, passe, bon: !!b.id,
      teamleader: tl ? { numero: tl.numero, encaissePar: tl.encaissePar || '', note: s(tl.note, 400), url: tl.url || '' } : null });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.client.localeCompare(b.client, 'fr'));
}

/* ---------- lecture du fichier de reprise ---------- */
const cents = v => { const n = Math.round(Number(v)); return Number.isFinite(n) ? n : NaN; };
/* prix HT de Teamleader → prix TTC du site ; l'écart d'arrondi (quelques centimes) va sur une ligne à l'unité, ou une ligne « Arrondi » */
function lignesTtc(L, totalTtcCents) {
  const lignes = L.map(l => {
    if (l.type === 'titre') return { type: 'titre', ...(l.note ? { note: true } : {}), designation: String(l.designation || '').trim().slice(0, l.note ? 2000 : 200) };
    const tva = [5.5, 10, 20, 0].includes(Number(l.tva)) ? Number(l.tva) : NaN, qte = Number(l.qte), ht = Number(l.htCents), pct = Math.min(100, Math.max(0, Number(l.remisePct) || 0));
    /* remise de ligne et ligne offerte : mêmes champs que l'écran Devis (prix barré, 🎁) */
    const prix = p => Math.round(ht * (1 - p / 100) * (1 + tva / 100));
    return { designation: String(l.designation || '').trim().slice(0, 2000), qte, unite: s(l.unite, 20), puCents: prix(pct), ...(pct ? { puBaseCents: prix(0), remisePct: pct } : {}), ...(pct >= 100 ? { offert: true } : {}), tva };
  });
  const somme = () => totaux({ lignes }).ttcCents;
  let ecart = totalTtcCents - somme();
  if (ecart) {
    const u = lignes.filter(l => l.type !== 'titre' && !l.remisePct && l.qte === 1 && l.puCents > Math.abs(ecart)).sort((a, b) => b.puCents - a.puCents)[0];
    if (u) u.puCents += ecart; else lignes.push({ designation: 'Arrondi', qte: 1, unite: '', puCents: ecart, tva: lignes.find(l => l.type !== 'titre')?.tva ?? 10 });
  }
  return { lignes, ecart };
}
function lireFichier(texte) {
  let j; try { j = JSON.parse(String(texte).replace(/^\uFEFF/, '')); } catch { return { erreur: 'Ce fichier n’est pas le fichier de reprise Teamleader préparé par Claude.' }; }
  if (j?.type !== 'reprise-teamleader' || !Array.isArray(j.affaires) || !j.affaires.length) return { erreur: 'Ce fichier n’est pas le fichier de reprise Teamleader préparé par Claude.' };
  const vus = new Set(), affaires = [], erreurs = [];
  for (const a of j.affaires.slice(0, 500)) {
    const numero = s(a.numero, 20), nom = s(a.client?.nom || a.client?.societe, 120), qui = `${nom || '?'} (${numero || '?'})`;
    if (!/^[\w-]{2,20}$/.test(numero) || vus.has(numero)) { erreurs.push(`${qui} : numéro absent ou en double`); continue; }
    vus.add(numero);
    const total = cents(a.totalTtcCents), paye = cents(a.payeCents || 0), remise = cents(a.remiseCents || 0);
    if (!nom || !estJour(a.date) || !(total > 0) || !(paye >= 0) || !(remise >= 0) || remise > total) { erreurs.push(`${qui} : nom, date ou montant illisible`); continue; }
    const brutes = Array.isArray(a.lignes) && a.lignes.length ? a.lignes : [];
    const { lignes, ecart } = lignesTtc(brutes, total);
    if (!brutes.length || lignes.some(l => l.type !== 'titre' && (!l.designation || !Number.isFinite(l.qte) || !Number.isFinite(l.puCents) || !Number.isFinite(l.tva)))) { erreurs.push(`${qui} : lignes du devis illisibles`); continue; }
    /* au-delà de l'arrondi, c'est une erreur de recopie : mieux vaut ne pas enregistrer */
    if (Math.abs(ecart) > Math.max(100, lignes.length * 30)) { erreurs.push(`${qui} : les lignes ne font pas le total du devis (écart ${(ecart / 100).toFixed(2)} €)`); continue; }
    const c = a.client || {}, tel = s(c.tel, 40);
    affaires.push({ numero, attente: a.statut === 'attente', date: a.date, horaire: s(a.horaire, 60), type: s(a.type, 80), invites: s(a.invites, 20), lieu: s(a.lieu, 160), adresse: s(a.adresse, 200), cp: /^\d{5}$/.test(a.cp || '') ? a.cp : '', ville: s(a.ville, 80),
      client: { nom: nomPropre(nom), societe: s(c.societe, 120), email: /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(s(c.email)) ? s(c.email).toLowerCase() : '', tel, adresse: s(c.adresse, 200), cp: /^\d{5}$/.test(c.cp || '') ? c.cp : '', ville: s(c.ville, 80) },
      commercial: s(a.commercial, 80), lignes, totalCents: total, remiseCents: remise, remiseMotif: s(a.remiseMotif, 200), payeCents: paye, encaissePar: SOCIETES[a.encaissePar] ? a.encaissePar : '', devisJlb: !!a.devisJlb, note: s(a.note, 600), url: /^https:\/\/focus\.teamleader\.eu\//.test(a.url || '') ? String(a.url).slice(0, 300) : '' });
  }
  return { affaires, erreurs };
}

/* même prestation déjà au planning par l'import de l'agenda Teamleader : même jour et nom du client dans le titre */
const motsNom = t => norm(t).split(/[^a-z0-9]+/).filter(m => m.length >= 4);
function dejaAuPlanning(client, date, rdvs) {
  const mots = motsNom(client);
  return rdvs.some(r => r?.date === date && r.calendrier && mots.some(m => motsNom(`${r.motif || ''} ${r.titre || ''}`).includes(m)));
}

function routes(A, { store, wrap, sameSite, json, audit, peut, aMoi, voitTout = req => !!req.ctx.droits?.admin, voitDoc = async () => true, multer, manquesDe = async () => () => [], lieuSeulDe = async () => () => false }) {
  const datas = async c => (await store.list(c)).filter(x => x.data).map(x => ({ ...x.data, id: x.data.id || x.id }));
  const auj = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });
  const qui = req => req.ctx?.name || req.ctx?.email || 'équipe';
  async function listeComplete() {
    const [devis, demandes, factures, bons, deroules, archives, etats, manques, estLieuSeul] = await Promise.all([datas('devis'), datas('demandes'), datas('factures'), datas('prepas'), datas('deroulesEnvois'), datas('oppsArchivees'), store.list('prepasEtat').then(l => l.map(x => ({ ...x.data, id: x.id }))), manquesDe(), lieuSeulDe()]);
    return lister({ devis, demandes, factures, bons, deroules, archives, etats, manques, estLieuSeul, auj: auj() });
  }

  A.get('/actions/opps-validees', wrap(async (req, res) => {
    const tout = await listeComplete(), l = tout.filter(await aMoi(req));
    const lots = req.ctx.droits?.admin ? (await datas('_repriseTl')).sort((a, b) => String(b.at).localeCompare(String(a.at))) : [];
    res.set('Cache-Control', 'no-store').json({ aujourdhui: auj(), liste: l, lots, tous: voitTout(req),
      /* identifiants seuls : « Opps en cours » retire toutes les opportunités validées, aussi celles que la personne ne voit pas ici */
      validees: tout.filter(x => !x.attente).map(x => x.id) });
  }));

  /* ---------- cases de la liste : facture, bon de commande, déroulé (rien n'est jamais envoyé) ---------- */
  A.post('/actions/opps-validees/:id/case', sameSite, json, wrap(async (req, res) => {
    const { quoi, etat } = req.body || {}, mien = await aMoi(req);
    const x = CASES[quoi] && ['', 'afaire', 'fait'].includes(etat) && !(quoi === 'facture' && etat === 'afaire') ? (await listeComplete()).find(y => y.id === req.params.id && mien(y)) : null;
    if (!x) return res.status(404).json({ error: 'Opportunité introuvable.' });
    if (!x.devisIds.length) return res.status(400).json({ error: 'Aucun devis dans ce dossier : créez d’abord le devis.' });
    const c = CASES[quoi], marque = { at: new Date().toISOString(), par: qui(req) };
    for (const id of x.devisIds) {
      const e = { ...(await store.get('prepasEtat/' + id)) };
      if (c.afaire) { if (etat === 'afaire') e[c.afaire] = marque; else if (!etat) delete e[c.afaire]; }
      if (etat === 'fait') e[c.fait] = marque; else delete e[c.fait];
      await store.set('prepasEtat/' + id, e);
      if (quoi === 'bon' && etat) await store.delete('prepasRetires/' + id); /* retiré de l'écran Bon de commande : il y revient */
    }
    audit(req.ctx, `${c.nom} : ${etat === 'fait' ? 'fait' : etat === 'afaire' ? 'à faire' : 'décoché'} (Opps validées)`, x.demandeId ? 'demandes/' + x.demandeId : 'devis/' + x.devisId, x.client);
    res.json({ ok: true, x: (await listeComplete()).find(y => y.id === x.id) });
  }));
  /* case « Chorus » : depuis Opps validées, la carte d'Opps en cours (client signé) ou la fiche ; :id = opportunité, sinon devis */
  A.post('/actions/chorus/:id', sameSite, json, wrap(async (req, res) => {
    const id = req.params.id, on = !!req.body?.on, ok = /^[\w-]{1,60}$/.test(id), dem = ok ? await store.get('demandes/' + id) : null, seul = ok && !dem ? await store.get('devis/' + id) : null, x0 = dem || seul;
    const nom = c => (typeof c === 'string' ? c : c?.nom) || '';
    if (!x0 || !((await voitDoc(req, dem ? 'demandes' : 'devis', id)) || (await aMoi(req))({ commercial: nom(x0.commercial) }))) return res.status(404).json({ error: 'Opportunité introuvable.' });
    await poserChorus(store, { dem, devis: dem ? (await datas('devis')).filter(d => d.demandeId === id && !['refuse', 'annule'].includes(d.statut)) : [seul] }, on, qui(req));
    audit(req.ctx, on ? 'Chorus coché (paiement après la prestation)' : 'Chorus décoché', (dem ? 'demandes/' : 'devis/') + id, dem?.contact?.nom || seul?.clientNom || '');
    res.json({ ok: true, on, x: (await listeComplete()).find(y => y.id === id) || null });
  }));
  /* 📦 archiver : la ligne quitte seulement « Opps validées ». Bon de commande, planning, chiffre d'affaires et demande d'avis ne changent pas
     (à la différence de « Archiver » d'Opps en cours, qui retire la fiche des compteurs). */
  A.post('/actions/opps-validees-archiver', sameSite, json, wrap(async (req, res) => {
    const ids = new Set((Array.isArray(req.body?.ids) ? req.body.ids : []).map(String)), oui = req.body?.archive !== false, mien = await aMoi(req), at = new Date().toISOString();
    const L = (await listeComplete()).filter(x => ids.has(x.id) && mien(x) && !!x.archive !== oui && (!oui || !x.attente));
    for (const x of L) if (oui) await store.set('oppsArchivees/' + x.id, { id: x.id, at, par: qui(req) }); else await store.delete('oppsArchivees/' + x.id);
    if (L.length) audit(req.ctx, oui ? 'opps validées archivées' : 'opps validées désarchivées', 'oppsArchivees', L.map(x => x.client).join(', ').slice(0, 300));
    res.json({ ok: true, n: L.length });
  }));

  /* ---------- règlement noté sur un devis repris : aucun numéro de facture n'est pris ; un devis en attente d'acompte devient signé ---------- */
  async function noterReglement(d, body, par) {
    const r = FAC.nouveauReglement(body, par, rid);
    const next = { ...d, ...(d.statut === 'accepte' ? {} : { statut: 'accepte', accordManuel: { at: r.at, par, comment: 'Acompte reçu (' + r.moyen + ')' } }), teamleader: { ...d.teamleader, attente: false, reglements: [...(d.teamleader.reglements || []), r] }, updatedAt: r.at };
    await store.set('devis/' + d.id, next);
    const total = totaux(next).ttcCents, paye = payeRepris(next);
    return { ok: true, sansFacture: true, devisId: d.id, numero: d.numero, regleCents: paye, totalCents: total, resteCents: Math.max(0, total - paye), payee: paye >= total, montantCents: r.montantCents, moyen: r.moyen };
  }
  A.post('/actions/opps-validees/:id/reglement', sameSite, json, wrap(async (req, res) => {
    const d = /^[\w-]{1,60}$/.test(req.params.id) ? await store.get('devis/' + req.params.id) : null;
    if (!d || !estRepris(d) || !(await aMoi(req))(d)) return res.status(404).json({ error: 'Dossier repris de Teamleader introuvable.' });
    if ((await datas('factures')).some(f => f.devisId === d.id && f.type !== 'avoir' && !f.annuleeParAvoir)) return res.status(400).json({ error: 'Une facture existe pour ce dossier : notez le règlement sur la facture.' });
    let r; try { r = await noterReglement(d, req.body, qui(req)); } catch (e) { return res.status(400).json({ error: e.message }); }
    audit(req.ctx, 'règlement noté (dossier Teamleader)', 'devis/' + d.id, `${d.numero} · ${(r.montantCents / 100).toFixed(2)} € · ${r.moyen}`);
    res.json(r);
  }));
  A.post('/actions/opps-validees/:id/reglement-retirer', sameSite, json, wrap(async (req, res) => {
    const d = /^[\w-]{1,60}$/.test(req.params.id) ? await store.get('devis/' + req.params.id) : null;
    const r = estRepris(d) && (await aMoi(req))(d) ? (d.teamleader.reglements || []).find(x => x.id === req.body?.rid) : null;
    if (!r) return res.status(404).json({ error: 'Règlement introuvable.' });
    await store.set('devis/' + d.id, { ...d, teamleader: { ...d.teamleader, reglements: d.teamleader.reglements.filter(x => x.id !== r.id), reglementsRetires: [...(d.teamleader.reglementsRetires || []), { ...r, retireLe: new Date().toISOString(), retirePar: qui(req) }] } });
    audit(req.ctx, 'règlement retiré (dossier Teamleader)', 'devis/' + d.id, `${d.numero} · ${(r.montantCents / 100).toFixed(2)} €`);
    res.json({ ok: true });
  }));

  /* ---------- reprise (administrateur) : fichier → aperçu → enregistrer ; annulation du lot ---------- */
  const sessions = new Map();
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
  async function analyser(S) {
    const [devis, clients, rdvs] = await Promise.all([datas('devis'), datas('clients'), datas('rdv')]);
    const parMail = new Map(), parTel = new Map();
    for (const c of clients) { const m = String(c.email || '').trim().toLowerCase(); if (m && !parMail.has(m)) parMail.set(m, c.id); for (const t of [c.telE164, c.tel]) { const k = IC.telCle(t || ''); if (k && !parTel.has(k)) parTel.set(k, c.id); } }
    const deja = new Map(devis.filter(estRepris).map(d => [d.teamleader.numero, d]));
    return S.affaires.map(a => {
      const clientId = parMail.get(a.client.email) || parTel.get(IC.telCle(a.client.tel) || '-') || '';
      const autres = devis.filter(d => !estRepris(d) && clientId && d.clientId === clientId && d.evenement?.date === a.date && !['refuse', 'annule'].includes(d.statut));
      const signe = autres.find(d => d.statut === 'accepte');
      return { a, clientId, etat: deja.has(a.numero) ? 'deja' : signe ? 'signe' : 'nouveau', autres: autres.map(d => ({ id: d.id, numero: d.numero, statut: d.statut })), planning: dejaAuPlanning(`${a.client.nom} ${a.client.societe}`, a.date, rdvs) };
    });
  }
  const vue = L => L.map(({ a, clientId, etat, autres, planning }) => ({ numero: a.numero, attente: a.attente, date: a.date, client: a.client.nom, societe: a.client.societe, type: a.type, totalCents: a.totalCents - a.remiseCents, payeCents: a.payeCents, encaissePar: a.encaissePar, note: a.note, clientConnu: !!clientId, sansMail: !a.client.email, etat, autres, planning }));
  A.post('/actions/reprise-teamleader/fichier', sameSite, peut('admin'), upload.single('fichier'), wrap(async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Aucun fichier reçu.' });
    const r = lireFichier(req.file.buffer.toString('utf8'));
    if (r.erreur) return res.status(400).json({ error: r.erreur });
    for (const [k, x] of sessions) if (Date.now() - x.at > 3 * 36e5 || sessions.size > 3) sessions.delete(k);
    const tok = rid(12), S = { ...r, at: Date.now(), fichier: s(req.file.originalname, 120) };
    sessions.set(tok, S);
    res.json({ ok: true, tok, fichier: S.fichier, erreurs: r.erreurs, lignes: vue(await analyser(S)) });
  }));
  A.post('/actions/reprise-teamleader/enregistrer', sameSite, json, peut('admin'), wrap(async (req, res) => {
    const tok = String(req.body?.tok || ''), S = sessions.get(tok);
    if (!S) return res.status(410).json({ error: 'Le fichier n’est plus en mémoire. Déposez-le à nouveau.' });
    if (S.enCours) return res.status(409).json({ error: 'L’enregistrement est déjà en cours.' });
    S.enCours = true;
    const lot = 'tl_' + rid(8), at = new Date().toISOString(), par = qui(req), n = { signees: 0, attente: 0, clients: 0, ignorees: 0 }, vus = new Map();
    try {
      await store.set('_repriseTl/' + lot, { id: lot, at, par, fichier: S.fichier, statut: 'en cours' });
      for (const { a, clientId, etat } of await analyser(S)) {
        if (etat !== 'nouveau') { n.ignorees++; continue; }
        const mail = a.client.email, cleCl = mail || IC.telCle(a.client.tel) || a.client.nom + '|' + a.client.societe;
        let cid = clientId || vus.get(cleCl) || '';
        if (!cid) {
          cid = 'c_' + rid(8);
          await store.set('clients/' + cid, { id: cid, nom: a.client.nom, societe: a.client.societe, email: mail, tel: a.client.tel, telE164: IC.normTel(a.client.tel)?.e164 || '', adresse: a.client.adresse, cp: a.client.cp, ville: a.client.ville, departement: IC.departementDe(a.client.cp), notes: '', creeLe: at, derniereActivite: at,
            source: 'import CRM', canal: 'Import', statutContact: 'client existant', repriseTl: lot, consentement: { email: true, sms: true, base: 'client existant (a commandé à Magnolia)', le: at, source: 'reprise des dossiers Teamleader', par } });
          if (mail && !(await store.get('_clientemail/' + sha(mail)))) await store.set('_clientemail/' + sha(mail), { id: cid });
          n.clients++;
        }
        vus.set(cleCl, cid);
        const id = 'v_tl_' + a.numero.toLowerCase(), token = rid(18);
        await store.set('devis/' + id, { id, numero: 'TL-' + a.numero, token, clientId: cid, clientNom: a.client.nom, statut: a.attente ? 'envoye' : 'accepte',
          ...(a.attente ? {} : { accordManuel: { at, par, comment: 'Signé dans Teamleader' } }),
          evenement: { type: a.type, date: a.date, invites: a.invites, lieu: a.lieu, adresse: a.adresse, cp: a.cp, ville: a.ville, horaire: a.horaire }, lignes: a.lignes, remiseCents: a.remiseCents, ...(a.remiseMotif ? { remiseMotif: a.remiseMotif } : {}),
          acomptePct: null, validiteJusquau: a.date, ...(a.commercial ? { commercial: { nom: a.commercial } } : {}), createdAt: at, creePar: par,
          teamleader: { repris: true, numero: a.numero, lot, at, attente: a.attente, societe: a.client.societe, payeCents: a.payeCents, encaissePar: a.encaissePar, devisJlb: a.devisJlb, note: a.note, url: a.url, reglements: [] } });
        await store.set('_devistoken/' + sha(token), { id });
        n[a.attente ? 'attente' : 'signees']++;
      }
      await store.set('_repriseTl/' + lot, { id: lot, at, par, fichier: S.fichier, statut: 'terminé', ...n });
      sessions.delete(tok);
    } catch (e) { S.enCours = false; throw e; }
    audit(req.ctx, 'dossiers Teamleader repris', '_repriseTl/' + lot, `${n.signees} signé(s), ${n.attente} en attente d’acompte, ${n.clients} fiche(s) client créée(s)`);
    await store.flush?.();
    res.json({ ok: true, lot, ...n });
  }));
  A.post('/actions/reprise-teamleader/:lot/annuler', sameSite, json, peut('admin'), wrap(async (req, res) => {
    const L = /^tl_[\w-]{1,30}$/.test(req.params.lot) ? await store.get('_repriseTl/' + req.params.lot) : null;
    if (!L) return res.status(404).json({ error: 'Reprise introuvable.' });
    if (L.statut === 'annulé') return res.status(400).json({ error: 'Cette reprise a déjà été annulée.' });
    const [devis, factures, bons, deroules] = await Promise.all([datas('devis'), datas('factures'), datas('prepas'), datas('deroulesEnvois')]);
    /* dossier déjà utilisé (facture, bon de commande, déroulé, règlement noté) : on le garde */
    const pris = new Set([...factures.map(f => f.devisId), ...bons.map(b => b.id), ...deroules.map(e => e.devisId)]);
    let retires = 0; const gardes = [], at = new Date().toISOString();
    for (const d of devis) {
      if (!estRepris(d) || d.teamleader.lot !== L.id) continue;
      if (pris.has(d.id) || (d.teamleader.reglements || []).length || (d.envois || []).length) { gardes.push(`${d.clientNom} (${d.numero})`); continue; }
      await store.set('_corbeille/devis-' + d.id + '-' + Date.now(), { path: 'devis/' + d.id, data: d, par: qui(req), at });
      if (d.token) await store.delete('_devistoken/' + sha(d.token));
      await store.delete('devis/' + d.id); retires++;
    }
    let clients = 0;
    const lies = new Set(); for (const c of ['devis', 'demandes', 'factures', 'rdv', 'affaires', 'avisTl', 'tickets']) for (const x of await datas(c)) if (x.clientId) lies.add(x.clientId);
    for (const c of await datas('clients')) {
      if (c.repriseTl !== L.id || lies.has(c.id) || (c.journal || []).length) continue;
      await store.set('_corbeille/clients-' + c.id + '-' + Date.now(), { path: 'clients/' + c.id, data: c, par: qui(req), at });
      await store.delete('clients/' + c.id); clients++;
      if (c.email && (await store.get('_clientemail/' + sha(c.email)))?.id === c.id) await store.delete('_clientemail/' + sha(c.email));
    }
    await store.set('_repriseTl/' + L.id, { ...L, statut: 'annulé', annuleLe: at, annulePar: qui(req), retires, gardes });
    audit(req.ctx, 'reprise Teamleader annulée', '_repriseTl/' + L.id, `${retires} dossier(s) et ${clients} fiche(s) client retirés`);
    await store.flush?.();
    res.json({ ok: true, retires, clients, gardes });
  }));
  return { noterReglement };
}

module.exports = { SOCIETES, avancement, estRepris, payeRepris, sansRepris, lister, lireFichier, lignesTtc, dejaAuPlanning, routes };
