'use strict';
/* Petit budget sur les portails de lieux (Jean-Luc, 2026-12-15) : « pour toutes les demandes qui arriveront de 1001 Salles ou d'ABC Salles
   pour la location d'un lieu avec un budget inférieur à 800 €, renvoyer un mail au client : le budget ne permet pas de louer un lieu de
   notre catalogue, on les invite à se tourner vers leur mairie ; toutefois on peut leur proposer toute la partie traiteur, avec le lien
   « Demander un devis » du site. » Pas de devis du lieu demandé.
   2026-12-16 (Jean-Luc) : plus de « mairie » ; à titre indicatif, 2 devis de nos premiers prix (Péniche de Nicolas, Petite péniche de Sèvres)
   + toujours le bouton « Demander un devis » pour le traiteur, champagne offert s'il prend le traiteur chez nous.
   Réglage dans Back-office › Boîte mail partagée (cadre « 💶 Petit budget ») : _boite/config.petitBudget = { actif, seuilEur, texte }.
   Mêmes interrupteurs que les devis de la boîte : « Réponse automatique de l'IA » et « Mode essai ». */

const PORTAILS = ['1001 salles', 'abc salles'];
const SEUIL_DEFAUT = 800;
/* texte du 2026-12-16 (Jean-Luc) : plus de « mairie » ; 2 devis de nos premiers prix à titre indicatif + traiteur avec champagne offert */
const TEXTE_DEFAUT = 'Merci pour votre demande. Le budget que vous indiquez ne correspond malheureusement pas aux lieux que nous proposons dans notre catalogue.\n\nÀ titre indicatif, pour vous montrer nos premiers prix, nous vous joignons les devis de nos lieux les plus accessibles pour votre nombre d’invités.\n\nSi vous êtes intéressé, nous pouvons aussi vous proposer toute la partie traiteur : il vous suffit de compléter une demande de devis avec le bouton « Demander un devis » ci-dessous. Et si vous prenez le traiteur avec nous, nous vous offrons une bouteille de champagne !';
/* ancien texte « mairie » (2026-12-15), même enregistré dans les réglages : remplacé par le nouveau (Jean-Luc 2026-12-16) */
const ANCIEN = /mairie/i;
/* nos deux lieux « premiers prix », montrés à titre indicatif (Jean-Luc 2026-12-16) : par adresse de fiche, sinon par nom */
const PREMIERS_PRIX = [['la-peniche-de-nicolas', /p[ée]niche\s+de\s+nicolas/i], ['la-petite-peniche-de-sevres', /petite\s+p[ée]niche\s+de\s+s[èe]vres/i]];
/* invités au-delà de leur capacité (Jean-Luc 2026-12-16 : « si ce sont 60-70 personnes… ») : les lieux les moins chers qui peuvent
   accueillir ce nombre d'invités complètent la liste, toujours 2 lieux. prix(l) = prix TTC en centimes (lieu-remplace.js). */
function lieuxPremierPrix(lieux, { invites = 0, prix = () => 1 } = {}) {
  const L = (lieux || []).filter(l => l && l.statut !== 'masque' && !l.remplacePar && prix(l) > 0);
  const tient = l => !(+invites > 0) || !(+l.capacite > 0) || +l.capacite >= +invites;
  const out = PREMIERS_PRIX.map(([slug, re]) => L.find(l => l.slug === slug) || L.find(l => re.test(l.nom || ''))).filter(l => l && tient(l));
  for (const l of L.filter(l => tient(l) && +l.capacite > 0 && !out.includes(l)).sort((a, b) => prix(a) - prix(b))) { if (out.length >= 2) break; out.push(l); }
  return out.slice(0, 2);
}

const conf = c => ({ actif: c?.actif !== false, seuilEur: +c?.seuilEur > 0 ? Math.round(+c.seuilEur) : SEUIL_DEFAUT, texte: (t => t && !ANCIEN.test(t) ? t : TEXTE_DEFAUT)(String(c?.texte || '').trim()) });

/* la demande est-elle concernée ? portail 1001 Salles / ABC Salles, budget annoncé (> 0) et sous le seuil */
function concerne(an, c) {
  const k = conf(c), portail = String(an?.portail || '').trim().toLowerCase(), budget = Math.round(+an?.budget || 0);
  if (!k.actif || !PORTAILS.includes(portail) || !(budget > 0) || budget >= k.seuilEur) return null;
  return { budgetEur: budget, seuilEur: k.seuilEur, portail: an.portail, texte: k.texte };
}

/* budget écrit dans l'e-mail du portail, quand l'IA ne l'a pas repris : « Budget : 600 € », « budget de 750 euros », « Budget max. 1 200€ » */
function budgetDuTexte(texte) {
  const t = String(texte || ''), m = /budget[^0-9\n]{0,40}?(\d{1,3}(?:[\s  .]\d{3})*|\d+)(?:,\d{1,2})?\s*(?:€|euros?|eur\b)/i.exec(t);
  /* budget PAR PERSONNE (« Budget par personne : 45 € », « Budget : 45 € / pers. ») : ce n'est pas le budget total, on ne le compte pas
     (2026-12-16 : 45 € par personne lu comme 45 € en tout → e-mail « petit budget » au lieu du devis du lieu) */
  if (m && /par\s+(?:pers|invit|t[êe]te|convive)|\/\s*(?:pers|invit|t[êe]te|pax)|\bpp\b|\bpax\b/i.test(m[0] + t.slice(m.index + m[0].length, m.index + m[0].length + 25))) return 0;
  const n = m ? +m[1].replace(/[\s  .]/g, '') : 0;
  return n > 0 ? n : 0;
}

/* budget par personne écrit dans l'e-mail (« Budget : 45 € par personne ») : 45 ; sinon 0 */
function budgetParPers(texte) {
  const t = String(texte || ''), re = /budget[^0-9\n]{0,40}?(\d{1,4})(?:,\d{1,2})?\s*(?:€|euros?|eur\b)/gi;
  for (let m; (m = re.exec(t));) if (/par\s+(?:pers|invit|t[êe]te|convive)|\/\s*(?:pers|invit|t[êe]te|pax)|\bpp\b|\bpax\b/i.test(m[0] + t.slice(m.index + m[0].length, m.index + m[0].length + 25))) return +m[1];
  return 0;
}
/* budget total d'une demande : celui lu par l'IA, sauf si c'est en fait le budget PAR PERSONNE écrit dans l'e-mail (alors × invités) */
function budgetTotal(an, texte) {
  const ia = Math.round(+an?.budget || 0), pp = budgetParPers(texte), inv = +an?.evenement?.invites || +an?.invites || 0;
  if (pp && (!ia || ia === pp)) return inv ? pp * inv : 0;
  return ia > 0 ? ia : budgetDuTexte(texte);
}

/* contenu de l'e-mail (dans le cadre Magnolia) : texte, puis bouton « Demander un devis » qui ouvre la fenêtre du site */
const esc = t => String(t ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const lien = site => String(site || '').replace(/\/$/, '') + '/#demander-un-devis';
/* sans lieu « premier prix » trouvé, le paragraphe qui annonce les devis joints est retiré */
const SANS_DEVIS = /nous vous joignons|ci-joint|deux devis/i;
const bouton = (href, txt, fond = '#1d3b2f') => `<a href="${esc(href)}" style="background:${fond};color:#fff;padding:12px 20px;text-decoration:none;border-radius:4px;display:inline-block">${esc(txt)}</a>`;
/* devis = [{ titre, prix, lien }] : les devis indicatifs des lieux premiers prix, chacun avec son bouton, avant le bouton « Demander un devis » */
function contenu({ prenom = '', texte, site, devis = [] }) {
  const paras = String(texte).split(/\n\s*\n/).map(p => p.trim()).filter(Boolean).filter(p => devis.length || !SANS_DEVIS.test(p)).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`);
  const dv = devis.map(d => `<p style="margin:10px 0"><b>${esc(d.titre)}</b>${d.prix ? ' · ' + esc(d.prix) : ''}<br>${bouton(d.lien, 'Voir ce devis', '#a8741a')}</p>`).join('');
  /* les devis juste après le paragraphe qui les annonce (« premiers prix »), sinon après le premier paragraphe */
  const k = Math.max(0, paras.findIndex(p => /premiers? prix|devis/i.test(p) && !/demander un devis/i.test(p)));
  const corps = devis.length ? [...paras.slice(0, k + 1), dv, ...paras.slice(k + 1)].join('') : paras.join('');
  return `<p>Bonjour${prenom ? ' ' + esc(prenom) : ''},</p>${corps}<p>${bouton(lien(site), 'Demander un devis')}</p><p>À très bientôt,</p>`;
}
const texteBrut = ({ prenom = '', texte, site, devis = [] }) => `Bonjour${prenom ? ' ' + prenom : ''},\n\n${devis.length ? texte : String(texte).split(/\n\s*\n/).filter(p => !SANS_DEVIS.test(p)).join('\n\n')}\n\n${devis.map(d => `${d.titre}${d.prix ? ' (' + d.prix + ')' : ''} : ${d.lien}`).join('\n')}${devis.length ? '\n\n' : ''}Demander un devis : ${lien(site)}`;

const nomPortail = p => ({ '1001 salles': '1001 Salles', 'abc salles': 'ABC Salles' })[String(p || '').trim().toLowerCase()] || String(p || '');

module.exports = { budgetParPers, budgetTotal, lieuxPremierPrix, PREMIERS_PRIX, budgetDuTexte, nomPortail, PORTAILS, SEUIL_DEFAUT, TEXTE_DEFAUT, conf, concerne, contenu, texteBrut, lien };
