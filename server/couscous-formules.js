'use strict';
/* Formules couscous (Jean-Luc, 2026-12-05) : « On garde le couscous végétarien. On rajoute 3 formules : une viande 16,90 €,
   2 viandes 20,90 €, 3 viandes, le royal, 23,90 € ; dans le bon de commande, le client choisit sa viande. »
   - Viandes au choix : agneau, poulet, merguez, boulettes de bœuf (1, 2 ou 3 selon la formule).
   - L'ancienne fiche « Couscous royal » (même adresse) devient la formule 3 viandes ; ses textes de préparation, de livraison
     et ses photos sont gardés.
   - Prix d'achat : montants TTC donnés d'après la consigne de Jean-Luc (pas de pourcentage écrit ici, dépôt public).
   - En complément (proposition sous les choix, non cochée) : vin rosé Gris de Boulaouane, fiche créée dans La cave de Magnolia.
   - Page Couscous party : les formules s'affichent en grandes cartes (badge, viandes, idéal pour, prix, bouton), champ `formule`.
   - Photos des nouvelles formules : Wikimedia Commons, licences libres (voir data/credits-photos.md).
   Créé une fois (_migr/couscousFormules1). */

const VIANDES = [['agneau', 'Agneau'], ['poulet', 'Poulet'], ['merguez', 'Merguez'], ['boulettes-boeuf', 'Boulettes de bœuf']];
const LISTE_VIANDES = 'agneau, poulet, merguez ou boulettes de bœuf';
const VIN = 'gris-de-boulaouane';
const PROPOSITION = { titre: 'Pour accompagner votre couscous', slugs: [VIN] };
const MIN = 6; /* Jean-Luc, 2026-12-05 : « pour tous les couscous, le minimum sera 6 personnes » */

const PH = {
  poulet: { src: '/site/c/couscous-formules/poulet.webp', alt: 'Couscous au poulet, pois chiches et légumes dans un grand plat' },
  mixte: { src: '/site/c/couscous-formules/agneau-merguez.webp', alt: 'Couscous à l’agneau et aux merguez' },
  merguez: { src: '/site/c/couscous-formules/merguez.webp', alt: 'Merguez grillées' },
  agneau: { src: '/site/c/couscous-formules/agneau.webp', alt: 'Couscous à l’agneau et aux légumes' },
  royal: { src: '/site/c/couscous-menus/couscous-royal-sans-logo-20261106.webp.webp', alt: 'Couscous royal généreux aux viandes, légumes et semoule' },
};

/* licences CC BY / CC BY-SA : auteur et licence affichés sous la galerie de la fiche et sous les cartes de la page (champ creditPhotos) */
const CREDIT = 'Photos de couscous au poulet, à l’agneau et aux merguez : Wikimedia Commons (الحمازي, CC BY-SA 4.0 ; Fightallignorance, CC BY-SA 4.0 ; TheGirlsNY, CC BY-SA 2.0 ; Guilhem Vellut, CC BY 2.0).';

const groupeViandes = n => ({
  id: 'viandes', titre: n === 1 ? 'Votre viande' : `Vos ${n} viandes`, singulier: 'viande', max: n, exact: true, facultatif: false,
  ...(n === 1 ? { radio: true, liste: true } : {}),
  aide: n === 1 ? `Une viande au choix : ${LISTE_VIANDES}.` : `Cochez ${n} viandes parmi : ${LISTE_VIANDES}.`,
  options: VIANDES.map(([id, label]) => ({ id, label, supCents: 0, coutCents: null })),
});

const LEGUMES = { note: null, apres: null, items: ['Poivron', 'Navet', 'Fenouil', 'Courgette', 'Carotte', 'Pois chiches', 'Semoule'], titre: 'Légumes & semoule', paragraphes: [] };
const PREPA = { note: null, apres: null, items: [], titre: 'Une préparation traditionnelle', paragraphes: ['Préparé le jour de votre événement à partir de produits frais sélectionnés. Les légumes mijotent longuement dans un bouillon parfumé aux épices orientales.', 'Notre semoule de grain moyen est travaillée selon la tradition pour obtenir des grains légers, réguliers et bien détachés. Un subtil mélange d’épices complète les saveurs.'] };
const sectionViandes = n => ({ note: null, apres: null, items: VIANDES.map(v => v[1]), titre: n === 1 ? 'Votre viande · 1 au choix' : `Vos viandes · ${n} au choix`, paragraphes: [] });

const eur = c => (c / 100).toFixed(2).replace('.', ',') + ' €';
const sousPhoto = (n, prix, phrase) => [
  phrase,
  '',
  '**CE QUI EST COMPRIS**',
  `- **${n === 1 ? 'Une viande au choix' : `${n} viandes au choix`}** : ${LISTE_VIANDES}.`,
  '- **Base servie** : semoule de grain moyen, carottes, navets, courgettes, poivrons, fenouil et pois chiches, bouillon parfumé aux épices.',
  '',
  '**INFOS CLÉS**',
  `- **Tarif** : ${eur(prix)} TTC par personne, ${MIN} personnes minimum.`,
  '- **En option** : vin rosé Gris de Boulaouane, pâtisseries orientales, personnel de service et livraison.',
];

/* Cartes de la page (Jean-Luc, 2026-12-05, 2e version) : plus de « Idéal pour » ni de carte verte, seulement la composition :
   les viandes au choix et la base servie (celle du couscous royal). Ordre : végétarien, 1 viande, 2 viandes, royal. */
const BASE = 'Semoule, carottes, navets, courgettes, poivrons, fenouil et pois chiches, bouillon aux épices';
const formuleDe = n => ({ badge: ['', 'Simple & généreux', 'Équilibré & savoureux', 'Le plus demandé'][n], cases: [[n === 1 ? 'Viande' : 'Viandes', `${n} au choix : ${LISTE_VIANDES}`], ['Servi avec', BASE]], bouton: ['', 'Je choisis 1 viande', 'Je choisis 2 viandes', 'Je choisis le royal'][n] });
const VEGETARIEN = { badge: '100 % végétal', cases: [['Sans viande', 'Légumes et pois chiches, sans viande'], ['Servi avec', BASE]], bouton: 'Je choisis le végétarien' };

/* [slug, titre, prix TTC, achat TTC, nb viandes, ordre, extrait, photos, formule (carte de la page couscous)] */
const FORMULES = [
  ['couscous-une-viande', 'Couscous 1 viande', 1690, 1099, 1, 185.2,
    'Le couscous simple et généreux : semoule, légumes fondants et bouillon épicé, avec la viande de votre choix (agneau, poulet, merguez ou boulettes de bœuf).',
    [PH.poulet, PH.merguez, PH.royal],
    formuleDe(1)],
  ['couscous-mixte', 'Couscous 2 viandes', 2090, 1359, 2, 185.3,
    'Deux viandes au choix pour varier les plaisirs : agneau, poulet, merguez ou boulettes de bœuf, avec semoule, légumes et bouillon épicé.',
    [PH.mixte, PH.poulet, PH.merguez, PH.royal],
    formuleDe(2)],
];
const ROYAL = ['couscous-royal', 'Couscous royal', 2390, 1554, 3, 185.4,
  'Le grand couscous de fête : trois viandes au choix parmi agneau, poulet, merguez et boulettes de bœuf, avec semoule légère, légumes fondants et bouillon parfumé aux épices.',
  null,
  formuleDe(3)];

const vin = now => ({
  id: VIN, slug: VIN, rubrique: 'boissons', autresRubriques: [], sous: '', autresSous: [], rangement: 'vins-roses',
  titre: 'Gris de Boulaouane, vin rosé du Maroc', prixCents: 1590, coutCents: null, prixTexte: null, unite: 'bouteille', min: 1, minimumTexte: null,
  seoTitre: 'Gris de Boulaouane, rosé du Maroc | Magnolia',
  seoDescription: 'Gris de Boulaouane, le rosé frais du Maroc pour accompagner votre couscous : bouteille de 75 cl, 15,90 € TTC, livrée avec votre commande.',
  extrait: 'Le rosé « gris » du Maroc, frais et léger, compagnon classique du couscous. Bouteille de 75 cl.',
  description: ['Le Gris de Boulaouane est le rosé pâle et frais du Maroc, élaboré à partir de cinsault et de grenache : le compagnon classique du couscous et des tajines.', 'Bouteille de 75 cl, servie bien fraîche.'],
  sections: [], details: [], photos: [{ src: 'https://images.pexels.com/photos/4906328/pexels-photo-4906328.jpeg?auto=compress&cs=tinysrgb&w=1200', alt: 'Verre de vin rosé' }],
  video: null, groupes: [], variantes: [], regles: {}, ordre: 32.7, statut: 'visible', maison: false, tva: 20, allergenes: ['Sulfites'], aCompleter: false, createdAt: now, updatedAt: now,
});

async function creerFormulesCouscous(store) {
  if (await store.get('_migr/couscousFormules1')) return false;
  const now = new Date().toISOString();
  if (!(await store.get('produits/' + VIN))) await store.set('produits/' + VIN, vin(now));
  const royal = await store.get('produits/couscous-royal');
  const base = royal || {};
  const autres = (base.sections || []).filter(s => !/^Composition|^Légumes|^Une préparation/i.test(s.titre || ''));
  for (const [slug, titre, prixCents, coutCents, n, ordre, extrait, photos, formule] of FORMULES) {
    if (await store.get('produits/' + slug)) continue;
    await store.set('produits/' + slug, {
      id: slug, slug, rubrique: 'saveurs-du-monde', autresRubriques: [], sous: 'couscous-party', autresSous: [], rangement: 'buffets',
      titre, prixCents, coutCents, prixTexte: null, unite: 'personne', min: MIN, minimumTexte: `Minimum : ${MIN} personnes`,
      extrait, description: [extrait], sousPhoto: sousPhoto(n, prixCents, extrait), sousPhotoAuto: false,
      seoTitre: `${titre} – couscous party | Magnolia Traiteur`,
      seoDescription: `${titre} livré : ${n === 1 ? 'une viande' : `${n} viandes`} au choix (agneau, poulet, merguez, boulettes de bœuf). ${eur(prixCents)} TTC/pers., dès ${MIN} personnes.`,
      photos: photos.map(p => ({ ...p })), video: null,
      groupes: [groupeViandes(n)], variantes: [],
      sections: [sectionViandes(n), LEGUMES, PREPA, ...autres],
      details: [], propositions: [{ ...PROPOSITION, slugs: [...PROPOSITION.slugs] }], formule, creditPhotos: CREDIT,
      regles: base.regles || { portee: null, carte: null, adaptationCents: 0, horaire: false, personnel: 'service', packs: true, notePrix: null },
      ordre, statut: 'visible', maison: true, tva: 10,
      allergenes: base.allergenes || ['Gluten', 'Céleri'], allergenesAuto: false, regime: '', aCompleter: false, creeLe: now, updatedAt: now,
    });
  }
  if (royal) {
    const [, titre, prixCents, coutCents, n, ordre, extrait, , formule] = ROYAL;
    const sections = (royal.sections || []).map(s => /^Composition/i.test(s.titre || '') ? sectionViandes(n) : s);
    if (!sections.some(s => /viande/i.test(s.titre || ''))) sections.unshift(sectionViandes(n));
    const photos = [...(royal.photos || [])];
    for (const p of [PH.agneau, PH.merguez]) if (!photos.some(x => x.src === p.src)) photos.push({ ...p });
    const props = (royal.propositions || []).some(b => (b.slugs || []).includes(VIN)) ? royal.propositions : [...(royal.propositions || []), { ...PROPOSITION, slugs: [...PROPOSITION.slugs] }];
    await store.set('produits/couscous-royal', {
      ...royal, titre, prixCents, coutCents, prixTexte: null, rangement: 'buffets', ordre,
      seoDescription: `Couscous royal livré : 3 viandes au choix (agneau, poulet, merguez, boulettes de bœuf). ${eur(prixCents)} TTC/pers., dès ${MIN} personnes.`,
      extrait, description: [extrait, ...(royal.description || []).slice(1)],
      ...(royal.sousPhoto?.length && !royal.sousPhotoAuto ? {} : { sousPhoto: sousPhoto(n, prixCents, extrait), sousPhotoAuto: false }),
      groupes: [groupeViandes(n), ...(royal.groupes || []).filter(g => g.id !== 'viandes')], sections, photos, propositions: props, formule, creditPhotos: royal.creditPhotos || CREDIT,
      updatedAt: now,
    });
  }
  const veg = await store.get('produits/couscous-vegetarien');
  if (veg) await store.set('produits/couscous-vegetarien', { ...veg, rangement: 'buffets', ordre: 185.1, formule: veg.formule || VEGETARIEN,
    propositions: (veg.propositions || []).some(b => (b.slugs || []).includes(VIN)) ? veg.propositions : [...(veg.propositions || []), { ...PROPOSITION, slugs: [...PROPOSITION.slugs] }], updatedAt: now });
  await store.set('_migr/couscousFormules1', { at: now });
  return true;
}

/* 2e passage (Jean-Luc, 2026-12-05) : ordre végétarien → 1 viande → 2 viandes → royal, « Couscous mixte » devient « Couscous 2 viandes »
   (et « une viande » → « 1 viande »), cartes sans « Idéal pour » ni vert, base servie sur chaque fiche. Adresses inchangées. Une fois. */
async function retouchesFormulesCouscous(store) {
  if (await store.get('_migr/couscousFormules2')) return false;
  const now = new Date().toISOString();
  const M = { 'couscous-vegetarien': [null, 185.1, VEGETARIEN, 0], 'couscous-une-viande': ['Couscous 1 viande', 185.2, formuleDe(1), 1], 'couscous-mixte': ['Couscous 2 viandes', 185.3, formuleDe(2), 2], 'couscous-royal': [null, 185.4, formuleDe(3), 3] };
  for (const [slug, [titre, ordre, formule, n]] of Object.entries(M)) {
    const p = await store.get('produits/' + slug); if (!p) continue;
    const ancien = p.titre;
    const q = { ...p, ordre, formule, updatedAt: now };
    if (titre && /^Couscous (mixte|une viande)$/i.test(ancien || '')) {
      q.titre = titre;
      if (q.seoTitre) q.seoTitre = q.seoTitre.replace(ancien, titre);
      if (q.seoDescription) q.seoDescription = q.seoDescription.replace(ancien, titre);
    }
    if (Array.isArray(q.sousPhoto)) q.sousPhoto = q.sousPhoto.map(l => /^- \*\*Semoule et légumes\*\*/.test(l) ? '- **Base servie** : semoule de grain moyen, carottes, navets, courgettes, poivrons, fenouil et pois chiches, bouillon parfumé aux épices.' : l);
    if (n && Array.isArray(q.sousPhoto) && !q.sousPhoto.some(l => /Base servie/.test(l))) q.sousPhoto = [...q.sousPhoto, '- **Base servie** : semoule de grain moyen, carottes, navets, courgettes, poivrons, fenouil et pois chiches, bouillon parfumé aux épices.'];
    await store.set('produits/' + slug, q);
  }
  await store.set('_migr/couscousFormules2', { at: now });
  return true;
}

/* Minimum 6 personnes sur les 4 couscous (Jean-Luc, 2026-12-05), textes « 10 personnes » corrigés. Une fois. */
async function minimumCouscous(store) {
  if (await store.get('_migr/couscousMin6')) return false;
  const now = new Date().toISOString();
  const fix = t => typeof t === 'string' ? t.replace(/\b10 personnes/g, `${MIN} personnes`) : t;
  for (const slug of ['couscous-vegetarien', 'couscous-une-viande', 'couscous-mixte', 'couscous-royal']) {
    const p = await store.get('produits/' + slug); if (!p) continue;
    await store.set('produits/' + slug, { ...p, min: MIN, minimumTexte: `Minimum : ${MIN} personnes`, seoDescription: fix(p.seoDescription),
      sousPhoto: Array.isArray(p.sousPhoto) ? p.sousPhoto.map(fix) : p.sousPhoto, updatedAt: now });
  }
  await store.set('_migr/couscousMin6', { at: now });
  return true;
}

module.exports = { minimumCouscous, retouchesFormulesCouscous, BASE, CREDIT, creerFormulesCouscous, VIANDES, FORMULES, ROYAL, VIN };
