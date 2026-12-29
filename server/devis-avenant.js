'use strict';
/* Modifier un devis signé (Jean-Luc, 2026-12-29) : prestations, quantités, prix, remise, conditions, acompte.
   - la version signée est gardée figée (store `devisVersions/<clé>`) et reste consultable par le client et l'équipe ;
   - `avenant` du devis = la modification en attente { n, at, par, version, ttcAvant, ttcApres, changements } : ce n'est pas la version signée ;
   - le client la valide sur sa page, ou l'équipe note son accord → elle passe dans `avenants[]` avec `accord` ;
   - les CGV le prévoient déjà (« toute modification … fait l'objet d'un avenant »).
   La date et les adresses suivent leur propre chemin (server/devis-adresses.js), sans nouvelle validation. */
const { totaux } = require('./devis');
const { euros, accordUnite } = require('./util');

const net = v => String(v ?? '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
const nb = v => Number(v) || 0;
const vraies = d => (d?.lignes || []).filter(l => l && l.type !== 'titre');
const nom = l => { const t = net(l.designation) || 'Ligne sans nom'; return t.length > 90 ? t.slice(0, 88) + '…' : t; };
const qte = l => `${String(nb(l.qte)).replace('.', ',')}${net(l.unite) ? ' ' + accordUnite(nb(l.qte), net(l.unite)) : ''}`;
const prix = l => Math.round(nb(l.puCents) * nb(l.qte));
const acompte = d => d?.acomptePct == null || d.acomptePct === '' ? 'automatique' : +d.acomptePct + ' %';

/* ce que le client doit accepter : une phrase par changement ; [] = rien qui le concerne (prix d'achat, ordre des lignes, titres…) */
function changements(avant, apres) {
  const out = [], reste = vraies(avant).slice();
  const paires = [], neuves = [];
  /* d'abord les lignes identiques, puis celles du même nom : deux lignes « Serveur » ne se mélangent pas */
  const prendre = f => { const i = reste.findIndex(f); return i < 0 ? null : reste.splice(i, 1)[0]; };
  const cle = l => [nom(l), net(l.detail), nb(l.qte), net(l.unite), nb(l.puCents), nb(l.tva ?? 10)].join('|');
  const aPlacer = vraies(apres).filter(l => !prendre(x => cle(x) === cle(l)));
  for (const l of aPlacer) { const a = prendre(x => nom(x) === nom(l)); if (a) paires.push([a, l]); else neuves.push(l); }
  for (const [a, b] of paires) {
    const p = [];
    if (nb(a.qte) !== nb(b.qte) || net(a.unite) !== net(b.unite)) p.push(`${qte(a)} → ${qte(b)}`);
    if (nb(a.puCents) !== nb(b.puCents)) p.push(`prix unitaire ${euros(nb(a.puCents))} → ${euros(nb(b.puCents))}`);
    if (nb(a.tva ?? 10) !== nb(b.tva ?? 10)) p.push(`TVA ${nb(a.tva ?? 10)} % → ${nb(b.tva ?? 10)} %`);
    if (net(a.detail) !== net(b.detail)) p.push('description modifiée');
    if (p.length) out.push(`${nom(b)} : ${p.join(', ')}`);
  }
  for (const l of neuves) out.push(`Ajouté : ${nom(l)}, ${qte(l)} (${euros(prix(l))} TTC)`);
  for (const l of reste) out.push(`Retiré : ${nom(l)}, ${qte(l)} (${euros(prix(l))} TTC)`);
  if (nb(avant?.remiseCents) !== nb(apres?.remiseCents)) out.push(`Remise sur le total : ${euros(nb(avant?.remiseCents))} → ${euros(nb(apres?.remiseCents))}`);
  if (acompte(avant) !== acompte(apres)) out.push(`Acompte : ${acompte(avant)} → ${acompte(apres)}`);
  if (net(avant?.conditions) !== net(apres?.conditions)) out.push('Conditions particulières modifiées');
  return out;
}

const CHAMPS = ['lignes', 'remiseCents', 'remisePct', 'remiseMotif', 'acomptePct', 'conditions', 'tl', 'choixFormules'];
/* le devis avec le contenu de la version acceptée (le reste, date et adresses comprises, garde l'état actuel) */
function avecContenu(d, version) {
  const o = { ...d };
  for (const k of CHAMPS) if (version && k in version) o[k] = version[k]; else delete o[k];
  return o;
}
const enAttente = d => d?.statut === 'accepte' && d.avenant ? d.avenant : null;
const dernier = d => (d?.avenants || []).slice(-1)[0] || null;
/* modification acceptée après la dernière demande de paiement : l'ancien montant demandé ne vaut plus */
const demandePerimee = d => { const v = dernier(d); return !!v && !(String(d.paiementDemande?.at || '') > String(v.accord?.at || '')); };
const resume = a => ({ avant: a.ttcAvant, apres: a.ttcApres, ecart: a.ttcApres - a.ttcAvant });
const versions = d => [...(d?.avenants || []), ...(d?.avenant ? [d.avenant] : [])];

module.exports = { changements, avecContenu, enAttente, dernier, demandePerimee, resume, versions, totaux, CHAMPS };
