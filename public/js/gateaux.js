/* Grands gâteaux au choix à la place des petits fours sucrés (Jean-Luc, 2026-12-29, Grand Cocktail Magnolia) :
   « choisir entre les petits fours sucrés et des grands gâteaux proportionnellement au nombre d'invités ».
   Groupe de choix `mode: 'gateaux'` d'une fiche : les options qui disent « 32 parts » sont des gâteaux, l'option sans parts = les petits fours.
   Règle : assez de parts pour tous les invités (1 part par personne), sans gâteau en trop. Le prix par personne ne change pas.
   Choix enregistré : ['petits-fours'] ou ['fraisier:1', 'craqueline:1']. Rien d'enregistré = petits fours.
   Fichier partagé : serveur (require) et site (window.MGGateaux). */
(function (root, f) { const m = f(); if (typeof module === 'object' && module.exports) module.exports = m; else root.MGGateaux = m; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const parts = o => +((/(\d+)\s*parts?\b/i.exec((o && o.label) || '') || [])[1] || 0);
  const gateaux = g => ((g && g.options) || []).filter(o => parts(o) > 0);
  const petitsFours = g => ((g && g.options) || []).find(o => !parts(o)) || null;
  const invites = n => Math.max(1, Math.round(+n || 0));
  /* { id: nombre } pour les gâteaux du choix (les options inconnues sont ignorées) */
  function nombres(g, choix) {
    const out = {};
    for (const x of choix || []) {
      const [id, n] = String(x).split(':'), o = gateaux(g).find(y => y.id === id), nb = Math.round(+n || 0);
      if (o && nb > 0) out[id] = (out[id] || 0) + nb;
    }
    return out;
  }
  const enChoix = (g, N) => gateaux(g).filter(o => N[o.id] > 0).map(o => o.id + ':' + N[o.id]);
  const total = (g, N) => gateaux(g).reduce((t, o) => t + (N[o.id] || 0) * parts(o), 0);
  /* un gâteau dont on pourrait se passer : sans lui, il reste assez de parts */
  const enTrop = (g, N, qte) => gateaux(g).filter(o => N[o.id] > 0 && total(g, N) - parts(o) >= invites(qte)).sort((a, b) => parts(b) - parts(a))[0] || null;
  const complet = (g, N, qte) => total(g, N) >= invites(qte) && !enTrop(g, N, qte);
  /* peut-on ajouter ce gâteau ? non si c'est déjà complet, ou s'il rendrait un autre gâteau inutile */
  function ajoutable(g, N, o, qte) {
    if (total(g, N) >= invites(qte)) return false;
    return !enTrop(g, { ...N, [o.id]: (N[o.id] || 0) + 1 }, qte);
  }
  /* complète (ou allège) un choix pour ce nombre d'invités : le plus petit gâteau qui suffit, sinon le plus grand ;
     `pris` = d'abord les gâteaux déjà choisis par le client, sinon les parfums sont variés */
  function ajuster(g, N0, qte) {
    const N = { ...N0 }, tous = gateaux(g), pris = tous.filter(o => N[o.id] > 0);
    if (!tous.length) return N;
    for (let t; (t = enTrop(g, N, qte));) N[t.id]--;
    while (total(g, N) < invites(qte)) {
      const reste = invites(qte) - total(g, N);
      const choisir = L => {
        const ok = L.filter(o => parts(o) >= reste), taille = ok.length ? Math.min(...ok.map(parts)) : Math.max(...L.map(parts));
        return L.filter(o => parts(o) === taille).sort((a, b) => (N[a.id] || 0) - (N[b.id] || 0))[0];
      };
      let o = choisir(pris.length ? pris : tous);
      if (!ajoutable(g, N, o, qte)) o = choisir(tous);
      N[o.id] = (N[o.id] || 0) + 1;
    }
    for (let t; (t = enTrop(g, N, qte));) N[t.id]--;
    return N;
  }
  const proposer = (g, qte) => ajuster(g, {}, qte);
  /* « Fraisier 32 parts × 1, Craqueline 16 parts × 1 » ou le nom des petits fours */
  function texte(g, choix) {
    const N = nombres(g, choix), L = gateaux(g).filter(o => N[o.id] > 0).map(o => o.label + ' × ' + N[o.id]);
    return L.length ? L.join(', ') : (petitsFours(g) || {}).label || '';
  }
  /* choix reçu avec une demande : '' si tout va bien, sinon la raison */
  function probleme(g, choix, qte) {
    const N = nombres(g, choix), t = total(g, N);
    if (!t) return '';
    return t < invites(qte) ? `${t} parts de gâteau pour ${invites(qte)} invités` : enTrop(g, N, qte) ? `trop de gâteaux (${t} parts pour ${invites(qte)} invités)` : '';
  }
  /* « Ma sélection » : le nombre d'invités a changé, les gâteaux suivent. La ligne porte `gateaux` (le groupe : id et options). */
  function panier(L) {
    return (L || []).map(l => {
      const g = l && l.gateaux; if (!g) return l;
      const ch = (l.choix || {})[g.id] || [], N = nombres(g, ch);
      if (!total(g, N) || complet(g, N, l.qte)) return l;
      const neuf = enChoix(g, ajuster(g, N, l.qte)), avant = texte(g, ch), apres = texte(g, neuf);
      return { ...l, choix: { ...l.choix, [g.id]: neuf }, resume: String(l.resume || '').includes(avant) ? l.resume.replace(avant, () => apres) : apres };
    });
  }
  return { parts, gateaux, petitsFours, nombres, enChoix, total, enTrop, complet, ajoutable, ajuster, proposer, texte, probleme, panier };
});
