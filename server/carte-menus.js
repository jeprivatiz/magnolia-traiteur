'use strict';
/* 4 menus servis à table de La carte Magnolia (Jean-Luc, 2026-12-07) : « une pas chère, une moyenne, une plus chère et une excellence,
   entrée, plat, dessert ; pour l'excellence, on aura le fromage ; à partir de 10 personnes ; on ne dit pas buffet, ils sont assis ».
   - Composés UNIQUEMENT avec les fiches de La carte Magnolia : le client choisit son entrée, son plat (avec ses accompagnements)
     et son dessert dans la liste du menu, le même pour toute la table.
   - Prix du menu : jamais sous la somme des fiches à l'unité les plus chères du menu (entrée + plat + dessert [+ fromage]),
     pour garder la marge du catalogue.
   - Prix d'achat : recalculé à chaque démarrage = somme, plat par plat, du prix d'achat le plus élevé parmi les choix du menu
     (pire cas). Si une fiche du menu n'a pas de prix d'achat, celui du menu reste vide (« manquant » dans le back-office).
   - Rangés dans « Nos menus servis à table » (rangement buffets), en grandes cartes en tête de la page /carte-magnolia.
   - Options proposées au panier : personnel de service et pack traiteur (règles de la fiche), champagne André Diligent, vins,
     art de la table (nappes, tables, chaises), maître d'hôtel.
   Créés une fois (_migr/carteMenus1) ; tout reste modifiable dans Catalogue > La carte Magnolia. */

const RUB = 'carte-magnolia';
const MIN = 10;
const MIGR = '_migr/carteMenus1';

const ENTREES_SIMPLES = ['carpaccio-de-tomates', 'tartare-de-saumon', 'carpaccio-de-thon'];
const ENTREES_GOURMET = ['carpaccio-de-tomates', 'tartare-de-saumon', 'tartare-de-noix-de-saint-jacques', 'carpaccio-de-thon'];
const ENTREES_PRESTIGE = ['foie-gras-et-douceur-de-figues', 'salade-de-jeunes-pousses-aux-gambas', 'carpaccio-de-boeuf'];
const PLATS_TRADITION = ['boeuf-bourguignon', 'saute-de-veau-aux-champignons', 'parmentier-de-canard', 'lasagnes-a-la-bolognaise', 'tartiflette', 'roti-de-porc'];
const PLATS_GOURMET = ['blanquette-de-veau', 'confit-de-canard', 'dos-de-cabillaud-sauce-citronnee', 'roti-de-boeuf', 'paupiette-de-veau-sauce-forestiere', 'filet-mignon-de-porc-sauce-moutarde'];
const PLATS_PRESTIGE = ['magret-de-canard-et-sa-sauce', 'souris-d-agneau-confite', 'noix-de-saint-jacques-sauce-cremeuse', 'saumon-sauce-beurre-blanc'];
const DESSERTS_SIMPLES = ['paris-brest-praline', 'millefeuille-a-la-creme', 'opera-chocolat-cafe'];
const DESSERTS = ['paris-brest-praline', 'millefeuille-a-la-creme', 'opera-chocolat-cafe', 'entremets-chocolat-praline', 'douceur-vanille-passion', 'entremets-poire-caramel'];
const FROMAGES = ['le-trio-affine'];

/* [slug, titre, prix TTC/pers., badge, bouton, ordre, accroche, cours] ; cours = [id, titre, singulier, slugs] */
const MENUS = [
  { slug: 'menu-bistrot', titre: 'Menu Bistrot — Entrée + plat + dessert', prixCents: 3690, badge: 'Le petit prix', bouton: 'Je choisis le Bistrot', ordre: 0.1, photo: 'boeuf-bourguignon',
    cases: [['Entrée', 'Carpaccio de tomates, tartare de saumon ou carpaccio de thon'], ['Plat', 'Bœuf bourguignon, sauté de veau, parmentier de canard… 6 au choix'], ['Dessert', 'Paris-Brest, millefeuille ou opéra']],
    accroche: 'L’esprit des bons bistrots parisiens, servi à votre table : une entrée fraîche, un grand plat mijoté de la cuisine de grand-mère et une pâtisserie classique.',
    cours: [['entree', 'Votre entrée', 'entrée', ENTREES_SIMPLES], ['plat', 'Votre plat', 'plat', PLATS_TRADITION], ['dessert', 'Votre dessert', 'dessert', DESSERTS_SIMPLES]] },
  { slug: 'menu-gourmet', titre: 'Menu Gourmet — Entrée + plat + dessert', prixCents: 4190, badge: 'Le plus demandé', bouton: 'Je choisis le Gourmet', ordre: 0.2, vedette: true, photo: 'blanquette-de-veau',
    cases: [['Entrée', 'Tartares de saumon ou de Saint-Jacques, carpaccios… 4 au choix'], ['Plat', 'Blanquette de veau, confit de canard, dos de cabillaud… 6 au choix'], ['Dessert', 'Nos 6 pâtisseries au choix']],
    accroche: 'Le repas de fête sans fausse note : tartare ou carpaccio en entrée, blanquette, confit de canard, cabillaud ou rôti de bœuf, et le dessert de votre choix.',
    cours: [['entree', 'Votre entrée', 'entrée', ENTREES_GOURMET], ['plat', 'Votre plat', 'plat', PLATS_GOURMET], ['dessert', 'Votre dessert', 'dessert', DESSERTS]] },
  { slug: 'menu-prestige', titre: 'Menu Prestige — Entrée + plat + dessert', prixCents: 4490, badge: 'Haut de gamme', bouton: 'Je choisis le Prestige', ordre: 0.3, photo: 'magret-de-canard-et-sa-sauce',
    cases: [['Entrée', 'Foie gras aux figues, salade de gambas ou carpaccio de bœuf'], ['Plat', 'Magret de canard, souris d’agneau, Saint-Jacques ou saumon'], ['Dessert', 'Nos 6 pâtisseries au choix']],
    accroche: 'Pour les grandes occasions : foie gras aux figues ou salade de gambas, puis magret, souris d’agneau confite ou noix de Saint-Jacques, et une pâtisserie fine.',
    cours: [['entree', 'Votre entrée', 'entrée', ENTREES_PRESTIGE], ['plat', 'Votre plat', 'plat', PLATS_PRESTIGE], ['dessert', 'Votre dessert', 'dessert', DESSERTS]] },
  { slug: 'menu-excellence', titre: 'Menu Excellence — Entrée + plat + fromage + dessert', prixCents: 5190, badge: 'Le grand repas', bouton: 'Je choisis l’Excellence', ordre: 0.4, photo: 'souris-d-agneau-confite',
    cases: [['Entrée', 'Foie gras aux figues, salade de gambas ou carpaccio de bœuf'], ['Plat', 'Magret de canard, souris d’agneau, Saint-Jacques ou saumon'], ['Fromage', 'Le trio affiné : trois fromages, jeunes pousses et fruits secs'], ['Dessert', 'Nos 6 pâtisseries au choix']],
    accroche: 'Le grand repas à la française, en quatre temps : foie gras ou gambas, plat de prestige, trio de fromages affinés, puis une pâtisserie fine.',
    cours: [['entree', 'Votre entrée', 'entrée', ENTREES_PRESTIGE], ['plat', 'Votre plat', 'plat', PLATS_PRESTIGE], ['fromage', 'Le fromage', 'fromage', FROMAGES], ['dessert', 'Votre dessert', 'dessert', DESSERTS]] },
];

/* options au panier (Jean-Luc, 2026-12-07) : champagne André Diligent en premier ; le personnel de service et le pack traiteur
   viennent des règles de la fiche (personnel: 'service', packs: true). Une fiche absente ou masquée n'est pas montrée. */
const PROPOSITIONS = [
  { titre: 'Pour trinquer', slugs: ['champagne-andre-diligent', 'flutes-a-champagne'] },
  { titre: 'Le vin à table', slugs: ['chateau-la-gordonne-verite-du-terroir', 'jean-des-valanges-chardonnay-blanc', 'batti-batti-2024-rose'] },
  { titre: 'L’art de la table', slugs: ['nappe-rectangulaire-170-250-cm', 'tables-rectangulaires-2-m-0-60-m', 'chaise-pliante-de-luxe-en-velours-bordeaux'] },
  { titre: 'Le service', slugs: ['maitre-d-hotel'] },
];

const eur = c => (c / 100).toFixed(2).replace('.', ',') + ' €';
const nom = p => String(p.titre || '').replace(/<[^>]*>/g, '').trim();

/* fiches du cours encore en vente */
async function fiches(store, slugs) {
  const L = [];
  for (const s of slugs) { const p = await store.get('produits/' + s); if (p && p.statut !== 'masque' && p.rubrique === RUB) L.push(p); }
  return L;
}

/* prix d'achat du menu = pour chaque cours, le choix le plus cher à l'achat ; null si une fiche n'a pas de prix d'achat */
function coutMenu(parCours) {
  let t = 0;
  for (const L of parCours) {
    if (!L.length) return null;
    if (L.some(p => !(p.coutCents > 0))) return null;
    t += Math.max(...L.map(p => p.coutCents));
  }
  return t;
}
/* valeur à la carte = pour chaque cours, le choix le plus cher à la vente */
const valeurCarte = parCours => parCours.reduce((t, L) => t + Math.max(0, ...L.map(p => p.prixCents || 0)), 0);

async function creerMenusCarte(store) {
  if (await store.get(MIGR)) return false;
  const now = new Date().toISOString();
  const rub = await store.get('rubriques/' + RUB);
  if (!rub) return false;
  for (const m of MENUS) {
    if (await store.get('produits/' + m.slug)) continue;
    const parCours = [];
    for (const [, , , slugs] of m.cours) parCours.push(await fiches(store, slugs));
    if (parCours.some(L => !L.length)) continue;
    const groupes = [], sections = [], cases = m.cases;
    m.cours.forEach(([id, titre, singulier], i) => {
      const L = parCours[i];
      if (L.length === 1) {
        groupes.push({ id, titre: `${titre} · compris`, max: null, exact: false, facultatif: false, compris: true, options: [{ id: L[0].slug, label: nom(L[0]), supCents: 0, coutCents: null, min: null, supDevis: false, photos: [] }] });
      } else {
        groupes.push({ id, titre: `${titre} · 1 au choix`, singulier, max: 1, exact: true, facultatif: false, radio: true, liste: true,
          aide: `${singulier === 'entrée' ? 'La même' : 'Le même'} ${singulier} pour toute la table.`,
          options: L.map(p => ({ id: p.slug, label: nom(p), supCents: 0, coutCents: null, min: null, supDevis: false, photos: p.photos?.[0]?.src ? [p.photos[0].src] : [] })) });
      }
      /* accompagnements gratuits du plat : ceux de la première fiche du cours */
      if (id === 'plat') { const acc = (L[0].groupes || []).find(g => g.id === 'accompagnements'); if (acc) groupes.push(JSON.parse(JSON.stringify(acc))); }
      sections.push({ note: null, apres: null, items: L.map(nom), titre: L.length === 1 ? titre : `${titre} · 1 au choix`, paragraphes: [] });
    });
    const plats = parCours[m.cours.findIndex(c => c[0] === 'plat')];
    const autres = parCours.filter(L => L !== plats).flat();
    const tete = parCours.flat().find(p => p.slug === m.photo);
    const photos = [...(tete ? [tete] : []), ...plats, ...autres].map(p => p.photos?.[0]).filter(ph => ph?.src).filter((ph, i, a) => a.findIndex(x => x.src === ph.src) === i).slice(0, 6).map(ph => ({ src: ph.src, alt: ph.alt || '' }));
    const allergenes = [...new Set(parCours.flat().flatMap(p => p.allergenes || []))];
    const valeur = valeurCarte(parCours);
    const prixCents = Math.max(m.prixCents, Math.ceil((valeur - 90) / 100) * 100 + 90); /* jamais sous la valeur à la carte */
    const doc = {
      id: m.slug, slug: m.slug, rubrique: RUB, autresRubriques: [], sous: '', autresSous: [], rangement: 'buffets',
      titre: m.titre, prixCents, coutCents: coutMenu(parCours), prixTexte: null, unite: 'personne', min: MIN, minimumTexte: `Minimum : ${MIN} personnes`,
      extrait: m.accroche, description: [m.accroche, 'Un menu servi à table, le même pour tous vos invités : vous choisissez l’entrée, le plat et ses accompagnements, ' + (m.cours.some(c => c[0] === 'fromage') ? 'le fromage est compris, ' : '') + 'puis le dessert.'],
      sousPhoto: [m.accroche, '', '**CE QUI EST COMPRIS**', ...m.cours.map(([, titre], i) => `- **${titre}** : ${parCours[i].length === 1 ? nom(parCours[i][0]) : parCours[i].map(nom).join(', ')}.`), '', '**INFOS CLÉS**', `- **Tarif** : ${eur(prixCents)} TTC par personne, ${MIN} personnes minimum.`, '- **Servi à table** : un seul menu pour toute la table ; accompagnements du plat compris.', '- **En option** : personnel de service, art de la table, champagne André Diligent et vins.'],
      sousPhotoAuto: false,
      photos, video: null, groupes, variantes: [], sections, details: [],
      propositions: PROPOSITIONS.map(b => ({ ...b, slugs: [...b.slugs] })),
      formule: { badge: m.badge, cases, bouton: m.bouton, ...(m.vedette ? { vedette: true } : {}) },
      regles: { portee: null, carte: null, adaptationCents: 0, horaire: false, personnel: 'service', packs: true, notePrix: null },
      ordre: m.ordre, statut: 'visible', maison: true, tva: 10, allergenes, allergenesAuto: false, regime: '', aCompleter: false, creeLe: now, updatedAt: now,
    };
    require('./seo').remplirProduit(doc); /* titre et description Google posés automatiquement (améliorables par l'IA ensuite) */
    await store.set('produits/' + m.slug, doc);
  }
  /* titre de la section en tête de la page : « Nos menus servis à table » */
  const T = { ...(rub.titresSections || {}) };
  if (!T.buffets || /buffet/i.test(T.buffets)) T.buffets = 'Nos menus servis à table';
  await store.set('rubriques/' + RUB, { ...rub, titresSections: T });
  await store.set(MIGR, { at: now });
  return true;
}

/* prix d'achat des menus remis à jour à chaque démarrage, d'après les prix d'achat actuels des fiches (pire cas par cours).
   Un prix d'achat tapé à la main sur le menu (champ coutManuel) n'est jamais écrasé. */
async function coutsMenusCarte(store) {
  let change = false;
  for (const m of MENUS) {
    const p = await store.get('produits/' + m.slug);
    if (!p || p.coutManuel) continue;
    const parCours = [];
    for (const g of p.groupes || []) {
      if (g.id === 'accompagnements') continue;
      parCours.push(await fiches(store, (g.options || []).map(o => o.id)));
    }
    const cout = coutMenu(parCours);
    if (cout !== (p.coutCents ?? null)) { await store.set('produits/' + m.slug, { ...p, coutCents: cout, updatedAt: new Date().toISOString() }); change = true; }
  }
  return change;
}

module.exports = { MENUS, PROPOSITIONS, MIN, creerMenusCarte, coutsMenusCarte, coutMenu, valeurCarte };
