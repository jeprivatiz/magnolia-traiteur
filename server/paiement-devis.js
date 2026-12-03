'use strict';
/* « Renvoyer le devis au client avec lien de paiement » (Jean-Luc, 2026-11-29) : après avoir eu le client au téléphone,
   le commercial renvoie le devis avec le montant à régler et les moyens de paiement choisis :
   carte (lien SumUp / Stripe…), virement (coordonnées bancaires de Mon entreprise), espèces à la livraison.
   La demande est gardée sur le devis (champ `paiementDemande`) : page du devis, e-mail, SMS, historique client, bon de livraison. */
const { esc, euros, dateFr } = require('./util');
const PC = require('./paiement-carte');

const PLAFOND_ESPECES_CENTS = 100000; /* paiement en espèces à un professionnel : 1 000 € au plus (art. D112-3 du Code monétaire et financier) */
const PHRASE_ESPECES = 'Sans règlement remis au livreur à la livraison, la marchandise ne pourra pas être livrée.';
/* caution = empreinte de carte bancaire (Jean-Luc, 2026-11-29) */
const phraseCaution = p => `Une caution par empreinte de carte bancaire${p.cautionCents ? ' de ' + euros(p.cautionCents) : ''} sera indispensable pour un règlement en espèces.`;
const NOMS = { carte: 'carte bancaire', virement: 'virement', especes: 'espèces à la livraison' };

const https = u => /^https:\/\/[^\s"'<>]+$/.test(String(u || '')) ? String(u) : '';

/* ce que l'équipe peut proposer, d'après le devis et Mon entreprise */
function moyensDispo(d = {}, R = {}) {
  const P = R.paiement || {};
  return {
    carte: https(d.lienPaiement) || https(P.lien),
    virement: P.iban ? { titulaire: P.titulaire || R.entreprise?.raisonSociale || 'Magnolia Traiteur', banque: R.entreprise?.banque || '', iban: P.iban, bic: P.bic || '' } : null,
    especes: true,
  };
}

/* nettoie la demande envoyée par l'écran ; renvoie { erreur } ou la demande */
function demande(b = {}, d = {}, R = {}, ttcCents = 0) {
  const dispo = moyensDispo(d, R);
  const m = Array.isArray(b.moyens) ? b.moyens : [];
  const carte = m.includes('carte'), virement = m.includes('virement'), especes = m.includes('especes');
  if (!carte && !virement && !especes) return { erreur: 'Cochez au moins un moyen de paiement.' };
  if (carte && !dispo.carte) return { erreur: 'Aucun lien de paiement par carte : collez-le dans le devis (Conditions › Lien de paiement) ou dans Mon entreprise › Banque et paiement.' };
  if (virement && !dispo.virement) return { erreur: 'L’IBAN n’est pas rempli : complétez Mon entreprise › Banque et paiement.' };
  const avance = carte || virement;
  let montantCents = avance ? Math.round(+b.montantCents || 0) : 0;
  if (avance && montantCents <= 0) return { erreur: 'Indiquez le montant à régler.' };
  if (montantCents > ttcCents) return { erreur: `Le montant dépasse le total du devis (${euros(ttcCents)}).` };
  const especesCents = especes ? Math.max(0, ttcCents - montantCents) : 0;
  if (especes && !especesCents) return { erreur: 'Rien ne reste à régler à la livraison : décochez « Espèces à la livraison ».' };
  if (especesCents > PLAFOND_ESPECES_CENTS) return { erreur: `En espèces, la loi limite le paiement à ${euros(PLAFOND_ESPECES_CENTS)}. Il resterait ${euros(especesCents)} à la livraison : demandez un acompte plus élevé par carte ou virement.` };
  const cautionCents = especes ? Math.max(0, Math.round(+b.cautionCents || 0)) : 0;
  return { carte, virement, especes, montantCents, especesCents, cautionCents };
}

const listeMoyens = p => ['carte', 'virement', 'especes'].filter(k => p[k]).map(k => NOMS[k]);

/* bloc de paiement (page du devis et e-mail) ; style « mail » = styles en ligne */
/* bouton carte : Stripe Checkout (montant rempli) ou lien libre complété ; dans un e-mail, adresse complète du site */
function lienCarte(base, d, email, mail) {
  const l = PC.lien({ base, type: 'devis', token: d.token, ref: d.numero, email });
  return l.startsWith('/') && mail ? PC.site() + l : l;
}
function blocHtml(p, d, R, { mail = false, email = '' } = {}) {
  if (!p) return '';
  const dispo = moyensDispo(d, R), V = dispo.virement;
  const S = mail ? {
    box: 'style="border:2px solid #b8913a;border-radius:10px;padding:16px 18px;margin:16px 0;background:#fbf8f1"',
    h: 'style="margin:0 0 8px;font-size:17px;color:#1d3b2f"', btn: 'style="background:#b8913a;color:#fff;padding:12px 20px;text-decoration:none;border-radius:4px;display:inline-block;font-weight:700"',
    vir: 'style="background:#fff;border:1px solid #e7e1d3;border-radius:8px;padding:10px 12px;margin:10px 0;font-size:14px;line-height:1.6"',
    esp: 'style="background:#fff4e5;border:1px solid #e3a04a;border-radius:8px;padding:10px 12px;margin:10px 0"', warn: 'style="color:#9a3412;font-weight:700;margin:6px 0 0"',
  } : { box: 'class="pay-box"', h: 'class="pay-h"', btn: 'class="btn btn-or"', vir: 'class="virement"', esp: 'class="pay-esp"', warn: 'class="pay-warn"' };
  const total = p.especesCents && !p.montantCents;
  const parts = [];
  if (p.montantCents) {
    parts.push(`<p ${S.h}><b>${p.montantCents >= (p.ttcCents || Infinity) ? 'Règlement de la totalité' : 'Acompte à régler'} : ${euros(p.montantCents)}</b></p><p>Pour confirmer votre commande, ${p.carte && p.virement ? 'réglez par carte ou par virement' : p.carte ? 'réglez par carte' : 'réglez par virement'}${d.statut !== 'accepte' && !mail ? ', puis signez le devis ci-dessous' : ''}.</p>`);
    if (p.carte && dispo.carte) parts.push(`${mail ? '' : PC.rappelMontant(p.montantCents)}<p><a ${S.btn} href="${esc(lienCarte(dispo.carte, d, email, mail))}" rel="noopener">💳 Payer ${euros(p.montantCents)} par carte</a></p>${mail ? PC.rappelMontant(p.montantCents, { mail: true }) : ''}`);
    if (p.virement && V) parts.push(`<div ${S.vir}><p style="margin:0 0 4px"><b>${p.carte ? 'Ou par virement' : 'Par virement bancaire'}</b></p>Titulaire : <b>${esc(V.titulaire)}</b><br>${V.banque ? `Banque : ${esc(V.banque)}<br>` : ''}IBAN : <b style="font-family:monospace">${esc(V.iban)}</b>${V.bic ? `<br>BIC : <b style="font-family:monospace">${esc(V.bic)}</b>` : ''}<br>Montant : <b>${euros(p.montantCents)}</b><br>Référence à indiquer : <b>${esc(d.numero || '')}</b></div>`);
  }
  if (p.especes && p.especesCents) parts.push(`<div ${S.esp}><p style="margin:0"><b>💵 ${total ? 'Paiement en espèces à la livraison' : 'Solde en espèces à la livraison'} : ${euros(p.especesCents)}</b></p><p style="margin:4px 0 0">${total ? 'Vous réglez la totalité' : 'Vous réglez le solde'} en espèces au livreur, à la remise de la commande. Merci de prévoir l’appoint.</p><p ${S.warn}>⚠ ${esc(PHRASE_ESPECES)}</p><p ${S.warn}>🔒 ${esc(phraseCaution(p))}</p></div>`);
  return `<div ${S.box}>${parts.join('')}</div>`;
}

function mail(cl = {}, d = {}, R = {}, p, { message = '', ttcCents = 0, lien = '' } = {}) {
  const prenom = esc(String(cl.nom || '').split(' ')[0]);
  const ev = d.evenement || {};
  const intro = message ? `<p>${esc(message).replace(/\n/g, '<br>')}</p>`
    : `<p>Suite à notre échange téléphonique, voici votre devis ${esc(d.numero || '')} pour votre ${esc(String(ev.type || 'événement').toLowerCase())}${ev.date ? ' du ' + esc(dateFr(ev.date)) : ''} : <b>${euros(ttcCents)} TTC</b>.</p>`;
  const html = `<div style="font-family:Arial,sans-serif;color:#1f2a24;line-height:1.5"><p>Bonjour ${prenom},</p>${intro}${blocHtml({ ...p, ttcCents }, d, R, { mail: true, email: cl.email })}<p><a href="${lien}" style="background:#1d3b2f;color:#fff;padding:12px 20px;text-decoration:none;border-radius:4px;display:inline-block">${d.statut === 'accepte' ? 'Voir mon devis' : 'Consulter et signer mon devis'}</a></p>${d.validiteJusquau && d.statut !== 'accepte' ? `<p>Il est valable jusqu’au ${esc(dateFr(d.validiteJusquau))}.</p>` : ''}<p>Merci pour votre confiance,<br>L’équipe Magnolia Traiteur<br>${esc(R.telephone || '')}</p></div>`;
  const V = moyensDispo(d, R).virement;
  const text = [`Bonjour,`, message || `Voici votre devis ${d.numero} : ${euros(ttcCents)} TTC.`,
    p.montantCents ? `À régler : ${euros(p.montantCents)} (${listeMoyens({ ...p, especes: false }).join(' ou ')}).` : '',
    p.carte ? 'Paiement par carte : ' + lienCarte(moyensDispo(d, R).carte, d, cl.email, true) : '',
    p.carte ? PC.texteMontant(p.montantCents) : '',
    p.virement && V ? `Virement : ${V.titulaire} · IBAN ${V.iban}${V.bic ? ' · BIC ' + V.bic : ''} · référence ${d.numero}` : '',
    p.especesCents ? `Espèces à la livraison : ${euros(p.especesCents)}. ${PHRASE_ESPECES} ${phraseCaution(p)}` : '', `Votre devis : ${lien}`].filter(Boolean).join('\n');
  const quoi = p.montantCents ? `Reglement de ${euros(p.montantCents)} par ${listeMoyens({ ...p, especes: false }).join(' ou ')}` : `Paiement de ${euros(p.especesCents)} en especes a la livraison`;
  const sms = `Magnolia Traiteur : comme convenu, votre devis ${d.numero} (${euros(ttcCents)} TTC). ${quoi}${p.montantCents && p.especesCents ? `, solde de ${euros(p.especesCents)} en especes a la livraison` : ''}${p.especesCents ? `. Caution par empreinte de carte bancaire${p.cautionCents ? ' de ' + euros(p.cautionCents) : ''} indispensable` : ''}. Devis et paiement : ${lien}`;
  return { sujet: `Votre devis Magnolia Traiteur ${d.numero} · règlement ${euros(p.montantCents || p.especesCents)}`, html, text, sms };
}

/* une ligne de résumé (historique client, écran du devis) */
function resume(p) {
  if (!p) return '';
  return [p.montantCents ? `${euros(p.montantCents)} par ${listeMoyens({ ...p, especes: false }).join(' ou ')}` : '', p.especesCents ? `${euros(p.especesCents)} en espèces à la livraison${p.cautionCents ? ' (caution par empreinte de carte ' + euros(p.cautionCents) + ')' : ' (caution par empreinte de carte)'}` : ''].filter(Boolean).join(' + ');
}

module.exports = { PLAFOND_ESPECES_CENTS, PHRASE_ESPECES, phraseCaution, moyensDispo, demande, blocHtml, mail, resume, listeMoyens };
