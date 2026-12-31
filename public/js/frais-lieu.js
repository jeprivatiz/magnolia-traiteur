/* Nettoyage et régisseur des lieux (Jean-Luc, 2026-12-31) : « sur tous les devis de clients qui demandent un lieu, si le nettoyage et le
   régisseur ne sont pas compris dans la définition du lieu, rajouter 120 € TTC de nettoyage et un régisseur, forfait 220 € TTC, pour chaque lieu ».
   - compris ou non : choix de la fiche du lieu (nettoyageInclus / regisseurInclus = 'oui' | 'non'), sinon lu dans sa description et ses équipements ;
     une fiche qui n'en parle pas = pas compris ;
   - ajoutés UNE fois par lieu (devis.fraisLieux = { slug: true }) : une ligne retirée ou changée à la main par l'équipe ne revient pas ;
   - le lieu est retiré du devis : ses frais partent avec lui ;
   - un régisseur ou un nettoyage déjà sur le devis (à l'heure, ligne libre) compte pour un lieu : jamais en double.
   Fichier partagé : serveur (à l'enregistrement d'un devis en préparation) et écran Devis (window.MGFraisLieu). */
(function (root, f) { const m = f(); if (typeof module === 'object' && module.exports) module.exports = m; else root.MGFraisLieu = m; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const NETTOYAGE = 12000, REGISSEUR = 22000;
  const PRESENCE = 'Présent 1 heure avant votre arrivée et jusqu’au départ du dernier invité';
  const TEXTE_REGISSEUR = 'Forfait de 7 heures de prestation. Votre interlocuteur unique du début à la fin. Il arrive 1 heure avant vous et repart après le dernier invité. Il répond à toutes vos questions et trouve une solution au moindre imprévu. Ni serveur ni vigile : il veille au bon déroulement de votre événement, pour que vous en profitiez pleinement.';
  const net = t => String(t || '').replace(/\*\*/g, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const MOT = { nettoyage: /\b(nettoyage|menage)\b/, regisseur: /\bregisseurs?\b/ };
  const CHAMP = { nettoyage: 'nettoyageInclus', regisseur: 'regisseurInclus' };
  const NON = /\b(non (compris|inclus)e?s?|(pas|ni) (compris|inclus)e?s?|en (sus|supplement|plus|option)|hors|sans|a (prevoir|ajouter)|a (la|votre) charge|payants?|factures?|supplementaires?)\b/;
  const OUI = /\b(compris|comprise?s?|comprend|comprennent|inclus|incluse?s?|incluent|inclut|offerte?s?|fournie?s?)\b/;

  /* compris dans le lieu ? (type = 'nettoyage' | 'regisseur') */
  function compris(lieu, type) {
    const v = lieu && lieu[CHAMP[type]];
    if (v === 'oui') return true;
    if (v === 'non') return false;
    const desc = Array.isArray(lieu?.description) ? lieu.description.join('\n') : String(lieu?.description || '');
    if (desc.split(/[.!?;\n]+/).map(net).some(p => MOT[type].test(p) && OUI.test(p) && !NON.test(p))) return true;
    return (lieu?.equipements || []).map(net).some(p => MOT[type].test(p) && !NON.test(p)); /* un équipement cité est fourni avec le lieu */
  }

  /* lieu loué par une ligne : « lieu-<slug> », ou ligne libre qui commence par son nom (« Privatisation · La Péniche Aurora ») */
  const sansArt = n => n.replace(/^(le|la|les|l) /, '');
  function lieuDe(l, lieux) {
    if (!l || l.type === 'titre' || l.fraisLieu) return null;
    const m = /^lieu-(.+)$/.exec(String(l.produit || ''));
    if (m) return (lieux || []).find(x => x && x.slug === m[1]) || null;
    if (l.produit || l.personnel || l.livraison || l.supplement || l.cadeau || l.produitTl || !(+l.puCents > 0)) return null;
    const t = sansArt(net(l.designation).replace(/^(privatisation|location|tarif)( (seule?|sans traiteur))?( (de|du|d|des))?( (lieu|salle|espace))? ?/, ''));
    return (lieux || []).filter(x => x && sansArt(net(x.nom)).length >= 6 && (t + ' ').startsWith(sansArt(net(x.nom)) + ' ')).sort((a, b) => b.nom.length - a.nom.length)[0] || null;
  }
  const aVoir = lignes => (lignes || []).some(l => l && l.type !== 'titre' && (l.fraisLieu || /^lieu-/.test(String(l.produit || '')) || (!l.produit && +l.puCents > 0)));

  const cents = (v, def) => (v == null || v === '' || !(+v >= 0) ? def : Math.round(+v));
  const tarif = (T, type) => ({ puCents: cents(T?.fraisLieu?.[type + 'Cents'], type === 'nettoyage' ? NETTOYAGE : REGISSEUR), coutCents: cents(T?.fraisLieu?.[type + 'CoutCents'], null), tva: 20 });
  const ligne = (type, lieu, T) => type === 'nettoyage'
    ? { designation: 'Frais de nettoyage · ' + lieu.nom, detail: 'Remise en état du lieu après votre événement', qte: 1, unite: 'forfait', ...tarif(T, type), section: 'lieu', fraisLieu: lieu.slug, fraisType: type }
    : { designation: 'Régisseur · ' + lieu.nom, detail: TEXTE_REGISSEUR, qte: 1, unite: 'forfait', ...tarif(T, type), personnel: true, fraisLieu: lieu.slug, fraisType: type };

  /* { lignes, faits } : mêmes objets si rien ne change. ajouter = false : retire seulement les frais d'un lieu parti (devis déjà envoyé) */
  function poser(lignes, { lieux = [], faits = {}, tarifs = {}, ajouter = true } = {}) {
    const L = lignes || [], vus = new Map();
    for (const l of L) { const x = lieuDe(l, lieux); if (x && !vus.has(x.slug)) vus.set(x.slug, x); }
    const presents = new Set([...vus.keys(), ...L.map(l => /^lieu-(.+)$/.exec(String(l?.produit || ''))?.[1]).filter(Boolean)]);
    let out = L.filter(l => !l?.fraisLieu || presents.has(l.fraisLieu));
    const f = Object.fromEntries(Object.entries(faits || {}).filter(([k]) => presents.has(k)));
    if (ajouter) {
      /* lignes déjà posées par l'équipe ou le client : chacune vaut pour un lieu */
      const deja = Object.fromEntries(Object.keys(MOT).map(t => [t, out.filter(l => l && l.type !== 'titre' && !l.fraisLieu && !lieuDe(l, lieux) && MOT[t].test(net(l.designation))).length]));
      for (const [slug, lieu] of vus) {
        if (f[slug]) continue;
        const neuves = [];
        for (const t of ['nettoyage', 'regisseur']) {
          if (compris(lieu, t) || out.some(l => l?.fraisLieu === slug && l.fraisType === t)) continue;
          if (deja[t] > 0) { deja[t]--; continue; }
          neuves.push(ligne(t, lieu, tarifs));
        }
        f[slug] = true;
        let i = out.findIndex(l => lieuDe(l, lieux)?.slug === slug) + 1;
        while (out[i]?.supplement) i++;
        out = [...out.slice(0, i), ...neuves, ...out.slice(i)];
      }
    }
    const pareil = out.length === L.length && out.every((l, i) => l === L[i]);
    return { lignes: pareil ? lignes : out, faits: JSON.stringify(f) === JSON.stringify(faits || {}) ? faits : f };
  }
  const estRegisseur = l => !!(l && l.fraisLieu && l.fraisType === 'regisseur');
  return { poser, compris, lieuDe, aVoir, tarif, estRegisseur, NETTOYAGE, REGISSEUR, PRESENCE, TEXTE_REGISSEUR };
});
