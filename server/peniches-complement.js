'use strict';
/* Petites péniches en complément (Jean-Luc, 2026-12-22) : « à chaque fois que tu auras une demande pour une péniche de moins de 50 personnes,
   et que la péniche de Nicolas n'est pas demandée, mets la péniche de Nicolas en complément. Ainsi que la péniche de Sèvres s'ils sont
   moins de 35. »
   Le client reçoit le devis de la péniche demandée ET, dans le même e-mail, le devis de location de ces petites péniches.
   Jamais proposées si elles sont déjà demandées (ou déjà sur le devis), masquées, indisponibles ou sans prix.
   Un devis en complément porte `complementaire: true` : pas de relance automatique à part, pas compté dans les montants en attente,
   et le refuser ne ferme pas l'opportunité. */
const { prixTtcCents } = require('./lieu-remplace');

const net = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const NICOLAS = { slug: 'la-peniche-de-nicolas', nom: /(peniche|loft flottant) de nicolas/, moinsDe: 50 };
const SEVRES = { slug: 'la-petite-peniche-de-sevres', nom: /petite peniche de sevres/, moinsDe: 35 };
const REGLES = [NICOLAS, SEVRES];

const TYPES = ['Péniche à quai', 'Bateau navigant'];
const estPeniche = l => !!l && (TYPES.includes(l.type) || /\bpeniche\b/.test(net(l.nom)));
const trouver = (lieux, r) => (lieux || []).find(l => l?.slug === r.slug) || (lieux || []).find(l => r.nom.test(net(l?.nom))) || null;
const libre = l => !!l && l.statut !== 'masque' && !l.remplacePar && prixTtcCents(l) > 0;

/* demandes = lieux demandés par le client et lieu du devis (le remplaçant d'un lieu fermé compte comme demandé) */
function choisir(lieux, demandes, invites) {
  const L = (demandes || []).filter(Boolean), n = +invites || 0;
  if (!(n > 0) || !L.some(estPeniche)) return [];
  const pris = new Set(L.map(l => l.slug));
  return REGLES.filter(r => n < r.moinsDe).map(r => trouver(lieux, r)).filter(l => libre(l) && !pris.has(l.slug) && !(+l.capacite > 0 && n > +l.capacite));
}

/* « je cherche une péniche » sans nom de bateau : pour moins de 50 personnes, le devis se fait avec celle de Nicolas */
/* message du site : le client CHERCHE une péniche. « Un buffet livré sur une péniche » ou « nous avons déjà réservé une péniche » = il a déjà
   son lieu : rien n'est ajouté (règle du 2026-12-16 : le devis ne contient que ce que le client demande). */
const CHERCHE = /\b(cherch\w*|recherch\w*|louer|location|privatis\w*|reserver|voudr\w*|souhait\w*|aimer\w*|veux|voulons|besoin|interess\w*|disponib\w*|devis (pour|de|sur))\b/;
const DEJA = /\bdeja\b|\b(notre|nos|ma|mon) (propre )?(peniche|bateau)\b|\b(livr\w*|traiteur|buffets?|plateaux?|cocktail)\b[^.!?\n]{0,40}\b(sur|dans|a bord)\b[^.!?\n]{0,15}\b(peniche|bateau)\b/;
const NON = /\b(pas|sauf|sans|ni|hors|eviter)\b[^.!?\n]{0,25}\bpeniches?\b/;
const cherche = texte => { const t = net(texte); return CHERCHE.test(t) && !DEJA.test(t) && !NON.test(t); };
const veutPeniche = texte => /\bpeniches?\b/.test(net(texte)) && cherche(texte);
const sansNom = nom => /^((une?|la|le|les|des|petite|petites|location|louer|d|de)\s+)*peniches?(\s+(a|sur)\s+(paris|quai|la seine))?$/.test(net(nom).replace(/[^a-z0-9]+/g, ' ').trim());
const parDefaut = (lieux, invites) => { const l = trouver(lieux, NICOLAS); return +invites > 0 && +invites < NICOLAS.moinsDe && libre(l) ? l : null; };

const titre = l => `Location du lieu « ${l.nom} » · en complément`;
const intro = (l, invites) => `Madame, Monsieur, en complément de votre demande, nous vous proposons aussi « ${l.nom} »${l.ville ? ', à ' + l.ville : ''}, bien adapté à ${invites} invités. Ce devis comprend la location du lieu ; il est indépendant de l’autre proposition : choisissez celle qui vous convient.`;
/* paragraphe ajouté à l'e-mail du devis demandé */
const phrase = L => `En complément, pour vous donner plus de choix, nous vous joignons aussi le devis de ${L.length > 1 ? 'deux petites péniches bien adaptées' : 'une petite péniche bien adaptée'} à votre nombre d’invités : ${L.map(x => `« ${x.nom} » (${x.ttc} TTC)`).join(' et ')}. Chaque devis est indépendant : il vous suffit de signer celui qui vous convient.`;

module.exports = { choisir, estPeniche, cherche, veutPeniche, sansNom, parDefaut, titre, intro, phrase, REGLES };
