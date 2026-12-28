/* Sections automatiques des devis (Jean-Luc, 2026-12-08) : chaque ligne ajoutée va sous le titre de sa section
   (Buffet & cocktail, Plateaux, Animations, Boissons alcoolisées, Softs, Personnel, Options, Lieu, Livraison), créé s'il manque,
   dans cet ordre ; ce qui n'a pas de section va tout en bas sous « Observation ».
   Fichier partagé : utilisé par le serveur (require) et par le back-office (window.MGSections). */
(function (root, f) { const m = f(); if (typeof module === 'object' && module.exports) module.exports = m; else root.MGSections = m; })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const SECTIONS = [
    ['lieu', 'Lieu de réception'], /* toujours en haut du devis (Jean-Luc 2026-12-09) */
    ['buffet', 'Buffet & cocktail'],
    ['plateaux', 'Plateaux & coffrets'],
    ['animations', 'Animations culinaires & desserts'],
    ['alcool', 'Boissons alcoolisées'],
    ['softs', 'Softs & eaux'],
    ['personnel', 'Personnel'],
    ['options', 'Options'],
    ['livraison', 'Livraison'],
    ['observation', 'Observation'],
  ];
  const RUBRIQUES = {
    'cocktails-buffets': 'buffet', 'carte-magnolia': 'buffet', 'saveurs-du-monde': 'buffet', 'traiteur-vegetarien-vegan': 'buffet', 'menu-de-noel': 'buffet', 'petits-dejeuners': 'buffet',
    'coffrets-plateaux': 'plateaux', 'grand-large': 'plateaux', 'plateaux-repas': 'plateaux',
    'animations-salees': 'animations', douceurs: 'animations',
    personnel: 'personnel',
    indispensables: 'options', 'mobilier-a-la-location': 'options', 'musique-animations': 'options',
    lieux: 'lieu',
  };
  const RANG = Object.fromEntries(SECTIONS.map(([k], i) => [k, i]));
  const norm = t => String(t || '').replace(/\*\*/g, '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const PAR_TITRE = Object.fromEntries(SECTIONS.map(([k, t]) => [norm(t), k]));
  /* anciens noms acceptés comme la même section */
  Object.assign(PAR_TITRE, { 'buffet': 'buffet', 'cocktail': 'buffet', 'buffets': 'buffet', 'boissons': 'alcool', 'softs': 'softs', 'soft': 'softs', 'option': 'options', 'lieu': 'lieu', 'observations': 'observation',
    'personnel de service': 'personnel', 'personnel de reception': 'personnel', 'le personnel': 'personnel' });
  const titreDe = k => (SECTIONS.find(s => s[0] === k) || SECTIONS[SECTIONS.length - 1])[1];
  /* clé de section d'un titre déjà présent dans le devis (null = titre écrit à la main) */
  const cleTitre = l => (l && l.note) ? null : PAR_TITRE[norm(l && l.designation)] || null;
  /* « Observation » sans prix (Jean-Luc, 2026-12-08) : { type: 'titre', note: true, designation } — rangée comme une ligne, jamais comme un titre */
  const estNote = l => !!(l && l.type === 'titre' && l.note);
  const estTitre = l => !!(l && l.type === 'titre' && !l.note);

  /* ligne libre (sans fiche du catalogue) qui commence par un métier : « 2 serveurs », « Maître d'hôtel »… */
  const METIER = /^(\d+ (x )?)?(personnels?|personnes? de service|equipe de service|serveu(r|se)s?|barm[ae]n|barmans|barmaids?|maitres? d hotel|hotes?|hotesses?|chefs? de rang|regisseurs?|cuisiniers?|cuisinieres?|commis de|plongeurs?|agents? de securite|vigiles?|voituriers?|animateurs?|animatrices?|grilladins?|pizzaiolos?|ecaillers?|heures? supplementaires?)\b/;

  /* section d'une ligne ; trouver(slug) renvoie la fiche du catalogue (ou rien) */
  function sectionDe(l, trouver) {
    if (estNote(l)) return 'observation';
    if (!l || l.type === 'titre') return null;
    if (l.livraison || l.unite === 'km' || /^livraison/i.test(norm(l.designation))) return 'livraison';
    if (l.personnel) return 'personnel';
    if (l.section && Object.hasOwn(RANG, l.section)) return l.section; /* produit du dossier Teamleader : section connue (Jean-Luc, 2026-12-28) */
    const slug = String(l.produit || '');
    if (/^lieu-/.test(slug)) return 'lieu';
    const p = slug && trouver ? trouver(slug) : null;
    if (p) {
      if ((p.autresRubriques || []).includes('personnel')) return 'personnel'; /* même règle que estPersonnel (server/devis.js) */
      if (p.rubrique === 'boissons') {
        const r = p.rangement || '';
        if (r === 'accessoires' || /tire bouchon|gobelet|glacon|verre/.test(norm(p.titre))) return 'options';
        if (r === 'eaux' || r === 'sodas' || r === 'jus') return 'softs';
        if (r) return 'alcool';
        return +p.tva === 20 ? 'alcool' : 'softs';
      }
      if (RUBRIQUES[p.rubrique]) return RUBRIQUES[p.rubrique];
      for (const a of p.autresRubriques || []) if (RUBRIQUES[a]) return RUBRIQUES[a];
    }
    if (!slug && METIER.test(norm(l.designation))) return 'personnel';
    if (/^pack\b|vaisselle|nappage|mobilier/.test(norm(l.designation))) return 'options';
    return 'observation';
  }

  /* place une ligne sous le titre de sa section (créé au bon endroit s'il n'existe pas) ; renvoie le nouveau tableau */
  function inserer(lignes, ligne, cle) {
    const L = [...(lignes || [])];
    const k = cle || 'observation';
    const i0 = L.findIndex(l => estTitre(l) && cleTitre(l) === k);
    if (i0 >= 0) {
      let j = i0 + 1; while (j < L.length && !estTitre(L[j])) j++;
      L.splice(j, 0, ligne); return L;
    }
    let j = L.findIndex(l => estTitre(l) && cleTitre(l) && RANG[cleTitre(l)] > RANG[k]);
    if (j < 0) j = L.length;
    L.splice(j, 0, { type: 'titre', designation: titreDe(k) }, ligne);
    return L;
  }

  /* devis sans aucun titre mais avec des lignes : à ranger avant d'ajouter */
  const aRanger = lignes => (lignes || []).some(l => !estTitre(l)) && !(lignes || []).some(estTitre);

  /* rubriques « Plats », « Accompagnements », « Sauces » (Jean-Luc, 2026-12-25) : posées à la main dans un devis, elles gardent
     leurs lignes de nourriture et restent à la place de « Buffet & cocktail » quand on range */
  const DETAIL_BUFFET = new Set(['plats', 'accompagnements', 'sauces']);

  /* range toutes les lignes en sections. Les titres connus sont refaits ; un titre écrit à la main garde ses lignes
     sans section (lignes libres), placé juste avant « Observation ». Un supplément suit la ligne qu'il complète. */
  function ranger(lignes, trouver) {
    const groupes = new Map(SECTIONS.map(([k]) => [k, []]));
    const persos = [];
    let perso = null, derniere = 'observation';
    for (const l of lignes || []) {
      /* une observation reste dans la section où elle a été placée (sous le titre ou la ligne qui la précède) */
      if (estNote(l)) { if (perso) perso.lignes.push(l); else groupes.get(derniere).push(l); continue; }
      if (l.type === 'titre') {
        if (cleTitre(l)) { perso = null; derniere = cleTitre(l); continue; }
        perso = { titre: l, lignes: [] }; persos.push(perso); continue;
      }
      let k = l.supplement ? derniere : sectionDe(l, trouver);
      if (perso && (k === 'observation' || (k === 'buffet' && DETAIL_BUFFET.has(norm(perso.titre.designation))))) { perso.lignes.push(l); continue; }
      groupes.get(k).push(l); derniere = k;
    }
    const out = [];
    for (const [k, t] of SECTIONS) {
      if (k === 'observation') for (const g of persos) if (!DETAIL_BUFFET.has(norm(g.titre.designation))) out.push(g.titre, ...g.lignes);
      const G = groupes.get(k);
      if (G.length) out.push({ type: 'titre', designation: t }, ...G);
      if (k === 'buffet') for (const g of persos) if (DETAIL_BUFFET.has(norm(g.titre.designation))) out.push(g.titre, ...g.lignes);
    }
    return out;
  }

  /* règle Jean-Luc (2026-12-09) : quand le devis contient un lieu de réception, il est TOUJOURS en haut du devis.
     Le bloc « Lieu de réception » (titre + ses lignes) passe en tête ; une ligne de lieu rangée ailleurs le rejoint. */
  const estLieu = l => !!(l && l.type !== 'titre' && (/^lieu-/.test(String(l.produit || '')) || l.section === 'lieu'));
  function lieuEnTete(lignes) {
    const L = [...(lignes || [])];
    if (!L.some(estLieu)) return lignes || L;
    const bloc = [], reste = [];
    let dansLieu = false;
    for (let i = 0; i < L.length; i++) {
      const l = L[i];
      if (estTitre(l)) { dansLieu = cleTitre(l) === 'lieu'; if (!dansLieu) reste.push(l); continue; }
      if (dansLieu || estLieu(l)) {
        bloc.push(l);
        /* un supplément suit la ligne de lieu qu'il complète */
        if (!dansLieu && estLieu(l)) while (L[i + 1] && L[i + 1].supplement) bloc.push(L[++i]);
      } else reste.push(l);
    }
    /* titre resté vide (ses lignes sont parties avec le lieu) : retiré */
    const propre = reste.filter((l, i) => !(estTitre(l) && cleTitre(l) && (!reste[i + 1] || estTitre(reste[i + 1]))));
    const avecTitres = propre.some(estTitre);
    const out = [...(avecTitres ? [{ type: 'titre', designation: titreDe('lieu') }] : []), ...bloc, ...propre];
    return JSON.stringify(out) === JSON.stringify(L) ? lignes : out;
  }

  /* règle Jean-Luc (2026-12-25) : dès qu'un devis contient du personnel, il a sa rubrique « Personnel » ; jamais dans Options
     ni dans une autre section. Un devis sans aucun titre est rangé en entier. Renvoie le même tableau si rien ne change. */
  function personnelEnRubrique(lignes, trouver) {
    const L = lignes || [];
    const estP = l => sectionDe(l, trouver) === 'personnel' && !l.supplement;
    if (!L.some(estP)) return lignes || L;
    if (!L.some(estTitre)) return ranger(L, trouver);
    const reste = [], bloc = [], vides = new Set();
    let titre = null;
    for (let i = 0; i < L.length; i++) {
      const l = L[i];
      if (estTitre(l)) titre = l;
      if (estTitre(l) || !estP(l) || (titre && cleTitre(titre) === 'personnel')) { reste.push(l); continue; }
      bloc.push(l); if (titre) vides.add(titre);
      while (L[i + 1] && L[i + 1].supplement) bloc.push(L[++i]); /* un supplément suit la ligne qu'il complète */
    }
    if (!bloc.length) return lignes;
    /* les observations de la fin du devis restent à la fin */
    const fin = [];
    while (reste.length && estNote(reste[reste.length - 1])) fin.unshift(reste.pop());
    /* titre resté vide parce que son personnel est parti : retiré */
    let out = reste.filter((l, i) => !(vides.has(l) && (!reste[i + 1] || estTitre(reste[i + 1]))));
    for (const l of bloc) out = inserer(out, l, 'personnel');
    return [...out, ...fin];
  }

  /* Pastille T / L / T + L (Jean-Luc, 2026-12-15) : calculée d'après les lignes, jamais tapée.
     L = un lieu de réception (ligne lieu-<slug>, ligne qui porte le nom d'un de nos lieux, « privatisation » / « location de salle »,
         ou lieu de l'événement qui est l'un de nos lieux).
     T = du traiteur : buffets, cocktails, plateaux, animations culinaires, desserts, boissons (ou ligne libre qui en parle).
     Personnel, matériel, musique, livraison : rattachés au traiteur s'il n'y a pas de lieu (prestation Magnolia sans salle) ;
     avec un lieu seul, ils restent des options du lieu → « L ».
     Renvoie 'T', 'L', 'TL' ou '' (devis vide). lieux = [{ nom }] ; trouver(slug) = fiche du catalogue. */
  const MANGER = new Set(['buffet', 'plateaux', 'animations', 'alcool', 'softs']);
  const MOT_LIEU = /\bprivatisation\b|\bprivatise[re]?\b|\blocation (de |d |du |des )?(la |une |l )?(salle|lieu|espace|peniche|bateau|loft)\b/;
  const MOT_TRAITEUR = /\b(buffets?|cocktails?|traiteur|repas|menus?|plateaux?|canapes?|pieces? (salees|sucrees|cocktail)|petits? fours?|desserts?|gateaux?|patisseries?|boissons?|champagnes?|vins?|softs?|brunch|petits? dejeuners?|diners?|dejeuners?|apero|aperitif|open bar|mignardises?|verrines?|amuse bouches?)\b/;
  function typeDevis(d, trouver, lieux) {
    const noms = [...new Set((lieux || []).flatMap(l => { const n = norm(l && l.nom); return [n, n.replace(/^(le|la|les|l) /, '')]; }).filter(n => n.length >= 6))];
    const nomLieu = t => { const x = ' ' + norm(t) + ' '; return noms.some(n => x.includes(' ' + n + ' ')); };
    let T = false, L = false, autre = false;
    for (const l of (d && d.lignes) || []) {
      if (!l || l.type === 'titre') continue;
      const slug = String(l.produit || l.slug || '');
      const p = slug && !/^lieu-/.test(slug) && trouver ? trouver(slug) : null;
      const k = sectionDe(l, trouver);
      if (k === 'lieu' || (!p && !l.personnel && !l.livraison && (nomLieu(l.designation) || MOT_LIEU.test(norm(l.designation))))) { L = true; continue; }
      if (MANGER.has(k)) { T = true; continue; }
      if (k === 'observation' && !p && MOT_TRAITEUR.test(norm(l.designation))) { T = true; continue; }
      autre = true;
    }
    /* devis traiteur séparé du devis du lieu (1001 Salles / ABC Salles) : le lieu de l'événement ne le rend pas « L » */
    const ev = d && d.separe !== 'traiteur' && d.evenement && d.evenement.lieu;
    if (!L && ev && nomLieu(ev)) L = true;
    if (!T && !L && autre) T = true;
    return T && L ? 'TL' : T ? 'T' : L ? 'L' : '';
  }

  return { typeDevis, personnelEnRubrique, lieuEnTete, estLieu, SECTIONS, sectionDe, inserer, ranger, aRanger, cleTitre, titreDe, estNote, estTitre };
});
