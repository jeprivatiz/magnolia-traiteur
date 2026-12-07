'use strict';
/* Buffet tout sucré (Jean-Luc, 2026-12-04) : « que des mini-pièces sucrées, avec une animation au choix : fontaine à chocolat,
   barbe à papa, churros ou gaufres ; 8 pièces sucrées par personne ; 23,90 € par personne » (et non 19,90 €).
   - Rubrique Cocktails & buffets français, et aussi dans Animations sucrées & desserts (section Animations).
   - 10 personnes minimum (règle des buffets). L'animation se choisit dans une liste déroulante (groupe radio + liste).
   - Photos : seulement des photos déjà sur le site (assortiment de mignardises, buffet de desserts, puis la photo actuelle
     de chaque fiche animation), vraies photos sans texte ni logo.
   - La formule de Gestion des plateaux n'est PAS créée : Jean-Luc la fait lui-même.
   - dessertSeul : jamais proposé comme repas par le compositeur « Nous composons votre cocktail ou buffet ».
   Créé une fois (_migr/buffetToutSucre2). */

const SLUG = 'buffet-tout-sucre';
const NOM = 'Buffet tout sucré avec une animation'; /* nom donné par Jean-Luc (2026-12-04), adresse buffet-tout-sucre gardée */
const PRIX = 2390;
const PIECES = 8;
const MIN = 10;

/* [id, libellé, fiche animation dont on reprend la photo, photo de secours, texte de la photo] */
const ANIMATIONS = [
  ['fontaine-chocolat', 'Fontaine à chocolat', 'animation-fontaine-a-chocolat', 'https://images.pexels.com/photos/38431059/pexels-photo-38431059.jpeg?auto=compress&cs=tinysrgb&w=1600', 'Fontaine à chocolat'],
  ['barbe-a-papa', 'Barbe à papa', 'animation-barbe-a-papa-a-volonte', 'https://images.pexels.com/photos/30808951/pexels-photo-30808951.jpeg?auto=compress&cs=tinysrgb&w=1600', 'Barbe à papa qui se forme dans la machine'],
  ['churros', 'Churros', 'stand-de-churros', 'https://images.pexels.com/photos/36361401/pexels-photo-36361401.jpeg?auto=compress&cs=tinysrgb&w=1600', 'Churros et sauce chocolat'],
  ['gaufres', 'Gaufres', 'animation-de-gaufre', '/site/c/gaufres-20261101.webp.webp', 'Gaufres préparées devant les invités'],
];
const PHOTOS_DEBUT = [
  { src: '/site/c/cocktail7-photos/assortiment-sucre.webp.webp', alt: 'Assortiment de mini-pièces sucrées : éclairs, tartelettes, opéras et entremets' },
  { src: '/site/c/douceurs/pyramide-macarons-2.webp', alt: 'Pyramide de macarons colorés' },
  { src: '/site/c/desserts-bandeau.webp', alt: 'Buffet de desserts sur présentoirs argentés' },
];

/* Jean-Luc (2026-12-04) : « le client devra rajouter le prix de l'animateur ». L'animateur est proposé sous les choix, déjà coché
   (proposition `coche`), avec son prix horaire repris de sa fiche ; la description le dit clairement. */
const ANIMATEUR = 'animateur-trice-animations-sucrees-et-salees';
const LIGNE_ANIMATEUR_ANCIENNE = '- **Animateur et livraison** : en supplément (personnel de service à ajouter ci-dessous).';
const eur = c => (c / 100).toFixed(2).replace('.', ',') + ' €';
const ligneAnimateur = a => `- **Animateur de l’animation** : à ajouter, ${a?.prixCents ? `${eur(a.prixCents)} TTC de l’heure, ${Math.max(1, +a.min || 1)} heures minimum` : 'au tarif horaire'} (déjà proposé et coché sous les choix). **Livraison** : en supplément.`;
const AIDE = 'Une animation au choix, comprise dans le prix. L’animateur qui la tient est à ajouter (proposé plus bas).';
const PROPOSITION = { titre: 'L’animateur de votre animation (à ajouter)', slugs: [ANIMATEUR], coche: true };

/* vidéo en premier (Jean-Luc, 2026-12-04 : « si tu as une animation vidéo, mets-la en première ») : l'animation churros du site */
const VIDEO = { src: '/site/v/animations/churros.mp4', poster: '/site/v/animations/churros.jpg' };

const EXTRAIT = `${PIECES} mini-pièces sucrées par personne et une animation sucrée au choix : fontaine à chocolat, barbe à papa, churros ou gaufres.`;
const SOUS_PHOTO = [
  'Un buffet 100 % sucré pour finir la fête en beauté, ou pour un goûter, un anniversaire ou une pause gourmande.',
  '',
  '**CE QUI EST COMPRIS**',
  `- **${PIECES} mini-pièces sucrées par personne** : éclairs, tartelettes, opéras, entremets et petits fours variés.`,
  '- **Une animation sucrée au choix** : fontaine à chocolat, barbe à papa, churros ou gaufres.',
  '',
  '**INFOS CLÉS**',
  `- **Tarif** : 23,90 € TTC par personne, ${MIN} personnes minimum.`,
  LIGNE_ANIMATEUR_ANCIENNE,
];

function fiche(photosAnim, now) {
  return {
    id: SLUG, slug: SLUG, rubrique: 'cocktails-buffets', autresRubriques: ['douceurs'], rangements: { douceurs: 'animations' }, rangement: 'animations',
    titre: NOM, prixCents: PRIX, coutCents: null, prixTexte: null, unite: 'personne', min: MIN, minimumTexte: `Minimum : ${MIN} personnes`,
    extrait: EXTRAIT, description: [EXTRAIT],
    seoTitre: 'Buffet tout sucré avec une animation | Magnolia',
    seoDescription: 'Buffet tout sucré : 8 mini-pièces sucrées par personne + une animation au choix. 23,90 € TTC/pers., dès 10 personnes, livré en Île-de-France.', sousPhoto: SOUS_PHOTO.slice(), sousPhotoAuto: false,
    photos: [...PHOTOS_DEBUT, ...photosAnim].map(p => ({ ...p })), video: { ...VIDEO },
    groupes: [
      { id: 'animation', titre: 'Votre animation sucrée', radio: true, liste: true, max: 1, exact: true, facultatif: false,
        aide: AIDE,
        options: ANIMATIONS.map(([id, label]) => ({ id, label, supCents: 0, coutCents: null })) },
      { id: 'compris', titre: 'Compris dans la formule', max: null, exact: false, facultatif: false, compris: true,
        options: [{ id: 'mini-pieces', label: `${PIECES} mini-pièces sucrées par personne`, supCents: 0, coutCents: null },
          { id: 'animation', label: 'Une animation sucrée au choix', supCents: 0, coutCents: null }] },
    ],
    variantes: [], sections: [], details: [],
    propositions: [{ ...PROPOSITION, slugs: [...PROPOSITION.slugs] }],
    regles: { portee: null, carte: null, adaptationCents: 0, horaire: false, personnel: 'service', packs: true, notePrix: null },
    dessertSeul: true, ordre: 10.5, statut: 'visible', maison: true, tva: 10,
    allergenes: ['Gluten', 'Œufs', 'Soja', 'Lait', 'Fruits à coque'], allergenesAuto: false, regime: '', aCompleter: false,
    creeLe: now, updatedAt: now,
  };
}

/* 2e passage (2026-12-04) : sur le site en ligne, Jean-Luc avait déjà créé « Buffet tout sucré » par Gestion des plateaux ›
   « Créer la formule » : une fiche vide (sans prix, masquée), que le 1er passage n'avait pas touchée. Une fiche vide ou
   masquée sans prix est complétée (ses photos éventuelles gardées à la suite) ; une fiche avec un prix n'est jamais réécrite. */
async function creerBuffetToutSucre(store) {
  if (await store.get('_migr/buffetToutSucre2')) return false;
  const now = new Date().toISOString();
  const avant = await store.get('produits/' + SLUG);
  if (!avant || avant.prixCents == null) {
    const photosAnim = [];
    for (const [, , slug, secours, alt] of ANIMATIONS) {
      const p = await store.get('produits/' + slug);
      photosAnim.push({ src: p?.photos?.[0]?.src || secours, alt });
    }
    const f = fiche(photosAnim, now);
    if (avant) {
      const deja = new Set(f.photos.map(x => x.src));
      f.photos.push(...(avant.photos || []).filter(x => x?.src && !deja.has(x.src)));
      Object.assign(f, { id: avant.id || SLUG, creeLe: avant.creeLe || avant.createdAt || now });
    }
    await store.set('produits/' + SLUG, f);
  }
  await store.set('_migr/buffetToutSucre2', { at: now, complete: !!avant });
  return true;
}

/* 3e passage (2026-12-04) : animateur à ajouter, proposé et coché, prix dans la description (fiche déjà en ligne) */
async function animateurBuffetToutSucre(store) {
  if (await store.get('_migr/buffetToutSucre3')) return false;
  const p = await store.get('produits/' + SLUG), a = await store.get('produits/' + ANIMATEUR);
  if (p) {
    const ligne = ligneAnimateur(a);
    const sp = (p.sousPhoto || []).map(l => l === LIGNE_ANIMATEUR_ANCIENNE ? ligne : l);
    if (!sp.includes(ligne)) sp.push(ligne);
    const props = (p.propositions || []).some(b => (b.slugs || []).includes(ANIMATEUR)) ? p.propositions : [...(p.propositions || []), { ...PROPOSITION, slugs: [...PROPOSITION.slugs] }];
    const groupes = (p.groupes || []).map(g => g.id === 'animation' && g.aide === 'Une animation au choix, comprise dans le prix.' ? { ...g, aide: AIDE } : g);
    await store.set('produits/' + SLUG, { ...p, sousPhoto: sp, propositions: props, groupes, updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/buffetToutSucre3', { at: new Date().toISOString() });
  return true;
}

/* 4e passage (2026-12-04) : nom « Buffet tout sucré avec une animation », vidéo churros en premier, macarons dans la galerie */
async function videoBuffetToutSucre(store) {
  if (await store.get('_migr/buffetToutSucre4')) return false;
  const p = await store.get('produits/' + SLUG);
  if (p) {
    const photos = [...(p.photos || [])];
    if (!photos.some(x => x?.src === PHOTOS_DEBUT[1].src)) photos.splice(Math.min(1, photos.length), 0, { ...PHOTOS_DEBUT[1] });
    await store.set('produits/' + SLUG, { ...p, titre: p.titre === 'Buffet tout sucré' ? NOM : p.titre, video: p.video?.src ? p.video : { ...VIDEO }, photos,
      ...(/^Buffet tout sucré – mignardises/.test(p.seoTitre || '') ? { seoTitre: 'Buffet tout sucré avec une animation | Magnolia' } : {}), updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/buffetToutSucre4', { at: new Date().toISOString() });
  return true;
}

/* 5e passage (2026-12-04) : Jean-Luc a réécrit la fiche dans le back-office (ses textes, son nom) et l'enregistrement a vidé
   photos, vidéo, liste des animations et animateur. On remet seulement ce qui manque ; ses textes ne sont jamais touchés. */
async function completerBuffetToutSucre(store) {
  if (await store.get('_migr/buffetToutSucre5')) return false;
  const p = await store.get('produits/' + SLUG), a = await store.get('produits/' + ANIMATEUR);
  if (p) {
    const q = { ...p };
    if (!(q.photos || []).length) {
      const photosAnim = [];
      for (const [, , slug, secours, alt] of ANIMATIONS) { const x = await store.get('produits/' + slug); photosAnim.push({ src: x?.photos?.[0]?.src || secours, alt }); }
      q.photos = [...PHOTOS_DEBUT, ...photosAnim].map(x => ({ ...x }));
    }
    if (!q.video?.src) q.video = { ...VIDEO };
    if (!(q.groupes || []).some(g => g.id === 'animation')) q.groupes = [fiche([], '').groupes[0], ...(q.groupes || [])];
    if (!(q.propositions || []).some(b => (b.slugs || []).includes(ANIMATEUR))) q.propositions = [...(q.propositions || []), { ...PROPOSITION, slugs: [...PROPOSITION.slugs] }];
    if (!(q.sousPhoto || []).some(l => /animateur/i.test(l))) q.sousPhoto = [...(q.sousPhoto || []), '', ligneAnimateur(a)];
    await store.set('produits/' + SLUG, { ...q, updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/buffetToutSucre5', { at: new Date().toISOString() });
  return true;
}

/* 6e passage (Jean-Luc, 2026-12-04 : « que buffet tout sucré avec une animation soit en dernier ») : positions de Cocktails &
   buffets fixées dans l'ordre actuel du site, le buffet tout sucré à la fin (modifiable ensuite : Catalogue › 🔢 Ordre sur le site) */
async function dernierBuffetToutSucre(store) {
  if (await store.get('_migr/buffetToutSucre6')) return false;
  const { ordreDans } = require('./catalogue'), R = 'cocktails-buffets';
  const L = (await store.list('produits')).map(d => ({ id: d.id, p: d.data })).filter(x => x.p?.slug && x.p.statut !== 'masque' && (x.p.rubrique === R || (x.p.autresRubriques || []).includes(R)))
    .map((x, i) => ({ ...x, i })).sort((a, b) => (b.p.maison ? 1 : 0) - (a.p.maison ? 1 : 0) || (a.p.ordre ?? 0) - (b.p.ordre ?? 0) || a.i - b.i)
    .map((x, i) => ({ ...x, i })).sort((a, b) => ordreDans(a.p, R) - ordreDans(b.p, R) || a.i - b.i);
  const k = L.findIndex(x => x.p.slug === SLUG);
  if (k >= 0) { L.push(L.splice(k, 1)[0]); for (const [i, x] of L.entries()) await store.set('produits/' + x.id, { ...x.p, ordres: { ...(x.p.ordres || {}), [R]: i + 1 } }); }
  await store.set('_migr/buffetToutSucre6', { at: new Date().toISOString(), n: L.length });
  return true;
}

/* 7e passage (Jean-Luc, 2026-12-07 : « retire-le de Cocktail et buffet français, tu le mets dans les animations sucrées » et
   « la photo qui tourne ne doit pas être la même que celle de l'animation churros ») :
   - rubrique principale = Animations sucrées (/douceurs), section Animations ; plus du tout dans Cocktails & buffets.
     L'ancienne adresse /cocktails-buffets/buffet-tout-sucre renvoie (301) vers /douceurs/buffet-tout-sucre (route produit).
   - vidéo : montage mini-pièces sucrées → fontaine à chocolat → barbe à papa → gaufres (vidéos Pexels déjà sur le site, sources dans
     data/credits-videos-animations.md) au lieu de la vidéo churros de la fiche Stand de churros ; la photo churros de cette
     fiche (Pexels 36361401) sort aussi de la galerie. Une vidéo choisie à la main au back-office (autre que churros) est gardée. */
const VIDEO2 = { src: '/site/v/animations/buffet-sucre.mp4', poster: '/site/v/animations/buffet-sucre.jpg' };
const PHOTO_CHURROS = /pexels-photo-36361401/;
async function douceursBuffetToutSucre(store) {
  if (await store.get('_migr/buffetToutSucre7')) return false;
  const p = await store.get('produits/' + SLUG);
  if (p) {
    const ordres = { ...(p.ordres || {}) }; delete ordres['cocktails-buffets'];
    const autres = (p.autresRubriques || []).filter(r => r !== 'cocktails-buffets' && r !== 'douceurs');
    const rangements = { ...(p.rangements || {}) }; delete rangements.douceurs;
    const photos = (p.photos || []).filter(x => !PHOTO_CHURROS.test(x?.src || ''));
    const video = !p.video?.src || /\/churros\.mp4/.test(p.video.src) ? { ...VIDEO2 } : p.video;
    await store.set('produits/' + SLUG, { ...p, rubrique: 'douceurs', autresRubriques: autres, rangement: 'animations', rangements, ordres,
      photos: photos.length ? photos : p.photos, video, updatedAt: new Date().toISOString() });
  }
  await store.set('_migr/buffetToutSucre7', { at: new Date().toISOString() });
  return true;
}

/* 8e passage (Jean-Luc, 2026-12-07 : « rajoute une définition qui puisse s'afficher sur la vignette, tu mets une phrase ») :
   la vignette affiche l'extrait (110 caractères), vide sur la fiche en ligne. Posé seulement s'il est vide. */
const PHRASE_VIGNETTE = '8 mini-pièces sucrées par personne et une animation au choix pour finir la fête en douceur.';
async function phraseBuffetToutSucre(store) {
  if (await store.get('_migr/buffetToutSucre8')) return false;
  const p = await store.get('produits/' + SLUG);
  if (p && !String(p.extrait || '').trim()) await store.set('produits/' + SLUG, { ...p, extrait: PHRASE_VIGNETTE, updatedAt: new Date().toISOString() });
  await store.set('_migr/buffetToutSucre8', { at: new Date().toISOString() });
  return true;
}

module.exports = { PHRASE_VIGNETTE, phraseBuffetToutSucre, VIDEO2, douceursBuffetToutSucre, dernierBuffetToutSucre, completerBuffetToutSucre, VIDEO, videoBuffetToutSucre, ANIMATEUR, ligneAnimateur, animateurBuffetToutSucre, SLUG, NOM, PRIX, PIECES, MIN, ANIMATIONS, PHOTOS_DEBUT, fiche, creerBuffetToutSucre };
