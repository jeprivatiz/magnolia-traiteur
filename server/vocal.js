'use strict';
/*
 * Assistant vocal de démonstration (Jean-Luc, 2026-12-03) : sur le site, un micro 🎤 que seul Jean-Luc voit
 * (code secret tapé une fois sur l'appareil, ou session back-office). Il parle naturellement
 * (« montre les végétariens », « ajoute 4 Maharani », « ouvre le panier ») ; l'IA traduit la phrase en actions
 * simples que le navigateur exécute (public/js/vocal.js). Jamais de paiement à la voix : on s'arrête au récapitulatif.
 * Le serveur revérifie tout : plateau existant et visible, quantité entre 1 et 200, filtres connus.
 */
const { titreTexte } = require('./util');

const FILTRES = { chaud: 'À réchauffer', froid: 'Prêt à déguster', halal: 'Halal', casher: 'Casher', vege: 'Végétarien', vegan: 'Végan', coffret: 'Coffrets à partager', plateau: 'Plateaux à partager' };
const CIBLES = ['haut', 'plateaux', 'coffrets', 'zone', 'avis', 'questions', 'accueil', 'page-plateaux'];
const euro = c => (c / 100).toFixed(2).replace('.', ',') + ' €';

/* code par défaut : 4 chiffres tirés au hasard au premier démarrage (le dépôt est public : pas de code écrit en dur) */
const nouveauCode = () => String(1000 + require('crypto').randomInt(9000));
const codeValide = v => /^\d{4,8}$/.test(String(v || ''));

/* plateaux et coffrets de la page Plateaux repas, avec ce qu'il faut pour les ajouter au panier sans passer par la fiche */
function plateauxVocal(c) {
  const FM = require('./plateaux-froids-monde'), CMDP = require('./commande-plateaux');
  const rubNom = slug => (c.rubriques.find(r => r.slug === slug) || {}).nom || slug;
  const vis = p => p && p.statut !== 'masque' && !p.bientot;
  const out = [];
  for (const p of (c.byRub.get('plateaux-repas') || []).filter(vis)) {
    out.push({ p, href: '/plateaux-repas/' + p.slug, coffret: false, temp: FM.temperatureDe(p), halal: !!FM.halalDe(p), vege: !!FM.vegeDe(p), vegan: !!FM.veganDe(p), casher: !!FM.casherDe(p) });
  }
  for (const p of (c.byRub.get('coffrets-plateaux') || []).filter(vis)) {
    const avec = CMDP.coffretAvecPlateaux(p);
    const partage = /coffret/i.test(p.unite || '') || (!/plateau/i.test(p.unite || '') && /^coffret/i.test(titreTexte(p.titre || ''))) ? 'coffret' : 'plateau';
    out.push({ p, href: avec ? '/plateaux-repas/' + p.slug : `/${p.rubrique}/${p.slug}`, coffret: true, partage, avec, vege: p.regime === 'vegetarien' || p.regime === 'vegan', vegan: p.regime === 'vegan' });
  }
  return out.map(x => {
    const p = x.p, choix = (p.groupes || []).filter(g => !g.compris && !g.facultatif && (g.options || []).length > 1);
    return { ...x, slug: p.slug, nom: titreTexte(p.titre || ''), choix: choix.map(g => g.titre || 'choix'),
      ligne: { slug: p.slug, titre: p.titre, photo: p.photos?.[0]?.src || p.video?.poster || '', rubrique: rubNom(p.rubrique), unite: p.unite, min: p.min || 1,
        minCmd: p.minCommandeCents || (x.avec ? CMDP.MIN_CMD_COFFRETS : 0), minSpe: p.minCommandeSpeCents || 0, speNom: p.minCommandeSpeCents ? (p.minCommandeSpeNom || '') : '',
        ...(x.avec ? { avecPlateaux: true } : {}), prixCents: p.prixCents } };
  });
}

function prompt({ phrase, page, panier, liste }) {
  const L = liste.map(x => [x.slug, x.nom, x.coffret ? (x.partage === 'coffret' ? 'coffret à partager' : 'plateau à partager') : 'plateau repas individuel',
    x.p.prixCents == null ? '' : euro(x.p.prixCents) + ' / ' + (x.p.unite || 'unité'),
    x.temp === 'chaud' ? 'à réchauffer' : x.temp === 'froid' ? 'prêt à déguster' : '', x.halal ? 'halal' : '', x.vegan ? 'végan' : x.vege ? 'végétarien' : '', x.casher ? 'casher' : '',
    x.choix.length ? 'à composer sur sa fiche (' + x.choix.join(', ') + ')' : ''].filter(Boolean).join(' | ')).join('\n');
  return `Tu pilotes à la voix le site de Magnolia Traiteur (page « Plateaux repas » : plateaux repas individuels livrés au bureau ou à domicile, et coffrets / plateaux à partager). Le patron fait une démonstration devant des clients : il parle naturellement en français et tu traduis sa phrase en actions sur le site.
Réponds UNIQUEMENT avec un objet JSON, sans texte autour :
{"actions":[...],"reponse":"phrase courte en français, au vouvoiement, lue à voix haute (12 mots max, pas d'emoji)"}

Actions possibles (dans l'ordre où elles doivent s'exécuter) :
- {"type":"filtrer","filtres":[...]} : allume les bulles de filtre de la page Plateaux repas. Valeurs : ${Object.entries(FILTRES).map(([k, v]) => `"${k}" (${v})`).join(', ')}. "chaud" et "froid" s'excluent ; "coffret" ou "plateau" s'utilisent seuls. Liste vide = tous les plateaux.
- {"type":"montrer","slugs":[...]} : n'affiche que ces plateaux (ex. une spécialité : « montre les plateaux indiens », « les plateaux à moins de 25 € »). Liste vide = tout réafficher.
- {"type":"ouvrir","slug":"..."} : ouvre la fiche d'un plateau.
- {"type":"ajouter","slug":"...","qte":nombre} : ajoute ce plateau au panier (« ajoute 4 Maharani »). Sans nombre dit : 1.
- {"type":"retirer","slug":"..."} : enlève ce plateau du panier. {"type":"vider"} : vide le panier.
- {"type":"panier"} : ouvre le panier (« Ma sélection »).
- {"type":"commander"} : ouvre le panier sur le formulaire de commande (« passe commande », « je valide »). On ne paie JAMAIS à la voix : le client finit lui-même.
- {"type":"aller","cible":"..."} : va à une partie de la page. Cibles : "haut", "plateaux" (la liste des plateaux), "coffrets", "zone" (zones de livraison), "avis", "questions", "accueil" (page d'accueil du site), "page-plateaux" (revenir à la page Plateaux repas).
Si l'on n'est pas sur la page Plateaux repas (ex. sur l'accueil) et que la phrase parle simplement de plateaux repas (« plateaux repas », « montre-moi les plateaux »), utilise {"type":"aller","cible":"page-plateaux"}.
Si la phrase ne demande rien de faisable, actions vide et une réponse qui explique gentiment ce que vous savez faire.
Reconnais les noms même mal entendus par la dictée (ex. « marahani », « maharajah » → Maharani ; « porto fino » → Portofino ; « case créole » ; « madinina »). « Les plateaux à domicile » ou « tous les plateaux » : filtrer avec une liste vide puis aller à "plateaux".

Page actuelle : ${page || '/'}
Panier actuel : ${panier.length ? panier.map(l => `${l.qte} × ${l.slug}`).join(', ') : 'vide'}

Plateaux disponibles (identifiant | nom | type | prix TTC | particularités) :
${L}

Phrase dite : """${String(phrase).slice(0, 500)}"""`;
}

/* ne garde que des actions sûres et connues ; un plateau « à composer » ne s'ajoute pas tout seul : on ouvre sa fiche */
function nettoyer(rep, liste) {
  const par = new Map(liste.map(x => [x.slug, x]));
  const actions = [];
  let note = '';
  for (const a of (Array.isArray(rep?.actions) ? rep.actions : []).slice(0, 12)) {
    const t = String(a?.type || '');
    if (t === 'filtrer') actions.push({ type: t, filtres: [...new Set((Array.isArray(a.filtres) ? a.filtres : []).map(String).filter(f => FILTRES[f]))] });
    else if (t === 'montrer') actions.push({ type: t, slugs: (Array.isArray(a.slugs) ? a.slugs : []).map(String).filter(s => par.has(s)).slice(0, 60) });
    else if (t === 'ouvrir' && par.has(a.slug)) actions.push({ type: t, href: par.get(a.slug).href, nom: par.get(a.slug).nom });
    else if (t === 'ajouter' && par.has(a.slug)) {
      const x = par.get(a.slug), qte = Math.min(200, Math.max(1, Math.round(+a.qte || 1)));
      if (x.choix.length) { actions.push({ type: 'ouvrir', href: x.href, nom: x.nom }); note = `Le ${x.nom} se compose sur sa fiche : choisissez ${x.choix.map(c => c.toLowerCase().replace(/^votre /, 'votre ')).join(', ')}.`; }
      else actions.push({ type: t, qte, nom: x.nom, ligne: { ...x.ligne, qte } });
    } else if (t === 'retirer' && par.has(a.slug)) actions.push({ type: t, slug: a.slug, nom: par.get(a.slug).nom });
    else if (t === 'vider' || t === 'panier' || t === 'commander') actions.push({ type: t });
    else if (t === 'aller' && CIBLES.includes(a.cible)) actions.push({ type: t, cible: a.cible });
  }
  const reponse = String(rep?.reponse || '').replace(/[<>]/g, '').trim().slice(0, 240);
  return { actions, reponse: note || reponse || (actions.length ? 'C’est fait.' : 'Je n’ai pas compris. Essayez : « ajoute 4 plateaux Maharani ».') };
}

module.exports = { FILTRES, nouveauCode, codeValide, plateauxVocal, prompt, nettoyer };
