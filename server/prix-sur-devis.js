'use strict';
/* Tableau des prestations encore « Sur devis » rempli par la direction (Jean-Luc, 2026-12-12) : prix de vente TTC,
   prix d'achat HT et formats (pièces montées en 30 / 50 / 80 parts, pyramide de macarons en 7 ou 10 étages,
   packs son et lumière, formules de chanteurs…).
   - Une seule fois (_migr/prixSurDevis1) ; ensuite tout se retouche au back-office.
   - Seulement sur une fiche ENCORE sans prix (prixCents vide) : une fiche dont le prix a été fixé depuis n'est jamais écrasée.
   - Prix d'achat stocké TTC comme au back-office : achat HT × (1 + TVA de la fiche).
   - Formats : groupe à choix unique (radio, exact) ; le prix de base = le plus petit format, les autres en supplément,
     avec le supplément de prix d'achat (coutCents de l'option) quand il est connu, sinon vide (« manquant » sur la marge).
   - Phrases « sur devis » retirées de l'accroche et de la description des fiches mises à prix. */

const euro = c => (c / 100).toLocaleString('fr-FR', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 }).replace(/ | /g, ' ') + ' € TTC';

/* formats : [id, libellé, prix TTC en centimes, achat HT en euros ou null] — le 1er est le prix de base */
const fmt = (id, label, ttc, achatHt) => ({ id, label, ttc, achatHt });

const PIECE_MONTEE_STD = [fmt('30-parts', '30 parts', 23100, 121.25), fmt('50-parts', '50 parts', 30800, 159.17), fmt('80-parts', '80 parts', 38500, 204.66)];

/* [slug, réglages] : ttc = prix de vente TTC (centimes), achatHt = prix d'achat HT (euros), unite, min, formats, ... */
const LIGNES = [
  ['petit-cocktail-magnolia-18-pieces-salees-et-sucrees', { ttc: 3289, achatHt: 14, unite: 'personne', min: 10 }],
  ['la-belle-toscane-pates-conchiglie-tomates-cerises-filet-de-poulet-roti-fromage-italien-et-', { ttc: 4499, achatHt: 28.76, unite: 'plat de 2,8 kg', min: 1 }],
  ['mini-pennes-a-l-italienne-tomates-fraiches-mozzarella-basilic-olives-noires-huile-d-olive-', { ttc: 3619, achatHt: 20, unite: 'plat de 2 kg', min: 1 }],
  ['bar-a-cocktails-4-h-au-cocktail', { ttc: 828, achatHt: 4, unite: 'cocktail', min: 30 }],
  ['bar-a-shots-a-volonte-1-h-30', { ttc: 70800, achatHt: 359, unite: 'forfait', min: 1, detail: 'Forfait pour 30 personnes : 1 h 30, deux alcools au choix, barman et matériel compris.' }],
  ['gobelet-reutilisable-a-biere-50-cl', { ttc: 60, achatHt: 0.10, unite: 'gobelet', min: 1 }],
  ['open-bar-alcools-forts-a-volonte-5-h', { ttc: 3360, achatHt: 13, unite: 'personne', min: 1 }],
  ['sangria-maison-au-litre', { ttc: 1800, achatHt: 8, unite: 'litre', min: 1 }],
  ['buffet-vegetarien', { ttc: 3069, achatHt: 15, unite: 'personne', min: 30 }],
  ['grand-cocktail-dinatoire-vegetarien-sale-et-sucre', { ttc: 4059, achatHt: 25, unite: 'personne', min: 20 }],
  ['petit-cocktail-vegetarien-14-pieces-salees', { ttc: 2299, achatHt: 12, unite: 'personne', min: 10 }],
  ['stand-show-a-volonte-pieces-chaudes', { unite: 'personne', min: 30, titreFormats: 'Votre formule', formats: [
    fmt('complement', 'En complément de votre cocktail ou buffet Magnolia · 9,79 € TTC par personne', 979, null),
    fmt('seul', 'Stand commandé seul · 18,59 € TTC par personne', 1859, null)] }],
  ['mini-bar-a-bonbons-sur-presentoir', { ttc: 17880, achatHt: 70, unite: 'location', min: 1 }],
  ['piece-montee-bella-rosa', { unite: 'pièce montée', min: 1, titreFormats: 'Nombre de parts', formats: PIECE_MONTEE_STD,
    detail: 'Parfum, crème et couleur des fleurs à préciser à la commande.',
    extrait: 'Pièce montée Bella Rosa en 30, 50 ou 80 parts. Vous choisissez le parfum, la crème et la couleur des fleurs.' }],
  ['piece-montee-elegance', { unite: 'pièce montée', min: 1, titreFormats: 'Nombre de parts',
    formats: [fmt('30-parts', '30 parts', 30800, 159.17), fmt('50-parts', '50 parts', 46200, 242.58), fmt('80-parts', '80 parts', 61600, 318.41)],
    detail: 'Parfum, crème et couleur du ruban à préciser à la commande.',
    extrait: 'Pièce montée Élégance en 30, 50 ou 80 parts. Vous choisissez le parfum, la crème et la couleur du ruban.' }],
  ['piece-montee-romantica', { unite: 'pièce montée', min: 1, titreFormats: 'Nombre de parts', formats: PIECE_MONTEE_STD,
    detail: 'Parfum, crème, couleur des fleurs et du ruban à préciser à la commande.',
    extrait: 'Pièce montée Romantica en 30, 50 ou 80 parts. Vous choisissez le parfum, la crème, la couleur des fleurs et du ruban.' }],
  ['pyramide-de-macarons', { unite: 'pyramide', min: 1, titreFormats: 'Taille de la pyramide',
    formats: [fmt('7-etages', '91 macarons (7 étages)', 25190, 121.25), fmt('10-etages', '191 macarons (10 étages)', 40590, 204.66)],
    detail: 'Couleurs des macarons à préciser à la commande.',
    extrait: 'Pyramide de macarons de 91 macarons (7 étages) ou 191 macarons (10 étages), aux couleurs de votre réception.' }],
  ['sorbetiere-a-l-ancienne-location-seule', { ttc: 5880, achatHt: 5, unite: 'location', min: 1 }],
  ['stand-de-sorbet-coco-a-l-ancienne-avec-hotesse', { ttc: 31900, achatHt: 102, unite: 'forfait', min: 1 }],
  ['stand-de-sorbet-coco-sans-hotesse', { ttc: 10680, achatHt: 43, unite: 'forfait', min: 1 }],
  ['bain-marie-chafing-dish-premier-modele', { ttc: 5988, achatHt: 15, unite: 'location', min: 1 }],
  ['decoration', { ttc: 5880, achatHt: 10, unite: 'forfait', min: 1 }],
  ['nappe-rectangulaire-170-250-cm', { ttc: 3480, achatHt: 15, unite: 'nappe', min: 1 }],
  ['set-de-vaisselle-complet-par-personne', { ttc: 759, achatHt: 2, unite: 'personne', min: 1 }],
  ['set-de-vaisselle-sans-verrerie-par-personne', { ttc: 588, achatHt: 1.2, unite: 'personne', min: 1 }],
  ['table-rectangulaire-200-60-cm-6-a-8-personnes', { ttc: 1920, achatHt: 1.2, unite: 'table', min: 1 }],
  ['air-hockey', { ttc: 46800, achatHt: 280, unite: 'location', min: 1 }],
  ['ambiance-lumiere-et-sonorisation', { unite: 'forfait', min: 1, titreFormats: 'Votre formule son et lumière', formats: [
    fmt('lumiere-4en1', 'Jeux de lumière 4 en 1 · 46,80 € TTC', 4680, 10),
    fmt('led-batterie', 'Pack de 4 projecteurs LED sur batterie · 94,80 € TTC', 9480, 20),
    fmt('lumiere-fumee', 'Pack lumière tout-en-un avec fumée · 106,80 € TTC', 10680, null),
    fmt('lumiere-50', 'Pack jeux de lumière jusqu’à 50 personnes · 142,80 € TTC', 14280, null),
    fmt('son-250', 'Sonorisation seule, 10 à 250 personnes · 310,80 € TTC', 31080, null),
    fmt('dj-150', 'DJ + son + lumières, 10 à 150 personnes · 838,80 € TTC', 83880, 300),
    fmt('son-500', 'Sonorisation seule, 250 à 500 personnes · 948 € TTC', 94800, 500),
    fmt('dj-250-plus', 'DJ + son + lumières, plus de 250 personnes · 1 428 € TTC', 142800, 800),
    fmt('dj-250', 'DJ + son + lumières, 150 à 250 personnes · 1 558,80 € TTC', 155880, 350),
    fmt('son-lumiere-1000', 'Son + lumières, 500 à 1 000 personnes · 2 388 € TTC', 238800, 1500),
    fmt('son-300-500', 'Sonorisation seule, 300 à 500 personnes · 2 748 € TTC', 274800, 1800)] }],
  ['animations-pour-enfants', { ttc: 42000, achatHt: 200, unite: 'forfait', min: 1, detail: 'Animation de 4 h pour les enfants de 3 à 8 ans.' }],
  ['baby-foot-bonzini-b90', { ttc: 18000, achatHt: 150, unite: 'location', min: 1 }],
  ['billard', { ttc: 46800, achatHt: 224, unite: 'location', min: 1 }],
  ['blind-test', { ttc: 94800, achatHt: 505, unite: 'forfait', min: 1 }],
  ['casino', { ttc: 264000, achatHt: 1500, unite: 'forfait', min: 1 }],
  ['chanteurs-et-chanteuses', { unite: 'forfait', min: 1, tva: 5.5, titreFormats: 'Votre formule', formats: [
    fmt('duo-guitare-voix', 'Duo guitariste-voix · 727,95 € TTC', 72795, 500),
    fmt('duo-jazz', 'Duo de musiciens de jazz, 1 h · 1 160,50 € TTC', 116050, 800),
    fmt('trio-jazz', 'Trio de jazz, 1 h · 2 099,45 € TTC', 209945, 1200),
    fmt('quatuor-jazz', 'Quatuor de jazz, 1 h · 2 732,45 € TTC', 273245, 2000)] }],
  ['chateau-gonflable-crocodile-grand-format', { ttc: 70800, achatHt: 266, unite: 'location', min: 1 }],
  ['chateau-gonflable-crocodile-petit-format', { ttc: 33600, achatHt: 150, unite: 'location', min: 1 }],
  ['cible-de-flechettes-electronique', { ttc: 7080, achatHt: 0, unite: 'location', min: 1 }],
  ['hermine-animatrice-pour-les-enfants-de-3-a-8-ans', { ttc: 42000, achatHt: 200, unite: 'forfait', min: 1, titre: 'Animatrice pour enfants (3 à 8 ans)' }],
  ['jeux-de-lumiere', { unite: 'forfait', min: 1, titreFormats: 'Votre pack', formats: [
    fmt('4en1', 'Jeux de lumière 4 en 1 · 46,80 € TTC', 4680, 10),
    fmt('50-personnes', 'Pack plus important, jusqu’à 50 personnes · 142,80 € TTC', 14280, null)] }],
  ['livre-d-or-audio-telephone-a-messages', { ttc: 29900, achatHt: 80, unite: 'location', min: 1 }],
  ['photobooth-borne-photo-avec-impressions', { ttc: 58800, achatHt: 300, unite: 'location', min: 1 }],
  ['puissance-4-geant', { ttc: 4680, achatHt: 0, unite: 'location', min: 1 }],
  ['table-de-ping-pong', { ttc: 22800, achatHt: 150, unite: 'location', min: 1 }],
  ['taureau-mecanique', { ttc: 106800, achatHt: 700, unite: 'location', min: 1 }],
  ['videobooth-a-360', { ttc: 106800, achatHt: 500, unite: 'location', min: 1 }],
  ['cuiseur-a-riz-professionnel', { ttc: 5880, achatHt: 5, unite: 'location', min: 1 }],
  ['etuve-chauffante-ventilee-10-niveaux', { ttc: 58800, achatHt: 10, unite: 'location', min: 1 }],
  ['four-a-pizza', { ttc: 11880, achatHt: 40, unite: 'location', min: 1 }],
];

/* lignes du tableau laissées « Sur devis » : pas de prix dans le tableau */
const SANS_PRIX = ['votre-evenement-sur-mesure', 'chicken-tikka-salade-poulet-marine-tomates-concombre-et-salade-indien',
  'lassi-boisson-traditionnelle-au-yaourt-a-differents-parfums-indien', 'malai-flan-indien-a-la-rose-fait-maison-indien',
  'ecran-led', 'formule-live-band', 'mise-en-lumiere-du-lieu'];

const achatTtc = (ht, tva) => ht == null ? null : Math.round(ht * 100 * (1 + tva / 100));

const SUR_DEVIS = /sur devis|à confirmer|à définir/i;
/* retire les phrases qui parlent de « sur devis » (accroche, description, description sous le prix) */
function sansSurDevis(t) {
  if (typeof t !== 'string' || !SUR_DEVIS.test(t)) return t;
  return t.split(/(?<=[.!?])\s+/).filter(ph => !SUR_DEVIS.test(ph)).join(' ').trim();
}

function fiche(p, r) {
  const tva = r.tva ?? (+p.tva || 10);
  const n = { ...p, tva, unite: r.unite || p.unite, min: r.min ?? p.min ?? 1, prixTexte: null, prixAffiche: null, aCompleter: false, updatedAt: new Date().toISOString() };
  if (SUR_DEVIS.test(p.minimumTexte || '')) n.minimumTexte = null;
  if (r.formats) {
    const [base, ...autres] = r.formats, coutBase = achatTtc(base.achatHt, tva);
    n.prixCents = base.ttc;
    n.coutCents = coutBase;
    const ancien = (p.groupes || []).filter(g => g.id !== 'format');
    n.groupes = [{ id: 'format', titre: r.titreFormats || 'Votre choix', radio: true, max: 1, exact: true, options: r.formats.map((f, i) => {
      const cout = achatTtc(f.achatHt, tva);
      return { id: f.id, label: /€/.test(f.label) ? f.label : `${f.label} · ${euro(f.ttc)}`, supCents: f.ttc - base.ttc,
        coutCents: i === 0 ? 0 : cout == null || coutBase == null ? null : cout - coutBase };
    }) }, ...ancien];
    n.variantes = [];
  } else {
    n.prixCents = r.ttc;
    n.coutCents = achatTtc(r.achatHt, tva);
  }
  if (r.titre) {
    const vieux = p.titre;
    n.titre = r.titre;
    for (const k of ['seoTitre', 'seoDescription']) if (typeof p[k] === 'string' && vieux) n[k] = p[k].split(vieux).join(r.titre);
  }
  const ext = r.extrait || sansSurDevis(p.extrait);
  n.extrait = ext || p.extrait;
  if (Array.isArray(p.description)) {
    const d = p.description.map(sansSurDevis).filter(Boolean);
    n.description = r.extrait && !d.includes(r.extrait) ? [r.extrait, ...d] : d.length ? d : [n.extrait].filter(Boolean);
  }
  if (Array.isArray(p.sousPhoto)) n.sousPhoto = p.sousPhoto.map(l => sansSurDevis(l)).filter((l, i, a) => l !== '' || (i > 0 && a[i - 1] !== ''));
  else if (typeof p.sousPhoto === 'string') n.sousPhoto = sansSurDevis(p.sousPhoto);
  if (r.detail && !(p.details || []).includes(r.detail)) n.details = [r.detail, ...(p.details || [])];
  return n;
}

async function initPrixSurDevis(store) {
  if (await store.get('_migr/prixSurDevis1')) return null;
  const bilan = { misAPrix: [], dejaPrix: [], introuvables: [], sansPrix: SANS_PRIX };
  for (const [slug, r] of LIGNES) {
    const p = await store.get('produits/' + slug);
    if (!p) { bilan.introuvables.push(slug); continue; }
    if (p.prixCents != null) { bilan.dejaPrix.push(slug); continue; }
    await store.set('produits/' + slug, fiche(p, r));
    bilan.misAPrix.push(slug);
  }
  await store.set('_migr/prixSurDevis1', { at: new Date().toISOString(), ...bilan });
  return bilan;
}

module.exports = { initPrixSurDevis, LIGNES, SANS_PRIX, fiche, sansSurDevis, achatTtc };
