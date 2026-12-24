'use strict';
/*
 * Factures comme dans un CRM (Jean-Luc, 2026-11-24) :
 *  - chaque règlement du client (acompte 1, 2, 3… puis solde) est noté sur la facture du devis : montant, date, moyen ;
 *  - la facture indique au client chaque acompte versé avec sa date et le solde restant dû ;
 *  - statuts : à envoyer, non réglée (en retard si l'échéance est passée), réglée, archivée, annulée par un avoir.
 * Numérotation légale : une facture émise ne se supprime jamais, on l'annule par un avoir (série A-année-n°).
 */
const { totaux, regleAcompte } = require('./devis');

const MOYENS = ['Virement', 'Chorus Pro', 'Carte bancaire', 'Lien de paiement', 'Chèque', 'Espèces', 'Chèques vacances / CESU', 'Autre'];

/* montant dû, réglé, reste ; une ancienne facture « payée » sans liste de règlements compte comme réglée */
function etat(f) {
  const t = totaux(f);
  const dueCents = Math.max(0, t.ttcCents - (f.dejaRegleCents || 0));
  const reglements = (f.reglements || []).slice().sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.at).localeCompare(String(b.at)));
  let regleCents = reglements.reduce((s, r) => s + (r.montantCents || 0), 0);
  if (!reglements.length && f.payee) regleCents = dueCents;
  /* remboursements notés à l'annulation (Jean-Luc, 2026-12-23) : déduits de ce qui a été réglé ; une facture annulée ne réclame plus rien */
  const rembourseCents = (f.remboursements || []).reduce((s, r) => s + (r.montantCents || 0), 0), morte = !!(f.annulation || f.annuleeParAvoir);
  regleCents = Math.max(0, regleCents - rembourseCents);
  const resteCents = morte ? 0 : Math.max(0, dueCents - regleCents);
  return { rembourseCents, ttcCents: t.ttcCents, dueCents, regleCents, resteCents, tropPercuCents: morte ? 0 : Math.max(0, regleCents - dueCents), reglements, payee: f.type === 'avoir' || (dueCents > 0 && regleCents >= dueCents) || (dueCents === 0 && regleCents > 0) };
}

/* échéance du solde : 10 jours avant l'événement (règle CGV), sinon à réception */
function echeance(f, T = {}) {
  if (f.echeance) return f.echeance;
  const delai = T.delaiDeuxFoisJours ?? 10;
  const ev = f.evenementDate;
  if (!ev || !/^\d{4}-\d\d-\d\d$/.test(ev)) return '';
  const d = new Date(ev + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - delai);
  const e = d.toISOString().slice(0, 10), emise = String(f.date || '').slice(0, 10);
  return emise && e < emise ? emise : e;
}

function statut(f, T = {}, today = new Date().toISOString().slice(0, 10)) {
  if (f.type === 'avoir') return 'avoir';
  if (f.annuleeParAvoir || f.annulation) return 'annulee';
  const e = etat(f);
  if (f.archivee) return 'archivee';
  if (e.payee) return 'reglee';
  if (!f.envoyeeLe) return 'a_envoyer';
  const ech = echeance(f, T);
  return ech && ech < today ? 'retard' : 'non_reglee';
}
const STATUTS = { a_envoyer: 'À envoyer', non_reglee: 'Non réglée', retard: 'En retard', reglee: 'Réglée', archivee: 'Archivée', annulee: 'Annulée', avoir: 'Avoir' };

/* « 1 250,50 », « 1250 », « 1 250 € » → centimes (null si ce n'est pas un montant) */
function centimesTexte(q) {
  const x = String(q || '').replace(/[\s €]/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(x)) return null;
  return Math.round(parseFloat(x) * 100);
}

const sansAccent = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
/* recherche : client, société, e-mail, n° de facture ou de devis, montant (total, reste ou un règlement) */
function correspond(f, q) {
  const brut = String(q || '').trim();
  if (!brut) return true;
  const e = etat(f), cents = centimesTexte(brut);
  if (cents != null && [e.ttcCents, e.dueCents, e.resteCents, f.totalCents, ...e.reglements.map(r => r.montantCents)].some(v => v != null && (v === cents || Math.floor(v / 100) === cents / 100))) return true;
  const hay = sansAccent([f.numero, f.devisNumero, f.client?.nom, f.client?.societe, f.client?.email, f.objet, f.factureNumero].join(' '));
  return sansAccent(brut).split(/\s+/).every(m => hay.includes(m));
}

/* règlements du client : nouvelle ligne propre */
function nouveauReglement(b = {}, par = '', rid) {
  const montantCents = Math.round(Number(b.montantCents));
  if (!Number.isFinite(montantCents) || montantCents <= 0) throw new Error('Indiquez le montant reçu.');
  const date = /^\d{4}-\d\d-\d\d$/.test(String(b.date || '')) ? b.date : new Date().toISOString().slice(0, 10);
  const moyen = MOYENS.includes(b.moyen) ? b.moyen : 'Virement';
  return { id: 'r_' + rid(6), montantCents, date, moyen, note: String(b.note || '').slice(0, 200), par, at: new Date().toISOString() };
}

/* remet à jour les champs résumés (payee, totalCents…) que lisent le tableau de bord, l'espace client et les exports */
function resume(f) {
  const e = etat(f);
  const dernier = e.reglements[e.reglements.length - 1];
  return { ...f, totalCents: e.dueCents, regleCents: e.regleCents, resteCents: e.resteCents, payee: e.payee, payeeLe: e.payee ? (f.payeeLe || dernier?.at || new Date().toISOString()) : null, moyen: dernier?.moyen || f.moyen || '' };
}

/* nom de l'acompte : « 1er acompte », « 2e acompte »… ; le dernier qui solde la facture s'appelle « Solde » */
function libelles(f) {
  const e = etat(f);
  let cumul = 0;
  return e.reglements.map((r, i) => {
    cumul += r.montantCents;
    const solde = cumul >= e.dueCents && i === e.reglements.length - 1 && e.reglements.length > 1;
    return { ...r, libelle: e.reglements.length === 1 && cumul >= e.dueCents ? 'Règlement' : solde ? 'Solde' : (i === 0 ? '1er' : (i + 1) + 'e') + ' acompte' };
  });
}

/* acompte attendu quand on enregistre le premier règlement d'un devis signé */
function montantPropose(f, devis, T) {
  const e = etat(f);
  if (!e.reglements.length && devis) { const a = regleAcompte(e.ttcCents, devis, T); return Math.min(a.cents, e.resteCents); }
  return e.resteCents;
}

/* Alerte rouge « paiement » (Jean-Luc, 2026-12-09) : devis signé (ou fiche réservée) dont l'événement est dans 20 jours
   ou moins (ou passé depuis moins de 60 jours) et qui n'est pas entièrement payé : aucun acompte, ou solde non reçu. */
/* devis repris de Teamleader (server/opps-validees.js) : l'argent reçu est noté sur le devis, sans numéro de facture */
const estRepris = d => !!d?.teamleader?.repris;
const payeRepris = d => estRepris(d) ? (d.teamleader.payeCents || 0) + (d.teamleader.reglements || []).reduce((t, r) => t + (r.montantCents || 0), 0) : 0;
/* Chorus Pro (Jean-Luc, 2026-12-24) : le client paie après la prestation. Case de l'opportunité, ou du devis s'il n'a pas d'opportunité */
const estChorus = (d, dem) => dem ? !!dem.chorus : d?.payeApres?.moyen === 'chorus';
const JOURS_CHORUS = 30; /* délai légal de paiement d'un organisme public : pas d'alerte rouge avant */
const JOURS_ALERTE = 20;
function alertesPaiement(devisL = [], factures = [], demandes = [], today = new Date().toISOString().slice(0, 10), jours = JOURS_ALERTE) {
  const reserve = new Set(demandes.filter(d => d && d.statut === 'reserve').map(d => d.id));
  const close = new Set(demandes.filter(d => d && d.cloture).map(d => d.id)); /* clôturée sans règlement (2026-12-23) : plus d'alerte rouge, la facture reste dans « Non réglées » */
  const t0 = Date.parse(today + 'T12:00:00Z'), out = [], demDe = new Map(demandes.filter(Boolean).map(d => [d.id, d]));
  for (const d of devisL) {
    if (!d || !(d.statut === 'accepte' || (d.demandeId && reserve.has(d.demandeId) && d.statut !== 'refuse' && d.statut !== 'brouillon'))) continue;
    if (d.demandeId && close.has(d.demandeId)) continue;
    const ev = String(d.evenement?.date || '');
    if (!/^\d{4}-\d\d-\d\d$/.test(ev)) continue;
    const n = Math.round((Date.parse(ev + 'T12:00:00Z') - t0) / 864e5);
    if (n > jours || n < -60) continue;
    if (n >= -JOURS_CHORUS && estChorus(d, demDe.get(d.demandeId))) continue;
    const fs = factures.filter(f => f && f.devisId === d.id && f.type !== 'avoir' && !f.annuleeParAvoir);
    let regle = 0, reste;
    if (fs.length) { reste = 0; for (const f of fs) { const e = etat(f); regle += e.regleCents + (f.dejaRegleCents || 0); reste += e.resteCents; } }
    else { regle = payeRepris(d); reste = totaux(d).ttcCents - regle; }
    if (!(reste > 0)) continue;
    const quand = n > 1 ? `Événement dans ${n} jours` : n === 1 ? 'Événement demain' : n === 0 ? 'Événement aujourd’hui' : `Événement passé depuis ${-n} jour${n < -1 ? 's' : ''}`;
    out.push({ devisId: d.id, numero: d.numero, demandeId: d.demandeId || '', clientId: d.clientId || '', factureIds: fs.map(f => f.id), jours: n, regleCents: regle, resteCents: reste, aucun: !regle,
      texte: `${quand} : ${regle ? 'solde non reçu' : 'aucun acompte reçu'}` });
  }
  return out.sort((a, b) => a.jours - b.jours);
}

module.exports = { estChorus, JOURS_CHORUS, estRepris, payeRepris, JOURS_ALERTE, alertesPaiement, MOYENS, STATUTS, etat, echeance, statut, correspond, centimesTexte, nouveauReglement, resume, libelles, montantPropose };
