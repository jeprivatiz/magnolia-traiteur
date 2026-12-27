/* Pizzaïolo toujours compté avec les pizzas (Jean-Luc, 2026-12-27) : « à chaque fois qu'on aura une demande pour un pizzaïolo à domicile »,
   le prix des pizzas par personne ET au moins un pizzaïolo, ajouté tout seul. Nombre : « un pizzaïolo, ça suffit » pour 50 invités,
   donc 1 jusqu'à 50 personnes puis 1 de plus par tranche de 50 ; heures minimum et prix = ceux de la fiche Pizzaïolo.
   Fichier partagé : serveur (require), site et back-office (window.MGPizz). `pizzAuto` = quantité posée automatiquement :
   tant que personne ne l'a changée à la main, elle suit le nombre de personnes ; un nombre plus grand choisi à la main est gardé. */
(function (root, f) { const m = f(); if (typeof module === 'object' && module.exports) module.exports = m; else root.MGPizz = m; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const PIZZAS = 'pizzaiolo-a-domicile', PERS = 'pizzaiolo-personnel', PAR = 50;
  const nombre = personnes => Math.max(1, Math.ceil((+personnes || 0) / PAR));
  const heures = fiche => Math.max(1, +(fiche && fiche.min) || 4);
  const texte = (nb, h) => `${nb} pizzaïolo${nb > 1 ? 's' : ''} × ${h} h`;
  const utilisable = f => !!(f && +f.prixCents > 0 && f.statut !== 'masque');
  /* personnes servies en pizzas dans une liste ; `cle` = champ qui porte l'adresse de la fiche (slug ou produit) */
  const personnes = (L, cle) => (L || []).filter(l => l && l[cle] === PIZZAS).reduce((t, l) => t + (+l.qte || 0), 0);

  /* complète une liste : ligne ajoutée si elle manque, remontée si elle est trop courte. creer(qte, texte) fabrique la ligne,
     inserer(L, ligne) la place, detail = champ du texte. `strict` : le minimum est toujours tenu (site, demandes) ;
     sinon (écran Devis) une quantité changée à la main par l'équipe est respectée. Renvoie la même liste si rien ne change. */
  function completer(L, { cle, fiche, creer, inserer, detail, strict = false }) {
    const n = personnes(L, cle);
    if (!n || !utilisable(fiche)) return L;
    const h = heures(fiche), nb = nombre(n), voulu = nb * h, siens = L.filter(l => l && l[cle] === PERS);
    if (!siens.length) return inserer(L, { ...creer(voulu, texte(nb, h)), pizzAuto: voulu });
    const tot = siens.reduce((t, l) => t + (+l.qte || 0), 0), l0 = siens[0], auto = siens.length === 1 && +l0.pizzAuto === +l0.qte;
    if (tot === voulu || !(auto || (strict && tot < voulu))) return L;
    const q = auto ? voulu : (+l0.qte || 0) + voulu - tot;
    return L.map(l => l === l0 ? { ...l, qte: q, [detail]: siens.length === 1 ? texte(nb, h) : '', pizzAuto: q, ...('totalCents' in l ? { totalCents: q * fiche.prixCents } : {}) } : l);
  }

  /* lignes d'un devis ; SEC = MGSections (range la ligne sous « Personnel ») */
  function devis(L, fiche, SEC, titre) {
    return completer(L || [], { cle: 'produit', fiche, detail: 'detail',
      creer: (qte, t) => ({ designation: titre || 'Pizzaïolo', detail: t, qte, unite: fiche.unite || 'heure', puCents: fiche.prixCents, coutCents: fiche.coutCents ?? null, tva: fiche.tva ?? 20, produit: PERS, personnel: true }),
      inserer: (M, l) => (SEC && M.some(x => x.type === 'titre' && !x.note) ? SEC.inserer(M, l, 'personnel') : [...M, l]) });
  }
  /* lignes d'une demande (site, e-mail, téléphone, Barbara) */
  function demande(L, fiche) {
    return completer(L || [], { cle: 'slug', fiche, detail: 'resume', strict: true,
      creer: (qte, t) => ({ slug: PERS, titre: fiche.titre, rubrique: fiche.rubrique || 'personnel', unite: fiche.unite || 'heure', qte, prixCents: fiche.prixCents, supCents: 0, supplements: [], totalCents: qte * fiche.prixCents, surDevis: false, variante: '', choix: {}, resume: t, note: '', personnel: null, pack: null }),
      inserer: (M, l) => [...M, l] });
  }
  /* « Ma sélection » (navigateur) : fiche = window.MG.pizzaiolo ; ligne posée juste après les pizzas */
  function panier(L0, fiche) {
    let L = L0 || [];
    /* le pizzaïolo choisi sur la fiche des pizzas se lit juste après elles */
    const i = L.findIndex(l => l.slug === PERS && l.avecPizzas), j = L.findIndex(l => l.slug === PIZZAS);
    if (i >= 0 && i < j) { const x = L[i], R = L.filter(l => l !== x); L = [...R.slice(0, j), x, ...R.slice(j)]; }
    return completer(L, { cle: 'slug', fiche, detail: 'resume', strict: true,
      creer: (qte, t) => ({ slug: PERS, titre: fiche.titre, photo: fiche.photo || '', rubrique: fiche.rubrique || '', unite: fiche.unite || 'heure', min: heures(fiche), minCmd: 0, prixCents: fiche.prixCents, qte, variante: '', choix: {}, supCents: 0, supplements: [], resume: t, note: '', personnel: null, pack: null, lieu: false, key: 'pz' + Date.now().toString(36) }),
      inserer: (M, l) => { const i = M.findIndex(x => x.slug === PIZZAS); return [...M.slice(0, i + 1), l, ...M.slice(i + 1)]; } });
  }
  /* pizzas retirées de la sélection : le pizzaïolo venu avec elles part aussi */
  const sansPizzas = L => (personnes(L, 'slug') ? L : (L || []).filter(l => !(l.slug === PERS && (l.pizzAuto || l.avecPizzas))));

  return { PIZZAS, PERS, PAR, nombre, heures, texte, devis, demande, panier, sansPizzas };
});
