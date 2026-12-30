/* Frais de livraison par paliers (Jean-Luc, 2026-11-25) : le prix du km aller-retour dépend du total TTC de la commande.
   Depuis le 2026-12-30 (Jean-Luc) : moins de 1 000 € : 1,20 € · de 1 000 à 3 000 € : 1 € · plus de 3 000 à 6 000 € : 0,50 € · plus de 6 000 € : 0,20 €.
   Plus de livraison offerte automatiquement (l'équipe peut toujours l'offrir sur un devis).
   Fichier partagé : utilisé par le serveur (require) et par le site / le back-office (window.MGLivr). Modifiable dans Réglages > Tarifs communs. */
(function (root, f) { const m = f(); if (typeof module === 'object' && module.exports) module.exports = m; else root.MGLivr = m; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  /* jusquaCents = borne haute INCLUSE du total de commande TTC (null = au-delà, dernier palier) ; kmCents = prix du km aller-retour TTC */
  const DEFAUT = [
    { jusquaCents: 99999, kmCents: 120 }, /* 999,99 € : à 1 000 € pile, palier suivant */
    { jusquaCents: 300000, kmCents: 100 },
    { jusquaCents: 600000, kmCents: 50 },
    { jusquaCents: null, kmCents: 20 },
  ];
  const nb = v => (v === null || v === undefined || v === '' ? null : Math.max(0, Math.round(+v) || 0));
  function paliers(T) {
    const src = Array.isArray(T && T.livraisonPaliers) && T.livraisonPaliers.length ? T.livraisonPaliers : DEFAUT;
    const p = src.map(x => ({ jusquaCents: nb(x.jusquaCents), kmCents: nb(x.kmCents) || 0 }));
    const fixes = p.filter(x => x.jusquaCents != null).sort((a, b) => a.jusquaCents - b.jusquaCents);
    const dernier = p.find(x => x.jusquaCents == null) || { jusquaCents: null, kmCents: fixes.length ? fixes[fixes.length - 1].kmCents : 100 };
    return [...fixes, dernier];
  }
  function indice(T, totalCents) { const p = paliers(T), t = Math.max(0, +totalCents || 0); const i = p.findIndex(x => x.jusquaCents == null || t <= x.jusquaCents); return i < 0 ? p.length - 1 : i; }
  /* prix du km aller-retour TTC pour ce total de commande */
  function kmCents(T, totalCents) { return paliers(T)[indice(T, totalCents)].kmCents; }
  /* frais de livraison TTC : km × prix du km du palier */
  function frais(T, totalCents, km) { return Math.max(0, Math.round(+km || 0)) * kmCents(T, totalCents); }
  /* montant à partir duquel la livraison est offerte (null = jamais) */
  function offerteDes(T) { const p = paliers(T); const i = p.findIndex(x => x.kmCents === 0); return i < 0 ? null : i === 0 ? 0 : p[i - 1].jusquaCents; }
  /* palier suivant (moins cher) : { manqueCents, seuilCents (à dépasser), actuelCents, suivantCents } ou null au dernier palier / déjà offert */
  function suivant(T, totalCents) {
    const p = paliers(T), i = indice(T, totalCents), t = Math.max(0, +totalCents || 0);
    if (p[i].kmCents === 0) return null;
    for (let j = i + 1; j < p.length; j++) if (p[j].kmCents < p[i].kmCents) {
      const seuil = p[j - 1].jusquaCents;
      return { manqueCents: Math.max(1, seuil - t), seuilCents: seuil, actuelCents: p[i].kmCents, suivantCents: p[j].kmCents };
    }
    return null;
  }
  const eur = c => (c / 100).toLocaleString('fr-FR', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 }).replace(/ /g, ' ') + ' €';
  /* lignes lisibles : « Moins de 1 000 € », « De 1 000 à 3 000 € », « De 3 001 à 6 000 € », « Plus de 6 000 € ».
     Une borne en ,99 (999,99 €) se lit « moins de 1 000 € » */
  const strict = c => c != null && c % 100 === 99;
  const jusqua = c => (strict(c) ? `en dessous de ${eur(c + 1)}` : `jusqu’à ${eur(c)}`);
  function tranches(T) {
    const p = paliers(T);
    return p.map((x, i) => {
      const de = i === 0 ? 0 : p[i - 1].jusquaCents;
      const deTxt = i === 0 ? '0' : eur(strict(de) ? de + 1 : de + 100).replace(/\s€$/, '');
      const libelle = x.jusquaCents == null ? (strict(de) ? `À partir de ${eur(de + 1)}` : `Plus de ${eur(de)}`) : strict(x.jusquaCents) ? (i ? `De ${deTxt} à moins de ${eur(x.jusquaCents + 1)}` : `Moins de ${eur(x.jusquaCents + 1)}`) : `De ${deTxt} à ${eur(x.jusquaCents)}`;
      return { libelle, kmCents: x.kmCents, prix: x.kmCents === 0 ? 'Offerte' : `${eur(x.kmCents)} du km` };
    });
  }
  /* phrase d'encouragement, simple et sans parler du km (Jean-Luc, 2026-12-08) :
     « Plus que 1 497 € de commande pour une livraison offerte. » (montant arrondi à l'euro) */
  const eurRond = c => Math.max(1, Math.round(c / 100)).toLocaleString('fr-FR').replace(/\s/g, '\u00a0') + '\u00a0€';
  function message(T, totalCents) {
    const s = suivant(T, totalCents);
    if (!s) return kmCents(T, totalCents) === 0 ? 'La livraison vous est offerte.' : '';
    return s.suivantCents === 0
      ? `Plus que ${eurRond(s.manqueCents)} de commande pour une livraison offerte.`
      : `Plus que ${eurRond(s.manqueCents)} de commande pour des frais de livraison réduits.`;
  }
  /* livraison hors Île-de-France : nous consulter (Jean-Luc, 2026-11-25) */
  const IDF = ['75', '77', '78', '91', '92', '93', '94', '95'];
  function horsZone(cp) { const c = String(cp || '').replace(/\D/g, ''); return c.length === 5 && !IDF.includes(c.slice(0, 2)); }
  /* coût réel du km pour Magnolia (livreur + véhicule), compté dans la marge des devis : 1 € TTC par défaut */
  function coutKmCents(T) { const v = T && T.livraisonCoutKmCents; return v == null || v === '' || isNaN(+v) ? 100 : Math.max(0, Math.round(+v)); }
  /* Plateaux repas (Jean-Luc, 2026-11-30) : livraison OFFERTE dans un rayon de 8 km autour du laboratoire (Villebon-sur-Yvette),
     dès le minimum de commande ; au-delà, frais habituels par paliers. Le km envoyé est l'aller-retour estimé (vol d'oiseau × 1,3 × 2),
     donc 8 km à vol d'oiseau ≈ 21 km aller-retour. */
  const ZONE_PLATEAUX = { rayonKm: 8, kmAR: Math.round(8 * 1.3 * 2) };
  function plateauxOfferts(km) { const k = +km || 0; return k > 0 && k <= ZONE_PLATEAUX.kmAR; }
  /* Plateaux repas : frais FIXES par zone autour du laboratoire (Jean-Luc, 2026-12-03), à vol d'oiseau :
     jusqu'à 8 km offerte (dès le minimum de commande) · de 8 à 15 km 15 € TTC, offerte dès 250 € ·
     de 15 à 25 km 29 € TTC, offerte dès 600 € (Jean-Luc 2026-12-08, avant 400 €) · au-delà de 25 km : sur devis (pas de commande directe). */
  const ZONES_PLATEAUX = [
    { jusquaKm: 8, fraisCents: 0, offerteDesCents: 0, minCents: 0 },
    { jusquaKm: 15, fraisCents: 1500, offerteDesCents: 25000, minCents: 0 },
    { jusquaKm: 25, fraisCents: 2900, offerteDesCents: 60000, minCents: 0 } /* minimum 100 € comme partout pour le démarrage (Jean-Luc, 2026-12-03) */,
  ];
  /* km aller-retour estimé (vol d'oiseau × 1,3 × 2) → zone ; -1 = au-delà de la dernière zone */
  function zonePlateaux(kmAR) {
    const k = +kmAR || 0; if (k <= 0) return null;
    const i = ZONES_PLATEAUX.findIndex(z => k <= Math.round(z.jusquaKm * 1.3 * 2));
    return i;
  }
  /* frais d'une commande de plateaux seuls : { zone, de, a, fraisCents, offerte, minCents, offerteDesCents, manqueOfferteCents, devis } ou null (pas de km) */
  function fraisPlateaux(kmAR, totalCents) {
    const i = zonePlateaux(kmAR); if (i == null) return null;
    if (i < 0) return { zone: -1, de: ZONES_PLATEAUX[ZONES_PLATEAUX.length - 1].jusquaKm, a: null, fraisCents: 0, offerte: false, minCents: 0, devis: true };
    const z = ZONES_PLATEAUX[i], t = Math.max(0, +totalCents || 0), offerte = t >= z.offerteDesCents;
    return { zone: i, de: i ? ZONES_PLATEAUX[i - 1].jusquaKm : 0, a: z.jusquaKm, fraisCents: offerte ? 0 : z.fraisCents, plein: z.fraisCents, offerte, minCents: z.minCents,
      offerteDesCents: z.offerteDesCents, manqueOfferteCents: offerte ? 0 : z.offerteDesCents - t, devis: false };
  }
  /* phrase courte pour le client */
  function messagePlateaux(f) {
    if (!f) return '';
    if (f.devis) return `Au-delà de ${f.de} km de notre laboratoire, la livraison des plateaux repas se fait sur devis : faites-nous une demande.`;
    if (f.zone === 0) return '🎁 Livraison offerte : vous êtes à moins de 8 km de notre laboratoire.';
    if (f.offerte) return `🎁 Livraison offerte (zone de ${f.de} à ${f.a} km, dès ${eur(f.offerteDesCents)} de commande).`;
    return `Zone de ${f.de} à ${f.a} km : livraison ${eur(f.plein)} TTC. Plus que ${eur(f.manqueOfferteCents)} de commande pour une livraison offerte.`;
  }
  /* Frais de livraison tapés à la main sur un devis (Jean-Luc, 2026-12-30 : « qu'on puisse de nous-mêmes rajouter les frais de
     livraison », ou les mettre à 0, ou les offrir). La ligne porte `manuel: true` : son montant n'est plus jamais recalculé tout seul. */
  const FRAIS = /^(frais de )?livraison(\s*$|\s*\(|\s+(et reprise|hors |offerte|des plateaux repas))/i;
  function estFrais(l) { return !!(l && l.type !== 'titre' && !l.produit && !l.livraisonProduit && (l.livraison || l.unite === 'km' || FRAIS.test(String(l.designation || '').replace(/\*\*/g, '').trim()))); }
  /* km aller-retour connus de la ligne (servent au coût réel, jamais montrés au client sur un montant tapé) */
  function kmLigne(l) { return l ? Math.max(0, +l.km || (l.unite === 'km' ? +l.qte : 0) || 0) : 0; }
  /* ex = ligne de livraison actuelle (ou rien) ; o = { cents (TTC), offerte, km, ville } */
  function ligneManuelle(T, ex, o) {
    const cents = Math.max(0, Math.round(+o.cents || 0)), km = +o.km > 0 ? Math.round(+o.km) : kmLigne(ex);
    const plein = ex ? Math.round((+(ex.puBaseCents != null ? ex.puBaseCents : ex.puCents) || 0) * (+ex.qte || 0)) : 0;
    const coutCents = km ? km * coutKmCents(T) : ex && ex.coutCents != null && ex.coutCents !== '' ? Math.round(ex.coutCents * (+ex.qte || 0)) : null;
    const prix = o.offerte ? cents || plein || coutCents || 0 : cents;
    return { designation: o.offerte ? 'Livraison et reprise (offerte)' : 'Livraison et reprise', detail: String(o.ville || (ex && ex.ville) || '').trim(), qte: 1, unite: 'forfait',
      puCents: o.offerte ? 0 : prix, coutCents, tva: 20, livraison: true, manuel: true, ...(km ? { km } : {}), ...(o.offerte ? { ...(prix ? { puBaseCents: prix } : {}), remisePct: 100, offert: true } : {}) };
  }
  /* pose la ligne sur le devis : à la place de l'ancienne ligne de livraison, sinon avec inserer(lignes, ligne) */
  function poserFrais(T, lignes, o, inserer) {
    const L = [...(lignes || [])], i = L.findIndex(estFrais), n = ligneManuelle(T, i >= 0 ? L[i] : null, o);
    if (i >= 0) { L[i] = n; return L; }
    return inserer ? inserer(L, n) : [...L, n];
  }
  /* Livraison offerte par un commercial (Jean-Luc, 2026-12-30 : « ils peuvent, à la rigueur, les offrir si la marge est importante ») :
     même ligne, 0 € pour le client, coût réel gardé dans la marge ; `avantOffre` = de quoi remettre exactement le montant d'avant. */
  const AVANT = ['designation', 'detail', 'puCents', 'puBaseCents', 'remisePct'];
  function offrirLigne(l) {
    const plein = l.puBaseCents != null ? l.puBaseCents : l.puCents || 0;
    return { ...l, designation: String(l.designation || 'Livraison').replace(/ \(offerte\)$/, '') + ' (offerte)', detail: String(l.detail || '').replace(/ · remise selon.*$/, ''),
      puCents: 0, ...(plein > 0 ? { puBaseCents: plein } : {}), remisePct: 100, offert: true, livraison: true, offerteCom: true, avantOffre: Object.fromEntries(AVANT.filter(k => l[k] != null).map(k => [k, l[k]])) };
  }
  function retablirLigne(l) { const n = { ...l }; for (const k of [...AVANT, 'offert', 'offerteCom', 'avantOffre']) delete n[k]; return { ...n, ...(l.avantOffre || {}) }; }
  const estOfferte = l => !!(l && !(+l.puCents > 0) && (l.offert || +l.remisePct >= 100));
  /* minimum de commande des plateaux repas (Jean-Luc, 2026-12-03) : 3 plateaux OU 100 € de commande (l'un ou l'autre suffit) */
  const MIN_PLATEAUX = 3;
  return { offrirLigne, retablirLigne, estOfferte, estFrais, kmLigne, ligneManuelle, poserFrais, MIN_PLATEAUX, DEFAUT, IDF, ZONE_PLATEAUX, ZONES_PLATEAUX, zonePlateaux, fraisPlateaux, messagePlateaux, plateauxOfferts, horsZone, coutKmCents, paliers, kmCents, frais, offerteDes, suivant, tranches, jusqua, message, eur };
});
