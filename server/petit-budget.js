'use strict';
/* Petit budget sur les portails de lieux (Jean-Luc, 2026-12-15) : « pour toutes les demandes qui arriveront de 1001 Salles ou d'ABC Salles
   pour la location d'un lieu avec un budget inférieur à 800 €, renvoyer un mail au client : le budget ne permet pas de louer un lieu de
   notre catalogue, on les invite à se tourner vers leur mairie ; toutefois on peut leur proposer toute la partie traiteur, avec le lien
   « Demander un devis » du site. » Pas de devis de lieu.
   Réglage dans Back-office › Boîte mail partagée (cadre « 💶 Petit budget ») : _boite/config.petitBudget = { actif, seuilEur, texte }.
   Mêmes interrupteurs que les devis de la boîte : « Réponse automatique de l'IA » et « Mode essai ». */

const PORTAILS = ['1001 salles', 'abc salles'];
const SEUIL_DEFAUT = 800;
const TEXTE_DEFAUT = 'Merci pour votre demande. Malheureusement, le budget que vous indiquez ne permet pas de louer l’un des lieux de notre catalogue. Nous vous invitons à vous rapprocher de votre mairie, qui propose souvent des salles à des tarifs adaptés.\n\nToutefois, nous pouvons vous proposer toute la partie traiteur, qui devrait normalement correspondre à votre budget. Pour nous faire votre demande, il vous suffit de cliquer sur « Demander un devis » ci-dessous.';

const conf = c => ({ actif: c?.actif !== false, seuilEur: +c?.seuilEur > 0 ? Math.round(+c.seuilEur) : SEUIL_DEFAUT, texte: String(c?.texte || '').trim() || TEXTE_DEFAUT });

/* la demande est-elle concernée ? portail 1001 Salles / ABC Salles, budget annoncé (> 0) et sous le seuil */
function concerne(an, c) {
  const k = conf(c), portail = String(an?.portail || '').trim().toLowerCase(), budget = Math.round(+an?.budget || 0);
  if (!k.actif || !PORTAILS.includes(portail) || !(budget > 0) || budget >= k.seuilEur) return null;
  return { budgetEur: budget, seuilEur: k.seuilEur, portail: an.portail, texte: k.texte };
}

/* budget écrit dans l'e-mail du portail, quand l'IA ne l'a pas repris : « Budget : 600 € », « budget de 750 euros », « Budget max. 1 200€ » */
function budgetDuTexte(texte) {
  const m = /budget[^0-9\n]{0,40}?(\d{1,3}(?:[\s  .]\d{3})*|\d+)(?:,\d{1,2})?\s*(?:€|euros?|eur\b)/i.exec(String(texte || ''));
  const n = m ? +m[1].replace(/[\s  .]/g, '') : 0;
  return n > 0 ? n : 0;
}

/* contenu de l'e-mail (dans le cadre Magnolia) : texte, puis bouton « Demander un devis » qui ouvre la fenêtre du site */
const esc = t => String(t ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const lien = site => String(site || '').replace(/\/$/, '') + '/#demander-un-devis';
function contenu({ prenom = '', texte, site }) {
  const paras = String(texte).split(/\n\s*\n/).map(p => p.trim()).filter(Boolean).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
  return `<p>Bonjour${prenom ? ' ' + esc(prenom) : ''},</p>${paras}<p><a href="${esc(lien(site))}" style="background:#1d3b2f;color:#fff;padding:12px 20px;text-decoration:none;border-radius:4px;display:inline-block">Demander un devis</a></p><p>À très bientôt,</p>`;
}
const texteBrut = ({ prenom = '', texte, site }) => `Bonjour${prenom ? ' ' + prenom : ''},\n\n${texte}\n\nDemander un devis : ${lien(site)}`;

const nomPortail = p => ({ '1001 salles': '1001 Salles', 'abc salles': 'ABC Salles' })[String(p || '').trim().toLowerCase()] || String(p || '');

module.exports = { budgetDuTexte, nomPortail, PORTAILS, SEUIL_DEFAUT, TEXTE_DEFAUT, conf, concerne, contenu, texteBrut, lien };
