'use strict';
/* « Le devis ne contient QUE ce que le client a demandé » (Jean-Luc, 2026-12-16 : D-2026-0055 couscous devenu repas complet,
   puis « plateau de fruits de mer » devenu « Cocktail Premium 15 pièces » parce que le TYPE d'événement était « Cocktail »).
   Garde-fou du serveur, indépendant de l'IA : une ligne n'entre dans le devis que si
   - c'est un produit que le client a choisi lui-même sur le site, ou
   - sa « demande » (les mots que l'IA cite) se trouve vraiment dans le message du client, ou
   - elle répond à une case cochée ET le produit est bien de la famille de cette case (plateau de fruits de mer → rubrique fruits de mer).
   Le type d'événement n'est JAMAIS un produit. Sans message, au plus UNE prestation par case. */
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’']/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();

/* famille de produits de chaque case de la fenêtre « Demander un devis » (views.ENVIES_CONSEIL), lue sur slug + rubrique + sous-rubrique + titre */
const FAMILLES = {
  'Cocktail (pièces salées et sucrées)': /cocktail|canape|pieces|mignardise/,
  'Buffet': /buffet/,
  'Antillais': /antill|creole|colombo|accras|boudin/,
  'Paëlla': /paella/,
  'Chinois': /chinois|canton|cantonais|imperial|jade/,
  'Libanais': /liban|mezze/,
  'Couscous': /couscous/,
  'Traiteur du monde': /saveurs du monde/,
  'Repas servi à table': /carte magnolia|servi a table|menu/,
  'Plateaux de fruits de mer': /grand large|fruits de mer|huitre|homard|tourteau|langoustine|crevette|bulot/,
  'Animations culinaires': /animation|bar a /,
  'Gâteau et desserts': /douceurs|gateau|dessert|patisserie|piece montee/,
  'Boissons et open bar': /boissons|open bar|champagne|vin|soft|jus|eau/,
  'Personnel de service': /personnel|serveur|maitre d hotel|barman/,
  'DJ et animation': /musique|dj|animateur/,
  'Lieu de réception': /lieu/,
};
/* mots qui ne disent rien du produit voulu */
const VIDES = new Set('bonjour bonsoir madame monsieur devis personne invite convive environ merci voudrais voudrions souhaite souhaitons souhaiterais aimerais aimerions serait possible besoin cordialement salutations faire avoir prix tarif tarifs demande demander evenement date soir midi matin livraison livrer adresse salle pour avec dans sans chez notre votre nous vous sommes etre plus moins bien tres cela merci quelque chose recevoir proposition propose proposer environ total budget organiser organise prevoir prevu'.split(' '));
const racine = m => m.replace(/(aux|x|s)$/, m.endsWith('aux') ? 'al' : '');
/* mots courts qui disent pourtant ce que veut le client (Marine Bessol 2026-12-21 : « et bien sûr un dj » perdu, « dj » n'a que 2 lettres) */
const COURTS = new Set(['dj']);
const mots = t => [...new Set(norm(t).split(' ').filter(m => COURTS.has(m) || (m.length >= 4 && !/^\d+$/.test(m))).map(m => COURTS.has(m) ? m : racine(m)).filter(m => COURTS.has(m) || (m.length >= 4 && !VIDES.has(m))))];
const motsProduit = t => new Set(mots(t));
const texteProduit = p => norm([p?.slug, p?.rubrique, p?.sous, p?.titre].join(' ').replace(/-/g, ' '));

function garder({ articles = [], sesMots = '', envies = [], lignes = [], bySlug = new Map() }) {
  const motsMsg = mots(sesMots), choisis = new Set((lignes || []).map(l => l.slug));
  const gardes = [], retires = [], parCase = new Map();
  for (const a of articles) {
    const tp = texteProduit(bySlug.get(a.slug));
    let ok = choisis.has(a.slug);
    /* un vrai mot du message (pas un mot de politesse, ni le type d'événement) se retrouve dans le nom du produit */
    if (!ok && motsMsg.some(m => motsProduit(tp).has(m))) ok = 'message';
    if (!ok) {
      /* une case cochée dont le produit est de la bonne famille (jamais le type d'événement) */
      const cas = envies.find(x => FAMILLES[x] && FAMILLES[x].test(tp) && !parCase.has(x));
      if (cas) { ok = 'case'; if (!sesMots.trim()) parCase.set(cas, a.slug); }
    }
    (ok ? gardes : retires).push(a);
  }
  return { gardes, retires };
}

module.exports = { garder, FAMILLES, norm };
