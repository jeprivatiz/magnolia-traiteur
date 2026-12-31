'use strict';
/* Animateur sur les animations vendues au produit (Jean-Luc, 2026-12-08) : « Le client paye 3 € ou 6 € par crêpe, mais il n'a pas la
   personne nécessaire pour faire les crêpes. Il faut lui rajouter l'animateur, animatrice dans toutes les options où il n'est pas compris »,
   et « retirer personnel de service parce qu'ils en auront pas besoin. C'est animateur, animatrice uniquement ».
   - Sur chaque animation salée ou sucrée qui a un prix et dont le prix ne comprend pas la personne qui la tient : un bloc de
     propositions déjà coché avec la fiche Personnel de réception de l'animateur (39,90 € TTC/h, dès 4 h). Sur le site, le client y
     choisit le nombre de personnes et d'heures (propositions « à l'heure », public/js/site.js) ; la ligne du devis reste reliée à la fiche.
   - Pizza party → fiche Pizzaïolo ; barbecue et burgers → fiche Grilladin (le métier qui tient ces stands, même fonctionnement).
   - Option « Personnel de service » (regles.personnel) retirée de ces fiches, et du Buffet tout sucré (qui a déjà son animateur).
   - Jamais sur les animations où la personne est comprise (chef sushi, stand show avec assistante, sorbet avec hôtesse ou
     « une personne incluse ») ni sur les locations sans animation.
   Une seule fois (_migr/animateursAnimations1) ; ensuite tout se règle fiche par fiche dans le back-office. */

const ANIMATEUR = 'animateur-trice-animations-sucrees-et-salees';
const SPECIALISTES = {
  'pizzaiolo-a-domicile': 'pizzaiolo-personnel',
  'animation-barbecue': 'grilladin',
  'stand-a-burgers': 'grilladin',
};
/* la personne est comprise dans le prix, ou il n'y a pas d'animation (livré, location seule) */
const EXCLUS = new Set([
  'chef-sushi-a-domicile', 'stand-show-a-volonte-pieces-chaudes', 'stand-de-sorbet-coco-a-l-ancienne-avec-hotesse',
  'stand-de-sorbet-coco-sans-hotesse', 'sorbetiere-a-l-ancienne-location-seule', 'animation-sorbet-coco-antillais-1h30', 'bar-a-huitres',
  'buffet-tout-sucre',
  /* locations et bars sans animateur (Jean-Luc, 2026-12-08) */
  'animation-pop-corn', 'candy-bar-a-la-location', 'bar-a-saumon-fume', 'bar-a-foie-gras', 'bar-a-sucettes',
  'animation-bissap', /* hôtesse comprise (2026-12-12) */
  'stand-de-ice-rolls', /* animateur compris (2026-12-31) */
  'raclette-party', /* livrée, les invités se servent ; animateur proposé en option non coché (2026-12-15) */
]);
const RUBS = ['animations-salees', 'douceurs'];
const titreBloc = slug => slug === 'pizzaiolo-personnel' ? 'Le pizzaïolo de votre animation (à ajouter)'
  : slug === 'grilladin' ? 'Le grilladin de votre animation (à ajouter)' : 'L’animateur ou l’animatrice de votre animation (à ajouter)';
const texteDe = p => [p.titre, p.extrait, ...(p.description || []), ...(p.sousPhoto || []), ...(p.details || [])].filter(Boolean).join(' ');
/* « une personne incluse », « hôtesse comprise », « animateur inclus »… (mais pas « non compris ») */
const personneComprise = t => /(une personne|h[ôo]tesse|assistante|animat(eur|rice)|chef\w*|pizza[iï]olo|grilladin)\s+(inclus|compris)/i.test(t)
  && !/(non compris|pas compris|non inclus|en suppl[ée]ment)/i.test(t);

function estAnimation(p) {
  if (!p?.slug || p.statut === 'masque' || p.prixCents == null) return false;
  if (p.rubrique === 'animations-salees' || (p.autresRubriques || []).includes('animations-salees')) return true;
  const enDouceurs = p.rubrique === 'douceurs' || (p.autresRubriques || []).includes('douceurs');
  const rang = p.rubrique === 'douceurs' ? (p.rangement || p.rangements?.douceurs) : (p.rangements?.douceurs || '');
  return enDouceurs && (rang === 'animations' || /candy-bar/.test(p.slug));
}
/* fiche → slug de la personne à proposer, ou null (personne comprise / pas une animation) */
function personneAProposer(p) {
  if (!estAnimation(p) || EXCLUS.has(p.slug)) return null;
  if (personneComprise(texteDe(p))) return null;
  return SPECIALISTES[p.slug] || ANIMATEUR;
}

async function animateursAnimations(store) {
  if (await store.get('_migr/animateursAnimations1')) return false;
  const now = new Date().toISOString(), faits = [], sans = [];
  for (const d of await store.list('produits')) {
    const p = d.data; if (!p?.slug || !RUBS.some(r => p.rubrique === r || (p.autresRubriques || []).includes(r))) continue;
    const q = { ...p };
    let change = false;
    const qui = personneAProposer(p);
    if (qui && await store.get('produits/' + qui)) {
      if (!(q.propositions || []).some(b => (b.slugs || []).includes(qui))) { q.propositions = [{ titre: titreBloc(qui), slugs: [qui], coche: true }, ...(q.propositions || [])]; change = true; }
      faits.push(p.slug);
    } else if (estAnimation(p)) sans.push(p.slug);
    /* plus de « Personnel de service » sur les animations (et sur le Buffet tout sucré, qui propose déjà son animateur) */
    if ((qui || p.slug === 'buffet-tout-sucre') && q.regles?.personnel) { q.regles = { ...q.regles, personnel: null }; change = true; }
    if (change) await store.set('produits/' + d.id, { ...q, updatedAt: now });
  }
  await store.set('_migr/animateursAnimations1', { at: now, faits, sans });
  if (faits.length) console.log(`[demarrage] animateur proposé sur ${faits.length} animations ; sans (personne comprise) : ${sans.join(', ') || 'aucune'}`);
  return true;
}

module.exports = { animateursAnimations, personneAProposer, ANIMATEUR };

/* 2e passage (Jean-Luc, 2026-12-08 : « Tu as raison sur tout, fais les modifications ») :
   - pas d'animateur sur les locations (pop-corn, candy bar) ni sur les bars à saumon fumé et à foie gras ;
   - textes des fiches remis au vrai tarif : « Personnel à 34,90 € HT/heure » → animateur ou animatrice au prix TTC de sa fiche, 4 h minimum ;
     pizza party → prix TTC de la fiche Pizzaïolo ; locations : la phrase sur l'animateur est retirée. */
const eur = c => (c / 100).toFixed(2).replace('.', ',') + ' €';
const SANS_ANIMATEUR = ['animation-pop-corn', 'candy-bar-a-la-location', 'bar-a-saumon-fume', 'bar-a-foie-gras'];

const ANIM = 'Animateur ou animatrice';
function corrigeTexte(t, slug, prix, minH, pizza) {
  if (typeof t !== 'string' || !t) return t;
  let s = t;
  if (slug === 'animation-pop-corn') s = s.replace(/Animateur à 34,90 € HT\/heure, minimum \d+ heures, et livraison/g, 'Livraison');
  else if (slug === 'candy-bar-a-la-location') s = s.replace(/Animateur et livraison en supplément/g, 'Livraison en supplément');
  else if (slug === 'pizzaiolo-a-domicile' && pizza) s = s.replace(/(\d+ pizza[iï]olo pour \d+ personnes), \d+,\d+ € TTC\/heure/g, `$1, ${eur(pizza.prixCents)} TTC/heure, ${Math.max(1, +pizza.min || 4)} heures minimum`);
  else if (prix) {
    s = s.replace(/Non compris : personnel de service à 34,90/g, 'Non compris : animateur ou animatrice à 34,90')
      .replace(/Personnel en supplément : 34,90/g, `${ANIM} en supplément : 34,90`)
      .replace(/Personnel à 34,90/g, `${ANIM} à 34,90`)
      .replace(/Animateur( pour \d+ personnes)?( :| à) 34,90/g, `${ANIM}$1$2 34,90`)
      .replace(/34,90 € HT\/heure, minimum \d+ heures/g, `${eur(prix)} TTC/heure, minimum ${minH} heures`)
      .replace(/34,90 € HT\/heure(?=, minimum \d+ h \d+)/g, `${eur(prix)} TTC/heure`)
      .replace(/34,90 € HT\/heure/g, `${eur(prix)} TTC/heure (${minH} heures minimum)`);
  }
  return s;
}
async function animateursAnimations2(store) {
  if (await store.get('_migr/animateursAnimations2')) return false;
  const now = new Date().toISOString(), a = await store.get('produits/' + ANIMATEUR), pizza = await store.get('produits/pizzaiolo-personnel');
  const prix = a?.prixCents || null, minH = Math.max(4, +a?.min || 4), faits = [];
  for (const d of await store.list('produits')) {
    const p = d.data; if (!p?.slug || !RUBS.some(r => p.rubrique === r || (p.autresRubriques || []).includes(r))) continue;
    const q = { ...p };
    if (SANS_ANIMATEUR.includes(p.slug)) q.propositions = (p.propositions || []).filter(b => !(b.slugs || []).includes(ANIMATEUR));
    const f = t => corrigeTexte(t, p.slug, prix, minH, pizza);
    for (const k of ['extrait', 'seoDescription', 'prixTexte']) if (typeof q[k] === 'string') q[k] = f(q[k]);
    for (const k of ['description', 'sousPhoto', 'details']) if (Array.isArray(q[k])) q[k] = q[k].map(f);
    if (JSON.stringify(q) !== JSON.stringify(p)) { await store.set('produits/' + d.id, { ...q, updatedAt: now }); faits.push(p.slug); }
  }
  await store.set('_migr/animateursAnimations2', { at: now, faits });
  if (faits.length) console.log(`[demarrage] animateurs des animations, 2e passage : ${faits.join(', ')}`);
  return true;
}
module.exports.animateursAnimations2 = animateursAnimations2;
module.exports.corrigeTexte = corrigeTexte;
